use crate::{dbpf::Package, manifest::sha256_file};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::{Instant, UNIX_EPOCH},
};

const CACHE_VERSION: u32 = 1;

/// Whole-file SHA-256 values already computed in this session, keyed by the
/// canonical path and valid only while size and modified time are unchanged.
/// The scan fills it, so building or executing a plan right after a scan does
/// not read every selected package again.
static FILE_HASHES: OnceLock<Mutex<HashMap<String, (u64, u128, String)>>> = OnceLock::new();

fn file_hashes() -> &'static Mutex<HashMap<String, (u64, u128, String)>> {
    FILE_HASHES.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn remember_file_hash(key: &str, size: u64, modified_ns: u128, sha256: &str) {
    if let Ok(mut map) = file_hashes().lock() {
        map.insert(key.to_string(), (size, modified_ns, sha256.to_string()));
    }
}

/// SHA-256 of a file, reusing a hash from this session when the file is unchanged.
pub fn file_sha256(path: &Path) -> Result<String, String> {
    let key = canonical_key(path)?;
    let (size, modified_ns) = metadata_signature(path)?;
    if let Ok(map) = file_hashes().lock() {
        if let Some((known_size, known_modified, hash)) = map.get(&key) {
            if *known_size == size && *known_modified == modified_ns {
                return Ok(hash.clone());
            }
        }
    }
    let (hash, _) =
        sha256_file(path).map_err(|error| format!("Could not hash {}: {error}", path.display()))?;
    remember_file_hash(&key, size, modified_ns, &hash);
    Ok(hash)
}

/// Hashes many files on a few threads; results keep the input order.
pub fn file_sha256_many(paths: &[PathBuf]) -> Vec<Result<String, String>> {
    let workers = std::thread::available_parallelism()
        .map(|count| count.get())
        .unwrap_or(4)
        .clamp(1, 6)
        .min(paths.len().max(1));
    let next = std::sync::atomic::AtomicUsize::new(0);
    let mut results: Vec<Option<Result<String, String>>> = (0..paths.len()).map(|_| None).collect();
    let parts = std::thread::scope(|scope| {
        let handles = (0..workers)
            .map(|_| {
                scope.spawn(|| {
                    let mut local = Vec::new();
                    loop {
                        let index = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        let Some(path) = paths.get(index) else { break };
                        local.push((index, file_sha256(path)));
                    }
                    local
                })
            })
            .collect::<Vec<_>>();
        handles
            .into_iter()
            .map(|handle| handle.join().expect("hash worker panicked"))
            .collect::<Vec<_>>()
    });
    for (index, result) in parts.into_iter().flatten() {
        results[index] = Some(result);
    }
    results
        .into_iter()
        .map(|result| result.unwrap_or_else(|| Err("Hash was not computed.".to_string())))
        .collect()
}

#[derive(Debug, Clone, Copy, Default)]
pub struct CacheBuildMetrics {
    pub cache_hit: bool,
    pub total_ms: u128,
    pub hash_ms: u128,
    pub dbpf_load_ms: u128,
    pub resource_decode_ms: u128,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CachedResource {
    pub type_id: u32,
    pub group: u32,
    pub instance: u64,
    pub payload_sha256: String,
    pub payload_size: usize,
    pub file_size: u32,
    pub mem_size: u32,
    pub compressed: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CachedPackage {
    pub path: String,
    pub size: u64,
    pub modified_ns: u128,
    pub file_sha256: String,
    pub dbpf_major: Option<u32>,
    pub dbpf_minor: Option<u32>,
    pub resources: Vec<CachedResource>,
    pub parse_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FingerprintCache {
    pub version: u32,
    pub entries: HashMap<String, CachedPackage>,
}

impl Default for FingerprintCache {
    fn default() -> Self {
        Self {
            version: CACHE_VERSION,
            entries: HashMap::new(),
        }
    }
}

fn metadata_signature(path: &Path) -> Result<(u64, u128), String> {
    let metadata = fs::metadata(path)
        .map_err(|error| format!("Could not stat {}: {error}", path.display()))?;
    let modified = metadata
        .modified()
        .map_err(|error| format!("Could not read modified time {}: {error}", path.display()))?;
    let modified_ns = modified
        .duration_since(UNIX_EPOCH)
        .map_err(|_| format!("Modified time is before UNIX epoch: {}", path.display()))?
        .as_nanos();
    Ok((metadata.len(), modified_ns))
}

fn canonical_key(path: &Path) -> Result<String, String> {
    Ok(path
        .canonicalize()
        .map_err(|error| format!("Could not resolve {}: {error}", path.display()))?
        .to_string_lossy()
        .to_string())
}

fn legacy_cache_path(root: &Path) -> PathBuf {
    crate::app_data::legacy_base_dir(root)
        .join("Cache")
        .join("fingerprints-v1.json")
}

pub fn cache_path(root: &Path) -> PathBuf {
    let base = dirs::cache_dir()
        .or_else(dirs::data_local_dir)
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| root.parent().unwrap_or(root).to_path_buf());

    base.join("Veiga's S3CC Manager")
        .join("Cache")
        .join("fingerprints-v1.json")
}

fn read_cache_file(path: &Path) -> Option<FingerprintCache> {
    let text = fs::read_to_string(path).ok()?;
    let cache = serde_json::from_str::<FingerprintCache>(&text).ok()?;
    (cache.version == CACHE_VERSION).then_some(cache)
}

pub fn load_cache(root: &Path) -> FingerprintCache {
    let path = cache_path(root);
    if let Some(cache) = read_cache_file(&path) {
        return cache;
    }

    let legacy = legacy_cache_path(root);
    let Some(cache) = read_cache_file(&legacy) else {
        return FingerprintCache::default();
    };

    // Migrate a valid legacy cache outside the game/Mods tree when possible.
    if save_cache(root, &cache).is_ok() {
        let _ = fs::remove_file(&legacy);
    }

    cache
}

pub fn save_cache(root: &Path, cache: &FingerprintCache) -> Result<(), String> {
    let path = cache_path(root);
    let parent = path
        .parent()
        .ok_or_else(|| format!("Cache path has no parent: {}", path.display()))?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create cache directory {}: {error}", parent.display()))?;

    let temp = parent.join(".fingerprints-v1.json.tmp");
    let data = serde_json::to_vec(cache)
        .map_err(|error| format!("Could not serialize fingerprint cache: {error}"))?;
    fs::write(&temp, data)
        .map_err(|error| format!("Could not write cache temp {}: {error}", temp.display()))?;

    #[cfg(windows)]
    {
        if path.exists() {
            fs::remove_file(&path)
                .map_err(|error| format!("Could not replace cache {}: {error}", path.display()))?;
        }
    }

    fs::rename(&temp, &path)
        .map_err(|error| format!("Could not commit cache {}: {error}", path.display()))
}

pub fn get_or_build_with_metrics(
    path: &Path,
    cache: &mut FingerprintCache,
) -> Result<(CachedPackage, CacheBuildMetrics), String> {
    let (key, built, metrics) = lookup_or_build(path, cache)?;
    if !metrics.cache_hit {
        cache.entries.insert(key, built.clone());
    }
    Ok((built, metrics))
}

/// Read-only variant: returns the cached entry when it is fresh, otherwise
/// builds a new one without touching the cache. Safe to run from several
/// threads; the caller inserts new entries with `insert_entry`.
pub fn lookup_or_build(
    path: &Path,
    cache: &FingerprintCache,
) -> Result<(String, CachedPackage, CacheBuildMetrics), String> {
    let total_started = Instant::now();
    let key = canonical_key(path)?;
    let (size, modified_ns) = metadata_signature(path)?;

    if let Some(existing) = cache.entries.get(&key) {
        if existing.size == size && existing.modified_ns == modified_ns {
            remember_file_hash(&key, size, modified_ns, &existing.file_sha256);
            return Ok((
                key.clone(),
                existing.clone(),
                CacheBuildMetrics {
                    cache_hit: true,
                    total_ms: total_started.elapsed().as_millis(),
                    ..CacheBuildMetrics::default()
                },
            ));
        }
    }

    let hash_started = Instant::now();
    let (file_sha256, _) =
        sha256_file(path).map_err(|error| format!("Could not hash {}: {error}", path.display()))?;
    let hash_ms = hash_started.elapsed().as_millis();
    remember_file_hash(&key, size, modified_ns, &file_sha256);

    let load_started = Instant::now();
    let loaded = Package::load(path);
    let dbpf_load_ms = load_started.elapsed().as_millis();

    let decode_started = Instant::now();
    let built = match loaded {
        Ok(package) => {
            let mut resources = Vec::with_capacity(package.entries.len());
            let mut parse_error = None;

            for entry in &package.entries {
                match package.data(entry) {
                    Ok(data) => resources.push(CachedResource {
                        type_id: entry.type_id,
                        group: entry.group,
                        instance: entry.instance,
                        payload_sha256: format!("{:X}", Sha256::digest(&data)),
                        payload_size: data.len(),
                        file_size: entry.file_size,
                        mem_size: entry.mem_size,
                        compressed: entry.compressed,
                    }),
                    Err(error) => {
                        parse_error = Some(format!("{}: {error}", entry.key_string()));
                        break;
                    }
                }
            }

            CachedPackage {
                path: key.clone(),
                size,
                modified_ns,
                file_sha256,
                dbpf_major: Some(package.major),
                dbpf_minor: Some(package.minor),
                resources,
                parse_error,
            }
        }
        Err(error) => CachedPackage {
            path: key.clone(),
            size,
            modified_ns,
            file_sha256,
            dbpf_major: None,
            dbpf_minor: None,
            resources: Vec::new(),
            parse_error: Some(error.to_string()),
        },
    };
    let resource_decode_ms = decode_started.elapsed().as_millis();

    Ok((
        key,
        built,
        CacheBuildMetrics {
            cache_hit: false,
            total_ms: total_started.elapsed().as_millis(),
            hash_ms,
            dbpf_load_ms,
            resource_decode_ms,
        },
    ))
}

pub fn insert_entry(cache: &mut FingerprintCache, key: String, entry: CachedPackage) {
    cache.entries.insert(key, entry);
}

pub fn get_or_build(
    path: &Path,
    cache: &mut FingerprintCache,
) -> Result<(CachedPackage, bool), String> {
    let (package, metrics) = get_or_build_with_metrics(path, cache)?;
    Ok((package, metrics.cache_hit))
}

pub fn retain_existing(cache: &mut FingerprintCache, existing_paths: &[PathBuf]) {
    let existing = existing_paths
        .iter()
        .filter_map(|path| canonical_key(path).ok())
        .collect::<HashSet<_>>();
    cache.entries.retain(|path, _| existing.contains(path));
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheInfo {
    pub path: String,
    pub entries: usize,
    pub bytes: u64,
}

#[tauri::command]
pub fn get_cache_info(folder: String) -> Result<CacheInfo, String> {
    let root = PathBuf::from(folder.trim())
        .canonicalize()
        .map_err(|error| format!("Could not resolve cache root: {error}"))?;
    let path = cache_path(&root);
    let bytes = fs::metadata(&path).map(|metadata| metadata.len()).unwrap_or(0);
    let entries = load_cache(&root).entries.len();
    Ok(CacheInfo {
        path: path.to_string_lossy().to_string(),
        entries,
        bytes,
    })
}

#[tauri::command]
pub fn clear_cache(folder: String) -> Result<bool, String> {
    let root = PathBuf::from(folder.trim())
        .canonicalize()
        .map_err(|error| format!("Could not resolve cache root: {error}"))?;

    let mut removed = false;
    for path in [cache_path(&root), legacy_cache_path(&root)] {
        if path.exists() {
            fs::remove_file(&path)
                .map_err(|error| format!("Could not remove cache {}: {error}", path.display()))?;
            removed = true;
        }
    }

    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cache_uses_manager_user_cache_location() {
        let root = Path::new(r"C:\Mods\Packages");
        let path = cache_path(root).to_string_lossy().to_string();
        assert!(path.contains("Veiga's S3CC Manager"));
        assert!(path.ends_with("fingerprints-v1.json"));
    }
}
