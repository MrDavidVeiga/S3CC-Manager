use crate::{catalog::TYPE_CASP, dbpf::Package, i18n::AppLanguage};
use byteorder::{LittleEndian, WriteBytesExt};
use quick_xml::{events::Event, Reader};
use serde::Serialize;
use std::{
    collections::{BTreeMap, HashSet},
    fs::{self, File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

const TYPE_MANIFEST: u32 = 0x73E9_3EEB;
const TYPE_KEY: u32 = 0x0166_038C;
const TYPE_MERGE_SKIP: u32 = 0x7672_F0C5;
const TYPE_OBJD: u32 = 0x319E_4F1D;
/// Resource types that only occur in a world DBPF (WDET, world metadata /
/// export / package-id records). Their presence identifies the embedded
/// payload as a .world even when the Sims3Pack manifest is incomplete.
const WORLD_RESOURCE_TYPES: &[u32] = &[
    0x04A4_D951, // WDET - World Detail
    0x022B_756C, // World Description Name Hash
    0x296A_6258, // World Metadata
    0x0668_F628, // World Metadata Details
    0x06CE_4804, // World MetaData
    0x06BC_1F92, // World Export
    0xF609_FD60, // World Package Id
    0x087C_4287, // World Textures
];
const TYPE_OBJK: u32 = 0x02DC_343F;
const CACHE_THUMB_TYPES: &[u32] = &[
    0x0580_A2B4, 0x0580_A2B5, 0x0580_A2B6,
    0x0589_DC44, 0x0589_DC45, 0x0589_DC46,
    0x05B1_7698, 0x05B1_7699, 0x05B1_769A,
    0x05B1_B524, 0x05B1_B525, 0x05B1_B526,
    0x2653_E3C8, 0x2653_E3C9, 0x2653_E3CA,
    0x2D42_84F0, 0x2D42_84F1, 0x2D42_84F2,
    0x2E75_C764, 0x2E75_C765, 0x2E75_C766, 0x2E75_C767,
    0x5DE9_DBA0, 0x5DE9_DBA1, 0x5DE9_DBA2,
    0x626F_60CC, 0x626F_60CD, 0x626F_60CE,
    0xFCEA_B65B,
];
const MAX_XML_BYTES: usize = 16 * 1024 * 1024;
const MAX_PAYLOAD_BYTES: usize = 1024 * 1024 * 1024;

#[derive(Debug, Clone, Default)]
struct ManifestNames {
    package_type: Option<String>,
    display_name: Option<String>,
    package_title: Option<String>,
    package_id: Option<String>,
    localized_names: BTreeMap<String, String>,
}

#[derive(Debug, Clone)]
struct PackagedFile {
    name: String,
    guid: String,
    length: u32,
    offset: u64,
    content_type: String,
}

#[derive(Debug, Clone)]
struct Sims3Pack {
    xml_offset: u64,
    manifest: ManifestNames,
    packaged_files: Vec<PackagedFile>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sims3PackConversionItem {
    pub index: usize,
    pub packaged_name: String,
    pub proposed_file_name: String,
    pub display_name: String,
    pub name_source: String,
    pub content_type: String,
    /// "package" or "world": the extension/kind of the converted output.
    pub output_kind: String,
    pub size: u64,
    pub convertible: bool,
    pub warning: Option<String>,
    pub casp_name: Option<String>,
    pub manifest_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sims3PackInspection {
    pub path: String,
    pub file_name: String,
    pub display_name: String,
    pub package_count: usize,
    pub world_count: usize,
    pub convertible_count: usize,
    pub package_type: Option<String>,
    pub set: bool,
    pub items: Vec<Sims3PackConversionItem>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sims3PackConvertedItem {
    pub source_path: String,
    pub packaged_name: String,
    pub output_path: String,
    pub output_file_name: String,
    pub name_source: String,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Sims3PackConversionResult {
    pub converted: usize,
    pub skipped: usize,
    pub items: Vec<Sims3PackConvertedItem>,
    pub errors: Vec<String>,
}

fn locale_preferences(language: AppLanguage) -> &'static [&'static str] {
    match language {
        AppLanguage::En => &["en-US", "en-GB", "en"],
        AppLanguage::Pt => &["pt-BR", "pt-PT", "pt"],
        AppLanguage::Es => &["es-ES", "es-MX", "es"],
    }
}

fn localized_name(manifest: &ManifestNames, language: AppLanguage) -> Option<String> {
    for wanted in locale_preferences(language) {
        if let Some((_, value)) = manifest
            .localized_names
            .iter()
            .find(|(locale, _)| locale.eq_ignore_ascii_case(wanted))
        {
            if !value.trim().is_empty() {
                return Some(clean_manifest_text(value));
            }
        }
    }

    let prefix = match language {
        AppLanguage::En => "en",
        AppLanguage::Pt => "pt",
        AppLanguage::Es => "es",
    };
    if let Some((_, value)) = manifest
        .localized_names
        .iter()
        .find(|(locale, _)| locale.to_ascii_lowercase().starts_with(prefix))
    {
        if !value.trim().is_empty() {
            return Some(clean_manifest_text(value));
        }
    }

    None
}

fn best_manifest_name(manifest: &ManifestNames, language: AppLanguage) -> Option<String> {
    localized_name(manifest, language)
        .or_else(|| manifest.package_title.as_ref().filter(|v| !v.trim().is_empty()).cloned())
        .or_else(|| manifest.display_name.as_ref().filter(|v| !v.trim().is_empty()).cloned())
}

fn clean_manifest_text(value: &str) -> String {
    let mut text = value.trim().to_string();

    for prefix in ["<![CDATA[", "![CDATA[", "[CDATA["] {
        if text.starts_with(prefix) {
            text = text[prefix.len()..].to_string();
            break;
        }
    }
    for suffix in ["]]>", "]]"] {
        if text.ends_with(suffix) {
            let new_len = text.len().saturating_sub(suffix.len());
            text.truncate(new_len);
            break;
        }
    }

    text.trim().to_string()
}

fn sanitize_file_stem(value: &str) -> String {
    let cleaned = clean_manifest_text(value);
    let mut out = String::with_capacity(cleaned.len());
    for ch in cleaned.chars() {
        match ch {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => out.push('_'),
            c if c.is_control() => out.push('_'),
            c => out.push(c),
        }
    }
    let trimmed = out.trim().trim_matches('.').trim();
    if trimmed.is_empty() {
        "Converted Package".to_string()
    } else {
        trimmed.to_string()
    }
}

fn is_guid_like_name(value: &str) -> bool {
    let stem = Path::new(value)
        .file_stem()
        .map(|v| v.to_string_lossy().to_string())
        .unwrap_or_else(|| value.to_string());
    let compact = stem.trim().trim_start_matches("0x").replace('-', "");
    compact.len() >= 16 && compact.chars().all(|ch| ch.is_ascii_hexdigit())
}

fn meaningful_packaged_name(value: &str) -> Option<String> {
    let stem = Path::new(value).file_stem()?.to_string_lossy().trim().to_string();
    if stem.is_empty() || is_guid_like_name(&stem) {
        None
    } else {
        Some(stem)
    }
}

fn attr_value(
    event: &quick_xml::events::BytesStart<'_>,
    reader: &Reader<&[u8]>,
    wanted: &str,
) -> Option<String> {
    for attr in event.attributes().flatten() {
        let key = String::from_utf8_lossy(attr.key.as_ref()).to_ascii_lowercase();
        if key == wanted {
            return attr
                .decode_and_unescape_value(reader)
                .ok()
                .map(|value| value.to_string());
        }
    }
    None
}

fn attr_language(
    event: &quick_xml::events::BytesStart<'_>,
    reader: &Reader<&[u8]>,
) -> Option<String> {
    attr_value(event, reader, "language")
}

fn parse_manifest_and_files(xml: &str) -> Result<(ManifestNames, Vec<PackagedFile>), String> {
    let mut reader = Reader::from_str(xml);
    reader.trim_text(true);
    let mut buf = Vec::new();
    let mut manifest = ManifestNames::default();
    let mut files = Vec::new();
    let mut in_localized_names = false;
    let mut in_packaged_file = false;
    let mut cur_name = String::new();
    let mut cur_guid = String::new();
    let mut cur_length = 0u32;
    let mut cur_offset = 0u64;
    let mut cur_type = String::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(event)) => {
                let tag = String::from_utf8_lossy(event.name().as_ref()).to_ascii_lowercase();
                match tag.as_str() {
                    "sims3package" => {
                        // <Sims3Package Type="world" ...> is how a world
                        // Sims3Pack identifies itself; without this the
                        // embedded world DBPF was converted as .package.
                        if let Some(value) = attr_value(&event, &reader, "type") {
                            let value = value.trim().to_ascii_lowercase();
                            if !value.is_empty() {
                                manifest.package_type = Some(value);
                            }
                        }
                    }
                    "localizednames" => in_localized_names = true,
                    "localizedname" if in_localized_names => {
                        let locale = attr_language(&event, &reader).unwrap_or_default();
                        let value = reader.read_text(event.name()).unwrap_or_default().into_owned();
                        let value = clean_manifest_text(&value);
                        if !locale.trim().is_empty() && !value.is_empty() {
                            manifest.localized_names.insert(locale, value);
                        }
                    }
                    "displayname" if !in_packaged_file => {
                        let value = reader.read_text(event.name()).unwrap_or_default().into_owned();
                        let value = clean_manifest_text(&value);
                        if !value.is_empty() {
                            manifest.display_name = Some(value);
                        }
                    }
                    "packagetitle" if !in_packaged_file => {
                        let value = reader.read_text(event.name()).unwrap_or_default().into_owned();
                        let value = clean_manifest_text(&value);
                        if !value.is_empty() {
                            manifest.package_title = Some(value);
                        }
                    }
                    "packageid" if !in_packaged_file => {
                        let value = reader.read_text(event.name()).unwrap_or_default().into_owned();
                        if !value.trim().is_empty() {
                            manifest.package_id = Some(value.trim().to_string());
                        }
                    }
                    "packagedfile" => {
                        in_packaged_file = true;
                        cur_name.clear();
                        cur_guid.clear();
                        cur_length = 0;
                        cur_offset = 0;
                        cur_type.clear();
                    }
                    "name" if in_packaged_file => {
                        cur_name = reader.read_text(event.name()).unwrap_or_default().into_owned();
                    }
                    "guid" if in_packaged_file => {
                        cur_guid = reader.read_text(event.name()).unwrap_or_default().into_owned();
                    }
                    "length" if in_packaged_file => {
                        cur_length = reader
                            .read_text(event.name())
                            .unwrap_or_default()
                            .trim()
                            .parse::<u32>()
                            .unwrap_or(0);
                    }
                    "offset" if in_packaged_file => {
                        cur_offset = reader
                            .read_text(event.name())
                            .unwrap_or_default()
                            .trim()
                            .parse::<u64>()
                            .unwrap_or(0);
                    }
                    "contenttype" if in_packaged_file => {
                        cur_type = reader
                            .read_text(event.name())
                            .unwrap_or_default()
                            .to_ascii_lowercase();
                    }
                    _ => {}
                }
            }
            Ok(Event::End(event)) => {
                let tag = String::from_utf8_lossy(event.name().as_ref()).to_ascii_lowercase();
                match tag.as_str() {
                    "localizednames" => in_localized_names = false,
                    "packagedfile" if in_packaged_file => {
                        in_packaged_file = false;
                        files.push(PackagedFile {
                            name: cur_name.trim().to_string(),
                            guid: cur_guid.trim().to_string(),
                            length: cur_length,
                            offset: cur_offset,
                            content_type: cur_type.trim().to_string(),
                        });
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(error) => return Err(format!("Sims3Pack XML parse error: {error}")),
            _ => {}
        }
        buf.clear();
    }

    Ok((manifest, files))
}

fn read_sims3pack(path: &Path) -> Result<Sims3Pack, String> {
    let mut file = File::open(path).map_err(|e| format!("Could not open {}: {e}", path.display()))?;
    let mut header = [0u8; 17];
    file.read_exact(&mut header)
        .map_err(|e| format!("Could not read Sims3Pack header: {e}"))?;

    if &header[4..11] != b"TS3Pack" {
        return Err("File is not a valid Sims3Pack.".to_string());
    }

    let xml_length = u32::from_le_bytes([header[13], header[14], header[15], header[16]]) as usize;
    if xml_length == 0 || xml_length > MAX_XML_BYTES {
        return Err(format!("Invalid Sims3Pack XML length: {xml_length}."));
    }

    let mut xml_bytes = vec![0u8; xml_length];
    file.read_exact(&mut xml_bytes)
        .map_err(|e| format!("Could not read Sims3Pack XML: {e}"))?;
    let xml = String::from_utf8(xml_bytes)
        .map_err(|e| format!("Sims3Pack XML is not valid UTF-8: {e}"))?;
    let (manifest, packaged_files) = parse_manifest_and_files(&xml)?;

    Ok(Sims3Pack {
        xml_offset: 17 + xml_length as u64,
        manifest,
        packaged_files,
    })
}

fn read_packaged_payload(path: &Path, pack: &Sims3Pack, item: &PackagedFile) -> Result<Vec<u8>, String> {
    let length = item.length as usize;
    if length == 0 || length > MAX_PAYLOAD_BYTES {
        return Err(format!("Invalid embedded payload size: {length}."));
    }
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    let start = pack
        .xml_offset
        .checked_add(item.offset)
        .ok_or_else(|| "Embedded payload offset overflow.".to_string())?;
    let end = start
        .checked_add(item.length as u64)
        .ok_or_else(|| "Embedded payload range overflow.".to_string())?;
    if end > meta.len() {
        return Err("Embedded payload points outside the Sims3Pack.".to_string());
    }

    let mut file = File::open(path).map_err(|e| e.to_string())?;
    file.seek(SeekFrom::Start(start)).map_err(|e| e.to_string())?;
    let mut bytes = vec![0u8; length];
    file.read_exact(&mut bytes).map_err(|e| e.to_string())?;
    Ok(bytes)
}

fn read_u32(data: &[u8], offset: usize) -> Option<u32> {
    Some(u32::from_le_bytes(data.get(offset..offset + 4)?.try_into().ok()?))
}

fn read_i32(data: &[u8], offset: usize) -> Option<i32> {
    Some(i32::from_le_bytes(data.get(offset..offset + 4)?.try_into().ok()?))
}

fn read_7bit_encoded_int(data: &[u8], offset: &mut usize) -> Option<usize> {
    let mut result = 0usize;
    let mut shift = 0usize;
    loop {
        if shift >= usize::BITS as usize {
            return None;
        }
        let value = *data.get(*offset)?;
        *offset += 1;
        result |= ((value & 0x7F) as usize) << shift;
        if value & 0x80 == 0 {
            return Some(result);
        }
        shift += 7;
    }
}

fn read_be_7bit_string(data: &[u8], offset: &mut usize) -> Option<String> {
    let byte_len = read_7bit_encoded_int(data, offset)?;
    if byte_len == 0 {
        return Some(String::new());
    }
    let end = offset.checked_add(byte_len)?;
    let raw = data.get(*offset..end)?;
    if raw.len() % 2 != 0 {
        return None;
    }
    let words = raw
        .chunks_exact(2)
        .map(|chunk| u16::from_be_bytes([chunk[0], chunk[1]]))
        .collect::<Vec<_>>();
    *offset = end;
    Some(String::from_utf16_lossy(&words))
}

fn casp_internal_name(data: &[u8]) -> Option<String> {
    if data.len() < 12 {
        return None;
    }
    let mut offset = 8usize;
    let preset_count = read_u32(data, offset)? as usize;
    offset += 4;
    if preset_count > 4096 {
        return None;
    }

    for _ in 0..preset_count {
        let xml_len = read_i32(data, offset)?;
        if xml_len < 0 {
            return None;
        }
        offset += 4;
        let xml_bytes = (xml_len as usize).checked_mul(2)?;
        offset = offset.checked_add(xml_bytes)?;
        offset = offset.checked_add(4)?;
        if offset > data.len() {
            return None;
        }
    }

    let name = read_be_7bit_string(data, &mut offset)?;
    let trimmed = name.trim_matches('\0').trim();
    (!trimmed.is_empty()).then(|| trimmed.to_string())
}

fn key_names(package: &Package) -> BTreeMap<u64, String> {
    let mut names = BTreeMap::new();
    for entry in package.entries.iter().filter(|entry| entry.type_id == TYPE_KEY) {
        let Ok(data) = package.data(entry) else { continue };
        if data.len() < 8 || read_u32(&data, 0) != Some(1) {
            continue;
        }
        let Some(count) = read_u32(&data, 4).map(|v| v as usize) else { continue };
        if count > 100_000 {
            continue;
        }
        let mut offset = 8usize;
        for _ in 0..count {
            if offset + 12 > data.len() {
                break;
            }
            let instance = u64::from_le_bytes(data[offset..offset + 8].try_into().unwrap());
            let length = u32::from_le_bytes(data[offset + 8..offset + 12].try_into().unwrap()) as usize;
            offset += 12;
            let Some(end) = offset.checked_add(length) else { break };
            if length > 4096 || end > data.len() {
                break;
            }
            let name = String::from_utf8_lossy(&data[offset..end])
                .trim_matches('\0')
                .trim()
                .to_string();
            if !name.is_empty() {
                names.entry(instance).or_insert(name);
            }
            offset = end;
        }
    }
    names
}

fn build_key_resource(names: &BTreeMap<u64, String>) -> Vec<u8> {
    let mut data = Vec::new();
    data.extend_from_slice(&1u32.to_le_bytes());
    data.extend_from_slice(&(names.len() as u32).to_le_bytes());
    for (instance, name) in names {
        let bytes = name.as_bytes();
        data.extend_from_slice(&instance.to_le_bytes());
        data.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
        data.extend_from_slice(bytes);
    }
    data
}

fn package_casp_name(package: &Package) -> Option<String> {
    let key_map = key_names(package);
    for entry in package.entries.iter().filter(|entry| entry.type_id == TYPE_CASP) {
        if let Ok(data) = package.data(entry) {
            if let Some(name) = casp_internal_name(&data) {
                return Some(name);
            }
        }
        if let Some(name) = key_map.get(&entry.instance) {
            if !name.trim().is_empty() {
                return Some(name.trim().to_string());
            }
        }
    }
    None
}

fn package_manifest_names(package: &Package) -> ManifestNames {
    for entry in package.entries.iter().filter(|entry| entry.type_id == TYPE_MANIFEST) {
        let Ok(data) = package.data(entry) else { continue };
        let Ok(text) = std::str::from_utf8(&data) else { continue };
        if let Ok((manifest, _)) = parse_manifest_and_files(text) {
            if manifest.package_title.is_some()
                || manifest.display_name.is_some()
                || !manifest.localized_names.is_empty()
            {
                return manifest;
            }
        }
    }
    ManifestNames::default()
}

fn temporary_package_path(index: usize) -> Result<PathBuf, String> {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    Ok(std::env::temp_dir().join(format!(
        "veigas_s3cc_manager_convert_{}_{}_{}.package",
        std::process::id(),
        nonce,
        index
    )))
}

fn package_has_world_resources(package: &Package) -> bool {
    package
        .entries
        .iter()
        .any(|entry| WORLD_RESOURCE_TYPES.contains(&entry.type_id))
}

fn inspect_payload(
    payload: &[u8],
    index: usize,
    language: AppLanguage,
) -> Result<(Option<String>, Option<String>, bool), String> {
    if payload.len() < 96 || &payload[..4] != b"DBPF" {
        return Err("Embedded file is not a supported Sims 3 DBPF package.".to_string());
    }
    let temp = temporary_package_path(index)?;
    let result = (|| {
        fs::write(&temp, payload).map_err(|e| format!("Could not stage embedded package: {e}"))?;
        let package = Package::load(&temp).map_err(|e| format!("Invalid embedded package: {e}"))?;
        let manifest = package_manifest_names(&package);
        let manifest_name = best_manifest_name(&manifest, language);
        let casp_name = package_casp_name(&package);
        let is_world = package_has_world_resources(&package);
        Ok((manifest_name, casp_name, is_world))
    })();
    let _ = fs::remove_file(&temp);
    result
}

fn proposed_name(
    pack: &Sims3Pack,
    packaged: &PackagedFile,
    valid_package_count: usize,
    manifest_name: Option<&str>,
    casp_name: Option<&str>,
    index: usize,
    language: AppLanguage,
    is_world: bool,
) -> (String, String, String) {
    let extension = if is_world { "world" } else { "package" };
    if let Some(value) = manifest_name.filter(|v| !v.trim().is_empty()) {
        let stem = sanitize_file_stem(value);
        return (format!("{stem}.{extension}"), stem, "manifest".to_string());
    }

    // A world takes the Sims3Pack's own name even when the pack also carries
    // companion packages; a lone package keeps the existing behaviour.
    if is_world || valid_package_count == 1 {
        if let Some(value) = best_manifest_name(&pack.manifest, language) {
            let stem = sanitize_file_stem(&value);
            return (format!("{stem}.{extension}"), stem, "sims3pack_manifest".to_string());
        }
    }

    if let Some(value) = casp_name.filter(|v| !v.trim().is_empty()) {
        let stem = sanitize_file_stem(value);
        return (format!("{stem}.{extension}"), stem, "casp".to_string());
    }

    if let Some(value) = meaningful_packaged_name(&packaged.name) {
        let stem = sanitize_file_stem(&value);
        return (format!("{stem}.{extension}"), stem, "packaged_file".to_string());
    }

    let fallback = if is_world {
        format!("Converted World {}", index + 1)
    } else {
        format!("Converted Package {}", index + 1)
    };
    (format!("{fallback}.{extension}"), fallback, "fallback".to_string())
}

fn packaged_file_is_world(packaged: &PackagedFile) -> bool {
    let name = packaged.name.trim().to_ascii_lowercase();
    name.ends_with(".world")
        || packaged
            .content_type
            .split(|ch: char| !ch.is_ascii_alphanumeric())
            .any(|part| part == "world")
}

fn inspect_one(path: &Path, language: AppLanguage) -> Result<Sims3PackInspection, String> {
    let pack = read_sims3pack(path)?;
    let mut staged = Vec::new();
    let mut valid_count = 0usize;

    for (index, packaged) in pack.packaged_files.iter().enumerate() {
        if packaged.length == 0 {
            continue;
        }
        match read_packaged_payload(path, &pack, packaged) {
            Ok(payload) if payload.len() >= 4 && &payload[..4] == b"DBPF" => {
                valid_count += 1;
                staged.push((index, packaged, Some(payload), None));
            }
            Ok(_) => staged.push((
                index,
                packaged,
                None,
                Some("Embedded file is not a DBPF package and will not be converted.".to_string()),
            )),
            Err(error) => staged.push((index, packaged, None, Some(error))),
        }
    }

    // Inspect every DBPF payload first so world detection can use the whole
    // pack: explicit .world name/content type, world resources inside the
    // DBPF, or the root <Sims3Package Type="world"> manifest marker.
    let mut inspected = Vec::new();
    for (index, packaged, payload, prewarning) in staged {
        let info = payload.as_ref().map(|payload| inspect_payload(payload, index, language));
        inspected.push((index, packaged, payload, prewarning, info));
    }
    let mut world_indices = HashSet::new();
    for (index, packaged, _, _, info) in &inspected {
        let resource_world = matches!(info, Some(Ok((_, _, true))));
        if packaged_file_is_world(packaged) || resource_world {
            world_indices.insert(*index);
        }
    }
    if world_indices.is_empty()
        && pack.manifest.package_type.as_deref() == Some("world")
    {
        // A world pack whose payload carries no marker we recognise: the
        // world is the largest embedded DBPF (companion lots/CC are smaller).
        if let Some((index, _, _, _, _)) = inspected
            .iter()
            .filter(|(_, _, payload, _, info)| payload.is_some() && matches!(info, Some(Ok(_))))
            .max_by_key(|(_, packaged, _, _, _)| packaged.length)
        {
            world_indices.insert(*index);
        }
    }

    let mut items = Vec::new();
    let mut warnings = Vec::new();
    for (index, packaged, payload, prewarning, info) in inspected {
        let is_world = world_indices.contains(&index);
        let output_kind = if is_world { "world" } else { "package" }.to_string();
        if payload.is_some() {
            match info.expect("payload inspected above") {
                Ok((manifest_name, casp_name, _)) => {
                    let (file_name, display_name, name_source) = proposed_name(
                        &pack,
                        packaged,
                        valid_count,
                        manifest_name.as_deref(),
                        casp_name.as_deref(),
                        index,
                        language,
                        is_world,
                    );
                    items.push(Sims3PackConversionItem {
                        index,
                        packaged_name: packaged.name.clone(),
                        proposed_file_name: file_name,
                        display_name,
                        name_source,
                        content_type: packaged.content_type.clone(),
                        output_kind,
                        size: packaged.length as u64,
                        convertible: true,
                        warning: prewarning,
                        casp_name,
                        manifest_name,
                    });
                }
                Err(error) => {
                    warnings.push(format!("{}: {error}", packaged.name));
                    items.push(Sims3PackConversionItem {
                        index,
                        packaged_name: packaged.name.clone(),
                        proposed_file_name: String::new(),
                        display_name: packaged.name.clone(),
                        name_source: "invalid".to_string(),
                        content_type: packaged.content_type.clone(),
                        output_kind,
                        size: packaged.length as u64,
                        convertible: false,
                        warning: Some(error),
                        casp_name: None,
                        manifest_name: None,
                    });
                }
            }
        } else {
            let warning = prewarning.unwrap_or_else(|| "Not convertible.".to_string());
            warnings.push(format!("{}: {warning}", packaged.name));
            items.push(Sims3PackConversionItem {
                index,
                packaged_name: packaged.name.clone(),
                proposed_file_name: String::new(),
                display_name: packaged.name.clone(),
                name_source: "non_package".to_string(),
                content_type: packaged.content_type.clone(),
                output_kind,
                size: packaged.length as u64,
                convertible: false,
                warning: Some(warning),
                casp_name: None,
                manifest_name: None,
            });
        }
    }

    let display_name = best_manifest_name(&pack.manifest, language)
        .or_else(|| path.file_stem().map(|v| v.to_string_lossy().to_string()))
        .unwrap_or_else(|| "Sims3Pack".to_string());

    Ok(Sims3PackInspection {
        path: path.to_string_lossy().to_string(),
        file_name: path.file_name().map(|v| v.to_string_lossy().to_string()).unwrap_or_default(),
        display_name,
        package_count: items
            .iter()
            .filter(|item| item.convertible && item.output_kind == "package")
            .count(),
        world_count: items
            .iter()
            .filter(|item| item.convertible && item.output_kind == "world")
            .count(),
        convertible_count: items.iter().filter(|item| item.convertible).count(),
        package_type: pack.manifest.package_type.clone(),
        set: valid_count > 1,
        items,
        warnings,
    })
}

fn unique_output_path(folder: &Path, file_name: &str) -> PathBuf {
    let base = Path::new(file_name);
    let stem = base
        .file_stem()
        .map(|v| v.to_string_lossy().to_string())
        .unwrap_or_else(|| "Converted Package".to_string());
    let ext = base.extension().and_then(|v| v.to_str()).unwrap_or("package");
    let mut attempt = 0usize;
    loop {
        let name = if attempt == 0 {
            format!("{stem}.{ext}")
        } else {
            format!("{stem} ({attempt}).{ext}")
        };
        let candidate = folder.join(name);
        if !candidate.exists() {
            return candidate;
        }
        attempt += 1;
    }
}

fn write_no_replace(path: &Path, data: &[u8]) -> Result<(), String> {
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|e| format!("Could not create {}: {e}", path.display()))?;

    if let Err(error) = file.write_all(data) {
        drop(file);
        let _ = fs::remove_file(path);
        return Err(format!("Could not write {}: {error}", path.display()));
    }
    if let Err(error) = file.sync_all() {
        drop(file);
        let _ = fs::remove_file(path);
        return Err(format!("Could not finalize {}: {error}", path.display()));
    }
    Ok(())
}


#[derive(Debug, Clone)]
struct OwnedRawResource {
    type_id: u32,
    group: u32,
    instance: u64,
    raw: Vec<u8>,
    mem_size: u32,
    compressed: u16,
    unknown2: u16,
}

#[derive(Debug, Clone)]
struct MergedResource {
    type_id: u32,
    group: u32,
    instance: u64,
    chunk_offset: u32,
    file_size: u32,
    mem_size: u32,
    compressed: u16,
    unknown2: u16,
}

fn write_empty_dbpf_header(file: &mut File) -> Result<(), String> {
    file.write_all(b"DBPF").map_err(|e| e.to_string())?;
    file.write_u32::<LittleEndian>(2).map_err(|e| e.to_string())?;
    file.write_u32::<LittleEndian>(0).map_err(|e| e.to_string())?;
    file.write_all(&[0u8; 24]).map_err(|e| e.to_string())?;
    file.write_u32::<LittleEndian>(0).map_err(|e| e.to_string())?;
    file.write_u32::<LittleEndian>(0).map_err(|e| e.to_string())?;
    file.write_u32::<LittleEndian>(0).map_err(|e| e.to_string())?;
    file.write_all(&[0u8; 12]).map_err(|e| e.to_string())?;
    file.write_u32::<LittleEndian>(3).map_err(|e| e.to_string())?;
    file.write_u32::<LittleEndian>(96).map_err(|e| e.to_string())?;
    file.write_all(&[0u8; 28]).map_err(|e| e.to_string())?;
    Ok(())
}

fn write_owned_package_no_replace(
    target: &Path,
    raw_resources: &[OwnedRawResource],
    key_names: &BTreeMap<u64, String>,
) -> Result<usize, String> {
    let mut file = OpenOptions::new()
        .read(true)
        .write(true)
        .create_new(true)
        .open(target)
        .map_err(|e| format!("Could not create {}: {e}", target.display()))?;

    let result = (|| -> Result<usize, String> {
        write_empty_dbpf_header(&mut file)?;
        file.seek(SeekFrom::Start(96)).map_err(|e| e.to_string())?;

        let mut resources = Vec::<MergedResource>::new();
        for resource in raw_resources {
            let chunk_offset = file.stream_position().map_err(|e| e.to_string())? as u32;
            file.write_all(&resource.raw).map_err(|e| e.to_string())?;
            resources.push(MergedResource {
                type_id: resource.type_id,
                group: resource.group,
                instance: resource.instance,
                chunk_offset,
                file_size: resource.raw.len() as u32,
                mem_size: resource.mem_size,
                compressed: resource.compressed,
                unknown2: resource.unknown2,
            });
        }

        if !key_names.is_empty() {
            let raw = build_key_resource(key_names);
            let chunk_offset = file.stream_position().map_err(|e| e.to_string())? as u32;
            let size = raw.len() as u32;
            file.write_all(&raw).map_err(|e| e.to_string())?;
            resources.push(MergedResource {
                type_id: TYPE_KEY,
                group: 0,
                instance: 0,
                chunk_offset,
                file_size: size,
                mem_size: size,
                compressed: 0,
                unknown2: 0,
            });
        }

        let index_position = file.stream_position().map_err(|e| e.to_string())? as u32;
        file.write_u32::<LittleEndian>(0).map_err(|e| e.to_string())?;
        for entry in &resources {
            file.write_u32::<LittleEndian>(entry.type_id).map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>(entry.group).map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>((entry.instance >> 32) as u32).map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>(entry.instance as u32).map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>(entry.chunk_offset).map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>(entry.file_size | 0x8000_0000).map_err(|e| e.to_string())?;
            file.write_u32::<LittleEndian>(entry.mem_size).map_err(|e| e.to_string())?;
            file.write_u16::<LittleEndian>(entry.compressed).map_err(|e| e.to_string())?;
            file.write_u16::<LittleEndian>(entry.unknown2).map_err(|e| e.to_string())?;
        }

        let index_count = resources.len() as u32;
        let index_length = 4u32
            .checked_add(index_count.checked_mul(32).ok_or_else(|| "DBPF index is too large.".to_string())?)
            .ok_or_else(|| "DBPF index is too large.".to_string())?;

        file.seek(SeekFrom::Start(36)).map_err(|e| e.to_string())?;
        file.write_u32::<LittleEndian>(index_count).map_err(|e| e.to_string())?;
        file.seek(SeekFrom::Start(44)).map_err(|e| e.to_string())?;
        file.write_u32::<LittleEndian>(index_length).map_err(|e| e.to_string())?;
        file.seek(SeekFrom::Start(64)).map_err(|e| e.to_string())?;
        file.write_u32::<LittleEndian>(index_position).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        Ok(resources.len())
    })();

    if result.is_err() {
        drop(file);
        let _ = fs::remove_file(target);
    }
    result
}

fn cache_thumbnail_paths() -> Vec<PathBuf> {
    let Some(documents) = dirs::document_dir() else {
        return Vec::new();
    };
    let folder = documents
        .join("Electronic Arts")
        .join("The Sims 3")
        .join("Thumbnails");
    [
        folder.join("ObjectThumbnails.package"),
        folder.join("CASThumbnails.package"),
    ]
    .into_iter()
    .filter(|path| path.is_file())
    .collect()
}

fn restore_cached_thumbnails(target: &Path) -> Result<usize, String> {
    let base = Package::load(target)
        .map_err(|e| format!("Could not reopen converted package {}: {e}", target.display()))?;

    let catalog_instances = base
        .entries
        .iter()
        .filter(|entry| matches!(entry.type_id, TYPE_CASP | TYPE_OBJD | TYPE_OBJK))
        .map(|entry| entry.instance)
        .collect::<HashSet<_>>();
    if catalog_instances.is_empty() {
        return Ok(0);
    }

    let mut existing = base
        .entries
        .iter()
        .map(|entry| (entry.type_id, entry.group, entry.instance))
        .collect::<HashSet<_>>();
    let mut additions = Vec::<OwnedRawResource>::new();
    let mut names = key_names(&base);

    for cache_path in cache_thumbnail_paths() {
        let cache = match Package::load(&cache_path) {
            Ok(value) => value,
            Err(_) => continue,
        };
        let cache_names = key_names(&cache);

        for entry in &cache.entries {
            if !CACHE_THUMB_TYPES.contains(&entry.type_id)
                || !catalog_instances.contains(&entry.instance)
            {
                continue;
            }
            let key = (entry.type_id, entry.group, entry.instance);
            if !existing.insert(key) {
                continue;
            }
            let raw = match cache.raw_data(entry) {
                Ok(value) => value,
                Err(_) => continue,
            };
            additions.push(OwnedRawResource {
                type_id: entry.type_id,
                group: entry.group,
                instance: entry.instance,
                raw,
                mem_size: entry.mem_size,
                compressed: entry.compressed,
                unknown2: entry.unknown2,
            });
            if let Some(name) = cache_names.get(&entry.instance) {
                names.entry(entry.instance).or_insert_with(|| name.clone());
            }
        }
    }

    if additions.is_empty() {
        return Ok(0);
    }

    let mut resources = Vec::<OwnedRawResource>::new();
    for entry in &base.entries {
        if entry.type_id == TYPE_KEY {
            continue;
        }
        resources.push(OwnedRawResource {
            type_id: entry.type_id,
            group: entry.group,
            instance: entry.instance,
            raw: base
                .raw_data(entry)
                .map_err(|e| format!("Could not preserve resource {}: {e}", entry.key_string()))?,
            mem_size: entry.mem_size,
            compressed: entry.compressed,
            unknown2: entry.unknown2,
        });
    }
    resources.extend(additions.iter().cloned());

    let parent = target.parent().unwrap_or_else(|| Path::new("."));
    let temp = parent.join(format!(
        ".veigas-thumbnail-{}-{}.package",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| e.to_string())?
            .as_nanos()
    ));
    let backup = parent.join(format!(
        ".veigas-thumbnail-backup-{}-{}.package",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| e.to_string())?
            .as_nanos()
    ));

    write_owned_package_no_replace(&temp, &resources, &names)?;
    fs::rename(target, &backup)
        .map_err(|e| format!("Could not stage thumbnail-preserving replacement: {e}"))?;
    if let Err(error) = fs::rename(&temp, target) {
        let _ = fs::rename(&backup, target);
        let _ = fs::remove_file(&temp);
        return Err(format!("Could not install thumbnail-preserving package: {error}"));
    }
    let _ = fs::remove_file(&backup);
    Ok(additions.len())
}

fn merge_packages_no_replace(target: &Path, packages: &[Package]) -> Result<usize, String> {
    let mut seen = HashSet::<(u32, u32, u64)>::new();
    let mut resources = Vec::<OwnedRawResource>::new();
    let mut names = BTreeMap::<u64, String>::new();

    for package in packages {
        for (instance, name) in key_names(package) {
            names.entry(instance).or_insert(name);
        }

        for entry in &package.entries {
            if matches!(entry.type_id, TYPE_MANIFEST | TYPE_KEY | TYPE_MERGE_SKIP) {
                continue;
            }
            let key = (entry.type_id, entry.group, entry.instance);
            if !seen.insert(key) {
                continue;
            }

            let raw = package
                .raw_data(entry)
                .map_err(|e| format!("Could not read resource {}: {e}", entry.key_string()))?;
            resources.push(OwnedRawResource {
                type_id: entry.type_id,
                group: entry.group,
                instance: entry.instance,
                raw,
                mem_size: entry.mem_size,
                compressed: entry.compressed,
                unknown2: entry.unknown2,
            });
        }
    }

    write_owned_package_no_replace(target, &resources, &names)
}

fn combined_output_name(source: &Path, pack: &Sims3Pack, language: AppLanguage) -> (String, String) {
    if let Some(name) = best_manifest_name(&pack.manifest, language) {
        let stem = sanitize_file_stem(&name);
        return (format!("{stem}.package"), "sims3pack_manifest".to_string());
    }
    let stem = source
        .file_stem()
        .map(|v| sanitize_file_stem(&v.to_string_lossy()))
        .unwrap_or_else(|| "Converted Sims3Pack".to_string());
    (format!("{stem}.package"), "source_file".to_string())
}

fn merge_sims3pack_payloads(
    source: &Path,
    pack: &Sims3Pack,
    items: &[&Sims3PackConversionItem],
    target: &Path,
) -> Result<usize, String> {
    if items.len() == 1 {
        let item = items[0];
        let packaged = pack.packaged_files.get(item.index)
            .ok_or_else(|| format!("Missing packaged item {}.", item.index))?;
        let payload = read_packaged_payload(source, pack, packaged)?;
        if payload.len() < 4 || &payload[..4] != b"DBPF" {
            return Err("Embedded file is not a DBPF package.".to_string());
        }
        write_no_replace(target, &payload)?;
        return Ok(1);
    }

    let mut staged_paths = Vec::<PathBuf>::new();
    let mut packages = Vec::<Package>::new();

    let result = (|| -> Result<usize, String> {
        for item in items {
            let packaged = pack.packaged_files.get(item.index)
                .ok_or_else(|| format!("Missing packaged item {}.", item.index))?;
            let payload = read_packaged_payload(source, pack, packaged)?;
            if payload.len() < 4 || &payload[..4] != b"DBPF" {
                continue;
            }
            let temp = temporary_package_path(item.index)?;
            fs::write(&temp, &payload)
                .map_err(|e| format!("Could not stage embedded package: {e}"))?;
            staged_paths.push(temp.clone());
            let package = Package::load(&temp)
                .map_err(|e| format!("Invalid embedded package {}: {e}", packaged.name))?;
            packages.push(package);
        }

        if packages.is_empty() {
            return Err("No convertible .package payloads were found.".to_string());
        }
        merge_packages_no_replace(target, &packages)
    })();

    for path in staged_paths {
        let _ = fs::remove_file(path);
    }
    result
}

/// Write one embedded payload verbatim under its proposed name (used for
/// .world outputs, which must never be merged or rewritten).
fn write_item_no_replace(
    source: &Path,
    pack: &Sims3Pack,
    item: &Sims3PackConversionItem,
    output_root: &Path,
) -> Result<PathBuf, String> {
    let packaged = pack
        .packaged_files
        .get(item.index)
        .ok_or_else(|| format!("Missing packaged item {}.", item.index))?;
    let payload = read_packaged_payload(source, pack, packaged)?;
    if payload.len() < 4 || &payload[..4] != b"DBPF" {
        return Err("Embedded file is not a DBPF package.".to_string());
    }
    let mut target = unique_output_path(output_root, &item.proposed_file_name);
    loop {
        match write_no_replace(&target, &payload) {
            Ok(()) => return Ok(target),
            Err(_error) if target.exists() => {
                target = unique_output_path(output_root, &item.proposed_file_name);
            }
            Err(error) => return Err(error),
        }
    }
}


/// Strip a trailing variant suffix ("_01", "_1", " (1)") from an internal
/// title so variants of one item share a base name.
fn variant_base_name(name: &str) -> String {
    let mut base = name.trim().to_ascii_lowercase();
    if base.ends_with(')') {
        if let Some(open) = base.rfind('(') {
            if base[open + 1..base.len() - 1].trim().chars().all(|c| c.is_ascii_digit()) {
                base.truncate(open);
            }
        }
    }
    let trimmed = base.trim_end().trim_end_matches(|c: char| c.is_ascii_digit());
    if trimmed.len() < base.trim_end().len() && trimmed.ends_with('_') {
        base = trimmed.trim_end_matches('_').to_string();
    }
    base.trim().to_string()
}

/// Universal variant rule (like the Splitter skin grouping): packages that
/// would convert to the same file name are kept together in one .package
/// only with real evidence they are variants of one item — internal titles
/// equal modulo a numeric suffix, a strong share of identical resources,
/// and distinct catalog instances so every variant keeps its catalog entry.
/// Same display name alone never merges unrelated CC.
fn items_are_variants(
    source: &Path,
    pack: &Sims3Pack,
    items: &[&Sims3PackConversionItem],
) -> bool {
    if items.len() < 2 {
        return false;
    }
    let mut staged_paths = Vec::<PathBuf>::new();
    let mut packages = Vec::<Package>::new();
    for item in items {
        let Some(packaged) = pack.packaged_files.get(item.index) else {
            for path in staged_paths { let _ = fs::remove_file(path); }
            return false;
        };
        let Ok(payload) = read_packaged_payload(source, pack, packaged) else {
            for path in staged_paths { let _ = fs::remove_file(path); }
            return false;
        };
        let Ok(temp) = temporary_package_path(item.index) else {
            for path in staged_paths { let _ = fs::remove_file(path); }
            return false;
        };
        if fs::write(&temp, &payload).is_err() {
            for path in staged_paths { let _ = fs::remove_file(path); }
            return false;
        }
        staged_paths.push(temp.clone());
        match Package::load(&temp) {
            Ok(package) => packages.push(package),
            Err(_) => {
                for path in staged_paths { let _ = fs::remove_file(path); }
                return false;
            }
        }
    }
    let result = packages_are_variants(&packages);
    for path in staged_paths {
        let _ = fs::remove_file(path);
    }
    result
}

/// Internal-title candidates for one package, reduced to variant bases.
/// Only names that identify the item itself count: the manifest package
/// title (e.g. `lightingOutdoorStreet_DOT08_01`), the CASP internal name,
/// and _KEY names attached to catalog (OBJD/CASP) instances. The other
/// _KEY entries name meshes, materials and textures, so treating every
/// _KEY name as a title made object variants never match.
fn internal_variant_title_bases(package: &Package) -> HashSet<String> {
    let mut bases = HashSet::new();
    if let Some(title) = package_manifest_names(package).package_title {
        let base = variant_base_name(&title);
        if !base.is_empty() {
            bases.insert(base);
        }
    }
    if let Some(name) = package_casp_name(package) {
        let base = variant_base_name(&name);
        if !base.is_empty() {
            bases.insert(base);
        }
    }
    let names = key_names(package);
    for entry in package
        .entries
        .iter()
        .filter(|e| matches!(e.type_id, TYPE_OBJD | TYPE_CASP))
    {
        if let Some(name) = names.get(&entry.instance) {
            let base = variant_base_name(name);
            if !base.is_empty() {
                bases.insert(base);
            }
        }
    }
    bases
}

fn packages_are_variants(packages: &[Package]) -> bool {
    // Internal titles equal modulo numeric suffix: every package must
    // carry a title candidate, and one base must be common to all.
    let mut common: Option<HashSet<String>> = None;
    for package in packages {
        let bases = internal_variant_title_bases(package);
        if bases.is_empty() {
            return false;
        }
        common = Some(match common {
            None => bases,
            Some(previous) => previous.intersection(&bases).cloned().collect(),
        });
    }
    if common.map(|bases| bases.is_empty()).unwrap_or(true) {
        return false;
    }
    // Distinct catalog instances (OBJD/CASP): merging must not drop an entry.
    let mut catalog = HashSet::new();
    for package in packages {
        for entry in package.entries.iter()
            .filter(|e| matches!(e.type_id, TYPE_OBJD | TYPE_CASP))
        {
            if !catalog.insert((entry.type_id, entry.instance)) {
                return false;
            }
        }
    }
    if catalog.is_empty() {
        return false;
    }
    // Strong share of identical resources between every pair.
    for (i, left) in packages.iter().enumerate() {
        for right in packages.iter().skip(i + 1) {
            let right_raw: std::collections::HashMap<(u32, u32, u64), Vec<u8>> = right.entries.iter()
                .filter_map(|e| right.raw_data(e).ok().map(|raw| ((e.type_id, e.group, e.instance), raw)))
                .collect();
            let mut identical = 0usize;
            for entry in &left.entries {
                if let Some(raw) = right_raw.get(&(entry.type_id, entry.group, entry.instance)) {
                    if left.raw_data(entry).map(|own| &own == raw).unwrap_or(false) {
                        identical += 1;
                    }
                }
            }
            let smaller = left.entries.len().min(right.entries.len()).max(1);
            if identical * 10 < smaller * 3 {
                return false;
            }
        }
    }
    true
}

#[tauri::command]
pub fn inspect_sims3packs(paths: Vec<String>, language: AppLanguage) -> Result<Vec<Sims3PackInspection>, String> {
    let mut results = Vec::new();
    for raw in paths {
        let path = PathBuf::from(raw.trim());
        if !path.is_file() {
            return Err(format!("Sims3Pack not found: {}", path.display()));
        }
        results.push(inspect_one(&path, language)?);
    }
    Ok(results)
}

#[tauri::command]
pub fn convert_sims3packs(
    paths: Vec<String>,
    destination_folder: String,
    language: AppLanguage,
    combined: bool,
) -> Result<Sims3PackConversionResult, String> {
    let destination = PathBuf::from(destination_folder.trim());
    if destination.as_os_str().is_empty() {
        return Err("No destination folder selected.".to_string());
    }
    fs::create_dir_all(&destination)
        .map_err(|e| format!("Could not create destination folder: {e}"))?;

    let mut result = Sims3PackConversionResult::default();

    for raw in paths {
        let source = PathBuf::from(raw.trim());
        let inspection = match inspect_one(&source, language) {
            Ok(value) => value,
            Err(error) => {
                result.errors.push(format!("{}: {error}", source.display()));
                continue;
            }
        };
        let pack = match read_sims3pack(&source) {
            Ok(value) => value,
            Err(error) => {
                result.errors.push(format!("{}: {error}", source.display()));
                continue;
            }
        };

        if combined {
            // Worlds are never merged into a .package: each .world is
            // written verbatim and only companion packages combine.
            let worlds = inspection
                .items
                .iter()
                .filter(|item| item.convertible && item.output_kind == "world")
                .collect::<Vec<_>>();
            let packages = inspection
                .items
                .iter()
                .filter(|item| item.convertible && item.output_kind != "world")
                .collect::<Vec<_>>();

            for item in &worlds {
                match write_item_no_replace(&source, &pack, item, &destination) {
                    Ok(target) => {
                        result.converted += 1;
                        result.items.push(Sims3PackConvertedItem {
                            source_path: source.to_string_lossy().to_string(),
                            packaged_name: item.packaged_name.clone(),
                            output_file_name: target.file_name().map(|v| v.to_string_lossy().to_string()).unwrap_or_default(),
                            output_path: target.to_string_lossy().to_string(),
                            name_source: item.name_source.clone(),
                        });
                    }
                    Err(error) => {
                        result.skipped += 1;
                        result.errors.push(format!("{}: {error}", source.display()));
                    }
                }
            }

            if !packages.is_empty() {
                let (file_name, name_source) = if packages.len() == 1 && !worlds.is_empty() {
                    (packages[0].proposed_file_name.clone(), packages[0].name_source.clone())
                } else {
                    combined_output_name(&source, &pack, language)
                };
                let mut target = unique_output_path(&destination, &file_name);
                loop {
                    match merge_sims3pack_payloads(&source, &pack, &packages, &target) {
                        Ok(_) => break,
                        Err(_error) if target.exists() => {
                            target = unique_output_path(&destination, &file_name);
                        }
                        Err(error) => {
                            result.skipped += packages.len();
                            result.errors.push(format!("{}: {error}", source.display()));
                            target = PathBuf::new();
                            break;
                        }
                    }
                }

                if !target.as_os_str().is_empty() {
                    let _ = restore_cached_thumbnails(&target);
                    result.converted += 1;
                    result.items.push(Sims3PackConvertedItem {
                        source_path: source.to_string_lossy().to_string(),
                        packaged_name: inspection.display_name.clone(),
                        output_file_name: target.file_name().map(|v| v.to_string_lossy().to_string()).unwrap_or_default(),
                        output_path: target.to_string_lossy().to_string(),
                        name_source,
                    });
                }
            }
            result.skipped += inspection.items.iter().filter(|item| !item.convertible).count();
            continue;
        }

        let output_root = if inspection.set {
            let set_name = source
                .file_stem()
                .map(|v| sanitize_file_stem(&v.to_string_lossy()))
                .unwrap_or_else(|| "Sims3Pack Set".to_string());
            let folder = destination.join(set_name);
            if let Err(error) = fs::create_dir_all(&folder) {
                result.errors.push(format!("{}: {error}", source.display()));
                continue;
            }
            folder
        } else {
            destination.clone()
        };

        // Variant grouping: same proposed name + variant evidence converts
        // as one merged .package instead of name / name (1) / name (2).
        let convertible_items: Vec<&Sims3PackConversionItem> = inspection.items.iter()
            .filter(|item| item.convertible).collect();
        let mut handled_indices = HashSet::new();
        for item in &convertible_items {
            if handled_indices.contains(&item.index) {
                continue;
            }
            if item.output_kind != "world" {
                let group: Vec<&Sims3PackConversionItem> = convertible_items.iter()
                    .filter(|other| other.output_kind != "world"
                        && other.proposed_file_name == item.proposed_file_name)
                    .copied().collect();
                if group.len() > 1 && items_are_variants(&source, &pack, &group) {
                    for member in &group {
                        handled_indices.insert(member.index);
                    }
                    let mut target = unique_output_path(&output_root, &item.proposed_file_name);
                    loop {
                        match merge_sims3pack_payloads(&source, &pack, &group, &target) {
                            Ok(_) => break,
                            Err(_error) if target.exists() => {
                                target = unique_output_path(&output_root, &item.proposed_file_name);
                            }
                            Err(error) => {
                                result.skipped += group.len();
                                result.errors.push(format!("{}: {error}", source.display()));
                                target = PathBuf::new();
                                break;
                            }
                        }
                    }
                    if !target.as_os_str().is_empty() {
                        let _ = restore_cached_thumbnails(&target);
                        result.converted += 1;
                        result.items.push(Sims3PackConvertedItem {
                            source_path: source.to_string_lossy().to_string(),
                            packaged_name: group.iter().map(|m| m.packaged_name.clone())
                                .collect::<Vec<_>>().join(" + "),
                            output_path: target.to_string_lossy().to_string(),
                            output_file_name: target.file_name().map(|v| v.to_string_lossy().to_string()).unwrap_or_default(),
                            name_source: item.name_source.clone(),
                        });
                    }
                    continue;
                }
            }
            handled_indices.insert(item.index);
            let item = *item;
            let Some(packaged) = pack.packaged_files.get(item.index) else {
                result.skipped += 1;
                result.errors.push(format!(
                    "{}: packaged item {} disappeared during conversion.",
                    source.display(),
                    item.index
                ));
                continue;
            };
            let payload = match read_packaged_payload(&source, &pack, packaged) {
                Ok(value) if value.len() >= 4 && &value[..4] == b"DBPF" => value,
                Ok(_) => {
                    result.skipped += 1;
                    continue;
                }
                Err(error) => {
                    result.skipped += 1;
                    result.errors.push(format!("{} / {}: {error}", source.display(), packaged.name));
                    continue;
                }
            };

            let mut target = unique_output_path(&output_root, &item.proposed_file_name);
            loop {
                match write_no_replace(&target, &payload) {
                    Ok(()) => break,
                    Err(_error) if target.exists() => {
                        target = unique_output_path(&output_root, &item.proposed_file_name);
                    }
                    Err(error) => {
                        result.skipped += 1;
                        result.errors.push(error);
                        target = PathBuf::new();
                        break;
                    }
                }
            }
            if target.as_os_str().is_empty() {
                continue;
            }

            if item.output_kind != "world" {
                let _ = restore_cached_thumbnails(&target);
            }
            result.converted += 1;
            result.items.push(Sims3PackConvertedItem {
                source_path: source.to_string_lossy().to_string(),
                packaged_name: packaged.name.clone(),
                output_file_name: target.file_name().map(|v| v.to_string_lossy().to_string()).unwrap_or_default(),
                output_path: target.to_string_lossy().to_string(),
                name_source: item.name_source.clone(),
            });
        }

        result.skipped += inspection.items.iter().filter(|item| !item.convertible).count();
    }

    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn language_prefers_matching_localized_name() {
        let mut manifest = ManifestNames::default();
        manifest.display_name = Some("English fallback".into());
        manifest.localized_names.insert("pt-BR".into(), "Nome Brasileiro".into());
        manifest.localized_names.insert("es-ES".into(), "Nombre Español".into());
        assert_eq!(best_manifest_name(&manifest, AppLanguage::Pt).as_deref(), Some("Nome Brasileiro"));
        assert_eq!(best_manifest_name(&manifest, AppLanguage::Es).as_deref(), Some("Nombre Español"));
    }

    #[test]
    fn guid_packaged_names_are_not_used_as_friendly_names() {
        assert!(meaningful_packaged_name("0xc97ea9c600104fcbafdf2d64ffceae2b.package").is_none());
        assert_eq!(meaningful_packaged_name("CoolHair.package").as_deref(), Some("CoolHair"));
    }

    #[test]
    fn cdata_wrappers_are_removed_from_localized_names() {
        assert_eq!(
            clean_manifest_text("![CDATA[Cadeira Aconfortada]]"),
            "Cadeira Aconfortada"
        );
        assert_eq!(
            clean_manifest_text("<![CDATA[Cadeira Aconfortada]]>"),
            "Cadeira Aconfortada"
        );
        assert_eq!(
            sanitize_file_stem("![CDATA[Cadeira Aconfortada]]"),
            "Cadeira Aconfortada"
        );
    }

    #[test]
    fn rebuilt_key_resource_has_nmap_version_and_count() {
        let mut names = BTreeMap::new();
        names.insert(0x1234u64, "Cadeira Aconfortada".to_string());
        let data = build_key_resource(&names);
        assert_eq!(read_u32(&data, 0), Some(1));
        assert_eq!(read_u32(&data, 4), Some(1));
    }

    #[test]
    fn file_name_sanitizer_keeps_readable_names() {
        assert_eq!(sanitize_file_stem("Cool: Hair / Set"), "Cool_ Hair _ Set");
    }
    fn synthetic_dbpf(type_ids: &[u32]) -> Vec<u8> {
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let path = std::env::temp_dir().join(format!(
            "veigas-sims3pack-fixture-{}-{nonce}.package",
            std::process::id()
        ));
        let resources = type_ids
            .iter()
            .enumerate()
            .map(|(index, type_id)| OwnedRawResource {
                type_id: *type_id,
                group: 0,
                instance: index as u64 + 1,
                raw: vec![1, 2, 3, 4],
                mem_size: 4,
                compressed: 0,
                unknown2: 0,
            })
            .collect::<Vec<_>>();
        write_owned_package_no_replace(&path, &resources, &BTreeMap::new()).unwrap();
        let bytes = fs::read(&path).unwrap();
        let _ = fs::remove_file(path);
        bytes
    }

    fn synthetic_sims3pack(
        dir: &Path,
        file_name: &str,
        root_type: &str,
        display_name: &str,
        files: &[(&str, &str, Vec<u8>)],
    ) -> PathBuf {
        let mut offset = 0usize;
        let mut packaged = String::new();
        for (name, content_type, payload) in files {
            packaged.push_str(&format!(
                "<PackagedFile><Name>{name}</Name><Length>{}</Length><Offset>{offset}</Offset><Guid>0x1234</Guid><ContentType>{content_type}</ContentType></PackagedFile>",
                payload.len()
            ));
            offset += payload.len();
        }
        let xml = format!(
            "<?xml version=\"1.0\" encoding=\"utf-8\"?><Sims3Package Type=\"{root_type}\" SubType=\"0x00000000\"><DisplayName>{display_name}</DisplayName>{packaged}</Sims3Package>"
        );
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&7u32.to_le_bytes());
        bytes.extend_from_slice(b"TS3Pack");
        bytes.extend_from_slice(&0x0101u16.to_le_bytes());
        bytes.extend_from_slice(&(xml.len() as u32).to_le_bytes());
        bytes.extend_from_slice(xml.as_bytes());
        for (_, _, payload) in files {
            bytes.extend_from_slice(payload);
        }
        let path = dir.join(file_name);
        fs::write(&path, bytes).unwrap();
        path
    }

    fn fixture_dir(label: &str) -> PathBuf {
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "veigas-sims3pack-{label}-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn world_sims3pack_converts_to_world_extension() {
        let dir = fixture_dir("world");
        let payload = synthetic_dbpf(&[TYPE_OBJD]);
        let source = synthetic_sims3pack(
            &dir,
            "Riverview.Sims3Pack",
            "world",
            "Riverview",
            &[("0xabcdef.package", "world", payload.clone())],
        );
        let inspection = inspect_one(&source, AppLanguage::En).unwrap();
        assert_eq!(inspection.package_type.as_deref(), Some("world"));
        assert_eq!(inspection.world_count, 1);
        assert_eq!(inspection.package_count, 0);
        assert_eq!(inspection.items[0].output_kind, "world");
        assert_eq!(inspection.items[0].proposed_file_name, "Riverview.world");

        let destination = dir.join("out");
        let result = convert_sims3packs(
            vec![source.to_string_lossy().to_string()],
            destination.to_string_lossy().to_string(),
            AppLanguage::En,
            false,
        )
        .unwrap();
        assert_eq!(result.converted, 1);
        assert_eq!(result.items[0].output_file_name, "Riverview.world");
        assert_eq!(fs::read(destination.join("Riverview.world")).unwrap(), payload);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn package_sims3pack_still_converts_to_package() {
        let dir = fixture_dir("package");
        let payload = synthetic_dbpf(&[TYPE_OBJD]);
        let source = synthetic_sims3pack(
            &dir,
            "Hair.Sims3Pack",
            "CasPart",
            "Cool Hair",
            &[("0xabcdef.package", "casPart", payload)],
        );
        let inspection = inspect_one(&source, AppLanguage::En).unwrap();
        assert_eq!(inspection.world_count, 0);
        assert_eq!(inspection.package_count, 1);
        assert_eq!(inspection.items[0].output_kind, "package");
        assert_eq!(inspection.items[0].proposed_file_name, "Cool Hair.package");
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn mixed_world_pack_keeps_world_separate_in_combined_mode() {
        let dir = fixture_dir("mixed");
        let world_payload = synthetic_dbpf(&[0x04A4_D951]);
        let package_payload = synthetic_dbpf(&[TYPE_OBJD]);
        let source = synthetic_sims3pack(
            &dir,
            "Mixed.Sims3Pack",
            "world",
            "Mixed World",
            &[
                ("0x1111.package", "world", world_payload.clone()),
                ("Companion.package", "object", package_payload.clone()),
            ],
        );
        let inspection = inspect_one(&source, AppLanguage::En).unwrap();
        assert_eq!(inspection.world_count, 1);
        assert_eq!(inspection.package_count, 1);
        assert_eq!(inspection.items[0].proposed_file_name, "Mixed World.world");
        assert_eq!(inspection.items[1].proposed_file_name, "Companion.package");

        let destination = dir.join("out");
        let result = convert_sims3packs(
            vec![source.to_string_lossy().to_string()],
            destination.to_string_lossy().to_string(),
            AppLanguage::En,
            true,
        )
        .unwrap();
        assert_eq!(result.converted, 2);
        assert_eq!(fs::read(destination.join("Mixed World.world")).unwrap(), world_payload);
        assert_eq!(fs::read(destination.join("Companion.package")).unwrap(), package_payload);
        let _ = fs::remove_dir_all(dir);
    }

    fn synthetic_variant_dbpf(title: &str, objd_instance: u64, unique_instance: u64) -> Vec<u8> {
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let path = std::env::temp_dir().join(format!(
            "veigas-sims3pack-variant-{}-{nonce}.package",
            std::process::id()
        ));
        let manifest = format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?><manifest><packagetitle>{title}</packagetitle><localizednames><localizedname language=\"en-US\">Ignite the Night Streetlight</localizedname></localizednames></manifest>"
        );
        let mut resources = vec![
            OwnedRawResource {
                type_id: TYPE_MANIFEST,
                group: 0,
                instance: 0,
                raw: manifest.into_bytes(),
                mem_size: 0,
                compressed: 0,
                unknown2: 0,
            },
            OwnedRawResource {
                type_id: TYPE_OBJD,
                group: 0,
                instance: objd_instance,
                raw: vec![9, 9, 9, 9],
                mem_size: 4,
                compressed: 0,
                unknown2: 0,
            },
            OwnedRawResource {
                type_id: 0x00B2_D882,
                group: 0,
                instance: unique_instance,
                raw: vec![7, 7, 7, 7],
                mem_size: 4,
                compressed: 0,
                unknown2: 0,
            },
        ];
        resources[0].mem_size = resources[0].raw.len() as u32;
        // Shared mesh/texture resources, identical in both variants.
        for instance in 10..14u64 {
            resources.push(OwnedRawResource {
                type_id: 0x00B2_D882,
                group: 0,
                instance,
                raw: vec![1, 2, 3, 4],
                mem_size: 4,
                compressed: 0,
                unknown2: 0,
            });
        }
        // _KEY names for meshes/materials must not block variant matching.
        let names = BTreeMap::from([
            (100u64, "lightingOutdoorStreet_DOT08mesh".to_string()),
            (101u64, "lightingOutdoorStreet_DOT08Pattern A".to_string()),
            (102u64, "glass".to_string()),
        ]);
        write_owned_package_no_replace(&path, &resources, &names).unwrap();
        let bytes = fs::read(&path).unwrap();
        let _ = fs::remove_file(path);
        bytes
    }

    #[test]
    fn object_variants_convert_together_in_one_package() {
        let dir = fixture_dir("variants");
        let base = synthetic_variant_dbpf("lightingOutdoorStreet_DOT08", 0xF5A00, 20);
        let community = synthetic_variant_dbpf("lightingOutdoorStreet_DOT08_01", 0xF59FC, 21);
        let source = synthetic_sims3pack(
            &dir,
            "AuroraSkies.Sims3Pack",
            "object",
            "Aurora Skies",
            &[
                ("0x1111.package", "object", base),
                ("0x2222.package", "object", community),
            ],
        );
        let destination = dir.join("out");
        let result = convert_sims3packs(
            vec![source.to_string_lossy().to_string()],
            destination.to_string_lossy().to_string(),
            AppLanguage::En,
            false,
        )
        .unwrap();
        assert_eq!(result.converted, 1);
        assert_eq!(
            result.items[0].output_file_name,
            "Ignite the Night Streetlight.package"
        );
        let merged = Package::load(Path::new(&result.items[0].output_path)).unwrap();
        let objd_instances: HashSet<u64> = merged
            .entries
            .iter()
            .filter(|entry| entry.type_id == TYPE_OBJD)
            .map(|entry| entry.instance)
            .collect();
        assert_eq!(objd_instances, HashSet::from([0xF5A00, 0xF59FC]));
        let _ = fs::remove_dir_all(dir);
    }

}
