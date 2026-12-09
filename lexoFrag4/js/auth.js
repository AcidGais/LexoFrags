/* =============================================================================
   LexoFrag — authentication
   login.html  : handleLogin / loginWithCredentials
   Ops pages   : requireLogin() guard + handleLogout()
   ============================================================================= */

async function loginWithCredentials(email, pass) {
  await ensureBackendChecked();
  const errBox = document.getElementById("login-error");
  const showError = (msg) => { errBox.textContent = msg; errBox.classList.remove("hidden"); };
  if (!apiOnline) return showError("Cannot reach the server. Check your connection and try again.");
  try {
    const user = (await api("login", { email, password: pass })).user;
    currentUser = { email: user.email, name: user.name, role: user.role };
    await syncFromServer();
  } catch (e) {
    return showError(e.message);
  }
  errBox.classList.add("hidden");
  sessionStorage.setItem(STORAGE_KEYS.user, JSON.stringify(currentUser));
  window.location.href = "dashboard.html";
}

function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById("login-email").value;
  const pass = document.getElementById("login-password").value;
  loginWithCredentials(email, pass);
}

async function handleLogout({ clearLocal = SHARED_DEVICE_MODE } = {}) {
  // Release the camera if the Stock Audit page has it open.
  if (typeof isScanning !== "undefined" && isScanning) await toggleCamera();
  if (apiOnline) { try { await api("logout"); } catch (e) {} }
  currentUser = null;
  if (clearLocal) {
    clearSharedDeviceStorage();
  } else {
    sessionStorage.removeItem(STORAGE_KEYS.user);
  }
  window.location.href = "index.html";
}

/* Guard for dashboard.html / orders.html. Verifies live session + active profile,
   then either reveals the page or redirects to login.html. */
async function requireLogin() {
  await initData({ withSession: true });
  if (!currentUser) {
    window.location.replace("login.html");
    return false;
  }
  document.documentElement.classList.remove("auth-pending");
  return true;
}
