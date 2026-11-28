# SEO playbook

## What's built in

| Item | Where |
|---|---|
| One page per tool, clean URLs ending in `/` | `/tools/<tool>/` |
| Landing pages for real searches | `app/landings.py` → `/compress-pdf-to-200kb/` etc. |
| Unique `<title>` (≤ 60 chars) and meta description (120–155 chars) per page | `app/tools.py`, `app/landings.py` |
| Canonical URL, Open Graph tags | `app/templates/base.html` |
| Structured data: WebApplication (free offer) + BreadcrumbList | `base.html` |
| How-to steps, tips, FAQs and "related sizes" links on each page | `_macros.html` → `howto()` |
| Home page links to every landing page ("Popular tasks") | `index.html` |
| `sitemap.xml`, `robots.txt`, 301 redirects for old/no-slash URLs | `app/routers/pages.py` |
| Fast pages: static HTML, small CSS, scripts deferred, heavy engines load only when used | — |
| Installable PWA (works offline) | `manifest.webmanifest`, `sw.js` |

## Keyword map (Google autocomplete, Nigeria, Nov 2026)

Autocomplete shows what people really type, in rough order of popularity, but **not**
monthly volumes. Use Google Keyword Planner for volumes (see below).

| Search intent | Example queries | Page |
|---|---|---|
| PDF to a size | compress pdf to 200kb / 100kb / 500kb / 1mb | `/compress-pdf-to-<size>/` |
| Image to a size | compress image to 20kb / 50kb / 10kb / 100kb; resize image to 20kb | `/compress-image-to-<size>kb/`, `/reduce-image-size-in-kb/` |
| Passport photos | jamb passport background, waec passport size, nysc passport size, passport photo maker | `/jamb-passport-photo/`, `/waec-passport-photo/`, `/nysc-passport-photo/`, `/passport-photo-maker/` |
| Convert | jpg to pdf, image to pdf, heic to jpg | `/jpg-to-pdf/`, `/tools/images-to-pdf/`, `/tools/heic-to-jpg/` |
| Sign | signature on pdf | `/add-signature-to-pdf/` |
| Background | remove background from image | `/tools/background-remover/` |
| Not built yet (high demand) | pdf to word, convert image to text (OCR) | candidates for the next tools |

## Launch checklist

1. Deploy, then open **Google Search Console** → add your domain → choose the "HTML tag" method →
   copy only the `content="…"` value into `GOOGLE_SITE_VERIFICATION` → rebuild/redeploy → Verify.
2. In Search Console → Sitemaps → submit `https://your-domain.com/sitemap.xml`.
3. Use URL Inspection → "Request indexing" for the home page and the top 5 landing pages.
4. Add the site to **Bing Webmaster Tools** (it can import from Search Console).
5. After 2–4 weeks, check Search Console → Performance: find queries with many impressions but
   few clicks, and improve those pages' titles and descriptions.

## Getting real search volumes (Keyword Planner)

Keyword Planner is free but needs a Google Ads account (you can create one without running ads:
choose "Switch to Expert mode" → "Create an account without a campaign"). Then Tools → Keyword
Planner → "Get search volume and forecasts", location Nigeria, and paste the queries above.
Prioritise new landing pages by volume.

## Adding a landing page

Add one `Landing(...)` entry in `app/landings.py` (title, H1, description, intro, preset, tips,
FAQs). The page, sitemap entry and internal links are generated automatically. Only add a page
for a genuinely different task — near-duplicate pages can hurt rankings.

## Earning links (off-page SEO)

- Share specific landing pages where people ask (student WhatsApp/Telegram groups, Nairaland
  education and jobs sections, X/Twitter replies to "how do I reduce my passport to 20kb").
- Ask cybercafés, schools and tutorial centres to bookmark or link the passport and compression pages.
- List the open-source Lite edition on GitHub, Product Hunt and "awesome" lists.
