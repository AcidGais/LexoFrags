# LexoFrag auth update: customer accounts + invite-only staff

## What changed

| Area | Before | Now |
|---|---|---|
| Who can sign up | nobody (accounts made by hand) | **customers only**, on `signup.html`. Staff are **invited by an Owner** |
| Sign-in | staff only, goes to the dashboard | one page for everyone, **everyone lands on the homepage** |
| After sign-up | n/a | goes to `login.html` with a "check your email" notice |
| Customers | no accounts | account page with details and order history; checkout orders are linked to the account |
| Admin/Owner | had to know the dashboard URL | **Dashboard** button in the header and menu; Owners also get **Staff** |
| Forgot password | none | `forgot-password.html` and `reset-password.html` (also used by staff invites) |

Every file keeps your existing project layout (`js/` folder, pages in the root).

## Deploy in this order

1. **Database.** Supabase, SQL Editor: run `sql/01_customers_and_staff_migration.sql` once, then `sql/02_shipping_and_sales.sql` once (in that order). It only adds things; your data and existing staff are untouched.
2. **Edge Function** (the only way staff accounts get created):
   ```
   supabase functions deploy invite-staff
   supabase secrets set SITE_URL=https://YOUR-DOMAIN
   ```
3. **Supabase dashboard settings** (Authentication):
   - Sign In / Providers, Email: **Confirm email ON**, **Allow new users to sign up ON** (customers need it; staff are protected by the database, see below), **minimum password length 10**.
   - URL Configuration: **Site URL** = your domain. **Redirect URLs**: `https://YOUR-DOMAIN/login.html` and `https://YOUR-DOMAIN/reset-password.html`.
   - SMTP: set up **custom SMTP** (Resend, Brevo, etc.). The built-in sender allows only a few emails per hour, so confirmation and reset emails will fail in real use.
   - Email templates: replace the **Reset password** and **Invite user** links so mail scanners can't use up the one-time link:
     - Reset password: `{{ .SiteURL }}/reset-password.html?token_hash={{ .TokenHash }}&type=recovery`
     - Invite user: `{{ .SiteURL }}/reset-password.html?token_hash={{ .TokenHash }}&type=invite`
     - Confirm signup: keep the default.
     (The reset page also accepts Supabase's default links, so nothing breaks if you skip this, but links can then fail when a mail app pre-opens them.)
4. **Upload the site files** (everything except `sql/` and `supabase/`). Deploy `sw.js` together with the new pages: it pre-caches them, so uploading it alone will fail to install.
5. **Orders page:** `orders.html` is now included in the zip (it also has the "taking longer than expected" fallback), so there is nothing to edit by hand.

## Why open sign-up can't create staff

- Staff = a row in `profiles`. Only the `invite-staff` function (service key, Owner-checked) inserts one. Sign-up never does.
- Customers get a row in `customers` instead. Every table policy and write function checks `is_staff()` / `is_owner()`, so a customer can read none of your inventory, orders or audit data. This was tested.
- Role is never read from user-editable sign-up data.

## Behaviour notes

- **Guest checkout still works.** A signed-in customer's order is linked to their account automatically and their saved cart is emptied. Past guest orders are not linked.
- **"Keep me signed in"** (ticked by default). Untick it on shared storeroom devices: the session then ends with the tab.
- **Sign out** only ends this device's session (it used to end every device).
- **Going offline never signs anyone out.** Protected pages show an "offline" screen with Try again.
- **Dashboard:** the red "Barcode '10CE-VI' is not registered" message on every login is fixed (it picked a SKU that no longer exists).
- Optional bot protection: set `TURNSTILE_SITE_KEY` in `js/auth-ui.js`, turn on CAPTCHA in Supabase, and add the CSP lines noted at the bottom of `_headers`.

## Saved cart and checkout pre-fill (`js/cart-sync.js`)

Loaded after `store.js` on `index.html` and `shop.html` (already added). For signed-in **customers only**:
- Their saved cart is restored when a storefront page opens, merged with whatever is already in the bag (the larger quantity wins), limited to current stock. Sold-out or removed products are dropped.
- Every bag change is saved to their account (SKU and quantity only; prices always come from the database).
- The delivery form is pre-filled with their saved name, phone and address, and filled in again after an order resets it.
- If the saved cart can't be loaded, nothing is saved over it. Guests and staff are unaffected.

**Heads-up about `SHARED_DEVICE_MODE = true` in `common.js`:** with it on, the storefront bag is never kept in the browser, so a *guest's* bag empties each time they open another page (home to shop, for example). Signed-in customers are not affected, because their cart comes back from their account. If that matters for guests, set it to `false` (storeroom devices then keep inventory data in the browser) or ask me to make the flag apply to the Ops pages only.

## Shipping with J&T and the sales graph (phase 1)

**Orders page** (`orders.html`, `js/orders.js`, new `js/shipping.js`)
- **Copy for J&T** on every Packed order: copies one line (name, phone as 0123456789, address with postcode) for J&T's *Smart Input* box, then you press Autofill. Small buttons also copy name, phone, address, postcode, item value and weight one by one. Your own sender address needs no copying: save it once in J&T's Address Book.
- **Copy J&T batch:** copies every ready Packed order, one per line, oldest first, up to 10 (J&T's batch form takes 10 receivers). Orders with no postcode are skipped and counted in the message. **Try it once:** I couldn't test pasting several lines into J&T's batch form, so if it only accepts one line at a time, use "Copy for J&T" per order.
- **Tracking number box:** after booking on J&T, paste the number and press **Mark Shipped**. That records the carrier (J&T), the number and the shipped date. The old one-click "Mark Shipped" is gone for this reason; the database now also refuses Shipped without a tracking number, and refuses the same number on two orders.
- **Needs a postcode:** New or Packed orders whose address has no 5-digit postcode show a yellow box where you type it in; "Copy" stays off until it's there.
- **Pick list:** shows everything in New orders added up per product, sorted by rack, with a Copy button.
- Everything else on the page (capture order, filters, Mark Packed, Cancel and restock, stats) is unchanged.

**Sales page** (`sales.html`, `js/sales.js`), Owners only, new **Sales** tab
- Day / Week / Month toggle (last 30 days, 12 weeks, 12 months), and a Sales / Orders switch. Hover or tap a bar for its numbers; "View as table" lists them.
- Summary cards for the range, each compared with the previous range of the same length.
- Cancelled orders are not counted. Times are Malaysian time and weeks start on Monday.
- **Sales here exclude the SULAM donation** (shown separately underneath). The existing "Sales Value" card on the Orders page includes it, so the two numbers will differ by the donations. I left that card alone.
- Owner-only by default. To let Admins see it, change `role: "owner"` to `role: "staff"` in `js/sales.js` and `is_owner()` to `is_staff()` in `sales_series` (migration 02).

**Checkout** now has its own postcode field (5 digits, required). The postcode is joined onto the address text, so existing orders and your database columns are unchanged. Customers' saved address pre-fills into the two fields.

**Set these before relying on it** (top of `js/shipping.js`)
- `SHIP_WEIGHT_KG` holds **placeholder** weights per bottle (10ml = 0.10 kg, 50ml = 0.25 kg). Weigh a packed bottle of each size and put in the real numbers.
- `SHIP_ITEM_NAME` is the item name to declare ("Car Air Freshener"). In J&T's batch form you can enter it once with *Batch edit item*.
- The carrier is fixed to J&T in the screen. The database already accepts "Pos Laju" too, for later.

## Other notes

- `index.html`, `shop.html` and `about.html` need no other edits: the header and menu fill in Sign in / Account / Dashboard automatically.
- Some storefront text still says 18 scents (menu, home page, shop filter) while your catalogue has 14. That is content, so I left it alone.
- The Content-Security-Policy still allows inline scripts (the pages use inline `onclick` handlers). Tightening it is a separate refactor.

## How it was tested

- SQL: run against a local PostgreSQL with your original schema and a stand-in for Supabase's `auth` schema. Both migrations were applied in order. Checked: role lookup, customers cannot read staff data or call staff functions, anonymous users are denied the new functions, cart cleaning, order linking and history isolation, guest checkout, the Owner safeguards, shipping rules (tracking required, no duplicates, Packed only), postcode fix, and the sales series (zero-filled days, cancelled and donations excluded, Owner only).
- Front end: 116 automated checks (including cart sync against the real `store.js`, and the new shipping, pick list, sales and checkout-postcode features against the real `orders.js`) with a simulated Supabase client (sign-in for each role, error messages, sign-up rules, forgot/reset/invite flows, page guards, offline, header per role, escaping of customer text).
- **Not tested:** a real Supabase project, real emails, the Edge Function (reviewed, not run), and pasting into the live J&T website (I can't reach it; the line format follows the example in your screenshot). Please try these once after deploying: sign up, confirm, sign in, forgot password, invite a test admin.
