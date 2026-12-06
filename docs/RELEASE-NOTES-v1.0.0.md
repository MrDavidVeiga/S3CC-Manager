# Veiga's S3CC Manager — V1.0.0

**Status:** Stable release  
**Platforms:** Windows x64, Linux x64, macOS Intel and macOS Apple Silicon (portable ZIP builds)  
**License:** MIT — see `LICENSE.txt` and `THIRD-PARTY-NOTICES.md` in the package

## Upgrading from the betas

- The app was published as **S3CC Organizer** during the betas and is now **S3CC Manager**.
- Working data (restore manifests, quarantine, snapshots, reviews, exports) moves from the old `S3CC Organizer` folder next to your Mods folder into `S3CC Manager` the first time each part is used. If a folder cannot be moved, the old location keeps working. Old restore manifests are still accepted.
- Because the application identifier changed, theme, language and the last chosen folder return to their defaults once.

## New

### Cleanup tab
- Every package that needs attention in one list, colored by state: **conflict**, **duplicate**, **unreadable**, **encrypted Store package**, **not loaded by Resource.cfg** and **needs review**.
- A **recommendation** for each package (*Keep*, *Remove* or *Review*) with the reason:
  - In every duplicate group, including groups of three or more copies, the copy that stays is the one the game really loads (Resource.cfg coverage and load priority), then the newest version for content duplicates, then the copy already in its organized folder. The choice can be changed per group.
  - A package fully covered by a higher-priority conflict winner is marked for removal; other conflicts show which package the game uses where they overlap, or warn when the order is not guaranteed.
  - Encrypted Store packages and unreadable files are marked for removal, because the game does not load them.
- **Apply Recommendations** selects every suggested removal at once; **Move to Quarantine** moves the selection out of Mods without deleting anything. Files can be brought back from **Restore**.
- A selection that would remove every copy of a duplicate group is refused.
- **Game loading and Resource.cfg**: load order, coverage and health findings now live in this tab.

### Classification
- Fences, railings, stairs, roofs, wall styles, wall/floor patterns, terrain paints and brushes, fireplaces, foundations and fountains/pools are recognized from their catalog resources (type ids follow s3pi).
- New **Tweaks** (lighting & camera, interface, visual effects, videos, animations) and **Default Replacements** families for packages that only replace game files.
- Encrypted EA Store packages (`DBPP`) are identified with a clear explanation.
- Readable objects without a Buy/Build category (hidden objects, fixes) no longer show false "could not be interpreted" warnings.
- Renamed Mods roots such as "Mods - Copy" are recognized by their layout (Resource.cfg next to Packages).

### Tools enabled
- **Structure**: create, move and rename folders, with undo.
- **Organization** in Tools: protected folders, custom rules and keep-together groups, each explained on screen.
- **Favorites and test status** are set directly in the package details.
- **Quarantine history** is in the Restore view: bring packages back or finish an interrupted move.

### Speed
- One analysis pass serves every tab: the scan also prepares the data used for duplicates and conflicts, so those finish right after it.
- Packages are scanned in parallel.

## Improved

- The window fits small screens and high display scaling: it opens inside the usable screen area, can be made smaller, and pages scroll instead of hiding their bottom part.
- Files outside `Mods/Packages` show that they stay where they are instead of a suggested destination.
- Theme menu and window controls follow the interface language; the header matches the other S3CC tools.
- The RefPack decompressor was replaced with one adapted from Kitlith's sims3-rs (MIT); output is byte-identical.

## Fixed

- **Structure**: the Up button now works from a first-level folder.
- Tools sub-tabs no longer overlap.
