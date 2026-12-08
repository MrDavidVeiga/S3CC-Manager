use crate::{
    workspace::{active_profile, ensure_writable, is_protected, load_workspace_for_root, update_package_metadata_paths, OrganizationProfile},
    i18n::AppLanguage,
    manifest::{
        replace_manifest_atomic, sha256_file, write_manifest_atomic, RestoreEntry, RestoreManifest,
    },
    planner::{build_organization_plan, PlanItem},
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

    let mut entries = Vec::new();

    for entry in WalkDir::new(root).follow_links(false).into_iter() {
        let entry = entry.map_err(|error| format!("Could not snapshot package tree: {error}"))?;
        if !entry.file_type().is_file() || !package_extension(entry.path()) {
            continue;
        }

        let absolute = entry
            .path()
            .canonicalize()
            .map_err(|error| format!("Could not resolve {}: {error}", entry.path().display()))?;
        let original_relative = absolute
            .strip_prefix(root)
            .map_err(|_| format!("Snapshot file escaped root: {}", absolute.display()))?
            .to_path_buf();

        // Unchanged files reuse the hash computed by the scan or the plan.
        let sha256 = crate::cache::file_sha256(&absolute)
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

#[tauri::command]
pub fn execute_organization(
    folder: String,
    language: AppLanguage,
    selected_paths: Vec<String>,
    selected_only: Option<bool>,
) -> Result<ExecutionResult, String> {
    let plan = build_organization_plan(folder, language, selected_paths, selected_only)?;

    if plan.stats.blocked > 0 {
        return Err(format!(
            "Execution blocked by preflight: {} blocked item(s).",
            plan.stats.blocked
        ));
    }

    let root = PathBuf::from(&plan.root);
    ensure_writable(&root)?;
    let ready = ready_items(&plan.items);

    if ready.is_empty() {
        return Ok(ExecutionResult {
            status: "NO_CHANGES".to_string(),
            manifest_path: None,
            moved: 0,
            already_organized: plan.stats.already_organized,
            rolled_back: 0,
            errors: Vec::new(),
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
        });
    }

    // Only source folders emptied by these moves are cleaned. Companion
    // files keep their folders; unrelated empty folders are not swept.
    let profile = active_profile(&load_workspace_for_root(&root));
    remove_emptied_source_directories(&root, &moved_pairs, &profile);

    manifest.status = "COMPLETE".to_string();
    replace_manifest_atomic(&manifest_path, &manifest)?;

    // Annotation only: a metadata write failure must not fail a verified move.
    let metadata_moves = moved_pairs
        .iter()
        .map(|(_, destination, hash, _)| (hash.clone(), destination.clone()))
        .collect::<Vec<_>>();
    let _ = update_package_metadata_paths(&root, &metadata_moves);

    Ok(ExecutionResult {
        status: "COMPLETE".to_string(),
        manifest_path: Some(manifest_path.to_string_lossy().to_string()),
        moved: moved_pairs.len(),
        already_organized: plan.stats.already_organized,
        rolled_back: 0,
        errors: Vec::new(),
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
