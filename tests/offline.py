"""Test the file:// edition even when Chromium has no network."""

from pathlib import Path
import runpy
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
run = runpy.run_path(str(root / "tests/site.py"))["run"]
with sync_playwright() as pw:
    browser = pw.chromium.launch(chromium_sandbox=True)
    for width in [1280, 390]:
        page = browser.new_page(viewport=dict(width=width, height=720), offline=True)
        page.on("requestfailed", lambda r: print("Request failed", r.url[:100]))
        run(page, (root / "offline/index.html").as_uri(), width)
        page.close()
    browser.close()
