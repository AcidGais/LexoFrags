# LexoFrag — Cloudflare Pages + Supabase

## Architecture
- Cloudflare Pages serves the static HTML/CSS/JavaScript site.
- Supabase is the sole source of truth for products, inventory, orders, authentication and audit records.
- Supabase Edge Functions are used for server-side integrations such as TikTok.
- The archived PHP/MySQL/Vercel files are historical references only and are not part of the active deployment.

## Cloudflare Pages settings
- Framework preset: None
- Build command: leave blank (static site)
- Build output directory: `/` (the repository root containing `index.html`)
- Root directory: `LexoFrag5` if the repository contains this folder; otherwise `/`.
- Ensure `_headers` is deployed from the same output directory as `index.html`.

## Supabase configuration
The frontend uses the project URL and publishable key in `js/supabase-api.js`. A publishable/anon key may be present in browser code; never place a Supabase secret or service-role key in this file or any `NEXT_PUBLIC_`/browser variable.

Before production use, verify in the Supabase dashboard: `public_catalog`, `ping`, `me`, `save_stock`, `add_product`, `create_order`, `place_public_order`, and `set_order_status` RPCs exist; required tables are exposed to the Data API; RLS is enabled and policies are appropriate. This project archive cannot prove the state of the live database.

## Database safety
- `lexofrag_supabase.sql` is retained as the canonical baseline/reference schema.
- Do not rerun it blindly against the existing production database: it is not a migration-safe incremental update.
- Back up the database before applying any SQL. Compare the live schema with the baseline first, then create small, reviewed migrations.
- Files under `archive/` are not active application code.

## Important behavior change
The application no longer pretends to create orders or change inventory in browser localStorage when Supabase is unavailable. Checkout, stock changes, SKU creation and order status updates fail closed and show an error instead. The shopping bag may still be stored locally as a convenience; it is not an order record.

## Smoke test after deployment
1. Open the site and inspect DevTools → Console and Network.
2. Confirm requests to `https://ladojhramnsocgcerksv.supabase.co` are not blocked by CSP.
3. Confirm the public catalogue loads from `public_catalog`.
4. Sign in with an existing Ops account; verify `me` and `state` requests.
5. Test a stock update with a harmless test SKU/value, then verify it in Supabase.
6. Place a low-value test order and verify exactly one order and its order items exist.
7. Confirm an offline/network failure does not show a successful order confirmation.
8. Test on mobile and clear/reload the PWA cache if an older version remains.
