/* Homepage only: pinned scent story and live prices. */
(function () {
  const story = document.getElementById("scent-story");
  if (story) {
    const scenes = story.querySelectorAll(".story-scene");
    const dots = story.querySelectorAll(".story-dots button");
    // Short landscape screens and reduced motion get the simple stacked layout.
    const off = window.matchMedia("(max-height: 500px), (prefers-reduced-motion: reduce)");
    const travel = () => story.offsetHeight - story.firstElementChild.offsetHeight;
    const update = () => {
      story.classList.toggle("is-live", !off.matches);
      if (off.matches) return;
      const p = Math.min(1, Math.max(0, -story.getBoundingClientRect().top / travel()));
      const i = Math.min(scenes.length - 1, Math.floor(p * scenes.length));
      scenes.forEach((s, n) => s.classList.toggle("is-on", n === i));
      dots.forEach((d, n) => d.setAttribute("aria-current", n === i));
    };
    dots.forEach((d, n) => d.addEventListener("click", () => {
      const top = story.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: top + travel() * (n + 0.5) / scenes.length, behavior: "smooth" });
    }));
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  // The product grid re-renders when product data changes, so refresh prices with it.
  const grid = document.getElementById("home-signature-grid");
  if (grid) new MutationObserver(() => {
    if (typeof inventoryDB === "undefined" || typeof RM !== "function") return;
    document.querySelectorAll("[data-price-sku]").forEach(el => {
      const p = inventoryDB[el.dataset.priceSku];
      if (p) el.textContent = RM(p.sale_price);
    });
  }).observe(grid, { childList: true });
})();
