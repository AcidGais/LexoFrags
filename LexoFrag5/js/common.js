/* =============================================================================
   LexoFrag — shared core (loaded on every page)
   Backend link, session, inventory/orders state, helpers.
   ============================================================================= */

// -----------------------------------------------------------------------------
// SHARED-DEVICE & STORAGE KEYS
// Set SHARED_DEVICE_MODE = true on shared storeroom tablets/laptops to avoid
// persisting offline inventory/orders/audit/bag snapshots in localStorage.
// -----------------------------------------------------------------------------
const SHARED_DEVICE_MODE = true;
const STORAGE_KEYS = {
  user: "lexofrag_user",
  db: "lexofrag_db_v2",
  orders: "lexofrag_orders",
  audit: "lexofrag_audit",
  bag: "lexofrag_bag"
};

function clearSharedDeviceStorage() {
  sessionStorage.removeItem(STORAGE_KEYS.user);
  localStorage.removeItem(STORAGE_KEYS.db);
  localStorage.removeItem(STORAGE_KEYS.orders);
  localStorage.removeItem(STORAGE_KEYS.audit);
  localStorage.removeItem(STORAGE_KEYS.bag);
  try {
    Object.keys(localStorage)
      .filter((k) => /^sb-.*-auth-token/i.test(k))
      .forEach((k) => localStorage.removeItem(k));
  } catch (e) {}
}

// -----------------------------------------------------------------------------
// USERS & SESSION  (UI cache only — Ops pages always verify live session via API)
// -----------------------------------------------------------------------------
let currentUser = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.user) || "null");
const isOwnerUser = () => !!currentUser && currentUser.role === "Owner";

// -----------------------------------------------------------------------------
// BACKEND LINK (Supabase is authoritative; no local database fallback).
// -----------------------------------------------------------------------------
let apiOnline = false;

// api() lives in supabase-api.js (load it BEFORE this file).

async function detectBackend() {
  try { await api("ping"); apiOnline = true; } catch (e) { apiOnline = false; }
}

// Every page needs to know once whether the backend is reachable.
let _backendCheck = null;
function ensureBackendChecked() {
  if (!_backendCheck) _backendCheck = detectBackend();
  return _backendCheck;
}

async function syncFromServer() {
  const data = await api("state");
  inventoryDB = {};
  data.products.forEach(p => { inventoryDB[p.sku] = p; });
  // Only the Stock Audit page has an activity log to draw.
  if (typeof renderAuditFeed === "function") renderAuditFeed(data.audit);
}

const esc = (v) => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const RM = (n) => "RM " + Number(n || 0).toFixed(2);

// Validates dynamic URLs before rendering into href or src attributes.
function safeUrl(url, fallback = "#") {
  const raw = String(url || "").trim();
  if (!raw) return fallback;
  if (/^(https?:\/\/|\/(?!\/)|\.\/|\.\.\/|images\/)/i.test(raw)) return esc(raw);
  return fallback;
}

// -----------------------------------------------------------------------------
// INVENTORY STATE (shared by storefront, Stock Audit and Orders pages)
// -----------------------------------------------------------------------------
const DEFAULT_INVENTORY = {
  "LF-10C-MIX": {"sku": "LF-10C-MIX", "name": "Mix Fruit (Classic 10ml)", "rack": "Rack A1", "stock": 20, "line": "Classic Edition", "size_ml": 10, "regular_price": 9.9, "sale_price": 4.95},
  "LF-10C-VAN": {"sku": "LF-10C-VAN", "name": "Vanilla Ice (Classic 10ml)", "rack": "Rack A2", "stock": 20, "line": "Classic Edition", "size_ml": 10, "regular_price": 9.9, "sale_price": 4.95},
  "LF-10C-GUM": {"sku": "LF-10C-GUM", "name": "Sweet Gummy (Classic 10ml)", "rack": "Rack A3", "stock": 20, "line": "Classic Edition", "size_ml": 10, "regular_price": 9.9, "sale_price": 4.95},
  "LF-10D-APL": {"sku": "LF-10D-APL", "name": "Dark Apple (Deluxe 10ml)", "rack": "Rack B1", "stock": 20, "line": "Deluxe Edition", "size_ml": 10, "regular_price": 12.9, "sale_price": 11.4},
  "LF-10D-SAK": {"sku": "LF-10D-SAK", "name": "Snowy Sakura (Deluxe 10ml)", "rack": "Rack B2", "stock": 20, "line": "Deluxe Edition", "size_ml": 10, "regular_price": 12.9, "sale_price": 11.4},
  "LF-10D-FRO": {"sku": "LF-10D-FRO", "name": "Frosty Dew (Deluxe 10ml)", "rack": "Rack B3", "stock": 20, "line": "Deluxe Edition", "size_ml": 10, "regular_price": 12.9, "sale_price": 11.4},
  "LF-50S-SEA": {"sku": "LF-50S-SEA", "name": "Breezy Sea (Signature 50ml)", "rack": "Rack C1", "stock": 10, "line": "Signature", "size_ml": 50, "regular_price": 26.99, "sale_price": 15.34},
  "LF-50S-MIX": {"sku": "LF-50S-MIX", "name": "Mix Fruit (Signature 50ml)", "rack": "Rack C2", "stock": 10, "line": "Signature", "size_ml": 50, "regular_price": 26.99, "sale_price": 15.34},
  "LF-50S-GUM": {"sku": "LF-50S-GUM", "name": "Sweet Gummy (Signature 50ml)", "rack": "Rack C3", "stock": 10, "line": "Signature", "size_ml": 50, "regular_price": 26.99, "sale_price": 15.34},
  "LF-50S-VAN": {"sku": "LF-50S-VAN", "name": "Vanilla Ice (Signature 50ml)", "rack": "Rack C4", "stock": 10, "line": "Signature", "size_ml": 50, "regular_price": 26.99, "sale_price": 15.34},
  "LF-50S-FLO": {"sku": "LF-50S-FLO", "name": "Warm Floral (Signature 50ml)", "rack": "Rack C5", "stock": 10, "line": "Signature", "size_ml": 50, "regular_price": 26.99, "sale_price": 15.34},
  "LF-50D-APL": {"sku": "LF-50D-APL", "name": "Dark Apple (Deluxe 50ml)", "rack": "Rack D1", "stock": 10, "line": "Deluxe Edition", "size_ml": 50, "regular_price": 29.9, "sale_price": 28.4},
  "LF-50D-SAK": {"sku": "LF-50D-SAK", "name": "Snowy Sakura (Deluxe 50ml)", "rack": "Rack D2", "stock": 10, "line": "Deluxe Edition", "size_ml": 50, "regular_price": 29.9, "sale_price": 28.4},
  "LF-50D-FRO": {"sku": "LF-50D-FRO", "name": "Frosty Dew (Deluxe 50ml)", "rack": "Rack D3", "stock": 10, "line": "Deluxe Edition", "size_ml": 50, "regular_price": 29.9, "sale_price": 28.4}
};

let inventoryDB = structuredClone(DEFAULT_INVENTORY); // Display fallback only; never treated as persisted data.

// Pages register a callback to repaint when the inventory changes.
const inventoryListeners = [];
function onInventoryChange(fn) { inventoryListeners.push(fn); }

function persistDB() {
  // Inventory changes must be committed by Supabase RPCs before updating the UI.
  inventoryListeners.forEach(fn => fn());
}

// -----------------------------------------------------------------------------
// ORDERS STATE
// -----------------------------------------------------------------------------
let ordersDB = []; // Orders are always loaded from Supabase; never use browser-local order records.

function persistOrders() {
  // Orders are written through Supabase RPCs only.
}

function updateOrdersBadge() {
  const badge = document.getElementById("orders-badge");
  if (!badge) return;
  const newCount = ordersDB.filter(o => o.status === "New").length;
  badge.textContent = newCount;
  badge.classList.toggle("hidden", newCount === 0);
}

// Refresh ordersDB from the server (when online) and update the nav badge.
async function fetchOrders() {
  if (!apiOnline) throw new Error("Supabase is unavailable. Orders cannot be loaded.");
  ordersDB = (await api("orders")).orders;
  updateOrdersBadge();
}

// -----------------------------------------------------------------------------
// AUDIT LOG (offline mode only — online, the database records it).
// Kept in localStorage so entries written on one page show on the Stock Audit page.
// -----------------------------------------------------------------------------
const AUDIT_KEY = STORAGE_KEYS.audit;
let memoryAudit = [];

function getOfflineAudit() {
  if (SHARED_DEVICE_MODE) return memoryAudit;
  try { return JSON.parse(localStorage.getItem(AUDIT_KEY) || "[]"); } catch (e) { return []; }
}

function addAuditEntry(sku, oldVal, newVal, diff) {
  const rows = getOfflineAudit();
  rows.unshift({
    sku, old_stock: oldVal, new_stock: newVal, diff,
    actor: currentUser ? currentUser.name : "Staff",
    time_label: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  });
  const trimmed = rows.slice(0, 50);
  if (SHARED_DEVICE_MODE) memoryAudit = trimmed;
  else localStorage.setItem(AUDIT_KEY, JSON.stringify(trimmed));
}

function clearOfflineAudit() {
  memoryAudit = [];
  localStorage.removeItem(AUDIT_KEY);
}

// -----------------------------------------------------------------------------
// PAGE BOOTSTRAP
//   withSession=false : storefront pages (catalogue only)
//   withSession=true  : login / Ops pages (verifies live Supabase Auth session)
// -----------------------------------------------------------------------------
async function initData({ withSession = false } = {}) {
  await ensureBackendChecked();
  if (!apiOnline) {
    if (withSession) {
      currentUser = null;
      sessionStorage.removeItem(STORAGE_KEYS.user);
    }
    return;
  }
  try {
    const pub = await api("public_catalog");
    inventoryDB = {};
    pub.products.forEach(p => { inventoryDB[p.sku] = p; });
  } catch (e) {
    console.error("Unable to load the live Supabase catalogue:", e);
    if (withSession) currentUser = null;
  }
  if (!withSession) return;
  try {
    currentUser = (await api("me")).user;
    if (currentUser) await syncFromServer();
  } catch (e) {
    console.error("Unable to verify the Supabase session:", e);
    currentUser = null;
  }
  if (currentUser) sessionStorage.setItem(STORAGE_KEYS.user, JSON.stringify(currentUser));
  else sessionStorage.removeItem(STORAGE_KEYS.user);
}

// -----------------------------------------------------------------------------
// PWA service worker
// -----------------------------------------------------------------------------
if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
// Ignores repeat clicks/submits while the previous request is still running.
function guardBusy(fn) {
  let busy = false;
  return async function (...args) {
    const ev = args[0];
    if (busy) { if (ev && ev.preventDefault) ev.preventDefault(); return; }
    busy = true;
    const active = document.activeElement;
    const btn = (ev && ev.submitter) || (active && active.tagName === "BUTTON" ? active : null);
    if (btn) btn.disabled = true;
    try { return await fn.apply(this, args); }
    finally { busy = false; if (btn) btn.disabled = false; }
  };
}
