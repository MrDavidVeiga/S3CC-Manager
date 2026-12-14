# Changelog — Veiga's S3CC Manager

## [1.0.0 Beta 3] — Pre-release (2026-12-14)

**Branch:** `main` (now tracks the `single-analysis` line)
**Status:** Public beta / pre-release

Detailed release notes: `docs/RELEASE-NOTES-v1.0.0-BETA3.md`.

### Summary

`main` was updated to the `single-analysis` line — the single-analysis rework plus a WinUI 3 / version UI-parity pass aligning the Manager with the Packer and the Splitter. The entries below cover the interface changes layered on top of that line for Beta 3.

### Changed

- **Version label moved above the social divider** in the footer and **removed from the title bar** — the title bar shows the app name only; the version stays in the OS window/taskbar title.
- **Structure page rows** are now a single line with the icon aligned to the title; the "folder/file" type word was dropped and the file size is shown inline at the right.
- **Caption (window) buttons** standardized with the Packer and Splitter.
- **Standard geometry** aligned with the Packer/Splitter: header height, dropdown position, and the search field (magnifier and placeholder).
- The **no-preview image** now matches the Packer and Splitter.
- "Scan complete" is shown as a **WinUI 3 InfoBar**.
- Cleanup popup bottom spacing tidied (18px below the title bar and at the bottom in a non-maximized window).
- List header "Resources" label right-aligned like the Packer/Splitter category header; search placeholder is "Search by name, Instance ID or TGI" in all three tools.

### Build

- Portable Builds now also run on push to `main` (as in the Packer and Splitter).
- Added the Beta 3 portable release workflow; `v1.0.0-beta.3` is published from this line.

### Notes

- The merge that brought `single-analysis` into `main` resolved conflicts toward `single-analysis`, which already carried the more-developed organization handling.
