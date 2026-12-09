// Safety net, run every ~15 min: refreshes tokens and re-syncs recently updated TikTok orders,
// so a webhook TikTok gave up retrying is not lost.
import { adminClient, freshShop, requireSyncSecret, syncOrder, text, tiktok } from "../_shared/tiktok.ts";

const MAX_ORDERS_PER_RUN = 100;

Deno.serve(async (req) => {
  const denied = requireSyncSecret(req);
  if (denied) return denied;
  const sb = adminClient();
  const { data: shops, error } = await sb.from("tiktok_shops").select("shop_id,last_reconcile_at");
  if (error) return text(error.message, 500);

  const report: string[] = [];
  for (const s of shops ?? []) {
    try {
      const shop = await freshShop(sb, s.shop_id); // also refreshes the token when it is close to expiry
      if (!shop) continue;
      const since = Math.floor(new Date(s.last_reconcile_at).getTime() / 1000) - 300; // 5 min overlap
      const until = Math.floor(Date.now() / 1000);
      let checkpoint = until, n = 0, pageToken = "", capped = false;
      do {
        const q: Record<string, string> = { page_size: "50", sort_field: "update_time", sort_order: "ASC" };
        if (pageToken) q.page_token = pageToken;
        const page = await tiktok(shop, "POST", "/order/202309/orders/search", q, {
          update_time_ge: since, update_time_lt: until,
        });
        for (const o of page.orders ?? []) {
          await syncOrder(sb, shop, String(o.id));
          n++;
          if (n >= MAX_ORDERS_PER_RUN) { checkpoint = Number(o.update_time) || since; capped = true; break; }
        }
        pageToken = capped ? "" : (page.next_page_token ?? "");
      } while (pageToken);
      await sb.from("tiktok_shops").update({ last_reconcile_at: new Date(checkpoint * 1000).toISOString() })
        .eq("shop_id", s.shop_id);
      report.push(`${s.shop_id}: ${n} order(s) checked${capped ? " (capped, will continue next run)" : ""}`);
    } catch (e) {
      console.error("reconcile", e);
      report.push(`${s.shop_id}: FAILED ${(e as Error).message}`);
    }
  }
  return text(report.join("\n") || "no shops connected");
});
