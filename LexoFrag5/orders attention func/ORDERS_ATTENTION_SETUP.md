# "Needs attention" on the Orders page — setup

Adds an amber note to any order the TikTok sync could not fully fulfil (stock short / unknown SKU),
a summary bar, a "Show only these" filter and a "Mark resolved" button.
No existing file is rewritten: you add one new JS file and one `<script>` line.
Your `orders` API call already uses `select("*")`, so `supabase-api.js` needs no change.

## Files
- `js/orders-attention.js`          the add-on (loads after orders.js, wraps renderOrders())
- `002_resolve_order_attention.sql` OPTIONAL, enables the "Mark resolved" button

## Steps
1. **Database.** Make sure `sql/001_tiktok_integration.sql` has been run (it creates the `needs_attention` and
   `attention_note` columns). For the "Mark resolved" button also run `002_resolve_order_attention.sql`
   in Supabase SQL Editor. Skip 002 and everything works except that button (it will report an error if clicked).
2. **Copy the file:** put `js/orders-attention.js` into `LexoFrag5/js/`.
3. **Add one line to `LexoFrag5/orders.html`**, directly after the existing orders.js line (near the bottom):
   ```html
   <script src="js/orders.js"></script>
   <script src="js/orders-attention.js"></script>
   ```
4. **Offline cache (optional but recommended).** In `LexoFrag5/sw.js` add `"./js/orders-attention.js"` to the
   `SHELL` list and change `CACHE` from `"lexofrag-shell-v4"` to `"lexofrag-shell-v5"` so installed copies update.
5. **Deploy**, then hard-refresh the Orders page (Ctrl+Shift+R; on a phone PWA, close and reopen it).

## Test it without waiting for a real TikTok order
In Supabase SQL Editor:
```sql
insert into public.orders(customer_name, channel, status, staff, external_order_id, needs_attention, attention_note)
values ('Test buyer', 'TikTok Shop', 'New', 'TikTok Sync', 'TEST-ATTN-1', true, 'Short LF-10C-VAN: needed 30, had 17.');
```
Open Orders (Owner or Admin login): you should see the summary bar, the amber note on that order,
and "Mark resolved" working. Remove the test row afterwards:
```sql
delete from public.orders where external_order_id = 'TEST-ATTN-1';
```

## Behaviour notes
- Cancelled orders are never flagged. The flag only shows for orders loaded from the server (not demo/offline data).
- "Mark resolved" clears the flag but keeps the note in the database as history.
- Any active staff (Owner or Admin) can resolve; to make it Owner-only, change `is_staff()` to `is_owner()` in 002.
- Styling uses the same Tailwind CDN as the rest of the page; no new CSS file and no inline scripts (works with your CSP).
