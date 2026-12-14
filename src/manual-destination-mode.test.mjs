import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const html = read("../index.html");
const app = read("./app.js");

test("manual organization has explicit existing/new folder modes", () => {
  assert.match(html, /id="categorization-destination-existing"[^>]*data-i18n="existingFolder"/);
  assert.match(html, /id="categorization-destination-new"[^>]*data-i18n="createNewFolder"/);
  assert.match(html, /id="categorization-create-hint"[^>]*data-i18n="createNewFolderHint"/);
  assert.match(app, /let categorizationDestinationMode = "existing"/);
  assert.match(app, /categorizationDestinationMode === "existing"[\s\S]*?ruleDestinationChooseExisting/);
  assert.match(app, /setCategorizationDestinationMode\("new"/);
  assert.match(app, /categorizationDestinationMode = "existing";\s*el\.categorizationDestination\.value = suggestion/);
});

test("manual folder mode copy exists in EN, PT-BR and ES", () => {
  for (const text of [
    "Choose Existing folder or Create new folder",
    "Escolha Pasta existente ou Criar nova pasta",
    "Elige Carpeta existente o Crear carpeta nueva",
    "protected automatically",
    "protegida automaticamente",
    "se protegerá automáticamente",
  ]) assert.ok(app.includes(text), `Missing copy: ${text}`);
});
