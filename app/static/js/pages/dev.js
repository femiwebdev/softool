/* Page logic for dev_tools.html (Alpine.js component). */
function devSuite(initialTab) {
  const D = () => window.DevToolsEngine;
  return {
    activeTab: initialTab,
    json: { input: '', output: '', outputType: 'json', message: '', ok: true },
    jwt: { input: '', out: null, error: '' },
    pwd: { value: '', bits: 0, length: 20, lower: true, upper: true, digits: true, symbols: true, avoidAmbiguous: false },
    qr: { kind: 'url', text: '', ssid: '', wifiPassword: '', security: 'WPA', ecc: 'M', scale: 10, dark: '#000000', light: '#ffffff', url: null, result: null },
    cur: { amount: 100, from: 'USD', to: 'NGN', rates: null, date: '', loading: false, error: '', all: [] },
    ...SuiteBase,

    init() {
      this.genPwd();
      this.loadRates();
    },

    jsonParse() {
      try { return JSON.parse(this.json.input); } catch (e) {
        const m = /position (\d+)/.exec(e.message);
        let where = '';
        if (m) { const before = this.json.input.slice(0, +m[1]); where = ` (line ${before.split('\n').length}, column ${before.length - before.lastIndexOf('\n')})`; }
        throw new Error('Invalid JSON' + where + ': ' + e.message);
      }
    },
    jsonRun(fn) {
      try { fn(); this.json.ok = true; } catch (e) { this.json.ok = false; this.json.message = e.message; this.json.output = ''; }
    },
    jsonFormat(indent) { this.jsonRun(() => { this.json.output = JSON.stringify(this.jsonParse(), null, indent); this.json.outputType = 'json'; this.json.message = ''; }); },
    jsonValidate() { this.jsonRun(() => { this.jsonParse(); this.json.message = 'Valid JSON ✓'; this.json.output = ''; }); },
    jsonToCsv() { this.jsonRun(() => { this.json.output = D().jsonToCSV(this.jsonParse()); this.json.outputType = 'csv'; this.json.message = ''; }); },
    csvToJson() { this.jsonRun(() => { this.json.output = JSON.stringify(D().csvToJSON(this.json.input), null, 2); this.json.outputType = 'json'; this.json.message = ''; }); },

    jwtDecode() {
      this.jwt.error = '';
      if (!this.jwt.input.trim()) { this.jwt.out = null; return; }
      try { this.jwt.out = D().decodeJWT(this.jwt.input); } catch (e) { this.jwt.out = null; this.jwt.error = e.message; }
    },

    genPwd() {
      try { const r = D().generatePassword(this.pwd); this.pwd.value = r.password; this.pwd.bits = r.bits; }
      catch (e) { this.pwd.value = ''; this.pwd.bits = 0; this.toast(e.message, 'error'); }
    },
    strength() { return D().strengthLabel(this.pwd.bits); },

    async makeQR() {
      const q = this.qr;
      const payload = q.kind === 'wifi' ? (q.ssid ? D().wifiPayload({ ssid: q.ssid, password: q.wifiPassword, security: q.security }) : '') : q.text.trim();
      if (q.url) URL.revokeObjectURL(q.url);
      q.url = null; q.result = null;
      if (!payload) return;
      try {
        q.result = await D().makeQR(payload, { ecc: q.ecc, scale: q.scale, dark: q.dark, light: q.light });
        q.url = q.result.svgUrl;
      } catch (e) { this.fail(e); }
    },
    async downloadQR(kind) {
      if (!this.qr.result) return;
      if (kind === 'svg') CoreRunner.downloadBlob(this.qr.result.svgBlob, 'qr-code.svg');
      else CoreRunner.downloadBlob(await this.qr.result.pngBlob(), 'qr-code.png');
    },

    currencyList() {
      const all = this.cur.all.length ? this.cur.all : D().POPULAR_CURRENCIES;
      const pop = D().POPULAR_CURRENCIES.filter((c) => all.includes(c));
      return [...pop, ...all.filter((c) => !pop.includes(c)).sort()];
    },
    async loadRates() {
      this.cur.loading = true; this.cur.error = '';
      try {
        const r = await D().fetchCurrencyRates(this.cur.from);
        this.cur.rates = r.rates; this.cur.date = r.date;
        this.cur.all = [...new Set([r.base, ...Object.keys(r.rates)])];
      } catch (e) { this.cur.rates = null; this.cur.error = e.message; }
      finally { this.cur.loading = false; }
    },
    rate() { return this.cur.from === this.cur.to ? 1 : (this.cur.rates && this.cur.rates[this.cur.to]) || 0; },
    converted() { return (+this.cur.amount || 0) * this.rate(); },
    money(v, code) {
      try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: code, maximumFractionDigits: 2 }).format(v || 0); }
      catch (_) { return `${(v || 0).toFixed(2)} ${code}`; }
    },
  };
}
