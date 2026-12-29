/* =============================================================================
   LexoFrag — signed-in customers: saved cart + checkout pre-fill
   Loads after store.js. It does not change how the bag works; it only
     1. restores the customer's saved cart when a storefront page opens
        (merged with anything already in this browser's bag),
     2. saves the bag to their account whenever it changes,
     3. pre-fills the delivery form with their saved name, phone and address.
   Guests and staff are untouched. Only SKU + quantity are saved; prices always
   come from the database at checkout.
   ============================================================================= */
(function () {
  let cartReady = false;        // never save before the saved cart has been loaded (would overwrite it)
  let saving = false, dirty = false;

  // Remember the catalogue load that store.js starts, so stock limits are known before merging.
  let catalogReady = Promise.resolve();
  const baseInitData = initData;
  initData = function (opts) {
    const p = baseInitData(opts);
    if (!opts || !opts.withSession) catalogReady = p;
    return p;
  };

  const bagItems = () => shoppingBag.map((i) => ({ sku: i.sku, qty: i.qty }));

  async function flush() {
    if (!cartReady || saving) return;
    saving = true;
    try {
      while (dirty) {
        dirty = false;
        try { await api("save_cart", { items: bagItems() }); }
        catch (e) { console.warn("Could not save your cart:", e.message); }
      }
    } finally { saving = false; }
  }

  // store.js calls persistBag() after every bag change; keep that, then sync.
  const basePersistBag = persistBag;
  persistBag = function () {
    basePersistBag();
    if (isCustomerUser() && cartReady) { dirty = true; flush(); }
  };

  function mergeCarts(saved) {
    const merged = new Map();
    const take = (sku, qty) => {
      const p = inventoryDB[sku];
      if (!p || p.stock <= 0 || !(qty > 0)) return;                 // gone or sold out
      merged.set(sku, Math.min(p.stock, Math.max(qty, merged.get(sku) || 0)));
    };
    saved.forEach((i) => take(i.sku, Number(i.qty)));
    shoppingBag.forEach((i) => take(i.sku, Number(i.qty)));
    return [...merged].map(([sku, qty]) => ({ sku, qty }));
  }

  function prefillCheckout() {
    if (!isCustomerUser()) return;
    const set = (id, v) => { const el = document.getElementById(id); if (el && !el.value && v) el.value = v; };
    set("co-name", currentAccount.name);
    set("co-phone", currentAccount.phone);
    const parts = splitPostcode(currentAccount.address);
    set("co-email", currentAccount.email);
    const parts0 = splitPostcode(currentAccount.address); set("co-line1", parts0.street.slice(0, 100));
    set("co-postcode", parts.postcode);
  }

  async function restoreCart() {
    let saved;
    try { saved = (await api("get_cart")).items || []; }
    catch (e) { console.warn("Could not load your saved cart:", e.message); return; }   // cartReady stays false: nothing is overwritten
    const merged = mergeCarts(saved);
    shoppingBag.length = 0;
    merged.forEach((i) => shoppingBag.push(i));
    cartReady = true;
    basePersistBag();
    if (typeof renderBagDrawer === "function") renderBagDrawer();
    // If the merge changed what is saved (guest items, sold-out items), save the result.
    if (JSON.stringify(merged) !== JSON.stringify(saved.map((i) => ({ sku: i.sku, qty: i.qty })))) { dirty = true; flush(); }
  }

  window.addEventListener("DOMContentLoaded", async () => {
    await accountReady;
    if (!isCustomerUser() || authStatus === "offline") return;
    prefillCheckout();
    const form = document.getElementById("store-checkout-form");
    // store.js resets the form after an order; fill the saved details back in.
    if (form) form.addEventListener("reset", () => setTimeout(prefillCheckout, 0));
    await catalogReady;
    await restoreCart();
  });

  // Make sure the last change is sent if the customer leaves the page straight after editing.
  document.addEventListener("visibilitychange", () => { if (document.hidden && dirty) flush(); });
})();
