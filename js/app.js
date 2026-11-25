/* ================================================================
   CAFE POS — Part 1: Staff side
   Login · Order desk · Tables · My orders · Checkout (Cash / UPI QR) · Receipt
   Owner panel lives in js/owner.js
   All data is stored on THIS device (localStorage). No server needed.
================================================================ */

/* ---------- storage ---------- */
const DB = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('cv_' + k)); return v ?? d; } catch { return d; } },
  set(k, v) {
    try { localStorage.setItem('cv_' + k, JSON.stringify(v)); }
    catch (e) { alert('Device storage is full! Take a backup, then remove some menu photos or old data.'); return false; }
    if (typeof Sync !== 'undefined') Sync.onLocalSave(k, v); // upload to cloud (js/sync.js)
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
  ownerPass: '1234',
  printKOT: false,               // print a kitchen slip on "Send to kitchen"
};

let settings = { ...DEFAULT_SETTINGS, ...DB.get('settings', {}) };
let staffList = DB.get('staff', [{ id: '101', name: 'Staff 1', pass: '1234' }]);
let orders = DB.get('orders', []);
let menu = DB.get('menu', null) || DEFAULT_MENU.map((m) => ({ ...m }));

const saveOrders = () => DB.set('orders', orders);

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
  return { orderId: null, type: 'dine', table: null, items: [], note: '', discount: 0 };
}
S.cart = newCart();

/* ---------- helpers ---------- */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rs = (n) => (n < 0 ? '−₹' : '₹') + Math.abs(Math.round(n)).toLocaleString('en-IN');
// local-date key (IST on the cafe tablet), e.g. 2026-11-13
const dayKey = (d = new Date()) => new Date(d).toLocaleDateString('en-CA');
const timeStr = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const findItem = (id) => menu.find((m) => m.id === id);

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
      id: 'o' + Date.now(), no: nextBillNo(), createdAt: now,
      staffId: S.user.id, staffName: S.user.name, status: 'open', device: deviceCode(),
    };
    orders.push(o);
    c.orderId = o.id;
  }
  Object.assign(o, {
    updatedAt: now, type: c.type, table: c.type === 'dine' ? c.table : null,
    items: c.items.map((l) => ({ ...l })), note: c.note,
    subtotal: m.subtotal, discount: m.discount, gstPct: m.gstPct, gst: m.gst, total: m.total,
  });
  saveOrders();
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
      ${nav('desk', '🧾 Order desk')}${nav('tables', '🪑 Tables')}${nav('mine', '📋 My orders')}
      <span id="syncBadge" class="sync"></span>
      <span class="who">${esc(S.user.name)}</span>
      <button class="btn btn-ghost" style="padding:8px 14px" onclick="logout()">Sign out</button>
    </header>
    <main id="main"></main>`;
  if (typeof Sync !== 'undefined') Sync.badge();
  ({ desk: renderDesk, tables: renderTables, mine: renderMine })[S.view]();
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
    if (pass !== settings.ownerPass) return ($('#lerr').textContent = 'Wrong password');
    S.user = { role: 'owner', id: 'owner', name: 'Owner' };
    if (typeof O !== 'undefined') O.view = 'dash';
  } else {
    const id = $('#lid').value.trim();
    const st = staffList.find((s) => s.id === id && s.pass === pass);
    if (!st) return ($('#lerr').textContent = 'Wrong staff ID or password');
    S.user = { role: 'staff', id: st.id, name: st.name };
  }
  sessionStorage.setItem('cv_user', JSON.stringify(S.user));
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
    const inCart = S.cart.items.find((l) => l.id === m.id);
    return `<div class="item">
      <div class="ph">${photo(m)}</div>
      <h3>${esc(m.name)}${inCart ? `<span class="qtybadge">×${inCart.qty}</span>` : ''}</h3>
      ${m.desc ? `<p class="desc">${esc(m.desc)}</p>` : ''}
      <div class="row"><span class="price">${rs(m.price)}</span>
        <button class="add" onclick="addItem('${m.id}')">Add to cart</button></div>
    </div>`;
  }).join('') : '<div class="empty">No items found</div>';
}

function addItem(id) {
  const m = findItem(id);
  const l = S.cart.items.find((x) => x.id === id);
  if (l) l.qty++; else S.cart.items.push({ id: m.id, name: m.name, price: m.price, qty: 1 });
  renderItems(); renderCart();
}
function changeQty(id, d) {
  const l = S.cart.items.find((x) => x.id === id);
  if (!l) return;
  l.qty += d;
  if (l.qty <= 0) S.cart.items = S.cart.items.filter((x) => x.id !== id);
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
  S.cart.type = 'dine'; S.cart.table = t; renderCart();
}

function loadOrder(id) {
  const o = orders.find((x) => x.id === id);
  S.cart = { orderId: o.id, type: o.type, table: o.table, items: o.items.map((l) => ({ ...l })), note: o.note || '', discount: o.discount || 0 };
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
    return `<button class="tmini ${busy ? 'busy' : ''} ${on ? 'on' : ''}" onclick="pickTable(${t})"><b>${t}</b><small>${busy ? 'Busy' : 'Free'}</small></button>`;
  }).join('');

  const lines = c.items.length ? c.items.map((l) => `
      <div class="line">
        <div class="nm">${esc(l.name)}<small>${rs(l.price)} each</small></div>
        <div class="qty"><button onclick="changeQty('${l.id}',-1)">−</button><span>${l.qty}</span><button onclick="changeQty('${l.id}',1)">+</button></div>
        <b>${rs(l.price * l.qty)}</b>
      </div>`).join('') : '<p class="hint">Tap “Add to cart” on an item 👈</p>';

  const canSend = c.items.length && (c.type === 'take' || c.table);
  $('#cart').innerHTML = `
    <h2>Current order ${c.orderId ? `<span class="tag">Bill #${orders.find((o) => o.id === c.orderId)?.no}</span>` : ''}</h2>
    <div class="pill-group">
      <button class="pill ${c.type === 'dine' ? 'on' : ''}" onclick="setType('dine')">🍽️ Dine-in</button>
      <button class="pill ${c.type === 'take' ? 'on' : ''}" onclick="setType('take')">🛍️ Takeaway</button>
    </div>
    ${c.type === 'dine' ? `<div class="tables-mini">${tables}</div>` : ''}
    <div class="lines">${lines}</div>
    <input class="input" placeholder="Note (protein, grain, sourdough/focaccia, less sugar…)" value="${esc(c.note)}" oninput="S.cart.note=this.value">
    <input class="input" type="number" min="0" inputmode="numeric" placeholder="Discount ₹ (max ${settings.maxDiscountPct}%)"
      value="${c.discount || ''}" onchange="setDiscount(this.value)">
    <div class="sum"><span>Subtotal</span><span>${rs(m.subtotal)}</span></div>
    <div class="sum"><span>Discount</span><span>−${rs(m.discount)}</span></div>
    <div class="sum"><span>GST ${m.gstPct}%</span><span>${rs(m.gst)}</span></div>
    <div class="total"><span>Total</span><span>${rs(m.total)}</span></div>
    <button class="btn btn-primary btn-block" ${canSend ? '' : 'disabled'} onclick="sendToKitchen()">
      🔔 ${c.orderId ? 'Update order' : c.type === 'dine' ? 'Send to kitchen (reserve table)' : 'Send to kitchen'}</button>
    <button class="btn btn-soft btn-block" ${canSend ? '' : 'disabled'} onclick="openPay()">💳 Settle bill & pay</button>
    <button class="btn btn-ghost btn-block" ${c.items.length || c.orderId ? '' : 'disabled'} onclick="clearCart()">${c.orderId ? 'Close (keep bill open)' : 'Clear'}</button>`;
}

function setDiscount(v) {
  const m = calc(S.cart.items, 0);
  let d = Math.max(0, +v || 0);
  if (d > m.maxDisc) { d = Math.floor(m.maxDisc); toast(`Max discount is ${settings.maxDiscountPct}% (${rs(d)})`); }
  S.cart.discount = d; renderCart();
}

function sendToKitchen() {
  const wasNew = !S.cart.orderId;
  const o = saveCartAsOrder();
  printKOT(o);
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

function showPay(o, method) {
  const upiLink = `upi://pay?pa=${encodeURIComponent(settings.upiId)}&pn=${encodeURIComponent(settings.payeeName)}&am=${o.total.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Bill ' + o.no)}`;
  let qrSvg = '';
  if (method === 'upi') {
    const qr = qrcode(0, 'M'); qr.addData(upiLink); qr.make();
    qrSvg = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }
  const quick = [o.total, ...[100, 200, 500, 2000].filter((n) => n > o.total).slice(0, 3)];
  modal(`
    <h3>Settle bill #${o.no}</h3>
    <div class="hint">${o.type === 'dine' ? 'Table ' + o.table : 'Takeaway'} · ${o.items.reduce((s, l) => s + l.qty, 0)} items</div>
    <div class="big">${rs(o.total)}</div>
    <div class="pill-group">
      <button class="pill ${method === 'cash' ? 'on' : ''}" onclick="showPay(orders.find(x=>x.id==='${o.id}'),'cash')">💵 Cash</button>
      <button class="pill ${method === 'upi' ? 'on' : ''}" onclick="showPay(orders.find(x=>x.id==='${o.id}'),'upi')">📱 UPI</button>
    </div>
    ${method === 'cash' ? `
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
}

function updChange(total) {
  const r = +$('#recv').value || 0;
  $('#chg').textContent = rs(Math.max(0, r - total));
  $('#paybtn').disabled = r < total;
}

function completePay(id, method) {
  const o = orders.find((x) => x.id === id);
  const received = method === 'cash' ? +$('#recv').value : o.total;
  o.status = 'paid';
  o.payment = { method, received, change: received - o.total, paidAt: new Date().toISOString(), by: S.user.name };
  saveOrders();
  S.cart = newCart();
  modal(`
    <h3>Paid ✓</h3>
    <div class="big">${rs(o.total)}</div>
    <p class="hint" style="text-align:center">Bill #${o.no} · ${method.toUpperCase()}${method === 'cash' && o.payment.change > 0 ? ` · Return change <b>${rs(o.payment.change)}</b>` : ''}</p>
    <button class="btn btn-soft btn-block" onclick="printBill('${o.id}')">🖨️ Print bill</button>
    <button class="btn btn-primary btn-block" onclick="closeModal();go('desk')">New order</button>`);
  if (S.view === 'desk') renderDesk();
}

/* ---------- PRINTING (works with any printer the tablet/laptop can see,
   incl. 80mm thermal printers via the system print dialog) ---------- */
function receiptRows(items) {
  return items.map((l) => `<tr><td>${esc(l.name)}<br>${l.qty} × ${l.price}</td><td class="r">${(l.qty * l.price).toFixed(2)}</td></tr>`).join('');
}
function printBill(id) {
  const o = orders.find((x) => x.id === id);
  const d = new Date(o.payment?.paidAt || o.updatedAt);
  $('#print-area').innerHTML = `<div class="receipt">
    <div class="c"><b style="font-size:15px">${esc(settings.cafeName)}</b><br>${esc(settings.address)}${settings.gstin ? '<br>GSTIN: ' + esc(settings.gstin) : ''}</div><hr>
    Bill #${o.no} &nbsp; ${d.toLocaleDateString('en-IN')} ${timeStr(d)}<br>
    ${o.type === 'dine' ? 'Table ' + o.table : 'Takeaway'} · ${esc(o.staffName)}<hr>
    <table>${receiptRows(o.items)}</table><hr>
    <table>
      <tr><td>Subtotal</td><td class="r">${o.subtotal.toFixed(2)}</td></tr>
      ${o.discount ? `<tr><td>Discount</td><td class="r">-${o.discount.toFixed(2)}</td></tr>` : ''}
      <tr><td>CGST ${o.gstPct / 2}%</td><td class="r">${(o.gst / 2).toFixed(2)}</td></tr>
      <tr><td>SGST ${o.gstPct / 2}%</td><td class="r">${(o.gst / 2).toFixed(2)}</td></tr>
      <tr><td><b>TOTAL</b></td><td class="r"><b>₹${o.total}</b></td></tr>
      ${o.payment ? `<tr><td>Paid (${o.payment.method.toUpperCase()})</td><td class="r">${o.payment.received}</td></tr>` : ''}
    </table><hr><div class="c">Thank you! Visit again ☕</div></div>`;
  window.print();
}
function printKOT(o) {
  if (!settings.printKOT) return; // owner turns this on in Settings
  $('#print-area').innerHTML = `<div class="receipt"><div class="c"><b>KOT</b> · Bill #${o.no}</div><hr>
    ${o.type === 'dine' ? 'Table ' + o.table : 'TAKEAWAY'} · ${timeStr(o.updatedAt)}<hr>
    ${o.items.map((l) => `<b>${l.qty} ×</b> ${esc(l.name)}`).join('<br>')}
    ${o.note ? `<hr>Note: ${esc(o.note)}` : ''}</div>`;
  window.print();
}

/* ---------- TABLES PAGE ---------- */
function renderTables() {
  const cards = Array.from({ length: settings.tables }, (_, i) => i + 1).map((t) => {
    const o = openOrderForTable(t);
    return `<div class="tcard ${o ? 'busy' : ''}">
      <div class="num">${t}</div>
      <div class="st">${o ? 'OCCUPIED' : 'AVAILABLE'}</div>
      <div class="amt">${o ? `Bill #${o.no} · ${rs(o.total)} · since ${timeStr(o.createdAt)}` : ''}</div>
      ${o
        ? `<button class="btn btn-soft" onclick="loadOrder('${o.id}')">Open order</button>
           <button class="btn btn-primary" onclick="showPay(orders.find(x=>x.id==='${o.id}'),'cash')">Settle bill</button>`
        : `<button class="btn btn-soft" onclick="S.cart=newCart();S.cart.table=${t};go('desk')">New order</button>`}
    </div>`;
  }).join('');
  $('#main').innerHTML = `<div class="page"><h2>Tables</h2><div class="tgrid">${cards}</div></div>`;
}

/* ---------- MY ORDERS ---------- */
function renderMine() {
  const mine = orders.filter((o) => o.staffId === S.user.id && dayKey(o.createdAt) === dayKey()).reverse();
  const paid = mine.filter((o) => o.status === 'paid');
  const total = paid.reduce((s, o) => s + o.total, 0);
  const rows = mine.map((o) => `
    <div class="orow">
      <div class="no">#${o.no}</div>
      <div><b>${o.type === 'dine' ? 'Table ' + o.table : 'Takeaway'}</b> · ${rs(o.total)}
        <div class="meta">${timeStr(o.createdAt)} · ${o.items.map((l) => l.qty + '× ' + esc(l.name)).join(', ')}</div></div>
      <span class="status ${o.status}">${o.status === 'paid' ? 'PAID · ' + o.payment.method.toUpperCase() : o.status.toUpperCase()}</span>
      ${o.status === 'open' ? `<button class="btn btn-soft" onclick="loadOrder('${o.id}')">Open</button>` : ''}
      ${o.status === 'paid' ? `<button class="btn btn-ghost" onclick="printBill('${o.id}')">Reprint</button>` : ''}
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
