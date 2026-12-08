use crate::{
    manifest::sha256_file,
    structure_manager::{append_log, ManualOperationRecord},
    workspace::{
        active_profile, ensure_writable, is_protected, load_workspace_for_root,
        update_package_metadata_paths,
    },
};
use chrono::Local;
use serde::Serialize;
use std::{
    fs::{self, File, OpenOptions},
    io::{self},
    path::{Path, PathBuf},
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictCorrectionResult {
    pub moved: usize,
    pub kept_path: String,
    pub source_path: String,
    pub destination_path: String,
    pub operation: String,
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

fn require_package(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|value| value.eq_ignore_ascii_case("package"))
        .unwrap_or(false)
}

fn canonical_package_inside_root(root: &Path, raw: &str, label: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(raw.trim())
        .canonicalize()
        .map_err(|error| format!("Could not resolve {label} package: {error}"))?;
    if !path.is_file() || !path.starts_with(root) || !require_package(&path) {
        return Err(format!(
            "The {label} package must be a .package file inside the selected Mods root."
        ));
    }
    Ok(path)
}

fn relative_text(path: &Path) -> String {
    path.to_string_lossy().replace('/', "\\")
}

/// Verified no-overwrite transfer, mirroring quarantine: hard-link first
/// (atomic, fails if the destination appeared), verified copy as fallback.
pub(crate) fn transfer_no_replace(
    source: &Path,
    destination: &Path,
    hash: &str,
    size: u64,
) -> Result<(), String> {
    if destination.exists() {
        return Err(format!(
            "Destination already exists: {}",
            destination.display()
        ));
    }
    let (source_hash, source_size) = sha256_file(source)
        .map_err(|error| format!("Could not verify transfer source: {error}"))?;
    if !source_hash.eq_ignore_ascii_case(hash) || source_size != size {
        return Err("Transfer source changed before the move.".into());
    }
    let parent = destination
        .parent()
        .ok_or("Transfer destination has no parent.")?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create destination folder: {error}"))?;

    match fs::hard_link(source, destination) {
        Ok(()) => {
            let destination_ok = sha256_file(destination)
                .map(|(actual, n)| actual.eq_ignore_ascii_case(hash) && n == size)
                .unwrap_or(false);
            if !destination_ok {
                let _ = fs::remove_file(destination);
                return Err("Hard-linked destination failed identity verification.".into());
            }
            if let Err(error) = fs::remove_file(source) {
                let _ = fs::remove_file(destination);
                return Err(format!("Could not unlink transfer source: {error}"));
            }
            Ok(())
        }
        Err(link_error) => {
            let mut input = File::open(source)
                .map_err(|error| format!("Could not open transfer source: {error}"))?;
            let mut output = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(destination)
                .map_err(|error| format!("Destination appeared during transfer: {error}"))?;
            let copied = match io::copy(&mut input, &mut output) {
                Ok(copied) => copied,
                Err(error) => {
                    drop(output);
                    let _ = fs::remove_file(destination);
                    return Err(format!("Could not copy transfer data: {error}"));
                }
            };
            if let Err(error) = output.sync_all() {
                drop(output);
                let _ = fs::remove_file(destination);
                return Err(format!("Could not flush transfer destination: {error}"));
            }
            drop(output);
            if copied != size {
                let _ = fs::remove_file(destination);
                return Err(format!(
                    "Copied byte count changed ({copied} != {size})."
                ));
            }
            let destination_ok = sha256_file(destination)
                .map(|(actual, n)| actual.eq_ignore_ascii_case(hash) && n == size)
                .unwrap_or(false);
            if !destination_ok {
                let _ = fs::remove_file(destination);
                return Err("Copied destination failed identity verification.".into());
            }
            if let Err(error) = fs::remove_file(source) {
                let _ = fs::remove_file(destination);
                return Err(format!(
                    "Transfer copy succeeded but source removal failed ({error}); hard-link fallback reason: {link_error}"
                ));
            }
            Ok(())
        }
    }
}

/// Move the losing side of a conflict correction to a folder the user picked
/// outside `Packages` (inside Mods but outside Packages, or anywhere else).
/// Quarantine remains the recommended reversible default and uses its own
/// manifest machinery; this path is logged as a manual operation so the
/// Structure undo can bring the package back.
#[tauri::command]
pub fn move_conflict_package(
    folder: String,
    keep_path: String,
    move_path: String,
    destination_folder: String,
) -> Result<ConflictCorrectionResult, String> {
    let root = canonical_root(&folder)?;
    ensure_writable(&root)?;
    let keep = canonical_package_inside_root(&root, &keep_path, "kept")?;
    let source = canonical_package_inside_root(&root, &move_path, "moved")?;
    if keep == source {
        return Err("The kept and moved packages are the same file.".into());
    }
    let source_relative = source
        .strip_prefix(&root)
        .map_err(|_| "Moved package is outside the Mods root.".to_string())?
        .to_path_buf();
    let profile = active_profile(&load_workspace_for_root(&root));
    if is_protected(&relative_text(&source_relative), &profile) {
        return Err(
            "The package to move is inside a protected folder. Unprotect it first.".into(),
        );
    }

    let destination_input = PathBuf::from(destination_folder.trim());
    let destination_meta = fs::symlink_metadata(&destination_input)
        .map_err(|error| format!("Could not inspect destination folder: {error}"))?;
    if destination_meta.file_type().is_symlink() {
        return Err("Destination folder is a symbolic link; choose the real folder.".into());
    }
    let destination_dir = destination_input
        .canonicalize()
        .map_err(|error| format!("Could not resolve destination folder: {error}"))?;
    if !destination_dir.is_dir() {
        return Err("Destination is not a folder.".into());
    }
    if destination_dir == root {
        return Err(
            "Choose a folder outside Packages, not the Mods root itself, so the package stops loading."
                .into(),
        );
    }
    if destination_dir.starts_with(root.join("Packages")) {
        return Err(
            "Destination is inside Packages, so the package could still load and conflict. Choose Quarantine or a folder outside Packages."
                .into(),
        );
    }
    if source.parent() == Some(destination_dir.as_path()) {
        return Err("The package is already in that folder.".into());
    }
    let file_name = source
        .file_name()
        .ok_or("Moved package has no file name.")?
        .to_os_string();
    let destination = destination_dir.join(&file_name);
    if destination.exists() {
        return Err(format!(
            "A file with the same name already exists in the destination: {}",
            destination.display()
        ));
    }

    let (hash, size) = sha256_file(&source)
        .map_err(|error| format!("Could not hash the package to move: {error}"))?;
    transfer_no_replace(&source, &destination, &hash, size)?;

    // Destination is stored relative when inside the root and absolute when
    // outside it, so the manual-operation undo can find the file either way.
    let destination_record = destination
        .strip_prefix(&root)
        .map(relative_text)
        .unwrap_or_else(|_| destination.to_string_lossy().into_owned());
    let record = ManualOperationRecord {
        created_at: Local::now().to_rfc3339(),
        operation: "conflict_correction_move".to_string(),
        source_relative_path: Some(relative_text(&source_relative)),
        destination_relative_path: Some(destination_record),
        sha256: Some(hash.clone()),
        size: Some(size),
        backup_path: None,
    };
    if let Err(error) = append_log(&root, &record) {
        // Roll the move back rather than leave an unlogged relocation.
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
    let _ = update_package_metadata_paths(&root, &[(hash, destination.clone())]);

    Ok(ConflictCorrectionResult {
        moved: 1,
        kept_path: keep.to_string_lossy().into_owned(),
        source_path: source.to_string_lossy().into_owned(),
        destination_path: destination.to_string_lossy().into_owned(),
        operation: "conflict_correction_move".to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace::{save_workspace, WorkspaceStore};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn fixture() -> (PathBuf, PathBuf, PathBuf, PathBuf) {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!("s3cc-conflict-correction-{nonce}"));
        let root = base.join("Mods");
        fs::create_dir_all(root.join("Packages").join("Hair")).unwrap();
        fs::create_dir_all(root.join("Disabled")).unwrap();
        fs::create_dir_all(base.join("Elsewhere")).unwrap();
        let keep = root.join("Packages").join("Hair").join("keep.package");
        let loser = root.join("Packages").join("Hair").join("loser.package");
        fs::write(&keep, b"keep-bytes").unwrap();
        fs::write(&loser, b"loser-bytes").unwrap();
        let root = root.canonicalize().unwrap();
        let keep = root.join("Packages").join("Hair").join("keep.package");
        let loser = root.join("Packages").join("Hair").join("loser.package");
        (base, root, keep, loser)
    }

    fn text(path: &Path) -> String {
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn keep_b_move_a_to_folder_outside_packages() {
        let (base, root, keep, loser) = fixture();
        // Keep B (loser file stays), move A (keep file) out: both directions
        // go through the same command with swapped roles.
        let result = move_conflict_package(
            text(&root),
            text(&loser),
            text(&keep),
            text(&base.join("Elsewhere")),
        )
        .unwrap();
        assert_eq!(result.moved, 1);
        assert!(loser.is_file());
        assert!(!keep.exists());
        assert_eq!(
            fs::read(base.join("Elsewhere").join("keep.package")).unwrap(),
            b"keep-bytes"
        );
        let records = crate::structure_manager::list_manual_operations(text(&root)).unwrap();
        assert_eq!(records.len(), 1);
        assert_eq!(records[0].operation, "conflict_correction_move");
        // Undo brings it back from outside the root.
        crate::structure_manager::undo_last_manual_operation(text(&root)).unwrap();
        assert_eq!(fs::read(&keep).unwrap(), b"keep-bytes");
        assert!(!base.join("Elsewhere").join("keep.package").exists());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn keep_a_move_b_to_quarantine() {
        // The correction's default destination reuses the quarantine
        // plan/executor with only the non-kept side selected.
        let (base, root, keep, loser) = fixture();
        let plan = crate::quarantine::build_quarantine_plan(
            text(&root),
            vec![text(&loser)],
        )
        .unwrap();
        assert!(plan.can_execute);
        let result = crate::quarantine::execute_quarantine(
            text(&root),
            vec![text(&loser)],
            Some(plan.quarantine_root),
        )
        .unwrap();
        assert_eq!(result.moved, 1);
        assert_eq!(fs::read(&keep).unwrap(), b"keep-bytes");
        assert!(!loser.exists());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn move_inside_root_outside_packages_works() {
        let (base, root, keep, loser) = fixture();
        move_conflict_package(
            text(&root),
            text(&keep),
            text(&loser),
            text(&root.join("Disabled")),
        )
        .unwrap();
        assert!(keep.is_file());
        assert!(root.join("Disabled").join("loser.package").is_file());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn collision_and_packages_destination_are_blocked() {
        let (base, root, keep, loser) = fixture();
        fs::write(base.join("Elsewhere").join("loser.package"), b"existing").unwrap();
        assert!(move_conflict_package(
            text(&root),
            text(&keep),
            text(&loser),
            text(&base.join("Elsewhere")),
        )
        .is_err());
        assert_eq!(fs::read(&loser).unwrap(), b"loser-bytes");
        assert_eq!(
            fs::read(base.join("Elsewhere").join("loser.package")).unwrap(),
            b"existing"
        );
        // Inside Packages would keep loading: blocked.
        assert!(move_conflict_package(
            text(&root),
            text(&keep),
            text(&loser),
            text(&root.join("Packages")),
        )
        .is_err());
        assert!(loser.is_file());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn protected_and_read_only_are_blocked() {
        let (base, root, keep, loser) = fixture();
        let mut store = WorkspaceStore::default();
        store.profiles[0].protected_folders = vec![r"Packages\Hair".to_string()];
        save_workspace(text(&root), store).unwrap();
        assert!(move_conflict_package(
            text(&root),
            text(&keep),
            text(&loser),
            text(&base.join("Elsewhere")),
        )
        .is_err());
        assert!(loser.is_file());

        let mut store = WorkspaceStore::default();
        store.read_only = true;
        save_workspace(text(&root), store).unwrap();
        assert!(move_conflict_package(
            text(&root),
            text(&keep),
            text(&loser),
            text(&base.join("Elsewhere")),
        )
        .is_err());
        assert!(loser.is_file());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn same_file_is_blocked() {
        let (base, root, keep, _loser) = fixture();
        assert!(move_conflict_package(
            text(&root),
            text(&keep),
            text(&keep),
            text(&base.join("Elsewhere")),
        )
        .is_err());
        assert!(keep.is_file());
        let _ = fs::remove_dir_all(&base);
    }
}
