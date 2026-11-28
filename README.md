# Softool Lite

Free, open-source PDF and image tools that run **entirely in your browser** — files never
leave your device. Works offline once installed as an app.

**28 tools:** compress PDFs and photos to an exact size (e.g. 200 KB, 20 KB), passport photos
with a white background, merge / split / organise / sign / protect / unlock / repair PDFs,
PDF ↔ images, background remover, upscaler, HEIC → JPG, video & audio converter, ZIP, QR codes,
JSON / JWT / password tools and a currency converter (incl. NGN).

There is **no server code** in the live site: it's plain HTML, CSS, JavaScript and WebAssembly,
so it can be hosted free on Netlify, Cloudflare Pages, Vercel or GitHub Pages.

> Need Office→PDF, AI image generation, server-side compression, an admin/branding panel and
> support? That's **Softool Pro** (self-hosted, commercial licence).

## Build

Requirements: Python 3.11+ and Node.js 18+ (build only).

```bash
python -m venv .venv && .venv\Scripts\activate     # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
npm ci                 # pinned libraries, verified by package-lock.json hashes
npm run build          # copies them to app/static/vendor (+ checksum-pinned AI model) and builds CSS
python scripts/build_lite.py --site-url https://your-domain.com
python scripts/serve_static.py      # preview dist/lite at http://localhost:8090
```

## Deploy (pick one)

**Netlify** (recommended — allows security headers): connect this repo. `netlify.toml` already
sets the build command and publishes `dist/lite`. Set the `SITE_URL` environment variable to your
domain.

**Cloudflare Pages:** connect the repo, build command
`pip install -r requirements.txt && npm ci && npm run build && python scripts/build_lite.py`,
output directory `dist/lite`, environment variable `SITE_URL`. Headers come from `dist/lite/_headers`.

**Vercel:** framework "Other", same build command, output directory `dist/lite`.
`dist/lite/vercel.json` sets the headers. Note: Vercel's free Hobby plan is for non-commercial use.

**GitHub Pages:** upload `dist/lite`. GitHub Pages can't set custom headers, so the video tools
(which need cross-origin isolation) won't work there; everything else does.

Check each host's terms before adding donations or payments.

## SEO

- Every tool has its own page (`/tools/<tool>/`) and there are landing pages for real searches
  (`/compress-pdf-to-200kb/`, `/jamb-passport-photo/` …) — see `app/landings.py`.
- `sitemap.xml`, `robots.txt`, canonical URLs, Open Graph tags and WebApplication + Breadcrumb
  structured data are generated automatically.
- Set `GOOGLE_SITE_VERIFICATION` to verify the site in Google Search Console, then submit
  `https://your-domain.com/sitemap.xml`.

## Contributing

Issues and pull requests are welcome. Tools live in `app/static/js/*-engine.js`, pages in
`app/templates/`, and the tool list in `app/tools.py`.

## Licence

MIT — see [LICENSE](LICENSE). Third-party licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
