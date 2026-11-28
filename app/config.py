"""
Softool runtime configuration.

Everything is read from environment variables (optionally via a .env file) so the
same code runs in development and production. See .env.example for the full list.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field

from dotenv import load_dotenv

load_dotenv()


def _bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except (TypeError, ValueError):
        return default


def _list(name: str, default: str = "") -> list[str]:
    raw = os.getenv(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    app_name: str = os.getenv("APP_NAME", "Softool")
    # "pro" = full server app; "lite" = static browser-only build (see scripts/build_lite.py)
    edition: str = os.getenv("EDITION", "pro").lower()
    # Optional donation link (e.g. a Paystack payment page) shown in the footer.
    donate_url: str = os.getenv("DONATE_URL", "")
    # Public base URL, used for canonical links and the sitemap (no trailing slash).
    site_url: str = os.getenv("SITE_URL", "http://localhost:8000").rstrip("/")
    # "production" turns on HSTS, upgrade-insecure-requests and hides debug detail.
    environment: str = os.getenv("ENVIRONMENT", "development").lower()
    # Hostnames the app answers to. "*" disables the check (development only).
    allowed_hosts: list[str] = field(default_factory=lambda: _list("ALLOWED_HOSTS", "*"))
    source_code_url: str = os.getenv("SOURCE_CODE_URL", "")
    # Google Search Console "HTML tag" verification code (the content="..." value only).
    google_site_verification: str = os.getenv("GOOGLE_SITE_VERIFICATION", "")

    # Upload limits (server-side tools only; browser tools never upload).
    max_upload_mb: int = _int("MAX_UPLOAD_MB", 500)

    # Disk protection: total space queued background jobs may use, and the free space
    # always kept on the temp disk. Uploads are refused (503) rather than filling the disk.
    max_job_storage_mb: int = _int("MAX_JOB_STORAGE_MB", 2048)
    min_free_disk_mb: int = _int("MIN_FREE_DISK_MB", 512)
    max_jobs_per_client: int = _int("MAX_JOBS_PER_CLIENT", 2)

    # Concurrency limit for heavy server work (LibreOffice, FFmpeg, rembg, PDF compression).
    max_heavy_jobs: int = _int("MAX_HEAVY_JOBS", 2)
    heavy_job_wait_seconds: int = _int("HEAVY_JOB_WAIT_SECONDS", 60)

    # Rate limits, per client IP. Format: "<count>/<seconds>".
    rate_limit_default: str = os.getenv("RATE_LIMIT_DEFAULT", "30/60")
    rate_limit_heavy: str = os.getenv("RATE_LIMIT_HEAVY", "10/60")
    rate_limit_ai: str = os.getenv("RATE_LIMIT_AI", "5/60")
    rate_limit_ai_daily: str = os.getenv("RATE_LIMIT_AI_DAILY", "50/86400")

    # Optional self-hosted Stable Diffusion backend with an AUTOMATIC1111-compatible
    # API (AUTOMATIC1111 WebUI, Forge, SD.Next). Leave empty to disable AI generation.
    sd_api_url: str = os.getenv("SD_API_URL", "").rstrip("/")
    sd_api_auth: str = os.getenv("SD_API_AUTH", "")  # "user:password" if --api-auth is set
    sd_timeout_seconds: int = _int("SD_TIMEOUT_SECONDS", 300)
    sd_upscaler: str = os.getenv("SD_UPSCALER", "R-ESRGAN 4x+")

    # Optional privacy-friendly, open-source analytics (Plausible or Umami, self-hosted).
    analytics_script_url: str = os.getenv("ANALYTICS_SCRIPT_URL", "")
    analytics_site_id: str = os.getenv("ANALYTICS_SITE_ID", "")

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def sd_enabled(self) -> bool:
        return bool(self.sd_api_url)


settings = Settings()
