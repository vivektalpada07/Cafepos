/* ================================================================
   CAFE POS — Part 2: Owner panel
   Dashboard · Orders (cancel / refund) · Expenses · Menu editor · Settings · Backup
================================================================ */

const O = { view: 'dash', range: 'today', ostatus: 'all', oq: '' };
let expenses = DB.get('expenses', []);
const saveExpenses = () => DB.set('expenses', expenses);

const EXPENSE_CATS = ['Ingredients', 'Milk & Dairy', 'Coffee beans', 'Packaging', 'Salary', 'Rent', 'Electricity', 'Gas', 'Repairs', 'Marketing', 'Other'];

/* ---------- date range helpers ---------- */
function daysAgoKey(n) { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); }
function inRange(iso, range = O.range) {
  const k = dayKey(iso);
  if (range === 'today') return k === dayKey();
  if (range === '7') return k >= daysAgoKey(6);
  if (range === '30') return k >= daysAgoKey(29);
  return true;
}
const saleDate = (o) => o.payment?.paidAt || o.createdAt;

/* ---------- the numbers (one function, used by dashboard + CSV) ---------- */
function stats(range = O.range) {
  const paid = orders.filter((o) => o.status === 'paid' && inRange(saleDate(o), range));
  const voided = orders.filter((o) => (o.status === 'refunded' || o.status === 'cancelled') && inRange(o.updatedAt || o.createdAt, range));
  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const gross = sum(paid, (o) => o.subtotal);
  const discounts = sum(paid, (o) => o.discount);
  const net = gross - discounts;
  const tax = sum(paid, (o) => o.gst);
  const cash = sum(paid, payCash);   // split payments count in both
  const upi = sum(paid, payUpi);
  const refundAmt = sum(voided.filter((o) => o.status === 'refunded'), (o) => o.total);
  const exp = sum(expenses.filter((e) => inRange(e.date + 'T12:00:00', range)), (e) => e.amount);
  return { paid, voided, refundAmt, gross, discounts, net, tax, cash, upi, exp, result: net - exp };
}

/* ================================================================
   SHELL
================================================================ */
function renderOwner() {
  const nav = (v, label) => `<button class="nav ${O.view === v ? 'on' : ''}" onclick="O.view='${v}';renderOwner()">${label}</button>`;
  $('#app').innerHTML = `
    <header class="topbar">
      <div class="brand">${logoHTML()} <i style="color:var(--muted);font-size:20px">owner panel</i></div>
      ${nav('dash', '📊 Dashboard')}${nav('orders', '🧾 Orders')}${nav('exp', '💸 Expenses')}${nav('menu', '🍽️ Menu')}${nav('settings', '⚙️ Settings')}
      <span id="syncBadge" class="sync"></span>
      <button class="nav pbtn" title="Printer" onclick="Printer.open()">🖨️</button>
      <span class="who">${esc(S.user.name)}</span>
      <button class="btn btn-ghost" style="padding:8px 14px" onclick="logout()">Sign out</button>
    </header>
    <main id="main" class="page"></main>`;
  Sync.badge();
  Printer.dot();
  ({ dash: ownerDash, orders: ownerOrders, exp: ownerExpenses, menu: ownerMenu, settings: ownerSettings })[O.view]();
}

function rangePills(onchange) {
  const r = (v, l) => `<button class="pill ${O.range === v ? 'on' : ''}" onclick="O.range='${v}';${onchange}()">${l}</button>`;
  return `<div class="pill-group range">${r('today', 'Today')}${r('7', '7 days')}${r('30', '30 days')}${r('all', 'All')}</div>`;
}

/* ================================================================
   DASHBOARD
================================================================ */
function ownerDash() {
  const s = stats();
  const kpi = (label, val, tone = '') => `<div class="kpi ${tone}"><small>${label}</small><b>${val}</b></div>`;

  // last 7 days: net sales per day
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - i));
    const k = dayKey(d);
    const v = orders.filter((o) => o.status === 'paid' && dayKey(saleDate(o)) === k).reduce((a, o) => a + o.subtotal - o.discount, 0);
    return { label: d.toLocaleDateString('en-IN', { weekday: 'short' }), v };
  });

  // sales by hour (6am – 10pm) in selected range
  const hours = Array.from({ length: 17 }, (_, i) => ({ label: String(i + 6), v: 0 }));
  s.paid.forEach((o) => { const h = new Date(saleDate(o)).getHours() - 6; if (hours[h]) hours[h].v += o.subtotal - o.discount; });

  // top items
  const map = {};
  s.paid.forEach((o) => o.items.forEach((l) => {
    map[l.name] = map[l.name] || { name: l.name, qty: 0, amt: 0 };
    map[l.name].qty += l.qty; map[l.name].amt += l.qty * l.price;
  }));
  const top = Object.values(map).sort((a, b) => b.qty - a.qty).slice(0, 8);
  const topMax = top[0]?.qty || 1;

  const warn = admins().some((a) => a.pass === '1234') || staffList.some((x) => x.pass === '1234')
    ? `<div class="warn">⚠️ You're still using the default password <b>1234</b>. Change it in <a href="#" onclick="O.view='settings';renderOwner();return false">Settings</a>.</div>` : '';

  $('#main').innerHTML = `
    ${warn}
    <div class="dashbar">${rangePills('ownerDash')}
      <button class="btn btn-soft" onclick="printDaySummary()">🖨️ Print today's summary</button></div>
    <div class="kpis">
      ${kpi('Gross sales', rs(s.gross))}
      ${kpi('Discounts', rs(s.discounts))}
      ${kpi('Net sales', rs(s.net), 'g')}
      ${kpi('Tax collected', rs(s.tax))}
      ${kpi('Cash', rs(s.cash), 'g')}
      ${kpi('UPI', rs(s.upi), 'g')}
      ${kpi('Bills paid', s.paid.length)}
      ${kpi('Refunds / cancelled', s.voided.length, s.voided.length ? 'r' : '')}
      ${kpi('Expenses', rs(s.exp))}
      ${kpi('Est. operating result', rs(s.result), s.result < 0 ? 'r' : 'g')}
    </div>
    <p class="hint" style="margin:6px 0 18px">Tax is not income, it's owed to the government. Operating result = net sales − recorded expenses only (not full accounting profit).
      Cash + UPI = net sales + tax (± rounding).</p>
    <div class="dgrid">
      <div class="panel"><h3>Last 7 days</h3>${bars(days)}</div>
      <div class="panel"><h3>Sales by hour</h3>${bars(hours)}</div>
      <div class="panel"><h3>Top items</h3>
        ${top.length ? top.map((t) => `
          <div class="topi"><span>${esc(t.name)}</span><span>${t.qty} · ${rs(t.amt)}</span>
            <i style="width:${(t.qty / topMax) * 100}%"></i></div>`).join('') : '<p class="hint">No sales yet.</p>'}
      </div>
      <div class="panel"><h3>Backup</h3>
        <div style="display:flex;flex-direction:column;gap:10px">
          <button class="btn btn-soft btn-block" onclick="exportCSV()">⬇️ Sales CSV (opens in Excel)</button>
          <button class="btn btn-soft btn-block" onclick="exportJSON()">💾 Full backup (JSON)</button>
          <button class="btn btn-soft btn-block" onclick="$('#restoreFile').click()">♻️ Restore backup</button>
          <input type="file" id="restoreFile" accept=".json" hidden onchange="restoreJSON(this.files[0])">
          <p class="hint">Take a full backup at least once a week and keep it in Google Drive / WhatsApp to yourself.</p>
        </div>
      </div>
    </div>`;
}

function bars(data) {
  const max = Math.max(...data.map((d) => d.v), 1);
  return `<div class="bars">${data.map((d) => `
    <div class="bar" title="${d.label}: ${rs(d.v)}">
      <span class="bv">${d.v ? rs(d.v) : ''}</span>
      <i style="height:${Math.max((d.v / max) * 100, 1.5)}%"></i>
      <small>${d.label}</small>
    </div>`).join('')}</div>`;
}

/* ---------- end-of-day summary (prints on the receipt printer) ---------- */
function printDaySummary() {
  const s = stats('today');
  const map = {};
  s.paid.forEach((o) => o.items.forEach((l) => { map[l.name] = (map[l.name] || 0) + l.qty; }));
  const top = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const n = (v) => (+v).toFixed(2);
  Printer.print([[
    { c: settings.cafeName, big: true }, { c: 'DAY SUMMARY', bold: true },
    { c: new Date().toLocaleDateString('en-IN') + ' - printed ' + timeStr(new Date()) }, '-',
    { k: 'Bills paid', v: String(s.paid.length) }, { k: 'Gross sales', v: n(s.gross) },
    { k: 'Discounts', v: '-' + n(s.discounts) }, { k: 'Net sales', v: n(s.net), bold: true },
    { k: 'CGST', v: n(s.tax / 2) }, { k: 'SGST', v: n(s.tax / 2) }, '-',
    { k: 'Cash in drawer', v: n(s.cash), bold: true }, { k: 'UPI received', v: n(s.upi) },
    { k: 'Total collected', v: n(s.cash + s.upi) }, '-',
    { k: 'Refunds', v: s.voided.filter((o) => o.status === 'refunded').length + ' - ' + n(s.refundAmt) },
    { k: 'Cancelled', v: String(s.voided.filter((o) => o.status === 'cancelled').length) },
    { k: 'Expenses', v: n(s.exp) }, { k: 'Est. operating result', v: n(s.result) }, '-',
    { l: 'Top items', bold: true }, ...(top.length ? top.map(([k, v]) => ({ k, v: String(v) })) : [{ l: 'No sales' }]), '-',
    { c: 'Count the cash drawer and match it with "Cash in drawer".' },
  ]]);
}

/* ---------- backup ---------- */
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportCSV() {
  const rows = [['Bill', 'Date', 'Time', 'Type', 'Table', 'Customer', 'Staff', 'Items', 'Subtotal', 'Discount', 'GST', 'Total', 'Status', 'Payment', 'Cash', 'UPI', 'Note/Reason']];
  orders.filter((o) => inRange(o.createdAt)).forEach((o) => {
    const d = new Date(saleDate(o));
    rows.push([o.no, dayKey(d), timeStr(d), o.type === 'dine' ? 'Dine-in' : 'Takeaway', o.table || '', o.customer || '', o.staffName,
      o.items.map((l) => `${l.qty}x ${lineLabel(l)}`).join('; '), o.subtotal, o.discount, o.gst.toFixed(2), o.total,
      o.status, o.payment?.method || '', o.status === 'paid' ? payCash(o) : '', o.status === 'paid' ? payUpi(o) : '', o.voidReason || o.note || '']);
  });
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  download(`sales-${O.range}-${dayKey()}.csv`, '﻿' + csv, 'text/csv');
}
function exportJSON() {
  const data = {};
  // cv__ keys are sync bookkeeping for this device only — not part of the backup
  // same file format as before; '_' keys are this device's sync bookkeeping and stay out
  Store.keys().filter((k) => !k.startsWith('_')).forEach((k) => (data['cv_' + k] = JSON.stringify(Store.get(k))));
  download(`cafe-backup-${dayKey()}.json`, JSON.stringify({ app: 'cafe-pos', at: new Date().toISOString(), data }), 'application/json');
  DB.set('lastBackup', new Date().toISOString());
  toast('Backup downloaded');
}
function restoreJSON(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const j = JSON.parse(r.result);
      if (j.app !== 'cafe-pos') throw new Error('Not a cafe backup file');
      const cloudWarn = Sync.enabled ? '\n\nCloud sync is ON: this also replaces the data on ALL devices (orders made after this backup will be removed).' : '';
      if (!confirm(`Restore backup from ${new Date(j.at).toLocaleString('en-IN')}?\nThis REPLACES all current data on this device.${cloudWarn}`)) return;
      const entries = {};
      Object.entries(j.data).filter(([k]) => k.startsWith('cv_') && !k.startsWith('cv__')).forEach(([k, v]) => { entries[k.slice(3)] = JSON.parse(v); });
      Store.replaceAll(entries).then(() => { alert('Restored. The app will reload.'); location.reload(); });
    } catch (e) { alert('Could not restore: ' + e.message); }
  };
  r.readAsText(file);
}

/* ================================================================
   ORDERS
================================================================ */
function ownerOrders() {
  const q = O.oq.trim().toLowerCase();
  const list = orders.filter((o) => inRange(o.createdAt))
    .filter((o) => O.ostatus === 'all' || o.status === O.ostatus)
    .filter((o) => !q || String(o.no).toLowerCase() === q || o.staffName.toLowerCase().includes(q) || (o.customer || '').toLowerCase().includes(q) || o.items.some((l) => l.name.toLowerCase().includes(q)))
    .slice().reverse();
  const st = (v, l) => `<option value="${v}" ${O.ostatus === v ? 'selected' : ''}>${l}</option>`;
  $('#main').innerHTML = `
    <h2>Orders</h2>
    ${rangePills('ownerOrders')}
    <div class="filters">
      <input class="input" placeholder="Search bill no, staff or item…" value="${esc(O.oq)}" onchange="O.oq=this.value;ownerOrders()">
      <select class="input" onchange="O.ostatus=this.value;ownerOrders()">
        ${st('all', 'All statuses')}${st('open', 'Open')}${st('paid', 'Paid')}${st('refunded', 'Refunded')}${st('cancelled', 'Cancelled')}
      </select>
    </div>
    <div class="olist">${list.map((o) => `
      <div class="orow">
        <div class="no">#${o.no}</div>
        <div><b>${esc(whoFor(o))}</b> · ${rs(o.total)} · ${esc(o.staffName)}${o.payment?.method === 'split' ? ` · cash ${rs(o.payment.cash)} + UPI ${rs(o.payment.upi)}` : ''}
          <div class="meta">${new Date(o.createdAt).toLocaleDateString('en-IN')} ${timeStr(o.createdAt)} · ${esc(itemsText(o))}
          ${o.voidReason ? `<br>Reason: ${esc(o.voidReason)}` : ''}</div></div>
        <span class="status ${o.status}">${o.status.toUpperCase()}${o.payment ? ' · ' + o.payment.method.toUpperCase() : ''}</span>
        <div class="acts">
          ${o.status === 'paid' ? `<button class="btn btn-ghost" onclick="printBill('${o.id}')">Reprint</button>
            <button class="btn btn-ghost danger" onclick="voidOrder('${o.id}','refunded')">Refund</button>` : ''}
          ${o.status === 'open' ? `<button class="btn btn-ghost danger" onclick="voidOrder('${o.id}','cancelled')">Cancel</button>` : ''}
        </div>
      </div>`).join('') || '<div class="empty">No orders in this period</div>'}</div>`;
}

function voidOrder(id, status) {
  const o = orders.find((x) => x.id === id);
  const word = status === 'refunded' ? 'Refund' : 'Cancel';
  const reason = prompt(`${word} bill #${o.no} (${rs(o.total)})?\nType a reason (required):`);
  if (!reason || !reason.trim()) return;
  o.status = status; o.voidReason = reason.trim() + ' — ' + S.user.name; o.updatedAt = new Date().toISOString();
  saveOrders(o); toast(`Bill #${o.no} ${status}`); ownerOrders();
}

/* ================================================================
   EXPENSES
================================================================ */
function ownerExpenses() {
  const list = expenses.filter((e) => inRange(e.date + 'T12:00:00')).sort((a, b) => b.date.localeCompare(a.date));
  const total = list.reduce((s, e) => s + e.amount, 0);
  const byCat = {};
  list.forEach((e) => (byCat[e.cat] = (byCat[e.cat] || 0) + e.amount));
  $('#main').innerHTML = `
    <div class="two">
      <form class="panel" onsubmit="event.preventDefault();addExpense()">
        <h3>Add expense</h3>
        <input class="input" type="date" id="ed" value="${dayKey()}">
        <select class="input" id="ec">${EXPENSE_CATS.map((c) => `<option>${c}</option>`).join('')}</select>
        <input class="input" id="edesc" placeholder="Description (e.g. 20L milk)">
        <input class="input" id="eamt" type="number" min="1" step="0.01" inputmode="decimal" placeholder="Amount ₹">
        <button class="btn btn-primary btn-block">Add expense</button>
      </form>
      <div class="panel">
        <h3>Recent</h3>
        ${rangePills('ownerExpenses')}
        <p class="hint" style="margin:10px 0">Total: <b>${rs(total)}</b>
          ${Object.entries(byCat).map(([c, v]) => ` · ${esc(c)} ${rs(v)}`).join('')}</p>
        <div class="elist">${list.map((e) => `
          <div class="erow"><div><b>${esc(e.cat)}</b> · ${rs(e.amount)}<div class="meta">${e.date} ${esc(e.desc)}</div></div>
            <button class="btn btn-ghost danger" onclick="delExpense('${e.id}')">Delete</button></div>`).join('') || '<p class="hint">No expenses yet.</p>'}</div>
      </div>
    </div>`;
}
function addExpense() {
  const amount = +$('#eamt').value;
  if (!(amount > 0)) return toast('Enter an amount');
  expenses.push({ id: uid('e'), date: $('#ed').value || dayKey(), cat: $('#ec').value, desc: $('#edesc').value.trim(), amount });
  saveExpenses(); toast('Expense added'); ownerExpenses();
}
function delExpense(id) {
  if (!confirm('Delete this expense?')) return;
  expenses = expenses.filter((e) => e.id !== id); saveExpenses(); ownerExpenses();
}

/* ================================================================
   MENU EDITOR
================================================================ */
const saveMenu = () => DB.set('menu', menu);

function ownerMenu() {
  const catOpts = (sel) => CATEGORIES.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const groups = CATEGORIES.map((c) => {
    const items = menu.filter((m) => m.cat === c.id);
    if (!items.length) return '';
    return `<h3 class="mcat">${c.icon} ${esc(c.name)}</h3>` + items.map((m) => `
      <div class="mrow ${m.available === false ? 'off' : ''}">
        <label class="thumb" title="Change photo">${photo(m)}
          <input type="file" accept="image/*" hidden onchange="setPhoto('${m.id}',this.files[0])"></label>
        <input class="input" value="${esc(m.name)}" onchange="editItem('${m.id}','name',this.value)">
        <input class="input price" type="number" min="0" value="${m.price}" onchange="editItem('${m.id}','price',+this.value)">
        <select class="input" onchange="editItem('${m.id}','cat',this.value)">${catOpts(m.cat)}</select>
        <button class="btn ${m.available === false ? 'btn-soft' : 'btn-ghost'}" onclick="editItem('${m.id}','available',${m.available === false})">
          ${m.available === false ? 'Sold out' : 'Available'}</button>
        <button class="btn btn-ghost danger" onclick="delItem('${m.id}')">✕</button>
      </div>`).join('');
  }).join('');

  $('#main').innerHTML = `
    <h2>Menu</h2>
    <p class="hint" style="margin:-8px 0 14px">Changes save instantly. Tap a photo to change it. “Sold out” hides the item from staff.
      Price changes don't affect old bills.</p>
    <form class="panel mrow add" onsubmit="event.preventDefault();addMenuItem()">
      <span class="thumb">➕</span>
      <input class="input" id="mn" placeholder="New item name">
      <input class="input price" id="mp" type="number" min="0" placeholder="₹ price">
      <select class="input" id="mc">${catOpts(CATEGORIES[0].id)}</select>
      <button class="btn btn-primary">Add item</button>
    </form>
    <div class="panel">${groups}</div>
    <button class="btn btn-ghost" style="margin-top:14px" onclick="resetMenu()">Reset menu to the default in menu.js</button>`;
}
function editItem(id, key, val) {
  const m = menu.find((x) => x.id === id);
  if (key === 'name' && !val.trim()) return ownerMenu();
  if (key === 'price' && !(val >= 0)) return ownerMenu();
  m[key] = key === 'name' ? val.trim() : val;
  saveMenu(); if (key !== 'name' && key !== 'price') ownerMenu(); else toast('Saved');
}
function addMenuItem() {
  const name = $('#mn').value.trim(), price = +$('#mp').value;
  if (!name || !(price > 0)) return toast('Enter a name and price');
  const cat = $('#mc').value;
  menu.push({ id: uid('m'), cat, name, price, emoji: CATEGORIES.find((c) => c.id === cat).icon, img: '', available: true });
  saveMenu(); toast(name + ' added'); ownerMenu();
}
function delItem(id) {
  const m = menu.find((x) => x.id === id);
  if (!confirm(`Delete "${m.name}" from the menu?`)) return;
  menu = menu.filter((x) => x.id !== id); saveMenu(); ownerMenu();
}
function resetMenu() {
  if (!confirm('Replace your edited menu with the default list from menu.js?')) return;
  menu = DEFAULT_MENU.map((m) => ({ ...m })); saveMenu(); ownerMenu(); // saveMenu also syncs to other devices
}
// shrink photo to max 400px so it fits in device storage
function setPhoto(id, file) {
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    const s = Math.min(1, 400 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = img.width * s; c.height = img.height * s;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    menu.find((x) => x.id === id).img = c.toDataURL('image/jpeg', 0.75);
    URL.revokeObjectURL(img.src);
    if (saveMenu() !== false) toast('Photo updated');
    ownerMenu();
  };
  img.src = URL.createObjectURL(file);
}

/* ================================================================
   SETTINGS + STAFF
================================================================ */
function ownerSettings() {
  const f = (id, label, val, type = 'text', extra = '') =>
    `<label class="fl">${label}<input class="input" id="${id}" type="${type}" value="${esc(val)}" ${extra}></label>`;
  const last = DB.get('lastBackup', null);
  $('#main').innerHTML = `
    <div class="two">
      <form class="panel" onsubmit="event.preventDefault();saveSettings()">
        <h3>Settings</h3>
        ${f('sName', 'Cafe name (on bills)', settings.cafeName)}
        ${f('sAddr', 'Address (on bills)', settings.address)}
        ${f('sGstin', 'GSTIN (leave blank if not registered)', settings.gstin)}
        ${f('sUpi', 'UPI ID (where customers pay)', settings.upiId, 'text', 'placeholder="name@okhdfcbank"')}
        ${f('sPayee', 'UPI payee name', settings.payeeName)}
        ${f('sGst', 'GST % (confirm with your CA)', settings.gstPct, 'number', 'min="0" max="28" step="0.5"')}
        ${f('sTables', 'Number of tables', settings.tables, 'number', 'min="1" max="40"')}
        ${f('sDisc', 'Max discount %', settings.maxDiscountPct, 'number', 'min="0" max="100"')}
        <p class="hint">🖨️ Printer settings are per device — tap the printer button in the top bar.</p>
        <button class="btn btn-primary btn-block">Save</button>
        <p class="hint">Last backup: ${last ? new Date(last).toLocaleString('en-IN') : 'never'}</p>
      </form>
      <div class="panel">
        <h3>Cloud</h3>
        ${Sync.settingsHTML()}
        <h3 style="margin-top:8px">Admin accounts <span class="hint">(owner panel)</span></h3>
        <p class="hint">Each admin signs in on the Owner tab with their own password.</p>
        <div class="elist">${admins().map((a) => `
          <div class="erow"><div><b>${esc(a.name)}</b>${a.id === S.user.id ? ' <span class="tag">you</span>' : ''}${a.pass === '1234' ? ' <span class="ktag">default password!</span>' : ''}</div>
            <div><button class="btn btn-ghost" onclick="resetAdminPass('${esc(a.id)}')">Change password</button>
            <button class="btn btn-ghost danger" onclick="delAdmin('${esc(a.id)}')">Remove</button></div></div>`).join('')}</div>
        <form onsubmit="event.preventDefault();addAdmin()" style="display:flex;flex-direction:column;gap:10px;margin-top:4px">
          <input class="input" id="aname" placeholder="Admin name">
          <input class="input" id="apass" type="password" placeholder="Password (min 4 characters)" autocomplete="new-password">
          <button class="btn btn-primary btn-block">Add admin</button>
        </form>
        <h3 style="margin-top:8px">Staff accounts</h3>
        ${staffList.some((x) => x.pass === '1234') ? '<p class="hint">Someone still uses password 1234 — remove the default Staff 101 and add your real staff.</p>' : ''}
        <div class="elist">${staffList.map((x) => `
          <div class="erow"><div><b>${esc(x.id)}</b> · ${esc(x.name)}</div>
            <div><button class="btn btn-ghost" onclick="resetStaffPass('${esc(x.id)}')">Reset password</button>
            <button class="btn btn-ghost danger" onclick="delStaff('${esc(x.id)}')">Remove</button></div></div>`).join('')}</div>
        <form onsubmit="event.preventDefault();addStaff()" style="display:flex;flex-direction:column;gap:10px;margin-top:12px">
          <input class="input" id="nid" placeholder="Staff ID number" inputmode="numeric">
          <input class="input" id="nname" placeholder="Name">
          <input class="input" id="npass" type="password" placeholder="Password (min 4 digits)" inputmode="numeric" autocomplete="new-password">
          <button class="btn btn-primary btn-block">Add staff</button>
        </form>
      </div>
    </div>`;
}

function saveSettings() {
  const upi = $('#sUpi').value.trim();
  if (!/^[\w.\-]+@[\w.\-]+$/.test(upi)) return toast('UPI ID looks wrong — it should be like name@bank');
  Object.assign(settings, {
    cafeName: $('#sName').value.trim() || 'Cafe', address: $('#sAddr').value.trim(), gstin: $('#sGstin').value.trim().toUpperCase(),
    upiId: upi, payeeName: $('#sPayee').value.trim() || 'Cafe',
    gstPct: Math.max(0, +$('#sGst').value || 0), tables: Math.min(40, Math.max(1, +$('#sTables').value || 1)),
    maxDiscountPct: Math.min(100, Math.max(0, +$('#sDisc').value || 0)),
  });
  DB.set('settings', settings); toast('Settings saved'); renderOwner();
}

/* ---------- admins (owner-panel logins) ---------- */
function saveAdmins(list) { settings.admins = list; DB.set('settings', settings); }
function adminPassOk(pass, exceptId) {
  if (pass.length < 4) { toast('Password must be at least 4 characters'); return false; }
  if (admins().some((a) => a.pass === pass && a.id !== exceptId)) { toast('Another admin already uses that password — pick a different one'); return false; }
  return true;
}
function addAdmin() {
  const name = $('#aname').value.trim(), pass = $('#apass').value.trim();
  if (!name) return toast('Enter the admin name');
  if (!adminPassOk(pass)) return;
  saveAdmins([...admins(), { id: uid('a'), name, pass }]);
  toast(name + ' added as admin'); ownerSettings();
}
function delAdmin(id) {
  const list = admins();
  if (list.length === 1) return toast('Keep at least one admin');
  const a = list.find((x) => x.id === id);
  if (!confirm(`Remove admin "${a.name}"?${id === S.user.id ? ' You will be signed out.' : ''}`)) return;
  saveAdmins(list.filter((x) => x.id !== id));
  if (id === S.user.id) return logout();
  ownerSettings();
}
function resetAdminPass(id) {
  const list = admins(), a = list.find((x) => x.id === id);
  const p = (prompt(`New password for ${a.name} (min 4 characters):`) || '').trim();
  if (!p || !adminPassOk(p, id)) return;
  saveAdmins(list.map((x) => (x.id === id ? { ...x, pass: p } : x)));
  toast('Password updated'); ownerSettings();
}

function addStaff() {
  const id = $('#nid').value.trim(), name = $('#nname').value.trim(), pass = $('#npass').value.trim();
  if (!id || !name || pass.length < 4) return toast('Fill ID, name and a password of 4+ characters');
  if (staffList.some((x) => x.id === id)) return toast('That staff ID already exists');
  staffList.push({ id, name, pass }); DB.set('staff', staffList); toast(name + ' added'); ownerSettings();
}
function delStaff(id) {
  if (staffList.length === 1) return toast('Keep at least one staff account');
  if (!confirm('Remove staff ' + id + '? Their old orders stay in the records.')) return;
  staffList = staffList.filter((x) => x.id !== id); DB.set('staff', staffList); ownerSettings();
}
function resetStaffPass(id) {
  const p = prompt('New password for staff ' + id + ' (min 4 characters):');
  if (!p) return;
  if (p.trim().length < 4) return toast('Too short');
  staffList.find((x) => x.id === id).pass = p.trim(); DB.set('staff', staffList); toast('Password updated');
}
