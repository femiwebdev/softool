/* Page logic for pdf_tools.html (Alpine.js component). */
function pdfSuite(initialTab) {
  const P = () => window.PDFToolsEngine;
  return {
    activeTab: initialTab, busy: false, percent: 0, status: '', lastResult: null,
    merge: { files: [], drag: null },
    split: { file: null, pages: 0, range: '', mode: 'one' },
    org: { file: null, pages: [], loading: false, loadPct: 0, drag: null },
    sig: { drawing: false, color: '#1e3a8a', dirty: false },
    sign: { file: null, pages: 0, page: 1, position: 'bottom-right', width: 30 },
    toImg: { file: null, format: 'png', scale: 2, range: '' },
    fromImg: { files: [], pageSize: 'fit', margin: 0, drag: null },
    md: { result: '', name: '' },
    files: { compress: null, protect: null, unlock: null, repair: null, docx: null },
    opts: { mode: 'level', level: 'medium', targetKB: 200, targetUnit: 'KB', allowPages: true, grayscale: false, useServer: false,
            password: '', password2: '', unlockPassword: '' },
    ...SuiteBase,

    init() {
      const p = this.preset();
      if (p.targetKB) {
        this.opts.mode = 'target';
        if (p.targetKB >= 1024 && p.targetKB % 1024 === 0) { this.opts.targetKB = p.targetKB / 1024; this.opts.targetUnit = 'MB'; }
        else { this.opts.targetKB = p.targetKB; this.opts.targetUnit = 'KB'; }
      }
    },

    pdfs(list, max) { return CoreRunner.validateFiles(list, { accept: ['.pdf'], max }); },
    moveItem(arr, from, to) {
      if (from == null || to < 0 || to >= arr.length || from === to) return;
      const [x] = arr.splice(from, 1); arr.splice(to, 0, x);
    },
    save(bytes, name) { CoreRunner.downloadBlob(new Blob([bytes], { type: 'application/pdf' }), name); },
    async task(fn) {
      if (this.busy) return;
      this.busy = true; this.percent = 0;
      try { await fn(); } catch (e) { this.fail(e); } finally { this.busy = false; }
    },

    addMerge(list) { this.merge.files.push(...this.pdfs(list)); },
    runMerge() { return this.task(async () => { this.save(await P().mergePDFs(this.merge.files), 'merged.pdf'); this.toast('PDFs merged', 'success'); }); },

    async pickSplit(list) {
      const [f] = this.pdfs(list, 1); if (!f) return;
      try { this.split.pages = await P().pageCount(f); this.split.file = f; } catch (e) { this.fail(e); }
    },
    runSplit() {
      return this.task(async () => {
        const idx = P().parsePageRange(this.split.range, this.split.pages);
        const base = CoreRunner.baseName(this.split.file.name);
        if (this.split.mode === 'each') await CoreRunner.downloadZip(await P().splitEachPage(this.split.file, idx), `${base}_pages.zip`);
        else this.save(await P().extractPages(this.split.file, idx), `${base}_extract.pdf`);
      });
    },

    async pickOrganise(list) {
      const [f] = this.pdfs(list, 1); if (!f) return;
      this.org.file = f; this.org.pages = []; this.org.loading = true; this.org.loadPct = 0;
      try { this.org.pages = await P().renderThumbnails(f, 180, (p) => (this.org.loadPct = p * 100)); }
      catch (e) { this.fail(e); this.org.file = null; }
      finally { this.org.loading = false; }
    },
    runOrganise() {
      return this.task(async () => {
        const pages = this.org.pages.filter((p) => !p.deleted).map((p) => ({ index: p.index, rotation: p.rotation }));
        this.save(await P().organisePDF(this.org.file, pages), `${CoreRunner.baseName(this.org.file.name)}_organised.pdf`);
      });
    },

    sigStart(e) {
      const c = this.$refs.sig, ctx = c.getContext('2d'), pt = CoreRunner.canvasPoint(c, e);
      c.setPointerCapture(e.pointerId);
      ctx.beginPath(); ctx.moveTo(pt.x, pt.y);
      this.sig.drawing = true; this.sig.dirty = true;
    },
    sigMove(e) {
      if (!this.sig.drawing) return;
      const c = this.$refs.sig, ctx = c.getContext('2d'), pt = CoreRunner.canvasPoint(c, e);
      ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = this.sig.color;
      ctx.lineTo(pt.x, pt.y); ctx.stroke();
    },
    clearSig() { const c = this.$refs.sig; c.getContext('2d').clearRect(0, 0, c.width, c.height); this.sig.dirty = false; },
    async pickSign(list) {
      const [f] = this.pdfs(list, 1); if (!f) return;
      try { this.sign.pages = await P().pageCount(f); this.sign.file = f; this.sign.page = 1; } catch (e) { this.fail(e); }
    },
    runSign() {
      if (!this.sig.dirty) return this.toast('Draw your signature first.', 'error');
      return this.task(async () => {
        // Crop the signature to its drawn area so placement is accurate.
        const c = this.$refs.sig, ctx = c.getContext('2d');
        const { data } = ctx.getImageData(0, 0, c.width, c.height);
        let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4 + 3]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        const crop = document.createElement('canvas');
        crop.width = x1 - x0 + 8; crop.height = y1 - y0 + 8;
        crop.getContext('2d').drawImage(c, x0 - 4, y0 - 4, crop.width, crop.height, 0, 0, crop.width, crop.height);
        const bytes = await P().stampSignature(this.sign.file, crop.toDataURL('image/png'), (this.sign.page || 1) - 1, { position: this.sign.position, widthPct: this.sign.width });
        this.save(bytes, `${CoreRunner.baseName(this.sign.file.name)}_signed.pdf`);
      });
    },

    pickToImg(list) { const [f] = this.pdfs(list, 1); if (f) this.toImg.file = f; },
    runToImages() {
      return this.task(async () => {
        this.status = 'Rendering pages…';
        const imgs = await P().pdfToImages(this.toImg.file, { format: this.toImg.format, scale: this.toImg.scale, range: this.toImg.range }, (p) => (this.percent = p * 100));
        if (imgs.length === 1) CoreRunner.downloadBlob(imgs[0].blob, imgs[0].name);
        else await CoreRunner.downloadZip(imgs, `${CoreRunner.baseName(this.toImg.file.name)}_images.zip`);
      });
    },

    addFromImg(list) { this.fromImg.files.push(...CoreRunner.validateFiles(list, { accept: ['image/'] })); },
    runFromImages() {
      if (!this.fromImg.files.length) return;
      return this.task(async () => {
        this.status = 'Adding images…';
        this.save(await P().imagesToPdf(this.fromImg.files, { pageSize: this.fromImg.pageSize, margin: this.fromImg.margin }, (p) => (this.percent = p * 100)), 'images.pdf');
      });
    },

    runMarkdown(list) {
      const [f] = this.pdfs(list, 1); if (!f) return;
      return this.task(async () => {
        this.md.result = await P().pdfToMarkdown(f);
        this.md.name = CoreRunner.replaceExt(f.name, 'md');
        if (this.md.result.trim().split('\n').length < 3) this.toast('Very little text was found. This may be a scanned PDF.', 'info');
      });
    },

    pickFile(tab, list) {
      const accept = tab === 'docx' ? ['.docx', '.doc', '.odt', '.rtf', '.pptx', '.ppt', '.odp', '.xlsx', '.xls', '.ods'] : ['.pdf'];
      const maxBytes = tab === 'docx' ? CoreRunner.serverMaxBytes() : undefined;
      const [f] = CoreRunner.validateFiles(list, { accept, max: 1, maxBytes });
      if (f) { this.files[tab] = f; this.lastResult = null; }
    },

    async serverPost(url, fd) {
      this.status = 'Uploading…';
      const { blob, filename } = await CoreRunner.postForm(url, fd, {
        onUploadProgress: (p) => { this.percent = p * 100; this.status = p < 1 ? `Uploading… ${Math.round(p * 100)}%` : 'Processing on the server…'; },
      });
      return { blob, filename };
    },

    runFileTool(tab) {
      const file = this.files[tab];
      const fmt = (b) => CoreRunner.formatBytes(b);
      const base = CoreRunner.baseName(file.name);
      if (tab === 'protect') {
        if (!this.opts.password) return this.toast('Enter a password.', 'error');
        if (this.opts.password !== this.opts.password2) return this.toast('The passwords do not match.', 'error');
      }
      return this.task(async () => {
        let bytes, name, note = '', warn = false;
        if (tab === 'compress') {
          const o = this.opts;
          if (o.useServer) {
            const fd = new FormData();
            fd.append('file', file);
            fd.append('level', ['low', 'medium', 'high'].includes(o.level) ? o.level : 'high');
            const r = await this.serverPost('/doc/compress-pdf', fd);
            bytes = r.blob;
          } else if (o.mode === 'target') {
            const target = Math.max(10, +o.targetKB || 200) * (o.targetUnit === 'MB' ? 1024 * 1024 : 1024);
            if (file.size <= target) {
              this.toast(`This PDF is already ${fmt(file.size)} — under your limit.`, 'success');
            }
            const r = await P().compressToTarget(file, target, { allowPages: o.allowPages, grayscale: o.grayscale }, (s) => (this.status = s));
            bytes = r.bytes;
            if (!r.reached) {
              warn = true;
              note = ` Closest we could get is ${fmt(r.bytes.length)}.` + (o.allowPages ? ' Try greyscale.' : ' Tick “Allow pages to become images”.');
            } else if (r.how === 'pages') {
              note = ' Pages were turned into images to fit, so text is no longer selectable.';
            }
          } else {
            const levels = { low: [0.8, 2400], medium: [0.62, 1700], high: [0.45, 1200] };
            if (o.level === 'extreme') {
              this.status = 'Turning pages into images…';
              bytes = (await P().compressPages(file, { dpi: 96, quality: 0.5, grayscale: o.grayscale }, (p) => (this.percent = p * 100))).bytes;
            } else {
              this.status = 'Recompressing images…';
              const [quality, maxSide] = levels[o.level];
              const r = await P().compressImages(file, { quality, maxSide, grayscale: o.grayscale }, (p) => (this.percent = p * 100));
              bytes = r.bytes;
              if (r.changed === 0) note = ' This PDF has few photos to shrink; try “Extreme” or a target size.';
            }
          }
          const size = bytes.size ?? bytes.length;
          name = `${base}_compressed.pdf`;
          note = `${fmt(file.size)} → ${fmt(size)} (${Math.max(0, CoreRunner.savingPercent(file.size, size))}% smaller).` + note;
          if (size >= file.size) { bytes = file; note = 'This PDF is already as small as we can make it at this setting.'; warn = true; }
        } else if (tab === 'protect') {
          this.status = 'Encrypting…';
          bytes = await P().protect(file, this.opts.password);
          name = `${base}_protected.pdf`;
          this.opts.password = this.opts.password2 = '';
          note = 'Encrypted with AES-256.';
        } else if (tab === 'unlock') {
          this.status = 'Unlocking…';
          bytes = await P().unlock(file, this.opts.unlockPassword);
          name = `${base}_unlocked.pdf`;
          this.opts.unlockPassword = '';
          note = 'Password removed.';
        } else if (tab === 'repair') {
          this.status = 'Repairing…';
          bytes = await P().repair(file);
          name = `${base}_repaired.pdf`;
          note = 'Repaired — check the pages look right.';
        } else if (tab === 'docx') {
          const fd = new FormData();
          fd.append('file', file);
          const r = await this.serverPost('/doc/convert-to-pdf', fd);
          bytes = r.blob; name = r.filename || `${base}.pdf`; note = 'Converted.';
        }
        CoreRunner.downloadBlob(bytes instanceof Blob ? bytes : new Blob([bytes], { type: 'application/pdf' }), name);
        this.lastResult = { tab, text: note + ' Your download has started.', warn };
      });
    },
  };
}
