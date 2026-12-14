use crate::{dbpf::Package, manifest::sha256_file};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::{Instant, UNIX_EPOCH},
};

const CACHE_VERSION: u32 = 2;
const LEGACY_CACHE_VERSION: u32 = 1;
const CACHE_MAGIC: &[u8; 8] = b"S3CCFC2\0";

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

// Compact on-disk v2 format: tuple rows instead of repeated field names,
// the entry path only as the map key, SHA-256 values base64 instead of hex,
// payload_size omitted when it equals mem_size, and the whole JSON payload
// gzipped behind a small header (magic + entry count) so cache info does
// not need to decode every entry.
type CompactResource = (u32, u32, u64, String, Option<usize>, u32, u32, u16);
type CompactPackage = (
    u64,
    u128,
    String,
    Option<u32>,
    Option<u32>,
    Vec<CompactResource>,
    Option<String>,
);

#[derive(Serialize, Deserialize)]
struct CompactCache {
    v: u32,
    e: HashMap<String, CompactPackage>,
}

fn encode_hash(hash: &str) -> String {
    let bytes: Option<Vec<u8>> = (hash.len() == 64)
        .then(|| {
            (0..32)
                .map(|index| u8::from_str_radix(&hash[index * 2..index * 2 + 2], 16).ok())
                .collect()
        })
        .flatten();
    match bytes {
        Some(bytes) => BASE64.encode(bytes),
        None => format!("!{hash}"),
    }
}

fn decode_hash(value: &str) -> String {
    if let Some(raw) = value.strip_prefix('!') {
        return raw.to_string();
    }
    match BASE64.decode(value) {
        Ok(bytes) if bytes.len() == 32 => {
            bytes.iter().map(|byte| format!("{byte:02X}")).collect()
        }
        _ => value.to_string(),
    }
}

fn serialize_cache(cache: &FingerprintCache) -> Result<Vec<u8>, String> {
    let compact = CompactCache {
        v: CACHE_VERSION,
        e: cache
            .entries
            .iter()
            .map(|(path, entry)| {
                (
                    path.clone(),
                    (
                        entry.size,
                        entry.modified_ns,
                        encode_hash(&entry.file_sha256),
                        entry.dbpf_major,
                        entry.dbpf_minor,
                        entry
                            .resources
                            .iter()
                            .map(|resource| {
                                (
                                    resource.type_id,
                                    resource.group,
                                    resource.instance,
                                    encode_hash(&resource.payload_sha256),
                                    (resource.payload_size != resource.mem_size as usize)
                                        .then_some(resource.payload_size),
                                    resource.file_size,
                                    resource.mem_size,
                                    resource.compressed,
                                )
                            })
                            .collect(),
                        entry.parse_error.clone(),
                    ),
                )
            })
            .collect(),
    };
    let json = serde_json::to_vec(&compact)
        .map_err(|error| format!("Could not serialize fingerprint cache: {error}"))?;
    let mut encoder = GzEncoder::new(Vec::new(), Compression::fast());
    encoder
        .write_all(&json)
        .map_err(|error| format!("Could not compress fingerprint cache: {error}"))?;
    let compressed = encoder
        .finish()
        .map_err(|error| format!("Could not compress fingerprint cache: {error}"))?;
    let mut out = Vec::with_capacity(CACHE_MAGIC.len() + 4 + compressed.len());
    out.extend_from_slice(CACHE_MAGIC);
    out.extend_from_slice(&(cache.entries.len() as u32).to_le_bytes());
    out.extend_from_slice(&compressed);
    Ok(out)
}

fn deserialize_cache(bytes: &[u8]) -> Option<FingerprintCache> {
    if let Some(payload) = bytes.strip_prefix(CACHE_MAGIC.as_slice()) {
        let compressed = payload.get(4..)?;
        let mut json = Vec::new();
        GzDecoder::new(compressed).read_to_end(&mut json).ok()?;
        let compact = serde_json::from_slice::<CompactCache>(&json).ok()?;
        if compact.v != CACHE_VERSION {
            return None;
        }
        return Some(FingerprintCache {
            version: CACHE_VERSION,
            entries: compact
                .e
                .into_iter()
                .map(|(path, entry)| {
                    let (size, modified_ns, file_sha256, dbpf_major, dbpf_minor, resources, parse_error) =
                        entry;
                    (
                        path.clone(),
                        CachedPackage {
                            path,
                            size,
                            modified_ns,
                            file_sha256: decode_hash(&file_sha256),
                            dbpf_major,
                            dbpf_minor,
                            resources: resources
                                .into_iter()
                                .map(|resource| CachedResource {
                                    type_id: resource.0,
                                    group: resource.1,
                                    instance: resource.2,
                                    payload_sha256: decode_hash(&resource.3),
                                    payload_size: resource.4.unwrap_or(resource.6 as usize),
                                    file_size: resource.5,
                                    mem_size: resource.6,
                                    compressed: resource.7,
                                })
                                .collect(),
                            parse_error,
                        },
                    )
                })
                .collect(),
        });
    }
    // Legacy v1 plain JSON.
    let cache = serde_json::from_slice::<FingerprintCache>(bytes).ok()?;
    (cache.version == LEGACY_CACHE_VERSION).then_some(FingerprintCache {
        version: CACHE_VERSION,
        entries: cache.entries,
    })
}

fn cached_entry_count(bytes: &[u8]) -> Option<usize> {
    let payload = bytes.strip_prefix(CACHE_MAGIC.as_slice())?;
    let count = payload.get(..4)?;
    Some(u32::from_le_bytes(count.try_into().ok()?) as usize)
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

pub(crate) fn cache_dir(root: &Path) -> PathBuf {
    let base = dirs::cache_dir()
        .or_else(dirs::data_local_dir)
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| root.parent().unwrap_or(root).to_path_buf());
    base.join("Veiga's S3CC Manager").join("Cache")
}

pub fn cache_path(root: &Path) -> PathBuf {
    cache_dir(root).join("fingerprints-v2.json.gz")
}

fn previous_cache_path(root: &Path) -> PathBuf {
    cache_dir(root).join("fingerprints-v1.json")
}

fn read_cache_file(path: &Path) -> Option<FingerprintCache> {
    deserialize_cache(&fs::read(path).ok()?)
}

pub fn load_cache(root: &Path) -> FingerprintCache {
    if let Some(cache) = read_cache_file(&cache_path(root)) {
        return cache;
    }

    // Migrate a valid v1 cache (current or legacy location) to compact v2.
    for old in [previous_cache_path(root), legacy_cache_path(root)] {
        if let Some(cache) = read_cache_file(&old) {
            if save_cache(root, &cache).is_ok() {
                let _ = fs::remove_file(&old);
            }
            return cache;
        }
    }

    FingerprintCache::default()
}

pub fn save_cache(root: &Path, cache: &FingerprintCache) -> Result<(), String> {
    let path = cache_path(root);
    let parent = path
        .parent()
        .ok_or_else(|| format!("Cache path has no parent: {}", path.display()))?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create cache directory {}: {error}", parent.display()))?;

    let temp = parent.join(".fingerprints-v2.json.gz.tmp");
    let data = serialize_cache(cache)?;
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
        .map_err(|error| format!("Could not commit cache {}: {error}", path.display()))?;
    let _ = fs::remove_file(previous_cache_path(root));
    Ok(())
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
            let mut reader = package.open_reader().ok();

            for entry in &package.entries {
                let data_result = match reader.as_mut() {
                    Some(file) => package.data_from(file, entry),
                    None => package.data(entry),
                };
                match data_result {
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
    let mut header = [0u8; 12];
    let entries = fs::File::open(&path)
        .and_then(|mut file| file.read_exact(&mut header))
        .ok()
        .and_then(|_| cached_entry_count(&header))
        .unwrap_or_else(|| load_cache(&root).entries.len());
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
    for path in [cache_path(&root), previous_cache_path(&root), legacy_cache_path(&root)] {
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
        assert!(path.ends_with("fingerprints-v2.json.gz"));
    }
    fn sample_cache(entries: usize, resources: usize) -> FingerprintCache {
        let mut cache = FingerprintCache::default();
        for index in 0..entries {
            let path = format!(r"C:\Mods\Packages\Creator{index}\package-{index}.package");
            cache.entries.insert(
                path.clone(),
                CachedPackage {
                    path,
                    size: 1_000_000 + index as u64,
                    modified_ns: 1_700_000_000_000_000_000 + index as u128,
                    file_sha256: format!("{:064X}", index + 1),
                    dbpf_major: Some(2),
                    dbpf_minor: Some(0),
                    resources: (0..resources)
                        .map(|resource| CachedResource {
                            type_id: 0x034AEECB,
                            group: 0,
                            instance: (index * 1000 + resource) as u64,
                            payload_sha256: format!("{:064X}", index * 1000 + resource + 7),
                            payload_size: 4096,
                            file_size: 2048,
                            mem_size: 4096,
                            compressed: 0xFFFF,
                        })
                        .collect(),
                    parse_error: None,
                },
            );
        }
        cache
    }

    #[test]
    fn compact_cache_round_trips_and_shrinks() {
        let cache = sample_cache(50, 40);
        let legacy = serde_json::to_vec(&FingerprintCache {
            version: LEGACY_CACHE_VERSION,
            entries: cache.entries.clone(),
        })
        .unwrap();
        let compact = serialize_cache(&cache).unwrap();
        assert!(compact.len() * 3 < legacy.len(), "{} vs {}", compact.len(), legacy.len());
        assert_eq!(cached_entry_count(&compact), Some(50));
        let restored = deserialize_cache(&compact).unwrap();
        assert_eq!(restored.version, CACHE_VERSION);
        assert_eq!(restored.entries.len(), 50);
        let entry = restored.entries.values().next().unwrap();
        assert_eq!(entry.resources.len(), 40);
        assert_eq!(entry.resources[0].payload_size, 4096);
        assert_eq!(entry.file_sha256.len(), 64);
    }

    #[test]
    fn legacy_v1_cache_still_loads() {
        let cache = sample_cache(2, 3);
        let legacy = serde_json::to_vec(&FingerprintCache {
            version: LEGACY_CACHE_VERSION,
            entries: cache.entries,
        })
        .unwrap();
        let restored = deserialize_cache(&legacy).unwrap();
        assert_eq!(restored.version, CACHE_VERSION);
        assert_eq!(restored.entries.len(), 2);
    }
}
