/* =============================================================================
   LexoFrag — sign-in page (login.html). One page for customers and staff:
   the server decides which kind of account it is; everyone lands on the homepage.
   ============================================================================= */

let loginCaptcha = null;
let loginFinished = false;

const LOGIN_NOTICES = {
  registered: {
    confirm: { kind: "success", text: "Account created. We've emailed you a confirmation link. Confirm your email, then sign in." },
    "*":      { kind: "success", text: "Account created. Sign in to continue." }
  },
  reset: {
    invite: { kind: "success", text: "Password set. Sign in with your email and new password." },
    "*":    { kind: "success", text: "Password updated. Sign in with your new password." }
  },
  confirmed: { "*": { kind: "success", text: "Email confirmed. Sign in to continue." } },
  reason: {
    expired:   { kind: "info", text: "Your session has ended. Please sign in again." },
    signedout: { kind: "info", text: "You've been signed out." }
  }
};

async function handleLogin(event) {
  event.preventDefault();
  if (loginFinished) return;
  const btn = document.getElementById("login-submit");
  const email = document.getElementById("login-email").value.trim();
  const pass = document.getElementById("login-password").value;
  const remember = document.getElementById("login-remember").checked;
  hideNotice("login-notice");
  document.getElementById("resend-wrap").classList.add("hidden");

  if (loginCaptcha && loginCaptcha.required && !loginCaptcha.token()) {
    showNotice("login-notice", "Please complete the security check first.");
    return;
  }
  setBusy(btn, true, "Signing in…");
  try {
    if (!apiOnline) { _backendCheck = null; await ensureBackendChecked(); }   // re-check: the network may be back
    if (!apiOnline) throw new ApiError("Cannot reach the server. Check your connection and try again.", "network");
    const { account } = await api("login", { email, password: pass, remember, captchaToken: loginCaptcha && loginCaptcha.token() });
    setAccount(account);
    loginFinished = true;
    window.location.replace(HOME_PAGE);    // replace: the Back button must not return to the sign-in form
  } catch (e) {
    showNotice("login-notice", e.message);
    if (e.code === "email_not_confirmed") document.getElementById("resend-wrap").classList.remove("hidden");
    if (loginCaptcha) loginCaptcha.reset();
    if (e.code === "invalid_credentials") { const p = document.getElementById("login-password"); p.value = ""; p.focus(); }
    setBusy(btn, false);
  }
}

async function handleResendConfirmation() {
  const btn = document.getElementById("resend-btn");
  const email = document.getElementById("login-email").value.trim();
  if (!isValidEmail(email)) { showNotice("login-notice", "Enter your email address above first."); return; }
  setBusy(btn, true, "Sending…");
  try {
    await api("resend_confirmation", { email, captchaToken: loginCaptcha && loginCaptcha.token() });
    showNotice("login-notice", "If that email has an account waiting for confirmation, a new link is on its way.", "success");
    setBusy(btn, false);
    startCooldown(btn, 60, "Resend confirmation email");
  } catch (e) {
    showNotice("login-notice", e.message);
    setBusy(btn, false);
  }
  if (loginCaptcha) loginCaptcha.reset();
}

window.addEventListener("DOMContentLoaded", async () => {
  bindPasswordToggles();
  showUrlNotices("login-notice", LOGIN_NOTICES);
  loginCaptcha = initCaptcha("login-captcha");
  // Already signed in (or arrived from a confirmation link)? Go straight to the homepage.
  await resolveAccount();
  if (currentAccount) { window.location.replace(HOME_PAGE); return; }
  if (authStatus === "offline") showNotice("login-notice", "You appear to be offline. Reconnect, then sign in.", "info");
});
