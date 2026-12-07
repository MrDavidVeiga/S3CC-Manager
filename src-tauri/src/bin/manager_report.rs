//! Command-line check of the Manager on a copy of a Mods folder.
//!
//! Usage: manager_report <mods-folder> <output-folder> [en|pt|es] [organize]
//! With "organize", every package Organize can place is selected, the plan is
//! built and executed (the folder is changed!), and the folder is scanned again.

use s3cc_manager_lib::{
    conflicts::analyze_conflicts, duplicates::analyze_duplicates, executor::execute_organization,
    health::analyze_mods_health, i18n::AppLanguage, planner::build_organization_plan,
    scanner::scan_packages,
};
use serde::Serialize;
use std::{env, fs, path::PathBuf, time::Instant};

fn write_json<T: Serialize>(dir: &PathBuf, name: &str, value: &T) {
    let path = dir.join(name);
    let text = serde_json::to_string_pretty(value).expect("serialize report");
    fs::write(&path, text).expect("write report");
}

fn step<T: Serialize>(
    dir: &PathBuf,
    timings: &mut Vec<serde_json::Value>,
    name: &str,
    run: impl FnOnce() -> Result<T, String>,
) -> Option<T> {
    eprintln!("running {name}...");
    let started = Instant::now();
    let result = run();
    let ms = started.elapsed().as_millis();
    match &result {
        Ok(value) => write_json(dir, &format!("{name}.json"), value),
        Err(error) => eprintln!("{name} failed: {error}"),
    }
    timings.push(serde_json::json!({
        "step": name,
        "ms": ms,
        "ok": result.is_ok(),
        "error": result.as_ref().err(),
    }));
    result.ok()
}

fn main() {
    let mut args = env::args().skip(1);
    let folder = args.next().expect("usage: manager_report <mods-folder> <output-folder> [en|pt|es] [organize]");
    let output = PathBuf::from(args.next().unwrap_or_else(|| "manager-report".to_string()));
    let language = match args.next().as_deref() {
        Some("pt") => AppLanguage::Pt,
        Some("es") => AppLanguage::Es,
        _ => AppLanguage::En,
    };
    let mode = args.next().unwrap_or_default();
    let organize = mode == "organize";
    let review_one = mode == "reviewone";
    fs::create_dir_all(&output).expect("create output folder");

    let mut timings = Vec::new();
    let scan = step(&output, &mut timings, "scan", || {
        tauri::async_runtime::block_on(scan_packages(folder.clone(), language))
    });
    if review_one {
        // Organize a single needs_review package with selected_only, to confirm
        // only that one moves to Manager Review.
        let before = scan
            .as_ref()
            .map(|s| s.items.iter().filter(|i| i.status == "needs_review").count())
            .unwrap_or(0);
        let target = scan.as_ref().and_then(|s| {
            s.items
                .iter()
                .find(|i| i.status == "needs_review"
                    && i.relative_path.to_ascii_lowercase().starts_with("packages"))
                .map(|i| i.path.clone())
        });
        eprintln!("needs_review before: {before}, target: {target:?}");
        if let Some(path) = target {
            step(&output, &mut timings, "execute", || {
                execute_organization(folder.clone(), language, vec![path.clone()], Some(true))
            });
            let after = tauri::async_runtime::block_on(scan_packages(folder.clone(), language));
            if let Ok(after) = &after {
                let still = after.items.iter().filter(|i| i.status == "needs_review").count();
                let in_review = after
                    .items
                    .iter()
                    .filter(|i| i.relative_path.to_ascii_lowercase().contains("manager review"))
                    .count();
                eprintln!("needs_review after: {still}, packages in Manager Review: {in_review}");
            }
        }
    } else if organize {
        let selected = scan
            .as_ref()
            .map(|scan| {
                scan.items
                    .iter()
                    .filter(|item| {
                        item.status == "classified"
                            && !item.destination_parts.is_empty()
                            && matches!(item.classification_confidence.as_str(), "high" | "manual")
                            && item.relative_path.to_ascii_lowercase().starts_with("packages")
                    })
                    .map(|item| item.path.clone())
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        eprintln!("selected {} packages", selected.len());
        step(&output, &mut timings, "plan", || {
            build_organization_plan(folder.clone(), language, selected.clone(), None)
        });
        step(&output, &mut timings, "execute", || {
            execute_organization(folder.clone(), language, selected.clone(), None)
        });
        step(&output, &mut timings, "scan_after", || {
            tauri::async_runtime::block_on(scan_packages(folder.clone(), language))
        });
    } else {
        step(&output, &mut timings, "duplicates", || {
            tauri::async_runtime::block_on(analyze_duplicates(folder.clone(), None))
        });
        step(&output, &mut timings, "conflicts", || {
            tauri::async_runtime::block_on(analyze_conflicts(folder.clone(), None))
        });
        step(&output, &mut timings, "health", || analyze_mods_health(folder.clone()));
    }
    write_json(&output, "timings.json", &timings);
    eprintln!("done");
}
