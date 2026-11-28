"""
SEO landing pages for high-intent searches.

Each page targets one real Google query (taken from Google autocomplete for
Nigeria, Nov 2026 — e.g. "compress pdf to 200kb", "compress image to 20kb",
"jamb passport background"). It opens the right tool already set up for that
task, and adds short, genuinely useful guidance plus FAQs.

Rules we follow so these pages help users (and Google) rather than spam:
- one page per distinct task, never near-duplicates of the same intent;
- the tool on the page actually does the task in the title;
- advice is honest: we never invent official portal limits — users are told
  to check the portal, because requirements change.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Landing:
    slug: str
    tool: str  # tool slug from app/tools.py
    title: str  # <title>, aim for ≤ 60 characters
    h1: str
    description: str  # meta description, aim for 120–155 characters
    intro: str
    preset: dict = field(default_factory=dict)
    tips: tuple[str, ...] = ()
    faqs: tuple[tuple[str, str], ...] = ()
    related: tuple[str, ...] = ()  # other landing slugs
    task: str = ""  # finishes the heading "How to …", e.g. "compress a PDF to 200 KB"


def _pdf_size(kb: int, label: str, use: str, tip: str) -> Landing:
    compact = label.replace(" ", "")
    return Landing(
        slug=f"compress-pdf-to-{compact.lower()}",
        tool="compress-pdf",
        title=f"Compress PDF to {compact} Free — No Upload | Softool",
        h1=f"Compress PDF to {label}",
        task=f"compress a PDF to {label}",
        description=(f"Reduce a PDF to {label} or less for free. It works in your browser, so your file is never "
                     f"uploaded. Ideal for {use}."),
        intro=(f"Type your limit, choose a PDF and we shrink it to {label} or less. Photos inside the "
               "document are recompressed first, so the text stays sharp and selectable; only if that is not "
               "enough do we turn pages into lighter images."),
        preset={"targetKB": kb},
        tips=(tip,
              "Scanned documents shrink the most. Text-only PDFs are often already small.",
              "If the result is still too big, tick “Allow pages to become images” or try greyscale."),
        faqs=((f"Can every PDF be compressed to {label}?",
               f"Most can. A long scanned document may need greyscale or a lower resolution to fit {label}; if "
               "it still cannot fit, we show the closest size we reached."),
              ("Is my document uploaded?",
               "No. Compression runs in your browser with open-source code. Your file never leaves your device."),
              ("Will the text still be readable?",
               "Yes. We recompress images first and keep text as text. Only the strongest setting turns pages "
               "into images.")),
    )


def _image_size(kb: int, use: str) -> Landing:
    return Landing(
        slug=f"compress-image-to-{kb}kb",
        tool="image-compressor",
        title=f"Compress Image to {kb}KB Online Free | Softool",
        h1=f"Compress image to {kb} KB",
        task=f"compress an image to {kb} KB",
        description=(f"Reduce a JPG or PNG photo to {kb} KB or less in seconds — free, no sign-up, and your "
                     f"photo never leaves your device. Great for {use}."),
        intro=(f"Choose a photo and we find the best quality that fits under {kb} KB. If even low quality is "
               "too big, we gently reduce the pixel size until it fits."),
        preset={"targetKB": kb, "format": "jpeg"},
        tips=(f"{kb} KB is small — start from a clear, well-lit photo for the best result.",
              "JPG gives much smaller files than PNG for photos.",
              "Need a passport photo too? Use the passport photo maker to crop and whiten the background first."),
        faqs=((f"How do I reduce a photo to {kb} KB without losing quality?",
               "We search for the highest quality that still fits. Some loss is unavoidable at very small sizes, "
               "but faces and text stay clear in most photos."),
              ("Does this work on my phone?",
               "Yes. It runs in your phone's browser, and you can install the site as an app to use it offline."),
              ("Is it free?", "Yes — free, with no sign-up, watermark or daily limit.")),
    )


def _passport(slug: str, exam: str, extra: str) -> Landing:
    article = "an" if exam[0] in "AEFHILMNORSX" else "a"  # said letter by letter: "an NYSC", "a JAMB"
    return Landing(
        slug=slug,
        tool="passport-photo",
        title=f"{exam} Passport Photo Maker — White Background | Softool",
        h1=f"{exam} passport photograph: size, white background and KB",
        task=f"make {article} {exam} passport photograph",
        description=(f"Make {article} {exam} passport photograph online: crop it to passport size, change the "
                     "background to white and reduce it to the KB size your portal accepts. Free and private."),
        intro=(f"Choose a clear photo of your face and we crop it to passport size, replace the background with "
               f"plain white and shrink it to the file size you need. {extra}"),
        preset={"spec": "passport-35x45", "whiteBackground": True},
        tips=("Requirements can change: always check the official portal for the current size, file size (KB) "
              "and background colour before you upload.",
              "Face the camera, keep a neutral expression, and avoid shadows on your face or the wall behind you.",
              "Use “Download 4×6 print sheet” to print several copies on one sheet of 4×6 photo paper."),
        faqs=((f"What background colour does {exam} use?",
               "Most Nigerian exam and registration portals ask for a plain white background, but check the "
               "official guidelines for your registration year."),
              ("How do I make my passport photo smaller in KB?",
               "Type the KB limit from the portal into the “Maximum file size” box and we compress the photo to fit."),
              ("Is my photo uploaded?",
               "No. Cropping, background removal and compression all happen in your browser.")),
    )


LANDINGS: list[Landing] = [
    _pdf_size(100, "100 KB", "school and job application portals",
              "100 KB is a tight limit; greyscale often helps scanned certificates fit."),
    _pdf_size(200, "200 KB", "admission, scholarship and job portals",
              "200 KB usually fits a few scanned pages at good readability."),
    _pdf_size(500, "500 KB", "email attachments and most upload forms",
              "At 500 KB most documents keep photos looking good."),
    _pdf_size(1024, "1 MB", "email, WhatsApp and visa or embassy portals",
              "1 MB is enough for long documents; text stays perfectly sharp."),
    _image_size(10, "signature uploads and strict forms"),
    _image_size(20, "JAMB, WAEC and NYSC-style uploads"),
    _image_size(50, "school, bank and government portals"),
    _image_size(100, "job applications and email"),
    _image_size(200, "visa and passport applications"),
    _passport("jamb-passport-photo", "JAMB",
              "Handy for UTME and Direct Entry registration and profile updates."),
    _passport("waec-passport-photo", "WAEC",
              "Useful for WASSCE registration and result verification forms."),
    _passport("nysc-passport-photo", "NYSC",
              "Useful for NYSC registration and mobilisation uploads."),
    Landing(
        slug="passport-photo-maker", tool="passport-photo",
        title="Passport Photo Maker Online Free — 35×45mm & 2×2 | Softool",
        h1="Passport photo maker",
        task="make a passport photo",
        description=("Create passport-size photos online for free: 35×45 mm or 2×2 inch, white background, exact KB "
                     "size and a printable 4×6 sheet. Runs in your browser."),
        intro=("Turn any clear selfie into a passport photograph. Pick the size, switch on white background, "
               "adjust the crop and download — or print six copies on one sheet."),
        preset={"spec": "passport-35x45", "whiteBackground": True},
        tips=("For US visas choose the 2×2 inch size; the file is kept under 240 KB automatically.",
              "Always check the official requirements of the office you are applying to."),
        faqs=(("What is the standard passport photo size?",
               "35×45 mm is used by Nigeria, the UK, the EU and many others; the USA uses 2×2 inches."),
              ("Can I print the photos?", "Yes. Download the 4×6 print sheet and print it at any photo shop."),
              ("Is it free?", "Yes, with no watermark or sign-up.")),
    ),
    Landing(
        slug="reduce-image-size-in-kb", tool="image-compressor",
        title="Reduce Image Size in KB — Exact Size, Free | Softool",
        h1="Reduce image size in KB",
        task="reduce image size in KB",
        description=("Reduce photo file size to the exact KB you need — 15 KB, 30 KB, 300 KB or any number. "
                     "Free, private and works on any phone or computer."),
        intro="Type any size limit in KB, choose your photos and download them under that size — one or many at once.",
        preset={"targetKB": 100, "format": "jpeg"},
        tips=("Batch mode: choose several photos and download them all as a ZIP.",
              "WebP files are even smaller, but some portals only accept JPG."),
        faqs=(("What is the difference between KB and MB?", "1 MB is 1,024 KB. A typical phone photo is 2–5 MB."),
              ("Will the image dimensions change?",
               "Only if needed: we lower quality first and reduce pixels only when quality alone is not enough."),
              ("Are my photos uploaded?", "No, everything happens on your device.")),
    ),
    Landing(
        slug="jpg-to-pdf", tool="images-to-pdf",
        title="JPG to PDF Converter Free — Combine Photos | Softool",
        h1="JPG to PDF converter",
        task="convert JPG to PDF",
        description=("Convert JPG, PNG and phone photos to one PDF — choose the order, A4 or Letter pages and "
                     "margins. Free, no upload, no watermark."),
        intro="Pick your photos, drag them into order and create a single PDF ready to email or upload.",
        tips=("Need it smaller? Run the PDF through Compress PDF afterwards.",),
        faqs=(("Can I convert many images at once?", "Yes — select as many as you like."),
              ("Does it work with iPhone photos?", "JPG and PNG work directly; convert HEIC photos with HEIC to JPG first."),
              ("Is there a watermark?", "No.")),
    ),
    Landing(
        slug="add-signature-to-pdf", tool="pdf-signature",
        title="Add Signature to PDF Online Free — No Upload | Softool",
        h1="Add a signature to a PDF",
        task="add a signature to a PDF",
        description=("Sign a PDF online for free: draw your signature with a mouse or finger and place it on any page. "
                     "Your document stays on your device."),
        intro="Draw your signature, choose the page and position, and download the signed PDF in seconds.",
        tips=("This adds a visible signature image, which most forms accept. It is not a certificate-based digital signature.",),
        faqs=(("Is it legally valid?",
               "A drawn signature is accepted for many everyday documents; for contracts, check what the other party requires."),
              ("Can I sign on my phone?", "Yes — draw with your finger."),
              ("Is my document uploaded?", "No.")),
    ),
]

LANDINGS_BY_SLUG = {lp.slug: lp for lp in LANDINGS}

# Link related pages to each other (helps users and crawlers).
_GROUPS = [
    [lp.slug for lp in LANDINGS if lp.tool == "compress-pdf"],
    [lp.slug for lp in LANDINGS if lp.tool == "image-compressor"],
    [lp.slug for lp in LANDINGS if lp.tool == "passport-photo"],
]


def related(slug: str) -> list[Landing]:
    for group in _GROUPS:
        if slug in group:
            return [LANDINGS_BY_SLUG[s] for s in group if s != slug]
    return []


def landings_for_tool(tool_slug: str) -> list[Landing]:
    return [lp for lp in LANDINGS if lp.tool == tool_slug]
