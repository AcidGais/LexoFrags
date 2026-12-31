/* Success popup with a 5s return to the main page. Load after motion.js. */
(function () {
  let placed = null;
  const baseApi = api;
  api = async function (action, p) {
    const res = await baseApi(action, p);
    if (action === "public_order") placed = { no: res.order_no, phone: p.phone };
    return res;
  };

  const baseCheckout = handleStoreCheckout;
  handleStoreCheckout = async function (event) {
    await baseCheckout(event);
    if (!placed) return;
    const order = placed;
    placed = null;
    try {   // remember on this device so My orders needs no typing
      const saved = JSON.parse(localStorage.getItem("lf-orders")) || [];
      localStorage.setItem("lf-orders", JSON.stringify([order, ...saved].slice(0, 20)));
    } catch (e) {}
    showDone(order.no);
  };

  function showDone(no) {
    document.getElementById("order-done")?.remove();
    const d = document.createElement("dialog");
    d.id = "order-done";
    d.setAttribute("aria-labelledby", "od-title");
    d.innerHTML = `
      <svg class="od-tick" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-15"/></svg>
      <h2 id="od-title">Purchase successful</h2>
      <p>Order <strong>${esc(no)}</strong> is confirmed.</p>
      <p>Returning to the main page in <span id="od-count">5</span>s</p>
      <div class="od-actions">
        <a class="btn btn-primary" href="track.html?order=${encodeURIComponent(no)}">Track my order</a>
        <a class="btn" href="index.html">Continue now</a>
      </div>
      <div class="od-bar"></div>`;
    document.body.appendChild(d);
    d.showModal();
    let left = 5;
    const timer = setInterval(() => {
      d.querySelector("#od-count").textContent = --left;
      if (left <= 0) { clearInterval(timer); location.href = "index.html"; }
    }, 1000);
    d.addEventListener("close", () => { clearInterval(timer); d.remove(); }); // Esc stays on page
  }
})();
