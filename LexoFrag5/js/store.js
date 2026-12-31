/* =============================================================================
   LexoFrag — public storefront (index.html, shop.html, about.html)
   Hero carousel, transparent-over-hero header, catalogue grids, product modal,
   shopping bag drawer + SULAM micro-donation checkout.
   ============================================================================= */

// Signature 50ml and Classic 10ml product photography mappings.
const PRODUCT_IMAGES = {
  "10CE-MF": "images/10CE_MixedFruit.webp",
  "10CE-VI": "images/10CE_VanillaIce.webp",
  "10CE-SG": "images/10CE_SweetGummy.webp",
  "10DE-DA": "images/10DE_DarkApple.webp",
  "10DE-SS": "images/10DE_SnowySakura.webp",
  "10DE-FD": "images/10DE_FrostyDew.webp",
  "50SE-BS": "images/50SE_BreezySea.webp",
  "50SE-MF": "images/50SE_MixedFruit.webp",
  "50SE-SG": "images/50SE_SweetGummy.webp",
  "50SE-VI": "images/50SE_VanillaIce.webp",
  "50SE-WF": "images/50SE_WarmFloral.webp",
  "50DE-DA": "images/50DE_DarkApple.webp",
  "50DE-SS": "images/50DE_SnowySakura.webp",
  "50DE-FD": "images/50DE_FrostyDew.webp",
  "50DE-SR": "images/50DE_SoftRosie.webp",
  "50HE-BK": "images/50HE_BurjKhalifa.webp",
  "50HE-MH": "images/50HE_MarriotHotel.webp",
  "50HE-SL": "images/50HE_ShangriLux.webp"
};

const SCENT_NOTES = {
  "10CE-MF": "Tropical orchard fruit blend formulated for daily cabin freshness.",
  "10CE-VI": "Creamy Madagascar vanilla bean tempered for high cabin heat.",
  "10CE-SG": "Playful berry-sugar accord in a 10ml rearview hanging vessel.",
  "10DE-DA": "Crisp orchard green apple layered over subtle cedarwood.",
  "10DE-SS": "Delicate spring cherry blossom with a clean powdery dry-down.",
  "10DE-FD": "Cool morning mist, white tea leaf, and ozonic air.",
  "50SE-BS": "Signature 50ml frosted cobalt vessel. Crisp marine air, coastal salt mist, and mineral wood.",
  "50SE-MF": "Signature 50ml frosted cobalt vessel. Sun-ripened tropical fruits with a bright citrus lift.",
  "50SE-SG": "Signature 50ml frosted cobalt vessel. Sweet confectionary berry accord with a clean finish.",
  "50SE-VI": "Signature 50ml frosted cobalt vessel. Rich vanilla bean balanced against warm cabin air.",
  "50SE-WF": "Signature 50ml frosted cobalt vessel. Velvety white petals, soft amber warmth, and subtle musk.",
  "50DE-DA": "Concentrated 50ml reserve blend of dark red apple, crisp leaf, and warm woods.",
  "50DE-SS": "Concentrated 50ml reserve blend of Kyoto sakura petals and soft white musk.",
  "50DE-FD": "Concentrated 50ml reserve blend of chilled botanical dew and clean alpine air.",
  "50DE-SR": "Concentrated 50ml reserve blend of velvety red rose petals, morning dew, and soft musk.",
  "50HE-BK": "Hotel Edition 50ml reserve fragrance inspired by grand tower lobbies, crisp air, and refined woods.",
  "50HE-MH": "Hotel Edition 50ml reserve fragrance crafted for warm hospitality spaces, amber notes, and clean calm.",
  "50HE-SL": "Hotel Edition 50ml reserve fragrance blending luxury lounge warmth, soft florals, and smooth woods."
};

Object.assign(PRODUCT_IMAGES, {
  "LF-10C-MIX": "images/10CE_MixedFruit.webp",
  "LF-10C-VAN": "images/10CE_VanillaIce.webp",
  "LF-10C-GUM": "images/10CE_SweetGummy.webp"
});

function getCarouselStepWidth(track, slides) {
  const slideWidth = slides[0] ? slides[0].offsetWidth : 0;
  const gap = parseFloat(getComputedStyle(track).columnGap || getComputedStyle(track).gap) || 0;
  return slideWidth + gap;
}

function applyCarouselTranslate(track, slides, index, extraPx = 0) {
  const baseOffset = -index * getCarouselStepWidth(track, slides);
  track.style.transform = `translate3d(${baseOffset + extraPx}px, 0, 0)`;
}

let agingOffers = {};
function lineTotalFor(sku, qty) {
  const sale = Number(inventoryDB[sku].sale_price);
  const offer = agingOffers[sku];
  const aged = offer ? Math.min(qty, offer.qty) : 0;
  return aged * (offer ? Number(offer.price) : 0) + (qty - aged) * sale;
}
function agedLabel(sku) {
  const o = agingOffers[sku];
  return o ? `<span class="block text-[11px] font-semibold text-red-700 mt-1">Aged stock clearance: ${RM(o.price)} (${o.qty} only)</span>` : "";
}
async function loadAgingOffers() {
  const { data, error } = await sb.rpc("aging_offers");
  if (error) return;
  agingOffers = data;
  renderStoreCatalog();
  renderBagDrawer();
}
window.addEventListener("DOMContentLoaded", loadAgingOffers);

function renderStorefront() {
  renderStoreCatalog();
  updateBagBadge();
  updateHeaderChrome();
}


let shopFilter = "All";
let shoppingBag = (() => {
  if (SHARED_DEVICE_MODE) return [];
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.bag) || "null");
    return Array.isArray(saved) ? saved : [];
  } catch (e) { return []; }   // corrupt/blocked storage must not break the whole storefront
})();
let sulamOption = "none";

// -----------------------------------------------------------------------------
// TRANSPARENT HEADER OVER HERO (index.html only)
// -----------------------------------------------------------------------------
function updateHeaderScrollState() {
  if (typeof syncOldHeaderState === "function") syncOldHeaderState();
  const header = document.getElementById("storefront-header");
  if (!header) return;
  const onHero = document.body.dataset.page === "home" && window.scrollY < window.innerHeight * 0.72;
  header.classList.toggle("is-transparent", onHero);
}

// -----------------------------------------------------------------------------
// INTERACTIVE SCENT SPOTLIGHT CAROUSEL (index.html only)
// -----------------------------------------------------------------------------
let heroCurrentIndex = 0;
let heroAutoplayTimer = null;
let heroIsPlaying = true;
let heroProgrammaticScroll = false;
let heroProgrammaticTimer = null;
const HERO_AUTOPLAY_MS = 5000;

function updateHeroCarousel(targetIndex, { smooth = true } = {}) {
  const track = document.getElementById("hero-track");
  if (!track) return;
  const slides = Array.from(track.querySelectorAll(".hero-slide"));
  const dots = Array.from(document.querySelectorAll("#hero-dots .hero-dot"));
  if (!slides.length) return;

  heroCurrentIndex = ((targetIndex % slides.length) + slides.length) % slides.length;
  const activeSlide = slides[heroCurrentIndex];

  heroProgrammaticScroll = true;
  clearTimeout(heroProgrammaticTimer);
  heroProgrammaticTimer = setTimeout(() => { heroProgrammaticScroll = false; }, smooth ? 500 : 80);

  const targetLeft = activeSlide.offsetLeft - (track.clientWidth - activeSlide.offsetWidth) / 2;
  track.scrollTo({ left: Math.max(0, targetLeft), behavior: smooth ? "smooth" : "auto" });

  slides.forEach((s, idx) => s.classList.toggle("is-active", idx === heroCurrentIndex));
  dots.forEach((dot, idx) => {
    const active = idx === heroCurrentIndex;
    dot.classList.toggle("is-active", active);
    dot.setAttribute("aria-current", active ? "true" : "false");
    if (active) {
      const fill = dot.querySelector(".hero-dot-fill");
      if (fill) {
        fill.style.animation = "none";
        void fill.offsetWidth;
        fill.style.animation = "";
      }
    }
  });
}

let heroInView = true;

function startHeroAutoplay() {
  stopHeroAutoplay();
  if (!heroIsPlaying || !heroInView || document.hidden || !document.getElementById("hero-track")) return;
  heroAutoplayTimer = setInterval(() => updateHeroCarousel(heroCurrentIndex + 1), HERO_AUTOPLAY_MS);
}

function stopHeroAutoplay() {
  if (heroAutoplayTimer) {
    clearInterval(heroAutoplayTimer);
    heroAutoplayTimer = null;
  }
}

function toggleHeroPlay() {
  const carousel = document.getElementById("hero-carousel");
  const pauseIcon = document.getElementById("hero-icon-pause");
  const playIcon = document.getElementById("hero-icon-play");
  const toggleBtn = document.getElementById("hero-play-toggle");
  if (!carousel) return;

  heroIsPlaying = !heroIsPlaying;
  carousel.classList.toggle("is-paused", !heroIsPlaying);
  pauseIcon.classList.toggle("hidden", !heroIsPlaying);
  playIcon.classList.toggle("hidden", heroIsPlaying);
  toggleBtn.setAttribute("aria-label", heroIsPlaying ? "Pause campaign autoplay" : "Play campaign autoplay");

  if (heroIsPlaying) startHeroAutoplay();
  else stopHeroAutoplay();
}

function initHeroCarousel() {
  const track = document.getElementById("hero-track");
  if (!track) return;

  const slides = Array.from(track.querySelectorAll(".hero-slide"));
  const dots = Array.from(document.querySelectorAll("#hero-dots .hero-dot"));
  const playBtn = document.getElementById("hero-play-toggle");
  const prevBtn = document.getElementById("hero-prev-btn");
  const nextBtn = document.getElementById("hero-next-btn");

  dots.forEach(dot => {
    dot.addEventListener("click", () => {
      updateHeroCarousel(parseInt(dot.dataset.index, 10) || 0);
      if (heroIsPlaying) startHeroAutoplay();
    });
  });

  if (prevBtn) prevBtn.addEventListener("click", () => { updateHeroCarousel(heroCurrentIndex - 1); if (heroIsPlaying) startHeroAutoplay(); });
  if (nextBtn) nextBtn.addEventListener("click", () => { updateHeroCarousel(heroCurrentIndex + 1); if (heroIsPlaying) startHeroAutoplay(); });
  if (playBtn) playBtn.addEventListener("click", toggleHeroPlay);

  slides.forEach((slide, idx) => {
    slide.addEventListener("click", (e) => {
      if (e.target.closest("button, a")) return;
      if (idx !== heroCurrentIndex) {
        updateHeroCarousel(idx);
        if (heroIsPlaying) startHeroAutoplay();
      }
    });
  });

  let isDragging = false;
  let dragStartX = 0;
  let dragStartScroll = 0;

  track.addEventListener("mousedown", (e) => {
    if (e.target.closest("button, a")) return;
    isDragging = true;
    dragStartX = e.pageX;
    dragStartScroll = track.scrollLeft;
    track.classList.add("is-dragging");
    stopHeroAutoplay();
  });

  window.addEventListener("mousemove", (e) => {
    if (!isDragging) return;
    e.preventDefault();
    track.scrollLeft = dragStartScroll - (e.pageX - dragStartX) * 1.15;
  });

  window.addEventListener("mouseup", (e) => {
    if (!isDragging) return;
    isDragging = false;
    track.classList.remove("is-dragging");
    const delta = e.pageX - dragStartX;
    if (Math.abs(delta) > 45) updateHeroCarousel(heroCurrentIndex + (delta < 0 ? 1 : -1));
    else updateHeroCarousel(heroCurrentIndex);
    if (heroIsPlaying) startHeroAutoplay();
  });

  let scrollSyncTimer = null;
  track.addEventListener("scroll", () => {
    if (isDragging || heroProgrammaticScroll) return;
    clearTimeout(scrollSyncTimer);
    scrollSyncTimer = setTimeout(() => {
      const center = track.scrollLeft + track.clientWidth / 2;
      let closestIdx = heroCurrentIndex;
      let closestDist = Infinity;
      slides.forEach((s, idx) => {
        const dist = Math.abs((s.offsetLeft + s.offsetWidth / 2) - center);
        if (dist < closestDist) { closestDist = dist; closestIdx = idx; }
      });
      if (closestIdx !== heroCurrentIndex) {
        heroCurrentIndex = closestIdx;
        slides.forEach((s, idx) => s.classList.toggle("is-active", idx === heroCurrentIndex));
        dots.forEach((d, idx) => {
          d.classList.toggle("is-active", idx === heroCurrentIndex);
          d.setAttribute("aria-current", idx === heroCurrentIndex ? "true" : "false");
        });
      }
    }, 90);
  }, { passive: true });

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => updateHeroCarousel(heroCurrentIndex, { smooth: false }), 150);
  });

  // Only autoplay while the carousel is on screen and the tab is visible.
  const carouselEl = document.getElementById("hero-carousel");
  if (carouselEl && "IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      heroInView = entry.isIntersecting;
      if (heroInView) startHeroAutoplay(); else stopHeroAutoplay();
    }, { threshold: 0.2 }).observe(carouselEl);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopHeroAutoplay(); else startHeroAutoplay();
  });

  updateHeroCarousel(0, { smooth: false });
  startHeroAutoplay();
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) toggleHeroPlay();
}

// -----------------------------------------------------------------------------
// CATALOGUE GRIDS (index.html Signature strip + shop.html full index)
// -----------------------------------------------------------------------------
function toggleStoreMenu(open) {
  const drawer = document.getElementById("store-menu-drawer");
  if (!drawer) return;
  drawer.classList.toggle("hidden", !open);
  drawer.classList.toggle("flex", open);
}

function setShopFilter(filter) {
  shopFilter = filter;
  document.querySelectorAll("#shop-filters [data-filter]").forEach(btn => {
    btn.setAttribute("aria-pressed", btn.dataset.filter === filter ? "true" : "false");
  });
  renderStoreCatalog();
}

function productCardHTML(p) {
  const img = PRODUCT_IMAGES[p.sku];
  const outOfStock = p.stock <= 0;
  const mediaHTML = img
    ? `<img src="${safeUrl(img)}" alt="${esc(p.name)}" loading="lazy" decoding="async" />`
    : `<div class="product-media-blank" aria-hidden="true"></div>`;

  return `
    <article class="product-card">
      <div data-sku="${esc(p.sku)}" onclick="openProductDetail(this.dataset.sku)" role="button" tabindex="0" aria-label="View ${esc(p.name)}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openProductDetail(this.dataset.sku)}" class="product-media cursor-pointer">
        ${mediaHTML}
        ${outOfStock ? `<span class="sold-out-tag">Sold Out</span>` : ""}
      </div>
      <div class="p-4 flex-1 flex flex-col justify-between gap-3">
        <div data-sku="${esc(p.sku)}" onclick="openProductDetail(this.dataset.sku)" class="cursor-pointer">
          <span class="block text-[10px] uppercase tracking-[0.14em] text-slate-500">${esc(p.line)} • ${p.size_ml}ml</span>
          <h4 class="text-sm font-medium text-slate-900 mt-0.5">${esc(p.name)}</h4>
          <div class="flex items-baseline gap-2 mt-1.5">
            <span class="text-xs font-semibold text-blue-700">${RM(p.sale_price)}</span>
            <span class="text-[11px] text-slate-400 line-through">${RM(p.regular_price)}</span>
          </div>
          ${agedLabel(p.sku)}
        </div>
        <button
          type="button"
          ${outOfStock ? "disabled" : ""}
          data-sku="${esc(p.sku)}" onclick="addToBag(this.dataset.sku, 1)"
          class="btn ${outOfStock ? "btn-ghost opacity-50 cursor-not-allowed" : "btn-primary"} btn-sm w-full">
          ${outOfStock ? "Out of Stock" : "Add to Bag"}
        </button>
      </div>
    </article>
  `;
}

function renderStoreCatalog() {
  const products = Object.values(inventoryDB);

  const sigGrid = document.getElementById("home-signature-grid");
  if (sigGrid) {
    const sigItems = products.filter(p => p.line === "Signature");
    sigGrid.innerHTML = sigItems.map(productCardHTML).join("");
  }

  const shopGrid = document.getElementById("shop-catalog-grid");
  if (shopGrid) {
    const filtered = products.filter(p => {
      if (shopFilter === "All") return true;
      if (shopFilter === "10" || shopFilter === "50") return String(p.size_ml) === shopFilter;
      return p.line === shopFilter;
    });
    shopGrid.innerHTML = filtered.map(productCardHTML).join("");
  }
}

// -----------------------------------------------------------------------------
// PRODUCT DETAIL MODAL
// -----------------------------------------------------------------------------
function openProductDetail(sku) {
  const p = inventoryDB[sku];
  if (!p) return;
  const img = PRODUCT_IMAGES[p.sku];
  const media = document.getElementById("pdm-media");
  media.innerHTML = img
    ? `<img src="${safeUrl(img)}" alt="${esc(p.name)}" class="w-full h-full object-cover" />`
    : `<div class="w-full h-64 bg-[#f5f5f2]" aria-hidden="true"></div>`;

  document.getElementById("pdm-edition").textContent = `${p.line} • ${p.size_ml}ml`;
  document.getElementById("pdm-title").textContent = p.name;
  document.getElementById("pdm-sale").textContent = RM(p.sale_price);
  document.getElementById("pdm-regular").textContent = RM(p.regular_price);
  document.getElementById("pdm-notes").textContent = SCENT_NOTES[p.sku] || "Heat-stabilized automotive fragrance.";
  const offer = agingOffers[p.sku];
  if (offer) document.getElementById("pdm-notes").textContent += ` Aged stock clearance: ${RM(offer.price)} for ${offer.qty} unit(s).`;
  
  const stockEl = document.getElementById("pdm-stock");
  const addBtn = document.getElementById("pdm-add-btn");
  if (p.stock > 0) {
    stockEl.textContent = `In Stock (${p.stock} bottles ready to ship)`;
    stockEl.className = "text-[11px] uppercase tracking-[0.14em] text-emerald-700 mt-4";
    addBtn.disabled = false;
    addBtn.textContent = "Add to Bag";
    addBtn.onclick = () => { addToBag(p.sku, 1); closeProductDetail(); };
  } else {
    stockEl.textContent = "Currently Sold Out";
    stockEl.className = "text-[11px] uppercase tracking-[0.14em] text-red-600 mt-4";
    addBtn.disabled = true;
    addBtn.textContent = "Out of Stock";
  }

  const modal = document.getElementById("product-detail-modal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeProductDetail() {
  const modal = document.getElementById("product-detail-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

// -----------------------------------------------------------------------------
// SHOPPING BAG & SULAM MICRO-DONATION ROUNDUP
// -----------------------------------------------------------------------------
function persistBag() {
  if (!SHARED_DEVICE_MODE) {
    try { localStorage.setItem(STORAGE_KEYS.bag, JSON.stringify(shoppingBag)); } catch (e) {}
  }
  updateBagBadge();
}

function updateBagBadge() {
  const count = shoppingBag.reduce((s, item) => s + item.qty, 0);
  document.querySelectorAll("#bag-count").forEach(el => { el.textContent = count; });
}

function addToBag(sku, qty = 1) {
  const p = inventoryDB[sku];
  if (!p || p.stock <= 0) return;
  const existing = shoppingBag.find(i => i.sku === sku);
  const currentQty = existing ? existing.qty : 0;
  const nextQty = Math.min(p.stock, currentQty + qty);
  if (existing) existing.qty = nextQty;
  else shoppingBag.push({ sku, qty: nextQty });
  persistBag();
  toggleBagDrawer(true);
}

function updateBagQty(sku, delta) {
  const p = inventoryDB[sku];
  const idx = shoppingBag.findIndex(i => i.sku === sku);
  if (idx === -1) return;
  const maxStock = p ? p.stock : 99;
  const next = shoppingBag[idx].qty + delta;
  if (next <= 0) shoppingBag.splice(idx, 1);
  else shoppingBag[idx].qty = Math.min(maxStock, next);
  persistBag();
  renderBagDrawer();
}

function setSulamOption(opt) {
  sulamOption = opt;
  renderBagDrawer();
}

function computeBagTotals() {
  const subtotal = shoppingBag.reduce((sum, item) => {
    const p = inventoryDB[item.sku];
    return sum + (p ? lineTotalFor(item.sku, item.qty) : 0);
  }, 0);

  let donation = 0;
  if (subtotal > 0) {
    if (sulamOption === "rm1") {
      donation = 1.00;
    } else if (sulamOption === "roundup") {
      const ceilRinggit = Math.ceil(subtotal);
      donation = +(ceilRinggit - subtotal).toFixed(2);
      if (donation === 0) donation = 1.00;
    }
  }
  return {
    subtotal: +subtotal.toFixed(2),
    donation: +donation.toFixed(2),
    grandTotal: +(subtotal + donation).toFixed(2)
  };
}

function toggleBagDrawer(open) {
  const drawer = document.getElementById("bag-drawer");
  if (!drawer) return;
  if (open) {
    const fb = document.getElementById("checkout-feedback");
    if (fb) fb.classList.add("hidden");
    renderBagDrawer();
    drawer.classList.remove("hidden");
    drawer.classList.add("flex");
  } else {
    drawer.classList.add("hidden");
    drawer.classList.remove("flex");
  }
}

function renderBagDrawer() {
  const list = document.getElementById("bag-items-list");
  if (!list) return;

  document.querySelectorAll(".sulam-btn").forEach(btn => {
    btn.setAttribute("aria-pressed", btn.dataset.sulam === sulamOption ? "true" : "false");
  });

  if (shoppingBag.length === 0) {
    list.innerHTML = `<li class="py-8 text-center text-xs text-slate-500">Your shopping bag is currently empty.</li>`;
  } else {
    list.innerHTML = shoppingBag.map(item => {
      const p = inventoryDB[item.sku];
      if (!p) return "";
      const lineTotal = lineTotalFor(item.sku, item.qty);
      return `
        <li class="py-3 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <span class="block text-xs font-medium text-slate-900 truncate">${esc(p.name)}</span>
            <span class="block text-[11px] text-slate-500">${RM(p.sale_price)} each</span>
            ${agedLabel(item.sku)}
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" data-sku="${esc(item.sku)}" onclick="updateBagQty(this.dataset.sku, -1)" class="w-6 h-6 border border-slate-300 text-xs font-bold cursor-pointer">−</button>
            <span class="text-xs font-semibold w-4 text-center">${item.qty}</span>
            <button type="button" data-sku="${esc(item.sku)}" onclick="updateBagQty(this.dataset.sku, 1)" class="w-6 h-6 border border-slate-300 text-xs font-bold cursor-pointer">+</button>
            <span class="text-xs font-semibold text-slate-900 w-16 text-right">${RM(lineTotal)}</span>
          </div>
        </li>
      `;
    }).join("");
  }

  const totals = computeBagTotals();
  document.getElementById("bag-subtotal").textContent = RM(totals.subtotal);
  document.getElementById("bag-donation").textContent = RM(totals.donation);
  document.getElementById("bag-grand-total").textContent = RM(totals.grandTotal);
  const orderBtn = document.querySelector('#store-checkout-form button[type="submit"]');
  if (orderBtn) orderBtn.disabled = shoppingBag.length === 0;
}

// -----------------------------------------------------------------------------
// PUBLIC STOREFRONT CHECKOUT (Supabase is the only order database)
// -----------------------------------------------------------------------------
// Bot check on checkout. Paste your Turnstile *site key*; "" disables it.
const CHECKOUT_SITE_KEY = "0x4AAAAAAHLBug4s7aJxI5cm";
let checkoutToken = "", checkoutWidget = null;
function loadCheckoutCaptcha() {
  if (!CHECKOUT_SITE_KEY || !document.getElementById("checkout-captcha")) return;
  const s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  s.onload = () => {
    checkoutWidget = window.turnstile.render("#checkout-captcha", {
      sitekey: CHECKOUT_SITE_KEY,
      callback: (t) => { checkoutToken = t; },
      "expired-callback": () => { checkoutToken = ""; }
    });
  };
  document.head.appendChild(s);
}

async function handleStoreCheckout(event) {
  event.preventDefault();
  const fb = document.getElementById("checkout-feedback");
  const showFb = (msg, ok) => {
    fb.textContent = msg;
    fb.className = "p-3 text-xs font-medium " + (ok
      ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
      : "bg-red-50 border border-red-200 text-red-700");
    fb.classList.remove("hidden");
  };

  if (shoppingBag.length === 0) return showFb("Please add at least one fragrance to your bag.", false);
  if (!apiOnline) return showFb("Our ordering service is temporarily unavailable. Your order was not submitted. Please try again later.", false);

  for (const item of shoppingBag) {
    const p = inventoryDB[item.sku];
    if (!p || p.stock < item.qty) {
      return showFb(`Sorry, "${p ? p.name : item.sku}" only has ${p ? p.stock : 0} left in stock.`, false);
    }
  }

  const totals = computeBagTotals();
  const customer_name = document.getElementById("co-name").value.trim();
  const phone = document.getElementById("co-phone").value.trim();
    const val = (id) => document.getElementById(id).value.trim();
  const email = val("co-email");
  const line1 = val("co-line1"), line2 = val("co-line2");
  const postcode = val("co-postcode"), city = val("co-city"), state = val("co-state");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showFb("Please enter a valid email address.", false);
  if (!line1 || !city || !state) return showFb("Please complete your address, city and state.", false);
  if (!/^[0-9]{5}$/.test(postcode)) return showFb("Please enter your 5-digit postcode.", false);
  const address = [line1, line2, `${postcode} ${city}`, state, val("co-country")].filter(Boolean).join(", ");
  const userNotes = document.getElementById("co-notes").value.trim();
  const donationNote = totals.donation > 0 ? `[SULAM Donation: ${RM(totals.donation)}]` : "";
  const notes = [donationNote, userNotes].filter(Boolean).join(" ");

  const orderItems = shoppingBag.map(item => {
    const p = inventoryDB[item.sku];
    return { sku: item.sku, name: p.name, qty: item.qty, price: Number(p.sale_price), unit_price: Number(p.sale_price) };
  });

  if (CHECKOUT_SITE_KEY && !checkoutToken) return showFb("Please complete the security check first.", false);

  try {
    const res = await api("public_order", { captchaToken: checkoutToken, customer_name, phone, email, address, notes, donation: totals.donation, items: orderItems });
    try {
      const pub = await api("public_catalog");
      inventoryDB = {};
      pub.products.forEach(p => { inventoryDB[p.sku] = p; });
    } catch (e) { console.error("Order saved, but catalogue refresh failed:", e); }
    showFb(`Thank you, ${customer_name}. Order ${res.order_no} received (${RM(totals.grandTotal)}). A summary will be emailed to you.`, true);
  } catch (e) {
    return showFb(e.message || "Unable to submit your order. Please try again.", false);
  } finally {
    // tokens are single-use
    if (checkoutWidget !== null) { checkoutToken = ""; window.turnstile.reset(checkoutWidget); }
  }

  persistDB();
  shoppingBag = [];
  sulamOption = "none";
  persistBag();
  renderBagDrawer();
  event.target.reset();
}

// -----------------------------------------------------------------------------
// BOOT
// -----------------------------------------------------------------------------
window.addEventListener("DOMContentLoaded", async () => {
  // Interactive parts first, so the page responds before the network call returns.
  loadCheckoutCaptcha();
  updateBagBadge();
  updateHeaderScrollState();
  initHeroCarousel();

  // shop.html?filter=... preselects an edition or bottle size.
  const urlFilter = new URLSearchParams(window.location.search).get("filter");
  const applyFilterAndRender = () => {
    if (urlFilter && document.getElementById("shop-filters")) setShopFilter(urlFilter);
    else renderStoreCatalog();
  };

  try { applyFilterAndRender(); } catch (e) {}   // paint cached catalogue (if any) immediately
  await initData({ withSession: false });
  onInventoryChange(renderStoreCatalog);
  updateBagBadge();
  applyFilterAndRender();
});

handleStoreCheckout = guardBusy(handleStoreCheckout);
