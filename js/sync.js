/* ================================================================
   CLOUD SYNC (Supabase) — shares data between all cafe devices.

   How it works (in plain words):
   1. Every save goes to this device first (IndexedDB, js/store.js) — so it's
      instant and works with no internet.
   2. Changed records go into an "outbox" and are uploaded to Supabase.
      No internet? They wait and upload when it comes back.
   3. Other devices get the change live (Realtime) and update their screen.
   4. If two devices change the SAME record, the last save wins.

   If CLOUD.url / CLOUD.key in config.js are empty, this file does nothing
   and the app runs on one device like before.
================================================================ */
const Sync = (() => {
  const enabled = !!(window.supabase && CLOUD.url && CLOUD.key);
  const client = enabled ? supabase.createClient(CLOUD.url, CLOUD.key) : null;

  const KEEP_DAYS = 120; // this device keeps ~4 months of orders; the cloud keeps everything
  const KINDS = { orders: 'order', expenses: 'expense', menu: 'menu', staff: 'staff', settings: 'settings' };

  // sync bookkeeping lives in "_" keys of the device store (never synced, never in backups)
  const L = {
    get(k, d) { return Store.get('_' + k) ?? d; },
    set(k, v) { Store.set('_' + k, v); },
  };
  let known = L.get('known', {});   // "kind:id" -> fingerprint of what the cloud has
  let outbox = L.get('outbox', {}); // "kind:id" -> row waiting to upload
  let applying = false, flushing = false, lastError = '', started = false, pendingRender = false, timer, connected = false;
  // the store batches the actual disk write, so calling this often is cheap
  const saveBook = () => { L.set('known', known); L.set('outbox', outbox); };
  // Fingerprints of versions THIS device uploaded recently. When the cloud echoes an
  // older one back after we already made a newer change, we must not apply it
  // (that used to undo e.g. a "Sold out" switch a moment after tapping it).
  const sent = new Map();   // "kind:id" → Set of fingerprints
  function remember(k, f) {
    if (!sent.has(k)) sent.set(k, new Set());
    sent.get(k).add(f);
    setTimeout(() => { const s = sent.get(k); if (s) { s.delete(f); if (!s.size) sent.delete(k); } }, 5 * 60000);
  }

  /* ---------- small helpers ---------- */
  function fp(obj) { // fingerprint: short hash of a record's JSON
    const s = JSON.stringify(obj); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  const live = (key) => ({ orders, expenses, menu, staff: staffList })[key]; // the app's arrays
  const cutoff = () => { const d = new Date(); d.setDate(d.getDate() - KEEP_DAYS); return dayKey(d); };

  // turn one storage key into { "kind:id": record }
  function recordsOf(key, value) {
    const kind = KINDS[key], out = {};
    if (key === 'settings') { out['settings:main'] = value; return out; }
    value.forEach((r, i) => { out[kind + ':' + r.id] = key === 'menu' ? { ...r, pos: i } : r; });
    return out;
  }

  /* ---------- 1. local save → find what changed → outbox ---------- */
  // changed = the records that changed (fast path: only those are checked).
  // Without it every record of that key is compared (used for small lists and at start-up).
  function onLocalSave(key, value, changed) {
    if (!enabled || !started || applying || !(key in KINDS)) return;
    const kind = KINDS[key];
    if (changed && changed.length && key !== 'settings' && key !== 'menu') {
      for (const r of changed) {
        if (!r) continue;
        const k = kind + ':' + r.id, f = fp(r);
        if (known[k] !== f) { known[k] = f; outbox[k] = { kind, id: String(r.id), data: r, deleted: false }; }
      }
      saveBook(); badge();
      clearTimeout(timer); timer = setTimeout(flush, 300);
      return;
    }
    const cur = recordsOf(key, value);
    for (const [k, data] of Object.entries(cur)) {
      const f = fp(data);
      if (known[k] !== f) { known[k] = f; outbox[k] = { kind, id: k.slice(kind.length + 1), data, deleted: false }; }
    }
    for (const k of Object.keys(known)) {
      if (k.startsWith(kind + ':') && !(k in cur)) {
        delete known[k]; outbox[k] = { kind, id: k.slice(kind.length + 1), data: {}, deleted: true };
      }
    }
    saveBook(); badge();
    clearTimeout(timer); timer = setTimeout(flush, 300);
  }

  /* ---------- 2. upload the outbox ---------- */
  async function flush() {
    if (!enabled || !started || flushing) return;
    const keys = Object.keys(outbox);
    if (!keys.length || !navigator.onLine) return badge();
    flushing = true;
    try {
      for (let i = 0; i < keys.length; i += 200) {
        const batch = keys.slice(i, i + 200).map((k) => [k, outbox[k]]);
        const { error } = await client.from('records').upsert(batch.map(([, row]) => row));
        if (error) throw error;
        batch.forEach(([k, row]) => { if (!row.deleted) remember(k, fp(row.data)); });
        batch.forEach(([k, row]) => { if (outbox[k] === row) delete outbox[k]; }); // keep it if it changed meanwhile
      }
      lastError = '';
    } catch (e) {
      lastError = e.message || String(e);
      console.warn('[sync] upload failed', e);
    }
    flushing = false; saveBook(); badge();
    if (Object.keys(outbox).length && !lastError) setTimeout(flush, 500);
  }

  /* ---------- 3. download changes from the cloud ---------- */
  async function fetchRows(sinceISO) {
    const all = [];
    for (let page = 0; ; page++) {
      let q = client.from('records').select('*').order('updated_at', { ascending: true }).range(page * 1000, page * 1000 + 999);
      if (sinceISO) q = q.gt('updated_at', sinceISO);
      const { data, error } = await q;
      if (error) throw error;
      all.push(...data);
      if (data.length < 1000) return all;
    }
  }
  async function pull() {
    if (!navigator.onLine) return;
    const last = L.get('lastPull', null);
    // 2-minute overlap so a slow save from another device is never skipped
    const since = last ? new Date(new Date(last).getTime() - 120000).toISOString() : null;
    try {
      const rows = await fetchRows(since);
      apply(rows);
      const max = rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), last || '');
      if (max) L.set('lastPull', max);
      lastError = '';
    } catch (e) { lastError = e.message || String(e); console.warn('[sync] download failed', e); }
    badge();
  }

  // put cloud rows into the app's data
  function apply(rows) {
    if (!rows.length) return;
    const touched = new Set();
    const old = cutoff();
    const changedOrders = []; let orderDeleted = false;
    const index = {};   // key → Map(id → position), built once per batch
    const posOf = (key, arr, id) => {
      if (!index[key]) { index[key] = new Map(); arr.forEach((x, i) => index[key].set(x.id, i)); }
      return index[key].has(id) ? index[key].get(id) : -1;
    };
    for (const r of rows) {
      const k = r.kind + ':' + r.id;
      if (outbox[k]) continue; // we have a newer local change waiting to upload — ours wins
      if (!r.deleted) {
        const f = fp(r.data);
        if (known[k] === f) continue;                       // same as what we have — nothing to do
        if (sent.has(k) && sent.get(k).has(f)) continue;    // an older echo of our own upload — ignore
      }
      const key = Object.keys(KINDS).find((x) => KINDS[x] === r.kind);
      if (!key) continue;
      touched.add(key);
      if (key === 'settings') {
        if (!r.deleted) settings = { ...DEFAULT_SETTINGS, ...r.data };
        continue;
      }
      const arr = live(key), i = posOf(key, arr, r.id);
      if (r.deleted) {
        if (i >= 0) { arr.splice(i, 1); delete index[key]; if (key === 'orders') orderDeleted = true; }
        delete known[k]; continue;
      }
      if (key === 'orders' && r.data.status !== 'open' && dayKey(r.data.createdAt) < old) continue;
      if (i >= 0) arr[i] = r.data; else { arr.push(r.data); index[key].set(r.id, arr.length - 1); }
      if (key === 'orders') changedOrders.push(r.data);
    }
    if (!touched.size) return;
    if (touched.has('orders') && changedOrders.length) {
      // only re-sort when a new bill landed out of time order
      const n = orders.length;
      if (n > 1 && orders.some((o, j) => j > 0 && orders[j - 1].createdAt > o.createdAt)) orders.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    if (touched.has('menu')) menu.sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0));
    applying = true;
    touched.forEach((key) => {
      const value = key === 'settings' ? settings : live(key);
      if (key === 'orders' && !orderDeleted) {
        // save + fingerprint only the bills that arrived (not all 1000s of them)
        DB.set('orders', orders, changedOrders);
        for (const o of changedOrders) { const k = 'order:' + o.id; if (!outbox[k]) known[k] = fp(o); }
        return;
      }
      DB.set(key, value);
      for (const [k, data] of Object.entries(recordsOf(key, value))) if (!outbox[k]) known[k] = fp(data);
    });
    applying = false;
    saveBook();
    rerenderSoon();
    if (touched.has('orders') && typeof onOrdersSynced === 'function') onOrdersSynced();
  }

  // live updates from other devices arrive one by one: collect them and apply together
  let inbox = [], inboxTimer = null;
  function receive(row) {
    inbox.push(row);
    clearTimeout(inboxTimer);
    inboxTimer = setTimeout(() => {
      const rows = inbox; inbox = [];
      apply(rows);
      const max = rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), L.get('lastPull', '') || '');
      if (max) L.set('lastPull', max);
    }, 120);
  }

  /* ---------- 4. keep the screen fresh without disturbing typing ---------- */
  let renderTimer = null;
  function rerenderSoon() { clearTimeout(renderTimer); renderTimer = setTimeout(rerender, 150); } // one redraw per burst
  function rerender() {
    const a = document.activeElement;
    if ((a && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) || document.querySelector('#modal-root .overlay')) { pendingRender = true; return; }
    pendingRender = false;
    if (!S.user) return;
    if (S.user.role === 'owner') renderOwner();
    else if (S.view === 'desk' && $('#items')) { renderCats(); renderItems(); renderCart(); }
    else render();
  }
  document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender) rerender(); }, 400));

  /* ---------- this device keeps only recent orders (cloud has all) ---------- */
  function prune() {
    const old = cutoff();
    const drop = orders.filter((o) => o.status !== 'open' && dayKey(o.createdAt) < old);
    if (!drop.length) return;
    drop.forEach((o) => { delete known['order:' + o.id]; });
    const keep = orders.filter((o) => !drop.includes(o));
    orders.length = 0; orders.push(...keep);
    applying = true; DB.set('orders', orders); applying = false;
    saveBook();
  }

  /* ---------- start-up ---------- */
  async function start() {
    if (!enabled) return true;
    const { data } = await client.auth.getSession();
    connected = !!data.session;
    if (connected) await boot(); // not signed in yet → login page asks the owner for the cafe email once
    return true;
  }

  async function boot() {
    started = true;
    prune();
    if (!L.get('lastPull', null)) await firstSync();
    else {
      // anything changed locally that the cloud doesn't know yet (e.g. a restored backup)
      onLocalSave('settings', settings); onLocalSave('staff', staffList);
      onLocalSave('menu', menu); onLocalSave('expenses', expenses); onLocalSave('orders', orders);
      await pull();
    }
    flush();
    client.channel('cafe-records')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, (p) => {
        if (p.new && p.new.kind) receive(p.new);
      })
      .subscribe();
    window.addEventListener('online', () => { flush(); pull(); });
    window.addEventListener('offline', badge);
    setInterval(() => { flush(); pull(); }, 60000); // safety net every minute
  }

  // First time on this device: if the cloud already has data, the cloud wins.
  // If the cloud is empty (very first device), upload this device's data.
  async function firstSync() {
    // only real cafe data counts (device-letter rows don't)
    const rows = (await fetchRows(null)).filter((r) => Object.values(KINDS).includes(r.kind));
    if (rows.length) {
      const inCloud = new Set(rows.map((r) => r.kind + ':' + r.id));
      for (const key of ['orders', 'expenses', 'menu', 'staff']) {
        const arr = live(key), kind = KINDS[key];
        const keep = arr.filter((r) => inCloud.has(kind + ':' + r.id));
        arr.length = 0; arr.push(...keep);
      }
      known = {}; outbox = {};
      apply(rows);
      // make sure every key is written + fingerprinted even if nothing was "touched"
      applying = true;
      for (const key of Object.keys(KINDS)) {
        const value = key === 'settings' ? settings : live(key);
        DB.set(key, value);
        for (const [k, data] of Object.entries(recordsOf(key, value))) known[k] = fp(data);
      }
      applying = false;
      L.set('lastPull', rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''));
    } else {
      known = {}; outbox = {};
      onLocalSave('settings', settings); onLocalSave('staff', staffList);
      onLocalSave('menu', menu); onLocalSave('expenses', expenses); onLocalSave('orders', orders);
      L.set('lastPull', new Date(0).toISOString());
    }
    saveBook();
  }

  /* ---------- first sign-in on a new device (from the normal login page) ---------- */
  const needsConnect = () => enabled && !connected;

  // give this device the next free letter: A, B, C… (used in bill numbers)
  async function claimDeviceLetter() {
    if (L.get('device', '')) return;
    const { data, error } = await client.from('records').select('id').eq('kind', 'device');
    if (error) throw error;
    const used = new Set((data || []).map((r) => r.id));
    const letter = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((c) => !used.has(c)) || 'Z';
    const { error: e2 } = await client.from('records').upsert([{ kind: 'device', id: letter, deleted: false,
      data: { connectedAt: new Date().toISOString(), browser: navigator.userAgent.slice(0, 120) } }]);
    if (e2) throw e2;
    L.set('device', letter);
  }

  async function connect() {
    const email = $('#lemail').value.trim(), password = $('#lpass').value;
    const btn = document.querySelector('.login-card .btn-primary'), err = $('#lerr');
    if (!email || !password) return (err.textContent = 'Enter the cafe email and password');
    btn.disabled = true; btn.textContent = 'Signing in…'; err.textContent = '';
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) { btn.disabled = false; btn.textContent = 'Sign in'; return (err.textContent = error.message === 'Invalid login credentials' ? 'Wrong email or password' : error.message); }
    try {
      btn.textContent = 'Loading cafe data…';
      await claimDeviceLetter();
      connected = true;
      await boot();
      applyMenuVersion(); // cloud may still hold an older menu — switch to the one in menu.js
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Sign in';
      return (err.textContent = 'Signed in, but loading data failed: ' + (e.message || e));
    }
    const a = admins()[0];
    S.user = { role: 'owner', id: a.id, name: a.name };
    sessionStorage.setItem('cv_user', JSON.stringify(S.user));
    S.view = 'desk'; O.view = 'settings';
    render();
    toast(`This device is now connected as “${device()}”`);
  }
  async function disconnect() {
    const n = Object.keys(outbox).length;
    if (n && !confirm(`${n} change(s) haven't uploaded yet and will be LOST. Disconnect anyway?`)) return;
    if (!n && !confirm('Disconnect this device from the cloud? You will need the cafe email + password to connect again.')) return;
    await client.auth.signOut();
    ['known', 'outbox', 'lastPull'].forEach((k) => Store.remove('_' + k));
    await Store.flushNow();
    sessionStorage.removeItem('cv_user');
    location.reload();
  }

  /* ---------- status badge in the top bar ---------- */
  function badge() {
    const el = document.getElementById('syncBadge');
    if (!el) return;
    if (!enabled) { el.textContent = ''; return; }
    const n = Object.keys(outbox).length;
    let t, c;
    if (!navigator.onLine) { t = `⚠️ Offline${n ? ' · ' + n + ' waiting' : ''}`; c = 'off'; }
    else if (lastError) { t = '⚠️ Sync problem'; c = 'err'; }
    else if (n) { t = `⏳ Uploading ${n}`; c = 'wait'; }
    else { t = '☁️ Synced'; c = 'ok'; }
    el.textContent = t; el.className = 'sync ' + c; el.title = lastError;
  }

  function settingsHTML() {
    if (!enabled) return `<p class="hint">☁️ Cloud sync is off — data is only on this device. Add your Supabase URL + key in <b>js/config.js</b> to share data between devices.</p>`;
    return `<div class="erow"><div><b>☁️ Cloud sync on</b><div class="meta">This device: <b>${esc(device())}</b> · ${Object.keys(outbox).length} waiting to upload${lastError ? ' · Error: ' + esc(lastError) : ''}</div></div>
      <div><button type="button" class="btn btn-ghost" onclick="Sync.now()">Sync now</button>
      <button type="button" class="btn btn-ghost danger" onclick="Sync.disconnect()">Disconnect</button></div></div>`;
  }
  async function now() { await flush(); await pull(); toast(lastError ? 'Sync problem: ' + lastError : 'Synced'); if (S.user?.role === 'owner') renderOwner(); }

  const device = () => (enabled ? L.get('device', '') : '');

  return { enabled, start, needsConnect, onLocalSave, connect, disconnect, badge, settingsHTML, now, device };
})();
