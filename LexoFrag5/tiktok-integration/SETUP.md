# LexoFrag x TikTok Shop — setup (separate from your main project)

Nothing here touches your LexoFrag5 files. Copy `supabase/functions/*` into your own
`supabase/functions/` folder only when you are ready.

## What each file does
| File | Direction | Purpose |
|---|---|---|
| `sql/001_tiktok_integration.sql` | — | Link columns, locked token table, stock queue + trigger, `ingest_tiktok_order()` |
| `tiktok-auth-callback` | — | Receives the shop authorization once, stores tokens |
| `tiktok-webhook` | TikTok → LexoFrag | New/changed TikTok orders become LexoFrag orders and deduct stock |
| `tiktok-push-stock` | LexoFrag → TikTok | Pushes changed stock counts to TikTok (this is the stock sync) |
| `tiktok-link-products` | one-off | Matches TikTok Seller SKU = LexoFrag SKU, finds the warehouse id |
| `tiktok-reconcile` | TikTok → LexoFrag | Every 15 min: refresh token + catch missed webhooks |

## Steps
1. **Database.** Supabase Dashboard → SQL Editor → paste `sql/001_tiktok_integration.sql` → Run. (Re-runnable.)
2. **CLI.** `npm i -g supabase` (or use npx), then `supabase login` and `supabase link --project-ref <your-ref>`.
   Copy the `supabase/functions/*` folders (including `_shared`) into your project's `supabase/functions/`.
3. **Secrets.**
   `supabase secrets set TIKTOK_APP_KEY=xxx TIKTOK_APP_SECRET=xxx SYNC_SECRET=$(openssl rand -hex 24)`
   Save the SYNC_SECRET value; the schedules need it. Never put these in front-end files or git.
4. **Deploy** (TikTok does not send a Supabase login token, so JWT check is off; each function does its own check):
   `supabase functions deploy tiktok-auth-callback --no-verify-jwt` and the same for
   `tiktok-webhook`, `tiktok-push-stock`, `tiktok-link-products`, `tiktok-reconcile`.
5. **TikTok Partner Center** (your market's portal; app type Custom): set
   Redirect URL = `https://<ref>.supabase.co/functions/v1/tiktok-auth-callback`
   Webhook URL for ORDER_STATUS_CHANGE = `https://<ref>.supabase.co/functions/v1/tiktok-webhook`
6. **Authorize.** Encik Saifuddin (shop admin) opens the app's authorization link and approves.
   The page should say "Connected 1 TikTok shop(s)". Check `tiktok_shops` has one row.
7. **Match products.** In TikTok Seller Center set each variant's *Seller SKU* to the LexoFrag code
   (e.g. `LF-10C-VAN`). Then run:
   `curl -H "x-sync-secret: <SYNC_SECRET>" https://<ref>.supabase.co/functions/v1/tiktok-link-products`
   It lists matched and unmatched SKUs. Fix unmatched ones in Seller Center and run it again.
8. **Check real stock.** The seed data uses placeholder quantities. Correct every count in the portal first.
9. **First push (optional, once):** run the commented block at the bottom of the SQL file, or just
   adjust any stock in the portal; changed SKUs are queued automatically.
10. **Schedules** (Dashboard → Integrations → Cron, job type "Supabase Edge Function", add header `x-sync-secret`):
    `tiktok-push-stock` every minute; `tiktok-reconcile` every 15 minutes.
11. **Test** on a test/dev shop or one cheap real order: the order should appear in the Orders tab with
    channel "TikTok Shop" and stock should drop; then scan-adjust a SKU and watch it change in Seller Center
    within a minute. Logs: Dashboard → Edge Functions → (function) → Logs.

## Know before you demo
- Not yet tested against the live TikTok API (no credentials here). The SQL was tested in PostgreSQL on your schema.
  Verify these against Partner Center docs or the first real payload: webhook signature check, the
  `line_items` quantity field, order status strings, the warehouse endpoint, product search response.
- LexoFrag is treated as the source of truth for stock. A TikTok order briefly lowers TikTok's count before the
  webhook arrives, so a push in that second can show the old number until the next push; it self-corrects.
- Buyer name/address can be blank when TikTok shipping hides them; the order is saved as "TikTok buyer".
- Orders flagged `needs_attention` (short stock / unknown SKU) are not shown in your UI yet.
  Query: `select order_no, attention_note from orders where needs_attention;`
- Fix your CSP (`vercel.json` / `_headers`) placeholder `YOUR-PROJECT-REF` separately; it is unrelated to this code.
