import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("./app.js", import.meta.url), "utf8");

test("script evidence explanation exists in EN, PT and ES", () => {
  for (const key of [
    "scriptExplainDirect",
    "scriptExplainAlteredUse",
    "scriptExplainShared",
    "scriptExplainWeak",
  ]) {
    const occurrences = js.split(`${key}:`).length - 1;
    assert.equal(occurrences, 3, `${key} should appear once per language`);
  }
});

test("explanation categories cover direct, altered-use and weak evidence", () => {
  for (const kind of [
    "vanilla_method_both_modified",
    "core_mod_collision",
    "vanilla_method_modified_called",
    "family_coexistence",
    "same_event",
  ]) {
    assert.ok(js.includes(`"${kind}"`), `missing category entry ${kind}`);
  }
  assert.ok(js.includes("explainEvidence(evidence)"));
  // Weak/coexistence notes must not tell the user to disable anything.
  assert.ok(js.includes("Nothing to disable and nothing to fix"));
  assert.ok(js.includes("Nada para desligar e nada para corrigir"));
});
