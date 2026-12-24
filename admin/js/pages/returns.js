// admin/js/pages/returns.js
import { initAdminShell } from "../components/adminShell.js";
import { subscribeAllReturns, updateReturnRecordAdmin, RETURN_STATUSES, REFUND_STATUSES } from "../../../shared/services/returnService.js";
import { subscribeAllProducts } from "../../../shared/services/productService.js";
import { esc, formatCurrency, formatDateTime, formatOrderStatusClass } from "../../../shared/utils/formatters.js";
import { buildWhatsAppUrl } from "../../../shared/utils/whatsapp.js";
import { confirmDialog, createModal } from "../../../shared/utils/dom.js";

initAdminShell({
  pageKey: "returns",
  title: "Returns & Refunds",
  onAuthorized: ({ contentEl, state, registerCleanup, showToast }) => {
    let returns = [];
    let products = [];
    let fStatus = "ALL";
    let fType = "ALL";
    let search = "";
    const manageModal = createModal({ title: "Manage Return / Exchange", size: "lg" });

    registerCleanup(subscribeAllReturns((list) => { returns = list; render(); }));
    registerCleanup(subscribeAllProducts((list) => { products = list; }));

    function openManage(rec) {
      const sym = state.storeSettings.currencySymbol || "₹";
      const origProd = products.find((p) => p.id === rec.item?.productId);
      const code = String(origProd?.styleCode || "").toUpperCase();
      const sibs = code ? products.filter((p) => String(p.styleCode || "").toUpperCase() === code) : [];
      const colourOpts = sibs.length > 0 ? sibs : products;
      const history = Array.isArray(rec.history) ? [...rec.history].reverse() : [];

      manageModal.setTitle(`${rec.requestType} — ${rec.orderId}`);
      manageModal.setBody(`
        <div style="display:flex;flex-direction:column;gap:1.1rem;">
          <div class="alert alert-neutral text-sm">
            <div>
              <strong>Original Item:</strong> ${esc(rec.item?.title || "Item")} (${esc(rec.item?.color || "—")} · Size ${esc(rec.item?.size || "—")})
              <div class="text-xs text-secondary" style="margin-top:0.2rem;">Customer: ${esc(rec.customerName)} (${esc(rec.phone || "—")}) · Reason: ${esc(rec.reason || "—")}</div>
              ${rec.notes ? `<div class="text-xs" style="margin-top:0.2rem;">"${esc(rec.notes)}"</div>` : ""}
            </div>
          </div>
          <div class="grid-3-col">
            <div class="field"><label class="field-label">Request Status</label><select id="rm-status" class="select">${RETURN_STATUSES.map((s) => `<option value="${s}" ${rec.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></div>
            <div class="field"><label class="field-label">Refund Status</label><select id="rm-rstatus" class="select">${REFUND_STATUSES.map((s) => `<option value="${s}" ${rec.refundStatus === s ? "selected" : ""}>${s}</option>`).join("")}</select></div>
            <div class="field"><label class="field-label">Refund Amount (${esc(sym)})</label><input type="number" min="0" step="0.01" id="rm-amt" class="input tnum" value="${Number(rec.refundAmount) || 0}" /></div>
          </div>
          <div class="grid-2-col">
            <div class="field">
              <label class="field-label">Exchange Colourway</label>
              <select id="rm-ex-prod" class="select"><option value="">Keep / Not Applicable</option>${colourOpts.map((p) => `<option value="${esc(p.id)}" ${p.id === rec.exchangeProductId ? "selected" : ""}>${esc(p.title)} (${esc(p.color || "")})</option>`).join("")}</select>
            </div>
            <div class="field"><label class="field-label">Exchange Size</label><input type="text" id="rm-ex-size" class="input" value="${esc(rec.exchangeSize || "")}" placeholder="e.g. L or 32" /></div>
          </div>
          <div class="field"><label class="field-label">Audit Note</label><input type="text" id="rm-note" class="input input-sm" placeholder="Reason for update, inspection note, UTR…" /></div>

          ${history.length > 0 ? `
            <div>
              <div class="eyebrow" style="color:var(--text-muted);margin-bottom:0.65rem;">Audit History</div>
              <div class="timeline">
                ${history.map((h) => `
                  <div class="timeline-item">
                    <div><strong>${esc(h.status)}</strong> · Refund: ${esc(h.refundStatus || "—")} ${Number(h.refundAmount) > 0 ? `(${esc(formatCurrency(h.refundAmount, sym))})` : ""}</div>
                    ${h.note ? `<div class="text-xs text-secondary">${esc(h.note)}</div>` : ""}
                    <div class="text-xs text-muted">${esc(h.actor || "admin")} · ${esc(formatDateTime(h.at))}</div>
                  </div>
                `).join("")}
              </div>
            </div>
          ` : ""}
        </div>
      `);
      manageModal.setFooter(`
        <button type="button" class="btn btn-outline btn-sm" id="rm-cancel">Close</button>
        <button type="button" class="btn btn-dark btn-sm" id="rm-save">Save Changes</button>
      `);
      document.getElementById("rm-cancel").addEventListener("click", () => manageModal.close());
      document.getElementById("rm-save").addEventListener("click", async () => {
        const nextStatus = document.getElementById("rm-status").value;
        const nextRStatus = document.getElementById("rm-rstatus").value;
        const amt = Math.max(0, Number(document.getElementById("rm-amt").value) || 0);
        if (nextRStatus === "Refunded") {
          if (amt <= 0) { showToast("Refund amount must be greater than 0 to mark Refunded.", "error"); return; }
          const ok = await confirmDialog({ title: "Confirm Refund Completed", message: `Mark ${formatCurrency(amt, sym)} as Refunded for ${rec.orderId}?`, confirmText: "Confirm Refunded", variant: "gold" });
          if (!ok) return;
        }
        const exPid = document.getElementById("rm-ex-prod").value;
        const exProd = products.find((p) => p.id === exPid);
        try {
          await updateReturnRecordAdmin(rec.id, {
            status: nextStatus,
            refundStatus: nextRStatus,
            refundAmount: amt,
            exchangeProductId: exPid,
            exchangeColor: exProd?.color || rec.exchangeColor || "",
            exchangeSize: document.getElementById("rm-ex-size").value.trim()
          }, document.getElementById("rm-note").value.trim());
          showToast("Return record updated.", "success");
          manageModal.close();
        } catch (err) { showToast(err.message || "Update failed.", "error"); }
      });
      manageModal.open();
    }

    function render() {
      const s = state.storeSettings;
      const sym = s.currencySymbol || "₹";
      const pending = returns.filter((r) => r.status === "Requested").length;
      const pendingRefunds = returns.filter((r) => ["Pending", "Processing"].includes(r.refundStatus)).length;
      const totalRefunded = returns.filter((r) => r.refundStatus === "Refunded").reduce((sum, r) => sum + (Number(r.refundAmount) || 0), 0);

      const needle = search.trim().toLowerCase();
      const filtered = returns.filter((r) => {
        if (fStatus !== "ALL" && r.status !== fStatus) return false;
        if (fType !== "ALL" && r.requestType !== fType) return false;
        if (!needle) return true;
        return [r.orderId, r.customerName, r.phone, r.item?.title, r.reason, r.exchangeColor, r.exchangeSize].some((v) => String(v || "").toLowerCase().includes(needle));
      });

      contentEl.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Total Requests</span><span class="kpi-icon"><i class="bi bi-arrow-left-right"></i></span></div><div class="kpi-value">${returns.length}</div><div class="kpi-sub">${returns.filter((r) => r.requestType === "Exchange").length} exchanges · ${returns.filter((r) => r.requestType === "Refund").length} refunds</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Pending Review</span><span class="kpi-icon gold"><i class="bi bi-hourglass-split"></i></span></div><div class="kpi-value">${pending}</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Pending Refunds</span><span class="kpi-icon blue"><i class="bi bi-cash-coin"></i></span></div><div class="kpi-value">${pendingRefunds}</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Total Refunded</span><span class="kpi-icon crimson"><i class="bi bi-arrow-return-left"></i></span></div><div class="kpi-value">${esc(formatCurrency(totalRefunded, sym))}</div></div>
        </div>

        <div class="admin-toolbar">
          <div class="tab-pills">
            ${["ALL", ...RETURN_STATUSES].map((st) => `<button type="button" class="tab-pill ${fStatus === st ? "active" : ""}" data-st="${st}">${st === "ALL" ? "All" : st}</button>`).join("")}
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <select id="ret-type" class="select select-sm" style="width:130px;"><option value="ALL" ${fType === "ALL" ? "selected" : ""}>All Types</option><option value="Exchange" ${fType === "Exchange" ? "selected" : ""}>Exchange</option><option value="Refund" ${fType === "Refund" ? "selected" : ""}>Refund</option></select>
            <input type="search" id="ret-search" class="input input-sm" value="${esc(search)}" placeholder="Search order, customer, item…" style="width:230px;" />
          </div>
        </div>

        <div class="card"><div class="data-table-wrap">
          ${filtered.length === 0 ? `<div class="empty-state"><h3>No return requests found</h3></div>` : `
            <table class="data-table">
              <thead><tr><th>Order</th><th>Customer</th><th>Item & Reason</th><th>Request / Resolution</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead>
              <tbody>
                ${filtered.map((r) => `
                  <tr>
                    <td><a href="./orders.html?search=${encodeURIComponent(r.orderId)}" class="mono fw-600 text-xs" style="text-decoration:underline;">${esc(r.orderId)}</a><div class="text-xs text-muted">${esc(formatDateTime(r.createdAt, false))}</div></td>
                    <td><div class="fw-600">${esc(r.customerName)}</div><div class="text-xs text-secondary">${esc(r.phone || "")}</div></td>
                    <td><div class="text-sm fw-500">${esc(r.item?.title || "Item")} (${esc(r.item?.size || "")})</div><div class="text-xs text-muted">${esc(r.reason || "")}</div></td>
                    <td>
                      <span class="badge ${r.requestType === "Refund" ? "badge-crimson" : "badge-blue"}">${esc(r.requestType)}</span>
                      <div class="text-xs text-secondary" style="margin-top:0.2rem;">${r.requestType === "Exchange" ? `→ ${esc(r.exchangeColor || "")} ${esc(r.exchangeSize || "")}` : `${esc(r.refundStatus || "Pending")} ${Number(r.refundAmount) > 0 ? `(${esc(formatCurrency(r.refundAmount, sym))})` : ""}`}</div>
                    </td>
                    <td><span class="status-pill ${formatOrderStatusClass(r.status)}">${esc(r.status)}</span></td>
                    <td style="text-align:right;"><div class="row-actions">
                      ${r.status === "Requested" ? `<button type="button" class="btn btn-emerald btn-xs" data-app="${esc(r.id)}">Approve</button><button type="button" class="btn btn-outline-crimson btn-xs" data-rej="${esc(r.id)}">Reject</button>` : ""}
                      <button type="button" class="btn btn-outline btn-xs" data-mng="${esc(r.id)}">Manage</button>
                      ${r.phone ? `<a href="${esc(buildWhatsAppUrl(r.phone, `Hi ${r.customerName}, update on your ${r.requestType} request for order ${r.orderId}: status is now ${r.status}.`))}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-icon-sm"><i class="bi bi-whatsapp"></i></a>` : ""}
                    </div></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          `}
        </div></div>
      `;

      contentEl.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => { fStatus = b.dataset.st; render(); }));
      document.getElementById("ret-type").addEventListener("change", (e) => { fType = e.target.value; render(); });
      document.getElementById("ret-search").addEventListener("input", (e) => { search = e.target.value; render(); });
      contentEl.querySelectorAll("[data-mng]").forEach((b) => b.addEventListener("click", () => openManage(returns.find((x) => x.id === b.dataset.mng))));
      contentEl.querySelectorAll("[data-app]").forEach((b) => b.addEventListener("click", async () => {
        const r = returns.find((x) => x.id === b.dataset.app);
        if (!await confirmDialog({ title: "Approve Request", message: `Approve ${r.requestType} for ${r.orderId}?`, confirmText: "Approve", variant: "gold" })) return;
        await updateReturnRecordAdmin(r.id, { status: "Approved" }, "Quick approved");
        showToast("Request approved.", "success");
      }));
      contentEl.querySelectorAll("[data-rej]").forEach((b) => b.addEventListener("click", async () => {
        const r = returns.find((x) => x.id === b.dataset.rej);
        if (!await confirmDialog({ title: "Reject Request", message: `Reject ${r.requestType} for ${r.orderId}?`, confirmText: "Reject", variant: "crimson" })) return;
        await updateReturnRecordAdmin(r.id, { status: "Rejected" }, "Quick rejected");
        showToast("Request rejected.", "info");
      }));
    }
  }
});
