import assert from "node:assert/strict";
import test from "node:test";
import {
  buildProtectedFolderTree,
  protectedFolderTreeStates,
} from "./protected-tree.js";

const items = [
  { relativePath: "Packages\\Hair\\Female\\a.package" },
  { relativePath: "Packages\\Hair\\Female\\b.package" },
  { relativePath: "Packages\\Hair\\c.package" },
  { relativePath: "Packages\\NRaas\\d.package" },
  { relativePath: "Overrides\\Eden\\CAS\\e.package" },
  { relativePath: "Custom\\Deep\\f.package" },
];
const directories = [
  { relativePath: "Packages" },
  { relativePath: "Packages\\Hair" },
  { relativePath: "Packages\\Hair\\Female" },
  { relativePath: "Packages\\Hair\\Empty" },
  { relativePath: "Packages\\NRaas" },
  { relativePath: "Overrides" },
  { relativePath: "Overrides\\Eden" },
  { relativePath: "Overrides\\Eden\\CAS" },
];

function tree(entries) {
  return buildProtectedFolderTree({
    items,
    directories,
    entries,
    knownFrameworkFolders: ["nraas"],
  });
}

test("tree includes every subfolder with direct and subtree counts", () => {
  const { roots, nodes } = tree([]);
  assert.deepEqual(roots.map((node) => node.path), ["Packages", "Overrides", "Custom"]);
  assert.equal(nodes.get("packages\\hair").subtreeCount, 3);
  assert.equal(nodes.get("packages\\hair").directCount, 1);
  assert.equal(nodes.get("packages\\hair\\female").subtreeCount, 2);
  assert.ok(nodes.has("packages\\hair\\empty"), "empty directory from inventory");
  assert.ok(nodes.has("custom\\deep"), "non-standard top folder from scan");
  assert.equal(nodes.get("packages\\nraas").recommended, true);
});

test("direct entry checks node, descendants inherit disabled, parent is mixed", () => {
  const entries = ["Packages\\Hair\\Female"];
  const { roots, nodes } = tree(entries);
  const states = protectedFolderTreeStates(entries, roots);
  assert.equal(states.get("packages\\hair\\female").checked, true);
  assert.equal(states.get("packages\\hair\\female").editable, true);
  assert.equal(states.get("packages\\hair").indeterminate, true);
  assert.equal(states.get("packages").indeterminate, true);

  const ancestorEntries = ["Packages\\Hair"];
  const ancestorTree = tree(ancestorEntries);
  const ancestorStates = protectedFolderTreeStates(ancestorEntries, ancestorTree.roots);
  const child = ancestorStates.get("packages\\hair\\female");
  assert.equal(child.checked, true);
  assert.equal(child.inherited, true);
  assert.equal(child.editable, false);
  assert.equal(child.ancestorEntry.raw, "Packages\\Hair");
  assert.ok(nodes.has("packages\\hair\\female"));
});

test("name-only entry protects matching folders by name and stays removable", () => {
  const entries = ["NRaas"];
  const { roots, nodes } = tree(entries);
  const states = protectedFolderTreeStates(entries, roots);
  const matching = states.get("packages\\nraas");
  assert.equal(matching.checked, true);
  assert.equal(matching.inherited, true);
  assert.equal(matching.editable, false);
  assert.equal(matching.nameEntry.raw, "NRaas");
  const synthetic = nodes.get("nraas");
  assert.equal(synthetic.nameOnly, true);
  assert.equal(synthetic.subtreeCount, 1);
  assert.equal(states.get("nraas").directEntry.raw, "NRaas");
  assert.equal(states.get("nraas").editable, true);
});

test("protected entry outside the scan remains in the tree", () => {
  const entries = ["Packages\\Gone\\Deep"];
  const { roots, nodes } = tree(entries);
  const node = nodes.get("packages\\gone\\deep");
  assert.ok(node);
  assert.equal(node.synthetic, true);
  assert.equal(node.inScan, false);
  const states = protectedFolderTreeStates(entries, roots);
  assert.equal(states.get("packages\\gone\\deep").checked, true);
  assert.equal(states.get("packages\\gone").indeterminate, true);
});
