/* =============================================================================
   LexoFrag — "Needs attention" add-on for orders.html
   Load AFTER js/orders.js. It wraps renderOrders() and adds, without editing
   orders.js:
     * a summary bar when any order is flagged (stock short / unknown SKU)
     * an amber note + "Mark resolved" button on each flagged order
     * a "Show only these" filter
   Flags come from the TikTok migration (orders.needs_attention / attention_note).
   If the migration is not applied, nothing is shown and nothing breaks.
   Text from the database is always inserted with textContent (never innerHTML).
   ============================================================================= */
(function () {
  "use strict";
  var baseRender = window.renderOrders;
  if (typeof baseRender !== "function") {
    console.warn("orders-attention: renderOrders() not found; load this file after js/orders.js");
    return;
  }

  var attentionOnly = false;

  function isFlagged(o) { return !!o.needs_attention && o.status !== "Cancelled"; }

  // "Mark resolved" needs the server (and migration 002). Offline/demo mode hides it.
  function canResolve() {
    return typeof apiOnline !== "undefined" && apiOnline && typeof sb !== "undefined" && !!sb;
  }

  function button(label, cls, onClick) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = label;
    b.addEventListener("click", onClick);
    return b;
  }

  async function resolveOrder(o, btn, msg) {
    btn.disabled = true;
    msg.textContent = "";
    try {
      var res = await sb.rpc("resolve_order_attention", { p_id: o.id });
      if (res.error) throw new Error(res.error.message);
      o.needs_attention = false;
      window.renderOrders();
    } catch (e) {
      btn.disabled = false;
      msg.textContent = (e && e.message) || "Could not resolve this order.";
    }
  }

  function renderSummary(flagged) {
    var box = document.getElementById("attention-summary");
    if (!box) {
      var filters = document.getElementById("order-filters");
      if (!filters || !filters.parentNode) return;
      box = document.createElement("div");
      box.id = "attention-summary";
      filters.parentNode.insertBefore(box, filters);
    }
    box.textContent = "";
    if (!flagged.length) { box.className = "hidden"; return; }
    box.className = "mb-3 p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs flex items-center justify-between gap-2";
    var span = document.createElement("span");
    span.className = "font-semibold";
    span.textContent = "\u26A0 " + flagged.length + (flagged.length === 1 ? " order needs" : " orders need") +
      " attention (stock was short or a SKU was unknown).";
    box.appendChild(span);
    box.appendChild(button(
      attentionOnly ? "Show all" : "Show only these",
      "px-2.5 py-1 rounded-lg text-xs font-semibold border border-amber-300 bg-white text-amber-900 cursor-pointer shrink-0",
      function () {
        attentionOnly = !attentionOnly;
        if (attentionOnly && typeof orderFilter !== "undefined") orderFilter = "All";
        window.renderOrders();
      }
    ));
  }

  function decorate() {
    var flagged = ordersDB.filter(isFlagged);
    if (!flagged.length) attentionOnly = false;

    // Picking any status chip returns to the normal view (capture runs before the chip's own onclick).
    var filters = document.getElementById("order-filters");
    if (filters && !filters.dataset.attnBound) {
      filters.dataset.attnBound = "1";
      filters.addEventListener("click", function () { attentionOnly = false; }, true);
    }
    renderSummary(flagged);

    var items = document.querySelectorAll("#orders-list > li");
    items.forEach(function (li) {
      var tag = li.querySelector(".font-mono");
      var no = tag ? tag.textContent.trim() : "";
      var o = ordersDB.find(function (x) { return x.order_no === no; });
      var show = !!o && isFlagged(o);
      if (attentionOnly && !show) { li.classList.add("hidden"); return; }
      if (!show || !li.children.length) return;

      li.classList.add("ring-2", "ring-amber-300");
      var banner = document.createElement("div");
      banner.className = "p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs space-y-1.5";
      var title = document.createElement("div");
      title.className = "font-bold";
      title.textContent = "\u26A0 Needs attention";
      var note = document.createElement("div");
      note.textContent = o.attention_note || "Please check this order against your stock.";
      banner.appendChild(title);
      banner.appendChild(note);
      if (canResolve()) {
        var row = document.createElement("div");
        row.className = "flex items-center gap-2";
        var msg = document.createElement("span");
        msg.className = "text-red-700";
        var btn = button("Mark resolved",
          "px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer",
          function () { resolveOrder(o, btn, msg); });
        row.appendChild(btn);
        row.appendChild(msg);
        banner.appendChild(row);
      }
      li.children[0].after(banner);
    });
  }

  window.renderOrders = function () {
    baseRender.apply(this, arguments);
    try { decorate(); } catch (e) { console.error("orders-attention", e); }
  };
})();
