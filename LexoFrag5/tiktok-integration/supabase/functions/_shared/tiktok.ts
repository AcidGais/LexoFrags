// deno-lint-ignore-file no-explicit-any
// Shared TikTok Shop helpers for the LexoFrag Edge Functions.
// Secrets (set with `supabase secrets set`): TIKTOK_APP_KEY, TIKTOK_APP_SECRET, SYNC_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected automatically by Supabase.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const APP_KEY = Deno.env.get("TIKTOK_APP_KEY") ?? "";
const APP_SECRET = Deno.env.get("TIKTOK_APP_SECRET") ?? "";
const OPEN_API = "https://open-api.tiktokglobalshop.com"; // non-US markets (incl. Malaysia)
const AUTH_API = "https://auth.tiktok-shops.com";

export type Shop = {
  shop_id: string; shop_cipher: string; access_token: string; refresh_token: string;
  access_expires_at: string; warehouse_id: string | null; last_reconcile_at: string;
};

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
}

export const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

// ---------- crypto ----------
const enc = new TextEncoder();
export async function hmacHex(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Webhook check: Authorization header = HMAC-SHA256(app_secret, app_key + raw body), hex.
export async function verifyWebhook(rawBody: string, authHeader: string): Promise<boolean> {
  if (!APP_KEY || !APP_SECRET) return false;
  return safeEqual(authHeader.trim().toLowerCase(), await hmacHex(APP_SECRET, APP_KEY + rawBody));
}

// Cron-triggered functions are protected with our own shared secret header.
export function requireSyncSecret(req: Request): Response | null {
  const expected = Deno.env.get("SYNC_SECRET") ?? "";
  const got = req.headers.get("x-sync-secret") ?? "";
  return expected && safeEqual(got, expected) ? null : text("Unauthorized", 401);
}

// ---------- signed Partner API call ----------
// sign = HMAC-SHA256(secret, secret + path + sorted(query k+v, minus sign/access_token) + body + secret)
async function signRequest(path: string, params: Record<string, string>, body: string): Promise<string> {
  const keys = Object.keys(params).filter((k) => k !== "sign" && k !== "access_token").sort();
  let s = path;
  for (const k of keys) s += k + params[k];
  s += body;
  return await hmacHex(APP_SECRET, APP_SECRET + s + APP_SECRET);
}

export async function tiktok(
  shop: { access_token: string; shop_cipher?: string | null },
  method: "GET" | "POST", path: string, query: Record<string, string> = {}, body?: unknown,
): Promise<any> {
  const params: Record<string, string> = {
    app_key: APP_KEY, timestamp: String(Math.floor(Date.now() / 1000)), ...query,
  };
  if (shop.shop_cipher) params.shop_cipher = shop.shop_cipher;
  const bodyStr = body === undefined ? "" : JSON.stringify(body);
  params.sign = await signRequest(path, params, bodyStr);
  const res = await fetch(`${OPEN_API}${path}?${new URLSearchParams(params)}`, {
    method,
    headers: { "content-type": "application/json", "x-tts-access-token": shop.access_token },
    body: bodyStr || undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.code !== 0) {
    throw new Error(`TikTok ${path} -> HTTP ${res.status}, code ${json.code}: ${json.message ?? "no message"}`);
  }
  return json.data ?? {};
}

// ---------- tokens ----------
// TikTok returns *_expire_in as a unix timestamp; accept seconds-from-now too, just in case.
const toIso = (v: number) => new Date((v > 1e9 ? v * 1000 : Date.now() + v * 1000)).toISOString();

async function tokenCall(grant: Record<string, string>): Promise<any> {
  const url = `${AUTH_API}/api/v2/token/${grant.grant_type === "refresh_token" ? "refresh" : "get"}?` +
    new URLSearchParams({ app_key: APP_KEY, app_secret: APP_SECRET, ...grant });
  const json = await (await fetch(url)).json().catch(() => ({}));
  if (json.code !== 0) throw new Error(`TikTok auth failed: code ${json.code}: ${json.message ?? ""}`);
  return json.data;
}
export const exchangeAuthCode = (code: string) => tokenCall({ auth_code: code, grant_type: "authorized_code" });
export const tokenFields = (t: any) => ({
  access_token: t.access_token, refresh_token: t.refresh_token,
  access_expires_at: toIso(Number(t.access_token_expire_in)),
  refresh_expires_at: t.refresh_token_expire_in ? toIso(Number(t.refresh_token_expire_in)) : null,
  updated_at: new Date().toISOString(),
});

// Load a shop (a given id, or the first one) and refresh its token if it expires within 24 h.
export async function freshShop(sb: SupabaseClient, shopId?: string): Promise<Shop | null> {
  let q = sb.from("tiktok_shops").select("*");
  q = shopId ? q.eq("shop_id", shopId) : q.order("updated_at", { ascending: false }).limit(1);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const shop = data?.[0] as Shop | undefined;
  if (!shop) return null;
  if (new Date(shop.access_expires_at).getTime() - Date.now() > 24 * 3600 * 1000) return shop;
  const t = await tokenCall({ refresh_token: shop.refresh_token, grant_type: "refresh_token" });
  const fields = tokenFields(t);
  const { error: e2 } = await sb.from("tiktok_shops").update(fields).eq("shop_id", shop.shop_id);
  if (e2) throw new Error(e2.message);
  return { ...shop, ...fields } as Shop;
}

// ---------- order -> LexoFrag ----------
export async function syncOrder(sb: SupabaseClient, shop: Shop, orderId: string): Promise<any> {
  const data = await tiktok(shop, "GET", "/order/202309/orders", { ids: orderId });
  const o = data.orders?.[0];
  if (!o) throw new Error(`TikTok order ${orderId} not found`);

  // line_items may list one entry per unit: count them per seller SKU.
  const bySku = new Map<string, { qty: number; price: number }>();
  let total = 0;
  for (const li of o.line_items ?? []) {
    const sku = String(li.seller_sku ?? "").trim().toUpperCase();
    const qty = Number(li.quantity ?? 1) || 1;
    const price = Number(li.sale_price ?? 0) || 0;
    total += price * qty;
    const cur = bySku.get(sku) ?? { qty: 0, price };
    cur.qty += qty;
    bySku.set(sku, cur);
  }
  const rcp = o.recipient_address ?? {}; // may be empty when TikTok shipping hides buyer data
  const { data: res, error } = await sb.rpc("ingest_tiktok_order", {
    p_external_id: String(o.id), p_status: String(o.status ?? ""),
    p_name: rcp.name ?? "", p_phone: rcp.phone_number ?? "", p_address: rcp.full_address ?? "",
    p_note: o.buyer_message ?? "", p_total: total,
    p_items: [...bySku].map(([sku, v]) => ({ sku, qty: v.qty, price: v.price })),
  });
  if (error) throw new Error(error.message);
  return res;
}
