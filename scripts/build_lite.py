"""
Build the static Lite edition (browser-only tools) into dist/lite/.

    python scripts/build_lite.py --site-url https://your-domain.com

Upload dist/lite/ to Netlify, Cloudflare Pages, Vercel or GitHub Pages.
How it works: it starts the app in "lite" mode, fetches every page through a
test client and saves the HTML, so the static site is exactly what the app
renders. Security headers are written for each host's config format.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--site-url", default=os.getenv("SITE_URL", "https://softool.netlify.app"))
    parser.add_argument("--out", default=str(ROOT / "dist" / "lite"))
    args = parser.parse_args()

    # Settings are read at import time, so set the edition first.
    os.environ["EDITION"] = "lite"
    os.environ["SITE_URL"] = args.site_url.rstrip("/")
    os.environ["ENVIRONMENT"] = "production"
    os.chdir(ROOT)

    from fastapi.testclient import TestClient

    from app.core.safeguards import build_csp
    from app.main import app
    from app.routers.pages import page_paths
    from app.tools import SUITES, tools_for

    out = Path(args.out)
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    client = TestClient(app, base_url="http://localhost")
    pages = page_paths()
    for path in pages:
        r = client.get(path, headers={"Accept": "text/html"})
        if r.status_code != 200:
            raise SystemExit(f"Page {path} returned {r.status_code}")
        target = out / path.strip("/") / "index.html" if path != "/" else out / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(r.text, encoding="utf-8")

    missing = client.get("/this-page-does-not-exist/", headers={"Accept": "text/html"})
    (out / "404.html").write_text(missing.text, encoding="utf-8")
    for name in ["sitemap.xml", "robots.txt", "manifest.webmanifest", "sw.js"]:
        (out / name).write_bytes(client.get(f"/{name}").content)

    # Static assets (skip Tailwind sources and the server's upload folder).
    shutil.copytree(ROOT / "app" / "static", out / "static",
                    ignore=shutil.ignore_patterns("src", "uploads", "*.map"))

    # ── Security headers for each host ──────────────────────────────────────
    csp = build_csp()
    common = {
        "Content-Security-Policy": csp,
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
    }
    # ffmpeg.wasm needs cross-origin isolation on the video pages.
    media_paths = [SUITES["media"].path] + [f"/tools/{t.slug}/" for t in tools_for("lite") if t.suite == "media"]
    isolated = {"Cross-Origin-Embedder-Policy": "require-corp"}

    # Netlify and Cloudflare Pages share the _headers format.
    lines = ["/*"] + [f"  {k}: {v}" for k, v in common.items()]
    for p in media_paths:
        lines += [f"{p}*", "  Cross-Origin-Embedder-Policy: require-corp"]
    lines += ["/static/*", "  Cache-Control: public, max-age=604800", "/sw.js", "  Cache-Control: no-cache"]
    (out / "_headers").write_text("\n".join(lines) + "\n", encoding="utf-8")

    vercel = {
        "cleanUrls": True,
        "trailingSlash": True,
        "headers": [{"source": "/(.*)", "headers": [{"key": k, "value": v} for k, v in common.items()]}]
        + [{"source": f"{p}(.*)", "headers": [{"key": k, "value": v} for k, v in isolated.items()]} for p in media_paths]
        + [{"source": "/static/(.*)", "headers": [{"key": "Cache-Control", "value": "public, max-age=604800"}]}],
    }
    (out / "vercel.json").write_text(json.dumps(vercel, indent=2), encoding="utf-8")
    (out / ".nojekyll").write_text("", encoding="utf-8")  # GitHub Pages: serve files as-is

    size = sum(f.stat().st_size for f in out.rglob("*") if f.is_file()) / 1024 / 1024
    print(f"Built {len(pages)} pages into {out} ({size:.1f} MB) for {args.site_url}")


if __name__ == "__main__":
    main()
