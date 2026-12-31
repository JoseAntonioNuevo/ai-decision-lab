"""Package the built Astro pages as self-contained offline documents, with no server."""

from pathlib import Path
import base64, re, zipfile, sys

ROOT = Path(__file__).resolve().parents[1]
dist = ROOT / "dist"


def include(match):
    path = (dist / match[1]).resolve()
    assert path.is_relative_to(dist)
    data = path.read_text()
    if path.suffix == ".css":
        return "<style>" + data + "</style>"
    assert path.suffix == ".js"
    if "</script" in data.lower():
        raise ValueError("Unexpected inline closing tag")
    return '<script type="module">' + data + "</script>"


def bundle():
    if not (dist / "index.html").exists():
        raise SystemExit("Build the Astro site first.")
    out = ROOT / "offline"
    out.mkdir(exist_ok=True)
    icon = (
        "data:image/svg+xml;base64,"
        + base64.b64encode((dist / "lab.svg").read_bytes()).decode()
    )
    for page, name in [
        ("index.html", "index.html"),
        ("methods/index.html", "methods.html"),
    ]:
        html = (dist / page).read_text()
        html = re.sub(r'<link rel="stylesheet" href="/([^"]+)">', include, html)
        html = re.sub(r'<script type="module" src="/([^"]+)"></script>', include, html)
        html = (
            html.replace('href="/lab.svg"', 'href="' + icon + '"')
            .replace('src="/lab.svg"', 'src="' + icon + '"')
            .replace('href="/methods/"', 'href="methods.html"')
            .replace('href="/#', 'href="index.html#')
            .replace('href="/"', 'href="index.html"')
        )
        if 'src="/_astro' in html or 'href="/_astro' in html:
            raise ValueError("Missing asset")
        (out / name).write_text(html)
    with zipfile.ZipFile(
        out / "AI-Decision-Lab-offline.zip", "w", zipfile.ZIP_DEFLATED
    ) as z:
        for name in ["index.html", "methods.html"]:
            z.write(out / name, name)
        if (ROOT / "PRESENTER.md").exists():
            z.write(ROOT / "PRESENTER.md", "PRESENTER.md")


if __name__ == "__main__":
    bundle()
