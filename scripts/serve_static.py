"""
Preview the static Lite build locally, with the same headers Netlify/Cloudflare apply.

    python scripts/serve_static.py            # serves dist/lite on http://localhost:8090
"""

from __future__ import annotations

import fnmatch
import http.server
import sys
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "dist" / "lite"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8090


def load_rules() -> list[tuple[str, dict[str, str]]]:
    rules, current = [], None
    for line in (ROOT / "_headers").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith(" "):
            current = (line.strip(), {})
            rules.append(current)
        elif line.strip() and current:
            key, _, value = line.strip().partition(": ")
            # Local preview is plain http, so don't force https.
            current[1][key] = value.replace("; upgrade-insecure-requests", "")
    return rules


RULES = load_rules()


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".wasm": "application/wasm", ".mjs": "text/javascript", ".webmanifest": "application/manifest+json"}

    def end_headers(self):
        path = self.path.split("?")[0]
        for pattern, headers in RULES:
            if fnmatch.fnmatch(path, pattern):
                for k, v in headers.items():
                    if k != "Strict-Transport-Security":
                        self.send_header(k, v)
        super().end_headers()

    def send_error(self, code, message=None, explain=None):
        if code == 404 and (ROOT / "404.html").exists():
            body = (ROOT / "404.html").read_bytes()
            self.send_response(404)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().send_error(code, message, explain)


if __name__ == "__main__":
    print(f"Serving {ROOT} on http://localhost:{PORT}")
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(ROOT))).serve_forever()
