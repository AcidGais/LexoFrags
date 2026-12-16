/* =============================================================================
   LexoFrag — staff management (staff.html), Owners only.
   Invites go through the invite-staff Edge Function (the only place staff are created).
   Role and active changes are checked again by the database.
   ============================================================================= */

let staffRows = [];

function statusPill(status) {
  const cls = status === "Active" ? "bg-emerald-50 text-emerald-800"
            : status === "Invited" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600";
  return `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold ${cls}">${esc(status)}</span>`;
}

function renderStaff() {
  const body = document.getElementById("team-body");
  if (!staffRows.length) { body.innerHTML = `<tr><td colspan="5" class="py-4 text-slate-500">No team members yet.</td></tr>`; return; }
  const me = currentAccount.email;
  body.innerHTML = staffRows.map((p) => {
    const isMe = p.email === me;
    const btn = "px-2.5 py-1 rounded-lg border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50";
    let actions = "";
    if (isMe) actions = `<span class="text-slate-400">This is you</span>`;
    else if (p.status === "Invited") actions = `<button type="button" class="${btn}" data-act="revoke" data-id="${esc(p.id)}">Cancel invite</button>`;
    else {
      const other = p.role === "Owner" ? "Admin" : "Owner";
      actions = `<button type="button" class="${btn}" data-act="role" data-role="${other}" data-id="${esc(p.id)}">Make ${other}</button>
                 <button type="button" class="${btn}" data-act="${p.active ? "deactivate" : "activate"}" data-id="${esc(p.id)}">${p.active ? "Deactivate" : "Reactivate"}</button>`;
    }
    return `<tr class="border-b border-slate-100">
      <td class="py-2.5 pr-3 font-medium text-slate-900">${esc(p.name)}</td>
      <td class="py-2.5 pr-3 text-slate-600">${esc(p.email)}</td>
      <td class="py-2.5 pr-3">${esc(p.role)}</td>
      <td class="py-2.5 pr-3">${statusPill(p.status)}</td>
      <td class="py-2.5 text-right whitespace-nowrap space-x-1">${actions}</td></tr>`;
  }).join("");
}

async function loadStaff() {
  try {
    staffRows = (await api("staff_list")).staff;
    renderStaff();
  } catch (e) {
    document.getElementById("team-body").innerHTML = "";
    showNotice("team-notice", "We couldn't load the team. " + e.message);
  }
}

async function handleInvite(event) {
  event.preventDefault();
  const btn = document.getElementById("inv-submit");
  const name = document.getElementById("inv-name").value.trim();
  const email = document.getElementById("inv-email").value.trim();
  const role = document.getElementById("inv-role").value;
  hideNotice("invite-notice");
  if (!name) { showNotice("invite-notice", "Enter their name."); return; }
  if (!isValidEmail(email)) { showNotice("invite-notice", "Enter a valid email address."); return; }
  setBusy(btn, true, "Sending…");
  try {
    await api("staff_invite", { name, email, role });
    showNotice("invite-notice", `Invite sent to ${email}. It shows as Invited until they set a password.`, "success");
    document.getElementById("inv-name").value = "";
    document.getElementById("inv-email").value = "";
    await loadStaff();
  } catch (e) {
    showNotice("invite-notice", e.message);
  }
  setBusy(btn, false);
}

async function handleTeamAction(event) {
  const btn = event.target.closest("button[data-act]");
  if (!btn) return;
  const { act, id, role } = btn.dataset;
  const person = staffRows.find((p) => p.id === id);
  if (!person) return;
  const confirmText = {
    deactivate: `Deactivate ${person.name}? They lose access to the workspace straight away.`,
    revoke: `Cancel the invite for ${person.email}?`,
    role: `Make ${person.name} an ${role}?`,
    activate: `Reactivate ${person.name}?`
  }[act];
  if (!window.confirm(confirmText)) return;
  hideNotice("team-notice");
  btn.disabled = true;
  try {
    if (act === "deactivate") await api("staff_set_active", { id, active: false });
    else if (act === "activate") await api("staff_set_active", { id, active: true });
    else if (act === "role") await api("staff_set_role", { id, role });
    else if (act === "revoke") await api("staff_revoke", { id });
    await loadStaff();
  } catch (e) {
    showNotice("team-notice", e.message);
    btn.disabled = false;
  }
}

window.addEventListener("DOMContentLoaded", async () => {
  if (!(await requireLogin({ role: "owner" }))) return;
  document.getElementById("team-body").addEventListener("click", handleTeamAction);
  document.getElementById("active-user-badge").textContent = `${currentUser.name} (${currentUser.role})`;
  await loadStaff();
});
