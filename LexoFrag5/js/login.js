/* =============================================================================
   LexoFrag — sign-in page (login.html)
   ============================================================================= */

window.addEventListener("DOMContentLoaded", async () => {
  await initData({ withSession: true });
  if (currentUser) window.location.replace("dashboard.html");
});
