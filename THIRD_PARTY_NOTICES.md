# Third-party notices

Softool's own code is MIT-licensed. It uses these open-source projects, each under its own licence.

## Served to the browser (from `app/static/vendor`, built by `npm run build`)

| Project | Version | Licence |
|---|---|---|
| Alpine.js | 3.17.5 | MIT |
| pdf-lib | 1.17.1 | MIT |
| pdf.js (pdfjs-dist, legacy build) | 6.5.438 | Apache-2.0 |
| JSZip | 3.10.2 | MIT or GPL-3.0 (used under MIT) |
| heic2any | 0.0.4 | MIT (bundles libheif, LGPL-3.0) |
| qrcode-generator | 2.0.4 | MIT |
| @ffmpeg/ffmpeg | 0.11.6 | MIT |
| @ffmpeg/core | 0.11.0 | MIT wrapper around an FFmpeg build that includes LGPL/GPL components (x264 etc.) |
| @neslinesli93/qpdf-wasm | 0.3.1 | ISC (build scripts); QPDF itself is Apache-2.0 |
| onnxruntime-web | 1.31.1 | MIT |
| U²-Net small model (`u2netp.onnx`) | from rembg v0.0.0 release, SHA-256 pinned | Apache-2.0 |

The FFmpeg WebAssembly core is shipped as a separate, unmodified file that the page loads at
runtime; it is not compiled into Softool's code. Its source is available from the
[ffmpeg.wasm project](https://github.com/ffmpegwasm/ffmpeg.wasm) and [FFmpeg](https://ffmpeg.org/).

Exact versions and npm integrity hashes are in `package-lock.json`; served files and their
SHA-384 hashes are listed in `app/static/vendor/manifest.json`.

## Server (Python, see `requirements.txt`)

| Project | Licence |
|---|---|
| FastAPI / Starlette / Uvicorn | MIT / BSD-3-Clause / BSD-3-Clause |
| Jinja2 | BSD-3-Clause |
| pikepdf (QPDF) | MPL-2.0 (QPDF: Apache-2.0) |
| Pillow | MIT-CMU |
| httpx | BSD-3-Clause |
| python-dotenv, python-multipart | BSD-3-Clause / Apache-2.0 |
| rembg (U²-Net model) | MIT (model: Apache-2.0) |

## External programs (run as separate processes, not linked)

| Program | Licence | Used for |
|---|---|---|
| LibreOffice | MPL-2.0 | Office → PDF |
| FFmpeg | LGPL-2.1+ / GPL-2.0+ | Server video logo removal |
| Stable Diffusion server (optional, e.g. AUTOMATIC1111 WebUI) | AGPL-3.0; model licences vary | AI generation, Real-ESRGAN upscaling |

## Data

Exchange rates in the currency converter come from
[fawazahmed0/exchange-api](https://github.com/fawazahmed0/exchange-api) (CC0-1.0).
