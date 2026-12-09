/* =============================================================================
   LexoFrag — Supabase backend adapter (replaces api.php).
   Keeps the same api(action, payload) contract, so pages barely change.
   Security lives in the database (RLS + SECURITY DEFINER functions), not here.
   ============================================================================= */
const SUPABASE_URL = "https://ladojhramnsocgcerksv.supabase.co";
// Use Supabase's newer publishable key ("sb_publishable_...") or legacy anon key.
// NEVER put a secret ("sb_secret_...") or service_role key in client-side code.
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_S_49BO2M2ZNUCaHMehoodg_PeFrWOSO";

const sb = (typeof supabase !== "undefined")
  ? supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true }
    })
  : null;

const _ok = ({ data, error }) => { if (error) throw new Error(error.message || "Request failed"); return data; };
const _fmt = (iso, o) => new Date(iso).toLocaleString([], o);

async function api(action, p = {}) {
  if (!sb) throw new Error("Backend unavailable");
  switch (action) {
    case "ping": _ok(await sb.rpc("ping")); return { ok: true };

    case "login": {
      const { error } = await sb.auth.signInWithPassword({
        email: String(p.email || "").trim().toLowerCase(),
        password: p.password
      });
      if (error) throw new Error("Invalid email or password.");
      const user = _ok(await sb.rpc("me"));
      if (!user) { await sb.auth.signOut(); throw new Error("This account has no access to LexoFrag Ops."); }
      return { user };
    }
    case "logout": await sb.auth.signOut(); return {};
    case "me": {
      // Verify live JWT + active profile state with Supabase Auth rather than trusting cached storage
      const { data: { user: authUser }, error } = await sb.auth.getUser();
      if (error || !authUser) return { user: null };
      const profile = _ok(await sb.rpc("me"));
      if (!profile) {
        await sb.auth.signOut();
        return { user: null };
      }
      return { user: profile };
    }

    case "public_catalog": return { products: _ok(await sb.rpc("public_catalog")) };

    case "state": {
      const [prod, aud] = await Promise.all([
        sb.from("products").select("*").eq("active", true).order("sku"),
        sb.from("stock_audit").select("*").order("created_at", { ascending: false }).limit(50)
      ]);
      return {
        products: _ok(prod),
        audit: _ok(aud).map(a => ({ ...a, time_label: _fmt(a.created_at, { hour: "2-digit", minute: "2-digit" }) }))
      };
    }
    case "lookup": {
      const r = await sb.from("products").select("*").eq("sku", String(p.code || "").trim().toUpperCase()).eq("active", true).maybeSingle();
      return { product: _ok(r) };
    }
    case "save": _ok(await sb.rpc("save_stock", { p_sku: String(p.sku || "").trim().toUpperCase(), p_new_stock: p.new_stock })); return {};
    case "add":
      _ok(await sb.rpc("add_product", {
        p_sku: p.code, p_name: p.name, p_rack: p.rack, p_stock: p.stock, p_line: p.line,
        p_size_ml: p.size_ml, p_regular_price: p.regular_price, p_sale_price: p.sale_price
      }));
      return {};

    case "orders": {
      const rows = _ok(await sb.from("orders").select("*, order_items(sku, qty, unit_price, products(name))")
        .order("created_at", { ascending: false }).limit(300));
      return { orders: rows.map(o => ({
        ...o, total: Number(o.total),
        time_label: _fmt(o.created_at, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
        items: o.order_items.map(i => ({ sku: i.sku, name: (i.products && i.products.name) || i.sku, qty: i.qty, unit_price: Number(i.unit_price) }))
      })) };
    }
    case "order_create":
      return { order_no: _ok(await sb.rpc("create_order", {
        p_customer_name: p.customer_name, p_phone: p.phone, p_address: p.address,
        p_channel: p.channel, p_notes: p.notes, p_items: p.items
      })) };
    case "public_order":   // price is ignored server-side; the database uses its own sale_price
      return { order_no: _ok(await sb.rpc("place_public_order", {
        p_customer_name: p.customer_name, p_phone: p.phone, p_address: p.address,
        p_notes: p.notes, p_donation: p.donation || 0, p_items: p.items.map(i => ({ sku: i.sku, qty: i.qty }))
      })) };
    case "order_status": _ok(await sb.rpc("set_order_status", { p_id: p.id, p_status: p.status })); return {};

    case "reset": throw new Error("Demo reset is disabled in production.");
    default: throw new Error("Unknown action: " + action);
  }
}
