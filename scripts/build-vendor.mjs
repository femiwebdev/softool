// Copies the exact, lockfile-pinned browser libraries from node_modules into
// app/static/vendor so the site never loads code from a third-party CDN.
//
// Verifiability:
//   - package-lock.json pins every package version with an npm integrity hash;
//     `npm ci` refuses to install anything that doesn't match.
//   - This script writes app/static/vendor/manifest.json with the version,
//     licence and SHA-384 of every file served, so anyone can compare them
//     with the files published on npm.

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const nm = join(root, "node_modules");
const out = join(root, "app", "static", "vendor");

const FILES = [
  ["alpinejs", "dist/cdn.min.js", "alpine.min.js"],
  ["pdf-lib", "dist/pdf-lib.min.js", "pdf-lib.min.js"],
  // Legacy build = extra polyfills for older phones and browsers.
  ["pdfjs-dist", "legacy/build/pdf.min.mjs", "pdfjs/pdf.min.mjs"],
  ["pdfjs-dist", "legacy/build/pdf.worker.min.mjs", "pdfjs/pdf.worker.min.mjs"],
  ["jszip", "dist/jszip.min.js", "jszip.min.js"],
  ["heic2any", "dist/heic2any.min.js", "heic2any.min.js"],
  ["qrcode-generator", "dist/qrcode.js", "qrcode.js"],
  ["@ffmpeg/ffmpeg", "dist/ffmpeg.min.js", "ffmpeg/ffmpeg.min.js"],
  ["@ffmpeg/core", "dist/ffmpeg-core.js", "ffmpeg/ffmpeg-core.js"],
  ["@ffmpeg/core", "dist/ffmpeg-core.wasm", "ffmpeg/ffmpeg-core.wasm"],
  ["@ffmpeg/core", "dist/ffmpeg-core.worker.js", "ffmpeg/ffmpeg-core.worker.js"],
  ["@neslinesli93/qpdf-wasm", "dist/qpdf.js", "qpdf/qpdf.js"],
  ["@neslinesli93/qpdf-wasm", "dist/qpdf.wasm", "qpdf/qpdf.wasm"],
  ["onnxruntime-web", "dist/ort.wasm.min.js", "ort/ort.wasm.min.js"],
  ["onnxruntime-web", "dist/ort-wasm-simd-threaded.mjs", "ort/ort-wasm-simd-threaded.mjs"],
  ["onnxruntime-web", "dist/ort-wasm-simd-threaded.wasm", "ort/ort-wasm-simd-threaded.wasm"],
];

// AI models are not on npm, so they are downloaded once and pinned by SHA-256.
const MODELS = [
  {
    name: "u2netp.onnx",
    url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
    sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
    license: "Apache-2.0 (U^2-Net, Qin et al.)",
  },
];

rmSync(out, { recursive: true, force: true });
const manifest = { generated: new Date().toISOString(), packages: {}, files: {} };

for (const [pkg, src, dest] of FILES) {
  const pkgDir = join(nm, pkg);
  const from = join(pkgDir, src);
  if (!existsSync(from)) {
    console.error(`Missing ${pkg}/${src}. Run "npm ci" first.`);
    process.exit(1);
  }
  const to = join(out, dest);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);

  const meta = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
  manifest.packages[pkg] = { version: meta.version, license: meta.license };
  const sha = createHash("sha384").update(readFileSync(to)).digest("base64");
  manifest.files[dest] = { package: pkg, source: src, sha384: sha };

  for (const lic of ["LICENSE", "LICENSE.md", "LICENSE.markdown", "LICENSE.txt", "license", "LICENSE-MIT"]) {
    const licPath = join(pkgDir, lic);
    if (existsSync(licPath)) {
      const licDest = join(out, "licenses", `${pkg.replace("/", "__")}.txt`);
      mkdirSync(dirname(licDest), { recursive: true });
      copyFileSync(licPath, licDest);
      break;
    }
  }
}

const cache = join(nm, ".cache", "softool-models");
mkdirSync(cache, { recursive: true });
for (const m of MODELS) {
  const cached = join(cache, m.name);
  if (!existsSync(cached)) {
    console.log(`Downloading ${m.name}…`);
    const res = await fetch(m.url);
    if (!res.ok) { console.error(`Download failed: ${m.url}`); process.exit(1); }
    writeFileSync(cached, Buffer.from(await res.arrayBuffer()));
  }
  const data = readFileSync(cached);
  const sha = createHash("sha256").update(data).digest("hex");
  if (sha !== m.sha256) {
    rmSync(cached);
    console.error(`Checksum mismatch for ${m.name} — refusing to use it.`);
    process.exit(1);
  }
  const dest = join(out, "models", m.name);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(cached, dest);
  manifest.files[`models/${m.name}`] = { source: m.url, sha256: sha, license: m.license };
}

writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`Vendored ${FILES.length} files and ${MODELS.length} model(s) into app/static/vendor`);
