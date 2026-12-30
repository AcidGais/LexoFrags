/* LexoFrag motion. Load LAST (after store.js and cart-sync.js). Wraps existing functions; store logic is unchanged. */
(function () {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const play = (el, frames, opts) => (!calm.matches && el && el.animate) ? el.animate(frames, opts) : null;

  let clicked = null;
  document.addEventListener("click", (e) => { clicked = e.target.closest("button"); }, true);

  // 10. Images fade in
  document.addEventListener("load", (e) => {
    if (e.target.matches?.(".product-media img, #pdm-media img")) play(e.target, [{ opacity: 0 }, { opacity: 1 }], 350);
  }, true);

  // 4, 5, 7. Bump the cart count / total only when the value changes
  ["bag-count", "bag-grand-total"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    let last = el.textContent;
    new MutationObserver(() => {
      if (el.textContent === last) return;
      last = el.textContent;
      play(el, [{ transform: "scale(1)" }, { transform: "scale(1.2)" }, { transform: "scale(1)" }], 320);
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });

  // 4. Add to cart: "Added ✓", then open the drawer
  let openTimer;
  const bagCount = () => shoppingBag.reduce((s, i) => s + i.qty, 0);
  const baseAdd = addToBag;
  addToBag = function (sku, qty = 1) {
    const btn = clicked, before = bagCount(), open = toggleBagDrawer;
    let wantsOpen = false;
    toggleBagDrawer = () => { wantsOpen = true; };          // hold the drawer back
    try { baseAdd(sku, qty); } finally { toggleBagDrawer = open; }
    if (!wantsOpen) return;
    if (bagCount() === before) return open(true);           // already at stock limit
    if (btn && !btn.classList.contains("lf-added")) {
      const label = btn.textContent;
      btn.classList.add("lf-added");
      btn.textContent = "Added ✓";
      setTimeout(() => { btn.classList.remove("lf-added"); btn.textContent = label; }, 1100);
    }
    clearTimeout(openTimer);
    openTimer = setTimeout(() => open(true), 500);
  };

  // 5. Quantity tick and row removal
  const rowOf = (sku) => [...document.querySelectorAll("#bag-items-list button[data-sku]")]
    .find((b) => b.dataset.sku === sku)?.closest("li");
  const baseQty = updateBagQty;
  updateBagQty = function (sku, delta) {
    const item = shoppingBag.find((i) => i.sku === sku), row = rowOf(sku);
    if (!item || row?.dataset.leaving) return;
    if (item.qty + delta <= 0 && row) {
      row.style.overflow = "hidden";
      const out = play(row, [
        { height: row.offsetHeight + "px", opacity: 1 },
        { height: 0, paddingTop: 0, paddingBottom: 0, opacity: 0, transform: "translateX(24px)" }
      ], { duration: 240, easing: "ease", fill: "forwards" });
      if (out) { row.dataset.leaving = "1"; out.onfinish = () => baseQty(sku, delta); return; }
    }
    const before = item.qty;
    baseQty(sku, delta);
    if (item.qty !== before) play(rowOf(sku)?.querySelector("span.w-4"),
      [{ opacity: 0, transform: `translateY(${delta > 0 ? 8 : -8}px)` }, { opacity: 1, transform: "none" }], 200);
  };

  // 6. Place order: spinner, then success check
  let placing = false;
  const baseCheckout = handleStoreCheckout;
  handleStoreCheckout = async function (event) {
    event.preventDefault();
    if (placing) return;
    placing = true;
    const btn = event.target.querySelector('button[type="submit"]');
    const label = btn.textContent;
    btn.classList.add("lf-loading");
    btn.textContent = "Placing order…";
    try { await baseCheckout(event); }
    finally {
      placing = false;
      btn.classList.remove("lf-loading");
      btn.textContent = label;
      const fb = document.getElementById("checkout-feedback");
      if (fb.classList.contains("bg-emerald-50")) {
        fb.classList.add("lf-success");
        fb.scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });
      }
    }
  };

  // 8. Shop filter cross-fade
  const baseFilter = setShopFilter;
  setShopFilter = function (filter) {
    baseFilter(filter);
    play(document.getElementById("shop-catalog-grid"),
      [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
      { duration: 250, easing: "ease-out" });
  };
})();
