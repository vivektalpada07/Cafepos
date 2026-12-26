/* ================================================================
   CAFE POS — Part 1: Staff side
   Login · Order desk · Tables · My orders · Checkout (Cash / UPI QR) · Receipt
   Owner panel lives in js/owner.js
   Data is kept on THIS device in IndexedDB (js/store.js) and, if set up,
   synced to Supabase (js/sync.js).
================================================================ */

/* ---------- storage (fast, in memory + IndexedDB in the background — see js/store.js) ----------
   DB.set('orders', orders, [o]) saves ONLY bill o. Leave the 3rd argument out to save everything. */
const DB = {
  get(k, d) { const v = Store.get(k); return v ?? d; },
  set(k, v, changed) {
    Store.set(k, v, changed);
    if (typeof Sync !== 'undefined') Sync.onLocalSave(k, v, changed); // upload to cloud (js/sync.js)
    return true;
  },
};

const DEFAULT_SETTINGS = {
  cafeName: 'MiHo',             // shown on receipts + header if no logo image
  address: 'Rohtak, Haryana',
  menuVersion: 0,               // which menu.js version this cafe is on
  gstin: '',                     // add your GSTIN when you have it
  upiId: 'yourupi@bank',         // owner changes this in Part 2 (Settings)
  payeeName: 'Cafe',
  gstPct: 5,                     // confirm with your CA
  tables: 8,
  maxDiscountPct: 20,
  ownerPass: '1234',            // old single owner password (kept for upgrading to admins)
  admins: null,                 // [{ id, name, pass }] — owner-panel logins
};

let settings = { ...DEFAULT_SETTINGS, ...DB.get('settings', {}) };
let staffList = DB.get('staff', [{ id: '101', name: 'Staff 1', pass: '1234' }]);
let orders = DB.get('orders', []);
let menu = DB.get('menu', null) || DEFAULT_MENU.map((m) => ({ ...m }));

// pass the bill(s) that changed so only those are saved and synced
const saveOrders = (...changed) => DB.set('orders', orders, changed.length ? changed : null);

// Unique ids. (Old ids were just the clock in ms, so two bills made in the same
// millisecond — e.g. on two tablets at once — got the same id and overwrote each other.)
function uid(prefix) {
  const dev = typeof Sync !== 'undefined' ? Sync.device() : '';
  const rnd = (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 10);
  return prefix + Date.now().toString(36) + (dev || '') + rnd;
}
// repair bills that already share an id (from the old bug) so none get lost
(function fixDuplicateIds() {
  const seen = new Set(), fixed = [];
  orders.forEach((o) => {
    if (seen.has(o.id)) { o.id = uid('o'); fixed.push(o); }
    seen.add(o.id);
  });
  if (fixed.length) { console.warn('[pos] gave', fixed.length, 'duplicate bills a new id'); Store.set('orders', orders); }
})();
// Owner-panel accounts. Older data had one ownerPass — that becomes the first admin "Owner".
function admins() {
  return Array.isArray(settings.admins) && settings.admins.length
    ? settings.admins
    : [{ id: 'a1', name: 'Owner', pass: settings.ownerPass || '1234' }];
}

// When the developer raises MENU_VERSION in menu.js, switch every device to the new menu.
// Owner's photos and "Sold out" switches are kept for items with the same id.
function applyMenuVersion() {
  if ((settings.menuVersion || 0) >= MENU_VERSION) return;
  const old = new Map(menu.map((m) => [m.id, m]));
  menu = DEFAULT_MENU.map((m) => {
    const o = old.get(m.id);
    return o ? { ...m, img: o.img || m.img, ...(o.available === false ? { available: false } : {}) } : { ...m };
  });
  DB.set('menu', menu);
  if (settings.cafeName === 'eats') settings.cafeName = 'MiHo';
  settings.menuVersion = MENU_VERSION;
  DB.set('settings', settings);
  if (!CATEGORIES.some((c) => c.id === S.cat)) S.cat = CATEGORIES[0].id;
}

/* ---------- app state ---------- */
const S = {
  user: JSON.parse(sessionStorage.getItem('cv_user') || 'null'), // {role, id, name}
  view: 'desk',
  loginRole: 'staff',
  cat: CATEGORIES[0].id,
  q: '',
  cart: null,
};
function newCart() {
  return { orderId: null, type: 'dine', table: null, items: [], note: '', discount: 0, customer: '' };
}
S.cart = newCart();

/* ---------- helpers ---------- */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rs = (n) => (n < 0 ? '−₹' : '₹') + Math.abs(Math.round(n)).toLocaleString('en-IN');
// local-date key (IST on the cafe tablet), e.g. 2026-11-13
const dayKey = (d = new Date()) => {   // fast (called for every bill on many screens)
  const x = new Date(d);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
};
const timeStr = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const findItem = (id) => menu.find((m) => m.id === id);
// "Mexican Fiesta Bowl (Herb paneer · Quinoa)" — used on bills, kitchen, lists
const lineLabel = (l) => (l.opts ? `${l.name} (${l.opts})` : l.name);
const itemsText = (o) => o.items.map((l) => l.qty + '× ' + lineLabel(l)).join(', ');
const whoFor = (o) => o.type === 'take'
  ? 'Takeaway' + (o.customer ? ' · ' + o.customer : '')
  : [o.table ? 'Table ' + o.table : '', o.customer].filter(Boolean).join(' · ') || 'Dine-in';
// money split for cash / UPI / split payments
const payCash = (o) => (!o.payment ? 0 : o.payment.method === 'cash' ? o.total : o.payment.method === 'split' ? o.payment.cash : 0);
const payUpi = (o) => (!o.payment ? 0 : o.payment.method === 'upi' ? o.total : o.payment.method === 'split' ? o.payment.upi : 0);

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
}

function logoHTML() {
  // put your logo at images/logo.png — falls back to the cafe name text
  return `<img src="images/logo.png" alt="" onerror="this.remove()"><span>${esc(settings.cafeName)}</span>`;
}

function photo(item) {
  return item.img
    ? `<img src="${esc(item.img)}" alt="${esc(item.name)}" onerror="this.replaceWith(document.createTextNode('${item.emoji}'))">`
    : item.emoji;
}

/* ---------- money maths (one place, used everywhere) ---------- */
function calc(items, discount) {
  const subtotal = items.reduce((s, l) => s + l.price * l.qty, 0);
  const maxDisc = (subtotal * settings.maxDiscountPct) / 100;
  const disc = Math.min(Math.max(+discount || 0, 0), maxDisc);
  const taxable = subtotal - disc;
  const gst = (taxable * settings.gstPct) / 100;
  const total = Math.round(taxable + gst);
  return { subtotal, discount: disc, taxable, gst, gstPct: settings.gstPct, total, maxDisc };
}

/* ---------- orders ---------- */
function openOrderForTable(t) {
  return orders.find((o) => o.status === 'open' && o.type === 'dine' && o.table === t);
}
// Bill numbers restart daily. With cloud sync each device has a letter, so
// tablet A makes A-1, A-2… and tablet B makes B-1, B-2… (never the same number).
function deviceCode() { return typeof Sync !== 'undefined' ? Sync.device() : ''; }
function nextBillNo() {
  const dev = deviceCode();
  const n = orders.filter((o) => dayKey(o.createdAt) === dayKey() && (o.device || '') === dev).length + 1;
  return dev ? dev + '-' + n : n;
}

function saveCartAsOrder() {
  const c = S.cart;
  const m = calc(c.items, c.discount);
  const now = new Date().toISOString();
  let o = c.orderId && orders.find((x) => x.id === c.orderId);
  if (o && o.status !== 'open') { // e.g. settled on another device meanwhile
    toast(`Bill #${o.no} was already ${o.status} — starting a new order`);
    c.orderId = null; o = null;
  }
  if (!o) {
    o = {
      id: uid('o'), no: nextBillNo(), createdAt: now,
      staffId: S.user.id, staffName: S.user.name, status: 'open', device: deviceCode(),
    };
    orders.push(o);
    c.orderId = o.id;
  }
  // anything new or changed goes (back) to the kitchen screen
  const items = c.items.map((l) => ({ ...l }));
  if (!o.items || JSON.stringify(o.items) !== JSON.stringify(items)) { o.kitchen = 'new'; o.kitchenAt = now; }
  Object.assign(o, {
    updatedAt: now, type: c.type, table: c.type === 'dine' ? c.table : null,
    customer: (c.customer || '').trim(),
    items, note: c.note,
    subtotal: m.subtotal, discount: m.discount, gstPct: m.gstPct, gst: m.gst, total: m.total,
  });
  saveOrders(o);
  return o;
}

/* ================================================================
   RENDER
================================================================ */
function render() {
  if (!S.user) return renderLogin();
  if (S.user.role === 'owner') return renderOwner();   // js/owner.js
  const nav = (v, label) => `<button class="nav ${S.view === v ? 'on' : ''}" onclick="go('${v}')">${label}</button>`;
  $('#app').innerHTML = `
    <header class="topbar">
      <div class="brand">${logoHTML()}</div>
      ${nav('desk', '🧾 Order desk')}${nav('tables', '🪑 Tables')}${nav('kitchen', '👨‍🍳 Kitchen')}${nav('mine', '📋 My orders')}
      <span id="syncBadge" class="sync"></span>
      <button class="nav pbtn" title="Printer" onclick="Printer.open()">🖨️</button>
      <span class="who">${esc(S.user.name)}</span>
      <button class="btn btn-ghost" style="padding:8px 14px" onclick="logout()">Sign out</button>
    </header>
    <main id="main"></main>`;
  if (typeof Sync !== 'undefined') Sync.badge();
  Printer.dot();
  ({ desk: renderDesk, tables: renderTables, kitchen: renderKitchen, mine: renderMine })[S.view]();
}
function go(v) { S.view = v; render(); }

/* ---------- LOGIN ---------- */
function renderLogin() {
  const pics = menu.slice(0, 7);
  const foods = pics.map((it, i) => {
    const a = (i / pics.length) * Math.PI * 2 - Math.PI / 2;
    const x = 50 + 36 * Math.cos(a), y = 50 + 36 * Math.sin(a);
    return `<div class="food" style="left:${x}%;top:${y}%;animation-delay:${i * 70}ms">${photo(it)}</div>`;
  }).join('');
  // New device + cloud on: the owner signs in once with the cafe email (no separate setup screen)
  const firstTime = typeof Sync !== 'undefined' && Sync.needsConnect();
  const r = firstTime ? 'owner' : S.loginRole;
  $('#app').innerHTML = `
    <section class="login" style="--login-bg:url('images/bg.jpg')">
      <div class="orbit"><div class="ring"></div>${foods}<div class="center brand">${logoHTML()}</div></div>
      <form class="login-card" onsubmit="event.preventDefault();${firstTime ? 'Sync.connect()' : 'login()'}">
        <h1>Welcome${firstTime ? '' : ' back'}</h1>
        <p>${firstTime ? 'First time on this device — owner, please sign in with the cafe email' : r === 'staff' ? 'Sign in to start taking orders' : 'Owner sign in'}</p>
        <div class="pill-group" ${firstTime ? 'hidden' : ''}>
          <button type="button" class="pill ${r === 'staff' ? 'on' : ''}" onclick="S.loginRole='staff';renderLogin()">Staff</button>
          <button type="button" class="pill ${r === 'owner' ? 'on' : ''}" onclick="S.loginRole='owner';renderLogin()">Owner</button>
        </div>
        ${r === 'staff' ? '<input class="input" id="lid" placeholder="Staff ID number" inputmode="numeric" autocomplete="username">' : ''}
        ${firstTime ? '<input class="input" id="lemail" type="email" placeholder="Cafe email" autocomplete="username">' : ''}
        <input class="input" id="lpass" type="password" placeholder="Password" ${firstTime ? '' : 'inputmode="numeric"'} autocomplete="current-password">
        <div class="err" id="lerr"></div>
        <button class="btn btn-primary btn-block">Sign in</button>
      </form>
    </section>`;
  ($('#lid') || $('#lemail') || $('#lpass')).focus();
}

function login() {
  const pass = $('#lpass').value.trim();
  if (S.loginRole === 'owner') {
    const a = admins().find((x) => x.pass === pass);
    if (!a) return ($('#lerr').textContent = 'Wrong password');
    S.user = { role: 'owner', id: a.id, name: a.name };
    if (typeof O !== 'undefined') O.view = 'dash';
  } else {
    const id = $('#lid').value.trim();
    const st = staffList.find((s) => s.id === id && s.pass === pass);
    if (!st) return ($('#lerr').textContent = 'Wrong staff ID or password');
    S.user = { role: 'staff', id: st.id, name: st.name };
  }
  sessionStorage.setItem('cv_user', JSON.stringify(S.user));
  S.readySeen = new Set(orders.filter((o) => o.kitchen === 'ready').map((o) => o.id));
  S.view = 'desk'; S.cart = newCart(); render();
}
function logout() {
  if (S.cart.items.length && !S.cart.orderId && !confirm('Discard the current unsaved order?')) return;
  sessionStorage.removeItem('cv_user'); S.user = null; S.cart = newCart(); render();
}

/* ---------- ORDER DESK ---------- */
function renderDesk() {
  $('#main').innerHTML = `
    <div class="desk">
      <section>
        <input class="search" placeholder="Search the menu..." value="${esc(S.q)}" oninput="S.q=this.value;renderItems()">
        <div class="menu-wrap">
          <nav class="cats" id="cats"></nav>
          <div class="items" id="items"></div>
        </div>
      </section>
      <aside class="cart" id="cart"></aside>
    </div>`;
  renderCats(); renderItems(); renderCart();
}

function renderCats() {
  $('#cats').innerHTML = CATEGORIES.map((c) =>
    `<button class="cat ${S.cat === c.id && !S.q ? 'on' : ''}" onclick="S.cat='${c.id}';S.q='';document.querySelector('.search').value='';renderCats();renderItems()">${c.icon} ${esc(c.name)}</button>`
  ).join('');
}

function renderItems() {
  const q = S.q.trim().toLowerCase();
  const avail = menu.filter((m) => m.available !== false);   // owner can mark items "Sold out"
  const list = q ? avail.filter((m) => m.name.toLowerCase().includes(q)) : avail.filter((m) => m.cat === S.cat);
  if (q) renderCats();
  $('#items').innerHTML = list.length ? list.map((m) => {
    const qty = S.cart.items.filter((l) => l.id === m.id).reduce((a, l) => a + l.qty, 0);
    const inCart = qty ? { qty } : null;
    return `<div class="item">
      <div class="ph">${photo(m)}</div>
      <h3>${esc(m.name)}${inCart ? `<span class="qtybadge">×${inCart.qty}</span>` : ''}</h3>
      ${m.desc ? `<p class="desc">${esc(m.desc)}</p>` : ''}
      <div class="row"><span class="price">${m.price2 ? `${rs(m.price)}<small> / ${rs(m.price2)}</small>` : rs(m.price)}</span>
        <button class="add" onclick="addItem('${m.id}')">Add to cart</button></div>
    </div>`;
  }).join('') : '<div class="empty">No items found</div>';
}

function addItem(id) {
  const m = findItem(id);
  const groups = typeof optionsFor === 'function' ? optionsFor(m) : [];
  if (groups.length) return chooseOptions(m, groups);
  pushLine(m, '');
}
// same item + same choices = same cart line
const choiceLabel = (c) => (typeof c === 'string' ? c : c.label);
function pushLine(m, opts, price = m.price) {
  const key = opts ? m.id + '|' + opts : m.id;
  const l = S.cart.items.find((x) => (x.key || x.id) === key);
  if (l) l.qty++; else S.cart.items.push({ key, id: m.id, name: m.name, price, qty: 1, ...(opts ? { opts } : {}) });
  renderItems(); renderCart();
}
function chooseOptions(m, groups) {
  S.pick = { id: m.id, groups, sel: {} };
  modal(`
    <h3>${esc(m.name)}</h3>
    <div class="hint">${m.price2 ? rs(m.price) + ' / ' + rs(m.price2) : rs(m.price)} · pick one of each</div>
    ${groups.map((g, gi) => `<div class="optg"><b>${esc(g.name)}</b><div class="chips">
      ${g.choices.map((c, ci) => `<button class="chip" data-g="${gi}" onclick="pickOpt(${gi},${ci},this)">${esc(choiceLabel(c))}${c.priceKey && m[c.priceKey] ? ` · ${rs(m[c.priceKey])}` : ''}</button>`).join('')}
    </div></div>`).join('')}
    <button class="btn btn-primary btn-block" id="optAdd" disabled onclick="confirmOptions()">Add to order</button>
    <button class="btn btn-ghost btn-block" onclick="closeModal()">Cancel</button>`);
}
function pickOpt(gi, ci, el) {
  S.pick.sel[gi] = ci;
  document.querySelectorAll(`.chip[data-g="${gi}"]`).forEach((b) => b.classList.toggle('on', b === el));
  $('#optAdd').disabled = Object.keys(S.pick.sel).length < S.pick.groups.length;
}
function confirmOptions() {
  const { id, groups, sel } = S.pick;
  const m = findItem(id), picked = groups.map((g, gi) => g.choices[sel[gi]]);
  let price = m.price;
  picked.forEach((c) => { if (c.priceKey && m[c.priceKey]) price = m[c.priceKey]; });
  $('#modal-root').innerHTML = '';
  pushLine(m, picked.map(choiceLabel).join(' · '), price);
}
function changeQty(i, d) {
  const l = S.cart.items[i];
  if (!l) return;
  l.qty += d;
  if (l.qty <= 0) S.cart.items.splice(i, 1);
  renderItems(); renderCart();
}

function pickTable(t) {
  const open = openOrderForTable(t);
  if (open && open.id !== S.cart.orderId) {
    if (S.cart.items.length && !S.cart.orderId && !confirm('Discard the current unsaved order and open table ' + t + '?')) return;
    loadOrder(open.id);
    toast('Opened table ' + t + ' — add items or settle the bill');
    return;
  }
  if (!open && S.cart.orderId) { S.cart = newCart(); } // switching away from an open bill
  S.cart.type = 'dine';
  S.cart.table = S.cart.table === t && !S.cart.orderId ? null : t; // tap again = no table (use name)
  renderCart();
}

function loadOrder(id) {
  const o = orders.find((x) => x.id === id);
  S.cart = { orderId: o.id, type: o.type, table: o.table, items: o.items.map((l) => ({ ...l })), note: o.note || '', discount: o.discount || 0, customer: o.customer || '' };
  S.view = 'desk'; render();
}

function setType(t) {
  if (S.cart.orderId) return toast('This bill is already saved — settle it or clear first');
  S.cart.type = t; if (t === 'take') S.cart.table = null; renderCart();
}

function renderCart() {
  const c = S.cart, m = calc(c.items, c.discount);
  const tables = Array.from({ length: settings.tables }, (_, i) => i + 1).map((t) => {
    const busy = openOrderForTable(t);
    const on = c.type === 'dine' && c.table === t;
    return `<button class="tmini ${busy ? 'busy' : ''} ${on ? 'on' : ''}" onclick="pickTable(${t})"><b>${t}</b><small>${busy ? (busy.kitchen === 'ready' ? 'Ready ✓' : 'Busy') : 'Free'}</small></button>`;
  }).join('');

  const lines = c.items.length ? c.items.map((l, i) => `
      <div class="line">
        <div class="nm">${esc(l.name)}${l.opts ? `<small class="opt">${esc(l.opts)}</small>` : ''}<small>${rs(l.price)} each</small></div>
        <div class="qty"><button onclick="changeQty(${i},-1)">−</button><span>${l.qty}</span><button onclick="changeQty(${i},1)">+</button></div>
        <b>${rs(l.price * l.qty)}</b>
      </div>`).join('') : '<p class="hint">Tap “Add to cart” on an item 👈</p>';

  const canSend = cartReady();
  $('#cart').innerHTML = `
    <h2>Current order ${c.orderId ? `<span class="tag">Bill #${orders.find((o) => o.id === c.orderId)?.no}</span>` : ''}</h2>
    <div class="pill-group">
      <button class="pill ${c.type === 'dine' ? 'on' : ''}" onclick="setType('dine')">🍽️ Dine-in</button>
      <button class="pill ${c.type === 'take' ? 'on' : ''}" onclick="setType('take')">🛍️ Takeaway</button>
    </div>
    ${c.type === 'dine' ? `<div class="tables-mini">${tables}</div>` : ''}
    <div class="lines">${lines}</div>
    <input class="input" id="custName" placeholder="${c.type === 'take' ? 'Customer name (to call out when ready)' : 'Customer name — use this or a table'}"
      value="${esc(c.customer)}" oninput="S.cart.customer=this.value;updSendButtons()">
    <input class="input" placeholder="Note for kitchen (less sugar, extra shot…)" value="${esc(c.note)}" oninput="S.cart.note=this.value">
    <input class="input" type="number" min="0" inputmode="numeric" placeholder="Discount ₹ (max ${settings.maxDiscountPct}%)"
      value="${c.discount || ''}" onchange="setDiscount(this.value)">
    <div class="sum"><span>Subtotal</span><span>${rs(m.subtotal)}</span></div>
    <div class="sum"><span>Discount</span><span>−${rs(m.discount)}</span></div>
    <div class="sum"><span>GST ${m.gstPct}%</span><span>${rs(m.gst)}</span></div>
    <div class="total"><span>Total</span><span>${rs(m.total)}</span></div>
    ${c.type === 'dine' && !c.table && !(c.customer || '').trim() && c.items.length ? '<p class="hint" id="needWho">Pick a table or type the customer name</p>' : ''}
    <button class="btn btn-primary btn-block" data-send ${canSend ? '' : 'disabled'} onclick="sendToKitchen()">
      🔔 ${c.orderId ? 'Update order' : c.type === 'dine' && c.table ? 'Send to kitchen (reserve table)' : 'Send to kitchen'}</button>
    <button class="btn btn-soft btn-block" data-send ${canSend ? '' : 'disabled'} onclick="openPay()">💳 Settle bill & pay</button>
    <button class="btn btn-ghost btn-block" ${c.items.length || c.orderId ? '' : 'disabled'} onclick="clearCart()">${c.orderId ? 'Close (keep bill open)' : 'Clear'}</button>`;
}

// dine-in needs a table OR a customer name
function cartReady() {
  const c = S.cart;
  return c.items.length > 0 && (c.type === 'take' || !!c.table || !!(c.customer || '').trim());
}
function updSendButtons() { // keep typing smooth: only flip the buttons
  document.querySelectorAll('[data-send]').forEach((b) => (b.disabled = !cartReady()));
  const h = $('#needWho'); if (h) h.hidden = cartReady();
}

function setDiscount(v) {
  const m = calc(S.cart.items, 0);
  let d = Math.max(0, +v || 0);
  if (d > m.maxDisc) { d = Math.floor(m.maxDisc); toast(`Max discount is ${settings.maxDiscountPct}% (${rs(d)})`); }
  S.cart.discount = d; renderCart();
}

function sendToKitchen() {
  if (S.sending) return;                      // ignore a double-tap
  S.sending = true; setTimeout(() => (S.sending = false), 800);
  const wasNew = !S.cart.orderId;
  const o = saveCartAsOrder();
  const kot = kotIfNeeded(o);
  if (kot) { saveOrders(o); Printer.print([kot]); }
  toast(wasNew ? `Bill #${o.no} sent to kitchen` : `Bill #${o.no} updated`);
  S.cart = newCart(); renderDesk();
}

function clearCart() {
  if (!S.cart.orderId && S.cart.items.length && !confirm('Clear this order?')) return;
  S.cart = newCart(); renderDesk();
}

/* ---------- PAYMENT ---------- */
function openPay() {
  const o = saveCartAsOrder();  // make sure it's saved before payment
  showPay(o, 'cash');
}

// UPI QR with the amount filled in
function upiQR(amount, billNo) {
  const link = `upi://pay?pa=${encodeURIComponent(settings.upiId)}&pn=${encodeURIComponent(settings.payeeName)}&am=${(+amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent('Bill ' + billNo)}`;
  const qr = qrcode(0, 'M'); qr.addData(link); qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}
function showPay(o, method) {
  const qrSvg = method === 'upi' ? upiQR(o.total, o.no) : '';
  const quick = [o.total, ...[100, 200, 500, 2000].filter((n) => n > o.total).slice(0, 3)];
  modal(`
    <h3>Settle bill #${o.no}</h3>
    <div class="hint">${esc(whoFor(o))} · ${o.items.reduce((s, l) => s + l.qty, 0)} items</div>
    <div class="big">${rs(o.total)}</div>
    <div class="pill-group">
      <button class="pill ${method === 'cash' ? 'on' : ''}" onclick="showPay(orders.find(x=>x.id==='${o.id}'),'cash')">💵 Cash</button>
      <button class="pill ${method === 'upi' ? 'on' : ''}" onclick="showPay(orders.find(x=>x.id==='${o.id}'),'upi')">📱 UPI</button>
      <button class="pill ${method === 'split' ? 'on' : ''}" onclick="showPay(orders.find(x=>x.id==='${o.id}'),'split')">➗ Split</button>
    </div>
    ${method === 'split' ? `
      <input class="input" id="scash" type="number" inputmode="numeric" placeholder="Cash part ₹" oninput="updSplit('${o.id}')">
      <div class="change"><span>UPI part</span><span id="supi">${rs(o.total)}</span></div>
      <div class="qr" id="sqr" hidden></div>
      <button class="btn btn-primary btn-block" id="paybtn" disabled onclick="completePay('${o.id}','split')">Cash + UPI received ✓</button>
    ` : method === 'cash' ? `
      <input class="input" id="recv" type="number" inputmode="numeric" placeholder="Cash received ₹" oninput="updChange(${o.total})">
      <div class="quick">${quick.map((n) => `<button onclick="$('#recv').value=${n};updChange(${o.total})">${rs(n)}</button>`).join('')}</div>
      <div class="change"><span>Change to return</span><span id="chg">₹0</span></div>
      <button class="btn btn-primary btn-block" id="paybtn" disabled onclick="completePay('${o.id}','cash')">Cash received ✓</button>
    ` : `
      <div class="qr">${qrSvg}</div>
      <p class="hint" style="text-align:center">Customer scans with any UPI app (GPay, PhonePe, Paytm).<br>
        Amount is pre-filled. <b>Check your phone/soundbox for the credit</b> before tapping below.</p>
      <p class="hint" style="text-align:center">Paying to: <b>${esc(settings.upiId)}</b></p>
      <button class="btn btn-primary btn-block" onclick="completePay('${o.id}','upi')">UPI payment received ✓</button>
    `}
    <button class="btn btn-ghost btn-block" onclick="closeModal()">Cancel</button>`);
  if (method === 'cash') $('#recv').focus();
  if (method === 'split') $('#scash').focus();
}
function updSplit(id) {
  const o = orders.find((x) => x.id === id);
  const cash = Math.round(+$('#scash').value || 0);
  const ok = cash > 0 && cash < o.total;
  $('#supi').textContent = rs(Math.max(0, o.total - cash));
  $('#paybtn').disabled = !ok;
  $('#sqr').hidden = !ok;
  if (ok) $('#sqr').innerHTML = upiQR(o.total - cash, o.no);
}

function updChange(total) {
  const r = +$('#recv').value || 0;
  $('#chg').textContent = rs(Math.max(0, r - total));
  $('#paybtn').disabled = r < total;
}

function completePay(id, method) {
  const o = orders.find((x) => x.id === id);
  if (!o || o.status === 'paid') return;      // already paid (double-tap, or another device)
  const received = method === 'cash' ? +$('#recv').value : o.total;
  o.status = 'paid';
  o.payment = { method, received, change: received - o.total, paidAt: new Date().toISOString(), by: S.user.name };
  if (method === 'split') { const cash = Math.round(+$('#scash').value); Object.assign(o.payment, { cash, upi: o.total - cash }); }
  const kot = kotIfNeeded(o);                       // pay-at-counter: kitchen slip goes out now
  saveOrders(o);
  Printer.print([kot, Printer.cfg().autoBill ? billSpec(o) : null]);
  S.cart = newCart();
  modal(`
    <h3>Paid ✓</h3>
    <div class="big">${rs(o.total)}</div>
    <p class="hint" style="text-align:center">Bill #${o.no} · ${method.toUpperCase()}${method === 'cash' && o.payment.change > 0 ? ` · Return change <b>${rs(o.payment.change)}</b>` : ''}</p>
    <div class="pill-group"><button class="btn btn-soft btn-block" onclick="printBill('${o.id}')">🖨️ Print bill</button>
      <button class="btn btn-soft btn-block" onclick="printKOTNow('${o.id}')">👨‍🍳 Print KOT</button></div>
    <button class="btn btn-primary btn-block" onclick="closeModal();go('desk')">New order</button>`);
  if (S.view === 'desk') renderDesk();
}

/* ---------- PRINTING — slips are described here, js/printer.js prints them ---------- */
const money = (n) => (+n).toFixed(2);
function billSpec(o) {
  const d = new Date(o.payment?.paidAt || o.updatedAt);
  const p = o.payment;
  return [
    { c: settings.cafeName, big: true },
    ...(settings.address ? [{ c: settings.address }] : []),
    ...(settings.gstin ? [{ c: 'GSTIN: ' + settings.gstin }] : []),
    '-',
    { k: 'Bill #' + o.no, v: d.toLocaleDateString('en-IN') + ' ' + timeStr(d) },
    { l: whoFor(o) + ' - ' + o.staffName },
    '-',
    ...o.items.flatMap((l) => [{ l: lineLabel(l) }, { k: `  ${l.qty} x ${l.price}`, v: money(l.qty * l.price) }]),
    '-',
    { k: 'Subtotal', v: money(o.subtotal) },
    ...(o.discount ? [{ k: 'Discount', v: '-' + money(o.discount) }] : []),
    { k: `CGST ${o.gstPct / 2}%`, v: money(o.gst / 2) },
    { k: `SGST ${o.gstPct / 2}%`, v: money(o.gst / 2) },
    { k: 'TOTAL', v: 'Rs ' + o.total, big: true },
    ...(p?.method === 'split' ? [{ k: 'Paid cash', v: money(p.cash) }, { k: 'Paid UPI', v: money(p.upi) }]
      : p ? [{ k: 'Paid ' + p.method.toUpperCase(), v: money(p.received) }, ...(p.change > 0 ? [{ k: 'Change', v: money(p.change) }] : [])] : [{ c: '** NOT PAID YET **', bold: true }]),
    '-',
    { c: 'Thank you! Visit again' },
  ];
}
function kotSpec(o) {
  return [
    { c: 'KITCHEN ORDER', bold: true },
    { c: whoFor(o), big: true },
    { k: 'Bill #' + o.no, v: timeStr(o.updatedAt || o.createdAt) },
    '-',
    ...o.items.flatMap((l) => [{ l: `${l.qty} x ${l.name}`, big: true }, ...(l.opts ? [{ l: '   > ' + l.opts, bold: true }] : [])]),
    ...(o.note ? ['-', { l: 'NOTE: ' + o.note, bold: true }] : []),
    '-',
  ];
}
// a fingerprint of the items, so the kitchen slip only prints again when items change
const itemsSig = (o) => JSON.stringify(o.items.map((l) => [l.key || l.id, l.qty]));
function kotIfNeeded(o) {
  if (!Printer.cfg().autoKOT || o.kotSig === itemsSig(o)) return null;
  o.kotSig = itemsSig(o);
  return kotSpec(o);
}
function printBill(id) { Printer.print([billSpec(orders.find((x) => x.id === id))]); }
function printKOTNow(id) {
  const o = orders.find((x) => x.id === id);
  o.kotSig = itemsSig(o); saveOrders(o);
  Printer.print([kotSpec(o)]);
}

/* ---------- KITCHEN SCREEN ----------
   Put a tablet in the kitchen, sign in as staff and open "Kitchen".
   New orders appear here (live with cloud sync) with a beep. */
function kitchenTag(o) {
  if (!o.kitchen || o.kitchen === 'done' || o.status === 'cancelled' || o.status === 'refunded') return '';
  return o.kitchen === 'ready' ? '<span class="ktag ready">Ready ✓</span>' : '<span class="ktag">Preparing</span>';
}
function kitchenOrders() {
  return orders.filter((o) => o.kitchen && o.kitchen !== 'done' && o.status !== 'cancelled' && o.status !== 'refunded' && dayKey(o.createdAt) === dayKey())
    .sort((a, b) => (a.kitchenAt || a.createdAt).localeCompare(b.kitchenAt || b.createdAt));
}
function renderKitchen() {
  const list = kitchenOrders();
  const fresh = list.filter((o) => o.kitchen === 'new').map((o) => o.id + o.kitchenAt);
  if (S.kSeen && fresh.some((k) => !S.kSeen.has(k))) beep();
  S.kSeen = new Set(fresh);
  const mins = (o) => Math.floor((Date.now() - new Date(o.kitchenAt || o.createdAt)) / 60000);
  $('#main').innerHTML = `<div class="page">
    <h2>Kitchen <span class="hint">${list.filter((o) => o.kitchen === 'new').length} to make · ${list.filter((o) => o.kitchen === 'ready').length} ready</span></h2>
    <div class="kgrid">${list.map((o) => `
      <div class="kcard ${o.kitchen} ${o.kitchen === 'new' && mins(o) >= 15 ? 'late' : ''}">
        <div class="khead"><b>${esc(whoFor(o))}</b><span>#${o.no} · ${mins(o)} min</span></div>
        <ul>${o.items.map((l) => `<li><b>${l.qty}×</b> ${esc(l.name)}${l.opts ? `<small>${esc(l.opts)}</small>` : ''}</li>`).join('')}</ul>
        ${o.note ? `<div class="knote">📝 ${esc(o.note)}</div>` : ''}
        ${o.kitchen === 'new'
          ? `<button class="btn btn-primary btn-block" onclick="setKitchen('${o.id}','ready')">✅ Ready</button>`
          : `<button class="btn btn-soft btn-block" onclick="setKitchen('${o.id}','done')">Served / picked up</button>`}
      </div>`).join('') || '<div class="empty">No orders waiting 🎉</div>'}</div></div>`;
}
function setKitchen(id, st) {
  const o = orders.find((x) => x.id === id);
  o.kitchen = st; if (st === 'ready') o.readyAt = new Date().toISOString();
  saveOrders(o); renderKitchen();
}
let audioCtx;
function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25].forEach((t) => {
      const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
      osc.frequency.value = 880; g.gain.value = 0.15;
      osc.connect(g); g.connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + t); osc.stop(audioCtx.currentTime + t + 0.15);
    });
  } catch (e) { /* no sound available */ }
}
// keep kitchen timers fresh
setInterval(() => {
  const a = document.activeElement;
  if (S.user && S.view === 'kitchen' && !(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) && !$('#modal-root .overlay')) renderKitchen();
}, 30000);
// called by sync when orders arrive from other devices: tell the counter what's ready
function onOrdersSynced() {
  if (!S.user || S.user.role !== 'staff' || S.view === 'kitchen') return;
  S.readySeen = S.readySeen || new Set();
  orders.filter((o) => o.kitchen === 'ready' && dayKey(o.createdAt) === dayKey()).forEach((o) => {
    if (S.readySeen.has(o.id)) return;
    S.readySeen.add(o.id);
    toast(`🔔 ${whoFor(o)} is ready to serve (#${o.no})`);
  });
}

/* ---------- TABLES PAGE ---------- */
function renderTables() {
  const cards = Array.from({ length: settings.tables }, (_, i) => i + 1).map((t) => {
    const o = openOrderForTable(t);
    return `<div class="tcard ${o ? 'busy' : ''}">
      <div class="num">${t}</div>
      <div class="st">${o ? 'OCCUPIED' : 'AVAILABLE'}</div>
      <div class="amt">${o ? `Bill #${o.no} · ${rs(o.total)} · since ${timeStr(o.createdAt)} ${kitchenTag(o)}` : ''}</div>
      ${o
        ? `<button class="btn btn-soft" onclick="loadOrder('${o.id}')">Open order</button>
           <button class="btn btn-primary" onclick="showPay(orders.find(x=>x.id==='${o.id}'),'cash')">Settle bill</button>`
        : `<button class="btn btn-soft" onclick="S.cart=newCart();S.cart.table=${t};go('desk')">New order</button>`}
    </div>`;
  }).join('');
  const byName = orders.filter((o) => o.status === 'open' && o.type === 'dine' && !o.table);
  const nameCards = byName.map((o) => `<div class="tcard busy">
      <div class="num name">${esc(o.customer || 'Guest')}</div>
      <div class="st">NO TABLE</div>
      <div class="amt">Bill #${o.no} · ${rs(o.total)} · since ${timeStr(o.createdAt)} ${kitchenTag(o)}</div>
      <button class="btn btn-soft" onclick="loadOrder('${o.id}')">Open order</button>
      <button class="btn btn-primary" onclick="showPay(orders.find(x=>x.id==='${o.id}'),'cash')">Settle bill</button>
    </div>`).join('');
  $('#main').innerHTML = `<div class="page"><h2>Tables</h2><div class="tgrid">${cards}</div>
    ${byName.length ? `<h2 style="margin-top:26px">Seated by name</h2><div class="tgrid">${nameCards}</div>` : ''}</div>`;
}

/* ---------- MY ORDERS ---------- */
function renderMine() {
  const mine = orders.filter((o) => o.staffId === S.user.id && dayKey(o.createdAt) === dayKey()).reverse();
  const paid = mine.filter((o) => o.status === 'paid');
  const total = paid.reduce((s, o) => s + o.total, 0);
  const rows = mine.map((o) => `
    <div class="orow">
      <div class="no">#${o.no}</div>
      <div><b>${esc(whoFor(o))}</b> · ${rs(o.total)} ${kitchenTag(o)}
        <div class="meta">${timeStr(o.createdAt)} · ${esc(itemsText(o))}</div></div>
      <span class="status ${o.status}">${o.status === 'paid' ? 'PAID · ' + o.payment.method.toUpperCase() : o.status.toUpperCase()}</span>
      ${o.status === 'open' ? `<button class="btn btn-soft" onclick="loadOrder('${o.id}')">Open</button>` : ''}
      ${o.status === 'paid' ? `<button class="btn btn-ghost" onclick="printBill('${o.id}')">Reprint</button>` : ''}
      ${o.status !== 'cancelled' && o.status !== 'refunded' ? `<button class="btn btn-ghost" onclick="printKOTNow('${o.id}')">KOT</button>` : ''}
    </div>`).join('');
  $('#main').innerHTML = `<div class="page">
    <h2>My orders today</h2>
    <p class="hint" style="margin:-8px 0 16px">${paid.length} paid · ${rs(total)} collected · ${mine.length - paid.length} open</p>
    <div class="olist">${rows || '<div class="empty">No orders yet today</div>'}</div></div>`;
}

/* ---------- modal ---------- */
function modal(html) {
  $('#modal-root').innerHTML = `<div class="overlay" onclick="if(event.target===this)closeModal()"><div class="modal">${html}</div></div>`;
}
function closeModal() { $('#modal-root').innerHTML = ''; if (!S.user) return; S.view === 'desk' ? renderDesk() : render(); }

// first render() is called from index.html after all scripts have loaded
