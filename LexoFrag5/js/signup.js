/* =============================================================================
   LexoFrag — customer sign-up (signup.html). Customers only: staff accounts
   are created by an Owner invite, never here. After sign-up -> login page.
   ============================================================================= */
let signupCaptcha = null;

async function handleSignup(event) {
  event.preventDefault();
  const btn = document.getElementById("signup-submit");
  const name = document.getElementById("signup-name").value.trim();
  const email = document.getElementById("signup-email").value.trim();
  const phone = document.getElementById("signup-phone").value.trim();
  const pass = document.getElementById("signup-password").value;
  const confirm = document.getElementById("signup-confirm").value;
  const consent = document.getElementById("signup-consent").checked;
  hideNotice("signup-notice");

  const fail = (msg, focusId) => { showNotice("signup-notice", msg); if (focusId) document.getElementById(focusId).focus(); };
  if (!name) return fail("Enter your full name.", "signup-name");
  if (!isValidEmail(email)) return fail("Enter a valid email address.", "signup-email");
  if (!isValidPhone(phone)) return fail("Enter a valid phone number, or leave it blank.", "signup-phone");
  const problem = passwordProblem(pass);
  if (problem) return fail(problem, "signup-password");
  if (pass !== confirm) return fail("The two passwords don't match.", "signup-confirm");
  if (!consent) return fail("Please tick the box to agree before creating your account.", "signup-consent");
  if (signupCaptcha && signupCaptcha.required && !signupCaptcha.token()) return fail("Please complete the security check first.");

  setBusy(btn, true, "Creating account…");
  try {
    await ensureBackendChecked();
    if (!apiOnline) { _backendCheck = null; await ensureBackendChecked(); }
    if (!apiOnline) throw new ApiError("Cannot reach the server. Check your connection and try again.", "network");
    const { needsConfirmation } = await api("signup", { name, email, phone, password: pass, captchaToken: signupCaptcha && signupCaptcha.token() });
    window.location.replace("login.html?registered=" + (needsConfirmation ? "confirm" : "1"));
  } catch (e) {
    fail(e.message);
    if (signupCaptcha) signupCaptcha.reset();
    setBusy(btn, false);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  bindPasswordToggles();
  signupCaptcha = initCaptcha("signup-captcha");
});
