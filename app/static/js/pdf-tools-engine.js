/**
 * Softool PDF engine — runs entirely in the browser.
 * Libraries: pdf-lib (MIT) for editing, pdf.js (Apache-2.0) for rendering/text.
 */
(function () {
  'use strict';
  const CR = () => window.CoreRunner;

  async function pdfjsDoc(file) {
    const pdfjs = await CR().load('pdfjs');
    const data = new Uint8Array(await file.arrayBuffer());
    // isEvalSupported:false closes the font-eval code path (CVE-2024-4367 class of bugs).
    return pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: false }).promise;
  }

  /** Free pdf.js memory (pdf.js 6 closes documents through their loading task). */
  async function closePdf(doc) {
    try {
      if (doc.loadingTask && doc.loadingTask.destroy) await doc.loadingTask.destroy();
      else if (doc.destroy) await closePdf(doc);
    } catch (_) { /* already closed */ }
  }

  async function loadPdfLib(file, opts = {}) {
    const { PDFDocument } = await CR().load('pdflib');
    try {
      return await PDFDocument.load(await file.arrayBuffer(), opts);
    } catch (err) {
      if (/encrypt/i.test(err.message)) throw new Error(`"${file.name}" is password-protected. Unlock it first.`);
      throw new Error(`"${file.name}" could not be read as a PDF.`);
    }
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Image export failed'))), type, quality));
  }

  const PDFToolsEngine = {
    /** Parse "1,3,5-8" into sorted 0-based indices. Blank → all pages. */
    parsePageRange(rangeStr, total) {
      const str = (rangeStr || '').trim();
      if (!str) return Array.from({ length: total }, (_, i) => i);
      const set = new Set();
      for (const part of str.split(',')) {
        const t = part.trim();
        if (!t) continue;
        const m = /^(\d+)\s*-\s*(\d+)$/.exec(t);
        if (m) {
          const a = +m[1], b = +m[2];
          if (a < 1 || b < a) throw new Error(`Invalid range "${t}".`);
          for (let i = a; i <= Math.min(b, total); i++) set.add(i - 1);
        } else if (/^\d+$/.test(t)) {
          const p = +t;
          if (p < 1) throw new Error(`Invalid page "${t}".`);
          if (p <= total) set.add(p - 1);
        } else {
          throw new Error(`Invalid page "${t}". Use numbers like 1,3,5-8.`);
        }
      }
      if (!set.size) throw new Error(`No pages in that range. The document has ${total} pages.`);
      return [...set].sort((a, b) => a - b);
    },

    async pageCount(file) {
      return (await loadPdfLib(file, { ignoreEncryption: true })).getPageCount();
    },

    async mergePDFs(files) {
      const { PDFDocument } = await CR().load('pdflib');
      const out = await PDFDocument.create();
      for (const f of files) {
        const src = await loadPdfLib(f);
        (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
      }
      return out.save();
    },

    async extractPages(file, indices) {
      const { PDFDocument } = await CR().load('pdflib');
      const src = await loadPdfLib(file);
      const out = await PDFDocument.create();
      (await out.copyPages(src, indices)).forEach((p) => out.addPage(p));
      return out.save();
    },

    /** One PDF per page → [{name, blob}] */
    async splitEachPage(file, indices) {
      const { PDFDocument } = await CR().load('pdflib');
      const src = await loadPdfLib(file);
      const base = CR().baseName(file.name);
      const results = [];
      for (const i of indices) {
        const out = await PDFDocument.create();
        const [p] = await out.copyPages(src, [i]);
        out.addPage(p);
        results.push({ name: `${base}_page-${i + 1}.pdf`, blob: new Blob([await out.save()], { type: 'application/pdf' }) });
      }
      return results;
    },

    /** Render small previews of every page. */
    async renderThumbnails(file, maxWidth = 160, onProgress) {
      const doc = await pdfjsDoc(file);
      const thumbs = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const v1 = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(2, maxWidth / v1.width) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        thumbs.push({ index: i - 1, src: canvas.toDataURL('image/jpeg', 0.7), rotation: 0, deleted: false });
        page.cleanup();
        onProgress && onProgress(i / doc.numPages);
      }
      await closePdf(doc);
      return thumbs;
    },

    /** pages: [{index, rotation}] in the desired order (deleted pages omitted). */
    async organisePDF(file, pages) {
      if (!pages.length) throw new Error('Keep at least one page.');
      const { PDFDocument, degrees } = await CR().load('pdflib');
      const src = await loadPdfLib(file);
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, pages.map((p) => p.index));
      copied.forEach((page, i) => {
        const extra = pages[i].rotation || 0;
        if (extra) page.setRotation(degrees((page.getRotation().angle + extra) % 360));
        out.addPage(page);
      });
      return out.save();
    },

    /**
     * Stamp a signature PNG on one page.
     * placement: {position: 'bottom-right'|'bottom-left'|'bottom-center'|'top-right'|'top-left'|'center', widthPct: 10..60}
     */
    async stampSignature(file, pngDataUrl, pageIndex, placement) {
      const doc = await loadPdfLib(file);
      const img = await doc.embedPng(pngDataUrl);
      const pages = doc.getPages();
      const page = pages[Math.min(Math.max(pageIndex, 0), pages.length - 1)];
      const { width: pw, height: ph } = page.getSize();
      const w = pw * (placement.widthPct || 30) / 100;
      const h = w * (img.height / img.width);
      const m = Math.min(pw, ph) * 0.06;
      const pos = placement.position || 'bottom-right';
      const x = pos.endsWith('left') ? m : pos.endsWith('right') ? pw - w - m : (pw - w) / 2;
      const y = pos.startsWith('top') ? ph - h - m : pos === 'center' ? (ph - h) / 2 : m;
      page.drawImage(img, { x, y, width: w, height: h });
      return doc.save();
    },

    /** Render pages to images → [{name, blob}] */
    async pdfToImages(file, { format = 'png', scale = 2, quality = 0.9, range = '' } = {}, onProgress) {
      const doc = await pdfjsDoc(file);
      const indices = this.parsePageRange(range, doc.numPages);
      const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
      const ext = format === 'jpeg' ? 'jpg' : 'png';
      const base = CR().baseName(file.name);
      const out = [];
      for (let n = 0; n < indices.length; n++) {
        const page = await doc.getPage(indices[n] + 1);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        out.push({ name: `${base}_page-${indices[n] + 1}.${ext}`, blob: await canvasToBlob(canvas, mime, quality) });
        page.cleanup();
        canvas.width = canvas.height = 0;
        onProgress && onProgress((n + 1) / indices.length);
      }
      await closePdf(doc);
      return out;
    },

    /** Images → one PDF. pageSize: 'fit' | 'a4' | 'letter'. */
    async imagesToPdf(files, { pageSize = 'fit', margin = 0 } = {}, onProgress) {
      const { PDFDocument } = await CR().load('pdflib');
      const doc = await PDFDocument.create();
      const SIZES = { a4: [595.28, 841.89], letter: [612, 792] };
      for (let i = 0; i < files.length; i++) {
        // Normalise every format (WebP, GIF, EXIF-rotated JPEG…) through a canvas.
        const bitmap = await createImageBitmap(files[i]);
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        const isPng = /png$/i.test(files[i].type);
        if (!isPng) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close && bitmap.close();
        const blob = await canvasToBlob(canvas, isPng ? 'image/png' : 'image/jpeg', 0.92);
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const img = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        let pw, ph;
        if (pageSize === 'fit') { pw = img.width * 0.75 + margin * 2; ph = img.height * 0.75 + margin * 2; }
        else {
          [pw, ph] = SIZES[pageSize];
          if (img.width > img.height) [pw, ph] = [ph, pw];
        }
        const page = doc.addPage([pw, ph]);
        const scale = Math.min((pw - margin * 2) / img.width, (ph - margin * 2) / img.height);
        const w = img.width * scale, h = img.height * scale;
        page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
        canvas.width = canvas.height = 0;
        onProgress && onProgress((i + 1) / files.length);
      }
      return doc.save();
    },

    // ── QPDF (WebAssembly) — protect / unlock / repair, same engine as the server ──
    async qpdf(file, args) {
      const factory = await CR().load('qpdf');
      const logs = [];
      const mod = await factory({
        locateFile: () => `${CR().VENDOR}qpdf/qpdf.wasm?v=${CR().version()}`,
        noInitialRun: true,
        print: (t) => logs.push(t),
        printErr: (t) => logs.push(t),
      });
      mod.FS.writeFile('/in.pdf', new Uint8Array(await file.arrayBuffer()));
      let code = 0;
      const argv = args.map((a) => (a === '{in}' ? '/in.pdf' : a === '{out}' ? '/out.pdf' : a));
      try { code = mod.callMain(argv); } catch (e) { code = typeof e.status === 'number' ? e.status : 2; }
      let out = null;
      try { out = mod.FS.readFile('/out.pdf'); } catch (_) { /* no output written */ }
      // qpdf exit codes: 0 = ok, 3 = ok with warnings, 2 = error.
      if (!out || code === 2) {
        if (/invalid password/i.test(logs.join(' '))) throw new Error('That password is not correct.');
        throw new Error('This PDF could not be processed. It may be badly damaged.');
      }
      return out;
    },

    protect(file, password) {
      if (!password || password.length > 127) throw new Error('Password must be between 1 and 127 characters.');
      const owner = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('');
      return this.qpdf(file, ['--encrypt', password, owner, '256', '--', '{in}', '{out}']);
    },

    async unlock(file, password) {
      try {
        return await this.qpdf(file, [`--password=${password}`, '--decrypt', '{in}', '{out}']);
      } catch (_) {
        throw new Error('That password is not correct, or the file is damaged.');
      }
    },

    /**
     * Repair: QPDF first; if it gives up, fall back to pdf-lib, which reads
     * objects one by one and doesn't need the (often broken) xref table.
     */
    async repair(file) {
      try {
        return await this.qpdf(file, ['--object-streams=generate', '{in}', '{out}']);
      } catch (_) {
        const { PDFDocument } = await CR().load('pdflib');
        try {
          const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true, throwOnInvalidObject: false });
          if (!doc.getPageCount()) throw new Error('no pages');
          return await doc.save({ useObjectStreams: true });
        } catch (e) {
          throw new Error('This PDF is too damaged to repair.');
        }
      }
    },

    // ── Compression ──
    /**
     * Mode 1 — "keep text": recompress the photos inside the PDF.
     * Handles JPEG images and plain 8-bit RGB/grey images. Masks, CMYK and special
     * encodings are left alone so the document never breaks.
     */
    async compressImages(file, { quality = 0.6, maxSide = 1600, grayscale = false } = {}, onProgress) {
      const { PDFName, PDFRawStream, PDFNumber, PDFArray, decodePDFRawStream } = await CR().load('pdflib');
      const doc = await loadPdfLib(file);
      const ctx = doc.context;
      const N = (n) => PDFName.of(n);
      const masks = new Set();
      const images = [];
      for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
        if (!(obj instanceof PDFRawStream)) continue;
        const d = obj.dict;
        const sm = d.get(N('SMask'));
        if (sm) masks.add(sm.toString());
        const mk = d.get(N('Mask'));
        if (mk && !(mk instanceof PDFArray)) masks.add(mk.toString());
        if (d.get(N('Subtype')) === N('Image')) images.push([ref, obj]);
      }
      let done = 0, changed = 0;
      for (const [ref, obj] of images) {
        onProgress && onProgress(done++ / images.length);
        if (masks.has(ref.toString())) continue;
        const d = obj.dict;
        if (d.get(N('ImageMask')) || d.get(N('Decode'))) continue;
        let filter = d.get(N('Filter'));
        if (filter instanceof PDFArray) filter = filter.size() === 1 ? filter.get(0) : 'multi';
        const cs = d.get(N('ColorSpace'));
        if (cs === N('DeviceCMYK')) continue;
        const w = d.get(N('Width'))?.asNumber?.();
        const h = d.get(N('Height'))?.asNumber?.();
        if (!w || !h) continue;
        let bitmap = null;
        try {
          if (filter === N('DCTDecode')) {
            bitmap = await createImageBitmap(new Blob([obj.contents], { type: 'image/jpeg' }));
          } else if ((filter === N('FlateDecode') || !filter) && !d.get(N('DecodeParms'))
                     && d.get(N('BitsPerComponent'))?.asNumber?.() === 8
                     && (cs === N('DeviceRGB') || cs === N('DeviceGray'))) {
            const raw = filter ? decodePDFRawStream(obj).decode() : obj.contents;
            const ch = cs === N('DeviceRGB') ? 3 : 1;
            if (raw.length < w * h * ch) continue;
            const id = new ImageData(w, h);
            for (let i = 0, j = 0; i < w * h; i++, j += ch) {
              id.data[i * 4] = raw[j];
              id.data[i * 4 + 1] = raw[ch === 3 ? j + 1 : j];
              id.data[i * 4 + 2] = raw[ch === 3 ? j + 2 : j];
              id.data[i * 4 + 3] = 255;
            }
            bitmap = await createImageBitmap(id);
          } else {
            continue;
          }
        } catch (_) {
          continue;
        }
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
        const nw = Math.max(1, Math.round(bitmap.width * scale));
        const nh = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = nw; canvas.height = nh;
        const c2 = canvas.getContext('2d');
        if (grayscale) c2.filter = 'grayscale(1)';
        c2.drawImage(bitmap, 0, 0, nw, nh);
        bitmap.close && bitmap.close();
        const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
        canvas.width = canvas.height = 0;
        if (blob.size >= obj.contents.length) continue;
        const nd = d.clone(ctx);
        nd.set(N('Filter'), N('DCTDecode'));
        nd.set(N('Width'), PDFNumber.of(nw));
        nd.set(N('Height'), PDFNumber.of(nh));
        nd.set(N('BitsPerComponent'), PDFNumber.of(8));
        nd.set(N('ColorSpace'), grayscale || cs === N('DeviceGray') ? N('DeviceGray') : N('DeviceRGB'));
        nd.delete(N('DecodeParms'));
        ctx.assign(ref, PDFRawStream.of(nd, new Uint8Array(await blob.arrayBuffer())));
        changed++;
      }
      onProgress && onProgress(1);
      return { bytes: await doc.save({ useObjectStreams: true }), changed, total: images.length };
    },

    /** Mode 2 — "smallest": each page becomes a JPEG (text is no longer selectable). */
    async compressPages(file, { dpi = 110, quality = 0.6, grayscale = false } = {}, onProgress) {
      const { PDFDocument } = await CR().load('pdflib');
      const src = await pdfjsDoc(file);
      const out = await PDFDocument.create();
      for (let i = 1; i <= src.numPages; i++) {
        const page = await src.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: dpi / 72 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(vp.width);
        canvas.height = Math.ceil(vp.height);
        const c2 = canvas.getContext('2d');
        c2.fillStyle = '#fff';
        c2.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: c2, viewport: vp }).promise;
        if (grayscale) {
          c2.globalCompositeOperation = 'saturation';
          c2.fillStyle = '#000';
          c2.fillRect(0, 0, canvas.width, canvas.height);
        }
        const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
        const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
        out.addPage([base.width, base.height]).drawImage(img, { x: 0, y: 0, width: base.width, height: base.height });
        canvas.width = canvas.height = 0;
        page.cleanup();
        onProgress && onProgress(i / src.numPages);
      }
      await closePdf(src);
      return { bytes: await out.save({ useObjectStreams: true }) };
    },

    /**
     * Shrink to a target size ("compress PDF to 200 KB").
     * First recompresses images (keeps text). If that is not enough and
     * allowPages is true, turns pages into images at falling resolutions.
     */
    async compressToTarget(file, targetBytes, { allowPages = true, grayscale = false } = {}, onStatus) {
      let best = null;
      const keep = (bytes, how) => {
        if (!best || bytes.length < best.bytes.length) best = { bytes, how };
        return bytes.length <= targetBytes;
      };
      for (const [q, side] of [[0.75, 2200], [0.6, 1700], [0.5, 1300], [0.4, 1000], [0.3, 800]]) {
        onStatus && onStatus(`Recompressing images at ${Math.round(q * 100)}% quality…`);
        const r = await this.compressImages(file, { quality: q, maxSide: side, grayscale });
        if (keep(r.bytes, 'images')) return { ...best, reached: true };
        if (r.changed === 0) break; // no photos left to shrink
      }
      if (allowPages) {
        for (const [dpi, q] of [[150, 0.7], [120, 0.6], [100, 0.55], [85, 0.5], [72, 0.45], [60, 0.4], [50, 0.35]]) {
          onStatus && onStatus(`Turning pages into images at ${dpi} dpi…`);
          const r = await this.compressPages(file, { dpi, quality: q, grayscale });
          if (keep(r.bytes, 'pages')) return { ...best, reached: true };
        }
      }
      return { ...best, reached: false };
    },

    /** Extract text as Markdown, rebuilding lines and guessing headings from font size. */
    async pdfToMarkdown(file) {
      const doc = await pdfjsDoc(file);
      let md = `# ${CR().baseName(file.name)}\n\n`;
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const { items } = await page.getTextContent();
        const lines = [];
        for (const it of items) {
          if (!it.str || !it.str.trim()) { if (it.hasEOL && lines.length) lines[lines.length - 1].eol = true; continue; }
          const y = Math.round(it.transform[5]);
          const size = Math.abs(it.transform[3]) || it.height || 10;
          const last = lines[lines.length - 1];
          if (last && Math.abs(last.y - y) <= size * 0.4 && !last.eol) {
            last.text += (last.text.endsWith(' ') || it.str.startsWith(' ') ? '' : ' ') + it.str;
            last.size = Math.max(last.size, size);
          } else {
            lines.push({ y, size, text: it.str, eol: !!it.hasEOL });
          }
        }
        // Body text size = the font size that covers the most characters.
        const weight = {};
        for (const l of lines) { const k = Math.round(l.size); weight[k] = (weight[k] || 0) + l.text.length; }
        const body = +Object.entries(weight).sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
        if (doc.numPages > 1) md += `<!-- Page ${i} -->\n\n`;
        let para = [];
        let prevY = null;
        const flush = () => { if (para.length) { md += para.join(' ').replace(/\s+/g, ' ').trim() + '\n\n'; para = []; } };
        for (const l of lines) {
          const text = l.text.trim();
          if (l.size >= body * 1.6) { flush(); md += `## ${text}\n\n`; }
          else if (l.size >= body * 1.25) { flush(); md += `### ${text}\n\n`; }
          else if (/^([•▪●◦‣\-*]|\d+[.)])\s+/.test(text)) { flush(); md += `- ${text.replace(/^([•▪●◦‣\-*]|\d+[.)])\s+/, '')}\n`; }
          else {
            if (prevY !== null && Math.abs(prevY - l.y) > body * 1.9) flush();
            para.push(text);
          }
          prevY = l.y;
        }
        flush();
        page.cleanup();
      }
      await closePdf(doc);
      return md.replace(/\n{3,}/g, '\n\n');
    },
  };

  window.PDFToolsEngine = PDFToolsEngine;
})();
