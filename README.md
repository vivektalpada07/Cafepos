# Cafe POS — Staff side + Owner panel

## Run it on your laptop
    cd cafe-pos
    python -m http.server 8000      # then open http://localhost:8000
(Double-clicking index.html also works, but offline mode/"install" only work over http/https.)

## Put it on the tablet (free)
1. Drag the `cafe-pos` folder onto https://app.netlify.com/drop (or push it to GitHub Pages).
2. Open the link on the tablet in Chrome, then use menu > "Add to Home screen" / "Install app".
3. It now opens full-screen like an app and keeps working if Wi-Fi drops.

## Logins (change both in Owner > Settings on day one)
- Staff: ID `101`, password `1234`
- Owner: password `1234`

## Owner panel
- Dashboard: sales, discounts, tax, cash vs UPI, expenses, operating result, charts, top items
- Orders: search/filter, reprint, Refund (paid bills) / Cancel (open bills), with a reason
- Expenses: add and delete daily costs
- Menu: edit name/price/category, upload photos, mark Sold out, add/delete items
- Settings: cafe details, UPI ID, GST %, tables, max discount, KOT printing, passwords, staff accounts
- Backup: Sales CSV (Excel), full JSON backup, restore

## Customise
- Menu: edit it in Owner > Menu (the default list lives in `js/menu.js`)
- Logo: save as `images/logo.png`. Login background: `images/bg.jpg`
- After changing files on the live site, bump `CACHE = 'cafe-pos-v1'` in `sw.js` to v2, v3, etc.

## Important
Data is saved in the browser on ONE device. Don't "clear browsing data" on the tablet.
Take a Full backup (JSON) every week and keep it somewhere safe.
Passwords are only a light lock for staff, not bank-level security.
