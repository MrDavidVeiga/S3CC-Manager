//! Script Touchprint: read-only static analysis of TS3 script mods.
//!
//! Extracts the .NET assembly inside each S3SA resource, reads its ECMA-335
//! metadata and IL without ever loading or executing it, and records which
//! external (vanilla or third-party) types/members the mod touches and how.
//! Touchprints are cross-referenced through an inverted index so pairs of
//! script mods that interfere with the same class/method/interaction surface
//! as graded evidence, never as a definitive incompatibility verdict.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet, HashMap};

pub const ANALYZER_VERSION: u32 = 3;
const MAX_DLL_BYTES: usize = 64 * 1024 * 1024;
const MAX_TABLE_ROWS: u32 = 2_000_000;
/// Touch cap per package (and per assembly). Core mods redefine whole
/// vanilla assemblies, so this is generous; non-vanilla assemblies are
/// recorded first so their touches are never crowded out (see
/// build_touchprint).
const MAX_TOUCHES: usize = 60_000;
const MAX_IL_BYTES_PER_METHOD: usize = 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ScriptTouch {
    /// Normalized cross-reference key, e.g. "type:Sims3.Gameplay.Actors.Sim"
    /// or "member:Sims3...Sim::AddInteraction" or "logical:interaction:Name".
    pub target_key: String,
    /// Human-readable target (class, class::member or logical identity).
    pub target_label: String,
    /// defines_type | writes_static | reads_static | writes_field |
    /// calls_method | constructs | references_type | adds_interaction |
    /// removes_interaction | subscribes_event | defines_interaction |
    /// defines_logical | assembly_identity
    pub operation: String,
    pub source_assembly: String,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ScriptAssemblyIdentity {
    pub name: String,
    pub dll_sha256: String,
    pub defined_types: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ScriptTouchprint {
    pub analyzer_version: u32,
    pub file_sha256: String,
    pub assemblies: Vec<ScriptAssemblyIdentity>,
    pub touches: Vec<ScriptTouch>,
    pub parse_status: String, // ok | partial | unparseable
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptConflictEvidence {
    pub kind: String,
    pub score: u8,
    pub target: String,
    pub left_operation: String,
    pub right_operation: String,
    pub left_source: String,
    pub right_source: String,
    pub frequency: usize,
}

#[derive(Debug, Clone)]
pub struct ScriptPairResult {
    pub left_index: usize,
    pub right_index: usize,
    /// Risk score 0-100. Zero when `coexistence` is set: a same-family
    /// pair carries no risk score at all, only an informational note.
    pub score: u8,
    /// Same mod family (substantial shared library) with no strong
    /// identity collision: designed to coexist, reported as information
    /// only, never as possible interference.
    pub coexistence: bool,
    pub evidence: Vec<ScriptConflictEvidence>,
}

/// Extract the DLL from an S3SA payload. Two signed-prefix layouts exist:
///
/// * Version 1 (regular script mods): 71-byte prefix, block count at bytes
///   69-70 (little-endian), then 8 bytes per 512-byte block of DLL, then
///   the DLL itself.
/// * Version 2 (core mods, e.g. simler90's Gameplay Core Mod, ErrorTrap):
///   byte 0 is 2, followed by a u32 character count and that many UTF-16LE
///   version characters (e.g. "1.0.0.18"); the version-1 layout then
///   follows shifted by 4 + 2*count bytes, so the block count sits at
///   69 + 4 + 2*count and the DLL at 71 + 4 + 2*count + blocks*8.
///
/// A payload that is already a raw .NET DLL is accepted as a controlled
/// fallback. We never search for an arbitrary MZ inside the payload: the
/// DLL offset comes only from the parsed header, and for version 2 the
/// bytes at that offset must additionally parse as a PE image with a CLI
/// header and in-bounds metadata.
pub fn extract_s3sa_dll(payload: &[u8]) -> Option<Vec<u8>> {
    if payload.len() > MAX_DLL_BYTES + 2 * 1024 * 1024 {
        return None;
    }
    if payload.starts_with(b"MZ") {
        return Some(payload.to_vec());
    }
    if payload.len() < 71 {
        return None;
    }
    // Header base = offset where the 8-bytes-per-block table starts.
    let (header_base, validate_pe) = match payload[0] {
        0 | 1 => (71usize, false),
        2 => {
            let chars = u32le(payload, 1)? as usize;
            if chars == 0 || chars > 32 {
                return None;
            }
            // Version string: UTF-16LE digits and dots only.
            let version = payload.get(5..5 + chars * 2)?;
            for pair in version.chunks_exact(2) {
                let unit = u16::from_le_bytes([pair[0], pair[1]]);
                if !(unit == b'.' as u16 || (b'0' as u16..=b'9' as u16).contains(&unit)) {
                    return None;
                }
            }
            (71 + 4 + chars * 2, true)
        }
        _ => return None,
    };
    // AwesomeMod's version-2 header carries its own signature text in the
    // prefix and the block count sits 2 bytes before the offset computed
    // from the version string. Try the standard base first, then the
    // shifted one; either way the offset comes only from the parsed
    // header and the reconstructed bytes must validate as a PE/CLI image.
    //
    // The block table has one 8-byte entry per 512-byte DLL block; an
    // entry whose first u32 is 1 marks an omitted all-zero block (header
    // and tail padding in AwesomeMod), which is not stored in the
    // payload. Reconstruct by inserting zero blocks at marked positions.
    let candidates: &[usize] = if validate_pe {
        &[header_base, header_base - 2]
    } else {
        &[header_base]
    };
    for &base in candidates {
        if payload.len() < base {
            continue;
        }
        let blocks =
            u16::from_le_bytes([payload[base - 2], payload[base - 1]]) as usize;
        let table_end = base + blocks * 8;
        if blocks == 0 || payload.len() <= table_end {
            continue;
        }
        let stored = &payload[table_end..];
        let omitted = (0..blocks)
            .filter(|&i| u32le(payload, base + i * 8) == Some(1))
            .count();
        let stored_blocks = blocks - omitted;
        if stored.len() > stored_blocks * 512
            || stored.len() <= stored_blocks.saturating_sub(1) * 512
        {
            continue;
        }
        let mut dll = Vec::with_capacity(blocks * 512);
        let mut offset = 0usize;
        for i in 0..blocks {
            if u32le(payload, base + i * 8) == Some(1) {
                dll.extend_from_slice(&[0u8; 512]);
            } else {
                let end = (offset + 512).min(stored.len());
                dll.extend_from_slice(&stored[offset..end]);
                offset = end;
            }
        }
        if !dll.starts_with(b"MZ") {
            continue;
        }
        if validate_pe && PeImage::parse(&dll).is_none() {
            continue;
        }
        return Some(dll);
    }
    None
}

// ---------- minimal PE / CLI metadata reader ----------

fn u16le(b: &[u8], o: usize) -> Option<u16> {
    b.get(o..o + 2).map(|s| u16::from_le_bytes([s[0], s[1]]))
}
fn u32le(b: &[u8], o: usize) -> Option<u32> {
    b.get(o..o + 4)
        .map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}
fn u64le(b: &[u8], o: usize) -> Option<u64> {
    b.get(o..o + 8).map(|s| {
        u64::from_le_bytes([s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]])
    })
}

struct Section {
    virtual_address: u32,
    virtual_size: u32,
    raw_offset: u32,
    raw_size: u32,
}

struct PeImage<'a> {
    data: &'a [u8],
    sections: Vec<Section>,
    metadata_offset: usize,
    metadata_size: usize,
}

impl<'a> PeImage<'a> {
    fn parse(data: &'a [u8]) -> Option<Self> {
        if !data.starts_with(b"MZ") {
            return None;
        }
        let pe = u32le(data, 0x3c)? as usize;
        if data.get(pe..pe + 4)? != b"PE\0\0" {
            return None;
        }
        let section_count = u16le(data, pe + 6)? as usize;
        let opt_size = u16le(data, pe + 20)? as usize;
        let opt = pe + 24;
        let magic = u16le(data, opt)?;
        let dirs = opt + if magic == 0x20b { 112 } else { 96 };
        let cli_rva = u32le(data, dirs + 14 * 8)?;
        if cli_rva == 0 {
            return None;
        }
        let mut sections = Vec::new();
        let table = opt + opt_size;
        for i in 0..section_count.min(96) {
            let o = table + i * 40;
            sections.push(Section {
                virtual_size: u32le(data, o + 8)?,
                virtual_address: u32le(data, o + 12)?,
                raw_size: u32le(data, o + 16)?,
                raw_offset: u32le(data, o + 20)?,
            });
        }
        let image = PeImage {
            data,
            sections,
            metadata_offset: 0,
            metadata_size: 0,
        };
        let cli = image.rva_to_offset(cli_rva)?;
        let metadata_rva = u32le(data, cli + 8)?;
        let metadata_size = u32le(data, cli + 12)? as usize;
        let metadata_offset = image.rva_to_offset(metadata_rva)?;
        if metadata_offset + metadata_size > data.len() {
            return None;
        }
        Some(PeImage {
            metadata_offset,
            metadata_size,
            ..image
        })
    }

    fn rva_to_offset(&self, rva: u32) -> Option<usize> {
        for section in &self.sections {
            let span = section.virtual_size.max(section.raw_size);
            if rva >= section.virtual_address && rva < section.virtual_address + span {
                let offset = section.raw_offset + (rva - section.virtual_address);
                return (offset as usize <= self.data.len()).then_some(offset as usize);
            }
        }
        None
    }
}

#[derive(Clone, Copy)]
enum Col {
    U16,
    U32,
    Str,
    Blob,
    Guid,
    Idx(usize),
    Coded(&'static [usize], u32),
}

const TYPE_DEF_OR_REF: &[usize] = &[2, 1, 27];
const RESOLUTION_SCOPE: &[usize] = &[0, 26, 35, 1];
const MEMBER_REF_PARENT: &[usize] = &[2, 1, 26, 6, 27];
const HAS_CONSTANT: &[usize] = &[4, 8, 23];
const HAS_CUSTOM_ATTRIBUTE: &[usize] = &[
    6, 4, 1, 2, 8, 9, 10, 0, 14, 23, 20, 17, 26, 27, 32, 35, 38, 39, 40, 42, 44, 43,
];
const CUSTOM_ATTRIBUTE_TYPE: &[usize] = &[0, 0, 6, 10, 0];
const HAS_FIELD_MARSHAL: &[usize] = &[4, 8];
const HAS_DECL_SECURITY: &[usize] = &[2, 6, 32];
const HAS_SEMANTICS: &[usize] = &[20, 23];
const METHOD_DEF_OR_REF: &[usize] = &[6, 10];
const MEMBER_FORWARDED: &[usize] = &[4, 6];
const IMPLEMENTATION: &[usize] = &[38, 35, 39];
const TYPE_OR_METHOD_DEF: &[usize] = &[2, 6];

fn table_schema(table: usize) -> &'static [Col] {
    use Col::*;
    match table {
        0 => &[U16, Str, Guid, Guid, Guid],
        1 => &[Coded(RESOLUTION_SCOPE, 2), Str, Str],
        2 => &[
            U32,
            Str,
            Str,
            Coded(TYPE_DEF_OR_REF, 2),
            Idx(4),
            Idx(6),
        ],
        3 => &[Idx(4)],
        4 => &[U16, Str, Blob],
        5 => &[Idx(6)],
        6 => &[U32, U16, U16, Str, Blob, Idx(8)],
        7 => &[Idx(8)],
        8 => &[U16, U16, Str],
        9 => &[Idx(2), Coded(TYPE_DEF_OR_REF, 2)],
        10 => &[Coded(MEMBER_REF_PARENT, 3), Str, Blob],
        11 => &[U16, Coded(HAS_CONSTANT, 2), Blob],
        12 => &[
            Coded(HAS_CUSTOM_ATTRIBUTE, 5),
            Coded(CUSTOM_ATTRIBUTE_TYPE, 3),
            Blob,
        ],
        13 => &[Coded(HAS_FIELD_MARSHAL, 1), Blob],
        14 => &[U16, Coded(HAS_DECL_SECURITY, 2), Blob],
        15 => &[U16, U32, Idx(2)],
        16 => &[U32, Idx(4)],
        17 => &[Blob],
        18 => &[Idx(2), Idx(20)],
        19 => &[Idx(20)],
        20 => &[U16, Str, Coded(TYPE_DEF_OR_REF, 2)],
        21 => &[Idx(2), Idx(23)],
        22 => &[Idx(23)],
        23 => &[U16, Str, Blob],
        24 => &[U16, Idx(6), Coded(HAS_SEMANTICS, 1)],
        25 => &[
            Idx(2),
            Coded(METHOD_DEF_OR_REF, 1),
            Coded(METHOD_DEF_OR_REF, 1),
        ],
        26 => &[Str],
        27 => &[Blob],
        28 => &[U16, Coded(MEMBER_FORWARDED, 1), Str, Idx(26)],
        29 => &[U32, Idx(4)],
        30 => &[U32, U32],
        31 => &[U32],
        32 => &[U32, U16, U16, U16, U16, U32, Blob, Str, Str],
        33 => &[U32],
        34 => &[U32, U32, U32],
        35 => &[U16, U16, U16, U16, U32, Blob, Str, Str, Blob],
        36 => &[U32, Idx(35)],
        37 => &[U32, U32, U32, Idx(35)],
        38 => &[U32, Str, Blob],
        39 => &[U32, U32, Str, Str, Coded(IMPLEMENTATION, 2)],
        40 => &[U32, U32, Str, Coded(IMPLEMENTATION, 2)],
        41 => &[Idx(2), Idx(2)],
        42 => &[U16, U16, Coded(TYPE_OR_METHOD_DEF, 1), Str],
        43 => &[Coded(METHOD_DEF_OR_REF, 1), Blob],
        44 => &[Idx(42), Coded(TYPE_DEF_OR_REF, 2)],
        _ => &[],
    }
}

struct Metadata<'a> {
    data: &'a [u8],
    strings: (usize, usize),
    blobs: (usize, usize),
    heap_sizes: u8,
    rows: [u32; 45],
    table_offsets: [usize; 45],
    row_sizes: [usize; 45],
}

impl<'a> Metadata<'a> {
    fn parse(image: &PeImage<'a>) -> Option<Self> {
        let base = image.metadata_offset;
        let data = image.data;
        if data.get(base..base + 4)? != b"BSJB" {
            return None;
        }
        let version_len = u32le(data, base + 12)? as usize;
        let mut cursor = base + 16 + version_len;
        cursor += 2; // flags
        let stream_count = u16le(data, cursor)? as usize;
        cursor += 2;
        let mut tables_stream = None;
        let mut strings = (0, 0);
        let mut blobs = (0, 0);
        for _ in 0..stream_count.min(32) {
            let offset = u32le(data, cursor)? as usize;
            let size = u32le(data, cursor + 4)? as usize;
            cursor += 8;
            let name_start = cursor;
            while *data.get(cursor)? != 0 {
                cursor += 1;
                if cursor - name_start > 64 {
                    return None;
                }
            }
            let name = std::str::from_utf8(&data[name_start..cursor]).ok()?;
            cursor += 1;
            cursor = (cursor + 3) & !3;
            let absolute = base + offset;
            if absolute + size > base + image.metadata_size {
                return None;
            }
            match name {
                "#~" | "#-" => tables_stream = Some((absolute, size)),
                "#Strings" => strings = (absolute, size),
                "#Blob" => blobs = (absolute, size),
                _ => {}
            }
        }
        let (tables_offset, _) = tables_stream?;
        let heap_sizes = *data.get(tables_offset + 6)?;
        let valid = u64le(data, tables_offset + 8)?;
        let mut rows = [0u32; 45];
        let mut cursor = tables_offset + 24;
        for table in 0..45 {
            if valid & (1u64 << table) != 0 {
                rows[table] = u32le(data, cursor)?;
                if rows[table] > MAX_TABLE_ROWS {
                    return None;
                }
                cursor += 4;
            }
        }
        let mut meta = Metadata {
            data,
            strings,
            blobs,
            heap_sizes,
            rows,
            table_offsets: [0; 45],
            row_sizes: [0; 45],
        };
        for table in 0..45 {
            meta.row_sizes[table] = table_schema(table)
                .iter()
                .map(|col| meta.col_size(*col))
                .sum();
            meta.table_offsets[table] = cursor;
            cursor += meta.row_sizes[table] * rows[table] as usize;
        }
        Some(meta)
    }

    fn index_size(&self, table: usize) -> usize {
        if self.rows[table] < 65536 {
            2
        } else {
            4
        }
    }

    fn col_size(&self, col: Col) -> usize {
        match col {
            Col::U16 => 2,
            Col::U32 => 4,
            Col::Str => {
                if self.heap_sizes & 0x01 != 0 {
                    4
                } else {
                    2
                }
            }
            Col::Guid => {
                if self.heap_sizes & 0x02 != 0 {
                    4
                } else {
                    2
                }
            }
            Col::Blob => {
                if self.heap_sizes & 0x04 != 0 {
                    4
                } else {
                    2
                }
            }
            Col::Idx(table) => self.index_size(table),
            Col::Coded(tables, bits) => {
                let max_rows = tables.iter().map(|t| self.rows[*t]).max().unwrap_or(0);
                if max_rows < (1u32 << (16 - bits)) {
                    2
                } else {
                    4
                }
            }
        }
    }

    /// Raw column values of a 1-based row.
    fn row(&self, table: usize, row: u32) -> Option<Vec<u32>> {
        if row == 0 || row > self.rows[table] {
            return None;
        }
        let mut cursor =
            self.table_offsets[table] + (row as usize - 1) * self.row_sizes[table];
        let mut values = Vec::new();
        for col in table_schema(table) {
            let size = self.col_size(*col);
            let value = match size {
                2 => u16le(self.data, cursor)? as u32,
                4 => u32le(self.data, cursor)?,
                _ => return None,
            };
            values.push(value);
            cursor += size;
        }
        Some(values)
    }

    fn string(&self, offset: u32) -> String {
        let (base, size) = self.strings;
        if offset as usize >= size {
            return String::new();
        }
        let start = base + offset as usize;
        let end_limit = base + size;
        let mut end = start;
        while end < end_limit && self.data[end] != 0 && end - start < 4096 {
            end += 1;
        }
        String::from_utf8_lossy(&self.data[start..end]).into_owned()
    }

    fn blob(&self, offset: u32) -> &[u8] {
        let (base, size) = self.blobs;
        if offset as usize >= size {
            return &[];
        }
        let start = base + offset as usize;
        let first = self.data[start];
        let (len, header) = if first & 0x80 == 0 {
            (first as usize, 1)
        } else if first & 0xC0 == 0x80 {
            ((((first & 0x3F) as usize) << 8) | self.data.get(start + 1).copied().unwrap_or(0) as usize, 2)
        } else {
            let v = u32le(self.data, start).unwrap_or(0);
            ((v & 0x1FFF_FFFF) as usize, 4)
        };
        let from = start + header;
        let to = (from + len).min(base + size);
        if from > to {
            &[]
        } else {
            &self.data[from..to]
        }
    }
}

fn coded(value: u32, bits: u32) -> (usize, u32) {
    ((value & ((1 << bits) - 1)) as usize, value >> bits)
}

fn full_type_name(namespace: &str, name: &str) -> String {
    if namespace.is_empty() {
        name.to_string()
    } else {
        format!("{namespace}.{name}")
    }
}

struct AssemblyInfo {
    identity: ScriptAssemblyIdentity,
    touches: Vec<ScriptTouch>,
}

fn analyze_dll(dll: &[u8]) -> Option<AssemblyInfo> {
    let image = PeImage::parse(dll)?;
    let meta = Metadata::parse(&image)?;

    let assembly_name = meta
        .row(32, 1)
        .map(|row| meta.string(row[7]))
        .unwrap_or_default();

    // AssemblyRef names (1-based).
    let mut assembly_refs: Vec<String> = vec![String::new()];
    for row in 1..=meta.rows[35] {
        let values = meta.row(35, row)?;
        assembly_refs.push(meta.string(values[6]));
    }

    // TypeRef full names + origin assembly.
    let mut type_refs: Vec<(String, String)> = vec![(String::new(), String::new())];
    for row in 1..=meta.rows[1] {
        let values = meta.row(1, row)?;
        let (tag, scope_row) = coded(values[0], 2);
        let origin = match tag {
            2 => assembly_refs
                .get(scope_row as usize)
                .cloned()
                .unwrap_or_default(),
            3 => type_refs
                .get(scope_row as usize)
                .map(|(name, _)| name.clone())
                .unwrap_or_default(),
            _ => String::new(),
        };
        let name = full_type_name(&meta.string(values[2]), &meta.string(values[1]));
        let full = if tag == 3 && !origin.is_empty() {
            format!("{origin}+{name}")
        } else {
            name
        };
        type_refs.push((full, origin));
    }

    // TypeDef names, base types, method ranges.
    let mut type_defs: Vec<String> = vec![String::new()];
    let mut type_bases: Vec<String> = vec![String::new()];
    let mut method_lists: Vec<u32> = vec![0];
    for row in 1..=meta.rows[2] {
        let values = meta.row(2, row)?;
        type_defs.push(full_type_name(
            &meta.string(values[2]),
            &meta.string(values[1]),
        ));
        let (tag, base_row) = coded(values[3], 2);
        let base = match tag {
            0 => type_defs.get(base_row as usize).cloned().unwrap_or_default(),
            1 => type_refs
                .get(base_row as usize)
                .map(|(name, _)| name.clone())
                .unwrap_or_default(),
            _ => String::new(),
        };
        type_bases.push(base);
        method_lists.push(values[5]);
    }
    // Nested class display names: Outer+Inner.
    for row in 1..=meta.rows[41] {
        if let Some(values) = meta.row(41, row) {
            let (nested, enclosing) = (values[0] as usize, values[1] as usize);
            if let (Some(inner), Some(outer)) = (
                type_defs.get(nested).cloned(),
                type_defs.get(enclosing).cloned(),
            ) {
                if !inner.is_empty() && !outer.is_empty() {
                    let simple = inner.rsplit('.').next().unwrap_or(&inner).to_string();
                    type_defs[nested] = format!("{outer}+{simple}");
                }
            }
        }
    }

    let defined: BTreeSet<String> = type_defs.iter().skip(1).cloned().collect();
    let resolve_type = |tag: usize, row: u32| -> Option<(String, bool)> {
        // (full name, is external)
        match tag {
            0 => type_defs
                .get(row as usize)
                .filter(|name| !name.is_empty())
                .map(|name| (name.clone(), false)),
            1 => type_refs
                .get(row as usize)
                .filter(|(name, _)| !name.is_empty())
                .map(|(name, origin)| {
                    let external = !origin.eq_ignore_ascii_case(&assembly_name)
                        && !defined.contains(name);
                    (name.clone(), external)
                }),
            _ => None,
        }
    };

    let mut touches: Vec<ScriptTouch> = Vec::new();
    let push = |touches: &mut Vec<ScriptTouch>, touch: ScriptTouch| {
        if touches.len() < MAX_TOUCHES {
            touches.push(touch);
        }
    };

    // Identity touches: assembly name and every defined type.
    if !assembly_name.is_empty() {
        push(
            &mut touches,
            ScriptTouch {
                target_key: format!("assembly:{}", assembly_name.to_ascii_lowercase()),
                target_label: assembly_name.clone(),
                operation: "assembly_identity".into(),
                source_assembly: assembly_name.clone(),
                source: assembly_name.clone(),
            },
        );
    }
    for (index, name) in type_defs.iter().enumerate().skip(1) {
        if name.is_empty() || name.contains('<') {
            continue;
        }
        push(
            &mut touches,
            ScriptTouch {
                target_key: format!("defined:{name}"),
                target_label: name.clone(),
                operation: "defines_type".into(),
                source_assembly: assembly_name.clone(),
                source: name.clone(),
            },
        );
        // Interaction definitions: a defined type inheriting from a vanilla
        // interaction class. Two mods defining against the same specific
        // interaction base is the "same interaction substituted" signal.
        let base = &type_bases[index];
        if base.starts_with("Sims3.") && base.contains("Interaction") {
            push(
                &mut touches,
                ScriptTouch {
                    target_key: format!("interaction-def:{base}"),
                    target_label: base.clone(),
                    operation: "defines_interaction".into(),
                    source_assembly: assembly_name.clone(),
                    source: name.clone(),
                },
            );
        }
        // Inheriting a vanilla type at all is a same-class touch.
        if base.starts_with("Sims3.") {
            push(
                &mut touches,
                ScriptTouch {
                    target_key: format!("type:{base}"),
                    target_label: base.clone(),
                    operation: "references_type".into(),
                    source_assembly: assembly_name.clone(),
                    source: name.clone(),
                },
            );
        }
    }

    // MemberRef resolution cache: row -> (declaring type, member name, external)
    let member_ref = |row: u32| -> Option<(String, String, bool)> {
        let values = meta.row(10, row)?;
        let (tag, parent_row) = coded(values[0], 3);
        let (declaring, external) = match tag {
            0 => (
                type_defs.get(parent_row as usize)?.clone(),
                false,
            ),
            1 => {
                let (name, origin) = type_refs.get(parent_row as usize)?;
                (
                    name.clone(),
                    !origin.eq_ignore_ascii_case(&assembly_name) && !defined.contains(name),
                )
            }
            _ => return None,
        };
        if declaring.is_empty() {
            return None;
        }
        Some((declaring, meta.string(values[1]), external))
    };

    // MethodDef names + owner type.
    let total_methods = meta.rows[6];
    let mut method_owner: Vec<String> = vec![String::new(); total_methods as usize + 2];
    for index in 1..type_defs.len() {
        let start = method_lists[index];
        let end = if index + 1 < method_lists.len() {
            method_lists[index + 1]
        } else {
            total_methods + 1
        };
        for method in start..end.min(total_methods + 1) {
            if (method as usize) < method_owner.len() {
                method_owner[method as usize] = type_defs[index].clone();
            }
        }
    }

    for row in 1..=total_methods {
        let values = match meta.row(6, row) {
            Some(values) => values,
            None => continue,
        };
        let rva = values[0];
        if rva == 0 {
            continue;
        }
        let method_name = meta.string(values[3]);
        let owner = method_owner
            .get(row as usize)
            .cloned()
            .unwrap_or_default();
        let source = if owner.is_empty() {
            method_name.clone()
        } else {
            format!("{owner}.{method_name}")
        };
        let offset = match image.rva_to_offset(rva) {
            Some(offset) => offset,
            None => continue,
        };
        let first = match dll.get(offset) {
            Some(byte) => *byte,
            None => continue,
        };
        let (code_size, header_size) = if first & 0x03 == 0x02 {
            ((first >> 2) as usize, 1usize)
        } else if first & 0x03 == 0x03 {
            let flags = u16le(dll, offset).unwrap_or(0);
            let header_dwords = (flags >> 12) as usize;
            let size = u32le(dll, offset + 4).unwrap_or(0) as usize;
            (size, header_dwords.max(3) * 4)
        } else {
            continue;
        };
        if code_size > MAX_IL_BYTES_PER_METHOD {
            continue;
        }
        let code_start = offset + header_size;
        let code = match dll.get(code_start..code_start + code_size) {
            Some(code) => code,
            None => continue,
        };
        scan_il(code, &mut |opcode, token| {
            let table = (token >> 24) as usize;
            let token_row = token & 0x00FF_FFFF;
            match opcode {
                Op::Call | Op::CallVirt | Op::NewObj => {
                    if table != 10 {
                        return; // own MethodDef / MethodSpec: not external
                    }
                    let Some((declaring, member, external)) = member_ref(token_row) else {
                        return;
                    };
                    if !external {
                        return;
                    }
                    let operation = if member.contains("RemoveInteraction")
                        || member.contains("RemoveAllInteractions")
                    {
                        "removes_interaction"
                    } else if member.contains("AddInteraction") {
                        "adds_interaction"
                    } else if member.starts_with("add_") {
                        "subscribes_event"
                    } else if opcode == Op::NewObj {
                        "constructs"
                    } else {
                        "calls_method"
                    };
                    let (key, label) = if operation == "adds_interaction"
                        || operation == "removes_interaction"
                    {
                        (
                            format!("interaction:{declaring}"),
                            declaring.clone(),
                        )
                    } else {
                        (
                            format!("member:{declaring}::{member}"),
                            format!("{declaring}::{member}"),
                        )
                    };
                    push(
                        &mut touches,
                        ScriptTouch {
                            target_key: key,
                            target_label: label,
                            operation: operation.into(),
                            source_assembly: assembly_name.clone(),
                            source: source.clone(),
                        },
                    );
                    push(
                        &mut touches,
                        ScriptTouch {
                            target_key: format!("type:{declaring}"),
                            target_label: declaring,
                            operation: "references_type".into(),
                            source_assembly: assembly_name.clone(),
                            source: source.clone(),
                        },
                    );
                }
                Op::LoadStaticField | Op::StoreStaticField | Op::LoadField
                | Op::StoreField => {
                    if table != 10 {
                        return;
                    }
                    let Some((declaring, member, external)) = member_ref(token_row) else {
                        return;
                    };
                    if !external {
                        return;
                    }
                    let operation = match opcode {
                        Op::StoreStaticField => "writes_static",
                        Op::LoadStaticField => "reads_static",
                        Op::StoreField => "writes_field",
                        _ => "reads_field",
                    };
                    push(
                        &mut touches,
                        ScriptTouch {
                            target_key: format!("member:{declaring}::{member}"),
                            target_label: format!("{declaring}::{member}"),
                            operation: operation.into(),
                            source_assembly: assembly_name.clone(),
                            source: source.clone(),
                        },
                    );
                    push(
                        &mut touches,
                        ScriptTouch {
                            target_key: format!("type:{declaring}"),
                            target_label: declaring,
                            operation: "references_type".into(),
                            source_assembly: assembly_name.clone(),
                            source: source.clone(),
                        },
                    );
                }
                Op::TypeToken => {
                    let tag = match table {
                        2 => 0,
                        1 => 1,
                        _ => return,
                    };
                    if let Some((name, external)) = resolve_type(tag, token_row) {
                        if external {
                            push(
                                &mut touches,
                                ScriptTouch {
                                    target_key: format!("type:{name}"),
                                    target_label: name,
                                    operation: "references_type".into(),
                                    source_assembly: assembly_name.clone(),
                                    source: source.clone(),
                                },
                            );
                        }
                    }
                }
                Op::Other => {}
            }
        });
    }

    // Deduplicate by target + operation, keeping first provenance.
    let mut seen = BTreeSet::new();
    touches.retain(|touch| {
        seen.insert((touch.target_key.clone(), touch.operation.clone()))
    });

    Some(AssemblyInfo {
        identity: ScriptAssemblyIdentity {
            name: assembly_name,
            dll_sha256: format!("{:x}", Sha256::digest(dll)),
            defined_types: defined.into_iter().collect(),
        },
        touches,
    })
}

#[derive(Clone, Copy, PartialEq)]
enum Op {
    Call,
    CallVirt,
    NewObj,
    LoadField,
    StoreField,
    LoadStaticField,
    StoreStaticField,
    TypeToken,
    Other,
}

/// Operand byte length for a one-byte opcode (excluding the opcode itself).
fn operand_len(op: u8) -> Option<usize> {
    Some(match op {
        0x00..=0x0D => 0,
        0x0E..=0x13 => 1,       // short var / short int
        0x14..=0x1E => 0,
        0x1F => 1,              // ldc.i4.s
        0x20 => 4,              // ldc.i4
        0x21 => 8,              // ldc.i8
        0x22 => 4,              // ldc.r4
        0x23 => 8,              // ldc.r8
        0x24..=0x26 => 0,
        0x27..=0x29 => 4,       // jmp / call / calli
        0x2A => 0,              // ret
        0x2B..=0x37 => 1,       // short branches
        0x38..=0x44 => 4,       // long branches
        0x45 => return None,    // switch: variable, handled by caller
        0x46..=0x6E => 0,
        0x6F => 4,              // callvirt
        0x70 | 0x71 => 4,       // cpobj / ldobj
        0x72 => 4,              // ldstr
        0x73 => 4,              // newobj
        0x74 | 0x75 => 4,       // castclass / isinst
        0x76 => 0,
        0x79 => 4,              // unbox
        0x7A => 0,
        0x7B..=0x81 => 4,       // field ops
        0x82..=0x8B => 0,
        0x8C => 4,              // box
        0x8D => 4,              // newarr
        0x8E => 0,
        0x8F => 4,              // ldelema
        0x90..=0xA2 => 0,
        0xA3 => 4,              // stelem
        0xA4..=0xB3 => 0,
        0xB4 => 4,              // unbox.any
        0xB5..=0xC1 => 0,
        0xC2 => 4,              // refanyval
        0xC3 => 0,
        0xC6 => 4,              // mkrefany
        0xD0 => 4,              // ldtoken
        0xD1..=0xDC => 0,
        0xDD => 4,              // leave
        0xDE => 1,              // leave.s
        0xDF..=0xE0 => 0,
        0xE1 => 4,
        _ => return None,
    })
}

fn scan_il(code: &[u8], emit: &mut dyn FnMut(Op, u32)) {
    let mut i = 0usize;
    while i < code.len() {
        let op = code[i];
        i += 1;
        if op == 0xFE {
            let Some(&second) = code.get(i) else { break };
            i += 1;
            // Two-byte opcodes: only a few carry tokens we care about.
            let (kind, len) = match second {
                0x06 => (Op::CallVirt, 4), // ldftn is 0x06? no: ldftn=FE06 token
                0x07 => (Op::Other, 4),    // ldvirtftn
                0x09 => (Op::Other, 2),    // ldarg
                0x0A => (Op::Other, 2),    // ldarga
                0x0B => (Op::Other, 2),    // starg
                0x0C => (Op::Other, 2),    // ldloc
                0x0D => (Op::Other, 2),    // ldloca
                0x0E => (Op::Other, 2),    // stloc
                0x15 => (Op::Other, 4),    // initobj
                0x16 => (Op::Other, 4),    // constrained.
                0x1C => (Op::Other, 4),    // sizeof
                _ => (Op::Other, 0),
            };
            let _ = kind;
            i += len;
            continue;
        }
        if op == 0x45 {
            // switch: u32 count + count * i32
            let Some(count) = u32le(code, i) else { break };
            i += 4 + (count as usize).saturating_mul(4);
            continue;
        }
        let Some(len) = operand_len(op) else { break };
        let token = if len == 4 {
            u32le(code, i).unwrap_or(0)
        } else {
            0
        };
        let kind = match op {
            0x28 => Op::Call,
            0x6F => Op::CallVirt,
            0x73 => Op::NewObj,
            0x7B => Op::LoadField,
            0x7C => Op::LoadField, // ldflda: address of field, counts as touch
            0x7D => Op::StoreField,
            0x7E => Op::LoadStaticField,
            0x7F => Op::LoadStaticField, // ldsflda
            0x80 => Op::StoreStaticField,
            0x74 | 0x75 | 0x79 | 0x8C | 0x8D | 0xB4 | 0xD0 => Op::TypeToken,
            _ => Op::Other,
        };
        if kind != Op::Other && len == 4 {
            emit(kind, token);
        }
        i += len;
    }
}

/// Logical identities declared in XML/ITUN resources of a script package:
/// interaction/buff names and instantiator/boot classes. Conservative:
/// only explicit name/class declarations, never free text.
pub fn logical_touches_from_xml(text: &str, source: &str) -> Vec<ScriptTouch> {
    let mut touches = Vec::new();
    let lower = text.to_ascii_lowercase();
    for (tag, kind) in [
        ("<interaction", "interaction"),
        ("<buff", "buff"),
        ("<itun", "interaction"),
    ] {
        let mut search_from = 0usize;
        while let Some(found) = lower[search_from..].find(tag) {
            let start = search_from + found;
            let end = lower[start..]
                .find('>')
                .map(|offset| start + offset)
                .unwrap_or(lower.len());
            let element = &text[start..end];
            if let Some(name) = attribute_value(element, "name") {
                if !name.is_empty() && name.len() < 200 {
                    touches.push(ScriptTouch {
                        target_key: format!("logical:{kind}:{}", name.to_ascii_lowercase()),
                        target_label: name,
                        operation: "defines_logical".into(),
                        source_assembly: String::new(),
                        source: source.to_string(),
                    });
                }
            }
            search_from = end;
            if touches.len() > 512 {
                return touches;
            }
        }
    }
    // Instantiator / boot class declarations.
    for marker in ["instantiator", "fullclassname", "class=\""] {
        let mut search_from = 0usize;
        while let Some(found) = lower[search_from..].find(marker) {
            let start = search_from + found;
            let window_end = (start + 300).min(text.len());
            let window = &text[start..window_end];
            for token in window.split(|c: char| !(c.is_ascii_alphanumeric() || c == '.' || c == '_')) {
                let parts: Vec<&str> = token.split('.').collect();
                if parts.len() >= 3
                    && parts.iter().all(|part| {
                        !part.is_empty()
                            && part
                                .chars()
                                .next()
                                .map(|c| c.is_ascii_alphabetic() || c == '_')
                                .unwrap_or(false)
                    })
                {
                    touches.push(ScriptTouch {
                        target_key: format!("logical:boot:{}", token.to_ascii_lowercase()),
                        target_label: token.to_string(),
                        operation: "defines_logical".into(),
                        source_assembly: String::new(),
                        source: source.to_string(),
                    });
                    break;
                }
            }
            search_from = start + marker.len();
            if touches.len() > 512 {
                return touches;
            }
        }
    }
    touches
}

fn attribute_value(element: &str, attribute: &str) -> Option<String> {
    let lower = element.to_ascii_lowercase();
    let needle = format!("{attribute}=\"");
    let start = lower.find(&needle)? + needle.len();
    let end = element[start..].find('"')? + start;
    Some(element[start..end].trim().to_string())
}


/// A redefined vanilla (core-mod) assembly: recognized by name
/// (Sims3*, ScriptCore) or by content — most of the types it defines are
/// Sims3.* types, whatever the assembly is called (XCAS ships its core
/// assembly named "UI", full of Sims3.UI.* types).
fn is_redefined_vanilla_assembly(identity: &ScriptAssemblyIdentity) -> bool {
    let name = identity.name.to_ascii_lowercase();
    if name.starts_with("sims3") || name.eq_ignore_ascii_case("ScriptCore") {
        return true;
    }
    let total = identity.defined_types.len();
    // Content detection needs a whole vanilla assembly's worth of types:
    // regular mods often define their types inside a Sims3.* namespace
    // (e.g. Prism modules under Sims3...VeigaSims.*) without replacing
    // any vanilla assembly. XCAS's "UI" core assembly defines 1,837
    // Sims3.UI.* types; Prism modules define a few hundred at most.
    if total < 1000 {
        return false;
    }
    let vanilla = identity
        .defined_types
        .iter()
        .filter(|t| t.starts_with("Sims3."))
        .count();
    vanilla * 2 > total
}

/// Build the touchprint for one package from its S3SA payloads and XML/ITUN
/// texts. Pure function of the inputs; caching lives in the caller.
pub fn build_touchprint(
    file_sha256: &str,
    s3sa_payloads: &[Vec<u8>],
    xml_texts: &[(String, String)],
) -> ScriptTouchprint {
    let mut print = ScriptTouchprint {
        analyzer_version: ANALYZER_VERSION,
        file_sha256: file_sha256.to_string(),
        parse_status: "ok".into(),
        ..ScriptTouchprint::default()
    };
    let mut failures = 0usize;
    let mut infos: Vec<AssemblyInfo> = Vec::new();
    for payload in s3sa_payloads {
        match extract_s3sa_dll(payload).and_then(|dll| analyze_dll(&dll)) {
            Some(info) => infos.push(info),
            None => failures += 1,
        }
    }
    // Core mods bundle their own small assembly (e.g. simler90Extras) with
    // redefined vanilla assemblies (Sims3GameplaySystems/Objects) whose
    // tens of thousands of touches would otherwise crowd the cap and win
    // source attribution in dedup. Record non-vanilla assemblies first.
    infos.sort_by_key(|info| is_redefined_vanilla_assembly(&info.identity));
    for mut info in infos {
        if is_redefined_vanilla_assembly(&info.identity) {
            // A redefined vanilla assembly is mostly EA code: its calls,
            // field writes and interaction removals are vanilla behavior,
            // not mod interference, and would flag a core mod against
            // nearly every script mod. Keep only identity evidence: the
            // assembly name and the types it defines (which is what
            // collides with another core mod redefining the same types).
            info.touches.retain(|touch| {
                matches!(
                    touch.operation.as_str(),
                    "assembly_identity" | "defines_type"
                )
            });
        }
        print.assemblies.push(info.identity);
        print.touches.extend(info.touches);
    }
    for (source, text) in xml_texts {
        print.touches.extend(logical_touches_from_xml(text, source));
    }
    if failures > 0 {
        print.warnings.push(format!(
            "{failures} script resource(s) could not be analyzed statically"
        ));
        print.parse_status = if print.assemblies.is_empty() {
            "unparseable".into()
        } else {
            "partial".into()
        };
    }
    let mut seen = BTreeSet::new();
    print.touches.retain(|touch| {
        seen.insert((touch.target_key.clone(), touch.operation.clone()))
    });
    print.touches.truncate(MAX_TOUCHES);
    print
}

fn evidence_for_pair(
    left: &ScriptTouch,
    right: &ScriptTouch,
    target_key: &str,
) -> Option<(&'static str, u8)> {
    let pair = (left.operation.as_str(), right.operation.as_str());
    let both = |op: &str| pair == (op, op);
    let either = |a: &str, b: &str| pair == (a, b) || pair == (b, a);
    if both("defines_type") {
        // Same full type name in two differently-named assemblies is a
        // shared library compiled into both (NRaas.CommonSpace inside
        // MasterController and Overwatch): distinct runtime identities,
        // designed to coexist. It is only a collision when the type is a
        // vanilla Sims3.* type (core mods redefining EA types) or both
        // definitions live in the same-named assembly.
        if target_key.starts_with("defined:Sims3.")
            || left
                .source_assembly
                .eq_ignore_ascii_case(&right.source_assembly)
        {
            return Some(("same_defined_type", 100));
        }
        return Some(("shared_defined_type", 35));
    }
    if both("assembly_identity") {
        return Some(("same_assembly", 95));
    }
    if both("defines_logical") {
        return Some(("same_logical_identity", 85));
    }
    if both("writes_static") {
        return Some(("shared_static_write", 90));
    }
    if either("removes_interaction", "adds_interaction") {
        return Some(("interaction_removed_added", 80));
    }
    if both("removes_interaction") {
        return Some(("interaction_both_removed", 75));
    }
    if both("defines_interaction") {
        return Some(("same_interaction_definition", 75));
    }
    if either("writes_static", "reads_static") {
        return Some(("static_write_read", 45));
    }
    if both("writes_field") && target_key.starts_with("member:Sims3.") {
        return Some(("shared_field_write", 55));
    }
    if both("calls_method") || both("constructs") || either("calls_method", "constructs") {
        // Calling the same vanilla method is normal coexistence; it is a
        // medium signal only for specific Sims3 methods, weak for accessors
        // and constructors, and noise for framework (System.*) targets.
        if !target_key.starts_with("member:Sims3.") {
            return None;
        }
        let member = target_key.rsplit("::").next().unwrap_or("");
        let weak = member.starts_with("get_")
            || member.starts_with("set_")
            || member.starts_with("op_")
            || member == ".ctor";
        return Some(("same_method_touched", if weak { 15 } else { 35 }));
    }
    if both("subscribes_event") {
        return Some(("same_event", 20));
    }
    if target_key.starts_with("type:Sims3.") {
        // Merely touching the same vanilla class: weak, rarity-gated later.
        return Some(("same_class_touched", 35));
    }
    None
}

/// Cross-reference touchprints (package_index, print) through an inverted
/// index. Identical DLLs (same assembly name and hash) are shared content,
/// not a collision. Weak evidence on ubiquitous targets is suppressed.
pub fn cross_reference(
    prints: &[(usize, &ScriptTouchprint)],
) -> Vec<ScriptPairResult> {
    // Inverted index: target -> (package position, touch)
    let mut index: HashMap<&str, Vec<(usize, &ScriptTouch)>> = HashMap::new();
    for (position, (_, print)) in prints.iter().enumerate() {
        for touch in &print.touches {
            index
                .entry(touch.target_key.as_str())
                .or_default()
                .push((position, touch));
        }
    }
    let script_count = prints.len().max(1);
    let common_limit = (script_count / 4).max(6);
    // Defined types per package, to recognize shared-library code compiled
    // into both assemblies (identical source type + method on both sides).
    let defined_sets: Vec<BTreeSet<&str>> = prints
        .iter()
        .map(|(_, print)| {
            print
                .assemblies
                .iter()
                .flat_map(|asm| asm.defined_types.iter().map(|name| name.as_str()))
                .collect()
        })
        .collect();

    // Same-family coexistence: two packages that compile a substantial
    // shared library into both assemblies (e.g. NRaas.CommonSpace inside
    // MasterController and Overwatch: ~195 shared defined types) are one
    // codebase family designed to coexist. Generalized heuristic, no
    // hardcoded mod names: at least 10 shared non-vanilla defined types
    // and at least 10% of the smaller package's defined types. Such a
    // pair is not a possible incompatibility at all: it leaves the risk
    // list and becomes an informational coexistence note with its
    // evidence still visible, carrying no risk score. The only
    // exception is a strong identity signal (same vanilla type, same
    // assembly name with different code, same declared logical
    // identity): that stays an alert, family or not. Evidence caps
    // below only matter for ordering and for that exception case.
    let mut family_pairs: BTreeMap<(usize, usize), BTreeSet<String>> = BTreeMap::new();
    for a in 0..prints.len() {
        for b in (a + 1)..prints.len() {
            let shared: BTreeSet<String> = defined_sets[a]
                .intersection(&defined_sets[b])
                .filter(|name| !name.contains('<'))
                .map(|name| name.to_string())
                .collect();
            let smaller = defined_sets[a].len().min(defined_sets[b].len());
            if shared.len() >= 10 && shared.len() * 20 >= smaller {
                family_pairs.insert((a, b), shared);
                continue;
            }
            // Namespace family: modules of one ecosystem may share almost
            // no compiled types (PrismHub vs PrismBook share one) while
            // defining their types under a common author namespace segment
            // that also appears in both assembly names (VeigaSims in
            // VeigaSimsPrismBook/VeigaSimsPrismHub, NRaas in NRaas*).
            // Generalized, no hardcoded family names: a non-vanilla
            // namespace segment of at least 4 characters, present in both
            // assembly names, with at least 10 defined types under it on
            // each side.
            const VANILLA_SEGMENTS: &[&str] = &[
                "sims3", "gameplay", "objects", "electronics", "ui", "simiface",
                "metadata", "abstracts", "actors", "interactions", "socializing",
                "utilities", "core", "system", "microsoft",
            ];
            let segment_counts = |pos: usize| {
                let mut counts: BTreeMap<String, usize> = BTreeMap::new();
                let assembly_names: Vec<String> = prints[pos]
                    .1
                    .assemblies
                    .iter()
                    .map(|asm| asm.name.to_ascii_lowercase())
                    .collect();
                for name in &defined_sets[pos] {
                    let segments: Vec<&str> = name.split('.').collect();
                    for segment in &segments[..segments.len().saturating_sub(1)] {
                        let lower = segment.to_ascii_lowercase();
                        if lower.len() >= 4
                            && !VANILLA_SEGMENTS.contains(&lower.as_str())
                            && assembly_names.iter().any(|asm| asm.contains(&lower))
                        {
                            *counts.entry(segment.to_string()).or_default() += 1;
                        }
                    }
                }
                counts
            };
            let counts_a = segment_counts(a);
            let counts_b = segment_counts(b);
            for (segment, count_a) in &counts_a {
                if *count_a >= 10 && counts_b.get(segment).copied().unwrap_or(0) >= 10 {
                    let mut library = shared.clone();
                    library.insert(segment.clone());
                    family_pairs.insert((a, b), library);
                    break;
                }
            }
        }
    }
    let source_in_library = |source: &str, library: &BTreeSet<String>| {
        if library.contains(source) {
            return true;
        }
        match source.rsplit_once('.') {
            Some((owner, _)) => library.contains(owner.trim_end_matches('.')),
            None => false,
        }
    };

    // pair (pos,pos) -> evidence list
    let mut pairs: BTreeMap<(usize, usize), Vec<ScriptConflictEvidence>> = BTreeMap::new();
    for (target_key, entries) in &index {
        // One entry per package per operation.
        let mut by_package: BTreeMap<usize, Vec<&ScriptTouch>> = BTreeMap::new();
        for (position, touch) in entries {
            by_package.entry(*position).or_default().push(touch);
        }
        if by_package.len() < 2 {
            continue;
        }
        let frequency = by_package.len();
        let positions: Vec<usize> = by_package.keys().copied().collect();
        for a in 0..positions.len() {
            for b in (a + 1)..positions.len() {
                let (left_pos, right_pos) = (positions[a], positions[b]);
                let mut best: Option<ScriptConflictEvidence> = None;
                for left_touch in &by_package[&left_pos] {
                    for right_touch in &by_package[&right_pos] {
                        let Some((kind, mut score)) =
                            evidence_for_pair(left_touch, right_touch, target_key)
                        else {
                            continue;
                        };
                        // Same assembly name with identical DLL = shared
                        // content, not a collision.
                        if kind == "same_assembly" {
                            let left_hash = prints[left_pos]
                                .1
                                .assemblies
                                .iter()
                                .find(|asm| {
                                    asm.name.eq_ignore_ascii_case(&left_touch.target_label)
                                })
                                .map(|asm| asm.dll_sha256.clone());
                            let right_hash = prints[right_pos]
                                .1
                                .assemblies
                                .iter()
                                .find(|asm| {
                                    asm.name.eq_ignore_ascii_case(&right_touch.target_label)
                                })
                                .map(|asm| asm.dll_sha256.clone());
                            if left_hash.is_some() && left_hash == right_hash {
                                continue;
                            }
                        }
                        // Shared-library code: identical source type+method
                        // on both sides, defined in both packages under
                        // differently-named assemblies (NRaas.CommonSpace).
                        // That is one codebase shipped twice, not two mods
                        // fighting; cap it at weak.
                        if left_touch.source == right_touch.source
                            && !left_touch
                                .source_assembly
                                .eq_ignore_ascii_case(&right_touch.source_assembly)
                        {
                            let owner = left_touch
                                .source
                                .rsplit_once('.')
                                .map(|(owner, _)| owner.trim_end_matches('.'))
                                .unwrap_or("");
                            if defined_sets[left_pos].contains(owner)
                                && defined_sets[right_pos].contains(owner)
                            {
                                score = score.min(35);
                            }
                        }
                        // Same-family discount (see family_pairs above).
                        // A same-defined-type hit on a type that is part of
                        // the shared library itself is shared-library code
                        // (Prism modules compile the same Sims3.*.VeigaSims
                        // types into each assembly), not a vanilla-type
                        // collision: downgrade it to weak shared type.
                        let mut kind = kind;
                        if let Some(library) = family_pairs.get(&(left_pos, right_pos)) {
                            if (kind == "same_defined_type"
                                || kind == "same_logical_identity")
                                && library.contains(&left_touch.target_label)
                            {
                                kind = "shared_defined_type";
                                score = score.min(35);
                            } else if !matches!(
                                kind,
                                "same_defined_type" | "same_assembly" | "same_logical_identity"
                            ) {
                                if source_in_library(&left_touch.source, library)
                                    || source_in_library(&right_touch.source, library)
                                {
                                    score = score.min(35);
                                } else {
                                    score = score.min(59);
                                }
                            }
                        }
                        // Rarity: weak/medium evidence on targets touched by
                        // a large share of all scripts is noise.
                        if score < 60 && frequency > common_limit {
                            score = score.saturating_sub(25);
                        }
                        if score == 0 {
                            continue;
                        }
                        let evidence = ScriptConflictEvidence {
                            kind: kind.to_string(),
                            score,
                            target: left_touch.target_label.clone(),
                            left_operation: left_touch.operation.clone(),
                            right_operation: right_touch.operation.clone(),
                            left_source: left_touch.source.clone(),
                            right_source: right_touch.source.clone(),
                            frequency,
                        };
                        if best
                            .as_ref()
                            .map(|current| evidence.score > current.score)
                            .unwrap_or(true)
                        {
                            best = Some(evidence);
                        }
                    }
                }
                if let Some(evidence) = best {
                    pairs.entry((left_pos, right_pos)).or_default().push(evidence);
                }
            }
        }
    }

    // Core mod x core mod: two packages that each redefine vanilla
    // assemblies replace EA code wholesale and generally cannot run
    // together, even when they redefine different assemblies (simler90
    // Sims3GameplaySystems/Objects x XCAS "UI"). That is strong evidence
    // by itself, explained as vanilla-assembly replacement, and it is
    // never family-discounted: same-family core mods still collide.
    // Identical DLLs are shared content, not a collision.
    let core_assemblies: Vec<Vec<&ScriptAssemblyIdentity>> = prints
        .iter()
        .map(|(_, print)| {
            print
                .assemblies
                .iter()
                .filter(|asm| is_redefined_vanilla_assembly(asm))
                .collect()
        })
        .collect();
    for a in 0..prints.len() {
        for b in (a + 1)..prints.len() {
            let mut found: Option<(&ScriptAssemblyIdentity, &ScriptAssemblyIdentity)> = None;
            for left in &core_assemblies[a] {
                for right in &core_assemblies[b] {
                    if left.dll_sha256 != right.dll_sha256 {
                        found = Some((left, right));
                        break;
                    }
                }
                if found.is_some() {
                    break;
                }
            }
            if let Some((left, right)) = found {
                pairs.entry((a, b)).or_default().push(ScriptConflictEvidence {
                    kind: "core_mod_collision".into(),
                    score: 90,
                    target: format!("{} \u{00d7} {}", left.name, right.name),
                    left_operation: "redefines_vanilla_assembly".into(),
                    right_operation: "redefines_vanilla_assembly".into(),
                    left_source: left.name.clone(),
                    right_source: right.name.clone(),
                    frequency: 2,
                });
            }
        }
    }

    let mut results = Vec::new();
    for ((left_pos, right_pos), mut evidence) in pairs {
        if let Some(library) = family_pairs.get(&(left_pos, right_pos)) {
            // Name the shared library by its most common two-segment
            // namespace prefix (e.g. NRaas.CommonSpace).
            let mut prefixes: BTreeMap<String, usize> = BTreeMap::new();
            for name in library {
                let prefix = name
                    .split('.')
                    .take(2)
                    .collect::<Vec<_>>()
                    .join(".");
                *prefixes.entry(prefix).or_default() += 1;
            }
            let library_name = prefixes
                .into_iter()
                .max_by_key(|(_, count)| *count)
                .map(|(prefix, _)| prefix)
                .unwrap_or_default();
            let assembly_of = |pos: usize| {
                prints[pos]
                    .1
                    .assemblies
                    .first()
                    .map(|asm| asm.name.clone())
                    .unwrap_or_default()
            };
            evidence.push(ScriptConflictEvidence {
                kind: "family_coexistence".into(),
                score: 0,
                target: library_name,
                left_operation: "shared_library".into(),
                right_operation: "shared_library".into(),
                left_source: assembly_of(left_pos),
                right_source: assembly_of(right_pos),
                frequency: 2,
            });
        }
        evidence.sort_by(|a, b| {
            b.score.cmp(&a.score).then_with(|| {
                let rank = |kind: &str| match kind {
                    "same_class_touched" => 1,
                    _ => 0,
                };
                rank(&a.kind).cmp(&rank(&b.kind))
            })
        });
        // Diminishing aggregation: strongest + 15% of second + 5% of rest.
        // Only medium/strong evidence aggregates; dozens of weak shared
        // calls must not fabricate a strong alert. Accumulation alone never
        // promotes the pair to a higher band: the total is capped at the
        // ceiling of the strongest single evidence's band, so "collision
        // likely" (>= 85) requires an individually strong signal and a
        // pile of medium evidence stays "interference likely" (<= 84).
        let strongest = evidence.first().map(|item| item.score).unwrap_or(0);
        let band_ceiling = match strongest {
            85..=100 => 100.0,
            60..=84 => 84.0,
            35..=59 => 59.0,
            _ => 34.0,
        };
        let mut total = 0f32;
        for (index, item) in evidence.iter().enumerate() {
            if index > 0 && item.score < 45 {
                continue;
            }
            total += item.score as f32
                * match index {
                    0 => 1.0,
                    1 => 0.15,
                    _ => 0.05,
                };
        }
        let mut score = total.min(band_ceiling).round() as u8;
        // Same family without a strong identity collision is coexistence
        // information, not possible interference: no risk score, and the
        // pair is kept as a note even if every touch was weak.
        let strong_identity = evidence.iter().any(|item| {
            matches!(
                item.kind.as_str(),
                "same_defined_type"
                    | "same_assembly"
                    | "same_logical_identity"
                    | "core_mod_collision"
            )
        });
        let coexistence =
            family_pairs.contains_key(&(left_pos, right_pos)) && !strong_identity;
        if coexistence {
            score = 0;
        } else if score < 35 {
            continue; // same area only: hidden by default
        }
        // Keep the family-coexistence explanation visible right after the
        // strongest evidence instead of letting truncation bury it.
        if let Some(position) = evidence
            .iter()
            .position(|item| item.kind == "family_coexistence")
        {
            let family = evidence.remove(position);
            evidence.insert(1.min(evidence.len()), family);
        }
        evidence.truncate(12);
        results.push(ScriptPairResult {
            left_index: prints[left_pos].0,
            right_index: prints[right_pos].0,
            score,
            coexistence,
            evidence,
        });
    }
    results
}

#[cfg(test)]
mod tests {
    use super::*;

    fn print_with(touches: Vec<(&str, &str, &str)>) -> ScriptTouchprint {
        ScriptTouchprint {
            analyzer_version: ANALYZER_VERSION,
            parse_status: "ok".into(),
            touches: touches
                .into_iter()
                .map(|(key, label, operation)| ScriptTouch {
                    target_key: key.into(),
                    target_label: label.into(),
                    operation: operation.into(),
                    source_assembly: "Test".into(),
                    source: "Test.Mod.Run".into(),
                })
                .collect(),
            ..ScriptTouchprint::default()
        }
    }

    #[test]
    fn s3sa_extraction_validates_wrapper() {
        let dll = {
            let mut bytes = vec![0u8; 600];
            bytes[0] = b'M';
            bytes[1] = b'Z';
            bytes
        };
        let blocks = dll.len().div_ceil(512);
        let mut payload = vec![0u8; 71];
        payload[69..71].copy_from_slice(&(blocks as u16).to_le_bytes());
        payload.extend(vec![0u8; blocks * 8]);
        payload.extend_from_slice(&dll);
        assert_eq!(extract_s3sa_dll(&payload).unwrap(), dll);
        assert!(extract_s3sa_dll(&[1, 2, 3]).is_none());
        let mut corrupt = payload.clone();
        corrupt[71 + blocks * 8] = b'X';
        assert!(extract_s3sa_dll(&corrupt).is_none());
        assert_eq!(extract_s3sa_dll(&dll).unwrap(), dll);
    }

    /// Minimal PE with a CLI header and in-bounds metadata, enough for
    /// PeImage::parse structural validation.
    fn minimal_pe_dll() -> Vec<u8> {
        let mut dll = vec![0u8; 1024];
        dll[0] = b'M';
        dll[1] = b'Z';
        dll[0x3c..0x40].copy_from_slice(&0x80u32.to_le_bytes());
        dll[0x80..0x84].copy_from_slice(b"PE\0\0");
        dll[0x86..0x88].copy_from_slice(&1u16.to_le_bytes()); // sections
        dll[0x94..0x96].copy_from_slice(&224u16.to_le_bytes()); // opt size
        let opt = 0x98usize;
        dll[opt..opt + 2].copy_from_slice(&0x10bu16.to_le_bytes());
        let cli_dir = opt + 96 + 14 * 8;
        dll[cli_dir..cli_dir + 4].copy_from_slice(&0x2000u32.to_le_bytes());
        let section = opt + 224;
        dll[section + 8..section + 12].copy_from_slice(&512u32.to_le_bytes());
        dll[section + 12..section + 16].copy_from_slice(&0x2000u32.to_le_bytes());
        dll[section + 16..section + 20].copy_from_slice(&512u32.to_le_bytes());
        dll[section + 20..section + 24].copy_from_slice(&512u32.to_le_bytes());
        // CLI header at raw 512: metadata RVA/size at +8/+12.
        dll[520..524].copy_from_slice(&0x2008u32.to_le_bytes());
        dll[524..528].copy_from_slice(&16u32.to_le_bytes());
        dll
    }

    #[test]
    fn s3sa_core_mod_v2_header_extraction() {
        let dll = minimal_pe_dll();
        let version: Vec<u16> = "1.0.0.18".encode_utf16().collect();
        let header_base = 71 + 4 + version.len() * 2;
        let blocks = dll.len().div_ceil(512);
        let mut payload = vec![0u8; header_base];
        payload[0] = 2;
        payload[1..5].copy_from_slice(&(version.len() as u32).to_le_bytes());
        for (i, unit) in version.iter().enumerate() {
            payload[5 + i * 2..7 + i * 2].copy_from_slice(&unit.to_le_bytes());
        }
        payload[header_base - 2..header_base]
            .copy_from_slice(&(blocks as u16).to_le_bytes());
        payload.extend(vec![0u8; blocks * 8]);
        payload.extend_from_slice(&dll);
        assert_eq!(extract_s3sa_dll(&payload).unwrap(), dll);
        // Non-version string in the header: rejected, no MZ search.
        let mut bad_version = payload.clone();
        bad_version[5] = b'X';
        assert!(extract_s3sa_dll(&bad_version).is_none());
        // MZ at the computed offset but not a valid PE/CLI: rejected.
        let mut fake = payload.clone();
        let dll_start = header_base + blocks * 8;
        fake[dll_start + 0x80] = b'X';
        assert!(extract_s3sa_dll(&fake).is_none());
    }

    #[test]
    fn medium_evidence_accumulation_stays_in_band() {
        // Strongest 80 (interaction removed x added) plus many 55s must not
        // promote the pair to "collision likely" (>= 85).
        let mut left = vec![(
            "interaction:Sims3.Gameplay.Objects.Fridge",
            "Sims3.Gameplay.Objects.Fridge",
            "removes_interaction",
        )];
        let mut right = vec![(
            "interaction:Sims3.Gameplay.Objects.Fridge",
            "Sims3.Gameplay.Objects.Fridge",
            "adds_interaction",
        )];
        let fields: Vec<(String, String)> = (0..10)
            .map(|i| {
                let key = format!("member:Sims3.Gameplay.Actors.Sim::mField{i}");
                (key.clone(), key)
            })
            .collect();
        for (key, label) in &fields {
            left.push((key, label, "writes_field"));
            right.push((key, label, "writes_field"));
        }
        let a = print_with(left);
        let b = print_with(right);
        let results = cross_reference(&[(0, &a), (1, &b)]);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].evidence[0].score, 80);
        assert!(results[0].score > 80 && results[0].score <= 84);
    }

    #[test]
    fn same_defined_type_is_strongest() {
        let a = print_with(vec![("defined:Mod.Core", "Mod.Core", "defines_type")]);
        let b = print_with(vec![("defined:Mod.Core", "Mod.Core", "defines_type")]);
        let results = cross_reference(&[(0, &a), (1, &b)]);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].score, 100);
        assert_eq!(results[0].evidence[0].kind, "same_defined_type");

        // Shared library types in differently-named assemblies coexist
        // (NRaas.CommonSpace in MasterController + Overwatch): weak only.
        let mut c = print_with(vec![(
            "defined:NRaas.CommonSpace.Helpers.CASParts",
            "NRaas.CommonSpace.Helpers.CASParts",
            "defines_type",
        )]);
        c.touches[0].source_assembly = "NRaasMasterController".into();
        let mut d = c.clone();
        d.touches[0].source_assembly = "NRaasOverwatch".into();
        let shared = cross_reference(&[(0, &c), (1, &d)]);
        assert_eq!(shared[0].score, 35);
        assert_eq!(shared[0].evidence[0].kind, "shared_defined_type");
    }

    #[test]
    fn same_family_coexistence_is_discounted() {
        // Two mods compiling the same 12-type library into differently
        // named assemblies, plus own-code interaction remove/add and a
        // library-code shared static write.
        let library: Vec<String> = (0..12)
            .map(|i| format!("Fam.CommonSpace.Helper{i}"))
            .collect();
        let make = |assembly: &str, own: &str, interaction_op: &str| {
            let mut print = print_with(vec![
                (
                    "interaction:Sims3.Gameplay.Socializing.LongTermRelationship",
                    "Sims3.Gameplay.Socializing.LongTermRelationship",
                    interaction_op,
                ),
                (
                    "member:Sims3.Gameplay.PetSystems.PetAdoption::sNeighborAdoption",
                    "Sims3.Gameplay.PetSystems.PetAdoption::sNeighborAdoption",
                    "writes_static",
                ),
            ]);
            print.touches[0].source_assembly = assembly.into();
            print.touches[0].source = format!("{own}.Run");
            print.touches[1].source_assembly = assembly.into();
            print.touches[1].source = "Fam.CommonSpace.Helper0.Perform".into();
            print.assemblies.push(ScriptAssemblyIdentity {
                name: assembly.into(),
                dll_sha256: assembly.into(),
                defined_types: library
                    .iter()
                    .cloned()
                    .chain([own.to_string()])
                    .collect(),
            });
            print
        };
        let a = make("FamAlpha", "Fam.AlphaSpace.Main", "removes_interaction");
        let b = make("FamBeta", "Fam.BetaSpace.Main", "adds_interaction");
        let results = cross_reference(&[(0, &a), (1, &b)]);
        assert_eq!(results.len(), 1);
        // Same family, no strong identity collision: informational
        // coexistence with no risk score, evidence still visible.
        assert!(results[0].coexistence);
        assert_eq!(results[0].score, 0);
        assert!(results[0]
            .evidence
            .iter()
            .any(|e| e.kind == "interaction_removed_added"));
        assert!(results[0]
            .evidence
            .iter()
            .any(|e| e.kind == "family_coexistence" && e.target == "Fam.CommonSpace"));
        assert!(results[0]
            .evidence
            .iter()
            .filter(|e| e.kind == "shared_static_write")
            .all(|e| e.score <= 35));

        // Without the shared library the same touches stay strong.
        let mut c = a.clone();
        let mut d = b.clone();
        c.assemblies[0].defined_types.retain(|t| !t.contains("CommonSpace"));
        d.assemblies[0].defined_types.retain(|t| !t.contains("CommonSpace"));
        let unrelated = cross_reference(&[(0, &c), (1, &d)]);
        assert!(!unrelated[0].coexistence);
        assert!(unrelated[0].score >= 90, "score {}", unrelated[0].score);

        // Strong identity inside a family stays an alert: both packages
        // also define the same vanilla Sims3.* type.
        let mut e = a.clone();
        let mut f = b.clone();
        for print in [&mut e, &mut f] {
            print.touches.push(ScriptTouch {
                target_key: "defined:Sims3.Gameplay.Actors.Sim".into(),
                target_label: "Sims3.Gameplay.Actors.Sim".into(),
                operation: "defines_type".into(),
                source_assembly: print.assemblies[0].name.clone(),
                source: "Sims3.Gameplay.Actors.Sim".into(),
            });
        }
        let collision = cross_reference(&[(0, &e), (1, &f)]);
        assert!(!collision[0].coexistence);
        assert_eq!(collision[0].score, 100);
    }

    #[test]
    fn shared_static_write_is_probable_conflict() {
        let key = "member:Sims3.Gameplay.Core.Manager::sInstance";
        let label = "Sims3.Gameplay.Core.Manager::sInstance";
        let a = print_with(vec![(key, label, "writes_static")]);
        let b = print_with(vec![(key, label, "writes_static")]);
        let results = cross_reference(&[(0, &a), (1, &b)]);
        assert_eq!(results[0].score, 90);
    }

    #[test]
    fn same_method_call_is_medium_same_class_is_weak() {
        let a = print_with(vec![
            (
                "member:Sims3.Gameplay.Actors.Sim::DoThing",
                "Sims3.Gameplay.Actors.Sim::DoThing",
                "calls_method",
            ),
            (
                "type:Sims3.Gameplay.Actors.Sim",
                "Sims3.Gameplay.Actors.Sim",
                "references_type",
            ),
        ]);
        let b = a.clone();
        let results = cross_reference(&[(0, &a), (1, &b)]);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].score, 35);
        assert_eq!(results[0].evidence[0].kind, "same_method_touched");

        let only_class_a = print_with(vec![(
            "type:Sims3.Gameplay.Objects.Widget",
            "Sims3.Gameplay.Objects.Widget",
            "references_type",
        )]);
        let only_class_b = only_class_a.clone();
        let weak = cross_reference(&[(0, &only_class_a), (1, &only_class_b)]);
        assert_eq!(weak.len(), 1);
        assert_eq!(weak[0].score, 35);
    }

    #[test]
    fn ubiquitous_class_reference_is_suppressed() {
        let make = || {
            print_with(vec![(
                "type:Sims3.Gameplay.Actors.Sim",
                "Sims3.Gameplay.Actors.Sim",
                "references_type",
            )])
        };
        let prints: Vec<ScriptTouchprint> = (0..30).map(|_| make()).collect();
        let refs: Vec<(usize, &ScriptTouchprint)> =
            prints.iter().enumerate().map(|(i, p)| (i, p)).collect();
        assert!(cross_reference(&refs).is_empty());
    }

    #[test]
    fn interaction_removal_vs_add_is_strong() {
        let key = "interaction:Sims3.Gameplay.Objects.Fridge";
        let label = "Sims3.Gameplay.Objects.Fridge";
        let a = print_with(vec![(key, label, "removes_interaction")]);
        let b = print_with(vec![(key, label, "adds_interaction")]);
        let results = cross_reference(&[(0, &a), (1, &b)]);
        assert_eq!(results[0].score, 80);
    }

    #[test]
    fn identical_assembly_is_shared_not_collision() {
        let mut a = print_with(vec![("assembly:sharedlib", "SharedLib", "assembly_identity")]);
        a.assemblies.push(ScriptAssemblyIdentity {
            name: "SharedLib".into(),
            dll_sha256: "abc".into(),
            defined_types: vec![],
        });
        let b = a.clone();
        assert!(cross_reference(&[(0, &a), (1, &b)]).is_empty());
        let mut c = a.clone();
        c.assemblies[0].dll_sha256 = "def".into();
        let results = cross_reference(&[(0, &a), (1, &c)]);
        assert_eq!(results[0].score, 95);
    }

    #[test]
    fn xml_logical_identities() {
        let touches = logical_touches_from_xml(
            "<ITUN><Interaction name=\"CookMeal\" /></ITUN><Buff name=\"Happy\"/>",
            "tuning.xml",
        );
        assert!(touches
            .iter()
            .any(|t| t.target_key == "logical:interaction:cookmeal"));
        assert!(touches.iter().any(|t| t.target_key == "logical:buff:happy"));
    }

    #[test]
    fn il_scanner_finds_field_and_call_tokens() {
        // stsfld 0x0A000001; call 0x0A000002; ret
        let code = [
            0x80, 0x01, 0x00, 0x00, 0x0A, 0x28, 0x02, 0x00, 0x00, 0x0A, 0x2A,
        ];
        let mut seen = Vec::new();
        scan_il(&code, &mut |op, token| seen.push((op, token)));
        assert_eq!(seen.len(), 2);
        assert!(seen[0].0 == Op::StoreStaticField && seen[0].1 == 0x0A00_0001);
        assert!(seen[1].0 == Op::Call && seen[1].1 == 0x0A00_0002);
    }

    #[test]
    fn s3sa_shifted_v2_header_extraction() {
        // AwesomeMod layout: signature text in the prefix, block count 2
        // bytes before the base computed from the version string.
        let dll = minimal_pe_dll();
        let version: Vec<u16> = "0.2.0.209".encode_utf16().collect();
        let base = 71 + 4 + version.len() * 2 - 2;
        let blocks = dll.len().div_ceil(512);
        let mut payload = vec![0u8; base];
        payload[0] = 2;
        payload[1..5].copy_from_slice(&(version.len() as u32).to_le_bytes());
        for (i, unit) in version.iter().enumerate() {
            payload[5 + i * 2..7 + i * 2].copy_from_slice(&unit.to_le_bytes());
        }
        payload[27..27 + 10].copy_from_slice(b"SEMPER FID");
        payload[base - 2..base].copy_from_slice(&(blocks as u16).to_le_bytes());
        payload.extend(vec![0u8; blocks * 8]);
        payload.extend_from_slice(&dll);
        assert_eq!(extract_s3sa_dll(&payload).unwrap(), dll);
    }

    #[test]
    fn core_mod_pair_is_strong_even_across_assemblies() {
        let core = |name: &str, hash: &str, prefix: &str| {
            let mut print = print_with(vec![]);
            print.assemblies.push(ScriptAssemblyIdentity {
                name: name.into(),
                dll_sha256: hash.into(),
                defined_types: (0..1200)
                    .map(|i| format!("Sims3.{prefix}.Type{i}"))
                    .collect(),
            });
            print
        };
        // Different redefined assemblies, one recognized only by content
        // (XCAS-style "UI"): still a strong core x core alert.
        let a = core("Sims3GameplaySystems", "aaa", "Gameplay");
        let b = core("UI", "bbb", "UI");
        assert!(is_redefined_vanilla_assembly(&b.assemblies[0]));
        let results = cross_reference(&[(0, &a), (1, &b)]);
        assert_eq!(results.len(), 1);
        assert!(!results[0].coexistence);
        assert!(results[0].score >= 85, "score {}", results[0].score);
        assert!(results[0]
            .evidence
            .iter()
            .any(|e| e.kind == "core_mod_collision"));
        // Identical core DLL shipped twice: shared content, no alert.
        let c = core("UI", "bbb", "UI");
        assert!(cross_reference(&[(0, &b), (1, &c)]).is_empty());
        // A regular script mod against a core mod: no core evidence.
        let mut regular = print_with(vec![]);
        regular.assemblies.push(ScriptAssemblyIdentity {
            name: "RegularMod".into(),
            dll_sha256: "ccc".into(),
            defined_types: (0..20).map(|i| format!("Regular.Type{i}")).collect(),
        });
        assert!(!is_redefined_vanilla_assembly(&regular.assemblies[0]));
        assert!(cross_reference(&[(0, &a), (1, &regular)]).is_empty());
    }
}
