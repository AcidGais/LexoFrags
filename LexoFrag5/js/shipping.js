/* =============================================================================
   LexoFrag — shipping helpers (J&T copy-and-paste workflow)
   Used by the Orders page. Nothing here talks to J&T: it prepares the text you
   paste into the J&T website, and keeps the tracking number you paste back.
   ============================================================================= */

// ---- Settings you may want to change ----------------------------------------
const SHIP_CARRIER = "J&T";
const SHIP_ITEM_NAME = "Car Air Freshener";           // what you declare as the item on the J&T form
// Packed weight of ONE bottle in kg, including its box. These are PLACEHOLDER ESTIMATES:
// weigh a packed bottle of each size and put the real numbers here.
const SHIP_WEIGHT_KG = { 10: 0.10, 50: 0.25 };
const SHIP_WEIGHT_DEFAULT_KG = 0.25;                  // used for any size not listed above
const SHIP_MIN_WEIGHT_KG = 0.01;                      // J&T's smallest weight
const SHIP_MAX_BATCH = 10;                            // J&T's batch form takes 10 receivers at a time

// ---- Order facts --------------------------------------------------------------
const orderPostcode = (o) => splitPostcode(o.address).postcode;
const needsPostcode = (o) => ["New", "Packed"].includes(o.status) && !orderPostcode(o);

// J&T example format: 0123456789 (digits only, starts with 0).
function jtPhone(phone) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.startsWith("60")) d = "0" + d.slice(2);
  return d;
}

// The one line pasted into J&T's "Smart Input" box, then Autofill: name, phone, address (with postcode).
function jtSmartLine(o) {
  return [o.customer_name, jtPhone(o.phone), o.address].map((s) => String(s || "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" ");
}

const orderGoodsValue = (o) => (o.items || []).reduce((s, i) => s + Number(i.unit_price) * Number(i.qty), 0);   // goods only, SULAM donation excluded
const orderPieces = (o) => (o.items || []).reduce((s, i) => s + Number(i.qty), 0);
function orderWeightKg(o) {
  const kg = (o.items || []).reduce((s, i) => {
    const size = inventoryDB[i.sku] && Number(inventoryDB[i.sku].size_ml);
    return s + Number(i.qty) * (SHIP_WEIGHT_KG[size] ?? SHIP_WEIGHT_DEFAULT_KG);
  }, 0);
  return Math.max(SHIP_MIN_WEIGHT_KG, Math.round(kg * 100) / 100);
}

// ---- Clipboard ------------------------------------------------------------------
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch (e) { /* fall through to the older method */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (e) { return false; }
}
