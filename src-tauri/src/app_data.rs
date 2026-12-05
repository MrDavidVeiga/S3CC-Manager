//! Location of the Manager's own working data next to the Mods root.
//!
//! Older builds (published as "S3CC Organizer") stored their data in a sibling
//! folder named `S3CC Organizer`. Current builds use `S3CC Manager`. The first
//! time a subfolder is requested, an existing legacy subfolder is moved into the
//! new location so quarantines, snapshots, reviews and manifests keep working.
//! If the move is not possible (locked folder, permissions), the legacy
//! subfolder keeps being used so no user data becomes unreachable.

use std::{
    fs,
    path::{Path, PathBuf},
};

pub const DATA_DIR_NAME: &str = "S3CC Manager";
pub const LEGACY_DATA_DIR_NAME: &str = "S3CC Organizer";

fn parent_of(root: &Path) -> &Path {
    root.parent().unwrap_or(root)
}

/// Base data folder (`<parent of Mods root>/S3CC Manager`).
pub fn base_dir(root: &Path) -> PathBuf {
    parent_of(root).join(DATA_DIR_NAME)
}

/// Legacy base data folder (`<parent of Mods root>/S3CC Organizer`).
pub fn legacy_base_dir(root: &Path) -> PathBuf {
    parent_of(root).join(LEGACY_DATA_DIR_NAME)
}

/// Returns `<data dir>/<name>`, migrating `S3CC Organizer/<name>` when needed.
pub fn subdir(root: &Path, name: &str) -> PathBuf {
    let current = base_dir(root).join(name);
    let legacy = legacy_base_dir(root).join(name);
    if current.exists() || !legacy.exists() {
        return current;
    }
    if fs::create_dir_all(base_dir(root)).is_ok() && fs::rename(&legacy, &current).is_ok() {
        // Remove the legacy base when it became empty; ignore failures.
        let _ = fs::remove_dir(legacy_base_dir(root));
        return current;
    }
    legacy
}

/// True when `path` lives inside a Manager data folder (current or legacy).
pub fn is_data_path(path: &Path) -> bool {
    path.components().any(|component| {
        let text = component.as_os_str().to_string_lossy();
        text == DATA_DIR_NAME || text == LEGACY_DATA_DIR_NAME
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(tag: &str) -> PathBuf {
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!("s3cc-manager-appdata-{tag}-{nonce}"));
        let mods = base.join("Mods");
        fs::create_dir_all(&mods).unwrap();
        mods
    }

    #[test]
    fn migrates_legacy_subfolder() {
        let mods = temp_root("migrate");
        let legacy = legacy_base_dir(&mods).join("Snapshots");
        fs::create_dir_all(&legacy).unwrap();
        fs::write(legacy.join("a.json"), "{}").unwrap();

        let resolved = subdir(&mods, "Snapshots");
        assert_eq!(resolved, base_dir(&mods).join("Snapshots"));
        assert!(resolved.join("a.json").is_file());
        assert!(!legacy.exists());
        let _ = fs::remove_dir_all(mods.parent().unwrap());
    }

    #[test]
    fn keeps_current_when_both_exist() {
        let mods = temp_root("both");
        fs::create_dir_all(legacy_base_dir(&mods).join("Review")).unwrap();
        fs::create_dir_all(base_dir(&mods).join("Review")).unwrap();
        assert_eq!(subdir(&mods, "Review"), base_dir(&mods).join("Review"));
        let _ = fs::remove_dir_all(mods.parent().unwrap());
    }

    #[test]
    fn recognizes_data_paths() {
        assert!(is_data_path(Path::new("C:/Sims3/S3CC Manager/Exports/x.package")));
        assert!(is_data_path(Path::new("C:/Sims3/S3CC Organizer/Quarantine/x.package")));
        assert!(!is_data_path(Path::new("C:/Sims3/Mods/Packages/x.package")));
    }
}
