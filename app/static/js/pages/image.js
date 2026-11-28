/* Page logic for image_tools.html (Alpine.js component). */
function imageSuite(initialTab) {
  const E = () => window.ImageToolsEngine;
  const images = (list, opts = {}) => CoreRunner.validateFiles(list, { accept: ['image/', '.heic', '.heif'], ...opts });
  return {
    activeTab: initialTab, busy: false, percent: 0, status: '',
    cmp: { files: [], results: [], mode: 'quality', targetKB: 100, format: 'jpeg', quality: 0.8, maxWidth: null },
    fmtState: { files: [], target: 'png' },
    rs: { file: null, orig: { width: 0, height: 0 }, width: 0, height: 0, keep: true, crop: 'none', format: 'png' },
    heic: { files: [], to: 'jpeg' },
    wm: { loaded: false, file: null, box: null, start: null, history: [] },
    bg: { file: null, preview: null, result: null, resultUrl: null, useServer: false },
    pp: { file: null, spec: 'passport-35x45', white: true, zoom: 1.15, x: 0, y: -0.15, targetKB: null, blob: null, url: null, canvas: null, info: '' },
    up: { file: null, factor: 2 },
    specs: {},
    ...SuiteBase,

    init() {
      this.specs = window.ImageToolsEngine.PASSPORT_SPECS;
      const p = this.preset();
      if (p.targetKB) { this.cmp.mode = 'target'; this.cmp.targetKB = p.targetKB; }
      if (p.format) this.cmp.format = p.format;
      if (p.spec) this.pp.spec = p.spec;
      if (p.whiteBackground !== undefined) this.pp.white = p.whiteBackground;
    },

    saving(a, b) { const p = CoreRunner.savingPercent(a, b); return p >= 0 ? `-${p}%` : `+${-p}%`; },
    async task(fn) {
      if (this.busy) return;
      this.busy = true; this.percent = 0;
      try { await fn(); } catch (e) { this.fail(e); } finally { this.busy = false; }
    },

    addCompress(list) { this.cmp.files.push(...images(list)); this.cmp.results = []; },
    runCompress() {
      return this.task(async () => {
        const ext = E().extFor(this.cmp.format);
        const target = this.cmp.mode === 'target';
        const fmt = target && this.cmp.format === 'png' ? 'jpeg' : this.cmp.format;
        let missed = 0;
        const out = await CoreRunner.processSequentially(this.cmp.files, async (f) => {
          if (target) {
            const r = await E().compressToTarget(f, Math.max(5, +this.cmp.targetKB || 100) * 1024, { format: fmt });
            if (!r.reached) missed++;
            return { name: CoreRunner.replaceExt(f.name, E().extFor(fmt)), blob: r.blob };
          }
          return { name: CoreRunner.replaceExt(f.name, ext), blob: await E().processImageCanvas(f, { format: fmt, quality: this.cmp.quality, maxWidth: this.cmp.maxWidth || null }) };
        }, (p) => { this.percent = p.percent; this.status = p.file ? `Compressing ${p.file.name}` : 'Done'; });
        if (missed) this.toast(`${missed} image(s) could not get under ${this.cmp.targetKB} KB; the smallest version is shown.`, 'info');
        this.cmp.results = out.map((r) => (r.ok ? r.output : null));
        out.filter((r) => !r.ok).forEach((r) => this.toast(`${r.file.name}: ${r.error}`, 'error'));
        if (this.cmp.results.length === 1 && this.cmp.results[0]) CoreRunner.downloadBlob(this.cmp.results[0].blob, this.cmp.results[0].name);
      });
    },

    addFormat(list) { this.fmtState.files = images(list); },
    runFormat() {
      return this.task(async () => {
        const t = this.fmtState.target, ext = E().extFor(t);
        const out = [];
        for (const f of this.fmtState.files) out.push({ name: CoreRunner.replaceExt(f.name, ext), blob: await E().processImageCanvas(f, { format: t, quality: 0.92 }) });
        if (out.length === 1) CoreRunner.downloadBlob(out[0].blob, out[0].name);
        else await CoreRunner.downloadZip(out, `converted-${ext}.zip`);
      });
    },

    async pickResize(list) {
      const [f] = images(list, { max: 1 }); if (!f) return;
      try {
        this.rs.orig = await E().dimensions(f);
        this.rs.width = this.rs.orig.width; this.rs.height = this.rs.orig.height; this.rs.crop = 'none';
        this.rs.file = f;
      } catch (e) { this.fail(e); }
    },
    srcAspect() {
      if (this.rs.crop !== 'none') { const [a, b] = this.rs.crop.split(':').map(Number); return a / b; }
      return this.rs.orig.width / this.rs.orig.height;
    },
    syncAspect(changed) {
      if (!this.rs.keep) return;
      const r = this.srcAspect();
      if (changed === 'w' && this.rs.width) this.rs.height = Math.round(this.rs.width / r);
      if (changed === 'h' && this.rs.height) this.rs.width = Math.round(this.rs.height * r);
    },
    setPercent(v) {
      if (!v) return;
      this.rs.width = Math.round(this.rs.orig.width * v / 100);
      this.syncAspect('w');
      if (!this.rs.keep) this.rs.height = Math.round(this.rs.orig.height * v / 100);
    },
    runResize() {
      return this.task(async () => {
        const r = await E().resizeCrop(this.rs.file, { width: this.rs.width, height: this.rs.height, keepAspect: false, cropRatio: this.rs.crop, format: this.rs.format });
        CoreRunner.downloadBlob(r.blob, `${CoreRunner.baseName(this.rs.file.name)}_${r.width}x${r.height}.${E().extFor(this.rs.format)}`);
      });
    },

    addHeic(list) { this.heic.files = CoreRunner.validateFiles(list, { accept: ['.heic', '.heif', 'image/heic', 'image/heif'] }); },
    runHeic() {
      return this.task(async () => {
        const ext = E().extFor(this.heic.to);
        const out = await CoreRunner.processSequentially(this.heic.files, async (f) => ({ name: CoreRunner.replaceExt(f.name, ext), blob: await E().convertHEIC(f, this.heic.to) }),
          (p) => { this.percent = p.percent; this.status = p.file ? `Converting ${p.file.name}` : 'Done'; });
        out.filter((r) => !r.ok).forEach((r) => this.toast(r.error, 'error'));
        const ok = out.filter((r) => r.ok).map((r) => r.output);
        if (ok.length === 1) CoreRunner.downloadBlob(ok[0].blob, ok[0].name);
        else if (ok.length) await CoreRunner.downloadZip(ok, 'converted-photos.zip');
      });
    },

    async pickWatermark(list) {
      const [f] = images(list, { max: 1 }); if (!f) return;
      try {
        await E().drawToCanvas(f, this.$refs.wmCanvas);
        this.wm = { loaded: true, file: f, box: null, start: null, history: [] };
      } catch (e) { this.fail(e); }
    },
    wmStart(e) {
      const c = this.$refs.wmCanvas; c.setPointerCapture(e.pointerId);
      this.wm.start = CoreRunner.canvasPoint(c, e); this.wm.box = null;
    },
    wmMove(e) {
      if (!this.wm.start) return;
      const p = CoreRunner.canvasPoint(this.$refs.wmCanvas, e), s = this.wm.start;
      this.wm.box = { x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), width: Math.abs(p.x - s.x), height: Math.abs(p.y - s.y) };
    },
    wmEnd() { this.wm.start = null; if (this.wm.box && (this.wm.box.width < 2 || this.wm.box.height < 2)) this.wm.box = null; },
    wmBoxStyle() {
      const b = this.wm.box, c = this.$refs.wmCanvas; if (!b || !c.width) return '';
      const sx = c.clientWidth / c.width, sy = c.clientHeight / c.height;
      return `left:${b.x * sx}px;top:${b.y * sy}px;width:${b.width * sx}px;height:${b.height * sy}px`;
    },
    wmErase() {
      const c = this.$refs.wmCanvas, ctx = c.getContext('2d');
      if (this.wm.history.length >= 10) this.wm.history.shift();
      this.wm.history.push(ctx.getImageData(0, 0, c.width, c.height));
      E().inpaint(c, this.wm.box);
      this.wm.box = null;
    },
    wmUndo() { const s = this.wm.history.pop(); if (s) this.$refs.wmCanvas.getContext('2d').putImageData(s, 0, 0); },
    wmDownload() {
      this.$refs.wmCanvas.toBlob((b) => CoreRunner.downloadBlob(b, `${CoreRunner.baseName(this.wm.file.name)}_clean.png`), 'image/png');
    },

    pickBg(list) {
      const [f] = images(list, { max: 1 }); if (!f) return;
      this.resetBg(); this.bg.file = f; this.bg.preview = URL.createObjectURL(f);
    },
    resetBg() {
      [this.bg.preview, this.bg.resultUrl].forEach((u) => u && URL.revokeObjectURL(u));
      this.bg = { file: null, preview: null, result: null, resultUrl: null, useServer: this.bg.useServer };
    },
    runBg() {
      return this.task(async () => {
        let blob;
        if (this.bg.useServer) {
          this.status = 'Uploading…';
          blob = await E().removeBackground(this.bg.file, (p) => { this.percent = p * 100; this.status = p < 1 ? `Uploading… ${Math.round(p * 100)}%` : 'Removing background on the server…'; });
        } else {
          blob = await E().removeBackgroundBlob(this.bg.file, (s) => (this.status = s));
        }
        if (this.bg.resultUrl) URL.revokeObjectURL(this.bg.resultUrl);
        this.bg.result = blob; this.bg.resultUrl = URL.createObjectURL(blob);
        this.toast('Background removed', 'success');
      });
    },
    async downloadWhite() {
      const bmp = await createImageBitmap(this.bg.result);
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0);
      c.toBlob((b) => CoreRunner.downloadBlob(b, CoreRunner.baseName(this.bg.file.name) + '_white.jpg'), 'image/jpeg', 0.92);
    },

    pickPassport(list) {
      const [f] = images(list, { max: 1 }); if (!f) return;
      this.resetPassport(); this.pp.file = f;
      this.previewPassport();
    },
    resetPassport() {
      if (this.pp.url) URL.revokeObjectURL(this.pp.url);
      Object.assign(this.pp, { file: null, blob: null, url: null, canvas: null, info: '' });
    },
    previewPassport() {
      if (!this.pp.file) return;
      return this.task(async () => {
        const r = await E().passportPhoto(this.pp.file, { spec: this.pp.spec, zoom: this.pp.zoom, offsetX: this.pp.x, offsetY: this.pp.y,
          whiteBackground: this.pp.white, targetKB: this.pp.targetKB || null }, (s) => (this.status = s));
        if (this.pp.url) URL.revokeObjectURL(this.pp.url);
        this.pp.blob = r.blob; this.pp.canvas = r.canvas; this.pp.url = URL.createObjectURL(r.blob);
        this.pp.info = `${r.spec.w} × ${r.spec.h} px · ${CoreRunner.formatBytes(r.blob.size)}`;
      });
    },
    async downloadPassport() {
      if (this.pp.targetKB) await this.previewPassport();
      CoreRunner.downloadBlob(this.pp.blob, `passport_${this.pp.spec}.jpg`);
    },
    async downloadSheet() {
      const r = await E().printSheet(this.pp.canvas, this.specs[this.pp.spec]);
      CoreRunner.downloadBlob(r.blob, `passport_print_sheet_${r.count}.jpg`);
    },

    pickUpscale(list) { const [f] = images(list, { max: 1 }); if (f) this.up.file = f; },
    runUpscale() {
      return this.task(async () => {
        const r = await E().upscale(this.up.file, this.up.factor);
        CoreRunner.downloadBlob(r.blob, `${CoreRunner.baseName(this.up.file.name)}_x${this.up.factor}.png`);
        this.toast(`Enlarged to ${r.width} × ${r.height} px`, 'success');
      });
    },
  };
}
