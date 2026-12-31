"""Integration checks with a built Astro site in memory. No server, API key or internet."""

from pathlib import Path
import os, mimetypes
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
screens = os.environ.get("LAB_SHOTS")
policy = next(
    line.split(": ", 1)[1]
    for line in (DIST / "_headers").read_text().splitlines()
    if "Content-Security-Policy:" in line
)


def serve(route):
    url = urlparse(route.request.url)
    if url.hostname != "lab.invalid":
        return route.abort()
    f = (DIST / url.path.lstrip("/")).resolve()
    assert f.is_relative_to(DIST)
    if f.is_dir():
        f = f / "index.html"
    if not f.is_file():
        return route.fulfill(status=404, body="Missing asset")
    route.fulfill(
        path=f,
        content_type=mimetypes.guess_type(str(f))[0] or "application/octet-stream",
        headers={"Content-Security-Policy": policy},
    )


def inspect(page, step, width):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
        step,
        width,
        "overflow",
    )
    assert page.locator("h1:visible").count() == 1
    if screens and width in [390, 1366]:
        page.screenshot(path=str(Path(screens) / f"{step}-{width}.png"), full_page=True)


def run(page, origin, width):
    errors = []
    page.set_default_timeout(6000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "console", lambda msg: errors.append(msg.text) if msg.type == "error" else None
    )
    page.goto(origin)
    page.wait_for_selector(".rt-pick")
    inspect(page, "challenge", width)
    assert "Your turn" in page.locator(".rt-result").inner_text()
    page.keyboard.press("b")
    assert '{"answer": "B"}' in page.locator(".rt-result").inner_text()
    inspect(page, "reveal", width)
    page.locator(".rt-link").click()
    page.wait_for_selector(".rt-option")
    page.locator(".rt-option").filter(has_text="Short prefix").click()
    inspect(page, "prompt", width)
    assert "X is wrong" in page.locator("#station").inner_text()
    page.locator(".rt-option").filter(has_text="Name the subject").click()
    assert "B is correct" in page.locator("#station").inner_text()
    page.locator('[data-station="bias"]').click()
    page.wait_for_selector("[data-swap]")
    for key in ["rev", "swap"]:
        page.locator(f'[data-swap="{key}"]').click()
    inspect(page, "bias", width)
    page.locator('[data-set="task"][data-value="0"]').click()
    page.locator('[data-station="arena"]').click()
    page.wait_for_selector('[data-set="view"]')
    inspect(page, "arena", width)
    for view in ["hosted", "local"]:
        page.locator(f'[data-set="view"][data-value="{view}"]').click()
        for metric in ["flip", "format", "x", "outcome"]:
            page.locator(f'[data-set="metric"][data-value="{metric}"]').click()
            page.locator('select[name="ba-condition"]').select_option("ui-2")
            inspect(page, "metrics-" + view, width if metric == "flip" else -1)
    page.locator('[data-station="ship"]').click()
    page.wait_for_selector(".sh-verdict")
    inspect(page, "ship", width)
    for b in page.locator(".sh-preset").all():
        b.click()
    field = page.locator('input[name="sh-wrong"]')
    field.fill("-3")
    assert field.get_attribute("aria-invalid") == "true"
    field.fill("12.50")
    assert field.get_attribute("aria-invalid") != "true"
    if width > 900:
        page.locator("#stage").click()
        page.keyboard.press("1")
        page.wait_for_selector(".rt-pick")
        assert page.locator("#stage").get_attribute("aria-pressed") == "true"
        page.keyboard.press("Escape")
    page.locator("#help").click()
    page.keyboard.press("Escape")
    page.locator(".dl-header .dl-links a").first.click()
    page.wait_for_selector("tbody tr")
    inspect(page, "methods", width)
    assert page.locator("table:not(.inside) tbody tr").count() == 6
    inside = page.locator(".inside tbody td").all_inner_texts()
    assert inside == ["0", "45", "42", "45", "86", "90"], inside
    assert not errors, errors
    print(width, "all stations OK")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(chromium_sandbox=True)
        for width in [1366, 390, 320, 768, 1024]:
            page = browser.new_page(
                viewport={"width": width, "height": 850}, reduced_motion="reduce"
            )
            page.route("**/*", serve)
            run(page, "https://lab.invalid/", width)
            page.close()
        browser.close()
