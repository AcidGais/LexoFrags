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

  updateBatchButton();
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
    const showNext = next && next !== "Shipped";   // Packed -> Shipped goes through the tracking-number box below
    const canCancel = isOwnerUser() && !["Delivered", "Cancelled"].includes(o.status);
    const itemsHtml = o.items.map(i => `${i.qty}× ${esc(i.name)}`).join(", ");
    const contact = [o.phone, o.email, o.address].filter(Boolean).map(esc).join(" • ");    return `<li class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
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
      ${shippingBlock(o)}
      ${(showNext || canCancel) ? `<div class="flex flex-wrap gap-2 pt-1">
        ${showNext ? `<button type="button" onclick="advanceOrder(${o.id}, '${next}')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer">Mark ${next}</button>` : ""}
        ${canCancel ? `<button type="button" onclick="advanceOrder(${o.id}, 'Cancelled')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer">Cancel &amp; Restock</button>` : ""}
      </div>` : ""}
    </li>`;
  }).join("");
}

// -----------------------------------------------------------------------------
// SHIPPING (J&T): copy details, fix a missing postcode, record the tracking number
// -----------------------------------------------------------------------------
const cpBtn = "px-2 py-1 rounded-md border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer";

function shippingBlock(o) {
  const found = o.status === "Shipped" || o.status === "Delivered";
  if (found && o.tracking_no) {
    const when = o.shipped_at ? new Date(o.shipped_at).toLocaleDateString([], { day: "numeric", month: "short" }) : "";
    return `<div class="flex flex-wrap items-center gap-2 text-xs text-slate-700">
      <span class="font-semibold">${esc(o.carrier || "")}</span>
      <span class="font-mono">${esc(o.tracking_no)}</span>
      <button type="button" onclick="copyTracking(${o.id})" class="${cpBtn}">Copy</button>
      ${when ? `<span class="text-[11px] text-slate-400">shipped ${esc(when)}</span>` : ""}
    </div>`;
  }
  if (!["New", "Packed"].includes(o.status)) return "";

  let html = "";
  const noPostcode = needsPostcode(o);
  if (noPostcode) {
    html += `<div class="p-2.5 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800 space-y-1.5">
      <div class="font-semibold">Needs a postcode before it can be booked on ${SHIP_CARRIER}</div>
      <div class="flex gap-2">
        <input id="pc-${o.id}" type="text" inputmode="numeric" maxlength="5" placeholder="5-digit postcode" aria-label="Postcode for ${esc(o.order_no)}"
          onkeydown="if(event.key==='Enter'){savePostcode(${o.id})}" class="w-36 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs" />
        <button type="button" onclick="savePostcode(${o.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer">Add postcode</button>
      </div>
    </div>`;
  }
  if (o.status !== "Packed") return html;

  const off = noPostcode ? " disabled" : "";
  const dim = noPostcode ? " opacity-50 cursor-not-allowed" : "";
  html += `<div class="p-3 rounded-lg border border-indigo-100 bg-white space-y-2.5">
    <div class="flex flex-wrap items-center gap-1.5">
      <button type="button" onclick="copyJt(${o.id})"${off} class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-700 text-white cursor-pointer${dim}">Copy for ${SHIP_CARRIER}</button>
      <span class="text-[11px] text-slate-400">or copy one field:</span>
      ${["name", "phone", "address", "postcode", "value", "weight"].map((f) =>
        `<button type="button" onclick="copyField(${o.id}, '${f}')"${off} class="${cpBtn}${dim}">${f[0].toUpperCase() + f.slice(1)}</button>`).join("")}
    </div>
    <div class="text-[11px] text-slate-500">Item: ${esc(SHIP_ITEM_NAME)} · ${RM(orderGoodsValue(o))} · ${orderWeightKg(o).toFixed(2)} kg · ${orderPieces(o)} pcs</div>
    <div class="flex gap-2">
      <input id="track-${o.id}" type="text" autocomplete="off" placeholder="${SHIP_CARRIER} tracking number" aria-label="Tracking number for ${esc(o.order_no)}"
        onkeydown="if(event.key==='Enter'){shipOrder(${o.id})}" class="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono" />
      <button type="button" onclick="shipOrder(${o.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer">Mark Shipped</button>
    </div>
  </div>`;
  return html;
}

const findOrder = (id) => ordersDB.find((o) => o.id === id);

async function copyAndTell(text, what) {
  const ok = await copyText(text);
  showOrderFeedback(ok ? `Copied ${what}.` : "Couldn't copy automatically. Select the text and copy it by hand.", ok);
}

function copyJt(id) {
  const o = findOrder(id);
  if (o) copyAndTell(jtSmartLine(o), `${SHIP_CARRIER} details for ${o.order_no}`);
}

function copyField(id, field) {
  const o = findOrder(id);
  if (!o) return;
  const text = {
    name: o.customer_name,
    phone: jtPhone(o.phone),
    address: splitPostcode(o.address).street,
    postcode: orderPostcode(o),
    value: orderGoodsValue(o).toFixed(2),
    weight: orderWeightKg(o).toFixed(2)
  }[field];
  copyAndTell(String(text || ""), field);
}

function copyTracking(id) {
  const o = findOrder(id);
  if (o && o.tracking_no) copyAndTell(o.tracking_no, "the tracking number");
}

// Packed orders ready to book, oldest first. Orders still missing a postcode are left out.
function packedForBatch() {
  const packed = ordersDB.filter((o) => o.status === "Packed").sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  return { ready: packed.filter((o) => !needsPostcode(o)), blocked: packed.filter(needsPostcode) };
}

function updateBatchButton() {
  const btn = document.getElementById("jt-batch-btn");
  if (!btn) return;
  const { ready } = packedForBatch();
  btn.textContent = ready.length ? `Copy ${SHIP_CARRIER} batch (${Math.min(ready.length, SHIP_MAX_BATCH)})` : `Copy ${SHIP_CARRIER} batch`;
  btn.disabled = !ready.length;
  btn.classList.toggle("opacity-50", !ready.length);
}

function copyJtBatch() {
  const { ready, blocked } = packedForBatch();
  if (!ready.length) return showOrderFeedback("No Packed orders are ready to book yet.", false);
  const take = ready.slice(0, SHIP_MAX_BATCH);
  let msg = `Copied ${take.length} ${SHIP_CARRIER} receiver${take.length > 1 ? "s" : ""}, one per line`;
  if (ready.length > take.length) msg += `; ${ready.length - take.length} more are left for the next batch (${SHIP_CARRIER} takes ${SHIP_MAX_BATCH} at a time)`;
  if (blocked.length) msg += `; ${blocked.length} skipped because the postcode is missing`;
  copyAndTell(take.map(jtSmartLine).join("\n"), msg.replace(/^Copied /, ""));
}

async function shipOrder(id) {
  const o = findOrder(id);
  const input = document.getElementById("track-" + id);
  if (!o || !input) return;
  const tracking = input.value.trim().toUpperCase();
  if (!tracking) { input.focus(); return showOrderFeedback("Paste the tracking number first.", false); }
  if (!apiOnline) return showOrderFeedback("Supabase is unavailable. The order was not changed.", false);
  try {
    await api("ship_order", { id, carrier: SHIP_CARRIER, tracking_no: tracking });
    try { await loadOrders(); } catch (e) { console.error("Saved, but refresh failed:", e); }
  } catch (e) { return showOrderFeedback(e.message, false); }
  showOrderFeedback(`${o.order_no} marked Shipped with ${SHIP_CARRIER} ${tracking}.`);
}

async function savePostcode(id) {
  const input = document.getElementById("pc-" + id);
  if (!input) return;
  const postcode = input.value.trim();
  if (!/^[0-9]{5}$/.test(postcode)) { input.focus(); return showOrderFeedback("A postcode is 5 digits.", false); }
  try {
    await api("fix_postcode", { id, postcode });
    try { await loadOrders(); } catch (e) { console.error("Saved, but refresh failed:", e); }
  } catch (e) { return showOrderFeedback(e.message, false); }
  showOrderFeedback("Postcode added.");
}

// Pick list: everything still to pack (status New), added up per product and sorted by rack.
function pickListRows() {
  const totals = new Map();
  const orders = ordersDB.filter((o) => o.status === "New");
  orders.forEach((o) => o.items.forEach((i) => {
    const t = totals.get(i.sku) || { sku: i.sku, name: i.name, qty: 0 };
    t.qty += Number(i.qty);
    totals.set(i.sku, t);
  }));
  const rows = [...totals.values()].map((t) => ({ ...t, rack: (inventoryDB[t.sku] && inventoryDB[t.sku].rack) || "No rack" }));
  rows.sort((a, b) => a.rack.localeCompare(b.rack, undefined, { numeric: true }) || a.sku.localeCompare(b.sku));
  return { rows, orders: orders.length, pieces: rows.reduce((s, r) => s + r.qty, 0) };
}

function renderPickList() {
  const panel = document.getElementById("pick-list-panel");
  const { rows, orders, pieces } = pickListRows();
  if (!rows.length) { panel.innerHTML = '<p class="text-xs text-slate-500">Nothing to pack. There are no New orders.</p>'; return; }
  panel.innerHTML = `<div class="flex items-center justify-between gap-2 mb-2">
      <p class="text-xs font-semibold text-slate-800">${orders} order${orders > 1 ? "s" : ""} to pack · ${pieces} piece${pieces > 1 ? "s" : ""}</p>
      <button type="button" onclick="copyPickList()" class="${cpBtn}">Copy list</button>
    </div>
    <ul class="divide-y divide-slate-200 text-xs">${rows.map((r) =>
      `<li class="py-1.5 flex items-center justify-between gap-3"><span><span class="font-mono font-semibold text-slate-900">${esc(r.rack)}</span> · ${esc(r.sku)} ${esc(r.name)}</span><span class="font-bold text-slate-900">× ${r.qty}</span></li>`).join("")}</ul>`;
}

function togglePickList() {
  const panel = document.getElementById("pick-list-panel");
  const open = panel.classList.contains("hidden");
  panel.classList.toggle("hidden", !open);
  document.getElementById("pick-list-btn").setAttribute("aria-expanded", String(open));
  if (open) renderPickList();
}

function copyPickList() {
  const { rows } = pickListRows();
  copyAndTell(rows.map((r) => `${r.rack}  ${r.sku}  ${r.name}  x${r.qty}`).join("\n"), "the pick list");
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
    if (!document.getElementById("pick-list-panel").classList.contains("hidden")) renderPickList();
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
shipOrder = guardBusy(shipOrder);
savePostcode = guardBusy(savePostcode);
