use crate::{manifest::read_manifest, workspace::ensure_writable};
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreHistoryItem {
    pub path: String,
    pub file_name: String,
    pub status: String,
    pub created_at: String,
    pub modified_unix_ms: u64,
    pub files: usize,
    pub root: Option<String>,
    pub matches_selected_root: bool,
    pub valid: bool,
    pub error: Option<String>,
}

fn manifests_dir(root: &Path) -> PathBuf {
    root.parent()
        .unwrap_or(root)
        .join("S3CC Manager")
        .join("Restore Manifests")
}

fn legacy_manifests_dir(root: &Path) -> PathBuf {
    crate::app_data::legacy_base_dir(root).join("Restore Manifests")
}

fn collect_directory(
    directory: &Path,
    root: &Path,
    items: &mut Vec<RestoreHistoryItem>,
) -> Result<(), String> {
    if !directory.is_dir() {
        return Ok(());
    }

    for entry in fs::read_dir(directory)
        .map_err(|error| format!("Could not list {}: {error}", directory.display()))?
    {
        let entry = match entry {
            Ok(entry) => entry,
            Err(_) => continue,
        };
        let path = entry.path();
        if !path.is_file()
            || !path
                .extension()
                .and_then(|value| value.to_str())
                .map(|value| value.eq_ignore_ascii_case("txt"))
                .unwrap_or(false)
        {
            continue;
        }

        let metadata = fs::metadata(&path).ok();
        let modified_unix_ms = metadata
            .and_then(|metadata| metadata.modified().ok())
            .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis().min(u64::MAX as u128) as u64)
            .unwrap_or(0);

        let file_name = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("manifest.txt")
            .to_string();

        match read_manifest(&path) {
            Ok(manifest) => {
                let manifest_root = manifest.root.canonicalize().ok();
                items.push(RestoreHistoryItem {
                    path: path.to_string_lossy().to_string(),
                    file_name,
                    status: manifest.status,
                    created_at: manifest.created_at,
                    modified_unix_ms,
                    files: manifest.entries.len(),
                    root: Some(manifest.root.to_string_lossy().to_string()),
                    matches_selected_root: manifest_root
                        .as_ref()
                        .map(|manifest_root| manifest_root == root)
                        .unwrap_or(false),
                    valid: true,
                    error: None,
                });
            }
            Err(error) => items.push(RestoreHistoryItem {
                path: path.to_string_lossy().to_string(),
                file_name,
                status: "INVALID".to_string(),
                created_at: String::new(),
                modified_unix_ms,
                files: 0,
                root: None,
                matches_selected_root: false,
                valid: false,
                error: Some(error),
            }),
        }
    }

    Ok(())
}

#[tauri::command]
pub fn list_restore_history(folder: String) -> Result<Vec<RestoreHistoryItem>, String> {
    let root = PathBuf::from(folder.trim())
        .canonicalize()
        .map_err(|error| format!("Could not resolve restore root: {error}"))?;

    let mut items = Vec::new();
    collect_directory(&manifests_dir(&root), &root, &mut items)?;
    collect_directory(&legacy_manifests_dir(&root), &root, &mut items)?;

    items.sort_by_key(|item| std::cmp::Reverse(item.modified_unix_ms));
    Ok(items)
}

fn validated_restore_record(root: &Path, input: &str) -> Result<PathBuf, String> {
    let supplied = PathBuf::from(input.trim());
    let metadata = fs::symlink_metadata(&supplied)
        .map_err(|error| format!("Could not inspect restore record: {error}"))?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err("Restore record is not a regular file.".into());
    }
    if !supplied
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.eq_ignore_ascii_case("txt"))
        .unwrap_or(false)
    {
        return Err("Restore record must be a .txt file.".into());
    }
    let canonical = supplied
        .canonicalize()
        .map_err(|error| format!("Could not resolve restore record: {error}"))?;
    let parent = canonical
        .parent()
        .ok_or_else(|| "Restore record has no parent folder.".to_string())?;
    let allowed = [manifests_dir(root), legacy_manifests_dir(root)]
        .into_iter()
        .filter_map(|directory| directory.canonicalize().ok())
        .any(|directory| directory == parent);
    if !allowed {
        return Err("Restore record is outside its expected directory.".into());
    }
    Ok(canonical)
}

#[tauri::command]
pub fn delete_restore_history_record(folder: String, path: String) -> Result<(), String> {
    let root = PathBuf::from(folder.trim())
        .canonicalize()
        .map_err(|error| format!("Could not resolve restore root: {error}"))?;
    ensure_writable(&root)?;
    let record = validated_restore_record(&root, &path)?;
    if let Ok(manifest) = read_manifest(&record) {
        if matches!(manifest.status.as_str(), "PENDING" | "RESTORE_ROLLBACK_INCOMPLETE") {
            return Err(
                "This restore record is needed to recover an interrupted operation and cannot be deleted yet."
                    .into(),
            );
        }
    }
    fs::remove_file(&record)
        .map_err(|error| format!("Could not delete restore record {}: {error}", record.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn isolated_mods_root(tag: &str) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!(
            "s3cc-restore-history-{tag}-{}-{nonce}",
            std::process::id()
        ));
        let mods = base.join("Mods");
        fs::create_dir_all(&mods).unwrap();
        mods
    }

    fn manifest_text(root: &Path, status: &str) -> String {
        format!(
            "S3CC MANAGER RESTORE MANIFEST\nversion=1\ncreated_at=2026-12-08T00:00:00-03:00\norganization_language=en\nroot={}\nstatus={status}\nfiles=0\ncreated_directories=0\n",
            root.display()
        )
    }

    fn cleanup(mods: &Path) {
        if let Some(parent) = mods.parent() {
            let _ = fs::remove_dir_all(parent);
        }
    }

    #[test]
    fn deletes_only_restore_record_and_allows_invalid_record() {
        let mods = isolated_mods_root("delete");
        let package = mods.join("keep.package");
        fs::write(&package, b"keep-me").unwrap();
        let directory = manifests_dir(&mods);
        fs::create_dir_all(&directory).unwrap();
        let record = directory.join("complete.txt");
        fs::write(&record, manifest_text(&mods, "COMPLETE")).unwrap();
        let invalid = directory.join("invalid.txt");
        fs::write(&invalid, "not a manifest").unwrap();

        delete_restore_history_record(
            mods.to_string_lossy().into_owned(),
            record.to_string_lossy().into_owned(),
        )
        .unwrap();
        delete_restore_history_record(
            mods.to_string_lossy().into_owned(),
            invalid.to_string_lossy().into_owned(),
        )
        .unwrap();

        assert!(!record.exists());
        assert!(!invalid.exists());
        assert_eq!(fs::read(&package).unwrap(), b"keep-me");
        cleanup(&mods);
    }

    #[test]
    fn rejects_restore_record_outside_history_directory() {
        let mods = isolated_mods_root("outside");
        let outside = mods.join("outside.txt");
        fs::write(&outside, manifest_text(&mods, "COMPLETE")).unwrap();

        assert!(delete_restore_history_record(
            mods.to_string_lossy().into_owned(),
            outside.to_string_lossy().into_owned(),
        )
        .is_err());
        assert!(outside.is_file());
        cleanup(&mods);
    }

    #[test]
    fn refuses_to_delete_pending_restore_record() {
        let mods = isolated_mods_root("pending");
        let directory = manifests_dir(&mods);
        fs::create_dir_all(&directory).unwrap();
        let record = directory.join("pending.txt");
        fs::write(&record, manifest_text(&mods, "PENDING")).unwrap();

        assert!(delete_restore_history_record(
            mods.to_string_lossy().into_owned(),
            record.to_string_lossy().into_owned(),
        )
        .is_err());
        assert!(record.is_file());
        cleanup(&mods);
    }
}
