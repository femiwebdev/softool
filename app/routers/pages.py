"""HTML pages, SEO endpoints (sitemap/robots), PWA files and the status page.

Every HTML page lives at a URL ending in "/" (e.g. /tools/merge-pdf/). That is
the form static hosts serve from folder/index.html, so the Pro server and the
static Lite build share the same canonical URLs. Requests without the slash get
a permanent (301) redirect.
"""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response
from starlette.concurrency import run_in_threadpool

from app.config import settings
from app.core import engines
from app.landings import LANDINGS, LANDINGS_BY_SLUG, landings_for_tool, related
from app.templating import templates
from app.tools import DEFAULT_TAB, REDIRECTS, SUITES, suites_for, tool_for_tab, tools_for, tools_for_suite

router = APIRouter()
EDITION = settings.edition
TOOLS = tools_for(EDITION)
TOOLS_BY_SLUG = {t.slug: t for t in TOOLS}
ACTIVE_SUITES = suites_for(EDITION)
LIVE_LANDINGS = [lp for lp in LANDINGS if lp.tool in TOOLS_BY_SLUG]
STATIC_PAGES = {
    "privacy": ("privacy.html", "Privacy policy",
                "Exactly which tools process files in your browser and which upload them, and what happens to your data."),
    "terms": ("terms.html", "Terms of service", "Terms for using this free toolbox."),
    "security": ("security.html", "Security", "How the site is built and protected."),
    "open-source": ("open_source.html", "Open-source licences",
                    "The open-source projects this site is built on, and their licences."),
}
if EDITION == "pro":
    STATIC_PAGES["status"] = ("status.html", "System status", "Live status of the server-side engines.")


def url(path: str) -> str:
    return f"{settings.site_url}{path}"


def brand(text: str) -> str:
    return text.replace("Softool", settings.app_name)


def page_paths() -> list[str]:
    """Every HTML page, used by the sitemap and the static Lite build."""
    return (["/"] + [s.path for s in ACTIVE_SUITES.values()] + [f"/tools/{t.slug}/" for t in TOOLS]
            + [f"/{lp.slug}/" for lp in LIVE_LANDINGS] + [f"/{p}/" for p in STATIC_PAGES])


def render_suite(request: Request, suite_id: str, tab: str | None = None, landing=None) -> HTMLResponse:
    suite = SUITES[suite_id]
    tab = tab or DEFAULT_TAB[suite_id]
    tool = tool_for_tab(suite_id, tab, EDITION)
    if suite.isolated:
        request.state.cross_origin_isolated = True
    if landing:
        title, description, canonical = brand(landing.title), landing.description, url(f"/{landing.slug}/")
    elif tool:
        title = f"{tool.name} — free online tool | {settings.app_name}"
        description, canonical = tool.description, url(f"/tools/{tool.slug}/")
    else:
        title, description, canonical = f"{suite.name} | {settings.app_name}", suite.blurb, url(suite.path)
    return templates.TemplateResponse(
        request=request,
        name=suite.template,
        context={
            "title": title,
            "meta_description": description,
            "canonical": canonical,
            "suite": suite,
            "suite_tools": tools_for_suite(suite_id, EDITION),
            "active_tab": tab,
            "active_tool": tool,
            "landing": landing,
            "related_landings": related(landing.slug) if landing else (landings_for_tool(tool.slug) if tool else []),
            "sd_enabled": settings.sd_enabled and EDITION == "pro",
        },
    )


@router.get("/", response_class=HTMLResponse)
async def home(request: Request):
    return templates.TemplateResponse(
        request=request,
        name="index.html",
        context={
            "title": f"{settings.app_name} — free PDF & image tools that keep your files private",
            "meta_description": (
                "Compress PDFs and photos to an exact KB size, make passport photos, merge, sign and convert files — "
                f"free and private. {settings.app_name} runs in your browser, so files never leave your device."
            ),
            "canonical": url("/"),
            "tool_data": [t.to_dict() for t in TOOLS],
            "popular_landings": LIVE_LANDINGS,
        },
    )


def _suite_route(suite_id: str):
    async def handler(request: Request):
        return render_suite(request, suite_id)
    return handler


for _sid, _suite in ACTIVE_SUITES.items():
    router.add_api_route(_suite.path, _suite_route(_sid), methods=["GET"], response_class=HTMLResponse,
                         name=f"suite_{_sid}")


@router.get("/tools/{slug}/", response_class=HTMLResponse)
async def tool_page(request: Request, slug: str):
    if slug in REDIRECTS:
        return RedirectResponse(f"/tools/{REDIRECTS[slug]}/", status_code=301)
    tool = TOOLS_BY_SLUG.get(slug)
    if tool is None:
        raise HTTPException(status_code=404)
    return render_suite(request, tool.suite, tool.tab)


def _static_page(name: str, title: str, description: str):
    async def handler(request: Request):
        return templates.TemplateResponse(
            request=request,
            name=name,
            context={"title": f"{title} — {settings.app_name}", "meta_description": description,
                     "canonical": url(request.url.path)},
        )
    return handler


for _slug, (_tpl, _title, _desc) in STATIC_PAGES.items():
    if _slug != "status":
        router.add_api_route(f"/{_slug}/", _static_page(_tpl, _title, _desc), methods=["GET"],
                             response_class=HTMLResponse)


@router.get("/status/", response_class=HTMLResponse)
async def status_page(request: Request):
    if EDITION != "pro":
        raise HTTPException(status_code=404)
    report = await run_in_threadpool(engines.status_report)
    return templates.TemplateResponse(
        request=request,
        name="status.html",
        context={"title": f"System status — {settings.app_name}", "meta_description": "Live status of the server engines.",
                 "canonical": url("/status/"), "report": report},
    )


@router.get("/healthz", include_in_schema=False)
async def healthz():
    return JSONResponse({"status": "ok"})


@router.get("/robots.txt", include_in_schema=False)
async def robots():
    body = f"User-agent: *\nAllow: /\nDisallow: /jobs/\n\nSitemap: {url('/sitemap.xml')}\n"
    return PlainTextResponse(body)


@router.get("/sitemap.xml", include_in_schema=False)
async def sitemap():
    today = date.today().isoformat()
    urls = "".join(f"<url><loc>{url(p)}</loc><lastmod>{today}</lastmod></url>" for p in page_paths())
    xml = f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>'
    return Response(xml, media_type="application/xml")


@router.get("/manifest.webmanifest", include_in_schema=False)
async def manifest():
    return JSONResponse({
        "name": settings.app_name,
        "short_name": settings.app_name,
        "description": "Free, private PDF and image tools that work offline.",
        "start_url": "/",
        "scope": "/",
        "display": "standalone",
        "background_color": "#08080F",
        "theme_color": "#08080F",
        "icons": [
            {"src": "/static/icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "/static/icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
            {"src": "/static/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        ],
    }, media_type="application/manifest+json")


@router.get("/sw.js", include_in_schema=False)
async def service_worker(request: Request):
    body = templates.get_template("sw.js").render()
    return Response(body, media_type="application/javascript",
                    headers={"Cache-Control": "no-cache", "Service-Worker-Allowed": "/"})


# Legacy URLs and missing trailing slashes → permanent redirects. Registered last.
@router.get("/{path:path}", include_in_schema=False)
async def fallback(request: Request, path: str):
    clean = path.strip("/")
    if clean == "ai":
        return RedirectResponse("/ai-studio/", status_code=301)
    if clean.startswith("tools/") and clean[6:] in REDIRECTS:
        return RedirectResponse(f"/tools/{REDIRECTS[clean[6:]]}/", status_code=301)
    candidate = f"/{clean}/"
    if not path.endswith("/") and candidate in set(page_paths()):
        return RedirectResponse(candidate, status_code=301)
    if path.endswith("/") and clean in LANDINGS_BY_SLUG and LANDINGS_BY_SLUG[clean] in LIVE_LANDINGS:
        lp = LANDINGS_BY_SLUG[clean]
        tool = TOOLS_BY_SLUG[lp.tool]
        return render_suite(request, tool.suite, tool.tab, landing=lp)
    raise HTTPException(status_code=404)
