// admin/js/pages/activity-logs.js
import { initAdminShell } from "../components/adminShell.js";
import { subscribeActivityLogs } from "../../../shared/services/activityLogService.js";
import { esc, formatDateTime, downloadCsv } from "../../../shared/utils/formatters.js";

function classify(action = "") {
  const a = String(action).toUpperCase();
  if (a.includes("LOGIN") || a.includes("LOGOUT")) return "Auth";
  if (a.includes("PRODUCT") || a.includes("CATEGORY") || a.includes("BRAND")) return "Catalogue";
  if (a.includes("INVENTORY") || a.includes("RESTOCK")) return "Inventory";
  if (a.includes("ORDER")) return "Orders";
  if (a.includes("COUPON")) return "Coupons";
  if (a.includes("SETTING") || a.includes("HOMEPAGE")) return "Settings";
  return "Moderation";
}

function badgeClass(cat) {
  if (cat === "Orders") return "badge-blue";
  if (cat === "Inventory") return "badge-emerald";
  if (cat === "Coupons") return "badge-gold";
  if (cat === "Auth") return "badge-dark";
  return "badge-neutral";
}

initAdminShell({
  pageKey: "activity-logs",
  title: "Activity Logs",
  onAuthorized: ({ contentEl, registerCleanup, setTopbarActions, showToast }) => {
    let logs = [];
    let fCat = "All";
    let search = "";

    const getFiltered = () => {
      const needle = search.trim().toLowerCase();
      return logs.filter((l) => {
        if (fCat !== "All" && classify(l.action) !== fCat) return false;
        if (!needle) return true;
        return [l.action, l.adminEmail, l.recordId, JSON.stringify(l.metadata || {})].some((v) => String(v || "").toLowerCase().includes(needle));
      });
    };

    setTopbarActions(`<button type="button" class="btn btn-outline btn-sm" id="logs-export"><i class="bi bi-download"></i> Export CSV</button>`);
    document.getElementById("logs-export").addEventListener("click", () => {
      const rows = getFiltered();
      downloadCsv("activity-logs.csv", ["Timestamp", "Admin Email", "Admin UID", "Category", "Action", "Record ID", "Metadata"],
        rows.map((l) => [formatDateTime(l.timestamp), l.adminEmail || "", l.adminUid || "", classify(l.action), l.action || "", l.recordId || "", JSON.stringify(l.metadata || {})]));
      showToast(`Exported ${rows.length} log entries.`, "success");
    });

    registerCleanup(subscribeActivityLogs(300, (list) => { logs = list; render(); }));

    function render() {
      const filtered = getFiltered();
      contentEl.innerHTML = `
        <div class="admin-toolbar">
          <div class="tab-pills">
            ${["All", "Auth", "Catalogue", "Inventory", "Orders", "Coupons", "Settings", "Moderation"].map((c) => `<button type="button" class="tab-pill ${fCat === c ? "active" : ""}" data-lcat="${c}">${c}</button>`).join("")}
          </div>
          <input type="search" id="logs-search" class="input input-sm" value="${esc(search)}" placeholder="Search action, admin, metadata…" style="width:240px;" />
        </div>
        <div class="card"><div class="data-table-wrap">
          ${filtered.length === 0 ? `<div class="empty-state"><h3>No matching audit entries</h3></div>` : `
            <table class="data-table">
              <thead><tr><th>Timestamp</th><th>Admin</th><th>Action</th><th>Record ID</th><th>Metadata</th></tr></thead>
              <tbody>
                ${filtered.map((l) => {
                  const cat = classify(l.action);
                  const meta = l.metadata && typeof l.metadata === "object" ? Object.entries(l.metadata) : [];
                  return `
                    <tr>
                      <td class="text-xs text-muted" style="white-space:nowrap;">${esc(formatDateTime(l.timestamp))}</td>
                      <td><div class="text-sm fw-500">${esc(l.adminEmail || "—")}</div><div class="mono text-xs text-muted">${esc(String(l.adminUid || "").slice(0, 10))}</div></td>
                      <td><span class="badge ${badgeClass(cat)}">${esc(l.action)}</span></td>
                      <td class="mono text-xs">${esc(l.recordId || "—")}</td>
                      <td><div style="display:flex;gap:0.25rem;flex-wrap:wrap;max-width:340px;">${meta.slice(0, 6).map(([k, v]) => `<span class="badge badge-neutral" style="font-size:0.68rem;">${esc(k)}: ${esc(typeof v === "object" ? JSON.stringify(v) : v)}</span>`).join("") || "—"}</div></td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          `}
        </div></div>
      `;
      contentEl.querySelectorAll("[data-lcat]").forEach((b) => b.addEventListener("click", () => { fCat = b.dataset.lcat; render(); }));
      document.getElementById("logs-search").addEventListener("input", (e) => { search = e.target.value; render(); });
    }
  }
});
