"""Stamp the deployed site with a version so phones never mix old and new files.

GitHub Pages lets browsers keep each file for 10 minutes, so right after a deploy a phone can load the
new index.html with an old app.js (or the other way round). This adds ?v=<version> to the stylesheet,
the app script and every relative JS import, and shows the version in the page header.
Runs in the deploy job only; the files in the repository stay unstamped.

    python scripts/stamp_version.py web <version> <label>
"""
import re
import sys
from pathlib import Path

IMPORT = re.compile(r'((?:from|import)\s*\(?\s*")(\.{1,2}/[^"?]+\.m?js)(")')


def stamp(root: Path, version: str, label: str) -> None:
    index = root / "index.html"
    html = index.read_text(encoding="utf-8")
    html = html.replace('href="style.css"', f'href="style.css?v={version}"')
    html = html.replace('src="js/app.js"', f'src="js/app.js?v={version}"')
    html = html.replace('<span id="version"></span>', f'<span id="version">{label}</span>')
    index.write_text(html, encoding="utf-8")
    for js in (root / "js").glob("*.js"):
        src = js.read_text(encoding="utf-8")
        js.write_text(IMPORT.sub(lambda m: f"{m[1]}{m[2]}?v={version}{m[3]}", src), encoding="utf-8")


if __name__ == "__main__":
    stamp(Path(sys.argv[1]), sys.argv[2], sys.argv[3])
