/* Page logic for media_tools.html (Alpine.js component). */
function mediaSuite(initialTab) {
  const M = () => window.MediaToolsEngine;
  return {
    activeTab: initialTab, busy: false, percent: 0, status: '',
    engineOk: window.MediaToolsEngine ? window.MediaToolsEngine.supported() : false,
    conv: { file: null, target: 'mp4' },
    vw: { file: null, url: null, box: null, start: null, time: 0, duration: 0, mode: 'browser', width: 0, height: 0 },
    zip: { files: [], name: 'archive.zip' },
    unzip: { entries: [], name: '' },
    tone: { frequency: 440, wave: 'sine', duration: 1.5, volume: 0.3 },
    tonePresets: [{ label: 'A4 · 440 Hz', f: 440 }, { label: 'Middle C · 261.6 Hz', f: 261.63 }, { label: 'Dial tone · 350 Hz', f: 350 }, { label: '1 kHz test', f: 1000 }, { label: 'Low · 100 Hz', f: 100 }],
    ...SuiteBase,

    init() { if (!this.engineOk && document.body.dataset.edition === 'pro') this.vw.mode = 'server'; },
    async task(fn) {
      if (this.busy) return;
      this.busy = true; this.percent = 0;
      try { await fn(); } catch (e) { this.fail(e); } finally { this.busy = false; }
    },

    pickConvert(list) { const [f] = CoreRunner.validateFiles(list, { accept: ['video/', 'audio/', '.mkv', '.mov', '.avi', '.flac', '.m4a'], max: 1 }); if (f) this.conv.file = f; },
    runConvert() {
      return this.task(async () => {
        const blob = await M().convertMedia(this.conv.file, this.conv.target, (p) => (this.percent = p * 100), (s) => (this.status = s));
        CoreRunner.downloadBlob(blob, CoreRunner.replaceExt(this.conv.file.name, this.conv.target));
        this.toast('Converted', 'success');
      });
    },

    pickVideo(list) {
      const [f] = CoreRunner.validateFiles(list, { accept: ['video/', '.mkv', '.mov', '.avi'], max: 1, maxBytes: CoreRunner.serverMaxBytes() });
      if (!f) return;
      this.resetVideo();
      this.vw.file = f; this.vw.url = URL.createObjectURL(f);
      const v = this.$refs.vwVideo;
      v.src = this.vw.url;
      v.onloadedmetadata = () => { this.vw.duration = v.duration || 0; this.vw.width = v.videoWidth; this.vw.height = v.videoHeight; v.currentTime = Math.min(1, (v.duration || 0) / 2); };
      v.onerror = () => this.toast('Your browser cannot preview this video.' + (document.body.dataset.edition === 'pro' ? ' Server mode may still work.' : ''), 'error');
    },
    grabFrame() {
      const v = this.$refs.vwVideo, c = this.$refs.vwCanvas;
      if (!v.videoWidth) return;
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      this.vw.time = v.currentTime;
    },
    vwStart(e) { const c = this.$refs.vwCanvas; c.setPointerCapture(e.pointerId); this.vw.start = CoreRunner.canvasPoint(c, e); this.vw.box = null; },
    vwMove(e) {
      if (!this.vw.start) return;
      const p = CoreRunner.canvasPoint(this.$refs.vwCanvas, e), s = this.vw.start;
      this.vw.box = { x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), width: Math.abs(p.x - s.x), height: Math.abs(p.y - s.y) };
    },
    boxStyle() {
      const b = this.vw.box, c = this.$refs.vwCanvas; if (!b || !c.width) return '';
      const sx = c.clientWidth / c.width, sy = c.clientHeight / c.height;
      return `left:${b.x * sx}px;top:${b.y * sy}px;width:${b.width * sx}px;height:${b.height * sy}px`;
    },
    clampBox() {
      const W = this.vw.width, H = this.vw.height, b = this.vw.box;
      const x = Math.max(1, Math.min(Math.round(b.x), W - 3)), y = Math.max(1, Math.min(Math.round(b.y), H - 3));
      return { x, y, w: Math.max(2, Math.min(Math.round(b.width), W - x - 1)), h: Math.max(2, Math.min(Math.round(b.height), H - y - 1)) };
    },
    runDelogo() {
      return this.task(async () => {
        const box = this.clampBox();
        const outName = `${CoreRunner.baseName(this.vw.file.name)}_clean.mp4`;
        if (this.vw.mode === 'browser') {
          const blob = await M().delogo(this.vw.file, box, (p) => (this.percent = p * 100), (s) => (this.status = s));
          CoreRunner.downloadBlob(blob, outName);
        } else {
          const fd = new FormData();
          fd.append('file', this.vw.file);
          fd.append('mask_x', box.x); fd.append('mask_y', box.y); fd.append('mask_w', box.w); fd.append('mask_h', box.h);
          const res = await CoreRunner.runServerJob('/watermark/video', fd, (p) => {
            this.status = p.message || ''; this.percent = (p.phase === 'upload' ? p.progress * 0.3 : 0.3 + p.progress * 0.7) * 100;
          });
          CoreRunner.downloadBlob(res.blob, res.name || outName);
        }
        this.toast('Done — your download has started.', 'success');
      });
    },
    resetVideo() {
      if (this.vw.url) URL.revokeObjectURL(this.vw.url);
      const mode = this.vw.mode;
      this.vw = { file: null, url: null, box: null, start: null, time: 0, duration: 0, mode, width: 0, height: 0 };
    },

    addZip(list) { this.zip.files.push(...CoreRunner.validateFiles(list)); },
    runZip() {
      return this.task(async () => {
        const name = (this.zip.name || 'archive').replace(/[\\/:*?"<>|]/g, '_').replace(/(\.zip)?$/i, '.zip');
        CoreRunner.downloadBlob(await M().createZip(this.zip.files), name, 'application/zip');
      });
    },
    runUnzip(list) {
      const [f] = CoreRunner.validateFiles(list, { accept: ['.zip'], max: 1 }); if (!f) return;
      return this.task(async () => { this.unzip.entries = await M().extractZip(f); this.unzip.name = f.name; });
    },
    async downloadAllUnzipped() {
      for (const e of this.unzip.entries) { CoreRunner.downloadBlob(e.blob, e.name.split('/').pop()); await new Promise((r) => setTimeout(r, 250)); }
    },

    toneParams() {
      return {
        frequency: Math.max(20, Math.min(20000, +this.tone.frequency || 440)),
        wave: this.tone.wave,
        duration: Math.max(0.1, Math.min(30, +this.tone.duration || 1)),
        volume: Math.max(0.01, Math.min(1, +this.tone.volume || 0.3)),
      };
    },
    async playTone() {
      try {
        const blob = await M().renderToneWav(this.toneParams());
        const url = URL.createObjectURL(blob), audio = new Audio(url);
        audio.onended = () => URL.revokeObjectURL(url);
        await audio.play();
      } catch (e) { this.fail(e); }
    },
    async downloadTone() {
      try {
        const p = this.toneParams();
        CoreRunner.downloadBlob(await M().renderToneWav(p), `tone_${Math.round(p.frequency)}Hz_${p.wave}.wav`);
      } catch (e) { this.fail(e); }
    },
  };
}
