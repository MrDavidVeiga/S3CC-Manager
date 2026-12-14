use crate::i18n::AppLanguage;
use std::collections::BTreeSet;

pub const TYPE_IMG: u32 = 0x00B2_D882;
pub const TYPE_NMAP: u32 = 0x0166_038C;
pub const TYPE_XML: u32 = 0x0333_406C;
pub const TYPE_SKIN_TONE: u32 = 0x0354_796A;
pub const TYPE_HAIR_TONE: u32 = 0x0355_5BA8;
pub const TYPE_BONE_DELTA: u32 = 0x0355_E0A6;
pub const TYPE_FACE: u32 = 0x0358_B08A;
pub const TYPE_ITUN: u32 = 0x03B3_3DDF;
pub const TYPE_BBLN: u32 = 0x062C_8204;
pub const TYPE_BGEO: u32 = 0x067C_AA11;
pub const TYPE_S3SA: u32 = 0x073F_AA07;
pub const TYPE_STBL: u32 = 0x2205_57DA;
pub const TYPE_MANIFEST: u32 = 0x73E9_3EEB;
pub const TYPE_FBLN: u32 = 0xB52F_5055;
pub const TYPE_PTRN: u32 = 0xD4D9_FBE5;

// Build-mode catalog resources that are not OBJD (fences, roofs, stairs...).
// Type ids follow the s3pi CatalogResource handler map.
pub const TYPE_CFEN: u32 = 0x0418_FE2A; // fence
pub const TYPE_CSTR: u32 = 0x049C_A4CD; // stairs
pub const TYPE_CRAL: u32 = 0x04C5_8103; // railing
pub const TYPE_CTPT: u32 = 0x04ED_4BB2; // terrain paint
pub const TYPE_CFIR: u32 = 0x04F3_CC01; // fireplace
pub const TYPE_CCFP: u32 = 0x0A36_F07A; // fountain / pool
pub const TYPE_CFND: u32 = 0x316C_78F2; // foundation
pub const TYPE_CRST: u32 = 0x91ED_BD3E; // roof style
pub const TYPE_CRMT: u32 = 0xF1ED_BD86; // roof pattern
pub const TYPE_CWST: u32 = 0x9151_E6BC; // wall style
pub const TYPE_CWAL: u32 = 0x515C_A4CD; // wall / floor pattern
pub const TYPE_CTTL: u32 = 0x04B3_0669; // terrain geometry brush
pub const TYPE_CWAT: u32 = 0x060B_390C; // water brush

// Overrides and default replacements without catalog resources.
pub const TYPE_INI: u32 = 0x1F88_6EAD; // _INI configuration (lighting, camera)
pub const TYPE_UI_IMAGE: u32 = 0x2F7D_0004; // interface images / icons
pub const TYPE_VFX: u32 = 0xEA51_18B0; // visual effects (_SWB)
pub const TYPE_VIDEO: u32 = 0xB1CC_1AF6; // video
pub const TYPE_JAZZ: u32 = 0x02D5_DF13; // animation state machine
pub const TYPE_GEOM: u32 = 0x015A_1849;
pub const TYPE_VPXY: u32 = 0x7368_84F1;
pub const TYPE_TXTC: u32 = 0x033A_1435;
pub const TYPE_MODL: u32 = 0x0166_1233;
pub const TYPE_MLOD: u32 = 0x01D1_0F34;
pub const TYPE_MATD: u32 = 0x01D0_E75D;

#[derive(Debug, Clone)]
pub struct PackageFamilyClassification {
    pub main_category: String,
    pub sub_category: Option<String>,
    pub folder_parts: Vec<String>,
    pub detected_from: Vec<String>,
    pub technical_reason: String,
}

#[derive(Debug, Clone)]
pub enum PackageFamilyResult {
    Classified(PackageFamilyClassification),
    Ambiguous(Vec<PackageFamilyClassification>),
    None,
}

fn localized(
    language: AppLanguage,
    en: &'static str,
    pt: &'static str,
    es: &'static str,
) -> &'static str {
    match language {
        AppLanguage::En => en,
        AppLanguage::Pt => pt,
        AppLanguage::Es => es,
    }
}

fn classification(
    main_category: &str,
    sub_category: Option<&str>,
    folder_parts: Vec<&str>,
    detected_from: Vec<&str>,
) -> PackageFamilyClassification {
    let mut folder_parts = folder_parts.into_iter().map(str::to_string).collect::<Vec<_>>();
    // Keep CAS as metadata, but remove it as a physical directory.
    if folder_parts.first().is_some_and(|part| part == "CAS") {
        folder_parts.remove(0);
    }
    let detected_from = detected_from.into_iter().map(str::to_string).collect::<Vec<_>>();
    let technical_reason = format!(
        "Resource family [{}] => {}",
        detected_from.join(", "),
        folder_parts.join("\\")
    );
    PackageFamilyClassification {
        main_category: main_category.to_string(),
        sub_category: sub_category.map(str::to_string),
        folder_parts,
        detected_from,
        technical_reason,
    }
}

/// Build catalog families detected from non-OBJD catalog resources.
fn build_catalog_candidates(
    types: &BTreeSet<u32>,
    language: AppLanguage,
) -> Vec<PackageFamilyClassification> {
    let families: [(&[u32], &[&str], (&str, &str, &str)); 11] = [
        (&[TYPE_CFEN], &["CFEN"], ("Fences", "Cercas", "Vallas")),
        (&[TYPE_CRAL], &["CRAL"], ("Railings", "Corrimãos", "Barandillas")),
        (&[TYPE_CSTR], &["CSTR"], ("Stairs", "Escadas", "Escaleras")),
        (&[TYPE_CRST, TYPE_CRMT], &["CRST", "CRMT"], ("Roofs", "Telhados", "Tejados")),
        (&[TYPE_CTPT], &["CTPT"], ("Terrain Paints", "Pinturas de Terreno", "Pinturas de Terreno")),
        (&[TYPE_CFIR], &["CFIR"], ("Fireplaces", "Lareiras", "Chimeneas")),
        (&[TYPE_CFND], &["CFND"], ("Foundations", "Fundações", "Cimientos")),
        (&[TYPE_CCFP], &["CCFP"], ("Fountains & Pools", "Fontes e Piscinas", "Fuentes y Piscinas")),
        (&[TYPE_CWST], &["CWST"], ("Walls", "Paredes", "Paredes")),
        (&[TYPE_CWAL], &["CWAL"], ("Wall & Floor Patterns", "Padrões de Parede e Piso", "Patrones de Pared y Suelo")),
        (&[TYPE_CTTL, TYPE_CWAT], &["CTTL", "CWAT"], ("Terrain Tools", "Ferramentas de Terreno", "Herramientas de Terreno")),
    ];
    let root = localized(language, "Build", "Construção", "Construcción");
    let mut out = Vec::new();
    for (type_ids, labels, (en, pt, es)) in families {
        let detected = type_ids
            .iter()
            .zip(labels.iter())
            .filter(|(type_id, _)| types.contains(*type_id))
            .map(|(_, label)| *label)
            .collect::<Vec<_>>();
        if detected.is_empty() {
            continue;
        }
        let sub = localized(language, en, pt, es);
        out.push(classification(root, Some(sub), vec![root, sub], detected));
    }
    out
}

fn has_any(types: &BTreeSet<u32>, candidates: &[u32]) -> bool {
    candidates.iter().any(|resource_type| types.contains(resource_type))
}

fn tuning_only_family(types: &BTreeSet<u32>) -> bool {
    if !has_any(types, &[TYPE_ITUN, TYPE_XML]) {
        return false;
    }

    types.iter().all(|resource_type| {
        matches!(
            *resource_type,
            TYPE_ITUN | TYPE_XML | TYPE_STBL | TYPE_NMAP | TYPE_MANIFEST
        )
    })
}

fn localization_only_family(types: &BTreeSet<u32>) -> bool {
    types.contains(&TYPE_STBL)
        && types.iter().all(|resource_type| {
            matches!(*resource_type, TYPE_STBL | TYPE_NMAP | TYPE_MANIFEST)
        })
}

pub fn classify_package_family(
    types: &BTreeSet<u32>,
    language: AppLanguage,
) -> PackageFamilyResult {
    if types.is_empty() {
        return PackageFamilyResult::None;
    }

    // Script packages often include XML/ITUN/STBL alongside the assembly.
    // S3SA is therefore authoritative for this package-level family.
    if types.contains(&TYPE_S3SA) {
        return PackageFamilyResult::Classified(classification(
            localized(language, "Gameplay", "Jogabilidade", "Jugabilidad"),
            Some(localized(language, "Scripts", "Scripts", "Scripts")),
            vec![
                localized(language, "Gameplay", "Jogabilidade", "Jugabilidad"),
                localized(language, "Scripts", "Scripts", "Scripts"),
            ],
            vec!["S3SA"],
        ));
    }

    // Build catalog resources are authoritative for their package.
    let build = build_catalog_candidates(types, language);
    if build.len() == 1 {
        return PackageFamilyResult::Classified(build.into_iter().next().unwrap());
    }
    if build.len() > 1 {
        return PackageFamilyResult::Ambiguous(build);
    }

    let mut candidates = Vec::new();

    if types.contains(&TYPE_SKIN_TONE) {
        candidates.push(classification(
            "CAS",
            Some(localized(
                language,
                "Skin Tones",
                "Tons de Pele",
                "Tonos de Piel",
            )),
            vec![
                "CAS",
                localized(language, "Genetics", "Genética", "Genética"),
                localized(
                    language,
                    "Skin Tones",
                    "Tons de Pele",
                    "Tonos de Piel",
                ),
            ],
            vec!["SkinTone"],
        ));
    }

    if types.contains(&TYPE_HAIR_TONE) {
        candidates.push(classification(
            "CAS",
            Some(localized(
                language,
                "Hair Tones",
                "Tons de Cabelo",
                "Tonos de Cabello",
            )),
            vec![
                "CAS",
                localized(language, "Genetics", "Genética", "Genética"),
                localized(
                    language,
                    "Hair Tones",
                    "Tons de Cabelo",
                    "Tonos de Cabello",
                ),
            ],
            vec!["HairTone"],
        ));
    }

    if has_any(
        types,
        &[TYPE_BONE_DELTA, TYPE_FACE, TYPE_BBLN, TYPE_BGEO, TYPE_FBLN],
    ) {
        let mut detected = Vec::new();
        for (resource_type, label) in [
            (TYPE_BONE_DELTA, "BoneDelta"),
            (TYPE_FACE, "FACE"),
            (TYPE_BBLN, "BBLN"),
            (TYPE_BGEO, "BGEO"),
            (TYPE_FBLN, "FBLN"),
        ] {
            if types.contains(&resource_type) {
                detected.push(label);
            }
        }

        candidates.push(classification(
            "CAS",
            Some("Sliders"),
            vec!["CAS", "Sliders"],
            detected,
        ));
    }

    if types.contains(&TYPE_PTRN) {
        candidates.push(classification(
            localized(language, "Patterns", "Padrões", "Patrones"),
            None,
            vec![localized(language, "Patterns", "Padrões", "Patrones")],
            vec!["PTRN"],
        ));
    }

    if candidates.len() > 1 {
        return PackageFamilyResult::Ambiguous(candidates);
    }
    if let Some(classification) = candidates.pop() {
        return PackageFamilyResult::Classified(classification);
    }

    if tuning_only_family(types) {
        let mut detected = Vec::new();
        if types.contains(&TYPE_ITUN) {
            detected.push("ITUN");
        }
        if types.contains(&TYPE_XML) {
            detected.push("XML");
        }

        return PackageFamilyResult::Classified(classification(
            localized(language, "Gameplay", "Jogabilidade", "Jugabilidad"),
            Some("Tuning"),
            vec![
                localized(language, "Gameplay", "Jogabilidade", "Jugabilidad"),
                "Tuning",
            ],
            detected,
        ));
    }

    if localization_only_family(types) {
        return PackageFamilyResult::Classified(classification(
            localized(language, "Localization", "Localização", "Localización"),
            None,
            vec![localized(
                language,
                "Localization",
                "Localização",
                "Localización",
            )],
            vec!["STBL"],
        ));
    }

    if let Some(classification) = override_family(types, language) {
        return PackageFamilyResult::Classified(classification);
    }

    PackageFamilyResult::None
}

/// Last-resort families for packages that only replace game files: tweaks
/// (lighting/camera configuration, interface, effects, video, animation) and
/// default replacements made of textures or meshes.
fn override_family(
    types: &BTreeSet<u32>,
    language: AppLanguage,
) -> Option<PackageFamilyClassification> {
    let tweaks = localized(language, "Tweaks", "Ajustes", "Ajustes");
    let tweak_families: [(u32, &str, (&str, &str, &str)); 5] = [
        (TYPE_INI, "INI", ("Lighting & Camera", "Iluminação e Câmera", "Iluminación y Cámara")),
        (TYPE_VFX, "VFX", ("Visual Effects", "Efeitos Visuais", "Efectos Visuales")),
        (TYPE_VIDEO, "Video", ("Videos", "Vídeos", "Vídeos")),
        (TYPE_JAZZ, "JAZZ", ("Animations", "Animações", "Animaciones")),
        (TYPE_UI_IMAGE, "UI", ("Interface", "Interface", "Interfaz")),
    ];
    for (type_id, label, (en, pt, es)) in tweak_families {
        if types.contains(&type_id) {
            let sub = localized(language, en, pt, es);
            return Some(classification(tweaks, Some(sub), vec![tweaks, sub], vec![label]));
        }
    }

    let texture_like = [
        TYPE_IMG, TYPE_NMAP, TYPE_GEOM, TYPE_VPXY, TYPE_TXTC, TYPE_MODL, TYPE_MLOD, TYPE_MATD,
    ];
    if !types.is_empty()
        && types.iter().all(|type_id| texture_like.contains(type_id))
        && (types.contains(&TYPE_IMG) || types.contains(&TYPE_GEOM))
    {
        let root = localized(
            language,
            "Default Replacements",
            "Substituições Padrão",
            "Reemplazos Predeterminados",
        );
        let detected = if types.contains(&TYPE_GEOM) { vec!["GEOM"] } else { vec!["IMG"] };
        return Some(classification(root, None, vec![root], detected));
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn set(values: &[u32]) -> BTreeSet<u32> {
        values.iter().copied().collect()
    }

    #[test]
    fn fence_catalog_is_classified_as_build_fences() {
        let result = classify_package_family(&set(&[TYPE_CFEN, TYPE_IMG, TYPE_STBL]), AppLanguage::Pt);
        let PackageFamilyResult::Classified(classification) = result else {
            panic!("expected a fence classification");
        };
        assert_eq!(classification.folder_parts, vec!["Construção", "Cercas"]);
        assert_eq!(classification.detected_from, vec!["CFEN"]);
    }

    #[test]
    fn roof_style_and_pattern_share_one_folder() {
        let result = classify_package_family(&set(&[TYPE_CRST, TYPE_CRMT, TYPE_IMG]), AppLanguage::En);
        let PackageFamilyResult::Classified(classification) = result else {
            panic!("expected a roof classification");
        };
        assert_eq!(classification.folder_parts, vec!["Build", "Roofs"]);
        assert_eq!(classification.detected_from, vec!["CRST", "CRMT"]);
    }

    #[test]
    fn s3pi_wall_and_terrain_catalogs_are_classified() {
        let walls = classify_package_family(&set(&[TYPE_CWST, TYPE_IMG]), AppLanguage::Pt);
        let PackageFamilyResult::Classified(walls) = walls else { panic!("walls") };
        assert_eq!(walls.folder_parts, vec!["Construção", "Paredes"]);

        let pattern = classify_package_family(&set(&[TYPE_CWAL]), AppLanguage::En);
        let PackageFamilyResult::Classified(pattern) = pattern else { panic!("pattern") };
        assert_eq!(pattern.folder_parts, vec!["Build", "Wall & Floor Patterns"]);

        let terrain = classify_package_family(&set(&[TYPE_CTTL, TYPE_CWAT]), AppLanguage::Es);
        let PackageFamilyResult::Classified(terrain) = terrain else { panic!("terrain") };
        assert_eq!(terrain.folder_parts, vec!["Construcción", "Herramientas de Terreno"]);
        assert_eq!(terrain.detected_from, vec!["CTTL", "CWAT"]);
    }

    #[test]
    fn override_only_packages_get_tweak_or_default_families() {
        let lighting = classify_package_family(&set(&[TYPE_NMAP, TYPE_INI, TYPE_XML]), AppLanguage::Pt);
        let PackageFamilyResult::Classified(lighting) = lighting else { panic!("lighting") };
        assert_eq!(lighting.folder_parts, vec!["Ajustes", "Iluminação e Câmera"]);

        let ui = classify_package_family(&set(&[TYPE_NMAP, TYPE_UI_IMAGE]), AppLanguage::En);
        let PackageFamilyResult::Classified(ui) = ui else { panic!("ui") };
        assert_eq!(ui.folder_parts, vec!["Tweaks", "Interface"]);

        let skin = classify_package_family(&set(&[TYPE_NMAP, TYPE_IMG]), AppLanguage::Es);
        let PackageFamilyResult::Classified(skin) = skin else { panic!("default") };
        assert_eq!(skin.folder_parts, vec!["Reemplazos Predeterminados"]);

        // Unknown resource types are not guessed.
        assert!(matches!(
            classify_package_family(&set(&[TYPE_NMAP, 0xDD32_23A7]), AppLanguage::En),
            PackageFamilyResult::None
        ));
    }

    #[test]
    fn different_build_catalogs_need_review() {
        let result = classify_package_family(&set(&[TYPE_CFEN, TYPE_CSTR]), AppLanguage::En);
        assert!(matches!(result, PackageFamilyResult::Ambiguous(candidates) if candidates.len() == 2));
    }

    #[test]
    fn skin_tone_is_classified_from_resource_type() {
        let result = classify_package_family(
            &set(&[TYPE_SKIN_TONE, TYPE_IMG]),
            AppLanguage::Pt,
        );
        let PackageFamilyResult::Classified(value) = result else {
            panic!("expected classified");
        };
        assert_eq!(value.folder_parts, vec!["Genética", "Tons de Pele"]);
    }

    #[test]
    fn slider_family_accepts_morph_resource_types() {
        let result = classify_package_family(
            &set(&[TYPE_FACE, TYPE_BGEO]),
            AppLanguage::En,
        );
        let PackageFamilyResult::Classified(value) = result else {
            panic!("expected classified");
        };
        assert_eq!(value.folder_parts, vec!["Sliders"]);
    }

    #[test]
    fn script_wins_over_embedded_tuning_resources() {
        let result = classify_package_family(
            &set(&[TYPE_S3SA, TYPE_XML, TYPE_ITUN, TYPE_STBL]),
            AppLanguage::En,
        );
        let PackageFamilyResult::Classified(value) = result else {
            panic!("expected classified");
        };
        assert_eq!(value.folder_parts, vec!["Gameplay", "Scripts"]);
    }

    #[test]
    fn xml_plus_visual_resources_is_not_assumed_to_be_tuning() {
        let result = classify_package_family(
            &set(&[TYPE_XML, TYPE_IMG]),
            AppLanguage::En,
        );
        assert!(matches!(result, PackageFamilyResult::None));
    }

    #[test]
    fn multiple_authoritative_families_require_review() {
        let result = classify_package_family(
            &set(&[TYPE_SKIN_TONE, TYPE_PTRN]),
            AppLanguage::En,
        );
        assert!(matches!(result, PackageFamilyResult::Ambiguous(_)));
    }
}
