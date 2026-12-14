use crate::{
    i18n::AppLanguage,
    manifest::sha256_file,
    resource_cfg::{find_resource_cfg, package_priority, parse_resource_cfg, ResourceCfgInfo},
    scanner::{cached_scan_for, scan_packages_core, ScanPackageItem},
    store_family::{
        catalog_path_for_sha, is_outside_packages, is_under_store_root, store_destination_parts,
    },
    workspace::{
        active_profile, is_protected, load_workspace_for_root, matching_rule,
        split_destination, validate_manual_destination, OrganizationProfile,
    },
};
use chrono::{Local, SecondsFormat};
use serde::Serialize;
use std::{
    collections::{BTreeSet, HashMap, HashSet},
    fs,
    path::{Component, Path, PathBuf},
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanItem {
    pub id: String,
    pub name: String,
    pub source_path: String,
    pub source_relative_path: String,
    pub destination_path: Option<String>,
    pub destination_relative_path: Option<String>,
    pub classification_status: String,
    pub classification_reason: Option<String>,
    pub plan_status: String,
    pub sha256: Option<String>,
    pub size: u64,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlanStats {
    pub selected: usize,
    pub kept_uncategorized: usize,
    pub ready: usize,
    pub already_organized: usize,
    pub duplicate_skipped: usize,
    pub collision_same_content: usize,
    pub collision_different_content: usize,
    pub blocked: usize,
    pub review: usize,
    pub directories_to_create: usize,
    pub store_outside_packages: usize,
}

#[derive(Debug, Clone)]
struct ResourceCfgContext {
    info: ResourceCfgInfo,
    directory: PathBuf,
}

fn resource_cfg_context(root: &Path) -> Option<ResourceCfgContext> {
    let path = find_resource_cfg(root)?;
    let info = parse_resource_cfg(&path).ok()?;
    if !info.precedence_reliable || info.rules.is_empty() {
        return None;
    }
    let directory = path.parent()?.to_path_buf();
    Some(ResourceCfgContext { info, directory })
}

fn is_mods_root(root: &Path) -> bool {
    if root
        .file_name()
        .is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case("mods"))
    {
        return true;
    }
    // Copies or renamed roots ("Mods - Copy") are recognized by their layout:
    // a Resource.cfg next to a Packages directory.
    root.join("Resource.cfg").is_file() && root.join("Packages").is_dir()
}

fn is_packages_root(root: &Path) -> bool {
    root.file_name()
        .is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case("packages"))
}

// When the user selected Mods rather than Mods/Packages, the Manager's
// destination folders must still stay inside Packages, even if the selected
// package has no reliable Resource.cfg rule.
fn ensure_packages_destination(root: &Path, parts: &[String]) -> Vec<String> {
    let mut parts = parts.to_vec();
    let has_packages_prefix = parts.first()
        .is_some_and(|part| part.eq_ignore_ascii_case("Packages"));
    // Explicit legacy rules may contain CAS or Packages/CAS. CAS must not
    // consume a Resource.cfg nesting level. Never produce Packages/Packages.
    let cas_index = usize::from(has_packages_prefix);
    if parts.get(cas_index).is_some_and(|part| part.eq_ignore_ascii_case("CAS")) {
        parts.remove(cas_index);
    }
    if is_packages_root(root) && has_packages_prefix {
        parts.remove(0);
    } else if is_mods_root(root) && !has_packages_prefix {
        parts.insert(0, "Packages".to_string());
    }
    parts
}

fn destination_path(root: &Path, parts: &[String], file_name: &std::ffi::OsStr) -> PathBuf {
    let mut path = root.to_path_buf();
    for part in parts {
        path.push(part);
    }
    path.push(file_name);
    path
}

fn fit_destination_to_resource_cfg(
    root: &Path,
    source: &Path,
    file_name: &std::ffi::OsStr,
    parts: &[String],
    context: Option<&ResourceCfgContext>,
) -> Result<(Vec<String>, Option<String>), String> {
    let packages_parts = ensure_packages_destination(root, parts);
    let Some(context) = context else {
        return Ok((packages_parts, None));
    };

    // When a package is not covered by this Resource.cfg, still preserve the
    // Packages root. Never redirect it into Mods directly.
    let Some(source_priority) = package_priority(&context.info, &context.directory, source) else {
        return Ok((packages_parts, None));
    };

    // Preserve the literal loading prefix from the matching PackedFile rule.
    // For the common layout, selecting Mods (instead of Mods/Packages) must
    // still produce Mods/Packages/... destinations.
    let rule_prefix = source_priority
        .rule
        .replace('\\', "/")
        .split('/')
        .take_while(|component| !component.contains('*'))
        .filter(|component| !component.is_empty())
        .map(str::to_string)
        .collect::<Vec<_>>();
    let root_relative = root
        .strip_prefix(&context.directory)
        .ok()
        .map(|value| {
            value
                .components()
                .filter_map(|component| match component {
                    Component::Normal(value) => Some(value.to_string_lossy().to_string()),
                    _ => None,
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let mut base_prefix = Vec::<String>::new();
    if root_relative.len() < rule_prefix.len()
        && rule_prefix
            .iter()
            .take(root_relative.len())
            .zip(root_relative.iter())
            .all(|(left, right)| left.eq_ignore_ascii_case(right))
    {
        base_prefix.extend(rule_prefix.iter().skip(root_relative.len()).cloned());
    }

    let mut proposed = base_prefix;
    // A Mods-root destination already starts with Packages; do not prepend
    // the rule's Packages prefix a second time.
    let already_prefixed = packages_parts
        .iter()
        .take(proposed.len())
        .zip(proposed.iter())
        .all(|(part, prefix)| part.eq_ignore_ascii_case(prefix))
        && packages_parts.len() >= proposed.len();
    if already_prefixed {
        proposed = packages_parts;
    } else {
        proposed.extend(packages_parts);
    }

    let direct = destination_path(root, &proposed, file_name);
    if package_priority(&context.info, &context.directory, &direct).is_some() {
        let note = (proposed != parts).then(|| {
            format!(
                "Resource.cfg loading prefix preserved: '{}' => '{}'.",
                parts.join("\\"),
                proposed.join("\\")
            )
        });
        return Ok((proposed, note));
    }

    let original = proposed.clone();
    let mut compacted = proposed;
    // Never compact away the literal Packages root under Mods.
    let minimum_depth = if is_mods_root(root) { 2 } else { 1 };
    while compacted.len() > minimum_depth {
        let last = compacted.pop().unwrap();
        let previous = compacted.pop().unwrap();
        compacted.push(format!("{previous} - {last}"));

        let candidate = destination_path(root, &compacted, file_name);
        if package_priority(&context.info, &context.directory, &candidate).is_some() {
            return Ok((
                compacted.clone(),
                Some(format!(
                    "Resource.cfg depth adaptation: '{}' was compacted to '{}' so the game can load the organized package.",
                    original.join("\\"),
                    compacted.join("\\")
                )),
            ));
        }
    }

    Err(format!(
        "Resource.cfg does not load the proposed destination '{}' and it could not be compacted into a covered depth.",
        original.join("\\")
    ))
}


#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizationPlan {
    pub root: String,
    pub items: Vec<PlanItem>,
    pub stats: PlanStats,
    pub directories_to_create: Vec<String>,
    pub manifest_preview: String,
    pub can_execute: bool,
}

fn language_code(language: AppLanguage) -> &'static str {
    match language {
        AppLanguage::En => "en",
        AppLanguage::Pt => "pt",
        AppLanguage::Es => "es",
    }
}

fn invalid_windows_component(value: &str) -> bool {
    if value.is_empty() || value == "." || value == ".." {
        return true;
    }
    if value.ends_with(' ') || value.ends_with('.') {
        return true;
    }
    if value
        .chars()
        .any(|ch| ch < '\u{20}' || matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*'))
    {
        return true;
    }

    let stem = value
        .split('.')
        .next()
        .unwrap_or(value)
        .trim()
        .to_ascii_uppercase();

    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.as_bytes()[3].is_ascii_digit()
            && stem.as_bytes()[3] != b'0')
}

fn validate_destination_parts(parts: &[String]) -> Result<(), String> {
    if parts.is_empty() {
        return Err("destination has no category parts".to_string());
    }
    for part in parts {
        if invalid_windows_component(part) {
            return Err(format!("unsafe destination folder component: {part}"));
        }
    }
    Ok(())
}

fn path_is_within_root(root: &Path, candidate: &Path) -> bool {
    candidate
        .components()
        .zip(root.components())
        .all(|(candidate_component, root_component)| candidate_component == root_component)
        && candidate.components().count() >= root.components().count()
}

fn relative_key(path: &Path) -> String {
    path.components()
        .filter_map(|component| match component {
            Component::Normal(value) => Some(value.to_string_lossy().to_string()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("\\")
}

fn add_missing_directories(root: &Path, parts: &[String], output: &mut BTreeSet<String>) {
    let mut relative = PathBuf::new();
    for part in parts {
        relative.push(part);
        if !root.join(&relative).exists() {
            output.insert(relative_key(&relative));
        }
    }
}

fn is_not_categorized_root(value: &str) -> bool {
    matches!(
        value.to_ascii_lowercase().as_str(),
        "not categorized"
            | "sem categoria"
            | "não categorizado"
            | "nao categorizado"
            | "sin categorizar"
    )
}

fn fallback_relative_path(
    root: &Path,
    language: AppLanguage,
    source_relative: &str,
    source_hash: &str,
) -> Result<(PathBuf, Vec<String>), String> {
    let source_relative = Path::new(source_relative);
    let components = source_relative
        .components()
        .map(|component| match component {
            Component::Normal(value) => Ok(value.to_string_lossy().to_string()),
            _ => Err(format!(
                "Source relative path is not safe for Not Categorized: {}",
                source_relative.display()
            )),
        })
        .collect::<Result<Vec<_>, _>>()?;

    let file_name = components
        .last()
        .cloned()
        .ok_or_else(|| "Source relative path has no filename.".to_string())?;

    let mut parent_parts = components[..components.len().saturating_sub(1)].to_vec();
    if is_mods_root(root)
        && parent_parts
            .first()
            .is_some_and(|part| part.eq_ignore_ascii_case("packages"))
    {
        parent_parts.remove(0);
    }
    if parent_parts
        .first()
        .map(|value| is_not_categorized_root(value))
        .unwrap_or(false)
    {
        parent_parts.remove(0);
    }
    let mut destination_parts = vec![language.not_categorized_folder().to_string()];
    destination_parts.extend(parent_parts);
    destination_parts = ensure_packages_destination(root, &destination_parts);

    let mut destination_relative = PathBuf::new();
    for part in &destination_parts {
        destination_relative.push(part);
    }
    destination_relative.push(&file_name);

    let source_absolute = root.join(source_relative);
    let mut destination_absolute = root.join(&destination_relative);

    if destination_absolute.exists()
        && !same_path_case_insensitive(&source_absolute, &destination_absolute)
    {
        let file = Path::new(&file_name);
        let stem = file
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("package");
        let extension = file.extension().and_then(|value| value.to_str()).unwrap_or("package");
        let short_hash = &source_hash[..source_hash.len().min(8)];

        let mut attempt = 0usize;
        loop {
            let suffix = if attempt == 0 {
                format!(" [{short_hash}]")
            } else {
                format!(" [{short_hash}-{attempt}]")
            };
            let candidate_name = format!("{stem}{suffix}.{extension}");
            let mut candidate = PathBuf::new();
            for part in &destination_parts {
                candidate.push(part);
            }
            candidate.push(candidate_name);
            let candidate_absolute = root.join(&candidate);
            if !candidate_absolute.exists() {
                destination_relative = candidate;
                destination_absolute = candidate_absolute;
                break;
            }
            attempt += 1;
        }
    }

    let _ = destination_absolute;
    Ok((destination_relative, destination_parts))
}

fn same_path_case_insensitive(left: &Path, right: &Path) -> bool {
    relative_key(left).eq_ignore_ascii_case(&relative_key(right))
}

fn retarget_item_to_not_categorized(
    root: &Path,
    language: AppLanguage,
    item: &mut PlanItem,
    directories: &mut BTreeSet<String>,
    status: &str,
) -> Result<(), String> {
    let hash = item
        .sha256
        .as_deref()
        .ok_or_else(|| format!("Missing SHA-256 for {}", item.name))?;
    let (destination_relative, destination_parts) =
        fallback_relative_path(root, language, &item.source_relative_path, hash)?;
    let destination = root.join(&destination_relative);
    let destination_relative_text = relative_key(&destination_relative);

    if relative_key(Path::new(&item.source_relative_path))
        .eq_ignore_ascii_case(&destination_relative_text)
    {
        item.plan_status = "already_organized".to_string();
        item.destination_path = Some(destination.to_string_lossy().to_string());
        item.destination_relative_path = Some(destination_relative_text);
        return Ok(());
    }

    add_missing_directories(root, &destination_parts, directories);
    item.plan_status = status.to_string();
    item.destination_path = Some(destination.to_string_lossy().to_string());
    item.destination_relative_path = Some(destination_relative_text);
    Ok(())
}

fn mark_intra_plan_destination_collisions(items: &mut [PlanItem], stats: &mut PlanStats) {
    let mut destinations = HashMap::<String, Vec<usize>>::new();

    for (index, item) in items.iter().enumerate() {
        if item.plan_status != "ready" {
            continue;
        }
        let Some(destination) = item.destination_relative_path.as_ref() else {
            continue;
        };
        let key = destination.replace('/', "\\").to_ascii_lowercase();
        destinations.entry(key).or_default().push(index);
    }

    for indices in destinations.values().filter(|indices| indices.len() > 1) {
        let first_index = indices[0];
        let first = &items[first_index];
        let first_hash = first.sha256.as_deref().unwrap_or_default();
        let first_size = first.size;
        let same_content = indices.iter().all(|index| {
            let item = &items[*index];
            item.size == first_size
                && item
                    .sha256
                    .as_deref()
                    .map(|hash| hash.eq_ignore_ascii_case(first_hash))
                    .unwrap_or(false)
        });

        if same_content {
            // Keep one representative ready for the destination. Extra byte-identical
            // sources stay in place and can later be handled from Duplicates/Quarantine.
            for index in indices.iter().skip(1) {
                let item = &mut items[*index];
                item.plan_status = "duplicate_skipped".to_string();
                stats.duplicate_skipped += 1;
                item.warnings.push(
                    "Another selected package with identical bytes will be moved to this destination. This duplicate will be left in place."
                        .to_string(),
                );
            }
        } else {
            // Keep the first copy ready so the plan can still move one package
            // to this destination; the preview shows which copy was kept and
            // lets the user swap it for another copy before organizing. The
            // other copies stay in place and are never overwritten.
            items[first_index].warnings.push(
                "Another copy with different data targets this destination. This copy is kept."
                    .to_string(),
            );
            for index in indices.iter().skip(1) {
                let item = &mut items[*index];
                item.plan_status = "collision_different_content".to_string();
                stats.collision_different_content += 1;
                item.warnings.push(
                    "Another copy is kept for this destination instead. This copy stays in place."
                        .to_string(),
                );
            }
        }
    }
}

fn plan_can_execute(stats: &PlanStats, read_only: bool) -> bool {
    !read_only && stats.ready + stats.review > 0 && stats.blocked == 0
}

/// Name of the folder (inside Packages) that collects what Organize left behind.
pub const REVIEW_FOLDER: &str = "Manager Review";

fn in_review_folder(relative_path: &str) -> bool {
    let normalized = relative_path.replace('/', "\\").to_ascii_lowercase();
    let review = REVIEW_FOLDER.to_ascii_lowercase();
    normalized.starts_with(&format!("{review}\\"))
        || normalized.contains(&format!("\\{review}\\"))
}

#[allow(clippy::too_many_arguments)]
fn sweep_into_review(
    root: &Path,
    packages_root: Option<&Path>,
    scan_by_canonical: &HashMap<PathBuf, &ScanPackageItem>,
    selected: &HashSet<PathBuf>,
    selected_hashes: &HashMap<PathBuf, String>,
    profile: &crate::workspace::OrganizationProfile,
    resource_cfg: Option<&ResourceCfgContext>,
    selected_only: bool,
    items: &mut Vec<PlanItem>,
    directories: &mut BTreeSet<String>,
) -> Result<(), String> {
    let library = packages_root.unwrap_or(root);
    // Destinations already taken by this plan.
    let mut taken = items
        .iter()
        .filter(|item| item.plan_status.starts_with("ready"))
        .filter_map(|item| item.destination_relative_path.as_ref())
        .map(|path| path.to_ascii_lowercase())
        .collect::<HashSet<_>>();

    // Unselected packages that Organize cannot place automatically.
    let mut unselected = scan_by_canonical
        .iter()
        .filter(|_| !selected_only)
        .filter(|(path, _)| !selected.contains(*path))
        .filter(|(path, _)| path_is_within_root(library, path))
        .filter(|(_, item)| {
            let rule = item.status != "invalid"
                && matching_rule(
                    profile,
                    &item.name,
                    &item.relative_path,
                    item.category.as_deref(),
                    item.sub_category.as_deref(),
                    &item.detected_from,
                )
                .is_some();
            let placeable = item.status == "classified"
                && !item.destination_parts.is_empty()
                && matches!(item.classification_confidence.as_str(), "high" | "manual");
            !rule && !placeable
        })
        .filter(|(_, item)| !is_protected(&item.relative_path, profile) && !in_review_folder(&item.relative_path))
        .map(|(path, item)| (path.clone(), *item))
        .collect::<Vec<_>>();
    unselected.sort_by_key(|(_, item)| item.relative_path.to_ascii_lowercase());
    let unselected_paths = unselected.iter().map(|(path, _)| path.clone()).collect::<Vec<_>>();
    let unselected_hashes = crate::cache::file_sha256_many(&unselected_paths);

    let review_parts = |source: &Path| -> Vec<String> {
        let mut parts = vec![REVIEW_FOLDER.to_string()];
        if let Some(parent) = source.strip_prefix(library).ok().and_then(Path::parent) {
            parts.extend(parent.components().filter_map(|component| match component {
                Component::Normal(value) => Some(value.to_string_lossy().to_string()),
                _ => None,
            }));
        }
        parts
    };

    let place = |source: &Path,
                     taken: &mut HashSet<String>,
                     directories: &mut BTreeSet<String>|
     -> Option<(PathBuf, String, Option<String>)> {
        let file_name = source.file_name()?;
        let (parts, note) =
            fit_destination_to_resource_cfg(root, source, file_name, &review_parts(source), resource_cfg).ok()?;
        validate_destination_parts(&parts).ok()?;
        let destination = destination_path(root, &parts, file_name);
        if destination.exists() {
            return None;
        }
        let relative = relative_key(destination.strip_prefix(root).ok()?);
        if !taken.insert(relative.to_ascii_lowercase()) {
            return None;
        }
        add_missing_directories(root, &parts, directories);
        Some((destination, relative, note))
    };

    // Selected packages that stayed behind.
    for item in items.iter_mut() {
        if !matches!(
            item.plan_status.as_str(),
            "keep_uncategorized" | "duplicate_skipped" | "collision_same_content" | "collision_different_content"
        ) || in_review_folder(&item.source_relative_path)
        {
            continue;
        }
        if item.sha256.is_none() { continue; }
        let source = PathBuf::from(&item.source_path);
        let Ok(canonical) = source.canonicalize() else { continue };
        if !path_is_within_root(library, &canonical) {
            continue;
        }
        if let Some((destination, relative, note)) = place(&canonical, &mut taken, directories) {
            item.warnings.push(format!(
                "Organize could not place it ({}); it goes to {} for review.",
                item.plan_status, REVIEW_FOLDER
            ));
            if let Some(note) = note {
                item.warnings.push(note);
            }
            item.plan_status = "ready_review".to_string();
            item.destination_path = Some(destination.to_string_lossy().to_string());
            item.destination_relative_path = Some(relative);
        }
    }

    // Packages that were not selected because they cannot be categorized.
    for ((path, item), hash) in unselected.into_iter().zip(unselected_hashes) {
        let Ok(hash) = hash else { continue };
        // Known Store packages are never swept to Manager Review: selecting
        // them organizes them into The Sims 3 Store instead.
        if catalog_path_for_sha(&hash).is_some() {
            continue;
        }
        let Some((destination, relative, note)) = place(&path, &mut taken, directories) else { continue };
        let size = fs::metadata(&path).map(|metadata| metadata.len()).unwrap_or(item.file_size);
        let mut warnings = vec![format!(
            "The scan could not categorize this package ({}); it goes to {} for review.",
            item.status, REVIEW_FOLDER
        )];
        warnings.extend(note);
        items.push(PlanItem {
            id: item.id.clone(),
            name: item.name.clone(),
            source_path: path.to_string_lossy().to_string(),
            source_relative_path: item.relative_path.clone(),
            destination_path: Some(destination.to_string_lossy().to_string()),
            destination_relative_path: Some(relative),
            classification_status: item.status.clone(),
            classification_reason: item.classification_reason.clone(),
            plan_status: "ready_review".to_string(),
            sha256: Some(hash),
            size,
            warnings,
        });
    }
    let _ = selected_hashes;
    Ok(())
}

fn manifest_preview(
    root: &Path,
    language: AppLanguage,
    ready_items: &[PlanItem],
) -> String {
    let mut out = String::new();
    out.push_str("S3CC MANAGER RESTORE MANIFEST\n");
    out.push_str("version=1\n");
    out.push_str(&format!(
        "created_at={}\n",
        Local::now().to_rfc3339_opts(SecondsFormat::Secs, true)
    ));
    out.push_str(&format!("mode=PREVIEW\n"));
    out.push_str(&format!("organization_language={}\n", language_code(language)));
    out.push_str(&format!("root={}\n", root.display()));
    out.push_str(&format!("files={}\n\n", ready_items.len()));

    for item in ready_items {
        out.push_str("[file]\n");
        if let Some(hash) = &item.sha256 {
            out.push_str(&format!("sha256={hash}\n"));
        }
        out.push_str(&format!("size={}\n", item.size));
        out.push_str(&format!("original={}\n", item.source_relative_path));
        if let Some(destination) = &item.destination_relative_path {
            out.push_str(&format!("organized={destination}\n"));
        }
        out.push_str("[/file]\n\n");
    }

    out
}

fn make_blocked(item: &ScanPackageItem, reason: String) -> PlanItem {
    PlanItem {
        id: item.id.clone(),
        name: item.name.clone(),
        source_path: item.path.clone(),
        source_relative_path: item.relative_path.clone(),
        destination_path: None,
        destination_relative_path: None,
        classification_status: item.status.clone(),
        classification_reason: item.classification_reason.clone(),
        plan_status: "blocked".to_string(),
        sha256: None,
        size: item.file_size,
        warnings: vec![reason],
    }
}

fn destination_parts_with_prefix(parts: Vec<String>, prefix: &[String]) -> Vec<String> {
    if prefix.is_empty() {
        return parts;
    }
    // Scan destinations for a Mods root already start with Packages, while
    // rule/manual destinations are relative to Packages. Normalize before
    // applying the prefix so it lands inside Packages exactly once:
    // Packages + prefix + destination, never prefix + Packages + destination.
    let mut normalized = parts;
    if normalized
        .first()
        .is_some_and(|part| part.eq_ignore_ascii_case("Packages"))
    {
        normalized.remove(0);
    }
    if normalized
        .first()
        .is_some_and(|part| part.eq_ignore_ascii_case("CAS"))
    {
        normalized.remove(0);
    }
    let mut prefixed = prefix.to_vec();
    prefixed.extend(normalized);
    prefixed
}

// Single source of truth for where automatic organization would put a
// package: classification destination, custom rule,
// destination prefix and Resource.cfg depth fitting. The Planner and the
// scanner's already-organized detection must agree, otherwise organized
// packages would reappear as pending after a rescan.
fn resolved_destination_parts(
    root: &Path,
    source: &Path,
    item: &ScanPackageItem,
    profile: &OrganizationProfile,
    resource_cfg: Option<&ResourceCfgContext>,
) -> Result<(Vec<String>, Option<String>), String> {
    resolved_destination_parts_with_manual(root, source, item, profile, resource_cfg, None, None)
}

fn resolved_destination_parts_with_manual(
    root: &Path,
    source: &Path,
    item: &ScanPackageItem,
    profile: &OrganizationProfile,
    resource_cfg: Option<&ResourceCfgContext>,
    manual_destination: Option<&str>,
    store_destination: Option<Vec<String>>,
) -> Result<(Vec<String>, Option<String>), String> {
    let mut destination_parts = item.destination_parts.clone();
    let mut classification_reason = item.classification_reason.clone();
    let mut store_literal = false;

    if let Some(manual_destination) = manual_destination {
        destination_parts = split_destination(manual_destination);
        classification_reason = Some(format!(
            "Manual organization destination => {}",
            destination_parts.join("\\")
        ));
    } else if let Some(rule) = matching_rule(
        profile,
        &item.name,
        &item.relative_path,
        item.category.as_deref(),
        item.sub_category.as_deref(),
        &item.detected_from,
    ) {
        destination_parts = split_destination(&rule.destination);
        classification_reason = Some(format!(
            "{} | Custom rule '{}' => {}",
            classification_reason.unwrap_or_default(),
            rule.name,
            destination_parts.join("\\")
        ));
    }
    if manual_destination.is_none()
        && matching_rule(
            profile,
            &item.name,
            &item.relative_path,
            item.category.as_deref(),
            item.sub_category.as_deref(),
            &item.detected_from,
        )
        .is_none()
    {
        if let Some(store_parts) = store_destination {
            // Known Store package: literal Store folder structure under
            // The Sims 3 Store, without destination prefix or Resource.cfg
            // depth compaction renaming the folders.
            destination_parts = store_parts;
            classification_reason = Some(format!(
                "The Sims 3 Store catalog => {}",
                destination_parts.join("\\")
            ));
            store_literal = true;
        }
    }
    if !store_literal {
        destination_parts = destination_parts_with_prefix(
            destination_parts,
            &split_destination(&profile.destination_prefix),
        );
    }

    let file_name = source
        .file_name()
        .ok_or_else(|| format!("Source has no filename: {}", source.display()))?;

    let (fitted, note) = if store_literal {
        let fitted = ensure_packages_destination(root, &destination_parts);
        let note = resource_cfg.and_then(|context| {
            let direct = destination_path(root, &fitted, file_name);
            package_priority(&context.info, &context.directory, &direct)
                .is_none()
                .then(|| {
                    "Resource.cfg does not cover this folder depth; the literal Store structure was kept. Add a PackedFile rule for deeper folders so the game loads it.".to_string()
                })
        });
        (fitted, note)
    } else {
        fit_destination_to_resource_cfg(
            root,
            source,
            file_name,
            &destination_parts,
            resource_cfg,
        )?
    };
    if let Some(note) = note {
        classification_reason = Some(format!(
            "{} | {}",
            classification_reason.unwrap_or_default(),
            note
        ));
    }
    validate_destination_parts(&fitted)?;
    Ok((fitted, classification_reason))
}

// Mark packages that already sit exactly where automatic organization
// would put them, so the Manager can drop them from the pending list
// after a rescan instead of preselecting them again.
pub(crate) fn annotate_already_organized(root: &Path, items: &mut [ScanPackageItem]) {
    if !is_mods_root(root) && !is_packages_root(root) {
        return;
    }
    let workspace = load_workspace_for_root(root);
    let profile = active_profile(&workspace);
    let resource_cfg = resource_cfg_context(root);
    let mods_root = is_mods_root(root);

    for item in items.iter_mut() {
        item.already_organized = false;
        // Already under The Sims 3 Store: organized by definition, whatever
        // the classifier would propose for the same package loose.
        if is_under_store_root(&item.relative_path) {
            item.already_organized = true;
            let parent_parts = item
                .relative_path
                .replace('/', "\\")
                .split('\\')
                .collect::<Vec<_>>();
            if parent_parts.len() > 1 {
                item.destination_parts = parent_parts[..parent_parts.len() - 1]
                    .iter()
                    .map(|part| part.to_string())
                    .collect();
                item.destination_path = Some(item.destination_parts.join("\\"));
            }
            continue;
        }
        // Mirror the Planner: a custom rule can also cover a package the
        // scanner could not classify (but never an unreadable one).
        let rule = if item.status == "invalid" {
            None
        } else {
            matching_rule(
                &profile,
                &item.name,
                &item.relative_path,
                item.category.as_deref(),
                item.sub_category.as_deref(),
                &item.detected_from,
            )
        };
        if rule.is_none()
            && (item.status != "classified"
                || item.destination_parts.is_empty()
                || !matches!(item.classification_confidence.as_str(), "high" | "manual"))
        {
            continue;
        }
        if mods_root
            && !item
                .relative_path
                .replace('/', "\\")
                .to_ascii_lowercase()
                .starts_with("packages\\")
        {
            continue;
        }
        let source = Path::new(&item.path);
        let Ok((destination_parts, _)) =
            resolved_destination_parts(root, source, item, &profile, resource_cfg.as_ref())
        else {
            continue;
        };
        let mut destination_relative = PathBuf::new();
        for part in &destination_parts {
            destination_relative.push(part);
        }
        destination_relative.push(&item.name);
        item.already_organized = relative_key(Path::new(&item.relative_path))
            .eq_ignore_ascii_case(&relative_key(&destination_relative));
    }
}

pub fn build_organization_plan_blocking(
    folder: String,
    language: AppLanguage,
    selected_paths: Vec<String>,
    selected_only: Option<bool>,
) -> Result<OrganizationPlan, String> {
    build_organization_plan_inner(folder, language, selected_paths, selected_only, None)
}

#[tauri::command]
pub async fn build_organization_plan(
    folder: String,
    language: AppLanguage,
    selected_paths: Vec<String>,
    selected_only: Option<bool>,
) -> Result<OrganizationPlan, String> {
    // Planning canonicalizes/hashes packages and may fall back to a scan.
    // A synchronous Tauri command would run that on the main thread and
    // Windows would mark the window as not responding.
    tauri::async_runtime::spawn_blocking(move || {
        build_organization_plan_blocking(folder, language, selected_paths, selected_only)
    })
    .await
    .map_err(|error| format!("Organization planner worker failed: {error}"))?
}

pub fn build_manual_organization_plan_blocking(
    folder: String,
    language: AppLanguage,
    selected_paths: Vec<String>,
    destination: String,
) -> Result<OrganizationPlan, String> {
    let destination = validate_manual_destination(&destination)?;
    if destination.is_empty() {
        return Err("Manual organization destination is empty.".to_string());
    }
    build_organization_plan_inner(
        folder,
        language,
        selected_paths,
        Some(true),
        Some(destination),
    )
}

#[tauri::command]
pub async fn build_manual_organization_plan(
    folder: String,
    language: AppLanguage,
    selected_paths: Vec<String>,
    destination: String,
) -> Result<OrganizationPlan, String> {
    tauri::async_runtime::spawn_blocking(move || {
        build_manual_organization_plan_blocking(folder, language, selected_paths, destination)
    })
    .await
    .map_err(|error| format!("Manual organization planner worker failed: {error}"))?
}

fn build_organization_plan_inner(
    folder: String,
    language: AppLanguage,
    selected_paths: Vec<String>,
    selected_only: Option<bool>,
    manual_destination: Option<String>,
) -> Result<OrganizationPlan, String> {
    if selected_paths.is_empty() {
        return Err("No packages were selected.".to_string());
    }
    // When true, only the selected packages are swept to Manager Review; other
    // uncategorizable packages are left alone (used by the per-item review action).
    let selected_only = selected_only.unwrap_or(false);

    let root_input = PathBuf::from(folder.trim());
    let root = root_input
        .canonicalize()
        .map_err(|error| format!("Could not resolve root folder: {error}"))?;

    if !root.is_dir() {
        return Err(format!("Root is not a directory: {}", root.display()));
    }
    if !is_mods_root(&root) && !is_packages_root(&root) {
        return Err(
            "Select Mods or Mods/Packages for organization. All category folders must be directly inside Packages."
                .to_string(),
        );
    }

    // A Mods root may also contain Overrides, DCCache and other directories.
    // Never organize those as Packages or create category folders beside Packages.
    let packages_root = if is_mods_root(&root) {
        let path = root.join("Packages")
            .canonicalize()
            .map_err(|_| "The selected Mods folder must contain a Packages directory.".to_string())?;
        if !path.is_dir() || !path_is_within_root(&root, &path) {
            return Err("Mods/Packages is not a safe directory inside the selected Mods root.".to_string());
        }
        Some(path)
    } else {
        None
    };

    let workspace = load_workspace_for_root(&root);
    let profile = active_profile(&workspace);
    let resource_cfg = resource_cfg_context(&root);
    let scan = match cached_scan_for(&root, language) {
        Some(scan) => scan,
        None => scan_packages_core(root.to_string_lossy().to_string(), language, None)?,
    };

    let mut scan_by_canonical = HashMap::<PathBuf, &ScanPackageItem>::new();
    for item in &scan.items {
        if let Ok(path) = PathBuf::from(&item.path).canonicalize() {
            scan_by_canonical.insert(path, item);
        }
    }

    let mut selected = HashSet::<PathBuf>::new();
    for raw in selected_paths {
        let canonical = PathBuf::from(&raw)
            .canonicalize()
            .map_err(|error| format!("Could not resolve selected file {raw}: {error}"))?;

        if !path_is_within_root(&root, &canonical) {
            return Err(format!("Selected file escaped the selected root: {raw}"));
        }

        selected.insert(canonical);
    }

    let unknown_selection = selected
        .iter()
        .filter(|path| !scan_by_canonical.contains_key(*path))
        .take(3)
        .map(|path| path.to_string_lossy().to_string())
        .collect::<Vec<_>>();

    if !unknown_selection.is_empty() {
        return Err(format!(
            "Selection contains files outside the current scan: {}",
            unknown_selection.join(", ")
        ));
    }

    // Hashes from the scan are reused; anything changed since then is hashed
    // again, on several threads.
    let selected_list = selected.iter().cloned().collect::<Vec<_>>();
    let mut selected_hashes = HashMap::<PathBuf, String>::new();
    for (path, hash) in selected_list
        .iter()
        .zip(crate::cache::file_sha256_many(&selected_list))
    {
        let hash = hash
            .map_err(|error| format!("Could not hash selected package {}: {error}", path.display()))?;
        selected_hashes.insert(path.clone(), hash.clone());
    }

    let mut stats = PlanStats {
        selected: selected.len(),
        ..PlanStats::default()
    };
    // Store packages placed by this plan, for .png thumbnails that
    // accompany the package to the same destination folder.
    let mut store_placed: Vec<(String, PathBuf, String)> = Vec::new();
    let mut items = Vec::with_capacity(selected.len());
    let mut directories = BTreeSet::new();

    let mut ordered = selected
        .iter()
        .filter_map(|path| scan_by_canonical.get(path).copied())
        .collect::<Vec<_>>();
    ordered.sort_by_key(|item| item.relative_path.to_ascii_lowercase());

    for item in ordered {
        // A protected package simply stays where it is; it never blocks the rest
        // of the plan.
        if is_protected(&item.relative_path, &profile) {
            if manual_destination.is_some() {
                stats.blocked += 1;
            } else {
                stats.kept_uncategorized += 1;
            }
            let mut kept = make_blocked(
                item,
                "This package is inside a protected folder and stays where it is.".to_string(),
            );
            kept.plan_status = "protected".to_string();
            items.push(kept);
            continue;
        }

        let source = PathBuf::from(&item.path);
        let source_canonical = source
            .canonicalize()
            .map_err(|error| format!("Could not resolve source {}: {error}", source.display()))?;
        let source_hash = selected_hashes
            .get(&source_canonical)
            .cloned()
            .ok_or_else(|| format!("Missing selected package hash: {}", source.display()))?;

        // Known Store package, identified by SHA-256 against the embedded
        // catalog even when loose in Mods.
        let store_catalog_path = if manual_destination.is_none() {
            catalog_path_for_sha(&source_hash)
        } else {
            None
        };
        if let Some(catalog_path) = store_catalog_path {
            if is_outside_packages(catalog_path) {
                // Lots and worlds do not belong in Mods/Packages. Mark
                // them in the plan; never move them automatically.
                let mut marked = make_blocked(
                    item,
                    format!(
                        "The Sims 3 Store lot/world ({catalog_path}) does not belong in Mods/Packages: lots go to the Library and worlds to GameData/Shared/NonPackaged/Worlds. It stays where it is; move it manually."
                    ),
                );
                marked.plan_status = "store_outside_packages".to_string();
                marked.classification_reason =
                    Some(format!("The Sims 3 Store catalog => {catalog_path}"));
                marked.sha256 = Some(source_hash.clone());
                items.push(marked);
                continue;
            }
        }

        if packages_root
            .as_ref()
            .is_some_and(|packages| !path_is_within_root(packages, &source_canonical))
        {
            stats.blocked += 1;
            items.push(make_blocked(
                item,
                "The package is outside Mods/Packages. It will not be moved into the organized Packages library.".to_string(),
            ));
            continue;
        }

        // Custom rules also cover packages the scanner could not classify
        // (but never unreadable ones).
        let rule = if item.status == "invalid" {
            None
        } else {
            matching_rule(
                &profile,
                &item.name,
                &item.relative_path,
                item.category.as_deref(),
                item.sub_category.as_deref(),
                &item.detected_from,
            )
        };

        if manual_destination.is_some() && item.status == "invalid" {
            stats.blocked += 1;
            items.push(make_blocked(
                item,
                "Invalid or unreadable packages cannot be organized manually.".to_string(),
            ));
            continue;
        }
        if manual_destination.is_some() && rule.is_some() {
            stats.blocked += 1;
            items.push(make_blocked(
                item,
                "A custom rule covers this package and takes precedence over manual organization.".to_string(),
            ));
            continue;
        }

        if manual_destination.is_none()
            && rule.is_none()
            && store_catalog_path.is_none()
            && (item.status != "classified"
                || item.destination_parts.is_empty()
                || !matches!(item.classification_confidence.as_str(), "high" | "manual"))
        {
            let source_size = fs::metadata(&source)
                .map_err(|error| format!("Could not stat {}: {error}", source.display()))?
                .len();
            stats.kept_uncategorized += 1;
            items.push(PlanItem {
                id: item.id.clone(),
                name: item.name.clone(),
                source_path: source.to_string_lossy().to_string(),
                source_relative_path: item.relative_path.clone(),
                destination_path: None,
                destination_relative_path: None,
                classification_status: item.status.clone(),
                classification_reason: item.classification_reason.clone(),
                plan_status: "keep_uncategorized".to_string(),
                sha256: Some(source_hash),
                size: source_size,
                warnings: vec![format!(
                    "Classification status '{}' with confidence '{}' has no safe automatic destination. The package will stay in place and remain visible as '{}'.",
                    item.status,
                    item.classification_confidence,
                    language.not_categorized_folder()
                )],
            });
            continue;
        }

        let (destination_parts, classification_reason) = match resolved_destination_parts_with_manual(
            &root,
            &source_canonical,
            item,
            &profile,
            resource_cfg.as_ref(),
            manual_destination.as_deref(),
            store_catalog_path.map(store_destination_parts),
        ) {
            Ok(resolved) => resolved,
            Err(reason) => {
                stats.blocked += 1;
                items.push(make_blocked(item, reason));
                continue;
            }
        };

        let file_name = source
            .file_name()
            .ok_or_else(|| format!("Source has no filename: {}", source.display()))?;

        if !path_is_within_root(&root, &source_canonical) {
            return Err(format!(
                "Source escaped the selected root: {}",
                source.display()
            ));
        }

        let mut destination_relative = PathBuf::new();
        for part in &destination_parts {
            destination_relative.push(part);
        }
        destination_relative.push(file_name);

        let destination = root.join(&destination_relative);
        if packages_root.is_some() && !destination.starts_with(root.join("Packages")) {
            stats.blocked += 1;
            items.push(make_blocked(item, "Destination is outside Mods/Packages.".to_string()));
            continue;
        }
        let destination_relative_text = relative_key(&destination_relative);
        if relative_key(Path::new(&item.relative_path)).eq_ignore_ascii_case(&destination_relative_text) {
            stats.already_organized += 1;
            if store_catalog_path.is_some() {
                store_placed.push((
                    item.id.clone(),
                    source_canonical.clone(),
                    destination_relative_text.clone(),
                ));
            }
            items.push(PlanItem {
                id: item.id.clone(),
                name: item.name.clone(),
                source_path: source.to_string_lossy().to_string(),
                source_relative_path: item.relative_path.clone(),
                destination_path: Some(destination.to_string_lossy().to_string()),
                destination_relative_path: Some(destination_relative_text),
                classification_status: item.status.clone(),
                classification_reason: classification_reason.clone(),
                plan_status: "already_organized".to_string(),
                sha256: Some(source_hash),
                size: item.file_size,
                warnings: Vec::new(),
            });
            continue;
        }

        let source_size = fs::metadata(&source)
            .map_err(|error| format!("Could not stat {}: {error}", source.display()))?
            .len();

        if destination.exists() {
            let (target_hash, target_size) = sha256_file(&destination)
                .map_err(|error| format!("Could not hash collision target {}: {error}", destination.display()))?;

            let same = source_size == target_size && source_hash.eq_ignore_ascii_case(&target_hash);
            if same {
                stats.duplicate_skipped += 1;
            } else {
                stats.collision_different_content += 1;
            }

            items.push(PlanItem {
                id: item.id.clone(),
                name: item.name.clone(),
                source_path: source.to_string_lossy().to_string(),
                source_relative_path: item.relative_path.clone(),
                destination_path: Some(destination.to_string_lossy().to_string()),
                destination_relative_path: Some(destination_relative_text),
                classification_status: item.status.clone(),
                classification_reason: classification_reason.clone(),
                plan_status: if same {
                    "duplicate_skipped".to_string()
                } else {
                    "collision_different_content".to_string()
                },
                sha256: Some(source_hash),
                size: source_size,
                warnings: vec![if same {
                    "The categorized destination already contains a byte-identical file. This copy will stay in place; use Duplicates/Quarantine for explicit review.".to_string()
                } else {
                    "The categorized destination already contains different data with the same name. This package will stay in place until the collision is reviewed.".to_string()
                }],
            });
            continue;
        }

        add_missing_directories(&root, &destination_parts, &mut directories);
        stats.ready += 1;
        if store_catalog_path.is_some() {
            store_placed.push((
                item.id.clone(),
                source_canonical.clone(),
                destination_relative_text.clone(),
            ));
        }
        items.push(PlanItem {
            id: item.id.clone(),
            name: item.name.clone(),
            source_path: source.to_string_lossy().to_string(),
            source_relative_path: item.relative_path.clone(),
            destination_path: Some(destination.to_string_lossy().to_string()),
            destination_relative_path: Some(destination_relative_text),
            classification_status: item.status.clone(),
            classification_reason: classification_reason.clone(),
            plan_status: "ready".to_string(),
            sha256: Some(source_hash),
            size: source_size,
            warnings: Vec::new(),
        });
    }

    // Store .png thumbnails accompany their package to the same folder.
    for (item_id, source_canonical, destination_relative_text) in &store_placed {
        let png_source = source_canonical.with_extension("png");
        if !png_source.is_file() {
            continue;
        }
        let Some(png_name) = png_source.file_name().map(|name| name.to_string_lossy().to_string())
        else {
            continue;
        };
        let destination_folder = destination_relative_text
            .rsplit_once('\\')
            .map(|(folder, _)| folder.to_string())
            .unwrap_or_default();
        let png_destination_relative = if destination_folder.is_empty() {
            png_name.clone()
        } else {
            format!("{destination_folder}\\{png_name}")
        };
        let png_destination = root.join(png_destination_relative.replace('\\', "/"));
        let png_source_relative = png_source
            .strip_prefix(&root)
            .map(|path| relative_key(path))
            .unwrap_or_else(|_| png_source.to_string_lossy().to_string());
        if relative_key(Path::new(&png_source_relative))
            .eq_ignore_ascii_case(&png_destination_relative)
        {
            continue; // thumbnail already beside the organized package
        }
        let Ok((png_hash, png_size)) = sha256_file(&png_source) else {
            continue;
        };
        if png_destination.exists() {
            let same = sha256_file(&png_destination)
                .map(|(hash, size)| size == png_size && hash.eq_ignore_ascii_case(&png_hash))
                .unwrap_or(false);
            items.push(PlanItem {
                id: format!("{item_id}:store-png"),
                name: png_name,
                source_path: png_source.to_string_lossy().to_string(),
                source_relative_path: png_source_relative,
                destination_path: Some(png_destination.to_string_lossy().to_string()),
                destination_relative_path: Some(png_destination_relative),
                classification_status: "classified".to_string(),
                classification_reason: Some(
                    "The Sims 3 Store thumbnail accompanies its package".to_string(),
                ),
                plan_status: if same {
                    "duplicate_skipped".to_string()
                } else {
                    "collision_different_content".to_string()
                },
                sha256: Some(png_hash),
                size: png_size,
                warnings: vec![if same {
                    "The destination folder already contains a byte-identical thumbnail. This copy will stay in place.".to_string()
                } else {
                    "The destination folder already contains a different thumbnail with the same name. This copy will stay in place.".to_string()
                }],
            });
            continue;
        }
        let destination_parts = destination_folder
            .split('\\')
            .filter(|part| !part.is_empty())
            .map(str::to_string)
            .collect::<Vec<_>>();
        add_missing_directories(&root, &destination_parts, &mut directories);
        items.push(PlanItem {
            id: format!("{item_id}:store-png"),
            name: png_name,
            source_path: png_source.to_string_lossy().to_string(),
            source_relative_path: png_source_relative,
            destination_path: Some(png_destination.to_string_lossy().to_string()),
            destination_relative_path: Some(png_destination_relative),
            classification_status: "classified".to_string(),
            classification_reason: Some(
                "The Sims 3 Store thumbnail accompanies its package".to_string(),
            ),
            plan_status: "ready".to_string(),
            sha256: Some(png_hash),
            size: png_size,
            warnings: Vec::new(),
        });
    }

    // Detect collisions created by the plan itself before any filesystem write occurs.
    // This catches multiple selected packages that resolve to the same final path.
    mark_intra_plan_destination_collisions(&mut items, &mut stats);

    // Everything left behind goes to one review folder, keeping its original
    // subfolders: packages the scan could not classify (selected or not),
    // unreadable ones, and selected packages held back as duplicates or name
    // collisions. Protected folders and packages that
    // are already in the review folder stay where they are.
    if manual_destination.is_none() {
        sweep_into_review(
        &root,
        packages_root.as_deref(),
        &scan_by_canonical,
        &selected,
        &selected_hashes,
        &profile,
        resource_cfg.as_ref(),
        selected_only,
        &mut items,
        &mut directories,
        )?;
    }

    stats.kept_uncategorized = items
        .iter()
        .filter(|item| matches!(item.plan_status.as_str(), "keep_uncategorized" | "protected"))
        .count();
    stats.ready = items
        .iter()
        .filter(|item| item.plan_status.starts_with("ready"))
        .count();
    stats.blocked = items.iter().filter(|item| item.plan_status == "blocked").count()
        + if manual_destination.is_some() {
            items.iter().filter(|item| item.plan_status == "protected").count()
        } else {
            0
        };
    stats.review = items.iter().filter(|item| item.plan_status == "ready_review").count();
    let count = |status: &str| items.iter().filter(|item| item.plan_status == status).count();
    stats.store_outside_packages = count("store_outside_packages");
    stats.duplicate_skipped = count("duplicate_skipped");
    stats.collision_same_content = count("collision_same_content");
    stats.collision_different_content = count("collision_different_content");
    stats.ready -= stats.review;

    let ready_items = items
        .iter()
        .filter(|item| item.plan_status.starts_with("ready"))
        .cloned()
        .collect::<Vec<_>>();

    stats.directories_to_create = directories.len();

    let can_execute = if manual_destination.is_some() {
        !workspace.read_only && (stats.ready > 0 || stats.already_organized > 0)
    } else {
        plan_can_execute(&stats, workspace.read_only)
    };

    Ok(OrganizationPlan {
        root: root.to_string_lossy().to_string(),
        manifest_preview: manifest_preview(&root, language, &ready_items),
        directories_to_create: directories.into_iter().collect(),
        stats,
        items,
        can_execute,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mods_root_always_routes_categories_into_packages() {
        let mods_base = Path::new("The Sims 3").join("Mods");
        let mods = mods_base.as_path();
        let categories = vec!["CAS".into(), "Clothing".into(), "Female".into()];
        assert_eq!(
            ensure_packages_destination(mods, &categories),
            vec!["Packages", "Clothing", "Female"]
        );
        assert_eq!(
            ensure_packages_destination(mods, &["Packages".into(), "CAS".into()]),
            vec!["Packages"]
        );
    }

    #[test]
    fn annotate_marks_packages_already_at_their_destination() {
        let root = Path::new("The Sims 3").join("Mods");
        let make_item = |relative_path: &str| ScanPackageItem {
            id: relative_path.into(),
            name: "Top.package".into(),
            path: root.join(relative_path).to_string_lossy().to_string(),
            relative_path: relative_path.into(),
            file_size: 0,
            modified_ms: None,
            resource_count: 0,
            catalog_resource_count: 0,
            resource_types: Vec::new(),
            instances: Vec::new(),
            scripted: false,
            content_source: String::new(),
            source_confidence: None,
            status: "classified".into(),
            classification_confidence: "high".into(),
            creator: None,
            mod_name: None,
            gameplay_category: None,
            detected_from: Vec::new(),
            category: Some("Clothing".into()),
            sub_category: None,
            gender: None,
            age: None,
            species: None,
            usage_categories: Vec::new(),
            destination_parts: vec!["Packages".into(), "Clothing".into()],
            destination_path: Some("Packages\\Clothing".into()),
            already_organized: false,
            candidate_destinations: Vec::new(),
            classifications: Vec::new(),
            classification_reason: None,
            warnings: Vec::new(),
        };
        let mut items = vec![
            make_item("Packages\\Clothing\\Top.package"),
            make_item("Packages\\Top.package"),
        ];
        annotate_already_organized(&root, &mut items);
        assert!(items[0].already_organized);
        assert!(!items[1].already_organized);
    }

    #[test]
    fn annotate_marks_store_root_packages_already_organized() {
        let root = Path::new("The Sims 3").join("Mods");
        let item = ScanPackageItem {
            id: "store".into(),
            name: "afShoesClassPumpBow.package".into(),
            path: root
                .join(r"Packages\The Sims 3 Store\CAS\Shoes\afShoesClassPumpBow.package")
                .to_string_lossy()
                .to_string(),
            relative_path: r"Packages\The Sims 3 Store\CAS\Shoes\afShoesClassPumpBow.package"
                .into(),
            file_size: 0,
            modified_ms: None,
            resource_count: 0,
            catalog_resource_count: 0,
            resource_types: Vec::new(),
            instances: Vec::new(),
            scripted: false,
            content_source: String::new(),
            source_confidence: None,
            status: "unknown".into(),
            classification_confidence: "low".into(),
            creator: None,
            mod_name: None,
            gameplay_category: None,
            detected_from: Vec::new(),
            category: None,
            sub_category: None,
            gender: None,
            age: None,
            species: None,
            usage_categories: Vec::new(),
            destination_parts: Vec::new(),
            destination_path: None,
            already_organized: false,
            candidate_destinations: Vec::new(),
            classifications: Vec::new(),
            classification_reason: None,
            warnings: Vec::new(),
        };
        let mut items = vec![item];
        annotate_already_organized(&root, &mut items);
        assert!(items[0].already_organized);
        assert_eq!(
            items[0].destination_parts,
            vec!["Packages", "The Sims 3 Store", "CAS", "Shoes"]
        );
    }

    #[test]
    fn destination_prefix_lands_inside_packages_once() {
        let prefix = vec!["CC".to_string(), "2026".to_string()];
        assert_eq!(
            destination_parts_with_prefix(
                vec!["Packages".into(), "Hair".into(), "Female".into()],
                &prefix,
            ),
            vec!["CC", "2026", "Hair", "Female"]
        );
        assert_eq!(
            destination_parts_with_prefix(vec!["CAS".into(), "Hair".into()], &prefix),
            vec!["CC", "2026", "Hair"]
        );
        assert_eq!(
            destination_parts_with_prefix(vec!["Hair".into()], &[]),
            vec!["Hair"]
        );
    }

    #[test]
    fn renamed_mods_root_is_recognized_by_layout() {
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!("s3cc-manager-modsroot-{nonce}"));
        let copy = base.join("Mods - Copy");
        std::fs::create_dir_all(copy.join("Packages")).unwrap();
        assert!(!is_mods_root(&copy));
        std::fs::write(copy.join("Resource.cfg"), "Priority 500\nPackedFile Packages/*.package\n").unwrap();
        assert!(is_mods_root(&copy));
        assert!(!is_mods_root(&copy.join("Packages")));
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
        fn already_selected_packages_root_does_not_duplicate_folder_name() {
        let packages_base = Path::new("The Sims 3").join("Mods").join("Packages");
        let packages = packages_base.as_path();
        let categories = vec!["CAS".into(), "Hair".into()];
        assert_eq!(ensure_packages_destination(packages, &categories), vec!["Hair"]);
        assert_eq!(
            ensure_packages_destination(packages, &["Packages".into(), "CAS".into(), "Hair".into()]),
            vec!["Hair"]
        );
    }

    #[test]
    fn uncovered_resource_cfg_source_still_keeps_packages_prefix() {
        let mods_base = Path::new("The Sims 3").join("Mods");
        let root = mods_base.as_path();
        let parts = vec!["Scripts".to_string(), "Gameplay".to_string()];
        let (resolved, _) = fit_destination_to_resource_cfg(
            root,
            &root.join("Packages/Unmatched.package"),
            std::ffi::OsStr::new("Unmatched.package"),
            &parts,
            None,
        ).unwrap();
        assert_eq!(resolved, vec!["Packages", "Scripts", "Gameplay"]);
    }

    #[test]
    fn resource_cfg_compaction_preserves_packages_directory() {
        use crate::resource_cfg::ResourceCfgRule;

        let root = Path::new("Temporary").join("Mods");
        let context = ResourceCfgContext {
            directory: root.clone(),
            info: ResourceCfgInfo {
                path: root.join("Resource.cfg").to_string_lossy().to_string(),
                precedence_reliable: true,
                warnings: vec![],
                rules: vec![
                    ResourceCfgRule {
                        priority: 500,
                        pattern: "Packages/*.package".into(),
                        source_line: 1,
                    },
                    ResourceCfgRule {
                        priority: 500,
                        pattern: "Packages/*/*.package".into(),
                        source_line: 2,
                    },
                ],
            },
        };
        let parts = vec![
            "Clothing".into(), "Female".into(), "YA-A".into(), "Top".into(),
        ];
        let (fitted, _) = fit_destination_to_resource_cfg(
            &root, &root.join("Packages").join("source.package"),
            std::ffi::OsStr::new("new.package"), &parts, Some(&context),
        ).unwrap();
        assert_eq!(fitted.len(), 2);
        assert_eq!(fitted[0], "Packages");
        assert!(fitted[1].starts_with("Clothing"));
    }

    #[test]
    fn four_cas_folders_fit_inside_packages_with_matching_resource_cfg() {
        use crate::resource_cfg::ResourceCfgRule;

        let root = Path::new("Temporary").join("Mods");
        let context = ResourceCfgContext {
            directory: root.clone(),
            info: ResourceCfgInfo {
                path: root.join("Resource.cfg").to_string_lossy().to_string(),
                precedence_reliable: true,
                warnings: vec![],
                rules: vec![
                    ResourceCfgRule {
                        priority: 500,
                        pattern: "Packages/*.package".into(),
                        source_line: 1,
                    },
                    ResourceCfgRule {
                        priority: 500,
                        pattern: "Packages/*/*/*/*/*.package".into(),
                        source_line: 2,
                    },
                ],
            },
        };
        let parts = vec![
            "Clothing".into(), "Female".into(), "YA-A".into(), "Top".into(),
        ];
        let (fitted, _) = fit_destination_to_resource_cfg(
            &root, &root.join("Packages").join("source.package"),
            std::ffi::OsStr::new("new.package"), &parts, Some(&context),
        ).unwrap();
        assert_eq!(fitted, vec!["Packages", "Clothing", "Female", "YA-A", "Top"]);
    }

    #[test]
    fn destination_components_reject_path_escape_and_windows_invalid_names() {
        assert!(validate_destination_parts(&["CAS".into(), "Roupas".into()]).is_ok());
        assert!(validate_destination_parts(&["..".into()]).is_err());
        assert!(validate_destination_parts(&["Bad/Folder".into()]).is_err());
        assert!(validate_destination_parts(&["CON".into()]).is_err());
        assert!(validate_destination_parts(&["Name.".into()]).is_err());
    }

    #[test]
    fn planned_destination_collision_keeps_first_copy_ready() {
        let mut items = vec![
            PlanItem {
                id: "1".into(),
                name: "same.package".into(),
                source_path: r"C:\\Mods\\A\\same.package".into(),
                source_relative_path: r"A\\same.package".into(),
                destination_path: Some(r"C:\\Mods\\CAS\\Sliders\\same.package".into()),
                destination_relative_path: Some(r"CAS\\Sliders\\same.package".into()),
                classification_status: "classified".into(),
                classification_reason: Some("test".into()),
                plan_status: "ready".into(),
                sha256: Some("A".repeat(64)),
                size: 10,
                warnings: vec![],
            },
            PlanItem {
                id: "2".into(),
                name: "same.package".into(),
                source_path: r"C:\\Mods\\B\\same.package".into(),
                source_relative_path: r"B\\same.package".into(),
                destination_path: Some(r"C:\\Mods\\CAS\\Sliders\\same.package".into()),
                destination_relative_path: Some(r"CAS\\Sliders\\same.package".into()),
                classification_status: "classified".into(),
                classification_reason: Some("test".into()),
                plan_status: "ready".into(),
                sha256: Some("B".repeat(64)),
                size: 10,
                warnings: vec![],
            },
        ];
        let mut stats = PlanStats::default();

        mark_intra_plan_destination_collisions(&mut items, &mut stats);

        assert_eq!(stats.collision_different_content, 1);
        assert_eq!(items[0].plan_status, "ready");
        assert_eq!(items[1].plan_status, "collision_different_content");
    }

    #[test]
    fn identical_planned_destination_keeps_one_ready_and_skips_extra_copy() {
        let hash = "A".repeat(64);
        let mut items = vec![
            PlanItem {
                id: "1".into(),
                name: "same.package".into(),
                source_path: r"C:\\Mods\\A\\same.package".into(),
                source_relative_path: r"A\\same.package".into(),
                destination_path: Some(r"C:\\Mods\\CAS\\same.package".into()),
                destination_relative_path: Some(r"CAS\\same.package".into()),
                classification_status: "classified".into(),
                classification_reason: Some("test".into()),
                plan_status: "ready".into(),
                sha256: Some(hash.clone()),
                size: 10,
                warnings: vec![],
            },
            PlanItem {
                id: "2".into(),
                name: "same.package".into(),
                source_path: r"C:\\Mods\\B\\same.package".into(),
                source_relative_path: r"B\\same.package".into(),
                destination_path: Some(r"C:\\Mods\\CAS\\same.package".into()),
                destination_relative_path: Some(r"CAS\\same.package".into()),
                classification_status: "classified".into(),
                classification_reason: Some("test".into()),
                plan_status: "ready".into(),
                sha256: Some(hash),
                size: 10,
                warnings: vec![],
            },
        ];
        let mut stats = PlanStats::default();

        mark_intra_plan_destination_collisions(&mut items, &mut stats);

        assert_eq!(items[0].plan_status, "ready");
        assert_eq!(items[1].plan_status, "duplicate_skipped");
        assert_eq!(stats.duplicate_skipped, 1);
        assert_eq!(stats.collision_same_content, 0);
        assert_eq!(stats.collision_different_content, 0);
    }

    #[test]
    fn skippable_collisions_do_not_block_ready_organization() {
        let stats = PlanStats {
            selected: 1356,
            ready: 1060,
            duplicate_skipped: 171,
            collision_different_content: 125,
            blocked: 0,
            ..PlanStats::default()
        };

        assert!(plan_can_execute(&stats, false));
    }

    #[test]
    fn unresolved_packages_can_stay_in_place_while_safe_moves_execute() {
        let stats = PlanStats {
            selected: 2,
            kept_uncategorized: 1,
            ready: 1,
            blocked: 0,
            ..PlanStats::default()
        };

        assert!(plan_can_execute(&stats, false));
    }

    #[test]
    fn true_blockers_still_prevent_organization() {
        let stats = PlanStats {
            selected: 2,
            ready: 1,
            blocked: 1,
            ..PlanStats::default()
        };

        assert!(!plan_can_execute(&stats, false));
        assert!(!plan_can_execute(&PlanStats { ready: 1, ..PlanStats::default() }, true));
    }

    #[test]
    fn manifest_preview_contains_original_and_organized_paths() {
        let item = PlanItem {
            id: "1".into(),
            name: "x.package".into(),
            source_path: "C:\\Mods\\Old\\x.package".into(),
            source_relative_path: "Old\\x.package".into(),
            destination_path: Some("C:\\Mods\\CAS\\Hair\\x.package".into()),
            destination_relative_path: Some("CAS\\Hair\\x.package".into()),
            classification_status: "classified".into(),
            classification_reason: Some("CASP clothingType=0x00000005 => CAS\\Hair".into()),
            plan_status: "ready".into(),
            sha256: Some("ABC".into()),
            size: 123,
            warnings: vec![],
        };

        let text = manifest_preview(Path::new("C:\\Mods"), AppLanguage::Pt, &[item]);
        assert!(text.contains("mode=PREVIEW"));
        assert!(text.contains("organization_language=pt"));
        assert!(text.contains("original=Old\\x.package"));
        assert!(text.contains("organized=CAS\\Hair\\x.package"));
    }
}
