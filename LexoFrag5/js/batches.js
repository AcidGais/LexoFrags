let batches = [];
let batchState = "loading";   // loading | ready | error
const openSkus = new Set();   // rows stay open across filtering and refreshes

function toggleSku(event, btn) {
  event.stopPropagation();    // don't also load the stock adjuster
  const sku = btn.closest("tr").dataset.sku;
  openSkus.has(sku) ? openSkus.delete(sku) : openSkus.add(sku);
  refreshInventoryUI();
  document.querySelector(`#inventory-table-body tr[data-sku="${CSS.escape(sku)}"] button`)?.focus();
}

function batchDetailRow(sku) {
  if (!openSkus.has(sku)) return "";
  const found = batches.filter(b => b.sku === sku);
  const body = batchState === "loading" ? "Loading batches…"
    : batchState === "error" ? "Couldn't load batches. Refresh to try again."
    : !found.length ? "No batches recorded for this SKU."
    : `<ul class="divide-y divide-slate-200">${found.map(b => `
        <li class="flex items-center justify-between gap-2 py-1.5">
          <span><strong class="font-mono">${esc(b.code)}</strong> • MFG ${esc(b.mfg || "unknown")} • ${esc(b.qty)} units</span>
          ${flagPill(b.status)}
        </li>`).join("")}</ul>`;
  return `<tr><td colspan="4" class="py-2 px-3 bg-slate-50 text-slate-600">${body}</td></tr>`;
}
const FLAG_STYLE = {
  "Aging": "bg-red-50 text-red-700 border-red-200",
  "Aging soon": "bg-amber-50 text-amber-700 border-amber-200",
  "Unknown": "bg-slate-100 text-slate-600 border-slate-200",
  "Fresh": "bg-emerald-50 text-emerald-700 border-emerald-200"
};
const flagPill = (s) => `<span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold border ${FLAG_STYLE[s]}">${s}</span>`;

// Worst flag among a product's batches
function batchFlag(sku) {
  const found = batches.filter(b => b.sku === sku).map(b => b.status);
  const worst = ["Aging", "Aging soon", "Unknown", "Fresh"].find(s => found.includes(s));
  return worst ? " " + flagPill(worst) : "";
}

function renderBatches() {
  const only = document.getElementById("batch-attention").checked;
  const rows = batches.filter(b => !only || b.status !== "Fresh");
  document.getElementById("batch-list").innerHTML = rows.map(b => `
    <li class="flex items-center justify-between gap-2 py-2 border-b border-slate-100">
      <span><strong class="font-mono">${esc(b.sku)}</strong> • ${esc(b.code)} • MFG ${esc(b.mfg || "unknown")} • ${b.qty} units</span>
      ${flagPill(b.status)}
    </li>`).join("") || '<li class="py-2 text-slate-400">No batches to show.</li>';
}

function fillBatchProducts() {
  const sel = document.getElementById("batch-sku");
  const keep = sel.value;
  sel.innerHTML = '<option value="">Select product</option>' + Object.values(inventoryDB)
    .map(i => `<option value="${esc(i.sku)}">${esc(i.sku)} - ${esc(i.name)}</option>`).join("");
  sel.value = keep;
}

function showBatchMsg(text, ok) {
  const el = document.getElementById("batch-msg");
  el.textContent = text;
  el.className = "text-xs font-semibold " + (ok ? "text-emerald-700" : "text-red-700");
}

async function loadBatches() {
  const { data, error } = await sb.rpc("list_batches");
  if (error) { batchState = "error"; refreshInventoryUI(); return showBatchMsg(error.message, false); }
  batchState = "ready";
  batches = data;
  renderBatches();
  refreshInventoryUI();
}

async function receiveBatch(event) {
  event.preventDefault();
  const form = event.target;
  const btn = form.querySelector("button");
  const val = (id) => document.getElementById(id).value;
  btn.disabled = true;
  const { error } = await sb.rpc("receive_batch", {
    p_sku: val("batch-sku"), p_code: val("batch-code"), p_mfg: val("batch-mfg"), p_qty: Number(val("batch-qty"))
  });
  btn.disabled = false;
  if (error) return showBatchMsg(error.message, false);
  form.reset();
  showBatchMsg("Batch received and stock updated.", true);
  await syncFromServer();
  await loadBatches();
}

window.addEventListener("DOMContentLoaded", () => {
  const field = "w-full px-3 py-2 rounded-xl border border-slate-300 text-sm";
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
  document.getElementById("inventory-table-body").closest(".rounded-2xl").insertAdjacentHTML("afterend", `
    <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
      <h3 class="text-sm font-bold text-slate-900">Fragrance Batches</h3>
      <form onsubmit="receiveBatch(event)" class="grid grid-cols-2 gap-2">
        <select id="batch-sku" required aria-label="Product" onfocus="fillBatchProducts()" class="col-span-2 ${field}"></select>
        <input id="batch-code" type="text" required maxlength="40" placeholder="Batch code" aria-label="Batch code" class="${field}" />
        <input id="batch-qty" type="number" required min="1" max="10000" placeholder="Quantity" aria-label="Quantity" class="${field}" />
        <label class="col-span-2 text-xs text-slate-600">Manufacturing date
          <input id="batch-mfg" type="date" required max="${today}" class="${field}" /></label>
        <button type="submit" class="col-span-2 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold">Receive Batch</button>
      </form>
      <p id="batch-msg" role="status"></p>
      <label class="flex items-center gap-2 text-xs"><input id="batch-attention" type="checkbox" onchange="renderBatches()" /> Needs attention only</label>
      <ul id="batch-list" class="text-xs"></ul>
    </div>`);
  fillBatchProducts();
  loadBatches();
});