"""Builds the static site and checks the result."""

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_static_build(tmp_path):
    out = tmp_path / "site"
    subprocess.run([sys.executable, "scripts/build_lite.py", "--site-url", "https://example.com", "--out", str(out)],
                   cwd=ROOT, check=True)
    index = (out / "index.html").read_text(encoding="utf-8")
    assert "<title>" in index and 'rel="canonical" href="https://example.com/"' in index
    for page in ["tools/compress-pdf", "tools/passport-photo", "compress-pdf-to-200kb", "jamb-passport-photo"]:
        assert (out / page / "index.html").exists(), page
    # Pro-only server tools must not appear in Lite.
    assert not (out / "tools" / "docx-to-pdf").exists()
    assert not (out / "ai-studio").exists()
    # No inline scripts (the CSP forbids them) and no third-party script hosts.
    for html in out.rglob("*.html"):
        text = html.read_text(encoding="utf-8")
        inline = [m for m in re.findall(r"<script(?![^>]*\bsrc=)([^>]*)>", text) if "json" not in m]
        assert not inline, f"inline script in {html}"
        assert "unpkg.com" not in text and "cdn.tailwindcss.com" not in text
    headers = (out / "_headers").read_text(encoding="utf-8")
    assert "Content-Security-Policy" in headers and "frame-ancestors 'none'" in headers
    assert "https://example.com/compress-pdf-to-200kb/" in (out / "sitemap.xml").read_text(encoding="utf-8")
