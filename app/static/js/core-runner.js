/**
 * Softool core runtime — shared by every tool page.
 *
 * - Lazy-loads self-hosted, version-pinned libraries from /static/vendor
 *   (no third-party CDNs, so a strict Content-Security-Policy can apply).
 * - Downloads, ZIP bundling, file validation and toast notifications.
 * - Talks to server tools, with upload progress and background-job polling.
 */
(function () {
  'use strict';

  const VENDOR = '/static/vendor/';
  // Cache-busting: library URLs carry the site version, so upgrades reach every visitor.
  const V = () => (document.body && document.body.dataset.v) || '1';
  const LIBS = {
    pdflib: { src: 'pdf-lib.min.js', global: 'PDFLib' },
    pdfjs: { src: 'pdfjs/pdf.min.mjs', global: 'pdfjsLib', module: true },
    jszip: { src: 'jszip.min.js', global: 'JSZip' },
    heic2any: { src: 'heic2any.min.js', global: 'heic2any' },
    qrcode: { src: 'qrcode.js', global: 'qrcode' },
    ffmpeg: { src: 'ffmpeg/ffmpeg.min.js', global: 'FFmpeg' },
    qpdf: { src: 'qpdf/qpdf.js', global: 'Module', as: 'QPDFFactory' },
    ort: { src: 'ort/ort.wasm.min.js', global: 'ort' },
  };
  const loading = {};

  const CoreRunner = {
    MAX_BROWSER_FILE_BYTES: 1024 * 1024 * 1024, // browsers struggle beyond ~1 GB
    VENDOR,
    version: V,

    /** Load a pinned library once; resolves to its global object. */
    load(name) {
      const lib = LIBS[name];
      if (!lib) return Promise.reject(new Error(`Unknown library: ${name}`));
      const key = lib.as || lib.global;
      if (window[key]) return Promise.resolve(window[key]);
      if (!loading[name] && lib.module) {
        // ES-module libraries (pdf.js 4+) are loaded with dynamic import().
        loading[name] = import(`${VENDOR}${lib.src}?v=${V()}`).then((mod) => {
          if (name === 'pdfjs') mod.GlobalWorkerOptions.workerSrc = `${VENDOR}pdfjs/pdf.worker.min.mjs?v=${V()}`;
          window[key] = mod;
          return mod;
        }).catch((err) => {
          delete loading[name];
          throw new Error(`Could not load ${name}. Check your connection and try again.`);
        });
      }
      if (!loading[name]) {
        loading[name] = new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = `${VENDOR}${lib.src}?v=${V()}`;
          s.async = true;
          s.onload = () => {
            if (lib.as) { window[lib.as] = window[lib.global]; try { delete window[lib.global]; } catch (_) { window[lib.global] = undefined; } }
            window[key] ? resolve(window[key]) : reject(new Error(`${name} failed to initialise`));
          };
          s.onerror = () => {
            delete loading[name];
            reject(new Error(`Could not load ${name}. Check your connection and try again.`));
          };
          document.head.appendChild(s);
        });
      }
      return loading[name];
    },

    formatBytes(bytes) {
      if (!bytes) return '0 B';
      const k = 1024, units = ['B', 'KB', 'MB', 'GB'];
      const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
      return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + units[i];
    },

    baseName(name) {
      const i = name.lastIndexOf('.');
      return i > 0 ? name.slice(0, i) : name;
    },

    replaceExt(name, ext) {
      return `${this.baseName(name)}.${ext.replace(/^\./, '')}`;
    },

    savingPercent(before, after) {
      if (!before || !after) return 0;
      return Math.round(((before - after) / before) * 100);
    },

    downloadBlob(data, filename, mimeType = 'application/octet-stream') {
      const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 2000);
    },

    /** Bundle [{name, blob}] into a ZIP and download it. Duplicate names get a suffix. */
    async downloadZip(items, zipName = 'softool-files.zip') {
      const JSZip = await this.load('jszip');
      const zip = new JSZip();
      const used = new Set();
      for (const item of items) {
        let name = item.name, n = 1;
        while (used.has(name)) name = `${this.baseName(item.name)} (${n++})${item.name.slice(this.baseName(item.name).length)}`;
        used.add(name);
        zip.file(name, item.blob);
      }
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
      this.downloadBlob(blob, zipName, 'application/zip');
    },

    /**
     * Check files before processing.
     * @param {FileList|File[]} fileList
     * @param {{accept?: string[], maxBytes?: number, max?: number}} opts accept = extensions or MIME prefixes
     */
    validateFiles(fileList, opts = {}) {
      const files = Array.from(fileList || []);
      const maxBytes = opts.maxBytes || this.MAX_BROWSER_FILE_BYTES;
      const errors = [];
      const ok = files.filter((f) => {
        if (f.size > maxBytes) {
          errors.push(`"${f.name}" is ${this.formatBytes(f.size)}; the limit is ${this.formatBytes(maxBytes)}.`);
          return false;
        }
        if (opts.accept && opts.accept.length) {
          const lower = f.name.toLowerCase();
          const match = opts.accept.some((a) => a.startsWith('.') ? lower.endsWith(a) : (f.type || '').startsWith(a));
          if (!match) { errors.push(`"${f.name}" is not a supported file type.`); return false; }
        }
        return true;
      });
      if (opts.max && ok.length > opts.max) {
        errors.push(`Please choose at most ${opts.max} files.`);
        ok.length = opts.max;
      }
      errors.forEach((e) => this.toast(e, 'error'));
      return ok;
    },

    /** Run async work on each file one at a time (keeps memory use low). */
    async processSequentially(files, worker, onProgress) {
      const results = [];
      for (let i = 0; i < files.length; i++) {
        onProgress && onProgress({ index: i, total: files.length, file: files[i], percent: Math.round((i / files.length) * 100) });
        try {
          results.push({ ok: true, file: files[i], output: await worker(files[i], i) });
        } catch (err) {
          console.error(err);
          results.push({ ok: false, file: files[i], error: err.message || String(err) });
        }
      }
      onProgress && onProgress({ index: files.length, total: files.length, percent: 100 });
      return results;
    },

    toast(message, type = 'info') {
      window.dispatchEvent(new CustomEvent('toast', { detail: { message, type } }));
    },

    errorMessage(err) {
      return (err && err.message) || (typeof err === 'string' ? err : 'Something went wrong.');
    },

    /**
     * POST a form to a server tool with upload progress.
     * @returns {Promise<{blob?: Blob, json?: any, filename?: string}>}
     */
    postForm(url, formData, { onUploadProgress, expect = 'blob' } = {}) {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);
        xhr.responseType = expect === 'json' ? 'json' : 'blob';
        if (onUploadProgress) {
          xhr.upload.onprogress = (e) => e.lengthComputable && onUploadProgress(e.loaded / e.total);
        }
        xhr.onerror = () => reject(new Error('Network error. Check your connection and try again.'));
        xhr.onload = async () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            if (expect === 'json') return resolve({ json: xhr.response });
            const cd = xhr.getResponseHeader('Content-Disposition') || '';
            const m = /filename\*=UTF-8''([^;]+)/i.exec(cd) || /filename="?([^";]+)"?/i.exec(cd);
            return resolve({ blob: xhr.response, filename: m ? decodeURIComponent(m[1]) : undefined });
          }
          let detail = `Request failed (${xhr.status}).`;
          try {
            const body = expect === 'json' ? xhr.response : JSON.parse(await xhr.response.text());
            if (body && body.detail) detail = body.detail;
          } catch (_) { /* keep default */ }
          if (xhr.status === 429) detail = 'You are doing that too often. Please wait a minute and try again.';
          reject(new Error(detail));
        };
        let size = 0;
        for (const [, v] of formData.entries()) size += v instanceof Blob ? v.size : String(v).length;
        this.noteUpload(size);
        xhr.send(formData);
      });
    },

    /**
     * Start a background job on the server, poll until it finishes, then fetch the result.
     * onProgress({phase: 'upload'|'processing', progress: 0..1, message})
     */
    async runServerJob(url, formData, onProgress = () => {}) {
      const { json: job } = await this.postForm(url, formData, {
        expect: 'json',
        onUploadProgress: (p) => onProgress({ phase: 'upload', progress: p, message: `Uploading… ${Math.round(p * 100)}%` }),
      });
      let state = job;
      while (state.status === 'queued' || state.status === 'running') {
        onProgress({ phase: 'processing', progress: state.progress || 0, message: state.message });
        await new Promise((r) => setTimeout(r, 1500));
        const res = await fetch(`/jobs/${encodeURIComponent(job.id)}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('The job expired. Please try again.');
        state = await res.json();
      }
      if (state.status !== 'done') throw new Error(state.error || 'Processing failed.');
      onProgress({ phase: 'processing', progress: 1, message: 'Downloading result…' });
      const res = await fetch(state.download_url, { cache: 'no-store' });
      if (!res.ok) throw new Error('Could not download the result.');
      return { blob: await res.blob(), name: state.result_name, meta: state.meta || {} };
    },

    /** Copy text to the clipboard with a toast. */
    async copy(text) {
      try {
        await navigator.clipboard.writeText(text);
        this.toast('Copied to clipboard', 'success');
      } catch (_) {
        this.toast('Could not copy. Select the text and copy it manually.', 'error');
      }
    },

    /** Pointer position on a canvas, in the canvas's own pixel coordinates. */
    canvasPoint(canvas, e) {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(canvas.width, ((e.clientX - r.left) / r.width) * canvas.width)),
        y: Math.max(0, Math.min(canvas.height, ((e.clientY - r.top) / r.height) * canvas.height)),
      };
    },
  };

  window.CoreRunner = CoreRunner;

  /** Helpers shared by every tool-suite component: `{ ...SuiteBase, ... }`. */
  window.SuiteBase = {
    go(tab, slug, name) {
      this.activeTab = tab;
      history.replaceState(null, '', '/tools/' + slug + '/');
      if (name) document.title = `${name} — free online tool | ${document.body.dataset.app}`;
    },
    fmt(b) { return CoreRunner.formatBytes(b); },
    toast(msg, type) { CoreRunner.toast(msg, type); },
    fail(err) { CoreRunner.toast(CoreRunner.errorMessage(err), 'error'); },
    /** Read optional preset values from a landing page (data-preset JSON). */
    preset() {
      try { return JSON.parse(this.$root.dataset.preset || '{}'); } catch (_) { return {}; }
    },
  };

  /** Toast notifications (replace browser alert() popups). */
  window.toasts = function () {
    return {
      items: [], n: 0,
      push({ message, type = 'info' }) {
        const id = ++this.n;
        this.items.push({ id, message, type });
        setTimeout(() => this.dismiss(id), type === 'error' ? 8000 : 4000);
      },
      dismiss(id) { this.items = this.items.filter((t) => t.id !== id); },
    };
  };

  /** "Files uploaded from this page" meter. */
  window.uploadMeter = function () {
    return {
      bytes: 0,
      init() { window.addEventListener('uploaded', (e) => (this.bytes = e.detail)); },
      get label() { return this.bytes ? `${CoreRunner.formatBytes(this.bytes)} uploaded to our server` : '0 bytes uploaded — your files stay on this device'; },
    };
  };

  // Offline support / install as an app.
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
})();
