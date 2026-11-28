/**
 * Softool developer tools — all local except exchange rates.
 *
 * Exchange rates come from the open-source, CC0-licensed currency-api project
 * (github.com/fawazahmed0/exchange-api), which includes NGN, GHS, KES and other
 * currencies the ECB does not publish. Only the currency code is requested —
 * nothing about the user is sent.
 */
(function () {
  'use strict';

  const RATE_SOURCES = [
    (c) => `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${c}.json`,
    (c) => `https://latest.currency-api.pages.dev/v1/currencies/${c}.json`,
  ];
  const POPULAR = ['NGN', 'USD', 'EUR', 'GBP', 'GHS', 'KES', 'ZAR', 'CAD', 'AUD', 'JPY', 'CNY', 'INR', 'AED', 'SAR', 'CHF', 'XOF', 'XAF', 'EGP'];

  function currencyName(code) {
    try { return new Intl.DisplayNames(['en'], { type: 'currency' }).of(code); } catch (_) { return code; }
  }

  const DevToolsEngine = {
    POPULAR_CURRENCIES: POPULAR,
    currencyName,

    /** Fetch rates for a base currency. Never falls back to made-up numbers. */
    async fetchCurrencyRates(base) {
      const code = base.toLowerCase();
      if (!/^[a-z]{3}$/.test(code)) throw new Error('Invalid currency code.');
      const cacheKey = `rates:${code}`;
      try {
        const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
        if (cached && Date.now() - cached.t < 3600_000) return cached.v;
      } catch (_) { /* ignore */ }
      let lastErr;
      for (const src of RATE_SOURCES) {
        try {
          const res = await fetch(src(code), { credentials: 'omit', referrerPolicy: 'no-referrer' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          const rates = {};
          for (const [k, v] of Object.entries(json[code] || {})) {
            const up = k.toUpperCase();
            // Keep real ISO-4217 currencies; skip crypto tokens.
            if (/^[A-Z]{3}$/.test(up) && typeof v === 'number' && currencyName(up) !== up) rates[up] = v;
          }
          const value = { base: base.toUpperCase(), date: json.date, rates };
          try { sessionStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), v: value })); } catch (_) { /* full */ }
          return value;
        } catch (err) { lastErr = err; }
      }
      throw new Error('Exchange rates could not be loaded. Check your connection and try again.');
    },

    decodeJWT(token) {
      const parts = token.trim().split('.');
      if (parts.length !== 3) throw new Error('A JWT has three parts separated by dots.');
      const decode = (s) => {
        let b = s.replace(/-/g, '+').replace(/_/g, '/');
        while (b.length % 4) b += '=';
        const bytes = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes));
      };
      let header, payload;
      try { header = decode(parts[0]); payload = decode(parts[1]); } catch (_) {
        throw new Error('This token is not valid Base64URL-encoded JSON.');
      }
      const time = (v) => (typeof v === 'number' ? new Date(v * 1000) : null);
      const exp = time(payload.exp);
      return {
        header, payload, signature: parts[2],
        issuedAt: time(payload.iat), notBefore: time(payload.nbf), expiresAt: exp,
        expired: exp ? exp.getTime() < Date.now() : null,
        alg: header.alg,
        insecureAlg: String(header.alg || '').toLowerCase() === 'none',
      };
    },

    /** Unbiased random index in [0, n) using rejection sampling. */
    randomIndex(n) {
      const limit = Math.floor(0x100000000 / n) * n;
      const buf = new Uint32Array(1);
      do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
      return buf[0] % n;
    },

    generatePassword({ length = 16, lower = true, upper = true, digits = true, symbols = true, avoidAmbiguous = false } = {}) {
      const sets = [];
      const strip = (s) => (avoidAmbiguous ? s.replace(/[Il1O0o]/g, '') : s);
      if (lower) sets.push(strip('abcdefghijklmnopqrstuvwxyz'));
      if (upper) sets.push(strip('ABCDEFGHIJKLMNOPQRSTUVWXYZ'));
      if (digits) sets.push(strip('0123456789'));
      if (symbols) sets.push('!@#$%^&*()-_=+[]{};:,.?/~');
      if (!sets.length) throw new Error('Choose at least one character type.');
      length = Math.max(sets.length, Math.min(128, length | 0));
      const all = sets.join('');
      // Guarantee one character from each chosen set, then shuffle.
      const chars = sets.map((s) => s[this.randomIndex(s.length)]);
      while (chars.length < length) chars.push(all[this.randomIndex(all.length)]);
      for (let i = chars.length - 1; i > 0; i--) {
        const j = this.randomIndex(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
      }
      return { password: chars.join(''), bits: Math.round(length * Math.log2(all.length)) };
    },

    strengthLabel(bits) {
      if (bits >= 100) return { label: 'Excellent', cls: 'text-emerald-300' };
      if (bits >= 75) return { label: 'Strong', cls: 'text-emerald-300' };
      if (bits >= 50) return { label: 'Fair', cls: 'text-amber-300' };
      return { label: 'Weak', cls: 'text-red-300' };
    },

    /** RFC 4180 CSV → array of objects. */
    csvToJSON(text) {
      const rows = [];
      let row = [], field = '', q = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
          if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
          else if (c === '"') q = false;
          else field += c;
        } else if (c === '"') q = true;
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\n' || c === '\r') {
          if (c === '\r' && text[i + 1] === '\n') i++;
          row.push(field); rows.push(row); row = []; field = '';
        } else field += c;
      }
      if (field !== '' || row.length) { row.push(field); rows.push(row); }
      const nonEmpty = rows.filter((r) => r.some((v) => v !== ''));
      if (!nonEmpty.length) return [];
      const [head, ...body] = nonEmpty;
      return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
    },

    /** Array of objects → RFC 4180 CSV (header = union of all keys). */
    jsonToCSV(data) {
      const arr = Array.isArray(data) ? data : [data];
      if (!arr.length) return '';
      const headers = [...new Set(arr.flatMap((o) => (o && typeof o === 'object' ? Object.keys(o) : [])))];
      const esc = (v) => {
        if (v === null || v === undefined) return '';
        let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
        // Stop spreadsheet formula injection (e.g. =HYPERLINK(...)): text starting with
        // = + - @ tab or CR gets a leading ' so Excel/Sheets show it as plain text.
        // Real numbers such as -5 or +2.5 are left alone.
        if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
        return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      return [headers.map(esc).join(','), ...arr.map((o) => headers.map((h) => esc(o?.[h])).join(','))].join('\r\n');
    },

    /** Build a QR code. Returns {svgDataUrl, pngBlob(), size}. */
    async makeQR(text, { ecc = 'M', scale = 8, margin = 4, dark = '#000000', light = '#ffffff' } = {}) {
      const qrcode = await window.CoreRunner.load('qrcode');
      qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
      const qr = qrcode(0, ecc);
      qr.addData(text, 'Byte');
      try { qr.make(); } catch (_) { throw new Error('That is too much data for a QR code. Shorten the text.'); }
      const n = qr.getModuleCount();
      const size = (n + margin * 2) * scale;
      let path = '';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (qr.isDark(y, x)) path += `M${x + margin} ${y + margin}h1v1h-1z`;
      }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + margin * 2} ${n + margin * 2}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${light}"/><path d="${path}" fill="${dark}"/></svg>`;
      const svgBlob = new Blob([svg], { type: 'image/svg+xml' });
      const pngBlob = () => new Promise((resolve) => {
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const ctx = c.getContext('2d');
        ctx.fillStyle = light; ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = dark;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          if (qr.isDark(y, x)) ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
        }
        c.toBlob(resolve, 'image/png');
      });
      return { svgUrl: URL.createObjectURL(svgBlob), svgBlob, pngBlob, size, modules: n };
    },

    wifiPayload({ ssid, password, security = 'WPA', hidden = false }) {
      const esc = (s) => String(s || '').replace(/([\\;,:"])/g, '\\$1');
      return `WIFI:T:${security === 'nopass' ? 'nopass' : security};S:${esc(ssid)};${security === 'nopass' ? '' : `P:${esc(password)};`}${hidden ? 'H:true;' : ''};`;
    },
  };

  window.DevToolsEngine = DevToolsEngine;
})();
