/* ================================================================
   STORE — fast on-device storage (IndexedDB) for the POS.

   Why: the browser's old "localStorage" is tiny (~5 MB) and freezes the
   screen while it writes. Saving one bill used to rewrite EVERY order.
   Now:
   • everything is kept in memory, so reads are instant
   • only the bills that changed are written, in the background
     (a fraction of a second later, all together)
   • IndexedDB holds hundreds of MB, so photos + months of orders fit
   • first run copies the old localStorage data across automatically

   DB.get / DB.set in app.js use this. Keys:
   'orders' → one IndexedDB row per bill (fast per-bill saves)
   everything else (settings, menu, staff, expenses, sync bookkeeping)
   → one row per key.
================================================================ */
const Store = (() => {
  const NAME = 'cafe-pos', VERSION = 1;
  const cache = new Map();          // key → value (what the app reads)
  const dirtyKeys = new Set();      // kv keys to write
  const dirtyOrders = new Map();    // order id → order (to write) or null (to delete)
  let allOrdersDirty = false;       // rewrite the whole orders table (restore, prune)
  let db = null, timer = null, writing = Promise.resolve(), mode = 'idb';

  // Safety net: bills not yet written to IndexedDB are also kept in a tiny
  // localStorage "journal" (just those few bills). If the app is closed in the
  // same instant a bill is saved, the journal brings it back on next start.
  const JKEY = 'cv__journal';
  let journal = {};
  function journalSave() {
    try { Object.keys(journal).length ? localStorage.setItem(JKEY, JSON.stringify(journal)) : localStorage.removeItem(JKEY); } catch {}
  }

  const req = (r) => new Promise((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
  const done = (tx) => new Promise((ok, bad) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => bad(tx.error); });

  function open() {
    return new Promise((ok, bad) => {
      if (!window.indexedDB) return bad(new Error('no IndexedDB'));
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('orders')) d.createObjectStore('orders', { keyPath: 'id' });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => bad(r.error);
      r.onblocked = () => bad(new Error('database blocked by another tab'));
    });
  }

  /* ---------- start-up: load everything into memory ---------- */
  async function init() {
    try {
      db = await open();
      const tx = db.transaction(['kv', 'orders'], 'readonly');
      const kvStore = tx.objectStore('kv');
      const [keys, vals, ords] = await Promise.all([req(kvStore.getAllKeys()), req(kvStore.getAll()), req(tx.objectStore('orders').getAll())]);
      keys.forEach((k, i) => cache.set(k, vals[i]));
      if (ords.length) cache.set('orders', ords.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')));
      if (!keys.length && !ords.length) await migrateFromLocalStorage();
      await replayJournal();
    } catch (e) {
      console.warn('[store] IndexedDB not available, using localStorage', e);
      mode = 'ls'; db = null;
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith('cv_')) continue;
        try { cache.set(k.slice(3), JSON.parse(localStorage.getItem(k))); } catch {}
      }
    }
    // never lose the last changes when the tab is closed or the tablet sleeps
    addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });
  }

  // bills saved just before the app closed (see journal above)
  async function replayJournal() {
    let j = {};
    try { j = JSON.parse(localStorage.getItem(JKEY) || '{}') || {}; } catch {}
    const list = Object.values(j);
    if (!list.length) return;
    const arr = cache.get('orders') || [];
    const pos = new Map(arr.map((o, i) => [o.id, i]));
    for (const o of list) {
      if (pos.has(o.id)) arr[pos.get(o.id)] = o; else arr.push(o);
      dirtyOrders.set(o.id, o);
    }
    arr.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    cache.set('orders', arr);
    journal = j;
    await flushNow();
    console.info('[store] recovered', list.length, 'bill(s) saved just before the app closed');
  }

  // one-time copy of the old data (cv_orders, cv_menu, cv__known …) into IndexedDB
  async function migrateFromLocalStorage() {
    const old = Object.keys(localStorage).filter((k) => k.startsWith('cv_'));
    if (!old.length) return;
    for (const k of old) {
      try { cache.set(k.slice(3), JSON.parse(localStorage.getItem(k))); } catch {}
    }
    allOrdersDirty = true;
    for (const k of cache.keys()) if (k !== 'orders') dirtyKeys.add(k);
    await flushNow();
    // free the old space (keeps the small printer setting, which printer.js still reads there)
    old.filter((k) => k !== 'cv__printer' && k !== JKEY).forEach((k) => localStorage.removeItem(k));
    console.info('[store] moved', old.length, 'items from localStorage to IndexedDB');
  }

  /* ---------- writing (batched, in the background) ---------- */
  function schedule() { clearTimeout(timer); timer = setTimeout(flushNow, 150); }

  function flushNow() {
    clearTimeout(timer);
    if (!dirtyKeys.size && !dirtyOrders.size && !allOrdersDirty) return writing;
    const keys = [...dirtyKeys]; dirtyKeys.clear();
    const ords = [...dirtyOrders]; dirtyOrders.clear();
    const all = allOrdersDirty; allOrdersDirty = false;
    writing = writing.then(() => write(keys, ords, all)).then(() => {
      // written to IndexedDB → drop those bills from the journal (unless changed again meanwhile)
      if (all) journal = {};
      else for (const [id, o] of ords) if (journal[id] === o || (o === null && journal[id] === undefined)) delete journal[id];
      journalSave();
    }).catch((e) => {
      console.error('[store] save failed', e);
      if (typeof toast === 'function') toast('⚠️ Could not save on this device: ' + (e.message || e));
    });
    return writing;
  }

  async function write(keys, ords, all) {
    if (mode === 'ls') {
      for (const k of new Set([...keys, ...(ords.length || all ? ['orders'] : [])])) {
        localStorage.setItem('cv_' + k, JSON.stringify(cache.get(k)));
      }
      return;
    }
    const tx = db.transaction(['kv', 'orders'], 'readwrite');
    const kv = tx.objectStore('kv'), os = tx.objectStore('orders');
    for (const k of keys) {
      if (k === 'orders') continue;
      cache.has(k) ? kv.put(cache.get(k), k) : kv.delete(k);
    }
    if (all) {
      os.clear();
      (cache.get('orders') || []).forEach((o) => os.put(o));
    } else {
      for (const [id, o] of ords) o ? os.put(o) : os.delete(id);
    }
    await done(tx);
  }

  /* ---------- public ---------- */
  function get(k, d) { return cache.has(k) ? cache.get(k) : d; }

  // changed: for 'orders', the bills that changed (fast path). Omit it to save everything.
  function set(k, v, changed) {
    cache.set(k, v);
    if (k === 'orders') {
      if (changed && changed.length) {
        changed.forEach((o) => { if (o) { dirtyOrders.set(o.id, o); journal[o.id] = o; } });
        if (mode === 'idb') journalSave();   // tiny: only the bills not yet on disk
      } else allOrdersDirty = true;
    } else dirtyKeys.add(k);
    schedule();
    return true;
  }
  function remove(k) { cache.delete(k); dirtyKeys.add(k); schedule(); }
  const keys = () => [...cache.keys()];

  // full replace (used by Restore backup)
  async function replaceAll(entries) {
    [...cache.keys()].filter((k) => !k.startsWith('_')).forEach((k) => { cache.delete(k); dirtyKeys.add(k); });
    for (const [k, v] of Object.entries(entries)) { cache.set(k, v); dirtyKeys.add(k); }
    if (!cache.has('orders')) cache.set('orders', []);
    allOrdersDirty = true;
    await flushNow();
  }

  return { init, get, set, remove, keys, flushNow, replaceAll, mode: () => mode };
})();
