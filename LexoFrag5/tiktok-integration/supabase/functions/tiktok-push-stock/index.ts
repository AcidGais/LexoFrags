// LexoFrag -> TikTok: drains tiktok_stock_queue and pushes current stock. Run it every minute.
import { adminClient, freshShop, requireSyncSecret, text, tiktok } from "../_shared/tiktok.ts";

Deno.serve(async (req) => {
  const denied = requireSyncSecret(req);
  if (denied) return denied;
  try {
    const sb = adminClient();
    const readAt = new Date().toISOString();
    const { data: queue, error } = await sb.from("tiktok_stock_queue").select("sku").lte("queued_at", readAt).limit(200);
    if (error) throw new Error(error.message);
    if (!queue?.length) return text("nothing to push");

    const shop = await freshShop(sb);
    if (!shop) return text("No TikTok shop connected yet", 409);
    if (!shop.warehouse_id) return text("No warehouse_id yet: run tiktok-link-products first", 409);

    const skus = queue.map((q) => q.sku);
    const { data: prods, error: e2 } = await sb.from("products")
      .select("sku,stock,tiktok_product_id,tiktok_sku_id").in("sku", skus).not("tiktok_sku_id", "is", null);
    if (e2) throw new Error(e2.message);

    // one TikTok call per TikTok product (a product can hold several SKUs)
    const byProduct = new Map<string, { sku: string; skuId: string; qty: number }[]>();
    for (const p of prods ?? []) {
      const list = byProduct.get(p.tiktok_product_id) ?? [];
      list.push({ sku: p.sku, skuId: p.tiktok_sku_id, qty: Math.max(0, p.stock) });
      byProduct.set(p.tiktok_product_id, list);
    }
    const report: string[] = [];
    for (const [pid, items] of byProduct) {
      const names = items.map((i) => i.sku);
      try {
        await tiktok(shop, "POST", `/product/202309/products/${pid}/inventory/update`, {}, {
          skus: items.map((i) => ({ id: i.skuId, inventory: [{ warehouse_id: shop.warehouse_id, quantity: i.qty }] })),
        });
        // only delete rows that were not re-queued while we were pushing
        await sb.from("tiktok_stock_queue").delete().in("sku", names).lte("queued_at", readAt);
        report.push(`OK   ${names.join(", ")}`);
      } catch (e) {
        await sb.from("tiktok_stock_queue").update({ last_error: (e as Error).message.slice(0, 300) }).in("sku", names);
        report.push(`FAIL ${names.join(", ")}: ${(e as Error).message}`);
      }
    }
    // queued SKUs that are no longer mapped to TikTok: drop them
    const mapped = new Set((prods ?? []).map((p) => p.sku));
    const orphans = skus.filter((s) => !mapped.has(s));
    if (orphans.length) await sb.from("tiktok_stock_queue").delete().in("sku", orphans);
    return text(report.join("\n") || "nothing mapped");
  } catch (e) {
    console.error("push-stock", e);
    return text(`error: ${(e as Error).message}`, 500);
  }
});
