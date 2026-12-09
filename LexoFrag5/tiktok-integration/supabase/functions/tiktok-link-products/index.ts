// deno-lint-ignore-file no-explicit-any
// One-off (re-runnable): matches TikTok "Seller SKU" to LexoFrag SKU codes and stores the IDs.
// Also finds the sales warehouse id. It does NOT push any stock.
import { adminClient, freshShop, requireSyncSecret, text, tiktok } from "../_shared/tiktok.ts";

Deno.serve(async (req) => {
  const denied = requireSyncSecret(req);
  if (denied) return denied;
  try {
    const sb = adminClient();
    const shop = await freshShop(sb);
    if (!shop) return text("No TikTok shop connected yet", 409);
    const out: string[] = [];

    if (!shop.warehouse_id) {
      try {
        const w = await tiktok(shop, "GET", "/logistics/202309/warehouses");
        const list: any[] = w.warehouses ?? [];
        const pick = list.find((x) => x.type === "SALES_WAREHOUSE") ?? list.find((x) => x.is_default) ?? list[0];
        if (pick) {
          await sb.from("tiktok_shops").update({ warehouse_id: String(pick.id) }).eq("shop_id", shop.shop_id);
          out.push(`warehouse_id set to ${pick.id}`);
        } else out.push("No warehouse returned: set tiktok_shops.warehouse_id by hand.");
      } catch (e) {
        out.push(`Warehouse lookup failed (${(e as Error).message}). Set tiktok_shops.warehouse_id by hand.`);
      }
    }

    const found = new Map<string, { pid: string; skuId: string }>();
    let pageToken = "";
    do {
      const q: Record<string, string> = { page_size: "50" };
      if (pageToken) q.page_token = pageToken;
      const page = await tiktok(shop, "POST", "/product/202309/products/search", q, { status: "ACTIVATE" });
      for (const p of page.products ?? []) {
        let skus: any[] = p.skus ?? [];
        if (!skus.length || skus[0].seller_sku === undefined) {
          skus = (await tiktok(shop, "GET", `/product/202309/products/${p.id}`)).skus ?? [];
        }
        for (const s of skus) {
          const code = String(s.seller_sku ?? "").trim().toUpperCase();
          if (code) found.set(code, { pid: String(p.id), skuId: String(s.id) });
        }
      }
      pageToken = page.next_page_token ?? "";
    } while (pageToken);

    const { data: prods, error } = await sb.from("products").select("sku");
    if (error) throw new Error(error.message);
    const matched: string[] = [], missing: string[] = [];
    for (const p of prods ?? []) {
      const m = found.get(p.sku);
      if (!m) { missing.push(p.sku); continue; }
      await sb.from("products").update({ tiktok_product_id: m.pid, tiktok_sku_id: m.skuId }).eq("sku", p.sku);
      matched.push(p.sku);
    }
    out.push(`Matched ${matched.length}: ${matched.join(", ") || "-"}`);
    out.push(`No TikTok Seller SKU found for ${missing.length}: ${missing.join(", ") || "-"}`);
    return text(out.join("\n"));
  } catch (e) {
    console.error("link-products", e);
    return text(`error: ${(e as Error).message}`, 500);
  }
});
