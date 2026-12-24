// admin/js/pages/settings.js
// Store branding, WhatsApp/contact, currency presets, payment rules, and shipping simulator.

import { initAdminShell } from "../components/adminShell.js";
import { DEFAULT_STORE_SETTINGS, subscribeStoreSettings, updateStoreSettings } from "../../../shared/services/settingsService.js";
import { esc, formatCurrency, sanitizeUrl, toWhatsAppDigits } from "../../../shared/utils/formatters.js";
import { confirmDialog } from "../../../shared/utils/dom.js";

const CURRENCY_PRESETS = [
  { label: "Indian Rupee (INR ₹)", code: "INR", sym: "₹" },
  { label: "UAE Dirham (AED)", code: "AED", sym: "AED " },
  { label: "US Dollar (USD $)", code: "USD", sym: "$" },
  { label: "British Pound (GBP £)", code: "GBP", sym: "£" },
  { label: "Euro (EUR €)", code: "EUR", sym: "€" }
];

initAdminShell({
  pageKey: "settings",
  title: "Store Settings",
  onAuthorized: ({ contentEl, registerCleanup, showToast }) => {
    let draft = { ...DEFAULT_STORE_SETTINGS };
    let dirty = false;
    let initialized = false;
    let sampleSubtotal = 1200;

    registerCleanup(subscribeStoreSettings((live) => {
      if (!dirty || !initialized) {
        draft = { ...DEFAULT_STORE_SETTINGS, ...live };
        initialized = true;
        render();
      }
    }));

    const markDirty = () => {
      dirty = true;
      const b = document.getElementById("set-dirty-badge");
      if (b) { b.className = "badge badge-gold-solid"; b.textContent = "Unsaved Changes"; }
    };

    function updatePreview() {
      const box = document.getElementById("set-brand-preview");
      if (!box) return;
      const logo = sanitizeUrl(draft.logoUrl || "");
      const name = draft.storeName || "US.FABI";
      const thr = Number(draft.freeShippingThreshold) || 0;
      box.innerHTML = `
        <div style="background:var(--bg-obsidian);color:#FAF8F4;font-size:0.7rem;letter-spacing:0.08em;text-transform:uppercase;padding:0.4rem 1rem;text-align:center;">
          ${thr > 0 ? `Complimentary shipping above ${esc(formatCurrency(thr, draft.currencySymbol))}` : esc(draft.tagline || name)}
        </div>
        <div style="background:#FFFFFF;padding:0.85rem 1.25rem;display:flex;align-items:center;justify-content:space-between;border-top:1px solid var(--border-color);">
          <div style="display:flex;align-items:center;gap:0.65rem;">
            ${logo ? `<img src="${esc(logo)}" alt="" style="height:32px;object-fit:contain;" />` : `<span style="width:32px;height:32px;border-radius:4px;background:var(--bg-obsidian);color:var(--accent-gold);display:inline-flex;align-items:center;justify-content:center;font-family:var(--font-heading);font-weight:700;">${esc(name.charAt(0).toUpperCase())}</span>`}
            <div>
              <div style="font-family:var(--font-heading);font-weight:700;font-size:1.1rem;line-height:1;">${esc(name)}</div>
              <div class="text-xs text-muted">${esc(draft.tagline || "")}</div>
            </div>
          </div>
          <div class="text-xs text-secondary">${esc(formatCurrency(1499, draft.currencySymbol))} sample</div>
        </div>
      `;

      const sim = document.getElementById("set-ship-result");
      if (sim) {
        const fee = thr > 0 && sampleSubtotal >= thr ? 0 : Math.max(0, Number(draft.flatShippingFee) || 0);
        sim.innerHTML = fee === 0
          ? `<strong style="color:var(--accent-emerald);">FREE Shipping</strong> — Order total: ${esc(formatCurrency(sampleSubtotal, draft.currencySymbol))}`
          : `Flat fee <strong>${esc(formatCurrency(fee, draft.currencySymbol))}</strong> — Order total: ${esc(formatCurrency(sampleSubtotal + fee, draft.currencySymbol))}`;
      }

      const waPrev = document.getElementById("set-wa-prev");
      if (waPrev) {
        const d = toWhatsAppDigits(draft.whatsappNumber || "");
        waPrev.textContent = d ? `wa.me/${d}` : "Not configured";
      }
    }

    function render() {
      contentEl.innerHTML = `
        <section class="card" style="overflow:hidden;">
          <div id="set-brand-preview"></div>
        </section>

        <section class="card card-pad">
          <h2 style="font-size:1.25rem;margin-bottom:0.9rem;">1. Brand Identity</h2>
          <div class="grid-2-col">
            <div class="field"><label class="field-label">Store Name<span class="req">*</span></label><input type="text" id="st-name" class="input input-sm" value="${esc(draft.storeName)}" /></div>
            <div class="field"><label class="field-label">Tagline</label><input type="text" id="st-tag" class="input input-sm" value="${esc(draft.tagline)}" /></div>
            <div class="field"><label class="field-label">Logo URL (HTTPS)</label><input type="url" id="st-logo" class="input input-sm" value="${esc(draft.logoUrl)}" placeholder="https://..." /></div>
            <div class="field"><label class="field-label">Footer Description</label><input type="text" id="st-desc" class="input input-sm" value="${esc(draft.description)}" /></div>
          </div>
        </section>

        <section class="card card-pad">
          <h2 style="font-size:1.25rem;margin-bottom:0.9rem;">2. Contact & WhatsApp</h2>
          <div class="grid-2-col">
            <div class="field">
              <label class="field-label"><span>WhatsApp Number</span><span class="mono text-xs text-muted" id="set-wa-prev"></span></label>
              <input type="text" id="st-wa" class="input input-sm" value="${esc(draft.whatsappNumber)}" placeholder="+919876543210" />
            </div>
            <div class="field"><label class="field-label">Support Phone</label><input type="text" id="st-phone" class="input input-sm" value="${esc(draft.contactPhone)}" /></div>
            <div class="field"><label class="field-label">Support Email</label><input type="email" id="st-email" class="input input-sm" value="${esc(draft.contactEmail)}" /></div>
            <div class="field"><label class="field-label">Dispatch / Store Address</label><input type="text" id="st-addr" class="input input-sm" value="${esc(draft.storeAddress)}" /></div>
          </div>
        </section>

        <section class="card card-pad">
          <h2 style="font-size:1.25rem;margin-bottom:0.9rem;">3. Currency</h2>
          <div class="grid-3-col">
            <div class="field">
              <label class="field-label">Preset</label>
              <select id="st-cur-preset" class="select select-sm">
                <option value="">Custom…</option>
                ${CURRENCY_PRESETS.map((p) => `<option value="${p.code}" ${draft.currency === p.code ? "selected" : ""}>${esc(p.label)}</option>`).join("")}
              </select>
            </div>
            <div class="field"><label class="field-label">Currency Code<span class="req">*</span></label><input type="text" id="st-cur" class="input input-sm mono" value="${esc(draft.currency)}" /></div>
            <div class="field"><label class="field-label">Symbol<span class="req">*</span></label><input type="text" id="st-sym" class="input input-sm" value="${esc(draft.currencySymbol)}" /></div>
          </div>
        </section>

        <section class="card card-pad">
          <h2 style="font-size:1.25rem;margin-bottom:0.9rem;">4. Payment Methods</h2>
          <div style="display:flex;gap:2rem;flex-wrap:wrap;margin-bottom:1rem;">
            <label class="switch"><input type="checkbox" id="st-cod" ${draft.codEnabled ? "checked" : ""} /><span class="switch-track"></span><span>Enable Cash on Delivery (COD)</span></label>
            <label class="switch"><input type="checkbox" id="st-upi" ${draft.upiEnabled ? "checked" : ""} /><span class="switch-track"></span><span>Enable Manual UPI Transfer</span></label>
          </div>
          <div class="grid-2-col">
            <div class="field"><label class="field-label">Merchant UPI ID ${draft.upiEnabled ? '<span class="req">*</span>' : ""}</label><input type="text" id="st-upi-id" class="input input-sm mono" value="${esc(draft.upiId)}" placeholder="merchant@upi" /></div>
            <div class="field"><label class="field-label">UPI Account Name</label><input type="text" id="st-upi-name" class="input input-sm" value="${esc(draft.upiAccountName)}" /></div>
          </div>
        </section>

        <section class="card card-pad">
          <h2 style="font-size:1.25rem;margin-bottom:0.9rem;">5. Shipping Rules & Simulator</h2>
          <div class="grid-3-col" style="align-items:end;">
            <div class="field"><label class="field-label">Free Shipping Threshold (0=disabled)</label><input type="number" min="0" id="st-free" class="input input-sm tnum" value="${esc(draft.freeShippingThreshold)}" /></div>
            <div class="field"><label class="field-label">Flat Shipping Fee (0=always free)</label><input type="number" min="0" id="st-fee" class="input input-sm tnum" value="${esc(draft.flatShippingFee)}" /></div>
            <div class="field"><label class="field-label">Test Cart Subtotal</label><input type="number" min="0" id="st-sim-in" class="input input-sm tnum" value="${sampleSubtotal}" /></div>
          </div>
          <div class="alert alert-neutral text-sm" style="margin-top:0.85rem;"><i class="bi bi-truck"></i><span id="set-ship-result"></span></div>
        </section>

        <div class="sticky-save-bar">
          <div style="display:flex;align-items:center;gap:0.75rem;">
            <span class="badge ${dirty ? "badge-gold-solid" : "badge-emerald"}" id="set-dirty-badge">${dirty ? "Unsaved Changes" : "Synced Live"}</span>
            <span class="text-xs" style="color:rgba(250,248,244,0.72);">Updates branding, currency, payments, and shipping live.</span>
          </div>
          <div style="display:flex;gap:0.6rem;">
            <button type="button" class="btn btn-outline-light btn-sm" id="set-reset">Reset Defaults</button>
            <button type="button" class="btn btn-gold btn-sm" id="set-save"><i class="bi bi-cloud-check"></i> Save Store Settings</button>
          </div>
        </div>
      `;

      updatePreview();

      const bind = (id, key, isNum = false) => document.getElementById(id).addEventListener("input", (e) => {
        draft[key] = isNum ? Math.max(0, Number(e.target.value) || 0) : e.target.value;
        markDirty(); updatePreview();
      });
      bind("st-name", "storeName"); bind("st-tag", "tagline"); bind("st-logo", "logoUrl"); bind("st-desc", "description");
      bind("st-wa", "whatsappNumber"); bind("st-phone", "contactPhone"); bind("st-email", "contactEmail"); bind("st-addr", "storeAddress");
      bind("st-cur", "currency"); bind("st-sym", "currencySymbol");
      bind("st-upi-id", "upiId"); bind("st-upi-name", "upiAccountName");
      bind("st-free", "freeShippingThreshold", true); bind("st-fee", "flatShippingFee", true);

      document.getElementById("st-cur-preset").addEventListener("change", (e) => {
        const p = CURRENCY_PRESETS.find((x) => x.code === e.target.value);
        if (!p) return;
        draft.currency = p.code; draft.currencySymbol = p.sym;
        document.getElementById("st-cur").value = p.code;
        document.getElementById("st-sym").value = p.sym;
        markDirty(); updatePreview();
      });
      document.getElementById("st-cod").addEventListener("change", (e) => { draft.codEnabled = e.target.checked; markDirty(); });
      document.getElementById("st-upi").addEventListener("change", (e) => { draft.upiEnabled = e.target.checked; markDirty(); });
      document.getElementById("st-sim-in").addEventListener("input", (e) => { sampleSubtotal = Math.max(0, Number(e.target.value) || 0); updatePreview(); });

      document.getElementById("set-reset").addEventListener("click", async () => {
        if (!await confirmDialog({ title: "Reset Defaults", message: "Load default US.FABI settings into draft?", confirmText: "Load Defaults", variant: "gold" })) return;
        draft = { ...DEFAULT_STORE_SETTINGS }; dirty = true; render();
      });
      document.getElementById("set-save").addEventListener("click", async () => {
        if (!draft.codEnabled && !draft.upiEnabled) { showToast("Enable at least one payment method (COD or UPI).", "error"); return; }
        if (draft.upiEnabled && !String(draft.upiId || "").trim()) { showToast("Enter your Merchant UPI ID when UPI is enabled.", "error"); return; }
        const btn = document.getElementById("set-save");
        btn.disabled = true;
        try {
          await updateStoreSettings(draft);
          dirty = false;
          showToast("Store settings saved live!", "success");
          render();
        } catch (err) { showToast(err.message || "Save failed.", "error"); btn.disabled = false; }
      });
    }
  }
});
