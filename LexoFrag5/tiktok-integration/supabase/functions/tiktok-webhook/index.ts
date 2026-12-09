// deno-lint-ignore-file no-explicit-any
// Receives TikTok Shop webhooks (ORDER_STATUS_CHANGE) and writes them into LexoFrag.
import { adminClient, freshShop, syncOrder, text, verifyWebhook } from "../_shared/tiktok.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return text("LexoFrag TikTok webhook");
  const raw = await req.text(); // signature covers the RAW body: read it before parsing
  if (!(await verifyWebhook(raw, req.headers.get("authorization") ?? ""))) {
    console.error("webhook: bad signature");
    return text("Bad signature", 401);
  }
  let evt: any;
  try { evt = JSON.parse(raw); } catch { return text("Bad JSON", 400); }

  const orderId = evt?.data?.order_id;
  if (evt?.type !== 1 || !orderId) return text("ignored"); // type 1 = ORDER_STATUS_CHANGE

  try {
    const sb = adminClient();
    const shop = await freshShop(sb, String(evt.shop_id));
    if (!shop) return text("unknown shop"); // 200 so TikTok does not retry forever
    return Response.json(await syncOrder(sb, shop, String(orderId)));
  } catch (e) {
    console.error("webhook", e);
    return text("error", 500); // non-2xx makes TikTok retry
  }
});
