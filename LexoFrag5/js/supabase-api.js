/* =============================================================================
   LexoFrag — Supabase backend adapter (replaces api.php).
   Keeps the same api(action, payload) contract, so pages barely change.
   Security lives in the database (RLS + SECURITY DEFINER functions), not here.
   ============================================================================= */
const SUPABASE_URL = "https://ladojhramnsocgcerksv.supabase.co";
// Use Supabase's newer publishable key ("sb_publishable_...") or legacy anon key.
// NEVER put a secret ("sb_secret_...") or service_role key in client-side code.
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_S_49BO2M2ZNUCaHMehoodg_PeFrWOSO";

// -----------------------------------------------------------------------------
// SIGN-IN STORAGE
// "Keep me signed in" ticked   -> session survives closing the browser (localStorage).
// "Keep me signed in" unticked -> session ends with the tab (sessionStorage). Use this on
//                                 shared storeroom devices.
// -----------------------------------------------------------------------------
const REMEMBER_KEY = "lexofrag_remember";
const _isAuthKey = (k) => /^sb-.*-auth-token/i.test(k);
function _authStore() {
  try { return localStorage.getItem(REMEMBER_KEY) === "0" ? sessionStorage : localStorage; }
  catch (e) { return sessionStorage; }
}
const authStorage = {
  getItem: (k) => _authStore().getItem(k),
  setItem: (k, v) => _authStore().setItem(k, v),
  removeItem: (k) => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) {} }
};
function setRememberMe(remember) {
  try {
    localStorage.setItem(REMEMBER_KEY, remember ? "1" : "0");
    const other = remember ? sessionStorage : localStorage;   // never leave an old token behind
    Object.keys(other).filter(_isAuthKey).forEach((k) => other.removeItem(k));
  } catch (e) {}
}

const sb = (typeof supabase !== "undefined")
  ? supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storage: authStorage }
    })
  : null;

// -----------------------------------------------------------------------------
// ERRORS — every failure becomes an ApiError with a stable `code` the UI can act on.
// -----------------------------------------------------------------------------
class ApiError extends Error {
  constructor(message, code = "error", status = 0) { super(message); this.code = code; this.status = status; }
}

function apiError(error, status = 0) {
  const raw = String((error && error.message) || "");
  const code = String((error && (error.code || error.error_code)) || "");
  const st = status || (error && error.status) || 0;
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(raw) || (error && error.name === "AuthRetryableFetchError")) {
    return new ApiError("Cannot reach the server. Check your connection and try again.", "network", st);
  }
  if (st === 429 || /rate.?limit/i.test(code + " " + raw)) {
    return new ApiError("Too many attempts. Please wait a few minutes and try again.", "rate_limited", 429);
  }
  if (code === "invalid_credentials" || /invalid login credentials/i.test(raw)) {
    return new ApiError("Invalid email or password.", "invalid_credentials", st);
  }
  if (code === "email_not_confirmed" || /email not confirmed/i.test(raw)) {
    return new ApiError("Please confirm your email address first. Check your inbox for the confirmation link.", "email_not_confirmed", st);
  }
  if (code === "weak_password" || /password.*(weak|short|at least)/i.test(raw)) {
    return new ApiError("That password is too weak. Use at least 10 characters with letters and numbers.", "weak_password", st);
  }
  if (code === "same_password" || /different from the old password/i.test(raw)) {
    return new ApiError("Choose a password you haven't used before on this account.", "same_password", st);
  }
  if (/captcha/i.test(code + " " + raw)) {
    return new ApiError("The security check failed. Please try again.", "captcha_failed", st);
  }
  if (st === 401 || /jwt/i.test(raw)) return new ApiError("Your session has ended. Please sign in again.", "unauthorized", 401);
  return new ApiError(raw || "Something went wrong. Please try again.", code || "error", st);
}

const _ok = ({ data, error, status }) => { if (error) throw apiError(error, status); return data; };
const _fmt = (iso, o) => new Date(iso).toLocaleString([], o);
const _url = (page) => new URL(page, window.location.href).href;   // works in any sub-folder

async function _signOutLocal() { try { await sb.auth.signOut({ scope: "local" }); } catch (e) {} }

async function api(action, p = {}) {
  if (!sb) throw new ApiError("Backend unavailable", "network");
  switch (action) {
    case "ping": _ok(await sb.rpc("ping")); return { ok: true };

    // ---- accounts: customers sign up, staff are invited ----------------------
    case "signup": {
      const { data, error } = await sb.auth.signUp({
        email: String(p.email || "").trim().toLowerCase(),
        password: p.password,
        options: {
          data: { name: String(p.name || "").trim(), phone: String(p.phone || "").trim() },   // cosmetic only; role is never read from here
          emailRedirectTo: _url("login.html?confirmed=1"),
          captchaToken: p.captchaToken || undefined
        }
      });
      if (error) throw apiError(error, error.status);
      // With "Confirm email" ON there is no session yet. With it OFF Supabase signs the user in,
      // but sign-up always ends at the login page, so drop that session.
      const needsConfirmation = !data.session;
      if (data.session) await _signOutLocal();
      return { needsConfirmation };   // same answer for new and already-registered emails (no account probing)
    }
    case "resend_confirmation": {
      const { error } = await sb.auth.resend({
        type: "signup", email: String(p.email || "").trim().toLowerCase(),
        options: { emailRedirectTo: _url("login.html?confirmed=1"), captchaToken: p.captchaToken || undefined }
      });
      if (error) throw apiError(error, error.status);
      return {};
    }
    case "login": {
      setRememberMe(p.remember !== false);
      const { error } = await sb.auth.signInWithPassword({
        email: String(p.email || "").trim().toLowerCase(),
        password: p.password,
        options: { captchaToken: p.captchaToken || undefined }
      });
      if (error) throw apiError(error, error.status);
      const { account } = await api("whoami");
      if (!account || account.role === "Deactivated") {
        await _signOutLocal();
        throw new ApiError(
          account ? "This staff account has been deactivated. Please contact the Owner." : "We couldn't load your account. Please try again.",
          account ? "account_deactivated" : "no_account");
      }
      return { account };
    }
    case "logout": await _signOutLocal(); return {};

    // whoami: { account } where account.role is Owner | Admin | Customer, or null when signed out.
    case "whoami": {
      const { data: { session } } = await sb.auth.getSession();   // local read, no network
      if (!session) return { account: null };
      let r = await sb.rpc("whoami");
      if (r.error) {
        const e = apiError(r.error, r.status);
        if (e.code === "unauthorized") { await _signOutLocal(); return { account: null }; }
        throw e;
      }
      // Staff always have a profile, so "no account yet" can only be a brand-new customer.
      if (!r.data) r = await sb.rpc("ensure_customer");
      const account = _ok(r);
      if (account && account.role === "Deactivated") { await _signOutLocal(); return { account }; }
      return { account };
    }
    // me: staff only (kept so older pages that call api("me") still work)
    case "me": {
      const { account } = await api("whoami");
      return { user: account && (account.role === "Owner" || account.role === "Admin") ? account : null };
    }

    case "forgot_password": {
      const { error } = await sb.auth.resetPasswordForEmail(String(p.email || "").trim().toLowerCase(), {
        redirectTo: _url("reset-password.html"),
        captchaToken: p.captchaToken || undefined
      });
      if (error) throw apiError(error, error.status);
      return {};   // always the same answer, whether or not the email has an account
    }
    // Opening an emailed link: exchange its one-time token for a short session so a new password can be set.
    case "verify_link": {
      _ok(await sb.auth.verifyOtp({ token_hash: p.token_hash, type: p.type }));
      return {};
    }
    case "update_password": {
      const { error } = await sb.auth.updateUser({ password: p.password });
      if (error) throw apiError(error, error.status);
      return {};
    }

    // ---- customer account ----------------------------------------------------
    case "update_profile":
      return { account: _ok(await sb.rpc("update_my_profile", { p_name: p.name, p_phone: p.phone, p_address: p.address })) };
    case "my_orders": return { orders: _ok(await sb.rpc("my_orders")) };
    case "get_cart":  return { items: _ok(await sb.rpc("get_my_cart")) };
    case "save_cart": return { items: _ok(await sb.rpc("save_my_cart", { p_items: p.items })) };  
    case "track_order": return { order: _ok(await sb.rpc("track_order", { p_order_no: p.order_no, p_phone: p.phone })) };

    // ---- staff management (Owner only; enforced in the database / Edge Function) -
    case "staff_list": return { staff: _ok(await sb.rpc("list_staff")) };
    case "staff_set_active": _ok(await sb.rpc("set_staff_active", { p_id: p.id, p_active: !!p.active })); return {};
    case "staff_set_role":   _ok(await sb.rpc("set_staff_role", { p_id: p.id, p_role: p.role })); return {};
    case "staff_invite":
    case "staff_revoke": {
      const { data, error } = await sb.functions.invoke("invite-staff", {
        body: action === "staff_invite"
          ? { action: "invite", email: p.email, name: p.name, role: p.role }
          : { action: "revoke", id: p.id }
      });
      if (error) {
        let msg = "";
        try { msg = (await error.context.json()).error; } catch (e) {}
        throw new ApiError(msg || "Request failed. Please try again.", "function_error");
      }
      if (data && data.error) throw new ApiError(data.error, "function_error");
      return {};
    }

    // ---- storefront + inventory + orders (unchanged) ---------------------------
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
    case "save": _ok(await sb.rpc("save_stock", { p_sku: String(p.sku || "").trim().toUpperCase(), p_new_stock: p.new_stock, p_expected: p.expected })); return {};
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
    case "mark_paid": _ok(await sb.rpc("mark_order_paid", { p_id: p.id })); return {};
    case "public_order": { // price is ignored server-side; the database uses its own sale_price
      let order = sb.rpc("place_public_order", {
        p_customer_name: p.customer_name, p_phone: p.phone, p_address: p.address, p_email: p.email,
        p_notes: p.notes, p_donation: p.donation || 0, p_items: p.items.map(i => ({ sku: i.sku, qty: i.qty }))
      });
      if (p.captchaToken) {
        const { data, error } = await sb.functions.invoke("checkout-ticket", { body: { token: p.captchaToken } });
        if (error || !data.ticket) throw new ApiError("Security check failed. Please try again.", "captcha");
        order = order.setHeader("x-checkout-ticket", data.ticket);
      }
      return { order_no: _ok(await order) };
    }
    case "order_status": _ok(await sb.rpc("set_order_status", { p_id: p.id, p_status: p.status })); return {};

    // ---- shipping + sales (Orders page / Sales page) ----------------------------------
    case "ship_order": _ok(await sb.rpc("ship_order", { p_id: p.id, p_carrier: p.carrier, p_tracking_no: p.tracking_no })); return {};
    case "fix_postcode": _ok(await sb.rpc("fix_order_postcode", { p_id: p.id, p_postcode: p.postcode })); return {};
    case "sales_series": return { rows: _ok(await sb.rpc("sales_series", { p_unit: p.unit, p_periods: p.periods })) };

    case "reset": throw new Error("Demo reset is disabled in production.");
    default: throw new Error("Unknown action: " + action);
  }
}
