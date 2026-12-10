/* =============================================================================
   LexoFrag — Orders page (orders.html)
   Capture orders (Owner), filter & update order status (Admin + Owner).
   ============================================================================= */

const ORDER_STATUSES = ["New", "Packed", "Shipped", "Delivered", "Cancelled"];
const NEXT_STATUS = { New: "Packed", Packed: "Shipped", Shipped: "Delivered" };
const STATUS_BADGE = {
  New: "bg-blue-50 text-blue-700 border-blue-200",
  Packed: "bg-amber-50 text-amber-700 border-amber-200",
  Shipped: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Delivered: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Cancelled: "bg-slate-100 text-slate-500 border-slate-200"
};

let orderLines = [];
let orderFilter = "All";

// Keep the SKU dropdown aligned with current inventory.
function populateOrderSkuSelect() {
  const sel = document.getElementById("order-sku-select");
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = Object.values(inventoryDB).map(p =>
    `<option value="${esc(p.sku)}">${esc(p.sku)} — ${esc(p.name)} • RM ${Number(p.sale_price || 0).toFixed(2)} (${p.stock} left)</option>`
  ).join("");
  if (prev && inventoryDB[prev]) sel.value = prev;
}

function renderOrderLines() {
  const ul = document.getElementById("order-lines");
  const totalEl = document.getElementById("order-total");
  if (!orderLines.length) {
    ul.innerHTML = '<li class="text-xs text-slate-400 py-2">No items added yet.</li>';
    totalEl.textContent = "RM 0.00";
    return;
  }
  let total = 0;
  ul.innerHTML = orderLines.map((l, idx) => {
    total += l.qty * l.price;
    return `<li class="flex items-center justify-between gap-2 py-2 border-b border-slate-100 text-xs">
      <div class="min-w-0">
        <div class="font-semibold text-slate-800 truncate">${esc(l.name)}</div>
        <div class="text-slate-500">${esc(l.sku)} • ${l.qty} × RM ${l.price.toFixed(2)}</div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <span class="font-bold text-slate-900">RM ${(l.qty * l.price).toFixed(2)}</span>
        <button type="button" onclick="removeOrderLine(${idx})" class="px-2 py-0.5 rounded bg-red-50 text-red-700 font-bold cursor-pointer">✕</button>
      </div>
    </li>`;
  }).join("");
  totalEl.textContent = "RM " + total.toFixed(2);
}

function addOrderLine() {
  const sku = document.getElementById("order-sku-select").value;
  const qty = Math.max(1, parseInt(document.getElementById("order-qty").value, 10) || 1);
  const p = inventoryDB[sku];
  if (!p) return;
  const existing = orderLines.find(l => l.sku === sku && !l.combo);
  if (existing) existing.qty += qty;
  else orderLines.push({ sku, name: p.name, qty, price: Number(p.sale_price || 0) });
  document.getElementById("order-qty").value = 1;
  renderOrderLines();
}

// Combo shortcuts: 3 × 10ml = RM 14.00, 3 × 50ml = RM 45.00
function addCombo(sizeMl) {
  const prices = sizeMl === 10 ? [4.67, 4.67, 4.66] : [15, 15, 15];
  const picks = Object.values(inventoryDB).filter(p => Number(p.size_ml) === sizeMl && p.stock > 0).slice(0, 3);
  if (picks.length < 3) return alert("Need at least 3 in-stock " + sizeMl + "ml scents for a combo.");
  picks.forEach((p, i) => orderLines.push({ sku: p.sku, name: p.name, qty: 1, price: prices[i], combo: true }));
  renderOrderLines();
}

function removeOrderLine(i) { orderLines.splice(i, 1); renderOrderLines(); }

function showOrderFeedback(msg, ok = true) {
  const el = document.getElementById("order-feedback");
  el.textContent = msg;
  el.className = "p-3 rounded-xl text-xs font-semibold " + (ok
    ? "bg-emerald-50 border border-emerald-200 text-emerald-700"
    : "bg-red-50 border border-red-200 text-red-700");
  el.classList.remove("hidden");
}

async function handlePlaceOrder(event) {
  event.preventDefault();
  if (!isOwnerUser()) return;
  if (!apiOnline) return showOrderFeedback("Supabase is unavailable. The order was not created.", false);
  if (!orderLines.length) return showOrderFeedback("Add at least one item to the order.", false);

  const payload = {
    customer_name: document.getElementById("order-customer").value.trim(),
    phone: document.getElementById("order-phone").value.trim(),
    address: document.getElementById("order-address").value.trim(),
    channel: document.getElementById("order-channel").value,
    notes: document.getElementById("order-notes").value.trim(),
    items: orderLines.map(l => ({ sku: l.sku, qty: l.qty, price: l.price }))
  };

  try {
    const res = await api("order_create", payload);
    try { await syncFromServer(); await loadOrders(); }
    catch (e) { console.error("Order saved, but refresh failed:", e); }
    showOrderFeedback(`Order ${res.order_no} recorded and stock deducted.`);
  } catch (e) { return showOrderFeedback(e.message, false); }
  persistDB();
  orderLines = [];
  event.target.reset();
  renderOrderLines();
}

async function advanceOrder(id, nextStatus) {
  if (!apiOnline) return showOrderFeedback("Supabase is unavailable. The order was not changed.", false);
  try {
    await api("order_status", { id, status: nextStatus });
    try {
      if (nextStatus === "Cancelled") await syncFromServer();
      await loadOrders();
    } catch (e) { console.error("Status saved, but refresh failed:", e); }
  } catch (e) { return showOrderFeedback(e.message, false); }
  persistDB();
  showOrderFeedback(`Order updated to ${nextStatus}.`);
}

function renderOrders() {
  updateOrdersBadge();

  const active = ordersDB.filter(o => o.status !== "Cancelled");
  const open = ordersDB.filter(o => ["New", "Packed", "Shipped"].includes(o.status)).length;
  const sales = active.reduce((s, o) => s + Number(o.total || 0), 0);
  document.getElementById("stat-open").textContent = open;
  document.getElementById("stat-orders").textContent = active.length;
  document.getElementById("stat-sales").textContent = "RM " + sales.toFixed(2);

  const counts = { All: ordersDB.length };
  ORDER_STATUSES.forEach(s => counts[s] = ordersDB.filter(o => o.status === s).length);
  document.getElementById("order-filters").innerHTML = ["All", ...ORDER_STATUSES].map(s => {
    const on = orderFilter === s;
    return `<button type="button" onclick="orderFilter='${s}';renderOrders();"
      class="px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${on ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}">${s} (${counts[s]})</button>`;
  }).join("");

  const list = orderFilter === "All" ? ordersDB : ordersDB.filter(o => o.status === orderFilter);
  const ul = document.getElementById("orders-list");
  if (!list.length) {
    ul.innerHTML = '<li class="py-8 text-center text-xs text-slate-400">No orders in this view.</li>';
    return;
  }
  ul.innerHTML = list.map(o => {
    const next = NEXT_STATUS[o.status];
    const canCancel = isOwnerUser() && !["Delivered", "Cancelled"].includes(o.status);
    const itemsHtml = o.items.map(i => `${i.qty}× ${esc(i.name)}`).join(", ");
    const contact = [o.phone, o.address].filter(Boolean).map(esc).join(" • ");
    return `<li class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
      <div class="flex items-start justify-between gap-2">
        <div>
          <span class="font-mono font-bold text-xs text-slate-900">${esc(o.order_no)}</span>
          <span class="ml-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${STATUS_BADGE[o.status]}">${esc(o.status)}</span>
          <span class="ml-1.5 text-[11px] text-slate-500">${esc(o.channel)} • ${esc(o.time_label || "")}</span>
          <div class="text-sm font-bold text-slate-900 mt-1">${esc(o.customer_name)}</div>
          ${contact ? `<div class="text-xs text-slate-500">${contact}</div>` : ""}
        </div>
        <div class="text-right shrink-0">
          <div class="text-sm font-bold text-slate-900">RM ${Number(o.total || 0).toFixed(2)}</div>
          <div class="text-[11px] text-slate-400">by ${esc(o.staff || "-")}</div>
        </div>
      </div>
      <div class="text-xs text-slate-700">${itemsHtml}</div>
      ${o.notes ? `<div class="text-[11px] text-slate-500 italic">Note: ${esc(o.notes)}</div>` : ""}
      ${(next || canCancel) ? `<div class="flex flex-wrap gap-2 pt-1">
        ${next ? `<button type="button" onclick="advanceOrder(${o.id}, '${next}')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer">Mark ${next}</button>` : ""}
        ${canCancel ? `<button type="button" onclick="advanceOrder(${o.id}, 'Cancelled')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer">Cancel &amp; Restock</button>` : ""}
      </div>` : ""}
    </li>`;
  }).join("");
}

async function loadOrders() {
  if (!apiOnline) {
    ordersDB = [];
    renderOrders();
    showOrderFeedback("Supabase is unavailable. Live orders could not be loaded.", false);
    return;
  }
  try {
    ordersDB = (await api("orders")).orders;
    renderOrders();
  } catch (e) {
    console.error("Unable to load orders:", e);
    showOrderFeedback(e.message || "Unable to load orders.", false);
  }
}

// -----------------------------------------------------------------------------
// BOOT
// -----------------------------------------------------------------------------
window.addEventListener("DOMContentLoaded", async () => {
  if (!(await requireLogin())) return;
  document.getElementById("active-user-badge").textContent = `${currentUser.name} (${currentUser.role})`;

  const isOwner = isOwnerUser();
  document.getElementById("new-order-card").classList.toggle("hidden", !isOwner);
  document.getElementById("orders-list-card").classList.toggle("lg:col-span-12", !isOwner);
  document.getElementById("orders-list-card").classList.toggle("lg:col-span-7", isOwner);

  onInventoryChange(populateOrderSkuSelect);
  populateOrderSkuSelect();
  renderOrderLines();
  await loadOrders();
});

handlePlaceOrder = guardBusy(handlePlaceOrder);
advanceOrder = guardBusy(advanceOrder);
