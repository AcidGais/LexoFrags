/* =============================================================================
   LexoFrag — customer account page (account.html)
   Details, order history, password. Customers only: staff go to the dashboard.
   ============================================================================= */

const ORDER_STATUS_STYLE = {
  New: "bg-blue-50 text-blue-700", Packed: "bg-amber-50 text-amber-800", Shipped: "bg-indigo-50 text-indigo-700",
  Delivered: "bg-emerald-50 text-emerald-800", Cancelled: "bg-slate-100 text-slate-600"
};

function fillDetails() {
  document.getElementById("account-email").textContent = currentAccount.email || "";
  document.getElementById("acc-name").value = currentAccount.name || "";
  document.getElementById("acc-phone").value = currentAccount.phone || "";
  document.getElementById("acc-address").value = currentAccount.address || "";
}

async function handleSaveDetails(event) {
  event.preventDefault();
  const btn = document.getElementById("details-submit");
  const name = document.getElementById("acc-name").value.trim();
  const phone = document.getElementById("acc-phone").value.trim();
  const address = document.getElementById("acc-address").value.trim();
  hideNotice("details-notice");
  if (!name) { showNotice("details-notice", "Enter your full name."); return; }
  if (!isValidPhone(phone)) { showNotice("details-notice", "Enter a valid phone number, or leave it blank."); return; }
  setBusy(btn, true, "Saving…");
  try {
    const { account } = await api("update_profile", { name, phone, address });
    setAccount(account);
    fillDetails();
    showNotice("details-notice", "Details saved.", "success");
  } catch (e) {
    showNotice("details-notice", e.message);
  }
  setBusy(btn, false);
}

async function handlePasswordEmail() {
  const btn = document.getElementById("pw-submit");
  hideNotice("pw-notice");
  setBusy(btn, true, "Sending…");
  try {
    await api("forgot_password", { email: currentAccount.email });
    showNotice("pw-notice", "Check your inbox for a link to choose a new password.", "success");
    setBusy(btn, false);
    startCooldown(btn, 60, "Email me a reset link");
  } catch (e) {
    showNotice("pw-notice", e.message);
    setBusy(btn, false);
  }
}

function renderOrders(orders) {
  const box = document.getElementById("orders-list");
  if (!orders.length) {
    box.innerHTML = `<p class="text-xs text-slate-500">You haven't placed an order yet. <a href="shop.html" class="font-semibold text-emerald-700 underline">Browse the collection</a>.</p>`;
    return;
  }
  box.innerHTML = orders.map((o) => {
    const when = new Date(o.created_at).toLocaleString([], { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const items = (o.items || []).map((i) =>
      `<li class="flex justify-between gap-3"><span>${esc(i.name || i.sku)} × ${esc(i.qty)}</span><span class="text-slate-600">${RM(i.unit_price * i.qty)}</span></li>`).join("");
    const donation = Number(o.donation) > 0
      ? `<li class="flex justify-between gap-3 text-blue-700"><span>SULAM community donation</span><span>${RM(o.donation)}</span></li>` : "";
    return `
      <article class="border border-slate-200 rounded-xl p-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-sm font-semibold text-slate-900">${esc(o.order_no)}</p>
            <p class="text-[11px] text-slate-500 mt-0.5">${esc(when)}</p>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold ${ORDER_STATUS_STYLE[o.status] || ORDER_STATUS_STYLE.New}">${esc(o.status)}</span>
        </div>
        <ul class="mt-3 space-y-1 text-xs text-slate-800">${items}${donation}</ul>
        <div class="mt-3 pt-3 border-t border-slate-200 flex justify-between text-xs">
          <span class="text-slate-500">${esc(o.address || "")}</span>
          <span class="font-semibold text-slate-900">${RM(o.total)}</span>
        </div>
      </article>`;
  }).join("");
}

window.addEventListener("DOMContentLoaded", async () => {
  if (!(await requireLogin({ role: "customer" }))) return;
  fillDetails();
  try {
    renderOrders((await api("my_orders")).orders);
  } catch (e) {
    document.getElementById("orders-list").innerHTML = "";
    showNotice("orders-notice", "We couldn't load your orders. " + e.message);
  }
});
