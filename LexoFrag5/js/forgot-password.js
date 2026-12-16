/* =============================================================================
   LexoFrag — forgot password (forgot-password.html)
   Always shows the same message, so the page can't be used to find out which
   emails have an account.
   ============================================================================= */
let forgotCaptcha = null;

async function handleForgot(event) {
  event.preventDefault();
  const btn = document.getElementById("forgot-submit");
  const email = document.getElementById("forgot-email").value.trim();
  hideNotice("forgot-notice");
  if (!isValidEmail(email)) { showNotice("forgot-notice", "Enter a valid email address."); return; }
  if (forgotCaptcha && forgotCaptcha.required && !forgotCaptcha.token()) { showNotice("forgot-notice", "Please complete the security check first."); return; }

  setBusy(btn, true, "Sending…");
  try {
    await ensureBackendChecked();
    if (!apiOnline) { _backendCheck = null; await ensureBackendChecked(); }
    if (!apiOnline) throw new ApiError("Cannot reach the server. Check your connection and try again.", "network");
    await api("forgot_password", { email, captchaToken: forgotCaptcha && forgotCaptcha.token() });
    showNotice("forgot-notice", "If an account exists for that email, a reset link is on its way. It can take a few minutes; check your spam folder too.", "success");
    setBusy(btn, false);
    startCooldown(btn, 60, "Send again");
  } catch (e) {
    showNotice("forgot-notice", e.message);
    setBusy(btn, false);
  }
  if (forgotCaptcha) forgotCaptcha.reset();
}

window.addEventListener("DOMContentLoaded", () => { forgotCaptcha = initCaptcha("forgot-captcha"); });
