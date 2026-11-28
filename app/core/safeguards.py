"""
Softool server safeguards.

1. `heavy_job_slot()` – limits how many CPU-heavy jobs (LibreOffice, FFmpeg,
   rembg, PDF compression) run at once, so one visitor cannot starve the server.
2. `SecurityMiddleware` – a pure ASGI middleware that
   - enforces the upload size limit while the body streams in (works even when
     Content-Length is missing or wrong, e.g. chunked uploads),
   - rejects cross-site POSTs from other websites (Origin check),
   - sets hardened security headers and a strict Content-Security-Policy.
"""

from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import settings

# ---------------------------------------------------------------------------
# Concurrency limit for heavy work
# ---------------------------------------------------------------------------
_heavy_semaphore: asyncio.Semaphore | None = None


def _semaphore() -> asyncio.Semaphore:
    # Created lazily so it binds to the running event loop.
    global _heavy_semaphore
    if _heavy_semaphore is None:
        _heavy_semaphore = asyncio.Semaphore(settings.max_heavy_jobs)
    return _heavy_semaphore


@asynccontextmanager
async def heavy_job_slot():
    sem = _semaphore()
    try:
        await asyncio.wait_for(sem.acquire(), timeout=settings.heavy_job_wait_seconds)
    except asyncio.TimeoutError:
        raise HTTPException(
            status_code=503,
            detail="The server is busy with other conversions. Please try again in a minute.",
        ) from None
    try:
        yield
    finally:
        sem.release()


# ---------------------------------------------------------------------------
# Security middleware
# ---------------------------------------------------------------------------
UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
# Allow a little room above the file limit for multipart framing and form fields.
BODY_OVERHEAD = 2 * 1024 * 1024

# External origins the browser is allowed to contact (exchange rates only).
CURRENCY_API_ORIGINS = ["https://cdn.jsdelivr.net", "https://latest.currency-api.pages.dev"]


class _BodyTooLarge(Exception):
    pass


def _origin_of(url: str) -> str:
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}" if parts.scheme and parts.netloc else ""


def build_csp() -> str:
    connect = ["'self'", *CURRENCY_API_ORIGINS]
    # All scripts are files on this site; there are no inline <script> blocks.
    script = ["'self'",
              # Alpine.js evaluates x-data/x-on expressions with Function().
              "'unsafe-eval'",
              # ffmpeg.wasm and pdf.js load their own workers/cores via blob: URLs.
              "'wasm-unsafe-eval'", "blob:"]
    analytics_origin = _origin_of(settings.analytics_script_url)
    if analytics_origin:
        script.append(analytics_origin)
        connect.append(analytics_origin)
    directives = [
        "default-src 'self'",
        f"script-src {' '.join(script)}",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "media-src 'self' blob:",
        "font-src 'self'",
        f"connect-src {' '.join(connect)} blob: data:",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ]
    if settings.is_production:
        directives.append("upgrade-insecure-requests")
    return "; ".join(directives)


class SecurityMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.max_body = settings.max_upload_bytes + BODY_OVERHEAD

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
        method = scope["method"]

        # 1. Fast reject on declared size.
        declared = headers.get("content-length")
        if declared is not None:
            if not declared.isdigit():
                await self._reject(send, 400, "Invalid Content-Length header.")
                return
            if int(declared) > self.max_body:
                await self._reject(send, 413, self._too_large_message())
                return

        # 2. Block other websites from making visitors' browsers POST to us.
        if method in UNSAFE_METHODS:
            origin = headers.get("origin")
            host = headers.get("host", "")
            if origin and origin != "null" and urlsplit(origin).netloc != host:
                await self._reject(send, 403, "Cross-site requests are not allowed.")
                return

        scope.setdefault("state", {})

        received = 0
        response_started = False

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_body:
                    raise _BodyTooLarge()
            return message

        async def send_with_headers(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
                raw = list(message.get("headers", []))
                existing = {k.lower() for k, _ in raw}
                for key, value in self._security_headers(scope).items():
                    if key.encode() not in existing:
                        raw.append((key.encode(), value.encode()))
                message["headers"] = raw
            await send(message)

        try:
            await self.app(scope, limited_receive, send_with_headers)
        except _BodyTooLarge:
            if not response_started:
                await self._reject(send, 413, self._too_large_message())

    def _security_headers(self, scope: Scope) -> dict[str, str]:
        state = scope.get("state", {})
        h = {
            "x-content-type-options": "nosniff",
            "x-frame-options": "DENY",
            "referrer-policy": "strict-origin-when-cross-origin",
            "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
            "cross-origin-opener-policy": "same-origin",
            "cross-origin-resource-policy": "same-origin",
            "x-permitted-cross-domain-policies": "none",
            "content-security-policy": build_csp(),
        }
        if state.get("cross_origin_isolated"):
            # Needed by ffmpeg.wasm (SharedArrayBuffer). Safe because every script
            # on these pages is self-hosted.
            h["cross-origin-embedder-policy"] = "require-corp"
        if settings.is_production:
            h["strict-transport-security"] = "max-age=63072000; includeSubDomains"
        return h

    def _too_large_message(self) -> str:
        return f"File is too large. The limit is {settings.max_upload_mb} MB."

    async def _reject(self, send: Send, status: int, detail: str) -> None:
        body = json.dumps({"detail": detail}).encode()
        await send({
            "type": "http.response.start",
            "status": status,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(body)).encode()),
                (b"connection", b"close"),
                (b"x-content-type-options", b"nosniff"),
            ],
        })
        await send({"type": "http.response.body", "body": body})
