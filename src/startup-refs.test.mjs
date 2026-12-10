import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const html = read("../index.html");
const js = read("./app.js");

test("every el.* reference is defined (a missing one kills startup)", () => {
  const defined = new Set([...js.matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]));
  const used = new Set([...js.matchAll(/\bel\.(\w+)/g)].map((m) => m[1]));
  const missing = [...used].filter((name) => !defined.has(name));
  assert.deepEqual(missing, []);
});

test("unguarded el.*.addEventListener targets exist in the HTML", () => {
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  const defs = new Map(
    [...js.matchAll(/^\s{2}(\w+): document\.querySelector\("#([^"]+)"\)/gm)]
      .map((m) => [m[1], m[2]]),
  );
  const bad = [];
  for (const m of js.matchAll(/\bel\.(\w+)\.addEventListener/g)) {
    const id = defs.get(m[1]);
    if (id && !ids.has(id)) bad.push(`${m[1]} -> #${id}`);
  }
  assert.deepEqual(bad, []);
});
