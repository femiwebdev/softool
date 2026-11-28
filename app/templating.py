"""Shared Jinja2 environment with site-wide globals."""

from __future__ import annotations

from fastapi.templating import Jinja2Templates

from app.config import settings
from app.tools import suites_for, tools_for

templates = Jinja2Templates(directory="app/templates")

RUNS_LABELS = {
    "browser": {
        "short": "Runs in your browser",
        "long": "Your file is processed on your device and is never uploaded.",
    },
    "server": {
        "short": "Uploaded to our server",
        "long": "Your file is sent over HTTPS to this site's server, processed, and deleted immediately. It is never shared with third parties.",
    },
    "hybrid": {
        "short": "Browser by default, server optional",
        "long": "Runs on your device by default. Only if you switch on the server option is the file uploaded, processed and deleted immediately.",
    },
}

templates.env.globals.update(
    settings=settings,
    app_name=settings.app_name,
    edition=settings.edition,
    all_tools=tools_for(settings.edition),
    suites=suites_for(settings.edition),
    runs_labels=RUNS_LABELS,
    asset_version="2.2.0",
)
