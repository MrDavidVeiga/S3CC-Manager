//! Tools > Compress: recompress stored DBPF resources exactly like the
//! Splitter's "Enable compression" (s3pe RefPack, flag 0xFFFF), keeping
//! already-compressed resources byte-identical.

use crate::{compression, dbpf::Package, operation, refpack_compress, workspace};
use byteorder::{LittleEndian, WriteBytesExt};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    fs::{self, File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

pub const OPERATION_KIND: &str = "package-compression";
const HEADER_SIZE: u64 = 96;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionItem {
    pub path: String,
    pub file_name: String,
    pub status: String, // ready | compressed | skipped | failed | cancelled
    pub current_size: u64,
    pub output_size: u64,
    pub savings: i64,
    pub resource_count: usize,
    pub already_compressed_resources: usize,
    pub stored_resources: usize,
    pub resources_to_compress: usize,
    pub output_path: Option<String>,
    pub backup_path: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionBatch {
    pub items: Vec<CompressionItem>,
    pub total_current_size: u64,
    pub total_output_size: u64,
    pub total_savings: i64,
    pub compressed: usize,
    pub skipped: usize,
    pub failed: usize,
    pub cancelled: bool,
}

fn is_package(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .is_some_and(|value| value.eq_ignore_ascii_case("package"))
}

fn expand_inputs(paths: &[String]) -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    let mut expanded = Vec::new();
    let mut push = |path: PathBuf, expanded: &mut Vec<PathBuf>| {
        let key = path
            .canonicalize()
            .unwrap_or_else(|_| path.clone())
            .to_string_lossy()
            .to_lowercase();
        if seen.insert(key) {
            expanded.push(path);
        }
    };
    for raw in paths {
        let path = PathBuf::from(raw.trim());
        if path.is_dir() {
            let mut found: Vec<PathBuf> = walkdir::WalkDir::new(&path)
                .follow_links(false)
                .into_iter()
                .filter_map(Result::ok)
                .filter(|entry| entry.file_type().is_file() && is_package(entry.path()))
                .map(|entry| entry.into_path())
                .collect();
            found.sort();
            for file in found {
                push(file, &mut expanded);
            }
        } else {
            push(path, &mut expanded);
        }
    }
    expanded
}

fn blank_item(path: &Path) -> CompressionItem {
    CompressionItem {
        path: path.display().to_string(),
        file_name: path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default(),
        status: "failed".to_string(),
        current_size: fs::metadata(path).map(|meta| meta.len()).unwrap_or(0),
        output_size: 0,
        savings: 0,
        resource_count: 0,
        already_compressed_resources: 0,
        stored_resources: 0,
        resources_to_compress: 0,
        output_path: None,
        backup_path: None,
        message: None,
    }
}

/// Splitter `compress_like_s3pe`: packed bytes + 0xFFFF when RefPack saves
/// enough, otherwise the stored bytes + flag 0.
fn compress_like_s3pe(data: Vec<u8>) -> (Vec<u8>, u16) {
    if let Some(packed) = refpack_compress::compress(&data) {
        return (packed, 0xFFFF);
    }
    (data, 0)
}

struct PreparedEntry {
    type_id: u32,
    group: u32,
    instance: u64,
    mem_size: u32,
    unknown2: u16,
    payload: Vec<u8>,
    compressed: u16,
    payload_sha256: [u8; 32],
}

struct Prepared {
    item: CompressionItem,
    header: [u8; 96],
    entries: Vec<PreparedEntry>,
}

/// Reads a package and prepares every payload, verifying that each newly
/// compressed resource decompresses byte-identical to the stored original.
fn prepare(path: &Path) -> Result<Prepared, String> {
    if !is_package(path) {
        return Err("Only .package files can be compressed.".to_string());
    }
    let package = Package::load(path).map_err(|error| error.to_string())?;
    let mut header = [0u8; 96];
    File::open(path)
        .and_then(|mut file| file.read_exact(&mut header))
        .map_err(|error| format!("Could not read DBPF header: {error}"))?;

    let mut item = blank_item(path);
    item.resource_count = package.entries.len();
    let mut entries = Vec::with_capacity(package.entries.len());
    let mut payload_bytes: u64 = 0;
    for entry in &package.entries {
        if operation::is_cancelled(OPERATION_KIND) {
            return Err(operation::CANCELLED_ERROR.to_string());
        }
        // Validates flags/sizes and decompresses already-compressed data.
        let data = package.data(entry).map_err(|error| error.to_string())?;
        let payload_sha256: [u8; 32] = Sha256::digest(&data).into();
        let (payload, compressed) = if entry.compressed == 0 {
            item.stored_resources += 1;
            let (payload, flag) = compress_like_s3pe(data.clone());
            if flag == 0xFFFF {
                item.resources_to_compress += 1;
                let round_trip = compression::uncompress_stream(
                    &payload,
                    payload.len(),
                    data.len(),
                )
                .map_err(|error| {
                    format!("Verification failed for {}: {error}", entry.key_string())
                })?;
                if round_trip != data {
                    return Err(format!(
                        "Verification failed for {}: decompressed bytes differ.",
                        entry.key_string()
                    ));
                }
            }
            (payload, flag)
        } else {
            // Already compressed: Splitter keeps the original bytes/flag.
            item.already_compressed_resources += 1;
            (
                package.raw_data(entry).map_err(|error| error.to_string())?,
                entry.compressed,
            )
        };
        payload_bytes += payload.len() as u64;
        entries.push(PreparedEntry {
            type_id: entry.type_id,
            group: entry.group,
            instance: entry.instance,
            mem_size: entry.mem_size,
            unknown2: entry.unknown2,
            payload,
            compressed,
            payload_sha256,
        });
    }
    item.output_size = HEADER_SIZE + payload_bytes + 4 + (entries.len() as u64 * 32);
    item.savings = item.current_size as i64 - item.output_size as i64;
    item.status = if item.resources_to_compress > 0 && item.savings > 0 {
        "ready".to_string()
    } else {
        "skipped".to_string()
    };
    if item.status == "skipped" {
        item.message = Some(if item.resources_to_compress == 0 {
            "Nothing to compress: every resource is already compressed or stored incompressible."
                .to_string()
        } else {
            "Compression would not make this package smaller.".to_string()
        });
    }
    Ok(Prepared {
        item,
        header,
        entries,
    })
}

/// Writes header (preserved, index fields patched) + payloads in original
/// order + Splitter-style index (bit flag 0, file size high bit set).
fn write_prepared(prepared: &Prepared, temp_path: &Path) -> Result<(), String> {
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(temp_path)
        .map_err(|error| format!("Could not create {}: {error}", temp_path.display()))?;
    let result = (|| -> Result<(), String> {
        file.write_all(&prepared.header).map_err(|e| e.to_string())?;
        let mut offsets = Vec::with_capacity(prepared.entries.len());
        for entry in &prepared.entries {
            let offset = file.stream_position().map_err(|e| e.to_string())?;
            offsets.push(u32::try_from(offset).map_err(|_| "Package is too large.".to_string())?);
            file.write_all(&entry.payload).map_err(|e| e.to_string())?;
        }
        let index_position = file.stream_position().map_err(|e| e.to_string())?;
        file.write_u32::<LittleEndian>(0).map_err(|e| e.to_string())?;
        for (entry, offset) in prepared.entries.iter().zip(&offsets) {
            file.write_u32::<LittleEndian>(entry.type_id).map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>(entry.group).map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>((entry.instance >> 32) as u32)
                .map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>(entry.instance as u32)
                .map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>(*offset).map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>((entry.payload.len() as u32) | 0x8000_0000)
                .map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>(entry.mem_size).map_err(|e| e.to_string())?;
            file.write_u16::<LittleEndian>(entry.compressed).map_err(|e| e.to_string())?;
            file.write_u16::<LittleEndian>(entry.unknown2).map_err(|e| e.to_string())?;
        }
        let index_length = 4 + (prepared.entries.len() as u32 * 32);
        file.seek(SeekFrom::Start(36)).map_err(|e| e.to_string())?;
        file.write_u32::<LittleEndian>(prepared.entries.len() as u32)
            .map_err(|e| e.to_string())?;
        file.seek(SeekFrom::Start(44)).map_err(|e| e.to_string())?;
        file.write_u32::<LittleEndian>(index_length).map_err(|e| e.to_string())?;
        file.seek(SeekFrom::Start(60)).map_err(|e| e.to_string())?;
        file.write_u32::<LittleEndian>(3).map_err(|e| e.to_string())?;
        file.write_u32::<LittleEndian>(
            u32::try_from(index_position).map_err(|_| "Package is too large.".to_string())?,
        )
        .map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        Ok(())
    })();
    drop(file);
    if result.is_err() {
        let _ = fs::remove_file(temp_path);
    }
    result
}

/// Reloads the written temp package and checks TGI/order/sizes and that every
/// resource decompresses to the original payload hash.
fn verify_written(prepared: &Prepared, temp_path: &Path) -> Result<(), String> {
    let package = Package::load(temp_path).map_err(|error| error.to_string())?;
    if package.entries.len() != prepared.entries.len() {
        return Err("Verification failed: resource count changed.".to_string());
    }
    for (written, expected) in package.entries.iter().zip(&prepared.entries) {
        if written.type_id != expected.type_id
            || written.group != expected.group
            || written.instance != expected.instance
            || written.mem_size != expected.mem_size
            || written.compressed != expected.compressed
            || written.unknown2 != expected.unknown2
            || written.file_size as usize != expected.payload.len()
        {
            return Err(format!(
                "Verification failed: index entry changed for {}.",
                written.key_string()
            ));
        }
        let data = package.data(written).map_err(|error| error.to_string())?;
        if Sha256::digest(&data).as_slice() != expected.payload_sha256.as_slice() {
            return Err(format!(
                "Verification failed: payload changed for {}.",
                written.key_string()
            ));
        }
    }
    Ok(())
}

fn unique_path(mut candidate: PathBuf) -> PathBuf {
    if !candidate.exists() {
        return candidate;
    }
    let parent = candidate.parent().map(Path::to_path_buf).unwrap_or_default();
    let stem = candidate
        .file_stem()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_else(|| "package".to_string());
    let extension = candidate
        .extension()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_else(|| "package".to_string());
    for suffix in 2.. {
        candidate = parent.join(format!("{stem} ({suffix}).{extension}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    unreachable!()
}

fn output_path_for(
    source: &Path,
    destination_folder: Option<&Path>,
    in_place: bool,
) -> PathBuf {
    if in_place {
        return source.to_path_buf();
    }
    let file_name = source.file_name().unwrap_or_default();
    match destination_folder {
        Some(folder) => {
            let candidate = folder.join(file_name);
            let same = candidate
                .canonicalize()
                .ok()
                .zip(source.canonicalize().ok())
                .is_some_and(|(a, b)| a == b);
            if same || candidate.exists() {
                let stem = source.file_stem().unwrap_or_default().to_string_lossy();
                unique_path(folder.join(format!("{stem}_compressed.package")))
            } else {
                candidate
            }
        }
        None => {
            let stem = source.file_stem().unwrap_or_default().to_string_lossy();
            unique_path(
                source
                    .parent()
                    .unwrap_or_else(|| Path::new("."))
                    .join(format!("{stem}_compressed.package")),
            )
        }
    }
}

fn ensure_output_writable(
    output: &Path,
    mods_root: Option<&Path>,
) -> Result<(), String> {
    let Some(root) = mods_root else { return Ok(()) };
    let root = root
        .canonicalize()
        .map_err(|error| format!("Could not resolve Mods root: {error}"))?;
    let parent = output.parent().unwrap_or_else(|| Path::new("."));
    let parent = parent
        .canonicalize()
        .unwrap_or_else(|_| parent.to_path_buf());
    if parent.starts_with(&root) {
        workspace::ensure_writable(&root)?;
    }
    Ok(())
}

fn temp_path_for(output: &Path) -> PathBuf {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    output.with_file_name(format!(
        ".s3cc-compress-{}-{nonce}.tmp",
        std::process::id()
    ))
}

fn compress_one(
    source: &Path,
    destination_folder: Option<&Path>,
    in_place: bool,
    mods_root: Option<&Path>,
) -> CompressionItem {
    let prepared = match prepare(source) {
        Ok(prepared) => prepared,
        Err(error) => {
            let mut item = blank_item(source);
            if error == operation::CANCELLED_ERROR {
                item.status = "cancelled".to_string();
            }
            item.message = Some(error);
            return item;
        }
    };
    let mut item = prepared.item.clone();
    if item.status != "ready" {
        return item;
    }
    let output = output_path_for(source, destination_folder, in_place);
    if let Err(error) = ensure_output_writable(&output, mods_root) {
        item.status = "failed".to_string();
        item.message = Some(error);
        return item;
    }
    if let Some(parent) = output.parent() {
        if let Err(error) = fs::create_dir_all(parent) {
            item.status = "failed".to_string();
            item.message = Some(format!("Could not create output folder: {error}"));
            return item;
        }
    }
    let temp = temp_path_for(&output);
    let written = write_prepared(&prepared, &temp)
        .and_then(|()| verify_written(&prepared, &temp));
    if let Err(error) = written {
        let _ = fs::remove_file(&temp);
        item.status = "failed".to_string();
        item.message = Some(error);
        return item;
    }
    item.output_size = fs::metadata(&temp).map(|meta| meta.len()).unwrap_or(item.output_size);
    item.savings = item.current_size as i64 - item.output_size as i64;

    if in_place {
        let stem = source.file_stem().unwrap_or_default().to_string_lossy();
        let backup = unique_path(
            source
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .join(format!("{stem}.before-compression.package")),
        );
        // Move the original aside as the backup, then put the verified
        // compressed file in its place; roll back on any failure.
        if let Err(error) = fs::rename(source, &backup) {
            let _ = fs::remove_file(&temp);
            item.status = "failed".to_string();
            item.message = Some(format!("Could not create backup: {error}"));
            return item;
        }
        if let Err(error) = fs::rename(&temp, source) {
            let _ = fs::rename(&backup, source);
            let _ = fs::remove_file(&temp);
            item.status = "failed".to_string();
            item.message = Some(format!("Could not replace original: {error}"));
            return item;
        }
        item.backup_path = Some(backup.display().to_string());
    } else if output.exists() || fs::rename(&temp, &output).is_err() {
        let _ = fs::remove_file(&temp);
        item.status = "failed".to_string();
        item.message = Some(format!(
            "Could not write {} (it may already exist).",
            output.display()
        ));
        return item;
    }
    item.status = "compressed".to_string();
    item.output_path = Some(output.display().to_string());
    item
}

fn batch(items: Vec<CompressionItem>, cancelled: bool) -> CompressionBatch {
    CompressionBatch {
        total_current_size: items
            .iter()
            .filter(|item| ["ready", "compressed"].contains(&item.status.as_str()))
            .map(|item| item.current_size)
            .sum(),
        total_output_size: items
            .iter()
            .filter(|item| ["ready", "compressed"].contains(&item.status.as_str()))
            .map(|item| item.output_size)
            .sum(),
        total_savings: items
            .iter()
            .filter(|item| ["ready", "compressed"].contains(&item.status.as_str()))
            .map(|item| item.savings)
            .sum(),
        compressed: items.iter().filter(|item| item.status == "compressed").count(),
        skipped: items.iter().filter(|item| item.status == "skipped").count(),
        failed: items.iter().filter(|item| item.status == "failed").count(),
        cancelled,
        items,
    }
}

fn run_batch<F>(paths: &[String], phase: &str, mut work: F) -> CompressionBatch
where
    F: FnMut(&Path) -> CompressionItem,
{
    let files = expand_inputs(paths);
    operation::begin(OPERATION_KIND, phase);
    operation::set_total(OPERATION_KIND, files.len());
    let mut items = Vec::with_capacity(files.len());
    let mut cancelled = false;
    for (index, file) in files.iter().enumerate() {
        if operation::is_cancelled(OPERATION_KIND) {
            cancelled = true;
            let mut item = blank_item(file);
            item.status = "cancelled".to_string();
            items.push(item);
            continue;
        }
        operation::update(
            OPERATION_KIND,
            index,
            Some(file.display().to_string()),
            phase,
        );
        let item = work(file);
        if item.status == "cancelled" {
            cancelled = true;
        }
        items.push(item);
        operation::update(
            OPERATION_KIND,
            index + 1,
            Some(file.display().to_string()),
            phase,
        );
    }
    if cancelled {
        operation::mark_cancelled(OPERATION_KIND);
    } else {
        operation::finish(OPERATION_KIND, "complete", None);
    }
    batch(items, cancelled)
}

#[tauri::command]
pub async fn analyze_package_compression(
    paths: Vec<String>,
) -> Result<CompressionBatch, String> {
    tauri::async_runtime::spawn_blocking(move || {
        run_batch(&paths, "analyzing", |path| match prepare(path) {
            Ok(prepared) => prepared.item,
            Err(error) => {
                let mut item = blank_item(path);
                if error == operation::CANCELLED_ERROR {
                    item.status = "cancelled".to_string();
                }
                item.message = Some(error);
                item
            }
        })
    })
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn compress_packages(
    paths: Vec<String>,
    destination_folder: Option<String>,
    in_place: bool,
    mods_root: Option<String>,
) -> Result<CompressionBatch, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let destination = destination_folder
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(PathBuf::from);
        let root = mods_root
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(PathBuf::from);
        run_batch(&paths, "compressing", |path| {
            compress_one(path, destination.as_deref(), in_place, root.as_deref())
        })
    })
    .await
    .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture_package(path: &Path, resources: &[(u32, Vec<u8>, u16)]) {
        // resources: (type, stored payload, flag); mem_size = payload len
        // for stored, or the decompressed len encoded by the caller via a
        // pre-compressed payload whose mem size is passed as type hack is
        // avoided: tests only build stored resources here.
        let mut bytes = vec![0u8; 96];
        bytes[0..4].copy_from_slice(b"DBPF");
        bytes[4..8].copy_from_slice(&2u32.to_le_bytes());
        let mut offsets = Vec::new();
        for (_, payload, _) in resources {
            offsets.push(bytes.len() as u32);
            bytes.extend_from_slice(payload);
        }
        let index_position = bytes.len() as u32;
        bytes.extend_from_slice(&0u32.to_le_bytes());
        for (index, (type_id, payload, flag)) in resources.iter().enumerate() {
            for value in [
                *type_id,
                0,
                0,
                (index + 1) as u32,
                offsets[index],
                (payload.len() as u32) | 0x8000_0000,
                payload.len() as u32,
            ] {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
            bytes.extend_from_slice(&flag.to_le_bytes());
            bytes.extend_from_slice(&0u16.to_le_bytes());
        }
        bytes[36..40].copy_from_slice(&(resources.len() as u32).to_le_bytes());
        bytes[44..48].copy_from_slice(&(4 + resources.len() as u32 * 32).to_le_bytes());
        bytes[60..64].copy_from_slice(&3u32.to_le_bytes());
        bytes[64..68].copy_from_slice(&index_position.to_le_bytes());
        fs::write(path, bytes).unwrap();
    }

    fn temp_dir(name: &str) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("s3cc-compress-{name}-{nonce}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn compresses_stored_resources_and_verifies_round_trip() {
        let dir = temp_dir("roundtrip");
        let source = dir.join("Sample.package");
        let compressible = b"<Skin>KBPrimerSD_tone ramp 0000".repeat(200);
        fixture_package(
            &source,
            &[(0x1111, compressible.clone(), 0), (0x2222, vec![1, 2, 3], 0)],
        );
        let item = compress_one(&source, None, false, None);
        assert_eq!(item.status, "compressed", "{:?}", item.message);
        assert_eq!(item.resources_to_compress, 1);
        assert!(item.savings > 0);
        let output = PathBuf::from(item.output_path.unwrap());
        assert!(output.ends_with("Sample_compressed.package"));
        let package = Package::load(&output).unwrap();
        assert_eq!(package.entries[0].compressed, 0xFFFF);
        assert_eq!(package.data(&package.entries[0]).unwrap(), compressible);
        assert_eq!(package.entries[1].compressed, 0);
        assert_eq!(package.data(&package.entries[1]).unwrap(), vec![1, 2, 3]);
        // Original untouched.
        assert!(source.exists());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn incompressible_and_empty_resources_stay_stored_and_skip() {
        let dir = temp_dir("skip");
        let source = dir.join("Noise.package");
        let mut seed = 7u32;
        let noise: Vec<u8> = (0..4096)
            .map(|_| {
                seed ^= seed << 13;
                seed ^= seed >> 17;
                seed ^= seed << 5;
                seed as u8
            })
            .collect();
        fixture_package(&source, &[(0x1111, noise, 0), (0x2222, Vec::new(), 0)]);
        let item = compress_one(&source, None, false, None);
        assert_eq!(item.status, "skipped", "{:?}", item.message);
        assert!(!dir.join("Noise_compressed.package").exists());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn in_place_creates_backup_and_never_overwrites_destination() {
        let dir = temp_dir("inplace");
        let source = dir.join("Sample.package");
        fixture_package(&source, &[(0x1111, b"abcd".repeat(1000), 0)]);
        let original = fs::read(&source).unwrap();
        let item = compress_one(&source, None, true, None);
        assert_eq!(item.status, "compressed", "{:?}", item.message);
        let backup = PathBuf::from(item.backup_path.unwrap());
        assert_eq!(fs::read(&backup).unwrap(), original);
        assert!(fs::metadata(&source).unwrap().len() < original.len() as u64);

        // Destination copy with an existing same-name file gets a unique
        // _compressed name instead of overwriting.
        let dest = temp_dir("dest");
        fs::write(dest.join("Sample.package"), b"keep me").unwrap();
        let item = compress_one(&source, Some(&dest), false, None);
        // Source is now already compressed, so it skips without writing.
        assert_eq!(item.status, "skipped");
        assert_eq!(fs::read(dest.join("Sample.package")).unwrap(), b"keep me");
        let _ = fs::remove_dir_all(dir);
        let _ = fs::remove_dir_all(dest);
    }

    #[test]
    fn already_compressed_resources_keep_original_bytes() {
        let dir = temp_dir("already");
        let source = dir.join("Mixed.package");
        let original = b"<Skin>KBPrimerSD_tone ramp 0000".repeat(200);
        let packed = refpack_compress::compress(&original).unwrap();
        // Build manually: entry 1 already compressed (mem_size = original),
        // entry 2 stored compressible.
        let stored = b"abcd".repeat(1000);
        let mut bytes = vec![0u8; 96];
        bytes[0..4].copy_from_slice(b"DBPF");
        bytes[4..8].copy_from_slice(&2u32.to_le_bytes());
        let offset1 = bytes.len() as u32;
        bytes.extend_from_slice(&packed);
        let offset2 = bytes.len() as u32;
        bytes.extend_from_slice(&stored);
        let index_position = bytes.len() as u32;
        bytes.extend_from_slice(&0u32.to_le_bytes());
        for (type_id, offset, file_size, mem_size, flag) in [
            (0x1111u32, offset1, packed.len() as u32, original.len() as u32, 0xFFFFu16),
            (0x2222, offset2, stored.len() as u32, stored.len() as u32, 0),
        ] {
            for value in [type_id, 0, 0, type_id, offset, file_size | 0x8000_0000, mem_size] {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
            bytes.extend_from_slice(&flag.to_le_bytes());
            bytes.extend_from_slice(&0u16.to_le_bytes());
        }
        bytes[36..40].copy_from_slice(&2u32.to_le_bytes());
        bytes[44..48].copy_from_slice(&68u32.to_le_bytes());
        bytes[60..64].copy_from_slice(&3u32.to_le_bytes());
        bytes[64..68].copy_from_slice(&index_position.to_le_bytes());
        fs::write(&source, bytes).unwrap();

        let item = compress_one(&source, None, false, None);
        assert_eq!(item.status, "compressed", "{:?}", item.message);
        assert_eq!(item.already_compressed_resources, 1);
        let output = PathBuf::from(item.output_path.unwrap());
        let package = Package::load(&output).unwrap();
        assert_eq!(package.raw_data(&package.entries[0]).unwrap(), packed);
        assert_eq!(package.data(&package.entries[0]).unwrap(), original);
        assert_eq!(package.data(&package.entries[1]).unwrap(), stored);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn batch_isolates_failures() {
        let dir = temp_dir("batch");
        let good = dir.join("Good.package");
        fixture_package(&good, &[(0x1111, b"xyz".repeat(1000), 0)]);
        let bad = dir.join("Bad.package");
        fs::write(&bad, b"not a package").unwrap();
        let result = run_batch(
            &[
                bad.display().to_string(),
                good.display().to_string(),
            ],
            "compressing",
            |path| compress_one(path, None, false, None),
        );
        assert_eq!(result.failed, 1);
        assert_eq!(result.compressed, 1);
        let _ = fs::remove_dir_all(dir);
    }
}
