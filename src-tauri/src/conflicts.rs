use crate::{
    cache::{cache_dir, get_or_build_with_metrics, load_cache, retain_existing, save_cache},
    dbpf::Package,
    script_touchprint::{
        build_touchprint, cross_reference, ScriptConflictEvidence, ScriptTouchprint,
        ANALYZER_VERSION,
    },
    catalog::{TYPE_CASP, TYPE_OBJD},
    operation::{self, CANCELLED_ERROR},
    resource_cfg::{find_resource_cfg, package_priority, parse_resource_cfg, relative_package_path, ResourceCfgInfo},
    store_family::is_store_package,
};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    path::{Path, PathBuf},
    time::Instant,
};
use walkdir::WalkDir;

const TYPE_IMG: u32 = 0x00B2_D882;
const TYPE_PNG: u32 = 0x2F7D_0004;
const TYPE_FACE: u32 = 0x0358_B08A;
const TYPE_CBLN: u32 = 0x051D_F2DD;
const TYPE_BGEO: u32 = 0x067C_AA11;
const TYPE_BOND: u32 = 0x0355_E0A6;
const TYPE_BUNIT: u32 = 0xB52F_5055;
const TYPE_BUFF: u32 = 0xDD32_23A7;
const TYPE_GEOM: u32 = 0x015A_1849;
const TYPE_NMAP: u32 = 0x0166_038C;
const TYPE_LAYO: u32 = 0x025C_95B6;
const TYPE_MODL: u32 = 0x0166_1233;
const TYPE_MATD: u32 = 0x01D0_E75D;
const TYPE_MLOD: u32 = 0x01D1_0F34;
const TYPE_OBJK: u32 = 0x02DC_343F;
const TYPE_XML: u32 = 0x0333_406C;
const TYPE_TXTC: u32 = 0x033A_1435;
const TYPE_TXTF: u32 = 0x0341_ACC9;
const TYPE_ITUN: u32 = 0x03B3_3DDF;
const TYPE_STBL: u32 = 0x2205_57DA;
const TYPE_VPXY: u32 = 0x7368_84F1;
const TYPE_S3SA: u32 = 0x073F_AA07;
const TYPE_MANIFEST: u32 = 0x73E9_3EEB;

const TYPE_CATALOG_FENCE: u32 = 0x0418_FE2A;
const TYPE_CATALOG_STAIRS: u32 = 0x049C_A4CD;
const TYPE_CATALOG_PROXY: u32 = 0x04AC_5D93;
const TYPE_CATALOG_TERRAIN_GEOMETRY: u32 = 0x04B3_0669;
const TYPE_CATALOG_RAILING: u32 = 0x04C5_8103;
const TYPE_CATALOG_TERRAIN_PAINT: u32 = 0x04ED_4BB2;
const TYPE_CATALOG_FIREPLACE: u32 = 0x04F3_CC01;
const TYPE_CATALOG_WATER: u32 = 0x060B_390C;
const TYPE_CATALOG_POOL: u32 = 0x0A36_F07A;
const TYPE_CATALOG_FOUNDATION: u32 = 0x316C_78F2;

const MAX_FINDINGS: usize = 20_000;
const MAX_EVIDENCE_PER_FINDING: usize = 64;

#[derive(Debug, Clone)]
struct ResourceOccurrence {
    package_index: usize,
    type_id: u32,
    group: u32,
    instance: u64,
    payload_hash: String,
    payload_size: usize,
}

#[derive(Debug, Clone)]
struct PackageInfo {
    name: String,
    path: PathBuf,
    relative_path: PathBuf,
    file_sha256: String,
    readable: bool,
    is_store: bool,
    load_priority: Option<i32>,
    load_rule: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictPackage {
    pub name: String,
    pub path: String,
    pub relative_path: String,
    pub file_sha256: String,
    pub load_priority: Option<i32>,
    pub load_rule: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictEvidence {
    pub resource_type: u32,
    pub resource_type_hex: String,
    pub resource_label: String,
    pub resource_class: String,
    pub group: u32,
    pub group_hex: String,
    pub instance: u64,
    pub instance_hex: String,
    pub same_payload: bool,
    pub left_payload_sha256: String,
    pub right_payload_sha256: String,
    pub left_payload_size: usize,
    pub right_payload_size: usize,
    pub impact_kind: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictFinding {
    pub id: String,
    pub decision_key: String,
    pub kind: String,
    pub impact_kinds: Vec<String>,
    pub severity: String,
    pub left: ConflictPackage,
    pub right: ConflictPackage,
    pub shared_resource_count: usize,
    pub identical_payload_count: usize,
    pub different_payload_count: usize,
    pub evidence: Vec<ConflictEvidence>,
    pub evidence_truncated: bool,
    pub script_evidence: Vec<ScriptConflictEvidence>,
    pub script_risk_score: Option<u8>,
    pub script_risk_band: Option<String>,
    pub explanation_key: String,
    pub load_order_status: String,
    pub higher_priority_path: Option<String>,
    pub load_order_explanation_key: String,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ConflictStats {
    pub packages_scanned: usize,
    pub readable_packages: usize,
    pub unreadable_packages: usize,
    pub package_pairs: usize,
    pub shared_identical: usize,
    // Overlaps where one or both packages are outside the reliable
    // Resource.cfg PackedFile rules are not live in-game conflicts.
    pub inactive_pairs: usize,
    pub visual_overrides: usize,
    pub cas_morph_overlaps: usize,
    pub catalog_overrides: usize,
    pub gameplay_overrides: usize,
    pub script_conflicts: usize,
    pub script_packages_analyzed: usize,
    pub script_unparseable: usize,
    pub script_touch_pairs: usize,
    pub script_family_pairs: usize,
    pub store_family_pairs: usize,
    pub text_overrides: usize,
    pub potential_conflicts: usize,
    pub mixed_overrides: usize,
    pub analysis_truncated: bool,
    pub cache_hits: usize,
    pub cache_misses: usize,
    pub hashing_ms: u128,
    pub dbpf_load_ms: u128,
    pub resource_decode_ms: u128,
    pub comparison_ms: u128,
    pub total_ms: u128,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictAnalysis {
    pub root: String,
    pub resource_cfg: Option<ResourceCfgInfo>,
    pub findings: Vec<ConflictFinding>,
    pub stats: ConflictStats,
    pub errors: Vec<String>,
}

#[derive(Debug, Default)]
struct PairAccumulator {
    shared_resource_count: usize,
    identical_payload_count: usize,
    different_payload_count: usize,
    impact_kinds: BTreeSet<String>,
    evidence: Vec<ConflictEvidence>,
    evidence_truncated: bool,
    script_evidence: Vec<ScriptConflictEvidence>,
    script_risk_score: Option<u8>,
    script_coexistence: bool,
    store_coexistence: bool,
}

fn is_package(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|value| value.eq_ignore_ascii_case("package"))
        .unwrap_or(false)
}

fn is_package_local_metadata(type_id: u32) -> bool {
    matches!(type_id, TYPE_NMAP | TYPE_MANIFEST)
}

fn resource_label(type_id: u32) -> String {
    match type_id {
        TYPE_IMG => "_IMG".into(),
        TYPE_PNG => "PNG".into(),
        TYPE_FACE => "FACE".into(),
        TYPE_CBLN => "CBLN".into(),
        TYPE_BGEO => "BGEO".into(),
        TYPE_BOND => "BOND".into(),
        TYPE_BUNIT => "BUNIT".into(),
        TYPE_BUFF => "BUFF".into(),
        TYPE_GEOM => "GEOM".into(),
        TYPE_NMAP => "NMAP".into(),
        TYPE_LAYO => "LAYO".into(),
        TYPE_MODL => "MODL".into(),
        TYPE_MATD => "MATD".into(),
        TYPE_MLOD => "MLOD".into(),
        TYPE_OBJK => "OBJK".into(),
        TYPE_XML => "XML".into(),
        TYPE_TXTC => "TXTC".into(),
        TYPE_TXTF => "TXTF".into(),
        TYPE_ITUN => "ITUN".into(),
        TYPE_CASP => "CASP".into(),
        TYPE_OBJD => "OBJD".into(),
        TYPE_STBL => "STBL".into(),
        TYPE_VPXY => "VPXY".into(),
        TYPE_S3SA => "S3SA".into(),
        TYPE_MANIFEST => "Manifest".into(),
        other => format!("0x{other:08X}"),
    }
}

fn is_visual(type_id: u32) -> bool {
    matches!(
        type_id,
        TYPE_IMG | TYPE_PNG | TYPE_GEOM | TYPE_MODL | TYPE_MLOD | TYPE_VPXY | TYPE_MATD | TYPE_TXTC | TYPE_TXTF | TYPE_OBJK | TYPE_LAYO
    )
}

fn is_catalog(type_id: u32) -> bool {
    matches!(
        type_id,
        TYPE_CASP
            | TYPE_OBJD
            | TYPE_CATALOG_FENCE
            | TYPE_CATALOG_STAIRS
            | TYPE_CATALOG_PROXY
            | TYPE_CATALOG_TERRAIN_GEOMETRY
            | TYPE_CATALOG_RAILING
            | TYPE_CATALOG_TERRAIN_PAINT
            | TYPE_CATALOG_FIREPLACE
            | TYPE_CATALOG_WATER
            | TYPE_CATALOG_POOL
            | TYPE_CATALOG_FOUNDATION
    )
}

fn is_gameplay(type_id: u32) -> bool {
    matches!(type_id, TYPE_XML | TYPE_ITUN | TYPE_BUFF)
}

fn is_cas_morph(type_id: u32) -> bool {
    matches!(type_id, TYPE_FACE | TYPE_CBLN | TYPE_BGEO | TYPE_BOND | TYPE_BUNIT)
}

fn resource_class(type_id: u32) -> &'static str {
    if type_id == TYPE_S3SA {
        "script"
    } else if is_cas_morph(type_id) {
        "cas_morph"
    } else if is_gameplay(type_id) {
        "gameplay"
    } else if is_catalog(type_id) {
        "catalog"
    } else if is_visual(type_id) {
        "visual"
    } else if type_id == TYPE_STBL {
        "text"
    } else if matches!(type_id, TYPE_NMAP | TYPE_MANIFEST) {
        "metadata"
    } else {
        "unknown"
    }
}

fn impact_for(type_id: u32, same_payload: bool) -> &'static str {
    if same_payload {
        return "shared_identical";
    }

    match resource_class(type_id) {
        "script" => "script_conflict",
        "gameplay" => "gameplay_override",
        "catalog" => "catalog_override",
        "visual" => "visual_override",
        "cas_morph" => "cas_morph_overlap",
        "text" => "text_override",
        // Metadata and unknown payload differences are not promoted to a
        // specific conflict class without deeper semantics.
        _ => "potential_conflict",
    }
}

fn impact_priority(kind: &str) -> u8 {
    match kind {
        "script_conflict" => 70,
        "script_touch_conflict" => 65,
        "script_family_coexistence" => 1,
        "store_family_coexistence" => 1,
        "gameplay_override" => 60,
        "catalog_override" => 50,
        "visual_override" => 40,
        "cas_morph_overlap" => 35,
        "text_override" => 30,
        "potential_conflict" => 20,
        "shared_identical" => 0,
        _ => 10,
    }
}

fn primary_kind(kinds: &BTreeSet<String>, different_payload_count: usize) -> String {
    if different_payload_count == 0 {
        return "shared_identical".to_string();
    }

    // A same-family coexistence note never promotes a pair to a mixed
    // override; the real resource difference decides the kind alone.
    let non_shared = kinds
        .iter()
        .filter(|kind| {
            kind.as_str() != "shared_identical"
                && kind.as_str() != "script_family_coexistence"
                && kind.as_str() != "store_family_coexistence"
        })
        .collect::<Vec<_>>();

    if non_shared.len() > 1 {
        return "mixed_override".to_string();
    }

    if non_shared.is_empty() && kinds.contains("store_family_coexistence") {
        return "store_family_coexistence".to_string();
    }
    non_shared
        .into_iter()
        .max_by_key(|kind| impact_priority(kind))
        .map(|kind| kind.to_string())
        .unwrap_or_else(|| "potential_conflict".to_string())
}

fn severity_for(kind: &str) -> &'static str {
    match kind {
        "script_conflict" => "high",
        "script_touch_conflict" => "review",
        "script_family_coexistence" => "info",
        "store_family_coexistence" => "info",
        "gameplay_override" => "high",
        "mixed_override" => "high",
        "catalog_override" => "warning",
        "visual_override" => "warning",
        "cas_morph_overlap" => "review",
        "text_override" => "review",
        "potential_conflict" => "review",
        "shared_identical" => "info",
        _ => "review",
    }
}

fn finding_severity(
    kind: &str,
    impacts: &BTreeSet<String>,
    load_order_status: &str,
    reliable_resource_cfg: bool,
) -> &'static str {
    // Resource conflicts require both packages to be loaded. Keep evidence
    // for diagnostics, but do not warn about a pair not loaded by these rules.
    if reliable_resource_cfg
        && matches!(load_order_status, "unmatched" | "partially_matched")
    {
        return "info";
    }

    // Mixed text/unknown resource differences alone are not evidence of a
    // high-severity gameplay or script conflict.
    if kind == "mixed_override" {
        if impacts.contains("script_conflict") || impacts.contains("gameplay_override") {
            return "high";
        }
        if impacts.contains("catalog_override") || impacts.contains("visual_override") {
            return "warning";
        }
        return "review";
    }
    severity_for(kind)
}

fn explanation_key(kind: &str) -> &'static str {
    match kind {
        "shared_identical" => "same_tgi_same_payload",
        "visual_override" => "same_tgi_different_visual_payload",
        "cas_morph_overlap" => "same_tgi_different_cas_morph_payload",
        "catalog_override" => "same_tgi_different_catalog_payload",
        "gameplay_override" => "same_tgi_different_gameplay_payload",
        "script_conflict" => "same_tgi_different_script_payload",
        "script_touch_conflict" => "script_touch_overlap",
        "script_family_coexistence" => "script_family_coexistence",
        "store_family_coexistence" => "store_family_coexistence",
        "text_override" => "same_tgi_different_text_payload",
        "mixed_override" => "multiple_override_classes",
        _ => "same_tgi_different_unknown_payload",
    }
}

fn package_ref(package: &PackageInfo) -> ConflictPackage {
    ConflictPackage {
        name: package.name.clone(),
        path: package.path.to_string_lossy().to_string(),
        relative_path: package.relative_path.to_string_lossy().to_string(),
        file_sha256: package.file_sha256.clone(),
        load_priority: package.load_priority,
        load_rule: package.load_rule.clone(),
    }
}

fn load_order_info(
    left: &PackageInfo,
    right: &PackageInfo,
    resource_cfg_present: bool,
    precedence_reliable: bool,
) -> (String, Option<String>, String) {
    if resource_cfg_present && !precedence_reliable {
        return (
            "advanced_cfg_unresolved".to_string(),
            None,
            "resource_cfg_advanced_unresolved".to_string(),
        );
    }

    match (left.load_priority, right.load_priority) {
        (Some(left_priority), Some(right_priority)) if left_priority > right_priority => (
            "resolved_by_priority".to_string(),
            Some(left.relative_path.to_string_lossy().to_string()),
            "higher_resource_cfg_priority".to_string(),
        ),
        (Some(left_priority), Some(right_priority)) if right_priority > left_priority => (
            "resolved_by_priority".to_string(),
            Some(right.relative_path.to_string_lossy().to_string()),
            "higher_resource_cfg_priority".to_string(),
        ),
        (Some(_), Some(_)) => (
            "same_priority".to_string(),
            None,
            "same_resource_cfg_priority".to_string(),
        ),
        (Some(_), None) | (None, Some(_)) => (
            "partially_matched".to_string(),
            None,
            "resource_cfg_only_one_match".to_string(),
        ),
        (None, None) if resource_cfg_present => (
            "unmatched".to_string(),
            None,
            "resource_cfg_no_matching_rule".to_string(),
        ),
        (None, None) => (
            "resource_cfg_missing".to_string(),
            None,
            "resource_cfg_missing".to_string(),
        ),
    }
}

fn pair_id(left: &PackageInfo, right: &PackageInfo) -> String {
    let mut paths = [
        left.relative_path.to_string_lossy().to_string(),
        right.relative_path.to_string_lossy().to_string(),
    ];
    paths.sort();
    let digest = format!("{:X}", Sha256::digest(format!("{}|{}", paths[0], paths[1]).as_bytes()));
    format!("conflict:{}", &digest[..16])
}

fn decision_key(left: &PackageInfo, right: &PackageInfo) -> String {
    let mut hashes = [left.file_sha256.clone(), right.file_sha256.clone()];
    hashes.sort();
    let digest = format!(
        "{:X}",
        Sha256::digest(format!("{}|{}", hashes[0], hashes[1]).as_bytes())
    );
    format!("decision:{}", &digest[..24])
}

pub fn analyze_conflicts_core(
    folder: String,
    selected_paths: Option<Vec<String>>,
    operation_kind: Option<&str>,
) -> Result<ConflictAnalysis, String> {
    let total_started = Instant::now();
    if folder.trim().is_empty() {
        return Err("No folder was selected.".to_string());
    }

    let root = PathBuf::from(folder.trim())
        .canonicalize()
        .map_err(|error| format!("Could not resolve root folder: {error}"))?;

    if !root.is_dir() {
        return Err(format!("Folder does not exist: {}", root.display()));
    }

    let resource_cfg = find_resource_cfg(&root)
        .map(|path| parse_resource_cfg(&path))
        .transpose()?;
    let resource_cfg_directory = resource_cfg
        .as_ref()
        .and_then(|cfg| PathBuf::from(&cfg.path).parent().map(Path::to_path_buf));

    let mut all_paths = crate::scanner::cached_scan_paths(&root).unwrap_or_else(|| {
        WalkDir::new(&root)
            .follow_links(false)
            .into_iter()
            .filter_map(Result::ok)
            .filter(|entry| entry.file_type().is_file() && is_package(entry.path()))
            .map(|entry| entry.into_path())
            .collect::<Vec<_>>()
    });
    // ContentPatch.package is EA's Store patch, not CC: it never takes
    // part in conflict/duplicate analysis (health surfaces it separately).
    all_paths.retain(|path| !crate::content_patch::is_content_patch_package(path));
    all_paths.sort_by_key(|path| path.to_string_lossy().to_ascii_lowercase());

    let mut paths = if let Some(selected_paths) = selected_paths {
        if selected_paths.is_empty() {
            return Err("No packages were selected.".to_string());
        }

        let mut selected = std::collections::HashSet::<PathBuf>::new();
        for raw in selected_paths {
            let canonical = PathBuf::from(&raw)
                .canonicalize()
                .map_err(|error| format!("Could not resolve selected package {raw}: {error}"))?;
            if !canonical.starts_with(&root) || !is_package(&canonical) {
                return Err(format!("Selected package is outside the current library: {raw}"));
            }
            selected.insert(canonical);
        }

        all_paths
            .iter()
            .filter(|path| path.canonicalize().ok().map(|value| selected.contains(&value)).unwrap_or(false))
            .cloned()
            .collect::<Vec<_>>()
    } else {
        all_paths.clone()
    };
    paths.sort_by_key(|path| path.to_string_lossy().to_ascii_lowercase());

    if let Some(kind) = operation_kind {
        operation::set_total(kind, paths.len());
        operation::update(kind, 0, None, "indexing");
    }

    let mut cache = load_cache(&root);
    retain_existing(&mut cache, &all_paths);

    let mut packages = Vec::<PackageInfo>::with_capacity(paths.len());
    let mut script_package_indexes = Vec::<usize>::new();
    let mut resource_index =
        BTreeMap::<(u32, u32, u64), Vec<ResourceOccurrence>>::new();
    let mut errors = Vec::new();
    let mut cache_hits = 0usize;
    let mut cache_misses = 0usize;
    let mut hashing_ms = 0u128;
    let mut dbpf_load_ms = 0u128;
    let mut resource_decode_ms = 0u128;

    for (index, path) in paths.iter().enumerate() {
        if let Some(kind) = operation_kind {
            if operation::is_cancelled(kind) {
                let _ = save_cache(&root, &cache);
                return Err(CANCELLED_ERROR.to_string());
            }
        }
        // The previous strict strip_prefix failed on Windows when paths came
        // from the scanner cache (C:\\...) and root was verbatim (\\\\?\\C:\\...).
        // That turned every relativePath into an absolute path and made all
        // Resource.cfg load priorities appear unmatched.
        let relative_path = match relative_package_path(&root, path) {
            Some(relative) => relative,
            None => {
                errors.push(format!(
                    "Skipping package outside or missing from the selected root: {}",
                    path.display()
                ));
                continue;
            }
        };
        let name = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("package")
            .to_string();

        let package_index = packages.len();
        let priority = match (&resource_cfg, &resource_cfg_directory) {
            (Some(cfg), Some(directory)) => package_priority(cfg, directory, &path),
            _ => None,
        };
        let load_priority = priority.as_ref().map(|value| value.priority);
        let load_rule = priority.map(|value| value.rule);

        let (cached, metrics) = match get_or_build_with_metrics(path, &mut cache) {
            Ok(value) => value,
            Err(error) => {
                let is_store = is_store_package(
                    &relative_path.to_string_lossy(),
                    "",
                    std::iter::empty(),
                );
                packages.push(PackageInfo {
                    name,
                    path: path.clone(),
                    relative_path,
                    file_sha256: String::new(),
                    readable: false,
                    is_store,
                    load_priority,
                    load_rule,
                });
                errors.push(error);
                continue;
            }
        };

        if metrics.cache_hit {
            cache_hits += 1;
        } else {
            cache_misses += 1;
        }
        hashing_ms += metrics.hash_ms;
        dbpf_load_ms += metrics.dbpf_load_ms;
        resource_decode_ms += metrics.resource_decode_ms;

        let readable = cached.parse_error.is_none();
        if let Some(error) = &cached.parse_error {
            errors.push(format!("{}: {error}", path.display()));
        }

        let is_store = is_store_package(
            &relative_path.to_string_lossy(),
            &cached.file_sha256,
            cached
                .resources
                .iter()
                .map(|resource| (resource.type_id, resource.group, resource.instance)),
        );
        packages.push(PackageInfo {
            name,
            path: path.clone(),
            relative_path,
            file_sha256: cached.file_sha256.clone(),
            readable,
            is_store,
            load_priority,
            load_rule,
        });

        if readable
            && cached
                .resources
                .iter()
                .any(|resource| resource.type_id == TYPE_S3SA)
        {
            script_package_indexes.push(package_index);
        }
        if readable {
            for resource in &cached.resources {
                // NMAP and Manager merge manifests are package-local metadata.
                // They can intentionally reuse the same TGI across unrelated packages
                // (NMAP commonly uses instance 0), so indexing them as cross-package
                // conflicts creates large numbers of false positives.
                if is_package_local_metadata(resource.type_id) {
                    continue;
                }

                resource_index
                    .entry((resource.type_id, resource.group, resource.instance))
                    .or_default()
                    .push(ResourceOccurrence {
                        package_index,
                        type_id: resource.type_id,
                        group: resource.group,
                        instance: resource.instance,
                        payload_hash: resource.payload_sha256.clone(),
                        payload_size: resource.payload_size,
                    });
            }
        }

        if let Some(kind) = operation_kind {
            let processed = index + 1;
            if processed == paths.len() || processed % 8 == 0 {
                operation::update(kind, processed, None, "indexing");
            }
        }
    }

    if let Err(error) = save_cache(&root, &cache) {
        errors.push(error);
    }

    if let Some(kind) = operation_kind {
        if operation::is_cancelled(kind) {
            return Err(CANCELLED_ERROR.to_string());
        }
        operation::update(kind, paths.len(), None, "comparing");
    }

    let comparison_started = Instant::now();
    let mut pairs = HashMap::<(usize, usize), PairAccumulator>::new();
    let mut truncated = false;
    let mut comparisons = 0usize;

    'resources: for occurrences in resource_index.values() {
        if let Some(kind) = operation_kind {
            if operation::is_cancelled(kind) {
                return Err(CANCELLED_ERROR.to_string());
            }
        }
        let mut per_package = BTreeMap::<usize, &ResourceOccurrence>::new();
        for occurrence in occurrences {
            per_package.entry(occurrence.package_index).or_insert(occurrence);
        }

        let unique = per_package.values().copied().collect::<Vec<_>>();
        if unique.len() < 2 {
            continue;
        }

        for left_pos in 0..unique.len() {
            for right_pos in (left_pos + 1)..unique.len() {
                comparisons += 1;
                if comparisons % 512 == 0 {
                    if let Some(kind) = operation_kind {
                        if operation::is_cancelled(kind) {
                            return Err(CANCELLED_ERROR.to_string());
                        }
                        operation::set_message(
                            kind,
                            Some(format!("Compared {comparisons} shared-resource pair(s)")),
                        );
                    }
                }

                let left = unique[left_pos];
                let right = unique[right_pos];
                let key = (
                    left.package_index.min(right.package_index),
                    left.package_index.max(right.package_index),
                );

                if !pairs.contains_key(&key) && pairs.len() >= MAX_FINDINGS {
                    truncated = true;
                    break 'resources;
                }

                let same_payload = left.payload_hash == right.payload_hash
                    && left.payload_size == right.payload_size;
                // Store packages embed shared resources by design; a shared
                // TGI between two Store packages is coexistence, not a
                // conflict. Store against non-Store keeps normal review.
                let both_store = packages[left.package_index].is_store
                    && packages[right.package_index].is_store;
                let impact = if both_store && !same_payload {
                    "store_family_coexistence".to_string()
                } else {
                    impact_for(left.type_id, same_payload).to_string()
                };

                let accumulator = pairs.entry(key).or_default();
                if both_store {
                    accumulator.store_coexistence = true;
                }
                accumulator.shared_resource_count += 1;
                if same_payload {
                    accumulator.identical_payload_count += 1;
                } else {
                    accumulator.different_payload_count += 1;
                }
                accumulator.impact_kinds.insert(impact.clone());

                let evidence = ConflictEvidence {
                        resource_type: left.type_id,
                        resource_type_hex: format!("0x{:08X}", left.type_id),
                        resource_label: resource_label(left.type_id),
                        resource_class: resource_class(left.type_id).to_string(),
                        group: left.group,
                        group_hex: format!("0x{:08X}", left.group),
                        instance: left.instance,
                        instance_hex: format!("0x{:016X}", left.instance),
                        same_payload,
                        left_payload_sha256: left.payload_hash.clone(),
                        right_payload_sha256: right.payload_hash.clone(),
                        left_payload_size: left.payload_size,
                        right_payload_size: right.payload_size,
                        impact_kind: impact,
                };
                // Keep divergent evidence visible even when a heavily shared
                // package pair exceeds the preview limit. The old first-64
                // policy could show only identical resources despite a real
                // differing-payload count.
                if accumulator.evidence.len() < MAX_EVIDENCE_PER_FINDING {
                    accumulator.evidence.push(evidence);
                } else {
                    accumulator.evidence_truncated = true;
                    if !evidence.same_payload {
                        if let Some(index) = accumulator.evidence.iter().position(|item| item.same_payload) {
                            accumulator.evidence[index] = evidence;
                        }
                    }
                }
            }
        }
    }

    // Script Touchprint phase: static, read-only analysis of script mods
    // that may interfere without sharing any TGI. Evidence merges into the
    // same pair accumulator as TGI conflicts.
    let mut script_packages_analyzed = 0usize;
    let mut script_unparseable = 0usize;
    let mut script_touch_pairs = 0usize;
    let mut script_family_pairs = 0usize;
    if script_package_indexes.len() >= 2 {
        if let Some(kind) = operation_kind {
            operation::set_message(kind, Some("Analyzing script mods".to_string()));
        }
        let prints = load_or_build_touchprints(&root, &packages, &script_package_indexes);
        script_packages_analyzed = prints.len();
        script_unparseable = prints
            .iter()
            .filter(|(_, print)| print.parse_status == "unparseable")
            .count();
        let refs = prints
            .iter()
            .map(|(index, print)| (*index, print))
            .collect::<Vec<_>>();
        for result in cross_reference(&refs) {
            let key = (
                result.left_index.min(result.right_index),
                result.left_index.max(result.right_index),
            );
            if !pairs.contains_key(&key) && pairs.len() >= MAX_FINDINGS {
                truncated = true;
                continue;
            }
            let both_store = packages[key.0].is_store && packages[key.1].is_store;
            let accumulator = pairs.entry(key).or_default();
            if both_store && !result.coexistence {
                // Script touches between two Store packages are part of the
                // same Store family coexistence; evidence stays visible,
                // without a risk score.
                accumulator
                    .impact_kinds
                    .insert("store_family_coexistence".to_string());
                accumulator.store_coexistence = true;
                accumulator.script_risk_score = None;
            } else if result.coexistence {
                // Same mod family: informational note only. It must not
                // count as a script conflict or carry a risk score; any
                // real TGI conflict on the same pair still stands on its
                // own through the resource evidence.
                script_family_pairs += 1;
                accumulator
                    .impact_kinds
                    .insert("script_family_coexistence".to_string());
                accumulator.script_coexistence = true;
                accumulator.script_risk_score = None;
            } else {
                script_touch_pairs += 1;
                accumulator
                    .impact_kinds
                    .insert("script_touch_conflict".to_string());
                accumulator.script_risk_score = Some(result.score);
            }
            accumulator.script_evidence = result.evidence;
        }
    }

    let mut findings = Vec::with_capacity(pairs.len());
    let mut stats = ConflictStats {
        packages_scanned: packages.len(),
        readable_packages: packages.iter().filter(|package| package.readable).count(),
        unreadable_packages: packages.iter().filter(|package| !package.readable).count(),
        analysis_truncated: truncated,
        cache_hits,
        cache_misses,
        hashing_ms,
        dbpf_load_ms,
        resource_decode_ms,
        comparison_ms: comparison_started.elapsed().as_millis(),
        script_packages_analyzed,
        script_unparseable,
        script_touch_pairs,
        script_family_pairs,
        ..ConflictStats::default()
    };

    let mut ordered_pairs = pairs.into_iter().collect::<Vec<_>>();
    ordered_pairs.sort_by_key(|((left, right), _)| {
        (
            packages[*left].relative_path.to_string_lossy().to_ascii_lowercase(),
            packages[*right].relative_path.to_string_lossy().to_ascii_lowercase(),
        )
    });

    for ((left_index, right_index), accumulator) in ordered_pairs {
        let kind = if accumulator.different_payload_count == 0
            && accumulator.script_coexistence
        {
            "script_family_coexistence".to_string()
        } else if accumulator.store_coexistence
            && accumulator
                .impact_kinds
                .iter()
                .all(|kind| {
                    matches!(
                        kind.as_str(),
                        "shared_identical"
                            | "store_family_coexistence"
                            | "script_family_coexistence"
                    )
                })
        {
            "store_family_coexistence".to_string()
        } else if accumulator.different_payload_count == 0
            && !accumulator.script_evidence.is_empty()
        {
            "script_touch_conflict".to_string()
        } else {
            primary_kind(&accumulator.impact_kinds, accumulator.different_payload_count)
        };

        match kind.as_str() {
            "shared_identical" => stats.shared_identical += 1,
            "visual_override" => stats.visual_overrides += 1,
            "cas_morph_overlap" => stats.cas_morph_overlaps += 1,
            "catalog_override" => stats.catalog_overrides += 1,
            "gameplay_override" => stats.gameplay_overrides += 1,
            "script_conflict" => stats.script_conflicts += 1,
            "script_touch_conflict" => stats.script_conflicts += 1,
            // Informational coexistence: not a conflict statistic.
            "script_family_coexistence" => {}
            "store_family_coexistence" => stats.store_family_pairs += 1,
            "text_override" => stats.text_overrides += 1,
            "potential_conflict" => stats.potential_conflicts += 1,
            "mixed_override" => stats.mixed_overrides += 1,
            _ => stats.potential_conflicts += 1,
        }

        let left = &packages[left_index];
        let right = &packages[right_index];
        let impact_kinds = accumulator.impact_kinds.iter().cloned().collect::<Vec<_>>();

        let (load_order_status, higher_priority_path, load_order_explanation_key) =
            load_order_info(
                left,
                right,
                resource_cfg.is_some(),
                resource_cfg
                    .as_ref()
                    .map(|cfg| cfg.precedence_reliable)
                    .unwrap_or(false),
            );

        let reliable_resource_cfg = resource_cfg
            .as_ref()
            .map(|cfg| cfg.precedence_reliable)
            .unwrap_or(false);
        if reliable_resource_cfg
            && matches!(load_order_status.as_str(), "unmatched" | "partially_matched")
        {
            stats.inactive_pairs += 1;
        }

        let mut evidence = accumulator.evidence;
        evidence.sort_by_key(|item| (item.same_payload, item.resource_type, item.group, item.instance));

        findings.push(ConflictFinding {
            id: pair_id(left, right),
            decision_key: decision_key(left, right),
            severity: {
                let base = finding_severity(
                    &kind,
                    &accumulator.impact_kinds,
                    &load_order_status,
                    reliable_resource_cfg,
                );
                if kind == "script_touch_conflict" && base != "info" {
                    match accumulator.script_risk_score.unwrap_or(0) {
                        85..=100 => "high",
                        60..=84 => "warning",
                        _ => "review",
                    }
                } else {
                    base
                }
            }
            .to_string(),
            explanation_key: explanation_key(&kind).to_string(),
            kind,
            impact_kinds,
            left: package_ref(left),
            right: package_ref(right),
            shared_resource_count: accumulator.shared_resource_count,
            identical_payload_count: accumulator.identical_payload_count,
            different_payload_count: accumulator.different_payload_count,
            evidence,
            evidence_truncated: accumulator.evidence_truncated,
            script_risk_band: if accumulator.script_coexistence {
                Some("coexistence".to_string())
            } else {
                accumulator.script_risk_score.map(|score| {
                    match score {
                        85..=100 => "collision_likely",
                        60..=84 => "interference_likely",
                        _ => "possible",
                    }
                    .to_string()
                })
            },
            script_risk_score: accumulator.script_risk_score,
            script_evidence: accumulator.script_evidence,
            load_order_status,
            higher_priority_path,
            load_order_explanation_key,
        });
    }

    stats.package_pairs = findings.len();
    stats.total_ms = total_started.elapsed().as_millis();

    Ok(ConflictAnalysis {
        root: root.to_string_lossy().to_string(),
        resource_cfg,
        findings,
        stats,
        errors,
    })
}

/// Touchprints are cached separately from resource fingerprints, keyed by
/// package SHA-256 and analyzer version, so improving the analyzer only
/// rebuilds script prints.
fn load_or_build_touchprints(
    root: &Path,
    packages: &[PackageInfo],
    script_indexes: &[usize],
) -> Vec<(usize, ScriptTouchprint)> {
    let cache_file = cache_dir(root).join("script-touchprints-v1.json");
    let mut cache: std::collections::HashMap<String, ScriptTouchprint> = std::fs::read(&cache_file)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    let mut dirty = false;
    let mut prints = Vec::new();
    for &index in script_indexes {
        let package = &packages[index];
        if package.file_sha256.is_empty() {
            continue;
        }
        if let Some(cached) = cache.get(&package.file_sha256) {
            if cached.analyzer_version == ANALYZER_VERSION {
                prints.push((index, cached.clone()));
                continue;
            }
        }
        let print = match Package::load(&package.path) {
            Ok(loaded) => {
                let mut s3sa = Vec::new();
                let mut xml = Vec::new();
                if let Ok(mut reader) = loaded.open_reader() {
                    for entry in &loaded.entries {
                        match entry.type_id {
                            TYPE_S3SA => {
                                if let Ok(data) = loaded.data_from(&mut reader, entry) {
                                    s3sa.push(data);
                                }
                            }
                            TYPE_XML | TYPE_ITUN => {
                                if let Ok(data) = loaded.data_from(&mut reader, entry) {
                                    xml.push((
                                        entry.key_string(),
                                        String::from_utf8_lossy(&data).into_owned(),
                                    ));
                                }
                            }
                            _ => {}
                        }
                    }
                }
                build_touchprint(&package.file_sha256, &s3sa, &xml)
            }
            Err(_) => ScriptTouchprint {
                analyzer_version: ANALYZER_VERSION,
                file_sha256: package.file_sha256.clone(),
                parse_status: "unparseable".into(),
                ..ScriptTouchprint::default()
            },
        };
        cache.insert(package.file_sha256.clone(), print.clone());
        dirty = true;
        prints.push((index, print));
    }
    if dirty {
        if let Some(parent) = cache_file.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(bytes) = serde_json::to_vec(&cache) {
            let _ = std::fs::write(&cache_file, bytes);
        }
    }
    prints
}

#[tauri::command]
pub async fn analyze_conflicts(folder: String, selected_paths: Option<Vec<String>>) -> Result<ConflictAnalysis, String> {
    const KIND: &str = "conflicts";
    operation::begin(KIND, "starting");

    let joined = tauri::async_runtime::spawn_blocking(move || {
        analyze_conflicts_core(folder, selected_paths, Some(KIND))
    })
    .await;

    let result = match joined {
        Ok(result) => result,
        Err(error) => {
            let message = format!("Conflicts worker failed: {error}");
            operation::finish(KIND, "error", Some(message.clone()));
            return Err(message);
        }
    };

    match &result {
        Ok(_) => operation::finish(KIND, "complete", None),
        Err(error) if error == CANCELLED_ERROR => operation::mark_cancelled(KIND),
        Err(error) => operation::finish(KIND, "error", Some(error.clone())),
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;



    #[test]
    fn content_patch_never_appears_as_conflict() {
        fn fixture_package(path: &std::path::Path, payload: &[u8]) {
            let mut bytes = vec![0u8; 96];
            bytes[0..4].copy_from_slice(b"DBPF");
            bytes[4..8].copy_from_slice(&2u32.to_le_bytes());
            let offset = bytes.len() as u32;
            bytes.extend_from_slice(payload);
            let index_position = bytes.len() as u32;
            bytes.extend_from_slice(&0u32.to_le_bytes());
            for value in [
                TYPE_CASP,
                0,
                0,
                1,
                offset,
                (payload.len() as u32) | 0x8000_0000,
                payload.len() as u32,
            ] {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
            bytes.extend_from_slice(&0u16.to_le_bytes());
            bytes.extend_from_slice(&0u16.to_le_bytes());
            bytes[36..40].copy_from_slice(&1u32.to_le_bytes());
            bytes[44..48].copy_from_slice(&36u32.to_le_bytes());
            bytes[60..64].copy_from_slice(&3u32.to_le_bytes());
            bytes[64..68].copy_from_slice(&index_position.to_le_bytes());
            std::fs::write(path, bytes).unwrap();
        }
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("s3cc-conflicts-contentpatch-{nonce}"));
        std::fs::create_dir_all(root.join("Overrides").join("ContentPatch")).unwrap();
        std::fs::create_dir_all(root.join("Packages")).unwrap();
        fixture_package(&root.join("Packages").join("store.package"), b"store-casp");
        fixture_package(&root.join("Packages").join("other.package"), b"other-casp");
        fixture_package(
            &root.join("Overrides").join("ContentPatch").join("ContentPatch.package"),
            b"patch-casp",
        );
        let analysis =
            analyze_conflicts_core(root.to_string_lossy().into_owned(), None, None).unwrap();
        assert_eq!(analysis.stats.packages_scanned, 2);
        assert_eq!(analysis.findings.len(), 1);
        assert!(!analysis.findings.iter().any(|finding| {
            finding.left.name.eq_ignore_ascii_case("ContentPatch.package")
                || finding.right.name.eq_ignore_ascii_case("ContentPatch.package")
        }));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn store_family_shared_tgi_is_coexistence_not_conflict() {
        fn fixture_package(path: &std::path::Path, payload: &[u8]) {
            let mut bytes = vec![0u8; 96];
            bytes[0..4].copy_from_slice(b"DBPF");
            bytes[4..8].copy_from_slice(&2u32.to_le_bytes());
            let offset = bytes.len() as u32;
            bytes.extend_from_slice(payload);
            let index_position = bytes.len() as u32;
            bytes.extend_from_slice(&0u32.to_le_bytes());
            for value in [
                TYPE_CASP,
                0,
                0,
                1,
                offset,
                (payload.len() as u32) | 0x8000_0000,
                payload.len() as u32,
            ] {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
            bytes.extend_from_slice(&0u16.to_le_bytes());
            bytes.extend_from_slice(&0u16.to_le_bytes());
            bytes[36..40].copy_from_slice(&1u32.to_le_bytes());
            bytes[44..48].copy_from_slice(&36u32.to_le_bytes());
            bytes[60..64].copy_from_slice(&3u32.to_le_bytes());
            bytes[64..68].copy_from_slice(&index_position.to_le_bytes());
            std::fs::write(path, bytes).unwrap();
        }
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("s3cc-conflicts-store-{nonce}"));
        let store_dir = root.join("Packages").join("The Sims 3 Store").join("Sets");
        std::fs::create_dir_all(&store_dir).unwrap();
        std::fs::create_dir_all(root.join("Packages")).unwrap();
        // Two Store packages sharing a CASP TGI with different payloads:
        // coexistence. The same TGI against a non-Store package: review.
        fixture_package(&store_dir.join("set-a.package"), b"store-casp-a");
        fixture_package(&store_dir.join("set-b.package"), b"store-casp-b");
        fixture_package(&root.join("Packages").join("loose.package"), b"loose-casp");
        let analysis =
            analyze_conflicts_core(root.to_string_lossy().into_owned(), None, None).unwrap();
        let store_pair = analysis
            .findings
            .iter()
            .find(|finding| {
                finding.left.name.starts_with("set-") && finding.right.name.starts_with("set-")
            })
            .expect("store pair finding");
        assert_eq!(store_pair.kind, "store_family_coexistence");
        assert_eq!(store_pair.severity, "info");
        assert_eq!(analysis.stats.store_family_pairs, 1);
        assert!(analysis.findings.iter().any(|finding| {
            finding.kind == "catalog_override"
                && (finding.left.name == "loose.package"
                    || finding.right.name == "loose.package")
        }));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn mixed_text_and_unknown_overlap_requires_review_not_high_warning() {
        let impacts = ["potential_conflict".to_string(), "text_override".to_string()]
            .into_iter()
            .collect::<BTreeSet<_>>();
        assert_eq!(
            finding_severity("mixed_override", &impacts, "same_priority", true),
            "review"
        );
    }

    #[test]
    fn resource_cfg_excludes_unloaded_pair_from_severity_warning() {
        let impacts = ["gameplay_override".to_string()]
            .into_iter()
            .collect::<BTreeSet<_>>();
        assert_eq!(
            finding_severity("gameplay_override", &impacts, "unmatched", true),
            "info"
        );
        assert_eq!(
            finding_severity("gameplay_override", &impacts, "partially_matched", true),
            "info"
        );
        assert_eq!(
            finding_severity("gameplay_override", &impacts, "same_priority", true),
            "high"
        );
        assert_eq!(
            finding_severity("gameplay_override", &impacts, "unmatched", false),
            "high"
        );
    }

    #[test]
    fn advanced_resource_cfg_does_not_claim_a_winner() {
        let package = |name: &str, priority: i32| PackageInfo {
            name: name.to_string(),
            path: PathBuf::from(name),
            relative_path: PathBuf::from(name),
            file_sha256: format!("test-{name}"),
            readable: true,
            is_store: false,
            load_priority: Some(priority),
            load_rule: Some("Packages/*.package".to_string()),
        };

        let (status, winner, _) =
            load_order_info(&package("a.package", 1000), &package("b.package", 500), true, false);

        assert_eq!(status, "advanced_cfg_unresolved");
        assert!(winner.is_none());
    }

    #[test]
    fn package_local_metadata_is_not_cross_package_conflict_evidence() {
        assert!(is_package_local_metadata(TYPE_NMAP));
        assert!(is_package_local_metadata(TYPE_MANIFEST));
        assert!(!is_package_local_metadata(TYPE_STBL));
        assert!(!is_package_local_metadata(TYPE_GEOM));
    }

    #[test]
    fn same_payload_is_shared_not_conflict() {
        assert_eq!(impact_for(TYPE_ITUN, true), "shared_identical");
    }

    #[test]
    fn gameplay_payload_difference_is_gameplay_override() {
        assert_eq!(impact_for(TYPE_ITUN, false), "gameplay_override");
        assert_eq!(impact_for(TYPE_XML, false), "gameplay_override");
    }

    #[test]
    fn script_payload_difference_is_script_conflict() {
        assert_eq!(impact_for(TYPE_S3SA, false), "script_conflict");
    }

    #[test]
    fn visual_and_catalog_payload_differences_are_not_generic_conflicts() {
        assert_eq!(impact_for(TYPE_IMG, false), "visual_override");
        assert_eq!(impact_for(TYPE_LAYO, false), "visual_override");
        assert_eq!(resource_label(TYPE_LAYO), "LAYO");
        assert_eq!(impact_for(TYPE_CASP, false), "catalog_override");
        assert_eq!(impact_for(TYPE_OBJD, false), "catalog_override");
    }

    #[test]
    fn multiple_different_override_classes_are_mixed() {
        let kinds = ["visual_override".to_string(), "gameplay_override".to_string()]
            .into_iter()
            .collect::<BTreeSet<_>>();
        assert_eq!(primary_kind(&kinds, 2), "mixed_override");
    }

    #[test]
    fn known_sims3_resource_families_are_not_generic_unknowns() {
        assert_eq!(resource_label(TYPE_PNG), "PNG");
        assert_eq!(impact_for(TYPE_PNG, false), "visual_override");
        assert_eq!(resource_label(TYPE_BUFF), "BUFF");
        assert_eq!(impact_for(TYPE_BUFF, false), "gameplay_override");
        assert_eq!(resource_label(TYPE_CBLN), "CBLN");
        assert_eq!(resource_label(TYPE_FACE), "FACE");
        assert_eq!(resource_label(TYPE_BGEO), "BGEO");
        assert_eq!(resource_label(TYPE_BOND), "BOND");
        assert_eq!(resource_label(TYPE_BUNIT), "BUNIT");
        for type_id in [TYPE_CBLN, TYPE_FACE, TYPE_BGEO, TYPE_BOND, TYPE_BUNIT] {
            assert_eq!(impact_for(type_id, false), "cas_morph_overlap");
            assert_eq!(impact_for(type_id, true), "shared_identical");
        }
        assert_eq!(severity_for("cas_morph_overlap"), "review");
    }

    #[test]
    fn identical_only_pair_is_informational() {
        let kinds = ["shared_identical".to_string()]
            .into_iter()
            .collect::<BTreeSet<_>>();
        assert_eq!(primary_kind(&kinds, 0), "shared_identical");
        assert_eq!(severity_for("shared_identical"), "info");
    }
}
