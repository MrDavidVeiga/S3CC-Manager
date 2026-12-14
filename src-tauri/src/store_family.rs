//! The Sims 3 Store family recognition and organization destinations.
//!
//! Non-decrapified Store packages embed shared resources (ccmerged fixes,
//! strings, pattern/stencil textures) and sets, venues and worlds embed the
//! loose items, so tens of thousands of TGIs legitimately appear in more
//! than one Store package. That sharing is coexistence by design, resolved
//! by load order, not a conflict. A package is recognized as Store by any
//! of: sitting under the `The Sims 3 Store` organization root, matching the
//! embedded Store catalog by SHA-256, or carrying a Store marker resource
//! (the embedded ccmerged fixes or the Store BUFF).
//!
//! The embedded catalog (`store_catalog.tsv`) maps each known Store
//! package/world SHA-256 to its literal path in the Store folder structure,
//! which is also the organization destination under `The Sims 3 Store`.

use std::{collections::HashMap, sync::OnceLock};

pub const STORE_ROOT: &str = "The Sims 3 Store";

/// Embedded ccmerged/fixes resources carried by Store packages.
const MARKER_CCMERGED_TYPE: u32 = 0xE510_5067;
const MARKER_CCMERGED_ALT_TYPE: u32 = 0xA8D5_8BE5;
const MARKER_GROUP: u32 = 0x0100_0000;
const MARKER_CCMERGED_INSTANCE: u64 = 0xEFBE_A475_139F_B003;
/// Store BUFF resource present across premium/venue/set packages.
const MARKER_BUFF_TYPE: u32 = 0xDD32_23A7;
const MARKER_BUFF_INSTANCE: u64 = 0x8C7D_C944_B679_3A27;

const CATALOG: &str = include_str!("store_catalog.tsv");

fn catalog() -> &'static HashMap<String, String> {
    static CATALOG_MAP: OnceLock<HashMap<String, String>> = OnceLock::new();
    CATALOG_MAP.get_or_init(|| {
        CATALOG
            .lines()
            .filter(|line| !line.starts_with('#') && !line.trim().is_empty())
            .filter_map(|line| line.split_once('\t'))
            .map(|(sha, path)| (sha.trim().to_ascii_lowercase(), path.trim().to_string()))
            .collect()
    })
}

/// Literal Store folder-structure path for a known Store package, if the
/// SHA-256 matches the embedded catalog.
pub fn catalog_path_for_sha(sha256: &str) -> Option<&'static str> {
    catalog()
        .get(&sha256.trim().to_ascii_lowercase())
        .map(String::as_str)
}

pub fn catalog_len() -> usize {
    catalog().len()
}

/// True when any path component is the Store organization root, so packages
/// already organized (or placed by hand) under it count as Store family.
pub fn is_under_store_root(relative_path: &str) -> bool {
    relative_path
        .replace('\\', "/")
        .split('/')
        .any(|component| component.eq_ignore_ascii_case(STORE_ROOT))
}

/// True when the resource list carries a Store marker resource.
pub fn has_store_marker<'a>(
    resources: impl IntoIterator<Item = (u32, u32, u64)>,
) -> bool {
    resources.into_iter().any(|(type_id, group, instance)| {
        group == MARKER_GROUP
            && ((type_id == MARKER_CCMERGED_TYPE && instance == MARKER_CCMERGED_INSTANCE)
                || type_id == MARKER_CCMERGED_ALT_TYPE
                || (type_id == MARKER_BUFF_TYPE && instance == MARKER_BUFF_INSTANCE))
    })
}

/// Store family membership from every available signal. Any one is enough;
/// none of them executes or modifies the package.
pub fn is_store_package(
    relative_path: &str,
    sha256: &str,
    resources: impl IntoIterator<Item = (u32, u32, u64)>,
) -> bool {
    is_under_store_root(relative_path)
        || (!sha256.is_empty() && catalog_path_for_sha(sha256).is_some())
        || has_store_marker(resources)
}

/// Organization destination folder parts for a catalog path: the Store root
/// followed by the literal folder structure, file name excluded.
pub fn store_destination_parts(catalog_path: &str) -> Vec<String> {
    let mut parts = vec![STORE_ROOT.to_string()];
    let components = catalog_path.replace('\\', "/");
    let mut segments = components.split('/').collect::<Vec<_>>();
    segments.pop(); // file name
    parts.extend(
        segments
            .into_iter()
            .filter(|segment| !segment.is_empty())
            .map(str::to_string),
    );
    parts
}

/// Store lots and worlds do not belong in Mods/Packages (lots go to the
/// Library, worlds to the game's NonPackaged/Worlds). The plan marks them
/// instead of moving them automatically.
pub fn is_outside_packages(catalog_path: &str) -> bool {
    let file_name = catalog_path
        .replace('\\', "/")
        .rsplit('/')
        .next()
        .unwrap_or(catalog_path)
        .to_string();
    file_name.to_ascii_lowercase().ends_with(".world")
        || file_name.to_ascii_lowercase().starts_with("[lot]")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_is_embedded_and_complete() {
        assert!(catalog_len() >= 1_800, "catalog has {} entries", catalog_len());
    }

    #[test]
    fn catalog_lookup_by_sha_is_case_insensitive() {
        // afShoesClassPumpBow.package from the Store catalog.
        let sha = "42104b65413e6532402347bbf44c602e3c7eb7a67403990eec90b3efbd60c1d1";
        assert_eq!(
            catalog_path_for_sha(&sha.to_ascii_uppercase()),
            Some("CAS/Shoes/afShoesClassPumpBow.package")
        );
        assert!(catalog_path_for_sha(&"0".repeat(64)).is_none());
    }

    #[test]
    fn store_root_component_is_recognized() {
        assert!(is_under_store_root(
            r"Packages\The Sims 3 Store\CAS\Shoes\afShoesClassPumpBow.package"
        ));
        assert!(is_under_store_root("the sims 3 store/Sets/x.package"));
        assert!(!is_under_store_root(r"Packages\CAS\Shoes\x.package"));
        assert!(!is_under_store_root(r"Packages\The Sims 3 Storefront\x.package"));
    }

    #[test]
    fn markers_are_recognized() {
        assert!(has_store_marker([(
            MARKER_CCMERGED_TYPE,
            MARKER_GROUP,
            MARKER_CCMERGED_INSTANCE
        )]));
        assert!(has_store_marker([(
            MARKER_BUFF_TYPE,
            MARKER_GROUP,
            MARKER_BUFF_INSTANCE
        )]));
        assert!(!has_store_marker([(MARKER_BUFF_TYPE, 0, MARKER_BUFF_INSTANCE)]));
        assert!(!has_store_marker([(0x2205_57DA, MARKER_GROUP, 1)]));
    }

    #[test]
    fn destination_parts_keep_literal_structure() {
        assert_eq!(
            store_destination_parts("CAS/Clothes/Adults/Female/Top/example.package"),
            vec![
                "The Sims 3 Store",
                "CAS",
                "Clothes",
                "Adults",
                "Female",
                "Top"
            ]
        );
        assert_eq!(
            store_destination_parts("Premium Content/example.package"),
            vec!["The Sims 3 Store", "Premium Content"]
        );
    }

    #[test]
    fn lots_and_worlds_are_outside_packages() {
        assert!(is_outside_packages(
            "Venues/Al Fresco Street Market/[Lot] Al Fresco Street Market.package"
        ));
        assert!(is_outside_packages("Worlds/Riverview/Riverview.world"));
        assert!(!is_outside_packages(
            "Venues/Al Fresco Street Market/[Items] Al Fresco Street Market.package"
        ));
        assert!(!is_outside_packages("Sets/Store Sets/example.package"));
    }
}
