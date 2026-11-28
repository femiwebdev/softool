"""
Softool Lite — the page renderer used to build the static site.

You don't deploy this as a server: run `python scripts/build_lite.py` to turn it
into plain HTML files in dist/lite/, then upload those to any static host.
For local development you can also run: uvicorn app.main:app --reload
"""

from __future__ import annotations

import os

os.environ.setdefault("EDITION", "lite")

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from starlette.exceptions import HTTPException as StarletteHTTPException  # noqa: E402

from app.config import settings  # noqa: E402
from app.core.safeguards import SecurityMiddleware  # noqa: E402
from app.routers import pages  # noqa: E402
from app.templating import templates  # noqa: E402

app = FastAPI(title=settings.app_name, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(SecurityMiddleware)
app.mount("/static", StaticFiles(directory="app/static"), name="static")
app.include_router(pages.router)


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    if exc.status_code == 404 and "text/html" in request.headers.get("accept", ""):
        return templates.TemplateResponse(
            request=request, name="404.html",
            context={"title": f"Page not found — {settings.app_name}", "meta_description": "Page not found."},
            status_code=404,
        )
    return JSONResponse({"detail": str(exc.detail)}, status_code=exc.status_code)
