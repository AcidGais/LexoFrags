/* =============================================================================
   LexoFrag — shared UI helpers for the auth pages
   (login, signup, forgot-password, reset-password)
   ============================================================================= */

// Optional bot protection. Paste your Cloudflare Turnstile *site key* here and turn on
// CAPTCHA protection in Supabase (Authentication > Attack Protection). Leave "" to disable.
// Also uncomment the Turnstile lines in _headers when you enable it.
const TURNSTILE_SITE_KEY = "";

const NOTICE_BASE = "mb-4 p-3 rounded-xl border text-xs font-medium ";
const NOTICE_KINDS = {
  error:   "bg-red-50 border-red-200 text-red-700",
  success: "bg-emerald-50 border-emerald-200 text-emerald-800",
  info:    "bg-slate-100 border-slate-200 text-slate-700"
};

function showNotice(id, message, kind = "error") {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = message;
  el.className = NOTICE_BASE + (NOTICE_KINDS[kind] || NOTICE_KINDS.error);
  el.setAttribute("role", kind === "error" ? "alert" : "status");
}
function hideNotice(id) {
  const el = document.getElementById(id);
  if (el) { el.textContent = ""; el.className = "hidden"; }
}

// Disables a button while a request runs so a double tap can't send it twice.
function setBusy(btn, busy, busyLabel) {
  if (!btn) return;
  if (busy) {
    btn.dataset.label = btn.dataset.label || btn.textContent;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    if (busyLabel) btn.textContent = busyLabel;
  } else {
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
    if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }
}

// Disables a button for a few seconds with a countdown (resend / reset-email limits).
function startCooldown(btn, seconds, label) {
  if (!btn) return;
  let left = seconds;
  btn.disabled = true;
  const tick = () => {
    if (left <= 0) { btn.disabled = false; btn.textContent = label; return; }
    btn.textContent = `${label} (${left}s)`;
    left -= 1;
    setTimeout(tick, 1000);
  };
  tick();
}

// "Show" / "Hide" buttons next to password fields: <button data-toggle-password="inputId">
function bindPasswordToggles() {
  document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.togglePassword);
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
      btn.setAttribute("aria-pressed", String(show));
    });
  });
}

// Returns an error message, or "" when the password is acceptable.
// (Supabase enforces its own minimum too — set it to 10 in Authentication > Providers > Email.)
const PASSWORD_MIN = 10;
function passwordProblem(pw) {
  if (pw.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Include both letters and numbers.";
  return "";
}

function isValidEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254; }
function isValidPhone(v) { return v === "" || (/^[0-9+() -]{7,30}$/.test(v)); }

// Cloudflare Turnstile (optional). Returns { required, token(), reset() }.
function initCaptcha(containerId) {
  const box = document.getElementById(containerId);
  const api = { required: false, token: () => undefined, reset: () => {} };
  if (!TURNSTILE_SITE_KEY || !box) return api;
  api.required = true;
  let token = "";
  let widget = null;
  api.token = () => token;
  api.reset = () => { token = ""; if (window.turnstile && widget !== null) window.turnstile.reset(widget); };
  const s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  s.async = true;
  s.onload = () => {
    widget = window.turnstile.render(box, {
      sitekey: TURNSTILE_SITE_KEY,
      callback: (t) => { token = t; },
      "expired-callback": () => { token = ""; },
      "error-callback": () => { token = ""; }
    });
  };
  document.head.appendChild(s);
  return api;
}

// Reads ?param=value notices (set by other auth pages), shows them once, then cleans the URL.
function showUrlNotices(noticeId, map) {
  const params = new URLSearchParams(window.location.search);
  for (const key of Object.keys(map)) {
    const val = params.get(key);
    if (val === null) continue;
    const entry = map[key][val] || map[key]["*"];
    if (entry) showNotice(noticeId, entry.text, entry.kind);
    break;
  }
  if (params.toString() && window.history.replaceState) {
    window.history.replaceState({}, "", window.location.pathname + window.location.hash);   // keep #hash: Supabase may still be reading it
  }
}
