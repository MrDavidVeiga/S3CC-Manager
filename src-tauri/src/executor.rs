use crate::{
    workspace::{
        active_profile, add_protected_folders, ensure_writable, is_protected,
        load_workspace_for_root,
        set_manual_classifications_at_root, update_package_metadata_paths,
        validate_manual_destination, OrganizationProfile,
    },
    i18n::AppLanguage,
    manifest::{
        replace_manifest_atomic, sha256_file, write_manifest_atomic, RestoreEntry, RestoreManifest,
    },
    planner::{
        build_manual_organization_plan_blocking, build_organization_plan_blocking,
        OrganizationPlan, PlanItem,
    },
};
use chrono::{Local, SecondsFormat};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionResult {
    pub status: String,
    pub manifest_path: Option<String>,
    pub moved: usize,
    pub already_organized: usize,
    pub rolled_back: usize,
    pub errors: Vec<String>,
    pub manual_classification_saved: usize,
    pub blocked: usize,
    pub collisions: usize,
    pub protected_folders_added: Vec<String>,
}

fn make_manifest_path(root: &Path) -> Result<PathBuf, String> {
    let base = root
        .parent()
        .unwrap_or(root)
        .join("S3CC Manager")
        .join("Restore Manifests");

    fs::create_dir_all(&base)
        .map_err(|error| format!("Could not create restore manifest directory {}: {error}", base.display()))?;

    let stamp = Local::now().format("%Y%m%d-%H%M%S").to_string();
    for suffix in 0..10_000usize {
        let file_name = if suffix == 0 {
            format!("S3CC-Manager-Restore-{stamp}.txt")
        } else {
            format!("S3CC-Manager-Restore-{stamp}-{suffix}.txt")
        };
        let candidate = base.join(file_name);
        if !candidate.exists() {
            return Ok(candidate);
        }
    }

    Err("Could not allocate a unique restore manifest filename.".to_string())
}

fn ready_items(plan_items: &[PlanItem]) -> Vec<&PlanItem> {
    plan_items
        .iter()
        .filter(|item| item.plan_status.starts_with("ready"))
        .collect()
}

fn package_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|value| value.eq_ignore_ascii_case("package"))
        .unwrap_or(false)
}

fn snapshot_entries(root: &Path, ready: &[&PlanItem]) -> Result<Vec<RestoreEntry>, String> {
    let mut planned = HashMap::<PathBuf, (&PlanItem, PathBuf)>::new();

    for &item in ready {
        let source = PathBuf::from(&item.source_path)
            .canonicalize()
            .map_err(|error| format!("Could not resolve planned source {}: {error}", item.source_path))?;
        let destination = item
            .destination_relative_path
            .as_ref()
            .map(PathBuf::from)
            .ok_or_else(|| format!("Planner item {} is missing destination.", item.name))?;
        planned.insert(source, (item, destination));
    }

    // Collect first, then resolve/hash in parallel. Even a one-package
    // manual move snapshots the whole library for the restore manifest;
    // doing 1,500+ canonicalize/hash lookups sequentially made the move
    // look frozen. Unchanged files reuse hashes computed by the scan.
    let mut package_paths = Vec::new();
    for entry in WalkDir::new(root).follow_links(false).into_iter() {
        let entry = entry.map_err(|error| format!("Could not snapshot package tree: {error}"))?;
        if entry.file_type().is_file() && package_extension(entry.path()) {
            package_paths.push(entry.into_path());
        }
    }
    let hashes = crate::cache::file_sha256_many(&package_paths);

    let mut entries = Vec::with_capacity(package_paths.len());
    for (path, hash) in package_paths.iter().zip(hashes) {
        let absolute = path
            .canonicalize()
            .map_err(|error| format!("Could not resolve {}: {error}", path.display()))?;
        let original_relative = absolute
            .strip_prefix(root)
            .map_err(|_| format!("Snapshot file escaped root: {}", absolute.display()))?
            .to_path_buf();

        let sha256 = hash
            .map_err(|error| format!("Could not hash snapshot file {}: {error}", absolute.display()))?;
        let size = fs::metadata(&absolute)
            .map_err(|error| format!("Could not stat snapshot file {}: {error}", absolute.display()))?
            .len();

        let organized_relative = if let Some((item, destination)) = planned.get(&absolute) {
            let expected_hash = item
                .sha256
                .as_ref()
                .ok_or_else(|| format!("Planner item {} is missing SHA-256.", item.name))?;
            if item.size != size || !expected_hash.eq_ignore_ascii_case(&sha256) {
                return Err(format!(
                    "File changed between Planner and manifest snapshot: {}",
                    absolute.display()
                ));
            }
            destination.clone()
        } else {
            original_relative.clone()
        };

        entries.push(RestoreEntry {
            sha256,
            size,
            original_relative_path: original_relative,
            organized_relative_path: organized_relative,
        });
    }

    // Planned non-package companions (Store .png thumbnails) are not in
    // the package snapshot walk, but they move with the plan and must be
    // in the restore manifest like everything else that moves.
    let snapshotted = entries
        .iter()
        .map(|entry| entry.original_relative_path.clone())
        .collect::<std::collections::HashSet<_>>();
    for (source, (item, destination)) in &planned {
        let Ok(original_relative) = source.strip_prefix(root) else {
            continue;
        };
        if snapshotted.contains(original_relative) {
            continue;
        }
        let sha256 = item
            .sha256
            .clone()
            .ok_or_else(|| format!("Planner item {} is missing SHA-256.", item.name))?;
        verify_identity(source, &sha256, item.size)?;
        entries.push(RestoreEntry {
            sha256,
            size: item.size,
            original_relative_path: original_relative.to_path_buf(),
            organized_relative_path: destination.clone(),
        });
    }

    entries.sort_by_key(|entry| {
        entry
            .original_relative_path
            .to_string_lossy()
            .to_ascii_lowercase()
    });

    Ok(entries)
}

fn manifest_from_snapshot(
    root: &Path,
    language: AppLanguage,
    entries: Vec<RestoreEntry>,
    created_directories: &[String],
) -> RestoreManifest {
    RestoreManifest {
        version: 1,
        created_at: Local::now().to_rfc3339_opts(SecondsFormat::Secs, true),
        organization_language: language,
        root: root.to_path_buf(),
        status: "PENDING".to_string(),
        created_directories: created_directories.iter().map(PathBuf::from).collect(),
        entries,
    }
}

fn verify_identity(path: &Path, expected_hash: &str, expected_size: u64) -> Result<(), String> {
    let (hash, size) = sha256_file(path)
        .map_err(|error| format!("Could not hash {}: {error}", path.display()))?;
    if size != expected_size || !hash.eq_ignore_ascii_case(expected_hash) {
        return Err(format!(
            "Identity changed for {} (expected size/hash {} / {}, got {} / {}).",
            path.display(),
            expected_size,
            expected_hash,
            size,
            hash
        ));
    }
    Ok(())
}

/// OS housekeeping files that do not count as real folder contents.
pub const IGNORED_FOLDER_FILES: &[&str] = &["desktop.ini", "thumbs.db", ".ds_store"];

/// A folder counts as empty when it holds no subfolders and nothing but the
/// OS junk files above (Windows leaves a Desktop.ini behind in many folders).
pub fn dir_is_effectively_empty(path: &Path) -> bool {
    let Ok(entries) = fs::read_dir(path) else {
        return false;
    };
    for entry in entries.filter_map(Result::ok) {
        let Ok(file_type) = entry.file_type() else {
            return false;
        };
        if !file_type.is_file() {
            return false;
        }
        let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
        if !IGNORED_FOLDER_FILES.contains(&name.as_str()) {
            return false;
        }
    }
    true
}

/// Removes a folder that is effectively empty, deleting the junk files first.
/// Returns true when the folder was removed.
pub fn remove_if_effectively_empty(path: &Path) -> bool {
    if !path.is_dir() || !dir_is_effectively_empty(path) {
        return false;
    }
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.filter_map(Result::ok) {
            if let Ok(meta) = entry.metadata() {
                let mut permissions = meta.permissions();
                if permissions.readonly() {
                    permissions.set_readonly(false);
                    let _ = fs::set_permissions(entry.path(), permissions);
                }
            }
            let _ = fs::remove_file(entry.path());
        }
    }
    fs::remove_dir(path).is_ok()
}


/// A folder tree is recursively empty when every descendant folder is empty
/// except for OS junk files. Symlinks are real contents and never qualify.
pub fn dir_is_recursively_empty(path: &Path) -> bool {
    let Ok(meta) = fs::symlink_metadata(path) else { return false; };
    if meta.file_type().is_symlink() || !meta.is_dir() { return false; }
    let Ok(entries) = fs::read_dir(path) else { return false; };
    for entry in entries {
        let Ok(entry) = entry else { return false; };
        let Ok(file_type) = entry.file_type() else { return false; };
        if file_type.is_symlink() { return false; }
        if file_type.is_dir() {
            if !dir_is_recursively_empty(&entry.path()) { return false; }
        } else if file_type.is_file() {
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            if !IGNORED_FOLDER_FILES.contains(&name.as_str()) { return false; }
        } else {
            return false;
        }
    }
    true
}

/// Removes a recursively empty tree bottom-up, revalidating each folder
/// immediately before its own removal.
pub fn remove_recursively_empty(path: &Path) -> bool {
    if !dir_is_recursively_empty(path) { return false; }
    let Ok(entries) = fs::read_dir(path) else { return false; };
    for entry in entries.filter_map(Result::ok) {
        let Ok(file_type) = entry.file_type() else { return false; };
        if file_type.is_dir() && !remove_recursively_empty(&entry.path()) {
            return false;
        }
    }
    remove_if_effectively_empty(path)
}

fn remove_empty_created_directories(root: &Path, directories: &[String]) {
    let mut ordered = directories
        .iter()
        .map(|relative| root.join(relative))
        .collect::<Vec<_>>();
    ordered.sort_by_key(|path| std::cmp::Reverse(path.components().count()));

    for path in ordered {
        remove_if_effectively_empty(&path);
    }
}

fn relative_text(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('/', "\\")
}

fn protected_tree(root: &Path, path: &Path, profile: &OrganizationProfile) -> bool {
    if is_protected(&relative_text(root, path), profile) {
        return true;
    }
    // An ancestor of a protected folder must also stay, even when the
    // protected name only appears deeper in the tree.
    WalkDir::new(path)
        .follow_links(false)
        .min_depth(1)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_dir())
        .any(|entry| is_protected(&relative_text(root, entry.path()), profile))
}

/// After organizing, clean only the source folders emptied by moved packages
/// and their now-empty ancestors. Unrelated or pre-existing empty folders,
/// protected folders, and the root/Packages boundary are left alone.
fn remove_emptied_source_directories(
    root: &Path,
    moved_pairs: &[(PathBuf, PathBuf, String, u64)],
    profile: &OrganizationProfile,
) {
    let mut candidates = HashSet::<PathBuf>::new();
    for (source, _, _, _) in moved_pairs {
        let mut current = source.parent().map(Path::to_path_buf);
        while let Some(directory) = current {
            if directory == root {
                break;
            }
            let relative = relative_text(root, &directory);
            if relative.eq_ignore_ascii_case("Packages") {
                break;
            }
            candidates.insert(directory.clone());
            current = directory.parent().map(Path::to_path_buf);
        }
    }
    let mut ordered = candidates.into_iter().collect::<Vec<_>>();
    ordered.sort_by_key(|path| std::cmp::Reverse(path.components().count()));
    for directory in ordered {
        if protected_tree(root, &directory, profile) {
            continue;
        }
        remove_if_effectively_empty(&directory);
    }
}

pub fn execute_organization_blocking(
    folder: String,
    language: AppLanguage,
    selected_paths: Vec<String>,
    selected_only: Option<bool>,
) -> Result<ExecutionResult, String> {
    let plan = build_organization_plan_blocking(folder, language, selected_paths, selected_only)?;
    execute_plan(plan, language, None)
}

#[tauri::command]
pub async fn execute_organization(
    folder: String,
    language: AppLanguage,
    selected_paths: Vec<String>,
    selected_only: Option<bool>,
) -> Result<ExecutionResult, String> {
    // Execution snapshots/hashes the whole library for the restore
    // manifest before moving. It must never run as a synchronous Tauri
    // command on the main thread (Windows "not responding").
    tauri::async_runtime::spawn_blocking(move || {
        execute_organization_blocking(folder, language, selected_paths, selected_only)
    })
    .await
    .map_err(|error| format!("Organization worker failed: {error}"))?
}

pub fn execute_manual_organization_blocking(
    folder: String,
    language: AppLanguage,
    selected_paths: Vec<String>,
    destination: String,
) -> Result<ExecutionResult, String> {
    let destination = validate_manual_destination(&destination)?;
    if destination.is_empty() {
        return Err("Manual organization destination is empty.".to_string());
    }
    let plan = build_manual_organization_plan_blocking(
        folder,
        language,
        selected_paths,
        destination.clone(),
    )?;
    execute_plan(plan, language, Some(destination))
}

#[tauri::command]
pub async fn execute_manual_organization(
    folder: String,
    language: AppLanguage,
    selected_paths: Vec<String>,
    destination: String,
) -> Result<ExecutionResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        execute_manual_organization_blocking(folder, language, selected_paths, destination)
    })
    .await
    .map_err(|error| format!("Manual organization worker failed: {error}"))?
}

fn save_manual_classifications_for_plan(
    root: &Path,
    paths: Vec<String>,
    destination: &str,
) -> (usize, Vec<String>) {
    if paths.is_empty() {
        return (0, Vec::new());
    }
    match set_manual_classifications_at_root(root, &paths, destination) {
        Ok(result) => {
            let errors = result
                .failures
                .into_iter()
                .map(|failure| {
                    format!(
                        "Manual classification was not saved for {}: {}",
                        failure.package_path, failure.error
                    )
                })
                .collect();
            (result.updated_paths.len(), errors)
        }
        Err(error) => (0, vec![format!("Manual classification was not saved: {error}")]),
    }
}

fn manual_destination_folders(plan: &OrganizationPlan, moved_only: bool) -> Vec<String> {
    let mut folders = Vec::new();
    for item in &plan.items {
        if item.plan_status != "already_organized"
            && !(moved_only && item.plan_status.starts_with("ready"))
        {
            continue;
        }
        if let Some(destination) = &item.destination_relative_path {
            let normalized = destination.replace('/', "\\");
            if let Some((folder, _)) = normalized.rsplit_once('\\') {
                if !folders.iter().any(|existing: &String| existing.eq_ignore_ascii_case(folder)) {
                    folders.push(folder.to_string());
                }
            }
        }
    }
    folders
}

fn execute_plan(
    plan: OrganizationPlan,
    language: AppLanguage,
    manual_destination: Option<String>,
) -> Result<ExecutionResult, String> {
    let collisions = plan.stats.duplicate_skipped
        + plan.stats.collision_same_content
        + plan.stats.collision_different_content;
    if manual_destination.is_none() && plan.stats.blocked > 0 {
        return Err(format!(
            "Execution blocked by preflight: {} blocked item(s).",
            plan.stats.blocked
        ));
    }

    let root = PathBuf::from(&plan.root);
    ensure_writable(&root)?;
    let ready = ready_items(&plan.items);

    if ready.is_empty() {
        let (manual_classification_saved, errors) =
            if let Some(destination) = manual_destination.as_deref() {
                let already_paths = plan
                    .items
                    .iter()
                    .filter(|item| item.plan_status == "already_organized")
                    .map(|item| item.source_path.clone())
                    .collect();
                save_manual_classifications_for_plan(&root, already_paths, destination)
            } else {
                (0, Vec::new())
            };
        let (protected_folders_added, errors) =
            if manual_destination.is_some() && plan.stats.already_organized > 0 {
                match add_protected_folders(&root, &manual_destination_folders(&plan, false)) {
                    Ok(added) => (added, errors),
                    Err(error) => {
                        let mut errors = errors;
                        errors.push(format!("Destination folder was not protected: {error}"));
                        (Vec::new(), errors)
                    }
                }
            } else {
                (Vec::new(), errors)
            };
        return Ok(ExecutionResult {
            status: if plan.stats.blocked > 0 || collisions > 0 {
                "NO_CHANGES".to_string()
            } else {
                "NO_CHANGES".to_string()
            },
            manifest_path: None,
            moved: 0,
            already_organized: plan.stats.already_organized,
            rolled_back: 0,
            errors,
            manual_classification_saved,
            blocked: plan.stats.blocked,
            collisions,
            protected_folders_added,
        });
    }

    let manifest_path = make_manifest_path(&root)?;
    let snapshot = snapshot_entries(&root, &ready)?;
    let mut manifest = manifest_from_snapshot(
        &root,
        language,
        snapshot,
        &plan.directories_to_create,
    );
    write_manifest_atomic(&manifest_path, &manifest)?;

    let mut moved_pairs: Vec<(PathBuf, PathBuf, String, u64)> = Vec::new();
    let mut errors = Vec::new();

    for item in ready {
        let source = PathBuf::from(&item.source_path);
        let destination = item
            .destination_path
            .as_ref()
            .map(PathBuf::from)
            .ok_or_else(|| format!("Planner item {} has no destination.", item.name))?;
        let expected_hash = item
            .sha256
            .as_ref()
            .ok_or_else(|| format!("Planner item {} has no SHA-256.", item.name))?;

        let step_result = (|| -> Result<(), String> {
            if !source.is_file() {
                return Err(format!("Source disappeared before move: {}", source.display()));
            }
            if destination.exists() {
                return Err(format!(
                    "Destination appeared after preflight; refusing overwrite: {}",
                    destination.display()
                ));
            }

            verify_identity(&source, expected_hash, item.size)?;

            let parent = destination
                .parent()
                .ok_or_else(|| format!("Destination has no parent: {}", destination.display()))?;
            fs::create_dir_all(parent)
                .map_err(|error| format!("Could not create {}: {error}", parent.display()))?;

            fs::rename(&source, &destination).map_err(|error| {
                format!(
                    "Could not move {} -> {}: {error}",
                    source.display(),
                    destination.display()
                )
            })?;

            verify_identity(&destination, expected_hash, item.size)?;
            Ok(())
        })();

        match step_result {
            Ok(()) => moved_pairs.push((
                source,
                destination,
                expected_hash.clone(),
                item.size,
            )),
            Err(error) => {
                errors.push(error);
                break;
            }
        }
    }

    if !errors.is_empty() {
        let mut rollback_errors = Vec::new();
        let mut rolled_back = 0usize;

        for (source, destination, expected_hash, expected_size) in moved_pairs.iter().rev() {
            let rollback = (|| -> Result<(), String> {
                if source.exists() {
                    return Err(format!(
                        "Rollback destination already exists: {}",
                        source.display()
                    ));
                }
                if !destination.is_file() {
                    return Err(format!(
                        "Moved file disappeared before rollback: {}",
                        destination.display()
                    ));
                }

                verify_identity(destination, expected_hash, *expected_size)?;

                if let Some(parent) = source.parent() {
                    fs::create_dir_all(parent).map_err(|error| {
                        format!("Could not recreate original folder {}: {error}", parent.display())
                    })?;
                }

                fs::rename(destination, source).map_err(|error| {
                    format!(
                        "Could not rollback {} -> {}: {error}",
                        destination.display(),
                        source.display()
                    )
                })?;

                verify_identity(source, expected_hash, *expected_size)?;
                Ok(())
            })();

            match rollback {
                Ok(()) => rolled_back += 1,
                Err(error) => rollback_errors.push(error),
            }
        }

        remove_empty_created_directories(&root, &plan.directories_to_create);

        manifest.status = if rollback_errors.is_empty() {
            "ROLLED_BACK".to_string()
        } else {
            "ROLLBACK_INCOMPLETE".to_string()
        };

        if let Err(error) = replace_manifest_atomic(&manifest_path, &manifest) {
            rollback_errors.push(error);
        }

        errors.extend(rollback_errors);

        return Ok(ExecutionResult {
            status: manifest.status.clone(),
            manifest_path: Some(manifest_path.to_string_lossy().to_string()),
            moved: moved_pairs.len(),
            already_organized: plan.stats.already_organized,
            rolled_back,
            errors,
            manual_classification_saved: 0,
            blocked: plan.stats.blocked,
            collisions,
            protected_folders_added: Vec::new(),
        });
    }

    // Only source folders emptied by these moves are cleaned. Companion
    // files keep their folders; unrelated empty folders are not swept.
    let profile = active_profile(&load_workspace_for_root(&root));
    remove_emptied_source_directories(&root, &moved_pairs, &profile);

    manifest.status = "COMPLETE".to_string();
    replace_manifest_atomic(&manifest_path, &manifest)?;

    let (manual_classification_saved, mut manual_errors) =
        if let Some(destination) = manual_destination.as_deref() {
            let mut paths = moved_pairs
                .iter()
                .map(|(_, destination, _, _)| destination.to_string_lossy().to_string())
                .collect::<Vec<_>>();
            paths.extend(
                plan.items
                    .iter()
                    .filter(|item| item.plan_status == "already_organized")
                    .map(|item| item.source_path.clone()),
            );
            save_manual_classifications_for_plan(&root, paths, destination)
        } else {
            (0, Vec::new())
        };

    let (protected_folders_added, manual_errors) = if manual_destination.is_some() {
        match add_protected_folders(&root, &manual_destination_folders(&plan, true)) {
            Ok(added) => (added, manual_errors),
            Err(error) => {
                manual_errors.push(format!("Destination folder was not protected: {error}"));
                (Vec::new(), manual_errors)
            }
        }
    } else {
        (Vec::new(), manual_errors)
    };

    // Annotation only: a metadata write failure must not fail a verified move.
    let metadata_moves = moved_pairs
        .iter()
        .map(|(_, destination, hash, _)| (hash.clone(), destination.clone()))
        .collect::<Vec<_>>();
    let _ = update_package_metadata_paths(&root, &metadata_moves);

    Ok(ExecutionResult {
        status: if manual_errors.is_empty() {
            "COMPLETE".to_string()
        } else {
            "COMPLETE_WITH_WARNINGS".to_string()
        },
        manifest_path: Some(manifest_path.to_string_lossy().to_string()),
        moved: moved_pairs.len(),
        already_organized: plan.stats.already_organized,
        rolled_back: 0,
        errors: manual_errors,
        manual_classification_saved,
        blocked: plan.stats.blocked,
        collisions,
        protected_folders_added,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folder_with_only_desktop_ini_counts_as_empty_and_is_removed() {
        let dir = std::env::temp_dir().join(format!("s3cc-empty-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("desktop.ini"), b"[.ShellClassInfo]").unwrap();
        fs::write(dir.join("Thumbs.db"), b"x").unwrap();
        assert!(dir_is_effectively_empty(&dir));
        assert!(remove_if_effectively_empty(&dir));
        assert!(!dir.exists());
    }

    #[test]
    fn folder_with_a_real_file_is_not_empty() {
        let dir = std::env::temp_dir().join(format!("s3cc-notempty-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("desktop.ini"), b"x").unwrap();
        fs::write(dir.join("mod.package"), b"DBPF").unwrap();
        assert!(!dir_is_effectively_empty(&dir));
        assert!(!remove_if_effectively_empty(&dir));
        assert!(dir.exists());
        let _ = fs::remove_dir_all(&dir);
    }

    fn test_root(label: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("s3cc-{label}-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn recursively_empty_tree_removes_bottom_up_but_refuses_real_descendant() {
        let root = test_root("recursive-empty");
        let tree = root.join("A").join("B").join("C");
        fs::create_dir_all(&tree).unwrap();
        fs::write(root.join("A").join("desktop.ini"), b"x").unwrap();
        fs::write(tree.join("Thumbs.db"), b"x").unwrap();
        assert!(dir_is_recursively_empty(&root.join("A")));
        assert!(remove_recursively_empty(&root.join("A")));
        assert!(!root.join("A").exists());

        let blocked = root.join("Blocked").join("Child");
        fs::create_dir_all(&blocked).unwrap();
        fs::write(blocked.join("keep.txt"), b"x").unwrap();
        assert!(!dir_is_recursively_empty(&root.join("Blocked")));
        assert!(!remove_recursively_empty(&root.join("Blocked")));
        assert!(blocked.join("keep.txt").exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn organize_cleanup_only_removes_emptied_sources() {
        let root = test_root("emptied-sources");
        let source_dir = root.join("Packages").join("Creator").join("Hair");
        let unrelated = root.join("PreExistingEmpty");
        let protected = root.join("NRaas").join("Empty");
        let companion = root.join("Packages").join("WithNotes");
        fs::create_dir_all(&source_dir).unwrap();
        fs::create_dir_all(&unrelated).unwrap();
        fs::create_dir_all(&protected).unwrap();
        fs::create_dir_all(&companion).unwrap();
        fs::write(companion.join("readme.txt"), b"keep").unwrap();
        let moved = vec![
            (source_dir.join("a.package"), root.join("Packages").join("CAS").join("a.package"), "A".repeat(64), 1),
            (companion.join("b.package"), root.join("Packages").join("CAS").join("b.package"), "B".repeat(64), 1),
            (protected.join("c.package"), root.join("Packages").join("CAS").join("c.package"), "C".repeat(64), 1),
        ];
        let mut profile = OrganizationProfile::default();
        profile.protected_folders = vec!["NRaas".to_string()];
        remove_emptied_source_directories(&root, &moved, &profile);
        assert!(!root.join("Packages").join("Creator").exists());
        assert!(root.join("Packages").exists());
        assert!(unrelated.exists(), "unrelated pre-existing empty folder must remain");
        assert!(protected.exists(), "protected folder must remain");
        assert!(companion.join("readme.txt").exists());
        let _ = fs::remove_dir_all(&root);
    }

    fn write_valid_package(path: &Path, marker: u8) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        let mut bytes = vec![0u8; 96];
        bytes[0..4].copy_from_slice(b"DBPF");
        bytes[4..8].copy_from_slice(&2u32.to_le_bytes());
        bytes[60..64].copy_from_slice(&3u32.to_le_bytes());
        bytes[95] = marker;
        fs::write(path, bytes).unwrap();
    }

    #[test]
    fn manual_organization_moves_with_manifest_collision_and_protection() {
        let base = test_root("manual-organize");
        let root = base.join("Mods");
        fs::create_dir_all(root.join("Packages")).unwrap();
        fs::write(
            root.join("Resource.cfg"),
            "Priority 500\nPackedFile Packages/*.package\nPackedFile Packages/*/*.package\nPackedFile Packages/*/*/*.package\n",
        )
        .unwrap();
        let source = root.join("Packages").join("Inbox").join("a.package");
        let colliding = root.join("Packages").join("Inbox").join("c.package");
        let existing = root
            .join("Packages")
            .join("NewFolder")
            .join("Chosen")
            .join("c.package");
        write_valid_package(&source, 1);
        write_valid_package(&colliding, 2);
        write_valid_package(&existing, 3);
        let root_text = root.to_string_lossy().to_string();

        let result = execute_manual_organization_blocking(
            root_text.clone(),
            AppLanguage::En,
            vec![
                source.to_string_lossy().to_string(),
                colliding.to_string_lossy().to_string(),
            ],
            r"NewFolder\Chosen".to_string(),
        )
        .unwrap();
        assert_eq!(result.status, "COMPLETE");
        assert_eq!(result.moved, 1);
        assert_eq!(result.collisions, 1);
        assert_eq!(result.manual_classification_saved, 1);
        assert_eq!(result.protected_folders_added, vec![r"Packages\NewFolder\Chosen"]);
        let manifest = result.manifest_path.as_deref().unwrap();
        assert!(Path::new(manifest).is_file());
        assert!(fs::read_to_string(manifest).unwrap().contains("status=COMPLETE"));
        let moved = root
            .join("Packages")
            .join("NewFolder")
            .join("Chosen")
            .join("a.package");
        assert!(moved.is_file());
        assert!(!source.exists());
        assert!(colliding.is_file(), "collision source stays in place");

        let store = load_workspace_for_root(&root);
        assert_eq!(store.manual_classifications.len(), 1);
        assert_eq!(
            store.manual_classifications.values().next().unwrap().destination,
            r"NewFolder\Chosen"
        );
        let profile = active_profile(&store);
        assert_eq!(
            profile
                .protected_folders
                .iter()
                .filter(|folder| folder.eq_ignore_ascii_case(r"Packages\NewFolder\Chosen"))
                .count(),
            1
        );

        // The destination is now protected, so re-running manual organization
        // on the moved package is blocked and does not duplicate protection.
        let again = execute_manual_organization_blocking(
            root_text.clone(),
            AppLanguage::En,
            vec![moved.to_string_lossy().to_string()],
            r"NewFolder\Chosen".to_string(),
        )
        .unwrap();
        assert_eq!(again.moved, 0);
        assert_eq!(again.blocked, 1);
        assert!(again.protected_folders_added.is_empty());

        // A blocked/invalid-only attempt must not protect its destination.
        let invalid = root.join("Packages").join("Inbox").join("bad.package");
        fs::write(&invalid, b"not dbpf").unwrap();
        let blocked = execute_manual_organization_blocking(
            root_text,
            AppLanguage::En,
            vec![invalid.to_string_lossy().to_string()],
            r"BlockedFolder".to_string(),
        )
        .unwrap();
        assert_eq!(blocked.moved, 0);
        assert_eq!(blocked.blocked, 1);
        assert!(blocked.protected_folders_added.is_empty());
        let profile = active_profile(&load_workspace_for_root(&root));
        assert!(!profile
            .protected_folders
            .iter()
            .any(|folder| folder.eq_ignore_ascii_case(r"Packages\BlockedFolder")));
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn custom_rule_creates_new_nested_folder_on_move_without_overwriting() {
        use crate::workspace::{save_workspace, CustomRule, WorkspaceStore};

        let base = test_root("custom-rule-new-folder");
        let root = base.join("Mods");
        fs::create_dir_all(root.join("Packages")).unwrap();
        fs::write(
            root.join("Resource.cfg"),
            "Priority 500\nPackedFile Packages/*.package\nPackedFile Packages/*/*.package\nPackedFile Packages/*/*/*.package\nPackedFile Packages/*/*/*/*.package\nPackedFile Packages/*/*/*/*/*.package\n",
        )
        .unwrap();
        let source = root.join("Packages").join("Inbox").join("a.package");
        write_valid_package(&source, 1);
        let root = root.canonicalize().unwrap();
        let source = root.join("Packages").join("Inbox").join("a.package");
        let root_text = root.to_string_lossy().to_string();

        let mut store = WorkspaceStore::default();
        store.profiles[0].destination_prefix = r"CC\2026".to_string();
        store.profiles[0].rules = vec![CustomRule {
            id: "creator-hair".into(),
            name: "Creator hair".into(),
            enabled: true,
            name_contains: Some(".package".into()),
            destination: r"BrandNew\Nested".into(),
            ..CustomRule::default()
        }];
        save_workspace(root_text.clone(), store).unwrap();
        assert!(
            !root.join("Packages").join("CC").exists(),
            "saving the rule must not create the destination folder"
        );

        let result = execute_organization_blocking(
            root_text.clone(),
            AppLanguage::En,
            vec![source.to_string_lossy().to_string()],
            Some(true),
        )
        .unwrap();
        assert_eq!(result.status, "COMPLETE");
        assert_eq!(result.moved, 1);
        let destination_dir = root
            .join("Packages")
            .join("CC")
            .join("2026")
            .join("BrandNew")
            .join("Nested");
        let moved = destination_dir.join("a.package");
        assert!(moved.is_file());
        assert!(!source.exists());
        let manifest = result.manifest_path.as_deref().unwrap();
        let manifest_text = fs::read_to_string(manifest).unwrap();
        assert!(manifest_text.contains("status=COMPLETE"));
        assert!(manifest_text.contains("created_dir="));
        assert!(manifest_text.contains("BrandNew"));
        assert!(manifest_text.contains("organized="));
        assert!(manifest_text.contains("a.package"));

        // A later package colliding with an existing destination file is
        // swept to Manager Review; the existing file is never overwritten.
        let colliding = root.join("Packages").join("Inbox").join("b.package");
        let existing = destination_dir.join("b.package");
        write_valid_package(&colliding, 2);
        write_valid_package(&existing, 3);
        let existing_bytes = fs::read(&existing).unwrap();
        let collision = execute_organization_blocking(
            root_text,
            AppLanguage::En,
            vec![colliding.to_string_lossy().to_string()],
            Some(true),
        )
        .unwrap();
        assert_eq!(collision.moved, 1);
        assert!(!colliding.exists());
        assert_eq!(fs::read(&existing).unwrap(), existing_bytes);
        let review_copy = root
            .join("Packages")
            .join("Manager Review")
            .join("Inbox")
            .join("b.package");
        assert_eq!(fs::read(&review_copy).unwrap()[95], 2);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn only_ready_items_are_written_to_manifest() {
        let items = vec![
            PlanItem {
                id: "1".into(),
                name: "a.package".into(),
                source_path: r"C:\Mods\a.package".into(),
                source_relative_path: "a.package".into(),
                destination_path: Some(r"C:\Mods\CAS\a.package".into()),
                destination_relative_path: Some(r"CAS\a.package".into()),
                classification_status: "classified".into(),
                classification_reason: Some("test classification".into()),
                plan_status: "ready".into(),
                sha256: Some("A".repeat(64)),
                size: 10,
                warnings: vec![],
            },
            PlanItem {
                id: "2".into(),
                name: "b.package".into(),
                source_path: r"C:\Mods\b.package".into(),
                source_relative_path: "b.package".into(),
                destination_path: Some(r"C:\Mods\CAS\b.package".into()),
                destination_relative_path: Some(r"CAS\b.package".into()),
                classification_status: "classified".into(),
                classification_reason: Some("test classification".into()),
                plan_status: "already_organized".into(),
                sha256: Some("B".repeat(64)),
                size: 20,
                warnings: vec![],
            },
        ];

        let mut fallback = items[1].clone();
        fallback.plan_status = "ready_uncategorized".into();
        assert_eq!(ready_items(&[items[0].clone(), fallback]).len(), 2);
    }
}
