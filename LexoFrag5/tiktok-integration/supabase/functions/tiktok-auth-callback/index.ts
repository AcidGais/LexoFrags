// deno-lint-ignore-file no-explicit-any
// Redirect URL of the TikTok app. The shop owner authorizes once; we store the tokens.
import { adminClient, exchangeAuthCode, text, tiktok, tokenFields } from "../_shared/tiktok.ts";

Deno.serve(async (req) => {
  const code = new URL(req.url).searchParams.get("code");
  if (!code) return text("Missing ?code. Start from the app's authorization link in Partner Center.", 400);
  try {
    const t = await exchangeAuthCode(code);
    const shops = await tiktok({ access_token: t.access_token }, "GET", "/authorization/202309/shops");
    const sb = adminClient();
    let n = 0;
    for (const s of shops.shops ?? []) {
      const { error } = await sb.from("tiktok_shops").upsert({
        shop_id: String(s.id), shop_cipher: s.cipher, shop_name: s.name ?? "", region: s.region ?? "",
        ...tokenFields(t),
      });
      if (error) throw new Error(error.message);
      n++;
    }
    return text(n ? `Connected ${n} TikTok shop(s). You can close this page.` : "Authorized, but no shops were returned.");
  } catch (e) {
    console.error("auth-callback", e);
    return text(`Authorization failed: ${(e as Error).message}`, 500);
  }
});
