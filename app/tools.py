"""
Single source of truth for every tool on the site.

Routes, the homepage grid, tab bars, privacy labels, page titles, meta
descriptions, how-to steps and the sitemap are all generated from this list,
so adding a tool means adding one entry here plus its tab in the template.

`runs` is shown to users as the privacy label:
- "browser": the file is processed on the visitor's device and never uploaded.
- "server":  the file is uploaded to this server, processed, and deleted.
- "hybrid":  runs in the browser by default, with an optional server mode.

Two editions are built from this list:
- "pro":  the full self-hosted app (FastAPI server). Uses `runs`.
- "lite": a static site for Netlify / Cloudflare Pages / Vercel / GitHub Pages.
          Uses `lite_runs`; tools with lite_runs=None are left out.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field, replace

SAME = "same"


@dataclass(frozen=True)
class Suite:
    id: str
    name: str
    path: str
    template: str
    blurb: str
    # ffmpeg.wasm needs a cross-origin-isolated page.
    isolated: bool = False


@dataclass(frozen=True)
class Tool:
    slug: str
    name: str
    suite: str
    tab: str
    icon: str
    runs: str
    summary: str
    description: str
    steps: tuple[str, ...] = field(default_factory=tuple)
    keywords: str = ""
    lite_runs: str | None = SAME

    def runs_in(self, edition: str) -> str | None:
        if edition == "lite":
            return self.runs if self.lite_runs == SAME else self.lite_runs
        return self.runs

    def to_dict(self) -> dict:
        return asdict(self)


SUITES: dict[str, Suite] = {
    s.id: s
    for s in [
        Suite("pdf", "PDF tools", "/pdf/", "pdf_tools.html",
              "Merge, split, organise, sign, compress, protect and convert PDFs."),
        Suite("image", "Image tools", "/image/", "image_tools.html",
              "Compress to an exact size, resize, make passport photos, remove backgrounds and more."),
        Suite("media", "Video & audio tools", "/media/", "media_tools.html",
              "Convert video and audio, remove video logos, make tones and ZIP files.", isolated=True),
        Suite("dev", "Developer tools", "/dev/", "dev_tools.html",
              "JSON, JWT, passwords, QR codes and currency conversion."),
        Suite("ai", "AI Studio", "/ai-studio/", "ai_tools.html",
              "Open-source AI: image generation and upscaling on your own Stable Diffusion server."),
    ]
}

TOOLS: list[Tool] = [
    # ── PDF ──────────────────────────────────────────────────────────────
    Tool("pdf-merge", "Merge PDF", "pdf", "merge", "📑", "browser",
         "Combine several PDFs into one, in the order you choose.",
         "Merge PDF files online for free. Combine multiple PDFs into one document in your browser — files are never uploaded.",
         ("Choose two or more PDF files.", "Drag the list into the order you want.", "Click Merge and download the combined PDF.")),
    Tool("pdf-splitter", "Split PDF", "pdf", "splitter", "✂️", "browser",
         "Pull out pages or ranges into a new PDF.",
         "Split a PDF or extract pages like 1,3,5-8 into a new file. Free, private, and runs entirely in your browser.",
         ("Choose a PDF.", "Type the pages to keep, e.g. 1,3,5-8, or leave blank for one file per page.", "Download your new PDF (or a ZIP of single pages).")),
    Tool("pdf-organiser", "Organise PDF pages", "pdf", "organise", "🗂️", "browser",
         "Reorder, rotate and delete pages with live thumbnails.",
         "Reorder, rotate and delete PDF pages with thumbnails. Free online PDF organiser that never uploads your file.",
         ("Choose a PDF to see every page as a thumbnail.", "Rotate, delete or move pages.", "Export the organised PDF.")),
    Tool("pdf-signature", "Sign PDF", "pdf", "signature", "✍️", "browser",
         "Draw your signature and place it on any page.",
         "Sign a PDF online for free. Draw a signature with your mouse or finger and place it on any page — nothing is uploaded.",
         ("Draw your signature in the box.", "Choose the PDF, the page and where to place it.", "Download the signed PDF.")),
    Tool("pdf-to-images", "PDF to images", "pdf", "to-images", "🖼️", "browser",
         "Turn each PDF page into a PNG or JPG.",
         "Convert PDF pages to PNG or JPG images in your browser. Free and private; download all pages as a ZIP.",
         ("Choose a PDF.", "Pick image format and quality.", "Download the images as a ZIP.")),
    Tool("images-to-pdf", "Images to PDF", "pdf", "from-images", "📸", "browser",
         "Combine JPG and PNG photos into one PDF.",
         "Convert JPG and PNG images into a single PDF online, free and without uploading your photos.",
         ("Choose your images.", "Arrange their order and page size.", "Create and download the PDF.")),
    Tool("pdf-to-markdown", "PDF to Markdown", "pdf", "markdown", "⬇️", "browser",
         "Extract the text of a PDF as Markdown.",
         "Extract text from a PDF to Markdown (.md) in your browser. Free, fast and private.",
         ("Choose a PDF.", "Review the extracted text.", "Copy it or download the .md file.")),
    Tool("compress-pdf", "Compress PDF", "pdf", "compress", "🗜️", "hybrid",
         "Shrink PDFs — or hit an exact size like 200 KB or 1 MB.",
         "Compress PDF files online for free, or shrink them to an exact size like 100 KB, 200 KB or 1 MB for school and job portals. Runs in your browser.",
         ("Choose a PDF.", "Pick a level, or type the size you need (e.g. 200 KB).", "Download the smaller PDF."),
         lite_runs="browser"),
    Tool("protect-pdf", "Protect PDF", "pdf", "protect", "🔐", "browser",
         "Add a password with AES-256 encryption.",
         "Password-protect a PDF with AES-256 encryption, right in your browser using open-source QPDF. Free; nothing is uploaded.",
         ("Choose a PDF.", "Enter a strong password.", "Download the encrypted PDF.")),
    Tool("unlock-pdf", "Unlock PDF", "pdf", "unlock", "🔓", "browser",
         "Remove the password from a PDF you own.",
         "Remove a known password from a PDF you own, in your browser with open-source QPDF. Free; nothing is uploaded.",
         ("Choose the protected PDF.", "Enter its current password.", "Download the unlocked PDF.")),
    Tool("repair-pdf", "Repair PDF", "pdf", "repair", "🩹", "browser",
         "Rebuild damaged or broken PDF files.",
         "Repair corrupted or damaged PDF files in your browser with open-source QPDF and pdf-lib. Free; nothing is uploaded.",
         ("Choose the damaged PDF.", "Click Repair.", "Download the rebuilt file.")),
    Tool("docx-to-pdf", "Office to PDF", "pdf", "docx", "📄", "server",
         "Convert Word, Excel, PowerPoint and ODF files to PDF.",
         "Convert Word (DOCX), Excel, PowerPoint and OpenDocument files to PDF with LibreOffice. Free; files are deleted after conversion.",
         ("Choose a document (.docx, .xlsx, .pptx, .odt…).", "Click Convert.", "Download the PDF."),
         lite_runs=None),

    # ── Image ────────────────────────────────────────────────────────────
    Tool("image-compressor", "Compress images", "image", "compress", "📦", "browser",
         "Shrink photos — or hit an exact size like 20 KB or 100 KB.",
         "Compress JPG, PNG and WebP images online, or reduce them to an exact size like 20 KB, 50 KB or 100 KB for JAMB, WAEC and other portals. Runs in your browser.",
         ("Choose one or more images.", "Pick a quality, or type the size you need (e.g. 50 KB).", "Download each image or all as a ZIP.")),
    Tool("image-converter", "Convert image format", "image", "format", "🔄", "browser",
         "Convert between JPG, PNG and WebP.",
         "Convert images between JPG, PNG and WebP in your browser. Free and private.",
         ("Choose one or more images.", "Pick the target format.", "Download the result (several images come as a ZIP).")),
    Tool("image-resizer", "Resize & crop", "image", "resize", "📐", "browser",
         "Resize by pixels or percent, and crop to a ratio.",
         "Resize and crop images online — exact pixels, percentages or common aspect ratios. Free and runs in your browser.",
         ("Choose an image.", "Set the new size and optional crop ratio.", "Download the result.")),
    Tool("heic-to-jpg", "HEIC to JPG", "image", "heic", "📱", "browser",
         "Convert iPhone HEIC photos to JPG or PNG.",
         "Convert iPhone HEIC/HEIF photos to JPG or PNG in your browser. Free, private, batch-friendly.",
         ("Choose HEIC/HEIF photos.", "Pick JPG or PNG.", "Download the converted photos.")),
    Tool("image-watermark-remover", "Remove objects / watermark", "image", "watermark", "🧹", "browser",
         "Paint over a small mark and fill it in from its surroundings.",
         "Remove small objects, date stamps or your own watermark from photos with in-browser inpainting. Nothing is uploaded.",
         ("Choose a photo you have the rights to edit.", "Drag a box over the area to clean.", "Click Erase and download.")),
    Tool("background-remover", "Remove background", "image", "bg", "🪄", "hybrid",
         "Cut out the subject, or put it on a white background.",
         "Remove image backgrounds for free with the open-source U²-Net model. It runs in your browser, so your photo is not uploaded. Download a transparent PNG or a white-background JPG.",
         ("Choose a photo.", "Click Remove background.", "Download a transparent PNG or a white-background JPG."),
         lite_runs="browser"),
    Tool("passport-photo", "Passport photo maker", "image", "passport", "🪪", "browser",
         "Passport-size photos with a white background, sized in KB for portals.",
         "Make a passport photograph online: crop to 35×45 mm or 2×2 in, change the background to white, and reduce it to the KB size your portal (JAMB, WAEC, NYSC, visa) asks for. Free and private.",
         ("Choose a clear, front-facing photo.", "Pick the size, turn on white background, and adjust the crop.", "Download the photo or a 4×6 print sheet.")),
    Tool("image-upscaler", "Upscale image", "image", "upscale", "🔍", "browser",
         "Enlarge photos 2× or 4× with sharpening.",
         "Enlarge images 2× or 4× in your browser with high-quality resampling and sharpening. Free; nothing is uploaded.",
         ("Choose an image.", "Pick 2× or 4×.", "Download the larger image.")),

    # ── Media ────────────────────────────────────────────────────────────
    Tool("video-audio-converter", "Video & audio converter", "media", "media-convert", "🎵", "browser",
         "Convert MP4, WebM, MP3, WAV, AAC and more.",
         "Convert video and audio (MP4, WebM, MOV, MP3, WAV, AAC, OGG) in your browser with ffmpeg.wasm. Free and private.",
         ("Choose a video or audio file.", "Pick the output format.", "Convert and download.")),
    Tool("video-watermark-remover", "Remove video logo", "media", "video-watermark", "🎬", "hybrid",
         "Blur out a fixed logo with FFmpeg's delogo filter.",
         "Remove a fixed logo from your own videos with FFmpeg's delogo filter, right in your browser. Free and private.",
         ("Choose a video you own.", "Drag a box over the logo on the preview.", "Process and download the clean video."),
         lite_runs="browser"),
    Tool("archive-converter", "ZIP create & extract", "media", "archive", "🗜️", "browser",
         "Make a ZIP from files, or open a ZIP and save its contents.",
         "Create ZIP archives or extract ZIP files in your browser. Free, fast and private.",
         ("Choose files to zip, or a .zip to open.", "Click Create or Extract.", "Download the result.")),
    Tool("tone-generator", "Tone generator", "media", "tone", "🎚️", "browser",
         "Play a test tone and save it as a WAV file.",
         "Generate sine, square, sawtooth and triangle test tones online and download them as WAV.",
         ("Pick frequency, waveform and length.", "Press Play to listen.", "Download as WAV.")),

    # ── Developer ────────────────────────────────────────────────────────
    Tool("json-formatter", "JSON formatter", "dev", "json", "⚙️", "browser",
         "Format, minify, validate and convert JSON ↔ CSV.",
         "Format, validate and minify JSON, and convert JSON to CSV or CSV to JSON — in your browser.",
         ("Paste JSON or CSV.", "Choose Format, Minify or Convert.", "Copy or download the result.")),
    Tool("jwt-inspector", "JWT decoder", "dev", "jwt", "🔑", "browser",
         "Decode JWT header, payload and expiry locally.",
         "Decode JSON Web Tokens (JWT) to inspect header, payload and expiry. The token never leaves your browser.",
         ("Paste a JWT.", "Read the decoded header and payload.", "Check the issued and expiry times.")),
    Tool("password-generator", "Password generator", "dev", "password", "🔒", "browser",
         "Strong random passwords from your browser's secure generator.",
         "Generate strong random passwords with the Web Crypto API. Choose length and character sets; nothing is sent anywhere.",
         ("Choose length and character types.", "Click Generate.", "Copy the password.")),
    Tool("qr-code-generator", "QR code generator", "dev", "qr", "🔳", "browser",
         "Make QR codes for links, text, Wi-Fi and more.",
         "Create QR codes for URLs, text and Wi-Fi networks and download them as PNG or SVG. Free and private.",
         ("Enter a link, text or Wi-Fi details.", "Adjust size and error correction.", "Download PNG or SVG.")),
    Tool("currency-converter", "Currency converter", "dev", "currency", "💵", "browser",
         "Convert 150+ currencies, including NGN, with daily rates.",
         "Convert between 150+ world currencies including Naira (NGN), Cedi and Rand, using free open exchange-rate data updated daily.",
         ("Enter an amount.", "Choose the two currencies.", "Read the converted value and rate date.")),

    # ── AI Studio ────────────────────────────────────────────────────────
    Tool("ai-image-generator", "AI image generator", "ai", "gen", "🎨", "server",
         "Text-to-image with Stable Diffusion on a self-hosted server.",
         "Generate images from text with open-source Stable Diffusion running on this site's own server. No third-party AI service.",
         ("Describe the image you want.", "Choose a style and size.", "Generate and download."),
         lite_runs=None),
    Tool("ai-upscaler", "AI upscaler", "ai", "upscale", "✨", "server",
         "Enlarge images 2× or 4× (Real-ESRGAN when available).",
         "Upscale images 2× or 4×. Uses open-source Real-ESRGAN on the site's own AI server, or high-quality Lanczos resampling.",
         ("Choose an image.", "Pick 2× or 4×.", "Download the larger image."),
         lite_runs=None),
]

TOOLS_BY_SLUG: dict[str, Tool] = {t.slug: t for t in TOOLS}

# Old URLs that should permanently redirect (keeps search rankings).
REDIRECTS: dict[str, str] = {
    "pdf-editor": "pdf-organiser",
    "ai-studio": "ai-image-generator",
    "ai-3d-generator": "ai-image-generator",
    "ai-blueprint-generator": "ai-image-generator",
    "ai-video-generator": "ai-image-generator",
    "ai-audio-generator": "tone-generator",
}

DEFAULT_TAB = {"pdf": "merge", "image": "compress", "media": "media-convert", "dev": "json", "ai": "gen"}


def tools_for(edition: str) -> list[Tool]:
    """Tools available in an edition, with `runs` set to that edition's value."""
    out = []
    for t in TOOLS:
        runs = t.runs_in(edition)
        if runs:
            out.append(replace(t, runs=runs))
    return out


def suites_for(edition: str) -> dict[str, Suite]:
    used = {t.suite for t in tools_for(edition)}
    return {k: v for k, v in SUITES.items() if k in used}


def tools_for_suite(suite_id: str, edition: str) -> list[Tool]:
    return [t for t in tools_for(edition) if t.suite == suite_id]


def tool_for_tab(suite_id: str, tab: str, edition: str) -> Tool | None:
    return next((t for t in tools_for_suite(suite_id, edition) if t.tab == tab), None)
