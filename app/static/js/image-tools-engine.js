/**
 * Softool image engine — Canvas-based, runs in the browser.
 * HEIC decoding uses heic2any (MIT, bundles libheif). Background removal is the
 * only image tool that uses the server (open-source rembg / U²-Net).
 */
(function () {
  'use strict';
  const CR = () => window.CoreRunner;
  const MIME = { jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

  async function decode(file) {
    try {
      // createImageBitmap applies EXIF orientation in modern browsers.
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (_) {
      throw new Error(`"${file.name}" could not be opened as an image.`);
    }
  }

  function toBlob(canvas, format, quality) {
    return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Export failed'))), MIME[format] || 'image/png', quality));
  }

  const ImageToolsEngine = {
    extFor(format) { return format === 'jpeg' ? 'jpg' : format; },

    /** Compress / convert / downscale. options: {format, quality, maxWidth} */
    async processImageCanvas(file, { format = 'jpeg', quality = 0.8, maxWidth = null } = {}) {
      const bmp = await decode(file);
      let w = bmp.width, h = bmp.height;
      if (maxWidth && w > maxWidth) { h = Math.round((h * maxWidth) / w); w = maxWidth; }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (format === 'jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, w, h);
      bmp.close && bmp.close();
      const blob = await toBlob(canvas, format, quality);
      canvas.width = canvas.height = 0;
      return blob;
    },

    async dimensions(file) {
      const bmp = await decode(file);
      const d = { width: bmp.width, height: bmp.height };
      bmp.close && bmp.close();
      return d;
    },

    /**
     * Resize and optionally crop (centre crop to an aspect ratio first).
     * opts: {width, height, keepAspect, cropRatio: 'none'|'1:1'|'4:3'|'16:9'|..., format, quality}
     */
    async resizeCrop(file, opts) {
      const bmp = await decode(file);
      let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
      if (opts.cropRatio && opts.cropRatio !== 'none') {
        const [a, b] = opts.cropRatio.split(':').map(Number);
        const target = a / b;
        if (sw / sh > target) { const nw = Math.round(sh * target); sx = Math.round((sw - nw) / 2); sw = nw; }
        else { const nh = Math.round(sw / target); sy = Math.round((sh - nh) / 2); sh = nh; }
      }
      let w = parseInt(opts.width, 10) || 0, h = parseInt(opts.height, 10) || 0;
      if (opts.keepAspect || !w || !h) {
        if (w && !h) h = Math.round((w * sh) / sw);
        else if (h && !w) w = Math.round((h * sw) / sh);
        else if (w && h) { const s = Math.min(w / sw, h / sh); w = Math.round(sw * s); h = Math.round(sh * s); }
        else { w = sw; h = sh; }
      }
      if (w < 1 || h < 1 || w > 16384 || h > 16384) throw new Error('Size must be between 1 and 16384 pixels.');
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      const format = opts.format || 'png';
      if (format === 'jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
      bmp.close && bmp.close();
      const blob = await toBlob(canvas, format, opts.quality || 0.92);
      canvas.width = canvas.height = 0;
      return { blob, width: w, height: h };
    },

    async convertHEIC(file, toFormat = 'jpeg') {
      const heic2any = await CR().load('heic2any');
      try {
        const out = await heic2any({ blob: file, toType: MIME[toFormat] || 'image/jpeg', quality: 0.92 });
        return Array.isArray(out) ? out[0] : out;
      } catch (err) {
        throw new Error(`"${file.name}" could not be converted. Is it a valid HEIC/HEIF photo?`);
      }
    },

    /** Draw an image file onto a canvas at full resolution. */
    async drawToCanvas(file, canvas) {
      const bmp = await decode(file);
      canvas.width = bmp.width; canvas.height = bmp.height;
      canvas.getContext('2d').drawImage(bmp, 0, 0);
      bmp.close && bmp.close();
    },

    /**
     * Fill a rectangle from its surroundings (in place).
     * 1) "Onion-peel": fill the hole from its edge inwards with the average of known
     *    neighbours. 2) Harmonic smoothing so the patch blends without seams.
     */
    inpaint(canvas, rect) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const rx = Math.max(0, Math.floor(rect.x)), ry = Math.max(0, Math.floor(rect.y));
      const rw = Math.min(canvas.width - rx, Math.ceil(rect.width)), rh = Math.min(canvas.height - ry, Math.ceil(rect.height));
      if (rw < 1 || rh < 1) return;
      const pad = 3;
      const x0 = Math.max(0, rx - pad), y0 = Math.max(0, ry - pad);
      const x1 = Math.min(canvas.width, rx + rw + pad), y1 = Math.min(canvas.height, ry + rh + pad);
      const W = x1 - x0, H = y1 - y0;
      const img = ctx.getImageData(x0, y0, W, H);
      const d = img.data;
      const known = new Uint8Array(W * H).fill(1);
      for (let y = ry - y0; y < ry - y0 + rh; y++) for (let x = rx - x0; x < rx - x0 + rw; x++) known[y * W + x] = 0;
      const hole = [];
      for (let i = 0; i < known.length; i++) if (!known[i]) hole.push(i);
      const N8 = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, 0.7], [1, -1, 0.7], [-1, 1, 0.7], [1, 1, 0.7]];

      let frontier = hole.filter((i) => N8.some(([dx, dy]) => {
        const x = (i % W) + dx, y = ((i / W) | 0) + dy;
        return x >= 0 && y >= 0 && x < W && y < H && known[y * W + x];
      }));
      const queued = new Uint8Array(W * H);
      frontier.forEach((i) => (queued[i] = 1));
      while (frontier.length) {
        const updates = [];
        for (const i of frontier) {
          const px = i % W, py = (i / W) | 0;
          let r = 0, g = 0, b = 0, a = 0, wsum = 0;
          for (const [dx, dy, wgt] of N8) {
            const x = px + dx, y = py + dy;
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const j = y * W + x;
            if (!known[j]) continue;
            r += d[j * 4] * wgt; g += d[j * 4 + 1] * wgt; b += d[j * 4 + 2] * wgt; a += d[j * 4 + 3] * wgt; wsum += wgt;
          }
          if (wsum) updates.push([i, r / wsum, g / wsum, b / wsum, a / wsum]);
        }
        const next = [];
        for (const [i, r, g, b, a] of updates) {
          d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = a; known[i] = 1;
        }
        for (const [i] of updates) {
          const px = i % W, py = (i / W) | 0;
          for (const [dx, dy] of N8) {
            const x = px + dx, y = py + dy;
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const j = y * W + x;
            if (!known[j] && !queued[j]) { queued[j] = 1; next.push(j); }
          }
        }
        if (!updates.length) break;
        frontier = next;
      }
      // Harmonic smoothing inside the hole (edges stay fixed).
      const iterations = Math.min(60, 10 + Math.round(Math.max(rw, rh) / 4));
      for (let it = 0; it < iterations; it++) {
        for (const i of hole) {
          const px = i % W, py = (i / W) | 0;
          for (let c = 0; c < 3; c++) {
            let s = 0, n = 0;
            if (px > 0) { s += d[(i - 1) * 4 + c]; n++; }
            if (px < W - 1) { s += d[(i + 1) * 4 + c]; n++; }
            if (py > 0) { s += d[(i - W) * 4 + c]; n++; }
            if (py < H - 1) { s += d[(i + W) * 4 + c]; n++; }
            d[i * 4 + c] = s / n;
          }
        }
      }
      // A touch of grain so the patch doesn't look plastic.
      for (const i of hole) {
        const noise = (Math.random() - 0.5) * 6;
        d[i * 4] += noise; d[i * 4 + 1] += noise; d[i * 4 + 2] += noise;
      }
      ctx.putImageData(img, x0, y0);
    },

    /**
     * Compress an image to fit under a size ("compress image to 20 KB").
     * Binary-searches JPEG/WebP quality; if even low quality is too big,
     * shrinks the dimensions step by step.
     */
    async compressToTarget(file, targetBytes, { format = 'jpeg', minQuality = 0.3 } = {}) {
      const bmp = await decode(file);
      let w = bmp.width, h = bmp.height;
      const canvas = document.createElement('canvas');
      const render = (cw, ch) => {
        canvas.width = cw; canvas.height = ch;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bmp, 0, 0, cw, ch);
      };
      let best = null;
      for (let round = 0; round < 25; round++) {
        render(w, h);
        let lo = minQuality, hi = 0.95, found = null;
        for (let i = 0; i < 7; i++) {
          const q = (lo + hi) / 2;
          const blob = await toBlob(canvas, format, q);
          if (!best || blob.size < best.blob.size) best = { blob, width: w, height: h, quality: q };
          if (blob.size <= targetBytes) { found = { blob, width: w, height: h, quality: q }; lo = q; } else { hi = q; }
        }
        if (found) { bmp.close && bmp.close(); canvas.width = canvas.height = 0; return { ...found, reached: true }; }
        w = Math.max(16, Math.round(w * 0.85)); h = Math.max(16, Math.round(h * 0.85));
        if (w === 16 && h === 16) break;
      }
      bmp.close && bmp.close();
      canvas.width = canvas.height = 0;
      return { ...best, reached: false };
    },

    /** Enlarge 2× or 4× in the browser: high-quality resampling plus light sharpening. */
    async upscale(file, factor = 2) {
      const bmp = await decode(file);
      const W = bmp.width * factor, H = bmp.height * factor;
      if (W * H > 40_000_000) { bmp.close && bmp.close(); throw new Error('The result would be too large. Try 2× or a smaller image.'); }
      // Step up in 2× increments — smoother than one big jump.
      let src = bmp, sw = bmp.width, sh = bmp.height;
      let canvas;
      while (sw < W) {
        const nw = Math.min(W, sw * 2), nh = Math.min(H, sh * 2);
        canvas = document.createElement('canvas');
        canvas.width = nw; canvas.height = nh;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(src, 0, 0, nw, nh);
        src = canvas; sw = nw; sh = nh;
      }
      bmp.close && bmp.close();
      // Unsharp mask: sharpened = original + amount × (original − blurred).
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const orig = ctx.getImageData(0, 0, W, H);
      const blurCanvas = document.createElement('canvas');
      blurCanvas.width = W; blurCanvas.height = H;
      const bctx = blurCanvas.getContext('2d', { willReadFrequently: true });
      bctx.filter = `blur(${Math.max(1, factor * 0.6)}px)`;
      bctx.drawImage(canvas, 0, 0);
      const blur = bctx.getImageData(0, 0, W, H).data;
      const d = orig.data, amount = 0.6;
      for (let i = 0; i < d.length; i += 4) {
        for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + amount * (d[i + c] - blur[i + c]);
      }
      ctx.putImageData(orig, 0, 0);
      blurCanvas.width = blurCanvas.height = 0;
      const blob = await toBlob(canvas, 'png');
      canvas.width = canvas.height = 0;
      return { blob, width: W, height: H };
    },

    /**
     * Background removal in the browser with the open U²-Net (small) model and
     * onnxruntime-web. Returns a canvas with a transparent background.
     */
    async removeBackgroundLocal(file, onStatus) {
      const ort = await CR().load('ort');
      ort.env.wasm.wasmPaths = CR().VENDOR + 'ort/';
      ort.env.wasm.numThreads = window.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
      if (!this._bgSession) {
        onStatus && onStatus('Loading the open-source model (about 20 MB, cached after the first time)…');
        this._bgSession = await ort.InferenceSession.create(`${CR().VENDOR}models/u2netp.onnx?v=${CR().version()}`, { executionProviders: ['wasm'] });
      }
      onStatus && onStatus('Finding the subject…');
      const bmp = await decode(file);
      const S = 320;
      const small = document.createElement('canvas');
      small.width = S; small.height = S;
      const sctx = small.getContext('2d', { willReadFrequently: true });
      sctx.drawImage(bmp, 0, 0, S, S);
      const px = sctx.getImageData(0, 0, S, S).data;
      let max = 1;
      for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2]);
      const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
      const input = new Float32Array(3 * S * S);
      for (let i = 0; i < S * S; i++) {
        for (let c = 0; c < 3; c++) input[c * S * S + i] = (px[i * 4 + c] / max - mean[c]) / std[c];
      }
      const session = this._bgSession;
      const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, S, S]) });
      const pred = result[session.outputNames[0]].data;
      let mn = Infinity, mx = -Infinity;
      for (const v of pred) { if (v < mn) mn = v; if (v > mx) mx = v; }
      const maskSmall = sctx.createImageData(S, S);
      for (let i = 0; i < S * S; i++) {
        const a = Math.round(((pred[i] - mn) / (mx - mn || 1)) * 255);
        maskSmall.data[i * 4 + 3] = a;
      }
      sctx.putImageData(maskSmall, 0, 0);
      // Scale the mask to full size and use it as the alpha channel.
      const out = document.createElement('canvas');
      out.width = bmp.width; out.height = bmp.height;
      const octx = out.getContext('2d');
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(small, 0, 0, out.width, out.height);
      octx.globalCompositeOperation = 'source-in';
      octx.drawImage(bmp, 0, 0);
      bmp.close && bmp.close();
      small.width = small.height = 0;
      return out;
    },

    async removeBackgroundBlob(file, onStatus) {
      const canvas = await this.removeBackgroundLocal(file, onStatus);
      const blob = await toBlob(canvas, 'png');
      canvas.width = canvas.height = 0;
      return blob;
    },

    /** Photo sizes. Always check the portal's own rules — they change. */
    PASSPORT_SPECS: {
      'passport-35x45': { label: 'Passport 35 × 45 mm (Nigeria, UK, EU and most forms)', w: 413, h: 531, mmW: 35, mmH: 45 },
      'us-2x2': { label: 'US visa / passport 2 × 2 in (600 × 600 px)', w: 600, h: 600, mmW: 51, mmH: 51, maxKB: 240 },
      'square-600': { label: 'Square 600 × 600 px (many online forms)', w: 600, h: 600, mmW: 51, mmH: 51 },
    },

    /**
     * Make a passport photo.
     * opts: {spec, zoom (1–3), offsetX/offsetY (−1…1), whiteBackground, targetKB}
     */
    async passportPhoto(file, opts, onStatus) {
      const spec = this.PASSPORT_SPECS[opts.spec] || this.PASSPORT_SPECS['passport-35x45'];
      // Background removal is the slow part, so keep the cut-out for this photo while the user adjusts the crop.
      let source;
      if (opts.whiteBackground) {
        if (!this._ppCache || this._ppCache.file !== file) this._ppCache = { file, canvas: await this.removeBackgroundLocal(file, onStatus) };
        source = this._ppCache.canvas;
      } else {
        source = await decode(file);
      }
      const sw = source.width, sh = source.height;
      const ratio = spec.w / spec.h;
      // Largest crop of the right shape, then zoom in and pan.
      let cw = sw, ch = sw / ratio;
      if (ch > sh) { ch = sh; cw = sh * ratio; }
      cw /= opts.zoom || 1; ch /= opts.zoom || 1;
      const cx = (sw - cw) / 2 + ((opts.offsetX || 0) * (sw - cw)) / 2;
      const cy = (sh - ch) / 2 + ((opts.offsetY || 0) * (sh - ch)) / 2;
      const canvas = document.createElement('canvas');
      canvas.width = spec.w; canvas.height = spec.h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, spec.w, spec.h);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, cx, cy, cw, ch, 0, 0, spec.w, spec.h);
      if (source.close) source.close();
      const targetKB = opts.targetKB || spec.maxKB;
      let blob;
      if (targetKB) {
        const r = await this.compressToTarget(await toBlob(canvas, 'png'), targetKB * 1024, { format: 'jpeg', minQuality: 0.35 });
        blob = r.blob;
      } else {
        blob = await toBlob(canvas, 'jpeg', 0.92);
      }
      return { blob, canvas, spec };
    },

    /** Lay out copies of a photo on a 4 × 6 inch sheet (300 dpi) for printing. */
    async printSheet(photoCanvas, spec) {
      const dpi = 300, W = 1800, H = 1200; // landscape 6 × 4 in
      const pw = Math.round((spec.mmW / 25.4) * dpi), ph = Math.round((spec.mmH / 25.4) * dpi);
      const gap = 30;
      const cols = Math.max(1, Math.floor((W - gap) / (pw + gap))), rows = Math.max(1, Math.floor((H - gap) / (ph + gap)));
      const sheet = document.createElement('canvas');
      sheet.width = W; sheet.height = H;
      const ctx = sheet.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      const ox = (W - cols * pw - (cols - 1) * gap) / 2, oy = (H - rows * ph - (rows - 1) * gap) / 2;
      ctx.strokeStyle = '#cccccc';
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = ox + c * (pw + gap), y = oy + r * (ph + gap);
        ctx.drawImage(photoCanvas, x, y, pw, ph);
        ctx.strokeRect(x - 0.5, y - 0.5, pw + 1, ph + 1);
      }
      const blob = await toBlob(sheet, 'jpeg', 0.95);
      sheet.width = sheet.height = 0;
      return { blob, count: rows * cols };
    },

    /** Server-side background removal (open-source rembg). */
    async removeBackground(file, onUploadProgress) {
      const fd = new FormData();
      fd.append('file', file);
      const { blob } = await CR().postForm('/image/remove-bg', fd, { onUploadProgress });
      return blob;
    },
  };

  window.ImageToolsEngine = ImageToolsEngine;
})();
