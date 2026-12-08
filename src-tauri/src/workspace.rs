use crate::manifest::sha256_file;
use chrono::Local;
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

const STORE_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CustomRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub category: Option<String>,
    pub sub_category: Option<String>,
    pub detected_from: Option<String>,
    pub name_contains: Option<String>,
    pub path_contains: Option<String>,
    pub destination: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CatalogPathConfig {
    pub path: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizationProfile {
    pub id: String,
    pub name: String,
    pub destination_prefix: String,
    pub rules: Vec<CustomRule>,
    pub protected_folders: Vec<String>,
    #[serde(default)]
    pub catalog_sources: Vec<CatalogPathConfig>,
    #[serde(default)]
    pub catalog_ignored: Vec<CatalogPathConfig>,
    #[serde(default)]
    pub catalog_master_file: String,
    #[serde(default = "default_catalog_backup_limit")]
    pub catalog_backup_limit: u32,
    #[serde(default)]
    pub catalog_autosave: bool,
}

fn default_catalog_backup_limit() -> u32 { 5 }

impl Default for OrganizationProfile {
    fn default() -> Self {
        Self {
            id: "default".to_string(),
            name: "Default".to_string(),
            destination_prefix: String::new(),
            rules: Vec::new(),
            protected_folders: Vec::new(),
            catalog_sources: Vec::new(),
            catalog_ignored: Vec::new(),
            catalog_master_file: String::new(),
            catalog_backup_limit: default_catalog_backup_limit(),
            catalog_autosave: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PackageMetadata {
    pub sha256: String,
    pub last_path: String,
    pub tags: Vec<String>,
    pub test_status: String,
    pub favorite: bool,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ManualClassification {
    pub sha256: String,
    pub last_path: String,
    pub destination: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceStore {
    pub version: u32,
    pub read_only: bool,
    pub active_profile_id: String,
    pub profiles: Vec<OrganizationProfile>,
    pub package_metadata: BTreeMap<String, PackageMetadata>,
    #[serde(default)]
    pub manual_classifications: BTreeMap<String, ManualClassification>,
}

impl Default for WorkspaceStore {
    fn default() -> Self {
        Self {
            version: STORE_VERSION,
            read_only: false,
            active_profile_id: "default".to_string(),
            profiles: vec![OrganizationProfile::default()],
            package_metadata: BTreeMap::new(),
            manual_classifications: BTreeMap::new(),
        }
    }
}

fn canonical_root(folder: &str) -> Result<PathBuf, String> {
    let root = PathBuf::from(folder.trim())
        .canonicalize()
        .map_err(|error| format!("Could not resolve selected root: {error}"))?;
    if !root.is_dir() {
        return Err(format!("Selected root is not a directory: {}", root.display()));
    }
    Ok(root)
}

fn is_package(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|value| value.eq_ignore_ascii_case("package"))
        .unwrap_or(false)
}


fn valid_destination_component(value: &str) -> bool {
    if value.is_empty() || value == "." || value == ".." || value.ends_with(' ') || value.ends_with('.') {
        return false;
    }
    if value.chars().any(|ch| ch < '\u{20}' || matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')) {
        return false;
    }
    let stem = value.split('.').next().unwrap_or(value).trim().to_ascii_uppercase();
    if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") {
        return false;
    }
    if stem.len() == 4
        && (stem.starts_with("COM") || stem.starts_with("LPT"))
        && stem.as_bytes()[3].is_ascii_digit()
        && stem.as_bytes()[3] != b'0'
    {
        return false;
    }
    true
}

fn validate_manual_destination(value: &str) -> Result<String, String> {
    let normalized = value.replace('/', "\\").trim_matches('\\').trim().to_string();
    if normalized.is_empty() {
        return Ok(normalized);
    }
    let parts = normalized.split('\\').collect::<Vec<_>>();
    if parts.is_empty() || parts.iter().any(|part| !valid_destination_component(part.trim())) {
        return Err("Manual destination contains an unsafe or invalid Windows folder component.".to_string());
    }
    Ok(parts.into_iter().map(str::trim).collect::<Vec<_>>().join("\\"))
}

fn store_path(root: &Path) -> PathBuf {
    crate::app_data::subdir(root, "Workspace")
        .join("workspace-v1.json")
}

fn load_from_root(root: &Path) -> WorkspaceStore {
    let path = store_path(root);
    let Ok(text) = fs::read_to_string(path) else {
        return WorkspaceStore::default();
    };
    let Ok(mut store) = serde_json::from_str::<WorkspaceStore>(&text) else {
        return WorkspaceStore::default();
    };
    if store.version != STORE_VERSION {
        return WorkspaceStore::default();
    }
    if !store.profiles.iter().any(|profile| profile.id == "default") {
        store.profiles.insert(0, OrganizationProfile::default());
    }
    if !store
        .profiles
        .iter()
        .any(|profile| profile.id == store.active_profile_id)
    {
        store.active_profile_id = "default".to_string();
    }
    store
}

fn save_to_root(root: &Path, store: &WorkspaceStore) -> Result<(), String> {
    let path = store_path(root);
    let parent = path
        .parent()
        .ok_or_else(|| "Workspace store has no parent.".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create workspace directory: {error}"))?;
    let temp = parent.join(".workspace-v1.json.tmp");
    let data = serde_json::to_vec_pretty(store)
        .map_err(|error| format!("Could not serialize workspace: {error}"))?;
    fs::write(&temp, data)
        .map_err(|error| format!("Could not write workspace temp file: {error}"))?;
    #[cfg(windows)]
    {
        if path.exists() {
            fs::remove_file(&path)
                .map_err(|error| format!("Could not replace workspace store: {error}"))?;
        }
    }
    fs::rename(&temp, &path)
        .map_err(|error| format!("Could not commit workspace store: {error}"))
}

pub fn load_workspace_for_root(root: &Path) -> WorkspaceStore {
    load_from_root(root)
}

pub fn active_profile(store: &WorkspaceStore) -> OrganizationProfile {
    store
        .profiles
        .iter()
        .find(|profile| profile.id == store.active_profile_id)
        .cloned()
        .unwrap_or_default()
}

fn relative_metadata_path(root: &Path, destination: &Path) -> String {
    if let Ok(relative) = destination.strip_prefix(root) {
        return relative.to_string_lossy().replace('/', "\\");
    }
    // Quarantine lives beside the Mods root; keep an accurate ../ path so a
    // later restore can replace it with the in-root path again.
    let mut relative = PathBuf::from("..");
    if let Some(parent) = root.parent() {
        if let Ok(rest) = destination.strip_prefix(parent) {
            relative.push(rest);
            return relative.to_string_lossy().replace('/', "\\");
        }
    }
    destination.to_string_lossy().replace('/', "\\")
}

fn apply_package_metadata_paths(
    store: &mut WorkspaceStore,
    root: &Path,
    moves: &[(String, PathBuf)],
) -> usize {
    let mut changed = 0;
    for (sha256, destination) in moves {
        let key = store
            .package_metadata
            .keys()
            .find(|key| key.eq_ignore_ascii_case(sha256))
            .cloned();
        let Some(key) = key else { continue };
        let last_path = relative_metadata_path(root, destination);
        if let Some(meta) = store.package_metadata.get_mut(&key) {
            if meta.last_path != last_path {
                meta.last_path = last_path;
                meta.updated_at = Local::now().to_rfc3339();
                changed += 1;
            }
        }
    }
    changed
}

/// Keep favorite/test-status annotations findable after the Manager itself
/// moves a package: the UI matches metadata by last_path (it does not hash
/// the whole scan), while the record stays keyed by SHA-256.
pub fn update_package_metadata_paths(
    root: &Path,
    moves: &[(String, PathBuf)],
) -> Result<usize, String> {
    if moves.is_empty() {
        return Ok(0);
    }
    let mut store = load_from_root(root);
    if store.package_metadata.is_empty() {
        return Ok(0);
    }
    let changed = apply_package_metadata_paths(&mut store, root, moves);
    if changed > 0 {
        save_to_root(root, &store)?;
    }
    Ok(changed)
}

pub fn ensure_writable(root: &Path) -> Result<(), String> {
    if load_from_root(root).read_only {
        Err("The Manager is in read-only mode for this Mods root.".to_string())
    } else {
        Ok(())
    }
}

pub fn normalize_relative_text(value: &str) -> String {
    value.replace('/', "\\").trim_matches('\\').to_ascii_lowercase()
}

pub fn is_protected(relative_path: &str, profile: &OrganizationProfile) -> bool {
    let relative = normalize_relative_text(relative_path);
    profile.protected_folders.iter().any(|folder| {
        let protected = normalize_relative_text(folder);
        !protected.is_empty()
            && (relative == protected
                || relative.starts_with(&format!("{protected}\\"))
                // "NRaas" also protects "Packages\NRaas\..." at any depth.
                || relative.contains(&format!("\\{protected}\\")))
    })
}

pub fn matching_rule<'a>(
    profile: &'a OrganizationProfile,
    name: &str,
    relative_path: &str,
    category: Option<&str>,
    sub_category: Option<&str>,
    detected_from: &[String],
) -> Option<&'a CustomRule> {
    let name_lower = name.to_ascii_lowercase();
    let path_lower = relative_path.to_ascii_lowercase();
    profile.rules.iter().find(|rule| {
        if !rule.enabled || rule.destination.trim().is_empty() {
            return false;
        }
        if let Some(expected) = &rule.category {
            if category.map(|v| !v.eq_ignore_ascii_case(expected)).unwrap_or(true) {
                return false;
            }
        }
        if let Some(expected) = &rule.sub_category {
            if sub_category.map(|v| !v.eq_ignore_ascii_case(expected)).unwrap_or(true) {
                return false;
            }
        }
        if let Some(expected) = &rule.detected_from {
            if !detected_from.iter().any(|v| v.eq_ignore_ascii_case(expected)) {
                return false;
            }
        }
        if let Some(expected) = &rule.name_contains {
            if !name_lower.contains(&expected.to_ascii_lowercase()) {
                return false;
            }
        }
        if let Some(expected) = &rule.path_contains {
            if !path_lower.contains(&expected.to_ascii_lowercase()) {
                return false;
            }
        }
        true
    })
}

pub fn split_destination(value: &str) -> Vec<String> {
    value
        .replace('/', "\\")
        .split('\\')
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect()
}

#[tauri::command]
pub fn load_workspace(folder: String) -> Result<WorkspaceStore, String> {
    let root = canonical_root(&folder)?;
    Ok(load_from_root(&root))
}

#[tauri::command]
pub fn save_workspace(folder: String, store: WorkspaceStore) -> Result<WorkspaceStore, String> {
    let root = canonical_root(&folder)?;
    let mut normalized = store;
    normalized.version = STORE_VERSION;
    if !normalized.profiles.iter().any(|profile| profile.id == "default") {
        normalized.profiles.insert(0, OrganizationProfile::default());
    }
    if !normalized
        .profiles
        .iter()
        .any(|profile| profile.id == normalized.active_profile_id)
    {
        normalized.active_profile_id = "default".to_string();
    }
    save_to_root(&root, &normalized)?;
    Ok(normalized)
}

#[tauri::command]
pub fn set_read_only(folder: String, read_only: bool) -> Result<WorkspaceStore, String> {
    let root = canonical_root(&folder)?;
    let mut store = load_from_root(&root);
    store.read_only = read_only;
    save_to_root(&root, &store)?;
    Ok(store)
}

#[tauri::command]
pub fn set_package_metadata(
    folder: String,
    package_path: String,
    tags: Vec<String>,
    test_status: String,
    favorite: bool,
) -> Result<WorkspaceStore, String> {
    let root = canonical_root(&folder)?;
    let path = PathBuf::from(package_path.trim())
        .canonicalize()
        .map_err(|error| format!("Could not resolve package: {error}"))?;
    if !path.starts_with(&root) || !path.is_file() || !is_package(&path) {
        return Err("Package is outside the selected root or is not a .package file.".to_string());
    }
    let (sha256, _) = sha256_file(&path)
        .map_err(|error| format!("Could not hash package: {error}"))?;
    let mut store = load_from_root(&root);
    let mut normalized_tags = tags
        .into_iter()
        .map(|tag| tag.trim().to_string())
        .filter(|tag| !tag.is_empty())
        .collect::<Vec<_>>();
    normalized_tags.sort_by_key(|tag| tag.to_ascii_lowercase());
    normalized_tags.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
    store.package_metadata.insert(
        sha256.clone(),
        PackageMetadata {
            sha256,
            last_path: path
                .strip_prefix(&root)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('/', "\\"),
            tags: normalized_tags,
            test_status: test_status.trim().to_string(),
            favorite,
            updated_at: Local::now().to_rfc3339(),
        },
    );
    save_to_root(&root, &store)?;
    Ok(store)
}

#[tauri::command]
pub fn set_manual_classification(
    folder: String,
    package_path: String,
    destination: String,
) -> Result<WorkspaceStore, String> {
    let root = canonical_root(&folder)?;
    let path = PathBuf::from(package_path.trim())
        .canonicalize()
        .map_err(|error| format!("Could not resolve package: {error}"))?;
    if !path.starts_with(&root) || !path.is_file() || !is_package(&path) {
        return Err("Package is outside the selected root or is not a .package file.".to_string());
    }

    let (sha256, _) = sha256_file(&path)
        .map_err(|error| format!("Could not hash package: {error}"))?;
    let mut store = load_from_root(&root);
    let destination = validate_manual_destination(&destination)?;

    if destination.is_empty() {
        store.manual_classifications.remove(&sha256);
    } else {
        store.manual_classifications.insert(
            sha256.clone(),
            ManualClassification {
                sha256,
                last_path: path
                    .strip_prefix(&root)
                    .unwrap_or(&path)
                    .to_string_lossy()
                    .replace('/', "\\"),
                destination,
                updated_at: Local::now().to_rfc3339(),
            },
        );
    }

    save_to_root(&root, &store)?;
    Ok(store)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protected_folder_matches_descendants() {
        let profile = OrganizationProfile {
            protected_folders: vec!["NRaas".to_string()],
            ..OrganizationProfile::default()
        };
        assert!(is_protected(r"NRaas\MasterController.package", &profile));
        assert!(!is_protected(r"CAS\Hair.package", &profile));
        assert!(is_protected(r"Packages\NRaas\MasterController.package", &profile));
        assert!(!is_protected(r"Packages\NRaasFake\Mod.package", &profile));
    }

    #[test]
    fn manual_destination_rejects_traversal_and_windows_reserved_names() {
        assert!(validate_manual_destination(r"CAS\Sliders\Body").is_ok());
        assert!(validate_manual_destination(r"CAS\..\Elsewhere").is_err());
        assert!(validate_manual_destination(r"CAS\CON").is_err());
        assert!(validate_manual_destination(r"C:\Mods").is_err());
    }

    #[test]
    fn custom_rule_can_match_catalog_fields() {
        let profile = OrganizationProfile {
            rules: vec![CustomRule {
                id: "r1".into(),
                name: "Hair".into(),
                enabled: true,
                category: Some("CAS".into()),
                sub_category: Some("Hair".into()),
                destination: r"Creators\Hair".into(),
                ..CustomRule::default()
            }],
            ..OrganizationProfile::default()
        };
        assert!(matching_rule(&profile, "a.package", "x", Some("CAS"), Some("Hair"), &[]).is_some());
    }

    #[test]
    fn metadata_last_path_follows_manager_moves() {
        let root = Path::new("/home/david/The Sims 3/Mods");
        let mut store = WorkspaceStore::default();
        store.package_metadata.insert(
            "ABC123".to_string(),
            PackageMetadata {
                sha256: "ABC123".to_string(),
                last_path: r"Packages\Old\hair.package".to_string(),
                test_status: "working".to_string(),
                favorite: true,
                ..PackageMetadata::default()
            },
        );
        let destination = root.join("Packages/CAS/Hair/hair.package");
        let changed = apply_package_metadata_paths(
            &mut store,
            root,
            &[("abc123".to_string(), destination)],
        );
        assert_eq!(changed, 1);
        assert_eq!(
            store.package_metadata["ABC123"].last_path,
            r"Packages\CAS\Hair\hair.package"
        );
        assert!(store.package_metadata["ABC123"].favorite);
        assert_eq!(store.package_metadata["ABC123"].test_status, "working");

        // Quarantine destination beside the root, then back inside on restore.
        let quarantined = root
            .parent()
            .unwrap()
            .join("S3CC Manager/Quarantine/session/Packages/CAS/Hair/hair.package");
        apply_package_metadata_paths(&mut store, root, &[("ABC123".to_string(), quarantined)]);
        assert_eq!(
            store.package_metadata["ABC123"].last_path,
            r"..\S3CC Manager\Quarantine\session\Packages\CAS\Hair\hair.package"
        );
        // Unknown hashes are ignored.
        assert_eq!(
            apply_package_metadata_paths(
                &mut store,
                root,
                &[("missing".to_string(), root.join("x.package"))],
            ),
            0
        );
    }

    #[test]
    fn old_workspace_json_with_groups_and_collapse_still_loads_and_drops_them() {
        let old = r#"{
            "version": 1,
            "readOnly": false,
            "activeProfileId": "default",
            "profiles": [{
                "id": "default",
                "name": "Default",
                "destinationPrefix": "",
                "collapseToCategory": true,
                "rules": [],
                "protectedFolders": []
            }],
            "packageMetadata": {},
            "groups": [{
                "id": "group-1",
                "name": "Old set",
                "keepTogether": true,
                "memberSha256": ["ABC"],
                "updatedAt": "2026-12-08T00:00:00-03:00"
            }]
        }"#;
        let store: WorkspaceStore = serde_json::from_str(old).unwrap();
        let serialized = serde_json::to_string(&store).unwrap();
        assert!(!serialized.contains("\"groups\""));
        assert!(!serialized.contains("collapseToCategory"));
    }
}
