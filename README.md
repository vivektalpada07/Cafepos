# Cafe POS — Staff side + Owner panel

## Run it on your laptop
    cd cafe-pos
    python -m http.server 8000      # then open http://localhost:8000
(Double-clicking index.html also works, but offline mode/"install" only work over http/https.)

## Put it on the tablet (free)
1. Drag the `cafe-pos` folder onto https://app.netlify.com/drop (or push it to GitHub Pages).
2. Open the link on the tablet in Chrome, then use menu > "Add to Home screen" / "Install app".
3. It now opens full-screen like an app and keeps working if Wi-Fi drops.

## Logins (change these in Owner > Settings on day one)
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
Each device keeps its data in the browser's IndexedDB (fast, large; see `js/store.js`) and,
with cloud sync on, in Supabase. Don't "clear browsing data" on a tablet that isn't synced.
Take a Full backup (JSON) every week and keep it somewhere safe.
Passwords are only a light lock for staff, not bank-level security.

## Cloud sync with Supabase (share data between devices)
1. supabase.com → New project (region: Mumbai). Save the database password somewhere safe.
2. SQL Editor → New query → paste all of `supabase-setup.sql` → Run.
3. Authentication → Users → Add user → create ONE cafe login (email + password). Tick "Auto confirm".
4. Authentication → Sign In / Providers → turn OFF "Allow new users to sign up" (important: stops strangers making accounts).
5. Project Settings → API → copy the Project URL and the anon/publishable key into `js/config.js`.
   Never put the service_role / secret key in the code.
6. git add . → git commit -m "Connect Supabase" → git push
7. First time on each device, the login page asks the OWNER for the cafe email + password (once).
   After that it's the normal Staff / Owner login. Each device gets a letter automatically (A, B, C…),
   so bills are numbered A-1, B-1… and two devices never clash.
   The FIRST device to sign in uploads its data — sign in on the main laptop first.

The top bar shows ☁️ Synced / ⏳ Uploading / ⚠️ Offline. Orders still work offline and upload later.
Each device keeps the last ~120 days of orders; the cloud keeps everything.

## Daily-use features
- **Choices pop-up**: Healthy Meals ask for protein (+ grain for bowls); Open Toasts ask sourdough/focaccia.
  Edit the choices in `ITEM_OPTIONS` at the bottom of `js/menu.js`.
- **Kitchen screen**: put a tablet in the kitchen, sign in as staff, tap **Kitchen**. New orders appear live
  with a beep and a timer (red after 15 min). Cook taps **Ready** → the counter gets a "ready to serve" alert.
- **Split payment**: part cash, part UPI (QR shows the UPI part).
- **Takeaway customer name** to call out when ready.
- **Owner → Dashboard → Print today's summary**: end-of-day report for the receipt printer (cash in drawer, UPI, GST, top items).

## Supabase keep-alive
`.github/workflows/keep-supabase-awake.yml` pings Supabase every 3 days so the free project doesn't pause.
Check it under GitHub → Actions. Run it by hand there with "Run workflow".

## Admins
Owner → Settings → **Admin accounts**: add as many admins as you need (name + their own password).
Each admin signs in on the **Owner** tab with just their password.

## Dine-in without table numbers
Type the **customer name** instead of (or as well as) picking a table. Tap a selected table again to un-select it.
Name-only orders show under **Tables → Seated by name**.

## Bluetooth receipt printer (58mm "Mobile Printer")
Tap **🖨️** in the top bar (settings are per device):
- **Bluetooth** — Chrome on Android / Windows: turn printer on → Connect printer → pick it.
- **RawBT app** — Android: install "RawBT" from Play Store, pair the printer in Android Bluetooth settings,
  pick it inside RawBT once. Most reliable for cheap printers.
- **Print dialog** — any printer with a driver.
Tick "Print KOT automatically" (kitchen slip on send/pay) and "Print bill automatically" (after payment).
Use **Test print** to check. Reprint bill/KOT any time from **My orders**.

## Storage & speed (Dec 2026 update)
- Data lives in IndexedDB, not localStorage (which was ~5 MB and froze the screen).
- Saving a bill writes only that bill (~2 ms with 3,000 bills + menu photos).
- Bill ids are unique per device (old clock-only ids could clash on two tablets).
- A tiny journal keeps bills saved in the last instant before the app closed.
- First start after updating copies the old data across automatically.
