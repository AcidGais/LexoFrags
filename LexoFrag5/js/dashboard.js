/* =============================================================================
   LexoFrag — Stock Audit page (dashboard.html)
   Camera barcode scanner, stock adjuster, rack table, Add SKU modal, audit log.
   ============================================================================= */

let loadedStock = null;   // stock shown when the product was loaded
let selectedSKU = "";   // starts empty; the first live product is selected on load (the old default SKU no longer exists)
let html5QrCode = null;
let isScanning = false;
let availableCameras = [];
let currentCameraIndex = 0;
let cameraBusy = false;
let lastScanCode = "";
let lastScanAt = 0;

let scanWatchdogTimer = null;
let lastDecodedTimestamp = 0;
let decodeErrorCount = 0;
let lookupScrollEnabled = false;
let currentFacingMode = "environment";

// Scanner library is loaded on demand (and prefetched when idle) instead of blocking page load.
let scannerLibPromise = null;
function loadScannerLib() {
  if (typeof Html5Qrcode !== "undefined") return Promise.resolve(true);
  if (scannerLibPromise) return scannerLibPromise;
  const load = (src, integrity) => new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    if (integrity) el.integrity = integrity;
    el.crossOrigin = "anonymous";
    el.referrerPolicy = "no-referrer";
    el.onload = resolve;
    el.onerror = () => { el.remove(); reject(new Error("load failed")); };
    document.head.appendChild(el);
  });
  scannerLibPromise = load(
    "https://cdnjs.cloudflare.com/ajax/libs/html5-qrcode/2.3.8/html5-qrcode.min.js",
    "sha512-r6rDA7W6ZeQhvl8S7yRVQUKVHdexq+GAlNkNNqVC7YyIV+NwqCTJe2hDWCiffTyRNOeGEzRRJ9ifvethqHMdKA=="
  )
    .catch(() => load("https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js"))
    .then(() => true)
    .catch(() => { scannerLibPromise = null; return false; });
  return scannerLibPromise;
}

function isMobileScannerDevice() {
  if (navigator.userAgentData && typeof navigator.userAgentData.mobile === "boolean") {
    return navigator.userAgentData.mobile;
  }
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && window.innerWidth < 1024);
}

let lastHintKey = "";

function setScannerHint(message, isWarning = false) {
  const alertBox = document.getElementById("camera-alert");
  if (!alertBox) return;
  if (!message) {
    alertBox.classList.add("hidden");
    lastHintKey = "";
    return;
  }
  const hintKey = (isWarning ? "w:" : "e:") + message;
  if (hintKey === lastHintKey && !alertBox.classList.contains("hidden")) return; // no DOM write per frame
  lastHintKey = hintKey;
  alertBox.textContent = message;
  alertBox.classList.remove("hidden");
  if (isWarning) {
    alertBox.classList.remove("bg-red-50", "text-red-700", "border-red-200");
    alertBox.classList.add("bg-amber-50", "text-amber-800", "border-amber-200");
  } else {
    alertBox.classList.remove("bg-amber-50", "text-amber-800", "border-amber-200");
    alertBox.classList.add("bg-red-50", "text-red-700", "border-red-200");
  }
}

function clearScannerWatchdog() {
  if (scanWatchdogTimer) {
    clearInterval(scanWatchdogTimer);
    scanWatchdogTimer = null;
  }
  decodeErrorCount = 0;
}

function startScannerWatchdog() {
  clearScannerWatchdog();
  lastDecodedTimestamp = Date.now();
  scanWatchdogTimer = setInterval(() => {
    if (!isScanning) return;
    if (Date.now() - lastDecodedTimestamp >= 5000 && decodeErrorCount > 15) {
      setScannerHint(
        "No barcode detected yet: Hold the Code 128 label flat 15–25 cm from the camera with both white margins visible, avoid screen/plastic glare, or enter the SKU manually below.",
        true
      );
    }
  }, 2000);
}

function handleScanFrameError(errorMessage) {
  decodeErrorCount++;
  const msg = String(errorMessage || "");
  if (msg && !msg.includes("NotFoundException") && !msg.includes("No MultiFormat Readers")) {
    setScannerHint(`Scanner read error: ${msg}`, false);
  }
}

async function applyMobileScannerZoom() {
  if (isMobileScannerDevice() && html5QrCode) {
    try {
      const track = html5QrCode.getRunningTrackCameraCapabilities();
      const zoom = track.zoomFeature();
      if (zoom.isSupported()) {
        await zoom.apply(Math.min(1.6, zoom.max()));
      }
    } catch (e) {}
  }
}

function scrollToLookupResult() {
  if (!lookupScrollEnabled) return;
  const notFound = document.getElementById("not-found-card");
  const isMissing = notFound && !notFound.classList.contains("hidden");
  const target = isMissing ? notFound : document.getElementById("product-card");
  if (!target) return;
  target.style.scrollMarginTop = "76px";
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  if (!isMissing) {
    target.animate(
      [
        { boxShadow: "0 0 0 0 rgba(0, 1, 207, 0)", borderColor: "#0001cf" },
        { boxShadow: "0 0 0 5px rgba(0, 1, 207, 0.16)", borderColor: "#0001cf" },
        { boxShadow: "0 0 0 0 rgba(0, 1, 207, 0)", borderColor: "" }
      ],
      { duration: 900, easing: "ease-out" }
    );
  }
}

function renderAuditFeed(entries) {
  const log = document.getElementById("audit-log");
  if (!entries || entries.length === 0) {
    log.innerHTML = '<li class="py-2 text-center text-slate-400">No stock updates recorded in this session yet.</li>';
    return;
  }
  log.innerHTML = entries.map(a => {
    const sign = a.diff >= 0 ? "+" : "";
    const diffColor = a.diff >= 0 ? "text-emerald-600" : "text-red-600";
    return `<li class="flex items-center justify-between py-2 px-3 rounded-lg bg-slate-50 border border-slate-200/80">
      <span><strong class="font-mono text-slate-900">${esc(a.sku)}</strong> • ${esc(a.actor)} (${esc(a.time_label)})</span>
      <span class="font-semibold ${diffColor}">${a.old_stock} → ${a.new_stock} (${sign}${a.diff})</span>
    </li>`;
  }).join("");
}

function renderAuditLog() {
  renderAuditFeed(getOfflineAudit());
}

// -----------------------------------------------------------------------------
// CAMERA BARCODE SCANNER
// -----------------------------------------------------------------------------
function resetScannerUI() {
  clearScannerWatchdog();
  const btn = document.getElementById("toggle-camera-btn");
  const flipBtn = document.getElementById("flip-camera-btn");
  const placeholder = document.getElementById("camera-placeholder");
  isScanning = false;
  btn.textContent = "Start Camera";
  btn.className = "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition cursor-pointer";
  flipBtn.classList.add("hidden");
  placeholder.classList.remove("hidden");
}

async function startCameraWithIndex(index) {
  const alertBox = document.getElementById("camera-alert");
  const placeholder = document.getElementById("camera-placeholder");
  const btn = document.getElementById("toggle-camera-btn");
  const flipBtn = document.getElementById("flip-camera-btn");
  alertBox.classList.add("hidden");

  if (!html5QrCode) {
    html5QrCode = new Html5Qrcode("reader");
  }

  const config = {
    fps: 12,
    qrbox: (viewfinderWidth, viewfinderHeight) => ({
      width: Math.max(50, Math.min(340, Math.floor(viewfinderWidth * 0.85))),
      height: Math.max(50, Math.min(180, Math.floor(viewfinderHeight * 0.55)))
    }),
    experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    formatsToSupport: [
      Html5QrcodeSupportedFormats.CODE_128,
      Html5QrcodeSupportedFormats.EAN_13,
      Html5QrcodeSupportedFormats.QR_CODE
    ]
  };

  const onDecode = (decodedText) => {
    const code = decodedText.trim().toUpperCase();
    const now = Date.now();
    lastDecodedTimestamp = now;
    decodeErrorCount = 0;
    if (code === lastScanCode && now - lastScanAt < 1500) return;
    lastScanCode = code;
    lastScanAt = now;
    lookupBarcode(code, { fromCamera: true });
    if (navigator.vibrate) navigator.vibrate(100);
  };

  const cameraTarget = availableCameras.length > 0
    ? availableCameras[index].id
    : { facingMode: currentFacingMode };

  await html5QrCode.start(cameraTarget, config, onDecode, handleScanFrameError);
  isScanning = true;
  await applyMobileScannerZoom();
  startScannerWatchdog();
  placeholder.classList.add("hidden");
  btn.textContent = "Stop Camera";
  btn.className = "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-red-600 hover:bg-red-700 text-white shadow-2xs transition cursor-pointer";
  if (availableCameras.length > 1) flipBtn.classList.remove("hidden");
}

async function toggleCamera() {
  if (cameraBusy) return;
  cameraBusy = true;
  const alertBox = document.getElementById("camera-alert");
  alertBox.classList.add("hidden");

  try {
    if (isScanning && html5QrCode) {
      try { await html5QrCode.stop(); } catch (e) {}
      resetScannerUI();
      return;
    }

    if (!(await loadScannerLib())) {
      alertBox.textContent = "Barcode scanner library failed to load. Check internet connection or use Manual SKU Entry below.";
      alertBox.classList.remove("hidden");
      return;
    }

    if (availableCameras.length === 0) {   // cached after first successful lookup
      try {
        availableCameras = await Html5Qrcode.getCameras();
      } catch (e) {
        availableCameras = [];
      }
    }
    const backIdx = availableCameras.findIndex(c => /back|rear|environment/i.test(c.label));
    currentCameraIndex = backIdx >= 0 ? backIdx : 0;
    currentFacingMode = currentCameraIndex === 0 ? "environment" : "user";
    await startCameraWithIndex(currentCameraIndex);
  } catch (err) {
    resetScannerUI();
    alertBox.textContent = "Camera unavailable or permission denied. Use Manual SKU Entry or QA Quick Simulate buttons below.";
    alertBox.classList.remove("hidden");
  } finally {
    cameraBusy = false;
  }
}

async function flipCamera() {
  if (cameraBusy || !isScanning || availableCameras.length < 2) return;
  cameraBusy = true;
  const alertBox = document.getElementById("camera-alert");
  try {
    clearScannerWatchdog();
    await html5QrCode.stop();
    isScanning = false;
    currentCameraIndex = (currentCameraIndex + 1) % availableCameras.length;
    currentFacingMode = /front|user|face/i.test(availableCameras[currentCameraIndex].label) ? "user" : "environment";
    await startCameraWithIndex(currentCameraIndex);
  } catch (err) {
    resetScannerUI();
    alertBox.textContent = "Unable to switch camera. Tap Start Camera to retry.";
    alertBox.classList.remove("hidden");
  } finally {
    cameraBusy = false;
  }
}

// -----------------------------------------------------------------------------
// BARCODE LOOKUP & PRODUCT DISPLAY
// -----------------------------------------------------------------------------
function handleManualLookup(event) {
  event.preventDefault();
  const code = document.getElementById("manual-sku").value.trim().toUpperCase();
  if (code) lookupBarcode(code);
}

function focusProductCard() {
  const card = document.getElementById("product-card");
  if (!card) return;
  card.classList.add("ring-2", "ring-emerald-500");
  setTimeout(() => card.classList.remove("ring-2", "ring-emerald-500"), 900);
}

async function lookupBarcode(rawCode, { fromCamera = false } = {}) {
  const code = rawCode.trim().toUpperCase();
  let item = inventoryDB[code];
  if (!item && apiOnline) {
    try {
      const res = await api("lookup", { code });
      if (res.product) { inventoryDB[code] = res.product; item = res.product; }
    } catch (e) {}
  }
  const notFoundCard = document.getElementById("not-found-card");
  const productCard = document.getElementById("product-card");
  const feedback = document.getElementById("save-feedback");
  feedback.classList.add("hidden");

  if (!item) {
    document.getElementById("not-found-text").textContent =
      `Barcode "${code}" is not registered in the LexoFrag inventory database.`;
    notFoundCard.classList.remove("hidden");
    productCard.classList.add("opacity-50");
    scrollToLookupResult();
    return;
  }

  notFoundCard.classList.add("hidden");
  productCard.classList.remove("opacity-50");
  selectedSKU = code;
  loadedStock = item.stock;

  document.getElementById("sku-badge").textContent = item.sku;
  document.getElementById("product-name").textContent = item.name;
  document.getElementById("product-meta").textContent =
    `Heat-Resistant Liquid Formula • ${item.line} ${item.size_ml}ml • ${item.rack}`;
  document.getElementById("current-stock-display").textContent = item.stock;
  document.getElementById("stock-input").value = item.stock;
  document.getElementById("manual-sku").value = item.sku;

  if (fromCamera) {
    focusProductCard();
  }
  scrollToLookupResult();
}

// -----------------------------------------------------------------------------
// QUANTITY ADJUSTER & SAVE
// -----------------------------------------------------------------------------
function stepQuantity(delta) {
  const input = document.getElementById("stock-input");
  const current = parseInt(input.value, 10) || 0;
  input.value = Math.max(0, current + delta);
}

function handleDirectInput() {
  const input = document.getElementById("stock-input");
  if (input.value !== "" && parseInt(input.value, 10) < 0) {
    input.value = 0;
  }
}

async function saveStockUpdate() {
  const item = inventoryDB[selectedSKU];
  if (!item) return;

  const input = document.getElementById("stock-input");
  const parsed = parseInt(input.value, 10);
  const feedback = document.getElementById("save-feedback");

  if (isNaN(parsed) || parsed < 0) {
    feedback.textContent = "Error: Stock quantity cannot be negative or empty.";
    feedback.className = "mt-3 p-3 rounded-xl text-xs font-semibold bg-red-50 border border-red-200 text-red-700";
    feedback.classList.remove("hidden");
    return;
  }

  const oldVal = loadedStock;
  const diff = parsed - oldVal;
  if (!apiOnline) {
    feedback.textContent = "Supabase is unavailable. Stock was not changed.";
    feedback.className = "mt-3 p-3 rounded-xl text-xs font-semibold bg-red-50 border border-red-200 text-red-700";
    feedback.classList.remove("hidden");
    return;
  }

  try {
    await api("save", { sku: selectedSKU, new_stock: parsed, expected: oldVal });
    loadedStock = parsed;
    await syncFromServer();
  } catch (e) {
    if (e.message.includes("Stock changed")) {   // reload the latest figure before showing why
      try { await syncFromServer(); await lookupBarcode(selectedSKU); } catch (_) {}
    }
    feedback.textContent = "Error: " + e.message;
    feedback.className = "mt-3 p-3 rounded-xl text-xs font-semibold bg-red-50 border border-red-200 text-red-700";
    feedback.classList.remove("hidden");
    return;
  }

  document.getElementById("current-stock-display").textContent = parsed;
  persistDB();

  const sign = diff >= 0 ? "+" : "";
  feedback.textContent = `Saved: ${item.name} updated from ${oldVal} → ${parsed} (${sign}${diff} units).`;
  feedback.className = "mt-3 p-3 rounded-xl text-xs font-semibold bg-emerald-50 border border-emerald-200 text-emerald-700";
  feedback.classList.remove("hidden");
}

// -----------------------------------------------------------------------------
// INVENTORY TABLE & KPI CARDS
// -----------------------------------------------------------------------------
let _invFilterTimer = null;
function debouncedRefreshInventory() {
  clearTimeout(_invFilterTimer);
  _invFilterTimer = setTimeout(refreshInventoryUI, 150);
}

function refreshInventoryUI() {
  const items = Object.values(inventoryDB);
  const totalSKUs = items.length;
  const totalUnits = items.reduce((sum, i) => sum + i.stock, 0);
  const lowStockCount = items.filter(i => i.stock <= 5).length;

  document.getElementById("kpi-total-skus").textContent = totalSKUs;
  document.getElementById("kpi-total-units").textContent = totalUnits;
  document.getElementById("kpi-low-stock").textContent = lowStockCount;

  const q = ((document.getElementById("inv-filter") || {}).value || "").trim().toLowerCase();
  const visible = q ? items.filter(i => (i.sku + " " + i.name + " " + i.rack).toLowerCase().includes(q)) : items;

  const tbody = document.getElementById("inventory-table-body");
  tbody.innerHTML = visible.map(item => {
    const badgeClass = item.stock <= 5
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";
    return `
      <tr data-sku="${esc(item.sku)}" onclick="lookupBarcode(this.dataset.sku); focusProductCard();" class="hover:bg-slate-50 cursor-pointer transition">
        <td class="py-2.5 pr-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
          <button type="button" onclick="toggleSku(event, this)" aria-expanded="${openSkus.has(item.sku)}" aria-label="Show batches for ${esc(item.sku)}" class="w-7 h-7 mr-1 rounded-md hover:bg-slate-200 cursor-pointer">${openSkus.has(item.sku) ? "▾" : "▸"}</button>${esc(item.sku)}
        </td>
        <td class="py-2.5 px-2 text-slate-700">${esc(item.name)}${typeof batchFlag === "function" ? batchFlag(item.sku) : ""}</td>       
        <td class="py-2.5 px-2 text-slate-500">${esc(item.rack)}</td>
        <td class="py-2.5 pl-2 text-right">
          <span class="inline-block px-2 py-0.5 rounded-md font-bold border ${badgeClass}">
            ${item.stock}
          </span>
        </td>
      </tr>
      ${batchDetailRow(item.sku)}
    `;
  }).join("");
}

// -----------------------------------------------------------------------------
// ADD NEW SKU MODAL (OWNER ONLY)
// -----------------------------------------------------------------------------
function toggleAddSkuModal(show) {
  if (show && !isOwnerUser()) return;
  const modal = document.getElementById("add-sku-modal");
  if (show) {
    showAddSkuError("");
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  } else {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }
}

function showAddSkuError(msg) {
  const box = document.getElementById("add-sku-feedback");
  if (!box) { if (msg) alert(msg); return; }
  if (!msg) { box.classList.add("hidden"); return; }
  box.textContent = msg;
  box.classList.remove("hidden");
}

async function handleAddNewSku(event) {
  event.preventDefault();
  if (!isOwnerUser()) return;

  const code = document.getElementById("new-sku-code").value.trim().toUpperCase();
  const name = document.getElementById("new-sku-name").value.trim();
  const rack = document.getElementById("new-sku-rack").value.trim();
  const stock = Math.max(0, parseInt(document.getElementById("new-sku-stock").value, 10) || 0);
  const line = document.getElementById("new-sku-line").value;
  const size_ml = Math.max(1, parseInt(document.getElementById("new-sku-size").value, 10) || 10);
  const regular_price = Math.max(0, parseFloat(document.getElementById("new-sku-regular").value) || 0);
  const sale_price = Math.max(0, parseFloat(document.getElementById("new-sku-sale").value) || 0);
  if (!code || !name) return;
  showAddSkuError("");
  if (!apiOnline) { showAddSkuError("Supabase is unavailable. The product was not added."); return; }

  try {
    await api("add", { code, name, rack, stock, line, size_ml, regular_price, sale_price });
    await syncFromServer();
  } catch (e) {
    showAddSkuError(e.message);
    return;
  }

  persistDB();
  lookupBarcode(code);
  toggleAddSkuModal(false);
  event.target.reset();
}

// -----------------------------------------------------------------------------
// BOOT
// -----------------------------------------------------------------------------
window.addEventListener("DOMContentLoaded", async () => {
  if (!(await requireLogin())) return;
  document.getElementById("active-user-badge").textContent = `${currentUser.name} (${currentUser.role})`;
  document.getElementById("open-add-sku-btn").classList.toggle("hidden", !isOwnerUser());
  onInventoryChange(refreshInventoryUI);
  refreshInventoryUI();
  const firstSku = Object.keys(inventoryDB).sort()[0];
  (firstSku ? lookupBarcode(firstSku) : Promise.resolve()).then(() => { lookupScrollEnabled = true; });
  setTimeout(loadScannerLib, 1500);   // prefetch scanner off the critical path
  if (!apiOnline) renderAuditLog();
  try {
    await fetchOrders();
  } catch (e) {}
});

// Release the camera when the tab is hidden.
document.addEventListener("visibilitychange", async () => {
  if (document.hidden && isScanning && html5QrCode && !cameraBusy) {
    try { await html5QrCode.stop(); } catch (e) {}
    resetScannerUI();
  }
});

saveStockUpdate = guardBusy(saveStockUpdate);
handleAddNewSku = guardBusy(handleAddNewSku);
