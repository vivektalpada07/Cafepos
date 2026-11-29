/* ================================================================
   PRINTER — kitchen slips (KOT) + customer bills on a thermal printer.

   Settings are saved PER DEVICE (each tablet/laptop has its own printer).
   Three ways to print:
   1. 'bluetooth' — Chrome talks to the printer directly (Bluetooth LE).
                    Works in Chrome on Android, Windows, Mac, ChromeOS.
   2. 'rawbt'     — Android only: the free "RawBT" app sends the print to
                    the paired printer. Best for cheap Bluetooth printers.
   3. 'browser'   — the normal print dialog (needs a printer driver).

   Every slip/bill is described once as a simple list ("spec") and turned
   into either ESC/POS bytes (thermal printers) or HTML (print dialog).
     { c: 'centred text', big, bold }   { l: 'left text', big, bold }
     { k: 'label', v: 'value', bold }   '-' = dashed line
================================================================ */
const Printer = (() => {
  const KEY = 'cv__printer';
  const DEF = { mode: 'browser', width: 58, autoKOT: true, autoBill: false, deviceId: '', deviceName: '' };
  let cfg = { ...DEF };
  try { cfg = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {} };

  // Bluetooth LE services used by common 58/80mm thermal printers
  const SERVICES = [
    '000018f0-0000-1000-8000-00805f9b34fb', '0000ff00-0000-1000-8000-00805f9b34fb',
    '0000ffe0-0000-1000-8000-00805f9b34fb', '0000fee7-0000-1000-8000-00805f9b34fb',
    '0000ae30-0000-1000-8000-00805f9b34fb', '0000ae00-0000-1000-8000-00805f9b34fb',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  ];
  let device = null, channel = null, queue = Promise.resolve();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const cols = () => (cfg.width === 80 ? 48 : 32);

  /* ---------- text helpers (thermal printers only know plain ASCII) ---------- */
  function ascii(s) {
    return String(s ?? '')
      .replace(/₹/g, 'Rs.').replace(/[·•]/g, '-').replace(/×/g, 'x').replace(/[—–]/g, '-')
      .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')   // é → e, ö → o
      .replace(/[^\x20-\x7E]/g, '').replace(/ {2,}/g, ' ').trim();
  }
  function wrap(text, width) {
    const words = ascii(text).split(' '), out = [];
    let line = '';
    for (const w of words) {
      if (!line) line = w;
      else if ((line + ' ' + w).length <= width) line += ' ' + w;
      else { out.push(line); line = w; }
      while (line.length > width) { out.push(line.slice(0, width)); line = line.slice(width); }
    }
    if (line) out.push(line);
    return out.length ? out : [''];
  }
  function pair(k, v, width) {
    k = ascii(k); v = ascii(v);
    const room = Math.max(1, width - v.length - 1);
    const left = wrap(k, room);
    const last = left.pop();
    return [...left, last + ' '.repeat(Math.max(1, width - last.length - v.length)) + v];
  }

  /* ---------- spec → ESC/POS bytes ---------- */
  function toEscPos(specs) {
    const out = [];
    const raw = (...b) => out.push(...b);
    const text = (s) => { for (const ch of s) out.push(ch.charCodeAt(0) & 0xff); raw(0x0a); };
    for (const spec of specs) {
      raw(0x1b, 0x40);                       // reset
      for (const r of spec) {
        const W = cols();
        if (r === '-') { raw(0x1b, 0x61, 0); text('-'.repeat(W)); continue; }
        const big = !!r.big, w = big ? Math.floor(W / 2) : W;
        raw(0x1b, 0x45, r.bold || big ? 1 : 0);   // bold
        raw(0x1d, 0x21, big ? 0x11 : 0x00);       // double size
        if (r.c !== undefined) { raw(0x1b, 0x61, 1); wrap(r.c, w).forEach(text); }
        else if (r.l !== undefined) { raw(0x1b, 0x61, 0); wrap(r.l, w).forEach(text); }
        else if (r.k !== undefined) { raw(0x1b, 0x61, 0); pair(r.k, r.v, w).forEach(text); }
        raw(0x1d, 0x21, 0x00); raw(0x1b, 0x45, 0);
      }
      raw(0x1b, 0x64, 4);                    // feed 4 lines
      raw(0x1d, 0x56, 0x42, 0x00);           // cut (ignored by printers without a cutter)
    }
    return new Uint8Array(out);
  }

  /* ---------- spec → HTML (print dialog) ---------- */
  function toHTML(specs) {
    const e = (s) => esc(s);
    return specs.map((spec) => `<div class="receipt w${cfg.width}">${spec.map((r) => {
      if (r === '-') return '<hr>';
      const st = `${r.bold || r.big ? 'font-weight:700;' : ''}${r.big ? 'font-size:17px;' : ''}`;
      if (r.c !== undefined) return `<div class="c" style="${st}">${e(r.c)}</div>`;
      if (r.l !== undefined) return `<div style="${st}">${e(r.l)}</div>`;
      return `<div class="kv" style="${st}"><span>${e(r.k)}</span><span>${e(r.v)}</span></div>`;
    }).join('')}</div>`).join('<div class="pagebreak"></div>');
  }

  /* ---------- Bluetooth ---------- */
  async function findChannel(server) {
    const services = await server.getPrimaryServices();
    for (const s of services) {
      for (const c of await s.getCharacteristics()) {
        if (c.properties.writeWithoutResponse || c.properties.write) return c;
      }
    }
    throw new Error('Connected, but no print channel found. This printer may only support classic Bluetooth — on Android use RawBT mode.');
  }
  function watch(d) {
    d.addEventListener('gattserverdisconnected', () => { channel = null; dot(); });
  }
  async function connect() {
    if (!navigator.bluetooth) throw new Error('This browser has no Bluetooth printing. Use Chrome (Android/Windows), or RawBT on Android.');
    const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
    watch(d);
    channel = await findChannel(await d.gatt.connect());
    device = d; cfg.deviceId = d.id; cfg.deviceName = d.name || 'Printer'; save(); dot();
  }
  async function ensureChannel() {
    if (channel && device?.gatt?.connected) return channel;
    if (!device && cfg.deviceId && navigator.bluetooth?.getDevices) {   // reconnect after a reload, if Chrome allows
      const known = await navigator.bluetooth.getDevices();
      device = known.find((d) => d.id === cfg.deviceId) || null;
      if (device) watch(device);
    }
    if (!device) throw new Error('Printer not connected — tap 🖨️ in the top bar → Connect printer');
    channel = await findChannel(await device.gatt.connect());
    dot();
    return channel;
  }
  async function sendBluetooth(bytes) {
    const c = await ensureChannel();
    for (let i = 0; i < bytes.length; i += 100) {
      const part = bytes.slice(i, i + 100);
      if (c.properties.writeWithoutResponse && c.writeValueWithoutResponse) await c.writeValueWithoutResponse(part);
      else await c.writeValue(part);
      await sleep(20); // cheap printers have small buffers
    }
  }
  function sendRawBT(bytes) {
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    window.location.href = 'rawbt:base64,' + btoa(bin);
  }
  function sendBrowser(specs) {
    let st = document.getElementById('pagesize');
    if (!st) { st = document.createElement('style'); st.id = 'pagesize'; document.head.appendChild(st); }
    st.textContent = `@media print{@page{size:${cfg.width}mm auto;margin:2mm}}`;
    $('#print-area').innerHTML = toHTML(specs);
    window.print();
  }

  /* ---------- public: print one or more slips ---------- */
  function print(specs) {
    specs = specs.filter(Boolean);
    if (!specs.length) return Promise.resolve();
    if (cfg.mode === 'browser') { sendBrowser(specs); return Promise.resolve(); }
    const bytes = toEscPos(specs);
    queue = queue.then(() => (cfg.mode === 'rawbt' ? sendRawBT(bytes) : sendBluetooth(bytes)))
      .catch((e) => { console.warn('[printer]', e); toast('🖨️ ' + (e.message || 'Print failed')); dot(); });
    return queue;
  }

  /* ---------- settings pop-up (🖨️ in the top bar) ---------- */
  function connected() { return cfg.mode !== 'bluetooth' || !!(channel && device?.gatt?.connected); }
  function dot() {
    document.querySelectorAll('.pbtn').forEach((b) => b.classList.toggle('warn', !connected()));
  }
  function open() {
    const m = (v, l) => `<button class="pill ${cfg.mode === v ? 'on' : ''}" onclick="Printer.set('mode','${v}')">${l}</button>`;
    const w = (v) => `<button class="pill ${cfg.width === v ? 'on' : ''}" onclick="Printer.set('width',${v})">${v} mm</button>`;
    const help = {
      bluetooth: `Chrome connects straight to the printer. Turn the printer on, tap <b>Connect printer</b> and pick it from the list.
        ${navigator.bluetooth ? '' : '<br><b class="danger">This browser can\'t do Bluetooth — use Chrome, or RawBT on Android.</b>'}`,
      rawbt: `Android only. Install the free <b>RawBT</b> app from Play Store, pair the printer in Android Bluetooth settings,
        open RawBT once and pick the printer. After that, every print goes straight to it.`,
      browser: `Uses the normal print dialog. Works with any printer the computer already has a driver for.`,
    }[cfg.mode];
    modal(`
      <h3>Printer <span class="hint">(this device)</span></h3>
      <div class="pill-group wrap">${m('bluetooth', '🔵 Bluetooth')}${m('rawbt', '🤖 RawBT app')}${m('browser', '🖨️ Print dialog')}</div>
      <p class="hint">${help}</p>
      ${cfg.mode === 'bluetooth' ? `
        <div class="erow"><div><b>${connected() ? '✅ Connected' : '⚪ Not connected'}</b>
          <div class="meta">${esc(cfg.deviceName || 'No printer chosen yet')}</div></div>
          <button class="btn btn-primary" onclick="Printer.connectUI()">${cfg.deviceId ? 'Reconnect' : 'Connect printer'}</button></div>` : ''}
      <b>Paper width</b>
      <div class="pill-group">${w(58)}${w(80)}</div>
      <label class="fl row"><input type="checkbox" ${cfg.autoKOT ? 'checked' : ''} onchange="Printer.set('autoKOT',this.checked)">
        Print kitchen slip (KOT) automatically — when sent to kitchen or paid</label>
      <label class="fl row"><input type="checkbox" ${cfg.autoBill ? 'checked' : ''} onchange="Printer.set('autoBill',this.checked)">
        Print customer bill automatically after payment</label>
      <button class="btn btn-soft btn-block" onclick="Printer.test()">🧪 Test print</button>
      <button class="btn btn-ghost btn-block" onclick="closeModal()">Done</button>`);
  }
  function set(k, v) { cfg[k] = v; save(); open(); dot(); }
  async function connectUI() {
    try { await connect(); toast('🖨️ Connected to ' + cfg.deviceName); }
    catch (e) { if (e.name !== 'NotFoundError') toast('🖨️ ' + (e.message || e)); } // NotFoundError = user closed the list
    open();
  }
  function test() {
    print([[
      { c: settings.cafeName, big: true }, { c: 'Printer test' }, '-',
      { k: 'Paper', v: cfg.width + ' mm' }, { k: 'Mode', v: cfg.mode },
      { l: 'If this line fits on one row, the width is right: ' + '1234567890'.repeat(5).slice(0, cols()) }, '-',
      { c: 'All good!', bold: true },
    ]]);
  }

  const getCfg = () => ({ ...cfg });
  return { print, open, set, connectUI, test, cfg: getCfg, toEscPos, ascii, dot };
})();
