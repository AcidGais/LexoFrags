/* My orders: signed-in orders + orders placed on this device. Nothing to type. */
(function () {
  const $ = (id) => document.getElementById(id);
  const TABS = { All: null, "To ship": ["New", "Packed"], "To receive": ["Shipped"], Completed: ["Delivered"], Cancelled: ["Cancelled"] };
  const LABEL = { New: "Preparing", Packed: "Packed", Shipped: "In transit", Delivered: "Delivered", Cancelled: "Cancelled" };
  // status -> [steps completed, step in progress]
  const PROGRESS = { New: [0, -1], Packed: [1, -1], Shipped: [2, 2], Delivered: [4, -1] };
  let orders = [], tab = "All";

  async function load() {
    const found = new Map();
    let failed = false, signedIn = false;
    try {
      const { account } = await api("whoami");
      if (account && account.role === "Customer") {
        signedIn = true;
        (await api("my_orders")).orders.forEach((o) => found.set(o.order_no, o));
      }
    } catch (e) { failed = true; }

    let saved = [];
    try { saved = JSON.parse(localStorage.getItem("lf-orders")) || []; } catch (e) {}
    await Promise.all(saved.filter((s) => !found.has(s.no)).map(async (s) => {
      try {
        const { order } = await api("track_order", { order_no: s.no, phone: s.phone });
        if (order) found.set(order.order_no, order);
      } catch (e) { failed = true; }
    }));

    orders = [...found.values()].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    render();
    if (failed) $("tk-message").textContent = "Some orders couldn't be loaded. Refresh to try again.";
    else if (!orders.length) $("tk-message").innerHTML = "No orders yet. <a class='underline' href='shop.html'>Shop the collection</a>" +
      (signedIn ? "." : " or <a class='underline' href='login.html'>sign in</a> to see past orders.");
  }

  function card(o, open) {
    const items = (o.items || []).map((i) => `
      <div class="tk-item">
        <img src="${esc(PRODUCT_IMAGES[i.sku] || "images/logo.png")}" alt="" />
        <span>${esc(i.name || i.sku)}<br>× ${esc(i.qty)}</span>
        <span>${RM(i.unit_price * i.qty)}</span>
      </div>`).join("");
    const state = PROGRESS[o.status];
    const steps = !state ? "" : `
      <details ${open ? "open" : ""}>
        <summary>Track parcel</summary>
        <ol class="tk-steps">${["Packed", "Shipped", "In transit", "Delivered"].map((n, i) =>
          `<li class="${i < state[0] ? "done" : i === state[1] ? "now" : ""}"${i === state[1] ? ' aria-current="step"' : ""}>${n}</li>`).join("")}</ol>
        ${o.tracking_no ? `<p class="tk-parcel">${esc(o.carrier || "Courier")}: ${esc(o.tracking_no)}</p>` : ""}
      </details>`;
    const date = new Date(o.created_at).toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" });
    return `
      <article class="tk-card">
        <div class="tk-row"><span><strong>${esc(o.order_no)}</strong>, ${esc(date)}</span><span class="tk-status">${esc(LABEL[o.status] || o.status)}</span></div>
        ${items}
        <div class="tk-row tk-total"><span>Total <strong>${RM(o.total)}</strong></span></div>
        ${steps}
      </article>`;
  }

  function render() {
    const query = $("tk-search").value.trim().toLowerCase();
    const wanted = new URLSearchParams(location.search).get("order");
    const list = orders.filter((o) =>
      (!TABS[tab] || TABS[tab].includes(o.status)) &&
      [o.order_no, ...(o.items || []).map((i) => i.name)].join(" ").toLowerCase().includes(query));
    $("tk-list").innerHTML = list.map((o) => card(o, o.order_no === wanted)).join("");
    $("tk-message").textContent = list.length ? "" : "No orders here.";
    [...$("tk-tabs").children].forEach((b) => b.setAttribute("aria-pressed", b.textContent === tab));
  }

  window.addEventListener("DOMContentLoaded", () => {
    $("tk-tabs").innerHTML = Object.keys(TABS).map((t) => `<button type="button">${t}</button>`).join("");
    $("tk-tabs").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b) { tab = b.textContent; render(); }
    });
    $("tk-search").addEventListener("input", render);
    load();
  });
})();
