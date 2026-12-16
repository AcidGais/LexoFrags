/* =============================================================================
   LexoFrag — page guard for protected pages
   dashboard.html, orders.html, staff.html  -> requireLogin()                 (staff)
   staff.html                               -> requireLogin({ role: "owner" })
   account.html                             -> requireLogin({ role: "customer" })
   Sign-in itself lives in login.js, sign-out (handleLogout) in common.js.
   ============================================================================= */

function showOfflineGate() {
  document.documentElement.classList.remove("auth-pending");
  if (document.getElementById("offline-gate")) return;
  const gate = document.createElement("div");
  gate.id = "offline-gate";
  gate.setAttribute("role", "alert");
  gate.className = "fixed inset-0 z-[100] bg-slate-50 flex items-center justify-center p-6";
  gate.innerHTML = `
    <div class="max-w-sm w-full bg-white border border-slate-200 rounded-2xl shadow-sm p-6 text-center">
      <h1 class="text-base font-semibold text-slate-900">You're offline</h1>
      <p class="text-xs text-slate-500 mt-2">We can't reach LexoFrag right now. You are still signed in; check your connection and try again.</p>
      <button type="button" id="offline-retry" class="mt-5 w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer">Try again</button>
      <a href="index.html" class="block mt-3 text-xs text-slate-500 hover:text-slate-900 underline">Go to the storefront</a>
    </div>`;
  document.body.appendChild(gate);
  document.getElementById("offline-retry").addEventListener("click", () => window.location.reload());
}

/* Verifies the live session + role, then reveals the page or redirects.
   role: "staff" (Owner or Admin) | "owner" | "customer" */
async function requireLogin({ role = "staff" } = {}) {
  const hadSession = !!_readCachedAccount();
  await initData({ withSession: true });

  const timeoutGate = document.getElementById("auth-timeout-overlay");
  if (timeoutGate) timeoutGate.remove();

  if (authStatus === "offline") { showOfflineGate(); return false; }   // a dropped connection never signs anyone out

  if (!currentAccount) {
    window.location.replace("login.html" + (hadSession ? "?reason=expired" : ""));
    return false;
  }
  // Signed in but wrong kind of account: send them somewhere they belong (not to login: that would loop).
  if (role === "customer" && !isCustomerUser()) { window.location.replace(HOME_PAGE); return false; }
  if ((role === "staff" || role === "owner") && !isStaffUser()) { window.location.replace(HOME_PAGE); return false; }
  if (role === "owner" && !isOwnerUser()) { window.location.replace("dashboard.html"); return false; }

  document.documentElement.classList.remove("auth-pending");
  if (typeof syncOpsHeader === "function") syncOpsHeader();
  return true;
}

// Back/forward cache: never show a protected page from memory after signing out.
window.addEventListener("pageshow", (e) => {
  if (e.persisted && isProtectedPage()) window.location.reload();
});
