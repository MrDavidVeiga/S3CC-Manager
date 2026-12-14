pub mod analyzer;
pub mod app_data;
pub mod audit_report;
pub mod catalog;
pub mod cc_catalog;
pub mod cache;
pub mod compression;
pub mod conflict_correction;
pub mod content_patch;
pub mod conflicts;
pub mod dbpf;
pub mod duplicates;
pub mod executor;
pub mod i18n;
pub mod manifest;
pub mod mesh_info;
pub mod navigation;
pub mod operation;
pub mod package_family;
pub mod package_details;
pub mod planner;
pub mod quarantine;
pub mod restore;
pub mod restore_history;
pub mod review_store;
pub mod resource_cfg;
pub mod scanner;
pub mod script_touchprint;
pub mod store_family;
pub mod sims3pack_converter;
pub mod structure_manager;
pub mod workspace;
pub mod snapshots;
pub mod health;
pub mod dependencies;
pub mod technical_search;
pub mod package_compare;
pub mod package_compressor;
pub mod refpack_compress;
pub mod inbox;
pub mod selection_export;
pub mod history;
pub mod taxonomy;
pub mod system_appearance;

#[cfg(target_os = "windows")]
fn apply_runtime_window_icon(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use tauri::Manager;

    let encoded = include_str!("../icons/manager-icon.b64").trim();
    let bytes = STANDARD.decode(encoded)?;
    let icon = tauri::image::Image::from_bytes(&bytes)?;

    if let Some(window) = app.get_webview_window("main") {
        window.set_icon(icon)?;
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            #[cfg(target_os = "windows")]
            apply_runtime_window_icon(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            system_appearance::get_system_appearance,
            scanner::scan_packages,
            sims3pack_converter::inspect_sims3packs,
            sims3pack_converter::convert_sims3packs,
            cc_catalog::open_cc_catalog,
            cc_catalog::create_cc_catalog,
            cc_catalog::save_cc_catalog,
            cc_catalog::validate_cc_catalog,
            cc_catalog::scan_cc_catalog_sources,
            cc_catalog::compare_cc_catalogs,
            cc_catalog::import_missing_cc_links,
            cc_catalog::export_catalog_issues,
            duplicates::analyze_duplicates,
            conflicts::analyze_conflicts,
            mesh_info::analyze_meshes,
            conflict_correction::move_conflict_package,
            content_patch::move_content_patch,
            operation::get_operation_status,
            operation::cancel_operation,
            cache::get_cache_info,
            cache::clear_cache,
            navigation::open_directory,
            navigation::reveal_path,
            navigation::open_external_url,
            package_details::get_package_preview,
            package_details::get_package_technical_details,
            restore_history::list_restore_history,
            restore_history::delete_restore_history_record,
            review_store::load_conflict_decisions,
            review_store::set_conflict_decision,
            audit_report::save_audit_report,
            structure_manager::list_structure,
            structure_manager::list_structure_directories,
            structure_manager::create_structure_folder,
            structure_manager::move_structure_path,
            structure_manager::rename_structure_folder,
            structure_manager::list_manual_operations,
            structure_manager::undo_last_manual_operation,
            workspace::load_workspace,
            workspace::save_workspace,
            workspace::set_read_only,
            workspace::set_package_metadata,
            workspace::set_manual_classification,
            workspace::set_manual_classifications,
            snapshots::create_snapshot,
            snapshots::list_snapshots,
            snapshots::compare_snapshot_to_current,
            snapshots::compare_mods_roots,
            health::analyze_mods_health,
            health::remove_empty_folder,
            health::remove_empty_folders,
            health::add_resource_cfg_folder,
            health::move_uncovered_folder,
            dependencies::analyze_dependencies,
            technical_search::technical_search,
            package_compare::compare_packages,
            package_compressor::analyze_package_compression,
            package_compressor::compress_packages,
            inbox::scan_inbox,
            inbox::build_inbox_import_plan,
            inbox::execute_inbox_import,
            selection_export::save_selection_export,
            history::get_operation_history,
            quarantine::build_quarantine_plan,
            quarantine::execute_quarantine,
            quarantine::restore_quarantine,
            quarantine::recover_quarantine,
            quarantine::delete_quarantine_history_record,
            planner::build_organization_plan,
            planner::build_manual_organization_plan,
            executor::execute_organization,
            executor::execute_manual_organization,
            restore::preview_restore,
            restore::execute_restore
        ])
        .run(tauri::generate_context!())
        .expect("error while running S3CC Manager");
}
