/* Page logic for index.html (Alpine.js component). */
function home() {
  const tools = JSON.parse(document.getElementById('tool-data').textContent);
  return {
    tools, files: [], results: [], action: 'compress_jpg', busy: false, percent: 0, status: '',
    query: '', category: 'all',
    runsShort: { browser: 'Browser', server: 'Server', hybrid: 'Browser / server' },
    categories: [
      { id: 'all', name: 'All' }, { id: 'pdf', name: 'PDF' }, { id: 'image', name: 'Image' },
      { id: 'media', name: 'Video & audio' }, { id: 'dev', name: 'Developer' }, { id: 'ai', name: 'AI Studio' },
      { id: 'browser', name: '🛡️ Browser-only' },
    ],
    get filtered() {
      const q = this.query.trim().toLowerCase();
      return this.tools.filter((t) => {
        const cat = this.category === 'all' || t.suite === this.category || (this.category === 'browser' && t.runs === 'browser');
        return cat && (!q || (t.name + ' ' + t.summary).toLowerCase().includes(q));
      });
    },
    fmt(b) { return CoreRunner.formatBytes(b); },
    addFiles(list) { this.files.push(...CoreRunner.validateFiles(list)); this.results = []; },
    clear() { this.files = []; this.results = []; this.percent = 0; },
    async run() {
      if (!this.files.length) return;
      this.busy = true; this.results = []; this.percent = 0;
      const isImg = (f) => /^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name);
      const isPdf = (f) => /\.pdf$/i.test(f.name);
      try {
        if (this.action === 'merge_pdf') {
          const pdfs = this.files.filter(isPdf);
          if (pdfs.length < 2) throw new Error('Choose at least two PDF files to merge.');
          this.status = 'Merging…'; this.percent = 50;
          const bytes = await PDFToolsEngine.mergePDFs(pdfs);
          this.results.push({ name: 'merged.pdf', blob: new Blob([bytes], { type: 'application/pdf' }) });
        } else if (this.action === 'create_zip') {
          this.status = 'Zipping…'; this.percent = 50;
          await CoreRunner.downloadZip(this.files.map((f) => ({ name: f.name, blob: f })), 'softool-files.zip');
        } else {
          const filter = this.action === 'pdf_markdown' ? isPdf : isImg;
          const list = this.files.filter(filter);
          if (!list.length) throw new Error('None of the chosen files fit this action.');
          const results = await CoreRunner.processSequentially(list, async (f) => {
            if (this.action === 'compress_jpg') return { name: CoreRunner.replaceExt(f.name, 'jpg'), blob: await ImageToolsEngine.processImageCanvas(f, { format: 'jpeg', quality: 0.8 }) };
            if (this.action === 'convert_webp') return { name: CoreRunner.replaceExt(f.name, 'webp'), blob: await ImageToolsEngine.processImageCanvas(f, { format: 'webp', quality: 0.85 }) };
            if (this.action === 'heic_jpg') return { name: CoreRunner.replaceExt(f.name, 'jpg'), blob: await ImageToolsEngine.convertHEIC(f, 'jpeg') };
            const md = await PDFToolsEngine.pdfToMarkdown(f);
            return { name: CoreRunner.replaceExt(f.name, 'md'), blob: new Blob([md], { type: 'text/markdown' }) };
          }, (p) => { this.percent = p.percent; this.status = p.file ? `Processing ${p.file.name}…` : 'Done'; });
          results.filter((r) => !r.ok).forEach((r) => CoreRunner.toast(`${r.file.name}: ${r.error}`, 'error'));
          this.results = results.filter((r) => r.ok).map((r) => r.output);
        }
        this.percent = 100;
        CoreRunner.toast('Done!', 'success');
      } catch (err) {
        CoreRunner.toast(CoreRunner.errorMessage(err), 'error');
      } finally {
        this.busy = false;
      }
    },
  };
}
