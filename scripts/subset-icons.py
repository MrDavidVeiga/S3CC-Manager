#!/usr/bin/env python3
"""Regenerate the committed Font Awesome subset used by the Manager UI.

Requires fonttools with brotli support and a local
@fortawesome/fontawesome-free install (the package is intentionally not a
runtime dependency anymore; install it temporarily to regenerate):

    npm install --no-save @fortawesome/fontawesome-free@6.7.2
    python3 scripts/subset-icons.py

Only glyphs referenced from index.html / src/*.js are kept. The generated
fonts are embedded as base64 data URIs in src/ui/icons.css.
"""

import base64
import re
import tempfile
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FA = ROOT / "node_modules" / "@fortawesome" / "fontawesome-free"
OUT_CSS = ROOT / "src" / "ui" / "icons.css"


def used_icons() -> set[str]:
    used: set[str] = set()
    sources = [ROOT / "index.html", *sorted((ROOT / "src").glob("*.js"))]
    for path in sources:
        used.update(re.findall(r"fa-([a-z0-9-]+)", path.read_text(encoding="utf-8")))
    return used - {"solid", "regular", "brands"}


def codepoints() -> dict[str, str]:
    css = (FA / "css" / "fontawesome.css").read_text(encoding="utf-8")
    return dict(re.findall(r'\.fa-([a-z0-9-]+)\s*\{\s*--fa:\s*"\\([0-9a-fA-F]+)"', css))


def subset(source: Path, target: Path, unicodes: list[str]) -> None:
    subprocess.run(
        [
            sys.executable,
            "-m",
            "fontTools.subset",
            str(source),
            f"--output-file={target}",
            "--flavor=woff2",
            "--layout-features=*",
            "--unicodes=" + ",".join(unicodes),
        ],
        check=True,
    )


def main() -> None:
    if not FA.exists():
        raise SystemExit("Install @fortawesome/fontawesome-free temporarily first.")
    icons = sorted(used_icons())
    points = codepoints()
    missing = [name for name in icons if name not in points]
    if missing:
        raise SystemExit(f"No Font Awesome codepoint for: {', '.join(missing)}")
    unicodes = ["U+" + points[name].upper() for name in icons]

    with tempfile.TemporaryDirectory() as tmp:
        solid = Path(tmp) / "solid.woff2"
        regular = Path(tmp) / "regular.woff2"
        subset(FA / "webfonts" / "fa-solid-900.ttf", solid, unicodes)
        subset(FA / "webfonts" / "fa-regular-400.ttf", regular, unicodes)
        solid_b64 = base64.b64encode(solid.read_bytes()).decode()
        regular_b64 = base64.b64encode(regular.read_bytes()).decode()

    lines = [
        "/* Font Awesome Free subset: only glyphs used by this UI.",
        " * Regenerate with scripts/subset-icons.py. License: fonts/LICENSE-FontAwesome.txt. */",
        f'@font-face{{font-family:"S3CC UI Icons";font-style:normal;font-weight:900;font-display:block;src:url(data:font/woff2;base64,{solid_b64}) format("woff2")}}',
        f'@font-face{{font-family:"S3CC UI Icons";font-style:normal;font-weight:400;font-display:block;src:url(data:font/woff2;base64,{regular_b64}) format("woff2")}}',
        ".fa-regular,.fa-solid{-moz-osx-font-smoothing:grayscale;-webkit-font-smoothing:antialiased;display:var(--fa-display,inline-block);font-family:\"S3CC UI Icons\";font-style:normal;font-variant:normal;line-height:1;text-rendering:auto}",
        ".fa-regular{font-weight:400}",
        ".fa-solid{font-weight:900}",
        ".fa-regular:before,.fa-solid:before{content:var(--fa)}",
    ]
    lines += [f'.fa-{name}{{--fa:"\\{points[name].lower()}"}}' for name in icons]
    OUT_CSS.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(icons)} icons: {', '.join(icons)}")


if __name__ == "__main__":
    main()
