import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const html = read("../index.html");
const css = read("./small-screens.css");
const styleCss = read("./style.css");
const toolsCss = read("./tools-page.css");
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
  assert.match(css, /\.sims3pack-converter-results \{[\s\S]*?flex: 1 1 0;[\s\S]*?max-height: none;/);
});

test("Organize keeps one slim protected strip and Needs Categorization in the footer", () => {
  assert.doesNotMatch(html, /organize-status-bars|categorization-bar/);
  const footer = html.slice(
    html.indexOf('class="manager-list-footer-actions"'),
    html.indexOf('id="organization-review-panel"'),
  );
  assert.ok(footer.indexOf('id="categorization-queue-btn"') < footer.indexOf('id="plan-btn"'));
  assert.ok(footer.indexOf('id="plan-btn"') < footer.indexOf('id="clear-list-btn"'));
  assert.match(css, /#page-manager \.protected-folders-bar \{[\s\S]*?padding: 7px 10px;/);
});

test("Tools Organization cards are not squeezed and Converter/Compress buttons stay narrow", () => {
  assert.match(toolsCss, /\.tools-organization-panel > \* \{\s*flex:0 0 auto;/);
  assert.match(css, /\.sims3pack-converter-actions :is\([\s\S]*?flex: 0 1 230px;[\s\S]*?width: 230px;/);
});

test("Game Loading and Resource.cfg is a popup, not a Cleanup section", () => {
  const cleanup = html.slice(html.indexOf('id="page-dashboard"'), html.indexOf('id="page-duplicates"'));
  assert.match(cleanup, /id="dashboard-loading-btn"/);
  assert.doesNotMatch(cleanup, /id="tools-health-summary"|id="dashboard-loading"/);
  assert.match(html, /id="health-modal"[\s\S]*?id="tools-health-summary"[\s\S]*?id="tools-health-findings"[\s\S]*?id="health-modal-close-btn"/);
  assert.match(css, /\.health-modal \{[\s\S]*?height: min\(860px, calc\(100dvh - 20px\)\);/);
  assert.match(app, /dashboardLoadingBtn\?\.addEventListener\("click", openHealthModal\)/);
});

test("plan with nothing movable explains itself and disabled primary looks disabled", () => {
  assert.match(html, /id="plan-footer-message"/);
  assert.match(app, /planNothingReadyCollisions/);
  assert.match(css, /\.primary-btn:disabled \{[\s\S]*?background: var\(--winui-control-fill\);/);
});

test("popup with Cancel has no duplicate X", () => {
  assert.doesNotMatch(html, /categorization-close-btn/);
  assert.match(html, /id="categorization-cancel-btn"/);
});

test("Restore preview is a popup and histories share the full page height", () => {
  const restorePage = html.slice(
    html.indexOf('id="page-restore"'),
    html.indexOf('id="restore-preview-modal"'),
  );
  assert.doesNotMatch(restorePage, /id="restore-preview-summary"|id="restore-results"|id="execute-restore-btn"/);
  assert.match(html, /id="restore-preview-modal"[\s\S]*?id="restore-preview-summary"[\s\S]*?id="restore-results"[\s\S]*?id="execute-restore-btn"[\s\S]*?id="restore-preview-close-footer-btn"/);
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

test("plan destination collisions keep one copy movable and can swap it", () => {
  assert.match(planner, /planned_destination_collision_keeps_first_copy_ready/);
  assert.match(planner, /items\[first_index\]\.warnings\.push/);
  assert.match(app, /planDestinationGroups/);
  assert.match(app, /state\.selectedForPlan\.delete\(keptCopy\.id\)/);
  assert.match(styleCss, /\.planner-summary \{\s*display: grid;\s*grid-template-columns: repeat\(8, minmax\(0, 1fr\)\);/);
});

test("default window keeps plan paths and labels on one line", () => {
  assert.match(css, /\.plan-paths code,[\s\S]*?white-space: nowrap;[\s\S]*?text-overflow: ellipsis;/);
  assert.match(css, /@media \(max-width: 1400px\) \{[\s\S]*?\.planner-body \{\s*grid-template-columns: minmax\(0, 1fr\) 300px;/);
  assert.match(app, /code\.title = path;/);
});

test("details popups do not collapse their content", () => {
  assert.match(css, /\.conflict-details-modal,[\s\S]*?height: min\(880px, calc\(100dvh - 20px\)\);/);
  assert.match(css, /\.conflict-details-content,[\s\S]*?flex: 1 1 auto;/);
  assert.match(app, /dropEmptyFoldersFromReport\(removedPaths\)/);
  assert.match(html, /id="health-modal-message"/);
});

test("Cleanup has no redundant state cards beside the filter dropdown", () => {
  assert.doesNotMatch(html, /id="dashboard-summary"/);
  assert.doesNotMatch(app, /dashboardSummary/);
  assert.match(html, /id="dashboard-select-visible"/);
});

test("Tools intros stay on one line", () => {
  assert.match(css, /#tools-panel-help,[\s\S]*?white-space: nowrap;/);
  assert.match(css, /#package-compressor-intro \{[\s\S]*?text-overflow: ellipsis;/);
});

test("Organize hero and scan state stay on one line with status pill", () => {
  assert.match(css, /\.hero p \{[\s\S]*?white-space: nowrap;/);
  assert.match(css, /\.scan-state \{[\s\S]*?white-space: nowrap;/);
  assert.match(css, /scan-complete-pop/);
});

test("Tools spacing standardized and conflict popup fits non-maximized", () => {
  assert.match(css, /\.tools-panel-help \{\s*margin: 10px 0 12px;/);
  assert.match(css, /\.conflict-member-path\s*\) \{\s*white-space: nowrap;/);
  assert.match(app, /conflict-member-name/);
});

test("popups keep symmetric spacing when not maximized", () => {
  assert.match(css, /\.modal-backdrop \{\s*padding: 18px;/);
  assert.match(css, /height: min\(880px, calc\(100dvh - 36px\)\);/);
});

test("Organize has no redundant stat cards beside the filter dropdown", () => {
  assert.doesNotMatch(html, /id="stat-packages"/);
  assert.doesNotMatch(app, /statPackages/);
});

test("render does not call removed stat renderer", () => {
  assert.doesNotMatch(app, /renderStats/);
});

test("Compress reuses the Converter layout classes exactly", () => {
  assert.match(html, /tools-card sims3pack-converter-card package-compressor-card/);
  assert.match(html, /sims3pack-converter-results package-compressor-results/);
  assert.doesNotMatch(css, /package-compressor-card \.sims3pack-converter-actions/);
});

test("Organization cards share Converter title and padding rhythm", () => {
  assert.match(html, /<h3 data-i18n="cacheTitle">/);
  assert.match(toolsCss, /tools-organization-panel \.tools-card > h3 \+ \.tools-card-note \{\s*margin-top:-8px;/);
});

test("filter dropdown comes before search in Cleanup toolbars", () => {
  for (const name of ["dashboard", "duplicates", "conflicts"]) {
    assert.ok(html.indexOf(`id="${name}-filter"`) < html.indexOf(`id="${name}-search"`), name);
  }
});

test("Cleanup filter has the Organize Filter label", () => {
  assert.match(html, /content-filter-label analysis-filter-label" data-i18n="filter"/);
});

test("Cleanup rows share Organize row height and padding", () => {
  assert.match(styleCss, /\.dashboard-row \{\s*min-height: 72px;[\s\S]*?padding: 12px 10px;/);
});
