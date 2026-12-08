import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const html = read("../index.html");
const css = read("./small-screens.css");
const app = read("./app.js");
const planner = read("../src-tauri/src/planner.rs");
const executor = read("../src-tauri/src/executor.rs");
const workspace = read("../src-tauri/src/workspace.rs");
const structure = read("../src-tauri/src/structure_manager.rs");

test("pages fit the viewport instead of creating an outer scrollbar", () => {
  assert.match(css, /\.tool-page \{\s*overflow: hidden;/);
  assert.doesNotMatch(css, /\.tool-page,[\s\S]*?overflow-y: auto/);
  assert.match(css, /\.tool-page:not\(\.hidden\) \{[\s\S]*?min-height: 0;/);
  assert.doesNotMatch(css, /results-state \{ min-height: 340px/);
  assert.doesNotMatch(css, /results-layout \{ min-height: 220px/);
});

test("Converter summary and preview share remaining height and scroll internally", () => {
  assert.match(css, /#tools-technical,[\s\S]*?overflow: hidden;/);
  assert.match(css, /\.sims3pack-converter-results \{[\s\S]*?flex: 1 1 0;[\s\S]*?max-height: none;[\s\S]*?overflow: hidden;/);
  assert.match(css, /\.sims3pack-converter-results > section \{[\s\S]*?flex: 1 1 0;[\s\S]*?min-height: 0;[\s\S]*?overflow-y: auto;/);
  assert.match(css, /\.package-compressor-results \{[\s\S]*?flex: 1 1 0;[\s\S]*?max-height: none;/);
});

test("Organize status bars are side by side, then stack when narrow", () => {
  const bars = html.slice(
    html.indexOf('class="organize-status-bars"'),
    html.indexOf('class="results-actions"'),
  );
  assert.ok(bars.indexOf("protected-folders-bar") < bars.indexOf("categorization-bar"));
  assert.match(css, /\.organize-status-bars \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(css, /@media \(max-width: 1050px\) \{[\s\S]*?\.organize-status-bars \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\);/);
});

test("Restore preview is a popup and histories share the full page height", () => {
  const restorePage = html.slice(
    html.indexOf('id="page-restore"'),
    html.indexOf('id="restore-preview-modal"'),
  );
  assert.doesNotMatch(restorePage, /id="restore-preview-summary"|id="restore-results"|id="execute-restore-btn"/);
  assert.match(html, /id="restore-preview-modal"[\s\S]*?id="restore-preview-summary"[\s\S]*?id="restore-results"[\s\S]*?id="restore-preview-close-footer-btn"[\s\S]*?id="execute-restore-btn"/);
  assert.match(css, /#page-restore \.restore-history-panel \{\s*flex: 1 1 0;/);
  assert.match(css, /\.restore-preview-modal \{[\s\S]*?height: min\(860px, calc\(100dvh - 20px\)\);/);
  assert.match(app, /previewRestore\(\{ openPreview: true \}\)/);
  assert.match(app, /const showRestorePreview = !!plan && state\.restorePreviewOpen;/);
});

test("manual organization commands run on blocking workers, not the UI thread", () => {
  for (const source of [planner, executor, workspace, structure]) {
    assert.match(source, /spawn_blocking/);
  }
  assert.match(planner, /pub async fn build_manual_organization_plan/);
  assert.match(executor, /pub async fn execute_manual_organization/);
  assert.match(workspace, /pub async fn set_manual_classifications/);
  assert.match(structure, /pub async fn list_structure_directories/);
  assert.match(executor, /file_sha256_many\(&package_paths\)/);
});

test("manual move paints busy progress and skips automatic reanalysis", () => {
  const confirm = app.slice(
    app.indexOf("async function confirmManualMove()"),
    app.indexOf("function buildPreviewNotes"),
  );
  assert.match(confirm, /state\.executing = true;[\s\S]*?renderBusyModal\(\);[\s\S]*?await nextPaint\(\);[\s\S]*?invoke\("execute_manual_organization"/);
  assert.match(app, /scanFolder\(true, true, \{ automaticAnalyses: false \}\)/);
  assert.match(app, /automaticAnalyses \? "queued" : "not_run"/);
});
