# Advanced Manager Tools

This phase extends Veiga's S3CC Manager without adding package notes.

## Tools workspace

The sixth main view, **Tools**, groups advanced features into focused subtabs so the main navigation stays compact.

### Profiles & Rules

The Manager stores per-root workspace settings outside the selected package tree.

A profile can define:

- a destination prefix;
- custom rules.

Custom rules may match:

- classified category;
- classified subcategory;
- authoritative detected resource family;
- package filename text;
- current relative-path text.

A matching rule changes only the proposed destination. It never changes the technical classification.

In the interface, category, subcategory and detected-resource criteria are
picked from values present in the current scan, so a rule cannot silently
never match because of free-text or language differences. The form previews
how many scanned packages match, how many an earlier rule already captures,
and warns before saving a rule with no criteria. Rules show their priority
(first enabled match wins), can be reordered with up/down controls, and can
be edited in place instead of deleted and recreated.

Every custom destination still passes the Planner's Windows path and traversal validation.

### Protected folders

Protected folders are managed from the Organizer's "Don't move these
folders" bar, which opens a checklist of the folders found in the scan as a checkbox tree (Shift+click applies the same
state to a visible range). Choose folder adds a real folder inside Mods;
existing name-only entries remain in the tree and can be removed. A protected folder and its descendants are blocked from automatic Planner moves.

The files remain visible to Scan, Duplicates, Conflicts, Health and technical tools.

### Read-only mode

Read-only mode blocks modifications to the selected Mods tree:

- automatic organization;
- Restore execution;
- Structure create/move/rename/undo;
- Inbox import;
- empty-folder removal;
- Compress writes whose output would be inside the selected Mods root
  (writing to an explicitly chosen folder outside the root remains allowed).

Analysis remains available.

Manager metadata, reports, cache and snapshots are stored outside the selected package tree and may still be updated.

### Compress

Tools > Compress analyzes one or more `.package` files (or a folder,
recursively) before writing: current size, estimated size and savings, and
compressed/stored resource counts. Stored resources are compressed with the
same RefPack compressor the Splitter and s3pe use (flag `0xFFFF`); resources
that are already compressed keep their original bytes, and incompressible or
tiny resources stay stored. Every written package is reloaded and verified
resource by resource (TGI/order/sizes and decompressed payload) before it is
committed. By default output goes to a chosen destination folder or beside
the original with a `_compressed` suffix and never overwrites an existing
file; replacing originals in place requires explicit confirmation and leaves
a `.before-compression.package` backup beside each original.

## Package metadata

Package-local metadata is stored by SHA-256 rather than being written into the package.

Available fields:

- tags;
- test status: Untested / Working / Problem / Removed;

No free-form package notes are implemented in this phase.

Tags and status participate in Manager search.

## Before / After tree

The Planner displays the current and proposed relative paths side by side before organization.

This is a visualization only; the normal preflight, manifest and collision checks remain authoritative.

## Manual Undo

Structure history can undo the most recent reversible manual action.

Supported:

- create folder — only if the created folder is still empty;
- move — only if the recorded source is free;
- rename folder — only if the recorded source is free.

Undo never overwrites content.

Automated organization is reversed through the existing Restore system instead.

## Empty folders

Health analysis reports recursively empty folder trees separately from
Problems Found, grouped under their topmost folder. Empty folders are
housekeeping and do not affect game loading.

Removal is always an explicit, confirmed user action (one tree or all
unprotected trees) and succeeds only when the tree is still recursively empty
except for OS junk files (`desktop.ini`, `Thumbs.db`, `.DS_Store`) at execution
time. Protected folders are kept and enforced in the backend. Organizer
cleanup removes only source folders emptied by its own moves, never unrelated
or protected empty folders.

## Resource.cfg and Load Order

Health analysis parses supported Resource.cfg directives:

- Priority;
- PackedFile.

It displays:

- each PackedFile rule;
- source line;
- priority;
- package coverage;
- package depth;
- the matching rule.

Advanced traversal/conditional directives remain conservative and mark precedence as unreliable.

Uncovered packages are grouped by top-level folder in Problems Found. For each
group the user may explicitly choose to append the exact previewed
`Priority`/`PackedFile` lines for the observed depths (Packages/custom 500,
Overrides 1000; timestamped backup first, comments and newline style preserved)
or, for a non-standard top-level folder, move it into `Packages\<Folder>` with
collision blocking and no overwrites. Resource.cfg is never edited and folders
are never moved automatically; advanced Scan/Select/End/StopScan directives,
protected folders and read-only mode block the relevant fix.

Conflict pair load-order evidence continues to use the existing Conflict analyzer.

## Mods Health

The health report includes:

- total packages;
- readable / unreadable DBPF packages;
- empty folders;
- packages not covered by the supported Resource.cfg rules;
- .package files found outside the selected root in the nearby Mods tree.

The tool reports facts; it does not delete packages automatically.

## Snapshots

A snapshot stores:

- relative path;
- size;
- whole-file SHA-256.

It does not copy package contents.

Comparing a snapshot to current state reports:

- added;
- removed;
- modified;
- moved.

A move is reported only when the SHA-256 correspondence is unambiguous one-to-one. Duplicate hashes remain added/removed instead of being guessed as moves.

## Compare two Mods folders

Two roots can be compared using the same path + SHA-256 model as snapshots.

Neither root is modified.

## Inbox / New CC

An external folder can be scanned before importing packages into:

```text
<selected root>\New CC\...
```

Safety rules:

- source Inbox must be outside the selected Mods root and its parent tree;
- only readable DBPF .package files are import-ready;
- the relative Inbox subfolder structure is preserved;
- existing destinations block the whole preflight;
- source files are copied, not moved;
- every copy is verified by SHA-256 + size;
- partial copies are rolled back when the copy stage fails;
- read-only mode blocks execution;
- audit manifest logging is best effort after a successful verified import.

## Technical Search

Supported query forms:

```text
type:034AEECB
group:00000000
instance:0123456789ABCDEF
sha:ABC123
free text
```

Results can be exported as TXT, CSV or JSON.

If no technical-search rows are selected, export can use the current Manager package selection.

## Side-by-side package comparison

Two packages can be compared by normalized TGI keys and decompressed payload SHA-256.

Each resource is reported as:

- identical;
- changed;
- only left;
- only right.

Unreadable/undecodable packages are rejected rather than being shown as empty comparisons.

## Conservative dependencies

Dependency analysis scans known reference-bearing resource families and searches their decompressed payloads for exact 16-byte little-endian TGI references that resolve to resources in another package.

These are **potential dependency relationships**, not a claim that the target is functionally required.

False positives remain possible because not every binary occurrence of a TGI is semantically a dependency.

The evidence includes:

- source package;
- source resource;
- target package;
- target resource;
- payload offset.

## Unified History

The History subtab merges:

- manual Structure operations;
- Restore/organization manifests;
- snapshots;
- Inbox import manifests.

Timestamps use a common RFC3339 representation where available.

## Audit Report

Audit JSON/Markdown now also captures the available state for:

- workspace profiles/rules/protected folders;
- tags/status;
- Mods Health;
- snapshots and current snapshot comparison;
- conservative dependencies;
- operation history;
- Inbox scan/import preview.

## Safety boundary

No feature in this phase automatically deletes a .package.

The only delete-like action is explicit removal of a folder that is verified empty immediately before removal.


## Manual Review classifications

Unknown, Mixed and Needs Review packages can be assigned an explicit destination from the package preview.

The decision:

- is stored by whole-file SHA-256;
- never writes into the package;
- survives rename/move while the package content remains identical;
- is invalidated naturally when package bytes change;
- is identified as `ManualReview` evidence in later scans;
- never overrides a later authoritative automatic classification.

Manual destinations are validated against traversal and Windows-invalid/reserved folder names before being stored.

## Reversible Duplicate Quarantine

Exact/content duplicate selections can now move to:

```text
<Packages parent>\S3CC Manager\Quarantine\<session>\...
```

Execution requires a fresh preflight and:

- respects read-only mode;
- never overwrites an existing destination;
- re-verifies source SHA-256 + size immediately before moving;
- verifies the quarantined file after every move;
- rolls back completed moves if any later move fails;
- writes a JSON quarantine manifest with transaction status;
- appears in Unified History.

A completed quarantine can be restored from History. Restore verifies the original Mods root, refuses occupied original destinations, verifies quarantined SHA-256 + size, restores transactionally, and marks the manifest `RESTORED`.

No quarantine action deletes a package.
