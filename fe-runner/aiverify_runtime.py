"""
ai-verify FE test runtime (C14 + C16).

Imported by generated Playwright tests:
    from aiverify_runtime import start, capture_on_failure

Responsibilities:
  - C16 browserAuth: read BROWSER_AUTH_JSON (set by the executor from the
    project's uiAuthConfig) and inject cookie / localStorage before navigation.
  - C14 artifact capture: on failure, write screenshot + DOM snapshot + Playwright
    trace into /artifacts/ (a rw mount the executor reads back).

Tests wrap their body in try/except and call capture_on_failure() on any
exception, so the platform always gets a failure bundle even for plain-script
runs (no pytest fixture needed).
"""
import json
import os
import pathlib

ARTIFACTS = pathlib.Path("/artifacts")


def _inject_auth(context, base_url):
    """Inject browser login state from BROWSER_AUTH_JSON (C16)."""
    raw = os.environ.get("BROWSER_AUTH_JSON", "").strip()
    if not raw:
        return
    try:
        cfg = json.loads(raw)
    except Exception:
        return
    strat = cfg.get("strategy")
    # Derive the cookie domain from the target URL (localhost by default).
    from urllib.parse import urlparse

    domain = urlparse(base_url).hostname or "localhost"
    if strat == "jwt-cookie" and cfg.get("token") and cfg.get("cookieName"):
        context.add_cookies(
            [
                {
                    "name": cfg["cookieName"],
                    "value": cfg["token"],
                    "domain": cfg.get("domain", domain),
                    "path": "/",
                }
            ]
        )
    elif strat == "local-storage" and cfg.get("token") and cfg.get("key"):
        key = json.dumps(cfg["key"])
        val = json.dumps(cfg["token"])
        context.add_init_script(f"localStorage.setItem({key}, {val});")
    # login-flow is left to the test (it must drive the login UI itself).


def start(playwright, target_url, headless=True):
    """Launch Chromium + a context with auth injected and tracing on. Returns (browser, context, page)."""
    browser = playwright.chromium.launch(
        headless=headless, args=["--no-sandbox", "--disable-dev-shm-usage"]
    )
    context = browser.new_context()
    _inject_auth(context, target_url)
    context.tracing.start(screenshots=True, snapshots=True, sources=True)
    page = context.new_page()
    return browser, context, page


def capture_on_failure(context, page, label="failure"):
    """Write screenshot + DOM + trace to /artifacts/. Best-effort, never raises."""
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    try:
        page.screenshot(path=str(ARTIFACTS / f"{label}.png"), full_page=True)
    except Exception:
        pass
    try:
        (ARTIFACTS / f"{label}.dom.html").write_text(page.content(), encoding="utf-8")
    except Exception:
        pass
    try:
        context.tracing.stop(path=str(ARTIFACTS / "trace.zip"))
    except Exception:
        pass
