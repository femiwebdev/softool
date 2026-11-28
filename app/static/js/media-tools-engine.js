/**
 * Softool media engine — ffmpeg.wasm 0.11 (self-hosted) and JSZip, in the browser.
 *
 * ffmpeg.wasm needs SharedArrayBuffer, so the media pages are served with
 * Cross-Origin-Opener-Policy + Cross-Origin-Embedder-Policy. That is safe
 * because every script on the page is self-hosted.
 */
(function () {
  'use strict';
  const CR = () => window.CoreRunner;
  let ffmpegInstance = null;
  let ffmpegLoading = null;
  let progressCallback = null;
  let busy = false;

  const MIME = {
    mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', gif: 'image/gif',
    mp3: 'audio/mpeg', wav: 'audio/wav', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4',
  };
  const AUDIO = ['mp3', 'wav', 'aac', 'ogg', 'flac', 'm4a'];

  // Sensible codec choices per output format (all LGPL-friendly encoders in the core build).
  const ARGS = {
    mp4: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'],
    mov: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k'],
    mkv: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '160k'],
    webm: ['-c:v', 'libvpx', '-b:v', '1500k', '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libvorbis', '-b:a', '128k'],
    gif: ['-vf', 'fps=12,scale=480:-1:flags=lanczos', '-loop', '0'],
    mp3: ['-vn', '-c:a', 'libmp3lame', '-b:a', '192k'],
    wav: ['-vn', '-c:a', 'pcm_s16le'],
    aac: ['-vn', '-c:a', 'aac', '-b:a', '192k'],
    m4a: ['-vn', '-c:a', 'aac', '-b:a', '192k'],
    ogg: ['-vn', '-c:a', 'libvorbis', '-q:a', '5'],
    flac: ['-vn', '-c:a', 'flac'],
  };

  function safeName(name) { return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80); }

  const MediaToolsEngine = {
    AUDIO_FORMATS: AUDIO,

    supported() {
      return typeof SharedArrayBuffer !== 'undefined' && window.crossOriginIsolated !== false;
    },

    async getFFmpeg(onStatus) {
      if (!this.supported()) {
        throw new Error('Your browser cannot run the in-browser video engine here (SharedArrayBuffer is unavailable). Try an up-to-date Chrome, Edge or Firefox' + (document.body.dataset.edition === 'pro' ? ', or use server mode.' : '.'));
      }
      if (ffmpegInstance) return ffmpegInstance;
      if (!ffmpegLoading) {
        ffmpegLoading = (async () => {
          onStatus && onStatus('Loading the video engine (about 25 MB, cached after the first time)…');
          const { createFFmpeg } = await CR().load('ffmpeg');
          const instance = createFFmpeg({
            log: false,
            corePath: new URL(CR().VENDOR + 'ffmpeg/ffmpeg-core.js', location.href).href,
            progress: ({ ratio }) => progressCallback && progressCallback(Math.max(0, Math.min(1, ratio))),
          });
          await instance.load();
          ffmpegInstance = instance;
          return instance;
        })().catch((e) => { ffmpegLoading = null; throw e; });
      }
      return ffmpegLoading;
    },

    async run(file, outName, args, onProgress, onStatus) {
      if (busy) throw new Error('Another conversion is already running. Please wait for it to finish.');
      busy = true;
      const ffmpeg = await this.getFFmpeg(onStatus).catch((e) => { busy = false; throw e; });
      const { fetchFile } = window.FFmpeg;
      const inName = 'in_' + safeName(file.name);
      progressCallback = onProgress;
      try {
        onStatus && onStatus('Reading file…');
        ffmpeg.FS('writeFile', inName, await fetchFile(file));
        onStatus && onStatus('Processing…');
        await ffmpeg.run('-i', inName, ...args, outName);
        let data;
        try { data = ffmpeg.FS('readFile', outName); } catch (_) {
          const ext = outName.split('.').pop();
          throw new Error(AUDIO.includes(ext)
            ? 'Conversion failed. The file may have no audio track, be damaged, or use an unsupported codec.'
            : 'Conversion failed. The file may be damaged or use an unsupported codec.');
        }
        const ext = outName.split('.').pop();
        return new Blob([data.buffer], { type: MIME[ext] || 'application/octet-stream' });
      } finally {
        progressCallback = null;
        busy = false;
        for (const n of [inName, outName]) { try { ffmpeg.FS('unlink', n); } catch (_) { /* not created */ } }
      }
    },

    convertMedia(file, target, onProgress, onStatus) {
      if (!ARGS[target]) throw new Error('Unsupported output format.');
      return this.run(file, `out.${target}`, ARGS[target], onProgress, onStatus);
    },

    /** Remove a fixed logo with the delogo filter (box in video pixels). */
    delogo(file, box, onProgress, onStatus) {
      const vf = `delogo=x=${box.x}:y=${box.y}:w=${box.w}:h=${box.h}`;
      return this.run(file, 'out.mp4', ['-vf', vf, ...ARGS.mp4], onProgress, onStatus);
    },

    async createZip(files) {
      const JSZip = await CR().load('jszip');
      const zip = new JSZip();
      for (const f of files) zip.file(f.name, f);
      return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    },

    /** Extract a ZIP → [{name, blob, size}]. Guards against zip bombs and path tricks. */
    async extractZip(zipFile, { maxTotalBytes = 1024 * 1024 * 1024, maxEntries = 5000 } = {}) {
      const JSZip = await CR().load('jszip');
      let zip;
      try { zip = await JSZip.loadAsync(zipFile); } catch (_) { throw new Error('This is not a valid ZIP file (or it is encrypted).'); }
      const entries = Object.values(zip.files).filter((e) => !e.dir);
      if (entries.length > maxEntries) throw new Error(`This archive has too many files (${entries.length}).`);
      const out = [];
      let total = 0;
      for (const e of entries) {
        const blob = await e.async('blob');
        total += blob.size;
        if (total > maxTotalBytes) throw new Error('This archive expands to more than 1 GB, so it was not extracted.');
        const name = e.name.split('/').filter((p) => p && p !== '..' && p !== '.').join('/');
        out.push({ name, blob, size: blob.size });
      }
      return out;
    },

    /** Render a tone to a 16-bit PCM WAV blob. */
    async renderToneWav({ frequency, wave, duration, volume = 0.5, fade = 0.02 }) {
      const rate = 44100;
      const ctx = new OfflineAudioContext(1, Math.ceil(rate * duration), rate);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0, 0);
      gain.gain.linearRampToValueAtTime(volume, fade);
      gain.gain.setValueAtTime(volume, Math.max(fade, duration - fade));
      gain.gain.linearRampToValueAtTime(0, duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(0);
      osc.stop(duration);
      const buffer = await ctx.startRendering();
      const samples = buffer.getChannelData(0);
      const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
      const str = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
      str(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
      str(36, 'data'); view.setUint32(40, samples.length * 2, true);
      for (let i = 0; i < samples.length; i++) {
        const s = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      }
      return new Blob([view], { type: 'audio/wav' });
    },
  };

  window.MediaToolsEngine = MediaToolsEngine;
})();
