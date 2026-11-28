"""
Detection of the optional open-source engines the server can use.

Nothing here is required to start the app: tools whose engine is missing say so
clearly instead of failing with a stack trace. `/status` shows the live result.
"""

from __future__ import annotations

import logging
import os
import shutil
import threading
import time
from functools import lru_cache

import httpx

from app.config import settings

log = logging.getLogger("softool.engines")


@lru_cache(maxsize=1)
def soffice_binary() -> str | None:
    """LibreOffice (MPL-2.0) executable, used for Office → PDF conversion."""
    found = shutil.which("soffice") or shutil.which("libreoffice")
    if found:
        return found
    candidates = [
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
        "/usr/bin/soffice",
        "/usr/lib/libreoffice/program/soffice",
        "/Applications/LibreOffice.app/Contents/MacOS/soffice",
    ]
    return next((p for p in candidates if os.path.exists(p)), None)


@lru_cache(maxsize=1)
def ffmpeg_binary() -> str | None:
    """FFmpeg (LGPL/GPL) executable, used for server-side video watermark removal."""
    return shutil.which("ffmpeg")


# --- rembg (MIT) background removal -----------------------------------------
_rembg_lock = threading.Lock()
_rembg_session = None
_rembg_error: str | None = None


_rembg_import_ok = False


def rembg_installed() -> bool:
    """True once rembg imports. Failures are logged and retried on the next call."""
    global _rembg_import_ok
    if _rembg_import_ok:
        return True
    try:
        import rembg  # noqa: F401
    except BaseException as exc:  # noqa: BLE001 - can fail on missing native DLLs, or sys.exit()
        log.warning("Background removal unavailable: rembg failed to import (%s: %s)", type(exc).__name__, exc)
        return False
    _rembg_import_ok = True
    return True


def rembg_session():
    """Load the U²-Net model once and reuse it (blocking; call from a thread)."""
    global _rembg_session, _rembg_error
    with _rembg_lock:
        if _rembg_session is None and _rembg_error is None:
            try:
                from rembg import new_session

                _rembg_session = new_session(os.getenv("REMBG_MODEL", "u2net"))
            except Exception as exc:  # noqa: BLE001
                _rembg_error = str(exc)
                log.error("rembg failed to load: %s", exc)
        return _rembg_session


# --- Stable Diffusion backend (optional, self-hosted) ------------------------
_sd_cache: tuple[float, bool] = (0.0, False)


def sd_reachable() -> bool:
    """Is the configured AUTOMATIC1111-compatible backend answering? Cached 60 s."""
    global _sd_cache
    if not settings.sd_enabled:
        return False
    checked_at, ok = _sd_cache
    if time.monotonic() - checked_at < 60:
        return ok
    try:
        auth = tuple(settings.sd_api_auth.split(":", 1)) if settings.sd_api_auth else None
        r = httpx.get(f"{settings.sd_api_url}/sdapi/v1/options", timeout=3, auth=auth)
        ok = r.status_code == 200
    except httpx.HTTPError:
        ok = False
    _sd_cache = (time.monotonic(), ok)
    return ok


def status_report() -> dict:
    return {
        "libreoffice": bool(soffice_binary()),
        "ffmpeg": bool(ffmpeg_binary()),
        "rembg": rembg_installed(),
        "stable_diffusion_configured": settings.sd_enabled,
        "stable_diffusion_online": sd_reachable() if settings.sd_enabled else False,
    }
