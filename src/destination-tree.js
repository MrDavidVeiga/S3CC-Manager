// Pure destination-folder tree construction for single-select pickers.
// Choices are destinations relative to Packages; ancestors are included so
// every visible folder can be selected exactly. countPaths are package
// destination/folder paths used only for subtree package counts.

let cache = { choices: null, countPaths: null, roots: [], nodes: new Map() };

export function normalizeDestinationPath(value) {
  return String(value || "").replace(/\//g, "\\").replace(/^\\+|\\+$/g, "").toLowerCase();
}

function displayPath(value) {
  return String(value || "").replace(/\//g, "\\").replace(/^\\+|\\+$/g, "");
}

export function buildDestinationTree({ choices = [], countPaths = [] } = {}) {
  if (cache.choices === choices && cache.countPaths === countPaths) return cache;

  const nodes = new Map();
  const roots = [];
  const ensurePath = (rawPath) => {
    const path = displayPath(rawPath);
    if (!path) return null;
    const segments = path.split("\\").filter(Boolean);
    let parent = null;
    let currentPath = "";
    for (const segment of segments) {
      currentPath = currentPath ? `${currentPath}\\${segment}` : segment;
      const key = normalizeDestinationPath(currentPath);
      let node = nodes.get(key);
      if (!node) {
        node = {
          path: currentPath,
          key,
          name: segment,
          depth: Math.max(0, segments.indexOf(segment)),
          children: [],
          childKeys: new Set(),
          directCount: 0,
          subtreeCount: 0,
        };
        // indexOf is wrong for repeated segment names; depth is path depth.
        node.depth = currentPath.split("\\").length - 1;
        nodes.set(key, node);
        if (parent) {
          parent.children.push(node);
          parent.childKeys.add(key);
        } else {
          roots.push(node);
        }
      }
      parent = node;
    }
    return parent;
  };

  for (const choice of choices || []) ensurePath(choice);
  for (const countPath of countPaths || []) {
    const path = displayPath(countPath);
    if (!path) continue;
    const segments = path.split("\\").filter(Boolean);
    let currentPath = "";
    for (const segment of segments) {
      currentPath = currentPath ? `${currentPath}\\${segment}` : segment;
      const node = nodes.get(normalizeDestinationPath(currentPath));
      if (node) node.subtreeCount += 1;
    }
    const direct = nodes.get(normalizeDestinationPath(path));
    if (direct) direct.directCount += 1;
  }

  const sortNodes = (list) => {
    list.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
      || a.path.localeCompare(b.path, undefined, { sensitivity: "base" }));
    for (const node of list) sortNodes(node.children);
  };
  sortNodes(roots);

  cache = { choices, countPaths, roots, nodes };
  return cache;
}

// Visible nodes for a search query + expansion set. Search preserves
// ancestors of matches and auto-expands them; without a query only
// expanded branches are returned.
export function visibleDestinationNodes(roots, { query = "", expanded = new Set() } = {}) {
  const needle = String(query || "").trim().toLowerCase();
  let visibleKeys = null;
  if (needle) {
    visibleKeys = new Set();
    const visit = (node, ancestorMatched) => {
      const matched = ancestorMatched
        || node.path.toLowerCase().includes(needle)
        || node.name.toLowerCase().includes(needle);
      let descendantMatched = false;
      for (const child of node.children) {
        if (visit(child, matched)) descendantMatched = true;
      }
      if (matched || descendantMatched) visibleKeys.add(node.key);
      return matched || descendantMatched;
    };
    for (const root of roots || []) visit(root, false);
  }
  const isExpanded = (node) => needle
    ? visibleKeys.has(node.key)
    : expanded.has(node.key);
  const visible = [];
  const collect = (node) => {
    if (visibleKeys && !visibleKeys.has(node.key)) return;
    visible.push(node);
    if (isExpanded(node)) {
      for (const child of node.children) collect(child);
    }
  };
  for (const root of roots || []) collect(root);
  return { visible, isExpanded };
}
