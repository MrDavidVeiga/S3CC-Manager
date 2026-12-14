// Pure protected-folder tree construction/state, kept separate from the
// DOM so the checkbox semantics can be unit-tested with node --test.

let cache = { items: null, directories: null, entriesKey: "", knownKey: "", roots: [], nodes: new Map() };

export function normalizeProtectedPath(value) {
  return String(value || "").replace(/\//g, "\\").replace(/^\\+|\\+$/g, "").toLowerCase();
}

function relativeFolderPath(value) {
  return String(value || "").replace(/\//g, "\\").replace(/^\\+|\\+$/g, "");
}

function countForName(items, name) {
  const key = normalizeProtectedPath(name);
  if (!key) return 0;
  return (items || []).filter((item) => {
    const relative = normalizeProtectedPath(item.relativePath);
    return relative === key || relative.startsWith(`${key}\\`) || relative.includes(`\\${key}\\`);
  }).length;
}

function protectedTreeNode(path, knownFrameworkFolders, synthetic = false) {
  const segments = path.split("\\").filter(Boolean);
  return {
    path,
    key: normalizeProtectedPath(path),
    name: segments[segments.length - 1] || path,
    depth: Math.max(0, segments.length - 1),
    children: [],
    childKeys: new Set(),
    directCount: 0,
    subtreeCount: 0,
    synthetic,
    inScan: false,
    recommended: knownFrameworkFolders.includes(
      (segments[segments.length - 1] || "").toLowerCase()
    ),
  };
}

export function buildProtectedFolderTree({
  items = [],
  directories = [],
  entries = [],
  knownFrameworkFolders = [],
} = {}) {
  const entriesKey = entries.map((entry) => normalizeProtectedPath(entry)).join("\n");
  const knownKey = knownFrameworkFolders.join("\n");
  if (cache.items === items
      && cache.directories === directories
      && cache.entriesKey === entriesKey
      && cache.knownKey === knownKey) {
    return cache;
  }

  const nodes = new Map();
  const roots = [];
  const ensurePath = (rawPath, { synthetic = false, inScan = false } = {}) => {
    const path = relativeFolderPath(rawPath);
    if (!path) return null;
    const segments = path.split("\\").filter(Boolean);
    let parent = null;
    let currentPath = "";
    for (const segment of segments) {
      currentPath = currentPath ? `${currentPath}\\${segment}` : segment;
      const key = normalizeProtectedPath(currentPath);
      let node = nodes.get(key);
      if (!node) {
        node = protectedTreeNode(currentPath, knownFrameworkFolders, synthetic && currentPath === path);
        nodes.set(key, node);
        if (parent) {
          parent.children.push(node);
          parent.childKeys.add(key);
        } else {
          roots.push(node);
        }
      }
      if (currentPath === path) {
        node.synthetic = node.synthetic && synthetic;
        node.inScan = node.inScan || inScan;
      }
      parent = node;
    }
    return parent;
  };

  // Real directory inventory first: includes empty folders and subfolders
  // with no packages directly inside, which the scan alone would miss.
  for (const directory of directories || []) {
    if (directory.relativePath) ensurePath(directory.relativePath, { inScan: true });
  }
  // Every ancestor folder of every scanned package, with counts.
  for (const item of items || []) {
    const segments = relativeFolderPath(item.relativePath).split("\\").filter(Boolean);
    segments.pop(); // drop the file name
    if (!segments.length) continue;
    let currentPath = "";
    for (const segment of segments) {
      currentPath = currentPath ? `${currentPath}\\${segment}` : segment;
      const node = ensurePath(currentPath, { inScan: true });
      if (node) node.subtreeCount += 1;
    }
    const direct = nodes.get(normalizeProtectedPath(segments.join("\\")));
    if (direct) direct.directCount += 1;
  }
  // Existing protected entries that are not in the scan stay visible and
  // removable. Name-only entries (e.g. NRaas) get a synthetic root node;
  // matching real folders show the inherited by-name state separately.
  for (const entry of entries) {
    const path = relativeFolderPath(entry);
    if (!path) continue;
    const node = ensurePath(path, { synthetic: true });
    if (node && !path.includes("\\")) {
      node.nameOnly = true;
      node.subtreeCount = countForName(items, path);
      node.directCount = node.subtreeCount;
    }
  }
  // Recommended framework folders are offered even before they exist.
  for (const name of knownFrameworkFolders) {
    const hasReal = [...nodes.values()].some(
      (node) => !node.synthetic && node.name.toLowerCase() === name
    );
    if (!hasReal && !nodes.has(name)) {
      const node = ensurePath(name, { synthetic: true });
      if (node) {
        node.nameOnly = true;
        node.recommended = true;
      }
    }
  }

  const topRank = (node) => {
    const key = node.key;
    if (key === "packages") return 0;
    if (key === "overrides") return 1;
    return 2;
  };
  const sortNodes = (list, isRoot = false) => {
    list.sort((a, b) =>
      (isRoot ? topRank(a) - topRank(b) : 0)
      || Number(b.recommended) - Number(a.recommended)
      || a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
      || a.path.localeCompare(b.path, undefined, { sensitivity: "base" })
    );
    for (const node of list) sortNodes(node.children);
  };
  sortNodes(roots, true);

  cache = { items, directories, entriesKey, knownKey, roots, nodes };
  return cache;
}

// Checkbox state for one tree node. Direct entries are editable; protection
// inherited from an ancestor folder or a name-only entry is shown checked
// but disabled, so unchecking a child can never silently unprotect
// siblings. A parent with some protected descendants is indeterminate.
export function protectedFolderTreeStates(protectedFolders, roots) {
  const entries = (protectedFolders || [])
    .map((entry) => ({ raw: relativeFolderPath(entry), key: normalizeProtectedPath(entry) }))
    .filter((entry) => entry.key);
  const direct = new Map(entries.map((entry) => [entry.key, entry]));
  const nameEntries = new Map(
    entries.filter((entry) => !entry.key.includes("\\")).map((entry) => [entry.key, entry])
  );
  const pathEntries = entries.filter((entry) => entry.key.includes("\\"));
  const states = new Map();

  const annotate = (node) => {
    const segments = node.key.split("\\");
    const directEntry = direct.get(node.key) || null;
    const ancestorEntry = pathEntries.find(
      (entry) => node.key.startsWith(`${entry.key}\\`)
    ) || null;
    const nameEntry = node.nameOnly
      ? null
      : segments.map((segment) => nameEntries.get(segment)).find(Boolean) || null;
    let descendantProtected = false;
    for (const child of node.children) {
      const childState = annotate(child);
      if (childState.checked || childState.indeterminate) descendantProtected = true;
    }
    const inherited = !directEntry && !!(ancestorEntry || nameEntry);
    const state = {
      directEntry,
      ancestorEntry,
      nameEntry,
      inherited,
      checked: !!directEntry || inherited,
      indeterminate: !directEntry && !inherited && descendantProtected,
      editable: !inherited,
    };
    states.set(node.key, state);
    return state;
  };
  for (const root of roots) annotate(root);
  return states;
}

