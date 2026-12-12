/* =============================================================================
   LexoFrag — shared page chrome (injected on load)
   Storefront pages : top bar, hamburger menu drawer, product modal, bag drawer, footer
   Ops pages        : workspace header + Stock Audit / Orders navigation
   ============================================================================= */

const STOREFRONT_HEADER_HTML = `
  <header id="storefront-header" class="site-header sticky top-0 z-40 transition-colors duration-300">
    <div class="max-w-7xl mx-auto px-4 sm:px-8 h-9 grid grid-cols-3 items-center">
      <!-- Left: Minimal Hamburger Menu Trigger -->
      <div class="flex items-center justify-start">
        <button type="button" onclick="toggleStoreMenu(true)" aria-label="Open menu" class="header-action-btn inline-flex items-center gap-2.5 text-[11px] uppercase tracking-[0.18em] text-slate-900 cursor-pointer py-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 7.5h16.5M3.75 12h16.5M3.75 16.5h16.5" />
          </svg>
          <span class="hidden sm:inline">Menu</span>
        </button>
      </div>
      <!-- Center: Minimalist Wordmark -->
      <div class="flex items-center justify-center">
        <a href="index.html" class="brand-wordmark cursor-pointer no-underline">LEXOFRAG</a>
      </div>

      <!-- Right: Cart Drawer Trigger -->
      <div class="flex items-center justify-end gap-4">
        <button type="button" onclick="toggleBagDrawer(true)" class="header-action-btn text-[11px] uppercase tracking-[0.18em] text-slate-900 cursor-pointer py-2">
          Cart (<span id="bag-count">0</span>)
        </button>
      </div>
    </div>
  </header>
`;

const STOREFRONT_OVERLAYS_HTML = `
  <footer class="border-t border-slate-200 bg-white px-4 sm:px-8 py-10">
    <div class="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
      <div>
        <span class="brand-wordmark">LEXOFRAG.</span>
        <p class="text-xs text-slate-500 mt-1">Heat-Resistant Automotive Fragrance • Malaysia</p>
      </div>
      <div class="flex flex-wrap gap-6 text-[11px] uppercase tracking-[0.16em] text-slate-600">
        <a href="index.html" class="hover:text-slate-900 cursor-pointer">Home</a>
        <a href="shop.html" class="hover:text-slate-900 cursor-pointer">Shop All</a>
        <a href="about.html" class="hover:text-slate-900 cursor-pointer">About</a>
        <a href="login.html" class="hover:text-slate-900 cursor-pointer">Admin / Owner Login</a>
      </div>
    </div>
  </footer>

  <!-- Slide-Over Minimal Navigation Menu Drawer -->
  <div id="store-menu-drawer" role="dialog" aria-modal="true" aria-label="Site menu" class="hidden fixed inset-0 z-50 bg-black/40">
    <div class="w-full max-w-xs bg-white h-full border-r border-slate-200 flex flex-col justify-between p-6">
      <div>
        <div class="flex items-center justify-between pb-5 border-b border-slate-200">
          <span class="brand-wordmark">LEXOFRAG.</span>
          <button type="button" onclick="toggleStoreMenu(false)" aria-label="Close menu" class="text-xs uppercase tracking-[0.16em] text-slate-500 hover:text-slate-900 cursor-pointer">
            Close ✕
          </button>
        </div>

        <nav class="mt-6 flex flex-col gap-4">
          <a href="index.html" data-nav="home" class="text-left text-sm uppercase tracking-[0.16em] text-slate-900 hover:underline cursor-pointer">Home</a>
          <a href="shop.html" data-nav="shop" class="text-left text-sm uppercase tracking-[0.16em] text-slate-900 hover:underline cursor-pointer">Shop All (18)</a>
          <a href="shop.html?filter=Signature" class="text-left text-sm uppercase tracking-[0.16em] text-slate-900 hover:underline cursor-pointer">Signature 50ml</a>
          <a href="shop.html?filter=Deluxe%20Edition" class="text-left text-sm uppercase tracking-[0.16em] text-slate-900 hover:underline cursor-pointer">Deluxe Edition</a>
          <a href="shop.html?filter=Hotel%20Edition" class="text-left text-sm uppercase tracking-[0.16em] text-slate-900 hover:underline cursor-pointer">Hotel Edition</a>
          <a href="shop.html?filter=Classic%20Edition" class="text-left text-sm uppercase tracking-[0.16em] text-slate-900 hover:underline cursor-pointer">Classic 10ml</a>
          <a href="about.html" data-nav="about" class="text-left text-sm uppercase tracking-[0.16em] text-slate-900 hover:underline cursor-pointer">About LexoFrag</a>
        </nav>
      </div>

      <div class="pt-5 border-t border-slate-200">
        <span class="block text-[10px] uppercase tracking-[0.16em] text-slate-400 mb-2">Internal Operations</span>
        <a href="login.html" class="w-full btn btn-ghost btn-sm block text-center">
          Admin / Owner Workspace →
        </a>
      </div>
    </div>
  </div>

  <!-- Quick-View / Product Detail Modal -->
  <div id="product-detail-modal" role="dialog" aria-modal="true" aria-labelledby="pdm-title" class="hidden fixed inset-0 z-50 bg-black/45 items-center justify-center p-4">
    <div class="w-full max-w-2xl bg-white border border-slate-900 overflow-hidden grid grid-cols-1 md:grid-cols-2">
      <div id="pdm-media" class="bg-[#f5f5f2] min-h-[260px] flex items-center justify-center border-b md:border-b-0 md:border-r border-slate-200"></div>
      <div class="p-6 flex flex-col justify-between">
        <div>
          <div class="flex items-start justify-between gap-2">
            <span id="pdm-edition" class="text-[10px] uppercase tracking-[0.18em] text-slate-500">Signature • 50ml</span>
            <button type="button" onclick="closeProductDetail()" class="text-xs uppercase tracking-[0.14em] text-slate-500 hover:text-slate-900 cursor-pointer">Close ✕</button>
          </div>
          <h3 id="pdm-title" class="text-xl font-normal normal-case tracking-normal text-slate-900 mt-2">Breezy Sea</h3>
          <div class="flex items-baseline gap-2.5 mt-2">
            <span id="pdm-sale" class="text-base font-medium text-blue-700">RM 15.34</span>
            <span id="pdm-regular" class="text-xs text-slate-400 line-through">RM 26.99</span>
          </div>
          <p id="pdm-notes" class="text-xs text-slate-600 leading-relaxed mt-4"></p>
          <p id="pdm-stock" class="text-[11px] uppercase tracking-[0.14em] text-emerald-700 mt-4"></p>
        </div>

        <div class="mt-6 pt-4 border-t border-slate-200">
          <button id="pdm-add-btn" type="button" class="btn btn-primary w-full">Add to Bag</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Slide-Over Shopping Bag & SULAM Charity Checkout Drawer -->
  <div id="bag-drawer" role="dialog" aria-modal="true" aria-label="Shopping bag" class="hidden fixed inset-0 z-50 bg-black/40 justify-end">
    <div class="w-full max-w-md bg-white h-full border-l border-slate-900 flex flex-col justify-between overflow-y-auto">
      <div class="p-5 sm:p-6">
        <div class="flex items-center justify-between pb-4 border-b border-slate-200">
          <div>
            <span class="text-[10px] uppercase tracking-[0.18em] text-slate-500 block">LexoFrag Online</span>
            <h3 class="text-base font-medium text-slate-900">Your Shopping Bag</h3>
          </div>
          <button type="button" onclick="toggleBagDrawer(false)" class="text-xs uppercase tracking-[0.14em] text-slate-500 hover:text-slate-900 cursor-pointer">Close ✕</button>
        </div>

        <ul id="bag-items-list" class="divide-y divide-slate-200 my-3"></ul>

        <!-- SULAM Micro-Donation Roundup Menu -->
        <div id="sulam-section" class="mt-4 pt-4 border-t border-slate-200">
          <span class="block text-[10px] uppercase tracking-[0.16em] text-blue-700 font-semibold">SULAM Community Initiative</span>
          <p class="text-xs text-slate-600 mt-1">Round up your order to support local student community projects:</p>
          <div class="grid grid-cols-3 gap-2 mt-2.5">
            <button type="button" data-sulam="none" onclick="setSulamOption('none')" class="sulam-btn btn btn-ghost btn-sm">No Roundup</button>
            <button type="button" data-sulam="roundup" onclick="setSulamOption('roundup')" class="sulam-btn btn btn-ghost btn-sm">Round Up</button>
            <button type="button" data-sulam="rm1" onclick="setSulamOption('rm1')" class="sulam-btn btn btn-ghost btn-sm">+ RM 1.00</button>
          </div>
        </div>

        <!-- Totals Breakdown -->
        <div id="bag-totals" class="mt-4 pt-4 border-t border-slate-200 space-y-1.5 text-xs">
          <div class="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span id="bag-subtotal">RM 0.00</span>
          </div>
          <div class="flex justify-between text-blue-700">
            <span>SULAM Community Donation</span>
            <span id="bag-donation">RM 0.00</span>
          </div>
          <div class="flex justify-between text-sm font-semibold text-slate-900 pt-2 border-t border-slate-200">
            <span>Total Payable</span>
            <span id="bag-grand-total">RM 0.00</span>
          </div>
        </div>

        <!-- Customer Checkout Form -->
        <form id="store-checkout-form" onsubmit="handleStoreCheckout(event)" class="mt-5 pt-5 border-t border-slate-200 space-y-3">
          <span class="block text-[10px] uppercase tracking-[0.16em] text-slate-500">Delivery Details</span>
          <input id="co-name" type="text" required placeholder="Full Name" class="w-full px-3 py-2 border border-slate-300 text-xs" />
          <input id="co-phone" type="text" required placeholder="Phone / WhatsApp (e.g. 012-345 6789)" class="w-full px-3 py-2 border border-slate-300 text-xs" />
          <input id="co-address" type="text" required placeholder="Delivery Address & Postcode" class="w-full px-3 py-2 border border-slate-300 text-xs" />
          <input id="co-notes" type="text" placeholder="Delivery notes (optional)" class="w-full px-3 py-2 border border-slate-300 text-xs" />

          <div id="checkout-feedback" role="status" aria-live="polite" class="hidden p-3 text-xs"></div>

          <button type="submit" class="btn btn-primary w-full">Place Order</button>
        </form>
      </div>
    </div>
  </div>
`;

const OPS_HEADER_HTML = `
  <header class="bg-white border-b border-slate-200 sticky top-0 z-30">
    <div class="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
      <div class="flex items-center gap-2.5 min-w-0">
        <a href="dashboard.html" class="flex items-center gap-2.5 min-w-0">
          <img src="images/logo.png" alt="LexoFrag" class="w-9 h-9 rounded-full shrink-0" />
          <div class="min-w-0">
            <h1 class="text-sm sm:text-base font-bold text-slate-900 truncate">LexoFrag Inventory</h1>
            <p id="active-user-badge" class="text-[11px] text-slate-500 truncate"></p>
          </div>
        </a>
        <nav class="flex items-center gap-1 ml-2 sm:ml-4 pl-2 sm:pl-4 border-l border-slate-200">
          <a href="dashboard.html" data-ops-tab="dashboard" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer">Stock Audit</a>
          <a href="orders.html" data-ops-tab="orders" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5">
            Orders <span id="orders-badge" class="hidden px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-blue-600 text-white">0</span>
          </a>
        </nav>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <a href="index.html" class="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition cursor-pointer">
          Storefront
        </a>
        <button
          type="button"
          onclick="handleLogout()"
          class="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition cursor-pointer">
          Sign out
        </button>
      </div>
    </div>
  </header>
`;

(function mountPageChrome() {
  const page = document.body.dataset.page;
  const shell = document.getElementById("storefront-shell");
  if (shell) {
    shell.insertAdjacentHTML("afterbegin", STOREFRONT_HEADER_HTML);
    shell.insertAdjacentHTML("beforeend", STOREFRONT_OVERLAYS_HTML);
    const activeLink = shell.querySelector(`#store-menu-drawer [data-nav="${page}"]`);
    if (activeLink) activeLink.classList.add("font-semibold", "underline");
    return;
  }

  const appView = document.getElementById("app-view");
  if (appView) {
    appView.insertAdjacentHTML("afterbegin", OPS_HEADER_HTML);
    appView.querySelectorAll("[data-ops-tab]").forEach(link => {
      const active = link.dataset.opsTab === page;
      link.classList.add(...(active ? ["bg-slate-900", "text-white"] : ["text-slate-600", "hover:bg-slate-100"]));
      if (active) link.setAttribute("aria-current", "page");
    });
  }
})();

function syncOldHeaderState() {
  const hdr = document.getElementById("storefront-header") || document.getElementById("store-header");
  const brand = document.getElementById("header-compact-brand");
  if (!hdr) return;
  const onHero = document.body.dataset.page === "home" && window.scrollY < window.innerHeight * 0.72;
  hdr.classList.toggle("is-hero", onHero);
  hdr.classList.toggle("is-solid", !onHero);
  hdr.classList.remove("is-transparent");
  if (brand) brand.classList.toggle("hidden", onHero);
}

// Kept as alias: other scripts may still call updateHeaderChrome().
function updateHeaderChrome() { syncOldHeaderState(); }

let _layoutScrollRaf = false;
// Scroll-driven header state only matters on the home page (hero overlay).
if (document.body.dataset.page === "home") window.addEventListener("scroll", () => {
  if (_layoutScrollRaf) return;
  _layoutScrollRaf = true;
  requestAnimationFrame(() => {
    syncOldHeaderState();
    _layoutScrollRaf = false;
  });
}, { passive: true });
window.addEventListener("DOMContentLoaded", syncOldHeaderState);

function toggleMenuDrawer(show) {
  toggleStoreMenu(show);
}

// Overlays (menu, product modal, bag, add-SKU): Esc / backdrop click closes, page scroll locks while open.
(function wireOverlays() {
  const closers = {
    "store-menu-drawer": () => toggleStoreMenu(false),
    "product-detail-modal": () => closeProductDetail(),
    "bag-drawer": () => toggleBagDrawer(false),
    "add-sku-modal": () => toggleAddSkuModal(false)
  };
  const els = Object.keys(closers).map(id => document.getElementById(id)).filter(Boolean);
  if (!els.length) return;
  const isOpen = el => !el.classList.contains("hidden");
  const syncLock = () => { document.body.style.overflow = els.some(isOpen) ? "hidden" : ""; };
  const obs = new MutationObserver(syncLock);
  els.forEach(el => {
    obs.observe(el, { attributes: true, attributeFilter: ["class"] });
    el.addEventListener("click", e => { if (e.target === el) closers[el.id](); });
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    const open = els.filter(isOpen).pop();
    if (open) closers[open.id]();
  });
})();
