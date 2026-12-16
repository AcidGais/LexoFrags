/* =============================================================================
   LexoFrag — Sales page (sales.html), Owners only.
   Day / Week / Month bars for sales or orders, with a comparison to the
   previous stretch of the same length. Numbers come from the database
   (sales_series), already grouped in Malaysian time.
   ============================================================================= */

const SALES_PERIODS = { day: 30, week: 12, month: 12 };            // how many bars each view shows
const SALES_UNIT_WORD = { day: "days", week: "weeks", month: "months" };

let salesUnit = "day";
let salesMetric = "revenue";
let salesRows = [];      // the bars on screen
let salesPrev = [];      // the same number of periods just before them (for the comparison)
let salesSelected = -1;
let salesRequest = 0;    // ignores a slow answer if the toggle has already moved on

const money = (n) => "RM " + Number(n || 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = (n) => Number(n || 0).toLocaleString("en-MY");
const sum = (rows, key) => rows.reduce((s, r) => s + Number(r[key] || 0), 0);
const parseDay = (iso) => new Date(iso + "T00:00:00");

function periodLabel(iso, unit, long) {
  const d = parseDay(iso);
  if (unit === "month") return d.toLocaleDateString("en-GB", long ? { month: "long", year: "numeric" } : { month: "short" });
  const base = d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return unit === "week" && long ? "Week of " + base : base;
}

function valueText(row, metric) {
  return metric === "orders" ? `${whole(row.orders)} order${row.orders === 1 ? "" : "s"}` : money(row.revenue);
}

function niceMax(v) {
  if (v <= 0) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(v)));
  return ([1, 2, 2.5, 5, 10].map((m) => m * mag).find((c) => c >= v)) || 10 * mag;
}

function axisText(v, metric) {
  if (metric === "orders") return String(Math.round(v));
  return v >= 1000 ? "RM " + (v / 1000).toFixed(v % 1000 ? 1 : 0) + "k" : "RM " + Math.round(v);
}

function renderChart() {
  const box = document.getElementById("sales-chart");
  const rows = salesRows;
  if (!rows.length) { box.innerHTML = ""; return; }
  const W = 720, H = 280, L = 52, R = 8, T = 10, B = 30;
  const plotW = W - L - R, plotH = H - T - B;
  const vals = rows.map((r) => Number(r[salesMetric] || 0));
  const max = niceMax(Math.max(...vals));
  const slot = plotW / rows.length, bw = Math.max(2, slot * 0.68);
  const step = Math.ceil(rows.length / 8);

  let svg = `<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="group" aria-label="Bar chart of ${salesMetric === "orders" ? "orders" : "sales"} by ${salesUnit}">`;
  for (let g = 0; g <= 4; g++) {
    const y = T + plotH - (plotH * g) / 4;
    svg += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#e2e8f0" stroke-width="1" />
            <text x="${L - 6}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#64748b">${esc(axisText((max * g) / 4, salesMetric))}</text>`;
  }
  rows.forEach((r, i) => {
    const h = max ? (vals[i] / max) * plotH : 0;
    const x = L + i * slot + (slot - bw) / 2, y = T + plotH - h;
    const latest = i === rows.length - 1;
    svg += `<rect data-i="${i}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(h, vals[i] > 0 ? 1.5 : 0).toFixed(1)}" rx="2"
              fill="${i === salesSelected ? "#064e3b" : "#059669"}" ${latest ? 'fill-opacity="0.6"' : ""} tabindex="0" role="button"
              aria-label="${esc(periodLabel(r.period, salesUnit, true))}: ${esc(valueText(r, salesMetric))}" />`;
    if (i % step === 0 || latest) {
      svg += `<text x="${(L + i * slot + slot / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#64748b">${esc(periodLabel(r.period, salesUnit, false))}</text>`;
    }
  });
  box.innerHTML = svg + "</svg>";
}

function renderReadout() {
  const el = document.getElementById("sales-readout");
  const i = salesSelected >= 0 ? salesSelected : salesRows.length - 1;
  const r = salesRows[i];
  if (!r) { el.textContent = ""; return; }
  const inProgress = i === salesRows.length - 1 ? " (still in progress)" : "";
  el.textContent = `${periodLabel(r.period, salesUnit, true)}${inProgress}: ${money(r.revenue)} from ${whole(r.orders)} order${r.orders === 1 ? "" : "s"}, ${whole(r.units)} piece${r.units === 1 ? "" : "s"}.`;
}

function deltaText(cur, prev, isMoney) {
  const n = SALES_PERIODS[salesUnit], word = SALES_UNIT_WORD[salesUnit];
  if (!prev) return { text: `No ${isMoney ? "sales" : "orders"} in the previous ${n} ${word}`, cls: "text-slate-500" };
  const pct = ((cur - prev) / prev) * 100;
  const sign = pct > 0 ? "+" : "";
  return { text: `${sign}${pct.toFixed(1)}% vs previous ${n} ${word}`, cls: pct >= 0 ? "text-emerald-700" : "text-red-700" };
}

function renderKpis() {
  const revenue = sum(salesRows, "revenue"), orders = sum(salesRows, "orders");
  const pRevenue = sum(salesPrev, "revenue"), pOrders = sum(salesPrev, "orders");
  const aov = orders ? revenue / orders : 0, pAov = pOrders ? pRevenue / pOrders : 0;
  const set = (id, value, d) => {
    document.getElementById(id).textContent = value;
    const el = document.getElementById(id + "-delta");
    el.textContent = d.text;
    el.className = "text-[11px] block mt-0.5 " + d.cls;
  };
  set("kpi-revenue", money(revenue), deltaText(revenue, pRevenue, true));
  set("kpi-orders", whole(orders), deltaText(orders, pOrders, false));
  set("kpi-aov", money(aov), deltaText(aov, pAov, true));
  const donation = sum(salesRows, "donation");
  document.getElementById("sales-footnote").textContent =
    `Showing the last ${SALES_PERIODS[salesUnit]} ${SALES_UNIT_WORD[salesUnit]}. The latest bar is lighter because that ${salesUnit} isn't over yet.` +
    (donation > 0 ? ` SULAM donations collected in this range: ${money(donation)} (not counted as sales).` : "");
}

function renderTable() {
  document.getElementById("sales-table").innerHTML = [...salesRows].reverse().map((r) =>
    `<tr class="border-b border-slate-100"><td class="py-1.5 pr-3">${esc(periodLabel(r.period, salesUnit, true))}</td>
      <td class="py-1.5 pr-3 text-right">${esc(money(r.revenue))}</td><td class="py-1.5 pr-3 text-right">${whole(r.orders)}</td>
      <td class="py-1.5 pr-3 text-right">${whole(r.units)}</td><td class="py-1.5 text-right">${esc(money(r.donation))}</td></tr>`).join("");
}

function renderSales() { renderKpis(); renderChart(); renderReadout(); renderTable(); }

function syncToggles() {
  document.querySelectorAll("#unit-toggle button").forEach((b) => {
    const on = b.dataset.unit === salesUnit;
    b.setAttribute("aria-pressed", String(on));
    b.classList.toggle("bg-slate-900", on); b.classList.toggle("text-white", on);
    b.classList.toggle("text-slate-700", !on);
  });
  document.querySelectorAll("#metric-toggle button").forEach((b) => {
    const on = b.dataset.metric === salesMetric;
    b.setAttribute("aria-pressed", String(on));
    b.classList.toggle("bg-slate-900", on); b.classList.toggle("text-white", on);
    b.classList.toggle("text-slate-700", !on);
  });
}

async function loadSales() {
  const request = ++salesRequest;
  const n = SALES_PERIODS[salesUnit];
  hideNotice("sales-notice");
  document.getElementById("sales-readout").textContent = "Loading…";
  try {
    const { rows } = await api("sales_series", { unit: salesUnit, periods: n * 2 });
    if (request !== salesRequest) return;
    salesPrev = rows.slice(0, rows.length - n);
    salesRows = rows.slice(-n);
    salesSelected = -1;
    renderSales();
  } catch (e) {
    if (request !== salesRequest) return;
    document.getElementById("sales-readout").textContent = "";
    showNotice("sales-notice", "We couldn't load sales. " + e.message);
  }
}

function pickBar(event) {
  const bar = event.target.closest("rect[data-i]");
  if (!bar) return;
  const i = Number(bar.dataset.i);
  if (i === salesSelected) return;
  salesSelected = i;
  document.querySelectorAll("#sales-chart rect[data-i]").forEach((r) =>      // recolour in place: keeps keyboard focus and avoids a redraw loop
    r.setAttribute("fill", Number(r.dataset.i) === i ? "#064e3b" : "#059669"));
  renderReadout();
}

window.addEventListener("DOMContentLoaded", async () => {
  if (!(await requireLogin({ role: "owner" }))) return;
  document.getElementById("active-user-badge").textContent = `${currentUser.name} (${currentUser.role})`;
  document.getElementById("unit-toggle").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-unit]");
    if (!b || b.dataset.unit === salesUnit) return;
    salesUnit = b.dataset.unit; syncToggles(); loadSales();
  });
  document.getElementById("metric-toggle").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-metric]");
    if (!b || b.dataset.metric === salesMetric) return;
    salesMetric = b.dataset.metric; syncToggles(); renderChart();
  });
  const chart = document.getElementById("sales-chart");
  chart.addEventListener("click", pickBar);
  chart.addEventListener("mouseover", pickBar);
  chart.addEventListener("focusin", pickBar);
  syncToggles();
  await loadSales();
});
