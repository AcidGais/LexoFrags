/* =============================================================================
   LexoFrag — set / reset password (reset-password.html)
   Used for "forgot password" emails (customers and staff) and for staff invites.
   Only opens the form when the visitor arrived through an emailed link.
   Two link styles are supported:
     ?token_hash=...&type=recovery|invite   (recommended email templates: the visitor
         must press Continue, so mail scanners that pre-open links can't use them up)
     #access_token=...&type=recovery|invite (Supabase's default link)
   ============================================================================= */
let resetKind = "recovery";   // "recovery" | "invite"

function showState(name) {
  ["verify", "continue", "form", "invalid"].forEach((s) =>
    document.getElementById("state-" + s).classList.toggle("hidden", s !== name));
}
function showInvalid(text) {
  if (text) document.getElementById("invalid-text").textContent = text;
  showState("invalid");
}
function applyKindCopy() {
  const invite = resetKind === "invite";
  const title = invite ? "Create your password" : "Choose a new password";
  document.getElementById("form-title").textContent = title;
  document.getElementById("continue-title").textContent = title;
  document.getElementById("form-sub").textContent = invite
    ? "Welcome to the LexoFrag team. Set a password to finish your account."
    : "Pick a password you don't use anywhere else.";
}

async function handleContinue() {
  const btn = document.getElementById("continue-btn");
  const q = new URLSearchParams(window.location.search);
  setBusy(btn, true, "Checking…");
  try {
    await api("verify_link", { token_hash: q.get("token_hash"), type: resetKind });
    if (window.history.replaceState) window.history.replaceState({}, "", window.location.pathname);   // drop the token from the URL
    showState("form");
    document.getElementById("reset-password").focus();
  } catch (e) {
    showInvalid(e.code === "network" ? e.message : null);
  }
}

async function handleResetPassword(event) {
  event.preventDefault();
  const btn = document.getElementById("reset-submit");
  const pass = document.getElementById("reset-password").value;
  const confirm = document.getElementById("reset-confirm").value;
  hideNotice("reset-notice");
  const problem = passwordProblem(pass);
  if (problem) { showNotice("reset-notice", problem); return; }
  if (pass !== confirm) { showNotice("reset-notice", "The two passwords don't match."); return; }

  setBusy(btn, true, "Saving…");
  try {
    await api("update_password", { password: pass });
    _signingOut = true;
    await sb.auth.signOut({ scope: "local" });   // finish signed out; the next step is a normal sign-in
    window.location.replace("login.html?reset=" + (resetKind === "invite" ? "invite" : "1"));
  } catch (e) {
    if (e.code === "unauthorized") showInvalid("This link has expired. Request a new one to continue.");
    else showNotice("reset-notice", e.message);
    setBusy(btn, false);
  }
}

window.addEventListener("DOMContentLoaded", async () => {
  bindPasswordToggles();
  const q = new URLSearchParams(window.location.search);
  const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const type = q.get("type") || h.get("type");
  resetKind = type === "invite" ? "invite" : "recovery";
  applyKindCopy();

  if (h.get("error") || h.get("error_code")) { showInvalid(); return; }          // expired / already-used link

  if (q.get("token_hash") && (type === "recovery" || type === "invite")) { showState("continue"); return; }

  if (h.get("access_token") && (type === "recovery" || type === "invite")) {      // default Supabase link
    for (let i = 0; i < 12; i++) {                                                 // wait (up to ~3s) for the client to read the hash
      const { data: { session } } = await sb.auth.getSession();
      if (session) {
        if (window.history.replaceState) window.history.replaceState({}, "", window.location.pathname);
        showState("form");
        document.getElementById("reset-password").focus();
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  showInvalid("Open this page from the link in your email.");
});
