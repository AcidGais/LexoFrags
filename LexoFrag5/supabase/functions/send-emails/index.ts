import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rm = (v: unknown) => `RM ${Number(v).toFixed(2)}`;

const COPY: Record<string, [string, string]> = {
  order_received: ["We received your order", "Thank you. We will confirm your payment and prepare your order."],
  paid: ["Payment confirmed", "We have received your payment."],
  packed: ["Your order is packed", "It will be shipped soon."],
  shipped: ["Your order is on the way", "Your parcel has been shipped."],
  delivered: ["Your order was delivered", "We hope you enjoy it."],
  cancelled: ["Your order was cancelled", "If you have already paid, we will contact you about a refund."],
  staff_new_order: ["New order", "A checkout has been made."],
  email_failed: ["Customer email failed", "An email for this order could not be sent. Please contact the customer."],
};

async function render(kind: string, orderId: number) {
  const { data: o, error } = await db.from("orders")
    .select("*, order_items(qty, unit_price, products(name))").eq("id", orderId).single();
  if (error) throw new Error(error.message);
  const [title, line] = COPY[kind];
  const staff = kind === "staff_new_order" || kind === "email_failed";
  const items = o.order_items.map((i: any) =>
    `<li>${esc(i.products?.name)} × ${i.qty}: ${rm(i.unit_price * i.qty)}</li>`).join("");
  const tracking = kind === "shipped" && o.tracking_no
    ? `<p>${esc(o.carrier || "J&T")} tracking number: <b>${esc(o.tracking_no)}</b></p>` : "";
  const contact = staff
    ? `<p>${[o.customer_name, o.phone, o.email, o.address].filter(Boolean).map(esc).join("<br>")}</p>` : "";
  return {
    subject: `${title} (${o.order_no})`,
    html: `<h2>${title}</h2><p>${staff ? "" : `Hi ${esc(o.customer_name)}, `}${line}</p>${tracking}` +
      `<ul>${items}</ul><p><b>Total: ${rm(o.total)}</b></p>${contact}<p>LexoFrag</p>`,
  };
}

Deno.serve(async (req) => {
  if (!env("CRON_SECRET") || req.headers.get("x-cron-secret") !== env("CRON_SECRET")) {
    return new Response("Forbidden", { status: 403 });
  }
  const { data: jobs, error } = await db.rpc("claim_emails");
  if (error) return new Response(error.message, { status: 500 });
  for (const job of jobs ?? []) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env("RESEND_API_KEY")}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `outbox-${job.id}`,
        },
        body: JSON.stringify({ from: env("EMAIL_FROM"), to: [job.recipient], ...await render(job.kind, job.order_id) }),
      });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      await db.from("email_outbox").update({ status: "sent", last_error: null }).eq("id", job.id);
    } catch (e) {
      const failed = job.attempts >= 5;
      await db.from("email_outbox")
        .update({ status: failed ? "failed" : "pending", last_error: String(e).slice(0, 500) }).eq("id", job.id);
      if (failed && job.kind !== "email_failed") {
        const { data: staff } = await db.rpc("staff_emails");
        for (const to of staff ?? []) {
          await db.rpc("queue_email", { p_order: job.order_id, p_kind: "email_failed", p_to: to });
        }
      }
    }
    await new Promise((r) => setTimeout(r, 600)); // stay under the provider's rate limit
  }
  return new Response("ok");
});
