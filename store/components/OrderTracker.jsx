// store/components/OrderTracker.jsx
// Visual 4-stage Order Tracker (Pending -> Confirmed -> Shipped -> Delivered)
// plus a dedicated Cancelled state.

(function () {
  const STAGES = [
    { key: "Pending", label: "Pending", icon: "bi-clock", desc: "Order received" },
    { key: "Confirmed", label: "Confirmed", icon: "bi-check2-circle", desc: "Packing items" },
    { key: "Shipped", label: "Shipped", icon: "bi-truck", desc: "In transit" },
    { key: "Delivered", label: "Delivered", icon: "bi-box-seam-fill", desc: "Completed" }
  ];

  function OrderTracker({ status = "Pending", cancelReason = "", cancelledAt = null, formatDateTime }) {
    if (status === "Cancelled") {
      return (
        <div
          className="rounded p-3 d-flex align-items-start gap-3 small"
          style={{
            backgroundColor: "var(--accent-crimson-soft)",
            border: "1px solid rgba(227, 49, 47, 0.35)"
          }}
          role="status"
        >
          <div
            className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
            style={{
              width: 36,
              height: 36,
              backgroundColor: "var(--accent-crimson)",
              color: "#FFFFFF"
            }}
          >
            <i className="bi bi-x-lg" />
          </div>
          <div>
            <div className="fw-bold text-danger">Order Cancelled</div>
            <div className="text-dark">
              {cancelReason || "This order has been cancelled."}
              {cancelledAt && formatDateTime ? ` • ${formatDateTime(cancelledAt, false)}` : ""}
            </div>
          </div>
        </div>
      );
    }

    const currentIdx = Math.max(
      0,
      STAGES.findIndex((s) => s.key === status)
    );
    const fillPct = (currentIdx / (STAGES.length - 1)) * 100;

    return (
      <div className="py-2" aria-label={`Order status: ${status}`}>
        <div className="position-relative">
          {/* Background Track (Desktop / Tablet) */}
          <div
            className="d-none d-sm-block position-absolute"
            style={{
              top: 17,
              left: "12%",
              right: "12%",
              height: 3,
              backgroundColor: "var(--border-color)",
              zIndex: 0
            }}
          >
            <div
              style={{
                width: `${fillPct}%`,
                height: "100%",
                backgroundColor: "var(--accent-gold)",
                transition: "width 0.35s ease"
              }}
            />
          </div>

          <div className="row g-2 position-relative" style={{ zIndex: 1 }}>
            {STAGES.map((stage, idx) => {
              const isCompleted = idx < currentIdx;
              const isCurrent = idx === currentIdx;
              const isDoneOrCurrent = idx <= currentIdx;

              const circleStyle = {
                width: 34,
                height: 34,
                borderRadius: "50%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.9rem",
                backgroundColor: isCompleted
                  ? "#198754"
                  : isCurrent
                  ? "var(--bg-sidebar)"
                  : "#FFFFFF",
                color: isCompleted
                  ? "#FFFFFF"
                  : isCurrent
                  ? "var(--accent-gold)"
                  : "var(--text-muted)",
                border: isDoneOrCurrent ? "2px solid transparent" : "2px solid var(--border-strong)",
                boxShadow: isCurrent ? "0 0 0 4px rgba(229, 169, 16, 0.22)" : "none"
              };

              return (
                <div key={stage.key} className="col-6 col-sm-3 text-center">
                  <div className="d-flex flex-column align-items-center">
                    <div style={circleStyle}>
                      <i className={`bi ${isCompleted ? "bi-check-lg" : stage.icon}`} />
                    </div>
                    <div
                      className={`small mt-1 ${
                        isCurrent ? "fw-bold text-dark" : isCompleted ? "fw-semibold text-success" : "text-secondary"
                      }`}
                    >
                      {stage.label}
                    </div>
                    <div className="text-secondary d-none d-md-block" style={{ fontSize: "0.7rem" }}>
                      {stage.desc}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  window.StoreComponents = {
    ...(window.StoreComponents || {}),
    OrderTracker
  };
})();
