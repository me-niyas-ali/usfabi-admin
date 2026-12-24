// store/js/components/orderTracker.js
// 4-stage visual order status tracker with dedicated cancelled state card.

import { esc, formatDateTime } from "../../../shared/utils/formatters.js";

const STAGES = [
  { key: "Pending", label: "Placed", desc: "Awaiting confirmation", icon: "bi-clock" },
  { key: "Confirmed", label: "Confirmed", desc: "Preparing your parcel", icon: "bi-check2-circle" },
  { key: "Shipped", label: "Shipped", desc: "On its way to you", icon: "bi-truck" },
  { key: "Delivered", label: "Delivered", desc: "Order completed", icon: "bi-bag-check" }
];

export function renderOrderTrackerHtml(order) {
  if (order?.status === "Cancelled") {
    return `
      <div class="alert alert-error" style="align-items:center;">
        <i class="bi bi-x-octagon-fill" style="font-size:1.25rem;"></i>
        <div>
          <strong>Order Cancelled</strong>
          ${order.cancelledAt ? `<span class="text-xs" style="margin-left:0.5rem;">on ${esc(formatDateTime(order.cancelledAt))}</span>` : ""}
          ${order.cancelReason ? `<div class="text-xs" style="margin-top:0.2rem;">Reason: ${esc(order.cancelReason)}</div>` : ""}
        </div>
      </div>
    `;
  }

  const activeIdx = Math.max(0, STAGES.findIndex((st) => st.key === order?.status));
  const fillPct = (activeIdx / (STAGES.length - 1)) * 100;

  return `
    <div class="tracker-steps" aria-label="Order progress: ${esc(order?.status || "Pending")}">
      <div class="tracker-line"><div class="tracker-line-fill" style="width:${fillPct}%;"></div></div>
      ${STAGES.map((st, idx) => {
        const cls = idx < activeIdx ? "done" : idx === activeIdx ? "current" : "";
        return `
          <div class="tracker-step ${cls}">
            <div class="tracker-dot"><i class="bi ${st.icon}"></i></div>
            <div class="tracker-label">${esc(st.label)}</div>
            <div class="tracker-desc">${esc(st.desc)}</div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}
