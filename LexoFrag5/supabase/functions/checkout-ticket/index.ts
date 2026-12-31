import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const { token } = await req.json().catch(() => ({}));
  const check = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: env("TURNSTILE_SECRET_KEY"), response: String(token ?? "") }),
  }).then((r) => r.json());
  if (!check.success) return reply({ error: "Security check failed." }, 403);
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  await db.from("checkout_tickets").delete().lt("created_at", new Date(Date.now() - 3600e3).toISOString());
  const { data, error } = await db.from("checkout_tickets").insert({}).select("id").single();
  return error ? reply({ error: "Please try again." }, 500) : reply({ ticket: data.id });
});
