import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDestinationTree,
  visibleDestinationNodes,
} from "./destination-tree.js";

const choices = [
  "Hair\\Female",
  "Hair\\Male",
  "CAS\\Hair\\Female",
  "Gameplay\\Scripts",
];
const countPaths = [
  "Hair\\Female",
  "Hair\\Female",
  "Hair\\Male",
  "Gameplay\\Scripts",
];

test("destination tree includes ancestors with subtree counts", () => {
  const { roots, nodes } = buildDestinationTree({ choices, countPaths });
  assert.deepEqual(roots.map((node) => node.path), ["CAS", "Gameplay", "Hair"]);
  assert.equal(nodes.get("hair").subtreeCount, 3);
  assert.equal(nodes.get("hair\\female").directCount, 2);
  assert.equal(nodes.get("cas\\hair\\female").depth, 2);
});

test("search preserves ancestors and auto-expands matches", () => {
  const { roots } = buildDestinationTree({ choices, countPaths });
  const { visible } = visibleDestinationNodes(roots, { query: "female" });
  assert.deepEqual(visible.map((node) => node.path), [
    "CAS", "CAS\\Hair", "CAS\\Hair\\Female", "Hair", "Hair\\Female",
  ]);
});

test("collapsed branches render only visible expanded nodes", () => {
  const { roots } = buildDestinationTree({ choices, countPaths });
  const { visible } = visibleDestinationNodes(roots, {
    expanded: new Set(["hair"]),
  });
  assert.deepEqual(visible.map((node) => node.path), [
    "CAS", "Gameplay", "Hair", "Hair\\Female", "Hair\\Male",
  ]);
});
