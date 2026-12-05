//! Read-only command-line report: runs the Manager scanner, duplicate,
//! conflict and health analyzers on a Mods folder and writes JSON reports.
//!
//! Usage: manager_report <mods-folder> <output-folder> [en|pt|es]

use s3cc_manager_lib::{
    conflicts::analyze_conflicts, duplicates::analyze_duplicates, health::analyze_mods_health,
    i18n::AppLanguage, scanner::scan_packages,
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
) {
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
        "error": result.err(),
    }));
}

fn main() {
    let mut args = env::args().skip(1);
    let folder = args.next().expect("usage: manager_report <mods-folder> <output-folder> [en|pt|es]");
    let output = PathBuf::from(args.next().unwrap_or_else(|| "manager-report".to_string()));
    let language = match args.next().as_deref() {
        Some("pt") => AppLanguage::Pt,
        Some("es") => AppLanguage::Es,
        _ => AppLanguage::En,
    };
    fs::create_dir_all(&output).expect("create output folder");

    let mut timings = Vec::new();
    step(&output, &mut timings, "scan", || {
        tauri::async_runtime::block_on(scan_packages(folder.clone(), language))
    });
    step(&output, &mut timings, "duplicates", || {
        tauri::async_runtime::block_on(analyze_duplicates(folder.clone(), None))
    });
    step(&output, &mut timings, "conflicts", || {
        tauri::async_runtime::block_on(analyze_conflicts(folder.clone(), None))
    });
    step(&output, &mut timings, "health", || analyze_mods_health(folder.clone()));
    write_json(&output, "timings.json", &timings);
    eprintln!("done");
}
