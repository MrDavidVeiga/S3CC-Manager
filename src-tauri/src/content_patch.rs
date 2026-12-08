use crate::{
    conflict_correction::transfer_no_replace,
    manifest::sha256_file,
    structure_manager::{append_log, ManualOperationRecord},
    workspace::{ensure_writable, update_package_metadata_paths},
};
use chrono::Local;
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

/// EA's Store content patch. It belongs in
/// `Documents/Electronic Arts/The Sims 3/ContentPatch/`, never in Mods:
/// inside Mods it overrides Store/world resources and looks like a huge
/// conflict, so it is excluded from conflict/duplicate/quarantine analysis
/// and surfaced as its own health problem with a dedicated move action.
pub fn is_content_patch_package(path: &Path) -> bool {
    path.file_name()
        .and_then(|value| value.to_str())
        .map(|value| value.eq_ignore_ascii_case("ContentPatch.package"))
        .unwrap_or(false)
}

/// Live game folder, derived from the OS Documents directory — never from
/// the selected Mods root, which may be a backup copy.
pub fn content_patch_destination_dir() -> Option<PathBuf> {
    let documents = dirs::document_dir()
        .or_else(|| dirs::home_dir().map(|home| home.join("Documents")))?;
    Some(
        documents
            .join("Electronic Arts")
            .join("The Sims 3")
            .join("ContentPatch"),
    )
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentPatchEntry {
    pub path: String,
    pub relative_path: String,
    pub destination_path: String,
    pub destination_exists: bool,
    pub destination_identical: Option<bool>,
    pub source_size: u64,
    pub destination_size: Option<u64>,
    pub source_modified: Option<i64>,
    pub destination_modified: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentPatchMoveResult {
    pub moved: usize,
    pub source_path: String,
    pub destination_path: String,
    pub backup_path: Option<String>,
    pub already_identical: bool,
}

fn modified_secs(path: &Path) -> Option<i64> {
    let modified = fs::metadata(path).ok()?.modified().ok()?;
    match modified.duration_since(UNIX_EPOCH) {
        Ok(duration) => i64::try_from(duration.as_secs()).ok(),
        Err(error) => i64::try_from(error.duration().as_secs()).ok().map(|value| -value),
    }
}

fn entry_for(root: &Path, path: &Path, destination_dir: &Path) -> ContentPatchEntry {
    let destination = destination_dir.join("ContentPatch.package");
    let destination_exists = destination.is_file();
    let destination_identical = if destination_exists {
        match (sha256_file(path), sha256_file(&destination)) {
            (Ok((source_hash, source_size)), Ok((dest_hash, dest_size))) => {
                Some(source_hash.eq_ignore_ascii_case(&dest_hash) && source_size == dest_size)
            }
            _ => None,
        }
    } else {
        None
    };
    ContentPatchEntry {
        path: path.to_string_lossy().into_owned(),
        relative_path: path
            .strip_prefix(root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('/', "\\"),
        destination_path: destination.to_string_lossy().into_owned(),
        destination_exists,
        destination_identical,
        source_size: fs::metadata(path).map(|meta| meta.len()).unwrap_or(0),
        destination_size: if destination_exists {
            fs::metadata(&destination).map(|meta| meta.len()).ok()
        } else {
            None
        },
        source_modified: modified_secs(path),
        destination_modified: if destination_exists {
            modified_secs(&destination)
        } else {
            None
        },
    }
}

/// Every ContentPatch.package under the selected Mods root.
pub fn content_patch_entries(root: &Path) -> Vec<ContentPatchEntry> {
    let Some(destination_dir) = content_patch_destination_dir() else {
        return Vec::new();
    };
    entries_in(root, &destination_dir)
}

fn entries_in(root: &Path, destination_dir: &Path) -> Vec<ContentPatchEntry> {
    let mut entries = walkdir::WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_file() && is_content_patch_package(entry.path()))
        .map(|entry| entry_for(root, entry.path(), destination_dir))
        .collect::<Vec<_>>();
    entries.sort_by_key(|entry| entry.relative_path.to_ascii_lowercase());
    entries
}

fn canonical_root(folder: &str) -> Result<PathBuf, String> {
    let root = PathBuf::from(folder.trim())
        .canonicalize()
        .map_err(|error| format!("Could not resolve Mods root: {error}"))?;
    if !root.is_dir() {
        return Err("Selected Mods root is not a directory.".into());
    }
    Ok(root)
}

fn relative_text(path: &Path) -> String {
    path.to_string_lossy().replace('/', "\\")
}

fn unique_backup_path(destination: &Path) -> Result<PathBuf, String> {
    let stamp = Local::now().format("%Y%m%d-%H%M%S");
    for suffix in 0..10_000usize {
        let name = if suffix == 0 {
            format!("ContentPatch.package.bak-{stamp}")
        } else {
            format!("ContentPatch.package.bak-{stamp}-{suffix}")
        };
        let candidate = destination.with_file_name(name);
        if !candidate.exists() && fs::symlink_metadata(&candidate).is_err() {
            return Ok(candidate);
        }
    }
    Err("Could not allocate a ContentPatch backup filename.".into())
}

fn log_move(
    root: &Path,
    operation: &str,
    source_relative: &Path,
    destination: &Path,
    backup_path: Option<&Path>,
    hash: &str,
    size: u64,
) -> Result<(), String> {
    append_log(
        root,
        &ManualOperationRecord {
            created_at: Local::now().to_rfc3339(),
            operation: operation.to_string(),
            source_relative_path: Some(relative_text(source_relative)),
            destination_relative_path: Some(destination.to_string_lossy().into_owned()),
            sha256: Some(hash.to_string()),
            size: Some(size),
            backup_path: backup_path.map(|path| path.to_string_lossy().into_owned()),
        },
    )
}

fn move_to_destination(
    root: &Path,
    source_raw: &str,
    destination_dir: &Path,
    replace_existing: bool,
) -> Result<ContentPatchMoveResult, String> {
    ensure_writable(root)?;
    let source_input = PathBuf::from(source_raw.trim());
    let source_meta = fs::symlink_metadata(&source_input)
        .map_err(|error| format!("Could not inspect ContentPatch.package: {error}"))?;
    if source_meta.file_type().is_symlink() || !source_meta.is_file() {
        return Err("ContentPatch.package is not a regular file.".into());
    }
    let source = source_input
        .canonicalize()
        .map_err(|error| format!("Could not resolve ContentPatch.package: {error}"))?;
    if !source.starts_with(root) || !is_content_patch_package(&source) {
        return Err(
            "Only a ContentPatch.package inside the selected Mods root can be moved this way."
                .into(),
        );
    }
    let source_relative = source
        .strip_prefix(root)
        .map_err(|_| "ContentPatch.package is outside the Mods root.".to_string())?
        .to_path_buf();

    if let Ok(meta) = fs::symlink_metadata(destination_dir) {
        if meta.file_type().is_symlink() || !meta.is_dir() {
            return Err(
                "The ContentPatch destination exists but is not a regular folder.".into(),
            );
        }
    }
    fs::create_dir_all(destination_dir).map_err(|error| {
        format!(
            "Could not create {}: {error}",
            destination_dir.display()
        )
    })?;
    let destination = destination_dir.join("ContentPatch.package");
    if source == destination {
        return Err("ContentPatch.package is already in the ContentPatch folder.".into());
    }

    let (hash, size) = sha256_file(&source)
        .map_err(|error| format!("Could not hash ContentPatch.package: {error}"))?;

    if destination.exists() || fs::symlink_metadata(&destination).is_ok() {
        let meta = fs::symlink_metadata(&destination)
            .map_err(|error| format!("Could not inspect destination: {error}"))?;
        if meta.file_type().is_symlink() || !meta.is_file() {
            return Err("A non-file already occupies the ContentPatch destination.".into());
        }
        let (dest_hash, dest_size) = sha256_file(&destination)
            .map_err(|error| format!("Could not hash the existing ContentPatch.package: {error}"))?;
        if dest_hash.eq_ignore_ascii_case(&hash) && dest_size == size {
            // Identical copy already in place: the confirmed action removes
            // only the Mods copy. Undo copies it back without touching the
            // destination file.
            if !replace_existing {
                return Err(
                    "An identical ContentPatch.package is already in the ContentPatch folder; confirm removing the copy from Mods."
                        .into(),
                );
            }
            fs::remove_file(&source)
                .map_err(|error| format!("Could not remove the Mods copy: {error}"))?;
            if let Err(error) = log_move(
                root,
                "content_patch_duplicate_removed",
                &source_relative,
                &destination,
                None,
                &hash,
                size,
            ) {
                // Roll back by copying the identical destination back.
                let restored = fs::copy(&destination, &source).is_ok();
                return Err(format!(
                    "Could not record the removal in the manual-operation log ({error}); rollback {}",
                    if restored {
                        "completed, nothing changed"
                    } else {
                        "FAILED, the Mods copy is gone but the identical destination remains"
                    }
                ));
            }
            let _ = update_package_metadata_paths(root, &[(hash, destination.clone())]);
            return Ok(ContentPatchMoveResult {
                moved: 1,
                source_path: source.to_string_lossy().into_owned(),
                destination_path: destination.to_string_lossy().into_owned(),
                backup_path: None,
                already_identical: true,
            });
        }
        if !replace_existing {
            return Err(
                "A different ContentPatch.package already exists in the ContentPatch folder; confirm replacing it (the existing file is backed up first)."
                    .into(),
            );
        }
        let backup = unique_backup_path(&destination)?;
        fs::rename(&destination, &backup).map_err(|error| {
            format!("Could not back up the existing ContentPatch.package: {error}")
        })?;
        if let Err(error) = transfer_no_replace(&source, &destination, &hash, size) {
            let restored = fs::rename(&backup, &destination).is_ok();
            return Err(format!(
                "{error}; existing file {}",
                if restored {
                    "restored from backup"
                } else {
                    "left at the backup path"
                }
            ));
        }
        if let Err(error) = log_move(
            root,
            "content_patch_move",
            &source_relative,
            &destination,
            Some(&backup),
            &hash,
            size,
        ) {
            let rolled_back = transfer_no_replace(&destination, &source, &hash, size).is_ok()
                && fs::rename(&backup, &destination).is_ok();
            return Err(format!(
                "Could not record the move in the manual-operation log ({error}); rollback {}",
                if rolled_back {
                    "completed, nothing moved"
                } else {
                    "FAILED, check the ContentPatch folder and its backup"
                }
            ));
        }
        let _ = update_package_metadata_paths(root, &[(hash, destination.clone())]);
        return Ok(ContentPatchMoveResult {
            moved: 1,
            source_path: source.to_string_lossy().into_owned(),
            destination_path: destination.to_string_lossy().into_owned(),
            backup_path: Some(backup.to_string_lossy().into_owned()),
            already_identical: false,
        });
    }

    transfer_no_replace(&source, &destination, &hash, size)?;
    if let Err(error) = log_move(
        root,
        "content_patch_move",
        &source_relative,
        &destination,
        None,
        &hash,
        size,
    ) {
        let rolled_back = transfer_no_replace(&destination, &source, &hash, size).is_ok();
        return Err(format!(
            "Could not record the move in the manual-operation log ({error}); rollback {}",
            if rolled_back {
                "completed, nothing moved"
            } else {
                "FAILED, the package is at the destination"
            }
        ));
    }
    let _ = update_package_metadata_paths(root, &[(hash, destination.clone())]);
    Ok(ContentPatchMoveResult {
        moved: 1,
        source_path: source.to_string_lossy().into_owned(),
        destination_path: destination.to_string_lossy().into_owned(),
        backup_path: None,
        already_identical: false,
    })
}

/// Move ContentPatch.package out of Mods into the live
/// `Documents/Electronic Arts/The Sims 3/ContentPatch/` folder, creating it
/// when absent. `replace_existing` is the explicit confirmation for the
/// destination-already-exists cases (identical copy removal, or replacing a
/// different file after a timestamped backup).
#[tauri::command]
pub fn move_content_patch(
    folder: String,
    source_path: String,
    replace_existing: bool,
) -> Result<ContentPatchMoveResult, String> {
    let root = canonical_root(&folder)?;
    let destination_dir = content_patch_destination_dir()
        .ok_or("Could not resolve the Documents folder for the ContentPatch destination.")?;
    move_to_destination(&root, &source_path, &destination_dir, replace_existing)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace::{save_workspace, WorkspaceStore};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn fixture(label: &str) -> (PathBuf, PathBuf, PathBuf, PathBuf) {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!("s3cc-content-patch-{label}-{nonce}"));
        let root = base.join("Mods - Copia");
        let source = root
            .join("Overrides")
            .join("ContentPatch")
            .join("ContentPatch.package");
        fs::create_dir_all(source.parent().unwrap()).unwrap();
        fs::write(&source, b"store-patch-bytes").unwrap();
        // Live destination does not exist yet, mirroring a fresh install.
        let destination_dir = base
            .join("Documents")
            .join("Electronic Arts")
            .join("The Sims 3")
            .join("ContentPatch");
        let root = root.canonicalize().unwrap();
        let source = root
            .join("Overrides")
            .join("ContentPatch")
            .join("ContentPatch.package");
        (base, root, source, destination_dir)
    }

    fn text(path: &Path) -> String {
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn detection_is_exact_name_case_insensitive() {
        assert!(is_content_patch_package(Path::new(
            "Overrides/ContentPatch/ContentPatch.package"
        )));
        assert!(is_content_patch_package(Path::new("contentpatch.PACKAGE")));
        assert!(!is_content_patch_package(Path::new(
            "Packages/ContentPatchFix.package"
        )));
        assert!(!is_content_patch_package(Path::new(
            "Packages/MyContentPatch.package"
        )));
    }

    #[test]
    fn entries_surface_destination_state() {
        let (base, root, _source, destination_dir) = fixture("entries");
        let entries = entries_in(&root, &destination_dir);
        assert_eq!(entries.len(), 1);
        assert_eq!(
            entries[0].relative_path,
            "Overrides\\ContentPatch\\ContentPatch.package"
        );
        assert!(!entries[0].destination_exists);
        assert_eq!(entries[0].destination_identical, None);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn move_creates_destination_folder_and_undo_returns_it() {
        let (base, root, source, destination_dir) = fixture("move");
        let result = move_to_destination(&root, &text(&source), &destination_dir, false).unwrap();
        assert_eq!(result.moved, 1);
        assert!(!result.already_identical);
        assert!(!source.exists());
        assert_eq!(
            fs::read(destination_dir.join("ContentPatch.package")).unwrap(),
            b"store-patch-bytes"
        );
        let records = crate::structure_manager::list_manual_operations(text(&root)).unwrap();
        assert_eq!(records.len(), 1);
        assert_eq!(records[0].operation, "content_patch_move");
        crate::structure_manager::undo_last_manual_operation(text(&root)).unwrap();
        assert_eq!(fs::read(&source).unwrap(), b"store-patch-bytes");
        assert!(!destination_dir.join("ContentPatch.package").exists());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn identical_destination_needs_confirmation_then_removes_mods_copy() {
        let (base, root, source, destination_dir) = fixture("identical");
        fs::create_dir_all(&destination_dir).unwrap();
        fs::write(
            destination_dir.join("ContentPatch.package"),
            b"store-patch-bytes",
        )
        .unwrap();
        assert!(move_to_destination(&root, &text(&source), &destination_dir, false).is_err());
        assert!(source.is_file());
        let result = move_to_destination(&root, &text(&source), &destination_dir, true).unwrap();
        assert!(result.already_identical);
        assert!(!source.exists());
        assert_eq!(
            fs::read(destination_dir.join("ContentPatch.package")).unwrap(),
            b"store-patch-bytes"
        );
        // Undo copies it back and keeps the destination file.
        crate::structure_manager::undo_last_manual_operation(text(&root)).unwrap();
        assert_eq!(fs::read(&source).unwrap(), b"store-patch-bytes");
        assert!(destination_dir.join("ContentPatch.package").is_file());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn different_destination_is_backed_up_before_replace() {
        let (base, root, source, destination_dir) = fixture("different");
        fs::create_dir_all(&destination_dir).unwrap();
        fs::write(destination_dir.join("ContentPatch.package"), b"old-patch").unwrap();
        assert!(move_to_destination(&root, &text(&source), &destination_dir, false).is_err());
        assert_eq!(
            fs::read(destination_dir.join("ContentPatch.package")).unwrap(),
            b"old-patch"
        );
        let result = move_to_destination(&root, &text(&source), &destination_dir, true).unwrap();
        let backup = PathBuf::from(result.backup_path.unwrap());
        assert_eq!(fs::read(&backup).unwrap(), b"old-patch");
        assert_eq!(
            fs::read(destination_dir.join("ContentPatch.package")).unwrap(),
            b"store-patch-bytes"
        );
        // Undo returns the moved file and restores the backup in place.
        crate::structure_manager::undo_last_manual_operation(text(&root)).unwrap();
        assert_eq!(fs::read(&source).unwrap(), b"store-patch-bytes");
        assert_eq!(
            fs::read(destination_dir.join("ContentPatch.package")).unwrap(),
            b"old-patch"
        );
        assert!(!backup.exists());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn read_only_blocks_move() {
        let (base, root, source, destination_dir) = fixture("readonly");
        let mut store = WorkspaceStore::default();
        store.read_only = true;
        save_workspace(text(&root), store).unwrap();
        assert!(move_to_destination(&root, &text(&source), &destination_dir, false).is_err());
        assert!(source.is_file());
        assert!(!destination_dir.exists());
        let _ = fs::remove_dir_all(&base);
    }
}
