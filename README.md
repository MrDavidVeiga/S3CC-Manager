# Veiga's S3CC Manager

A Windows desktop tool for **The Sims 3** to analyze, classify and organize custom content (`.package`) without deleting user files.

## Goals

The Manager is designed around five views:

- **Organize** — classify packages from their actual game resources and propose a folder structure. Scanning only reads files; nothing moves until a plan is reviewed and confirmed.
- **Cleanup** — every package that needs attention (duplicates, conflicts, unreadable or encrypted Store files, packages Resource.cfg does not load), with a recommendation of what stays and what can leave, bulk selection and quarantine. Includes the Resource.cfg load order and health findings. Clicking a duplicate or conflict opens its side-by-side details.
- **Structure** — manually create nested folders, move files/folders, rename folders and safely undo recent manual structure actions.
- **Tools** — Organization (protected folders, custom rules, keep-together groups, read-only mode), Sims3Pack→Package conversion and the analysis cache.
- **Restore** — preview and execute transactional restoration from Manager manifests.

The application is implemented in **Rust + Tauri 2 + Vite**, following the same desktop stack used by Veiga's S3CC Packer/Splitter. s3pi by Peter L Jones is used only as technical reference for known The Sims 3 resource/category information; s3pi code is not included.

## Safety principles

1. Never delete CC automatically.
2. Never call two packages duplicates only because their names or sizes match.
3. Never call two packages conflicting only because they share a pattern or resource key.
4. Show the reason for every duplicate/conflict classification.
5. Automated organization writes a restore manifest before moving files.
6. Manual Structure operations never delete or silently overwrite content and are recorded in a local operation history.
7. Restoring a previous layout must preserve files that were added later.

## Data folder

The Manager keeps its own working data (restore manifests, quarantine, snapshots, reviews, exports and workspace settings) in a `S3CC Manager` folder next to the selected Mods root, never inside the package tree.

Data created by earlier builds published as "S3CC Organizer" is moved from the old `S3CC Organizer` folder into `S3CC Manager` the first time each subfolder is used. If a folder cannot be moved, the old location keeps being used so nothing becomes unreachable. Restore manifests with the old header are still accepted.

## Language-aware taxonomy

Internal classification uses stable language-independent enums. **User-facing category labels and generated folder names follow the current interface language.**

For the same internal classification:

```text
English:
CAS/Clothing/Male/YA-A/Top/

Português:
CAS/Roupas/Masculino/Jovem Adulto-Adulto/Parte de Cima/

Español:
CAS/Ropa/Masculino/Adulto Joven-Adulto/Parte Superior/
```

Changing the interface language never changes resource identity or the meaning of an existing restore manifest. New organization operations use the current interface language.

## Reversible folder organization

Before organization, the app records the previous layout in a human-readable `.txt` restore manifest. Each tracked file stores:

- original relative path;
- categorized relative path;
- SHA-256;
- size.

When restoring:

- files known by the manifest return to their previous paths;
- files added after organization are **not deleted**;
- those new files are moved under a localized safe folder while preserving their relative subfolders:
  - English: `Not Categorized`
  - Português: `Não Categorizado`
  - Español: `Sin categorizar`
- the "not categorized" folder follows the interface language active at restore time;
- destination collisions are handled conservatively and surfaced to the user.

See [docs/RESTORE-MANIFEST.md](docs/RESTORE-MANIFEST.md).

## First scan milestone

The first read-only scanner is now implemented. It recursively reads `.package` files, parses DBPF indexes/resources, detects CASP and OBJD catalog resources, and produces localized suggested destinations without moving files.

See [docs/FIRST-SCAN-MILESTONE.md](docs/FIRST-SCAN-MILESTONE.md).

## Manager Planner milestone

The read-only Manager Planner is implemented. It previews selected file moves, checks SHA-256 collisions, calculates folders to create and generates the restore-manifest text without touching the filesystem.

See [docs/MANAGER-PLANNER.md](docs/MANAGER-PLANNER.md).

## Organization execution and Restore

Transactional organization and Restore are now implemented behind mandatory preflight checks. Organization writes a complete baseline TXT manifest before moves; Restore verifies SHA-256 identities, handles later-added packages through the localized Not Categorized folder, and performs rollback on execution failure.

See [docs/ORGANIZATION-EXECUTION.md](docs/ORGANIZATION-EXECUTION.md) and [docs/RESTORE-MANIFEST.md](docs/RESTORE-MANIFEST.md).

## Duplicates analyzer

The read-only Duplicates engine is implemented. It separates byte-identical packages, normalized-content duplicates, retextures, recategorized variants and related variants using decompressed resource fingerprints.

See [docs/DUPLICATES-ANALYZER.md](docs/DUPLICATES-ANALYZER.md).

## Conflicts analyzer

The read-only conflict engine is implemented. It indexes shared TGIs, compares decompressed payload hashes, distinguishes identical shared resources from visual/catalog/gameplay/script/text overrides, and adds conservative Resource.cfg priority evidence.

See [docs/CONFLICTS-ANALYZER.md](docs/CONFLICTS-ANALYZER.md) and [docs/RESOURCE-CFG.md](docs/RESOURCE-CFG.md).

## Package family classifier

The scanner now recognizes safe non-CASP/OBJD families by authoritative resource types: skin tones, hair tones, sliders/morphs, patterns, script mods, tuning and localization. Ambiguous resource families remain Needs Review.

See [docs/PACKAGE-FAMILY-CLASSIFIER.md](docs/PACKAGE-FAMILY-CLASSIFIER.md).

## Analysis UX and cache

Long-running Scan, Duplicates and Conflicts operations now expose progress and cooperative cancellation. Resource/file fingerprints are cached persistently, Restore shows manifest history, and every scanned package can expose on-demand technical TGI/compression/hash details.

See [docs/ANALYSIS-UX-CACHE.md](docs/ANALYSIS-UX-CACHE.md).

Technical Details also exposes on-demand mesh/polycount analysis for CAS GEOM and object MLOD/MODL resources. See [docs/MESH-POLYCOUNT.md](docs/MESH-POLYCOUNT.md).

## Pre-build hardening

The application now persists UI preferences, supports a resizable sidebar, exposes safe file-manager navigation, shows cache/performance diagnostics, displays technical classification evidence in the Planner, blocks Restore across different Mods roots, supports persistent Intentional Override decisions plus session-only ignore marks, and provides reversible duplicate Quarantine outside Packages with SHA-256 preflight, rollback, manifest history and explicit restore.

See [docs/PREBUILD-HARDENING.md](docs/PREBUILD-HARDENING.md).

Interrupted Quarantine and Restore operations now expose a cautious recovery action in History. The ZIP corpus census is available as a read-only local tool; see [docs/CORPUS-VALIDATION-PLAN.md](docs/CORPUS-VALIDATION-PLAN.md).

## Persistent reviews and audit reports

Intentional Conflict overrides can now be saved locally using content-stable package SHA-256 decision keys, while `Ignored This Session` remains temporary. The app can also export a complete Markdown + JSON audit snapshot covering classifications, duplicates, conflicts and review decisions.

See [docs/PERSISTENT-REVIEWS-AUDIT-REPORTS.md](docs/PERSISTENT-REVIEWS-AUDIT-REPORTS.md).

## Manual Structure manager

The Structure tab can create nested folders, move files or folders between folders, and rename folders inside the selected Mods root. All operations reject path traversal and destination overwrite, and successful actions are recorded in the manual-operations audit log.

See [docs/MANUAL-STRUCTURE-MANAGER.md](docs/MANUAL-STRUCTURE-MANAGER.md).

## Advanced tools

The Tools workspace adds profiles and custom organization rules, protected folders, per-package tags/test status/favorites, Keep Together groups, read-only mode, before/after plan visualization, manual undo, empty-folder reporting, Resource.cfg coverage/load-order inspection, Mods snapshots, two-root comparison, safe New CC Inbox import, technical TGI/SHA search, package comparison, conservative dependency evidence, selection export and unified operation history.

Free-form package notes are intentionally not included in this phase.

See [docs/ADVANCED-TOOLS.md](docs/ADVANCED-TOOLS.md).

## Release roadmap

Public releases are intentionally staged so each minor version adds a meaningful new capability even when development code is already ahead.

Planned progression:

- **v1.0.0** — Manager + Duplicates + Conflicts + Restore + Sims3Pack → Package, plus Structure + Undo, Health + Resource.cfg, and Organization rules + Keep Together (originally planned for v1.1.0–v1.4.0).
- **v1.5.0** — Technical Search + Package Compare + Dependencies.
- **v1.6.0** — Advanced Mesh Analyzer.
- **v1.7.x–v1.9.x** — reserved for meaningful capabilities discovered through real testing and beta feedback.
- **v2.0.0** — CC Catalog ecosystem + Packer ↔ Manager ↔ Missing CC Links integration.

The product direction is to go beyond a CAS-only catalog: the Manager should understand, diagnose, organize and safely maintain the wider TS3 custom-content library.

See [docs/RELEASE-ROADMAP.md](docs/RELEASE-ROADMAP.md).

## Status

The repository is organized around four layers:

```text
UI
 └─ Tauri commands
     ├─ package scanner + family classifier
     ├─ resource/classification engine
     ├─ duplicate + conflict analyzers
     ├─ planner + organization + restore/manifest engine
     ├─ manual Structure + review/audit persistence
     └─ advanced Tools workspace + local workspace metadata
```

Implemented in code:

- CASP/OBJD scanning and localized organization destinations;
- additional package-family classification for skins, hair tones, sliders/morphs, patterns, scripts, tuning and localization;
- read-only Duplicates analysis;
- read-only Conflicts analysis with conservative Resource.cfg priority evidence;
- organization Planner;
- transactional organization execution with full baseline manifest;
- transactional Restore with rollback and preservation of later-added packages;
- manual Structure management for nested folder creation, file/folder moves and folder renaming;
- persistent Intentional Override decisions keyed by package SHA-256 pairs;
- Markdown + JSON audit reports including manual Structure history;
- profiles, rules and protected folders;
- favorites and test status, set from the package details and stored by SHA-256;
- Keep Together package groups;
- global read-only protection for the selected Mods tree;
- manual Structure undo and empty-folder detection/removal;
- Resource.cfg coverage and load-order inspection;
- SHA-256-stable manual review destinations for unresolved packages;
- dependency-based Keep Together group suggestions requiring explicit approval;
- reversible duplicate Quarantine with a durable manifest, no-overwrite transfer, rollback, restore from the Restore view and interrupted-transaction recovery;
- advanced TGI/SHA technical search and TXT/CSV/JSON selection export;
- on-demand GEOM/MLOD/MODL vertex and triangle/polycount analysis with LOD-aware summaries;
- Sims3Pack conversion with localized manifest naming, CASP fallback, set splitting and no-overwrite output;
- side-by-side normalized package comparison;
- conservative package dependency evidence;
- quarantine and restore history in the Restore view;
- Windows Explorer-style checkbox selection with Ctrl+click and Shift+click ranges;
- already-organized packages leaving the pending list after a rescan;
- guided custom rules with live match preview, explicit priority and plain-language guidance;
- global progress popups for Scan, Duplicates and Conflicts, visible from every tab.

Validated so far:

- the frontend builds successfully;
- the Rust test suite passes (125 tests);
- portable builds succeed for all eight targets: Windows x64/x86/ARM64, Linux x64/x86/ARM64 and macOS Intel/Apple Silicon;
- portable package contents and SHA-256 checksums are verified after each build.

Still pending before release:

- runtime validation of write actions through the compiled application on Windows, including organize, restore and quarantine flows;
- large mixed Mods-folder performance testing;
- analyzing the already-supplied Store and mixed ZIPs at the resource/payload level;
- additional authoritative package-family classifiers only when real samples prove safe resource-level rules;
- final release packaging and publication after runtime validation.

## License and credits

Veiga's S3CC Manager is released under the [MIT License](LICENSE.txt) — Copyright (c) 2026 Veiga Sims.

- **Kitlith** and **Ticki** — the RefPack decompressor is adapted from Kitlith's [sims3-rs](https://github.com/kitlith/sims3-rs) (MIT).
- **Peter L Jones** — [s3pi](https://sourceforge.net/projects/sims3tools/), the reference for the package format, catalog types and Buy/Build categories.

See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for details.
