// admin/components/DashboardCharts.jsx
// Reusable Chart.js React components (CDN Chart.js v4, zero Node.js build step).

(function () {
  const { useRef, useEffect } = React;

  /**
   * Dual-axis Sales Overview Chart: Active Revenue (area line) + Active Orders (bars).
   */
  function SalesOverviewChart({ labels = [], revenueData = [], orderCountData = [], currencySymbol = "₹" }) {
    const canvasRef = useRef(null);
    const chartInstanceRef = useRef(null);

    useEffect(() => {
      if (!canvasRef.current || typeof window.Chart === "undefined") return;

      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }

      const ctx = canvasRef.current.getContext("2d");
      const gradient = ctx.createLinearGradient(0, 0, 0, 280);
      gradient.addColorStop(0, "rgba(229, 169, 16, 0.30)");
      gradient.addColorStop(1, "rgba(229, 169, 16, 0.01)");

      chartInstanceRef.current = new window.Chart(ctx, {
        type: "bar",
        data: {
          labels,
          datasets: [
            {
              type: "line",
              label: "Active Revenue",
              data: revenueData,
              yAxisID: "yRevenue",
              borderColor: "#E5A910",
              backgroundColor: gradient,
              borderWidth: 2.5,
              pointRadius: labels.length > 20 ? 2 : 3.5,
              pointHoverRadius: 5,
              pointBackgroundColor: "#181715",
              pointBorderColor: "#E5A910",
              pointBorderWidth: 2,
              fill: true,
              tension: 0.32,
              order: 1
            },
            {
              type: "bar",
              label: "Active Orders",
              data: orderCountData,
              yAxisID: "yOrders",
              backgroundColor: "rgba(24, 23, 21, 0.16)",
              hoverBackgroundColor: "rgba(24, 23, 21, 0.35)",
              borderRadius: 4,
              maxBarThickness: 28,
              order: 2
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            mode: "index",
            intersect: false
          },
          plugins: {
            legend: {
              display: true,
              position: "top",
              align: "end",
              labels: {
                usePointStyle: true,
                boxWidth: 8,
                color: "#6E6A63",
                font: { family: "Inter, sans-serif", size: 12 }
              }
            },
            tooltip: {
              backgroundColor: "#181715",
              titleColor: "#FAF8F4",
              bodyColor: "#FAF8F4",
              padding: 12,
              cornerRadius: 8,
              callbacks: {
                label: (context) => {
                  const val = Number(context.raw) || 0;
                  if (context.dataset.yAxisID === "yRevenue") {
                    return ` Active Revenue: ${currencySymbol}${val.toLocaleString("en-IN")}`;
                  }
                  return ` Active Orders: ${val}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: {
                color: "#6E6A63",
                maxRotation: 0,
                autoSkip: true,
                maxTicksLimit: 10,
                font: { family: "Inter, sans-serif", size: 11 }
              }
            },
            yRevenue: {
              type: "linear",
              position: "left",
              beginAtZero: true,
              grid: { color: "rgba(230, 225, 214, 0.65)" },
              ticks: {
                color: "#6E6A63",
                font: { family: "Inter, sans-serif", size: 11 },
                callback: (value) => `${currencySymbol}${Number(value).toLocaleString("en-IN")}`
              }
            },
            yOrders: {
              type: "linear",
              position: "right",
              beginAtZero: true,
              grid: { drawOnChartArea: false },
              ticks: {
                stepSize: 1,
                precision: 0,
                color: "#938E85",
                font: { family: "Inter, sans-serif", size: 11 }
              }
            }
          }
        }
      });

      return () => {
        if (chartInstanceRef.current) {
          chartInstanceRef.current.destroy();
          chartInstanceRef.current = null;
        }
      };
    }, [labels, revenueData, orderCountData, currencySymbol]);

    return (
      <div style={{ position: "relative", height: "290px", width: "100%" }}>
        <canvas ref={canvasRef} aria-label="Sales overview chart" />
      </div>
    );
  }

  /**
   * Doughnut Chart for Order Status Breakdown.
   */
  function OrderStatusChart({ statusCounts = {} }) {
    const canvasRef = useRef(null);
    const chartInstanceRef = useRef(null);

    const statuses = ["Pending", "Confirmed", "Shipped", "Delivered", "Cancelled"];
    const values = statuses.map((s) => Number(statusCounts[s]) || 0);
    const total = values.reduce((acc, v) => acc + v, 0);

    useEffect(() => {
      if (!canvasRef.current || typeof window.Chart === "undefined" || total === 0) return;

      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }

      const ctx = canvasRef.current.getContext("2d");
      chartInstanceRef.current = new window.Chart(ctx, {
        type: "doughnut",
        data: {
          labels: statuses,
          datasets: [
            {
              data: values,
              backgroundColor: [
                "#E5A910", // Pending (Gold)
                "#0D6EFD", // Confirmed (Blue)
                "#6F42C1", // Shipped (Indigo)
                "#198754", // Delivered (Emerald)
                "#E3312F"  // Cancelled (Crimson)
              ],
              borderColor: "#FFFFFF",
              borderWidth: 2,
              hoverOffset: 6
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: "66%",
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: "#181715",
              padding: 10,
              cornerRadius: 8,
              callbacks: {
                label: (ctxItem) => {
                  const count = Number(ctxItem.raw) || 0;
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  return ` ${ctxItem.label}: ${count} (${pct}%)`;
                }
              }
            }
          }
        }
      });

      return () => {
        if (chartInstanceRef.current) {
          chartInstanceRef.current.destroy();
          chartInstanceRef.current = null;
        }
      };
    }, [JSON.stringify(values), total]);

    if (total === 0) {
      return (
        <div className="d-flex flex-column align-items-center justify-content-center text-secondary py-5">
          <i className="bi bi-pie-chart fs-2 mb-2 opacity-50" />
          <span className="small">No orders in this date range</span>
        </div>
      );
    }

    return (
      <div style={{ position: "relative", height: "200px", width: "100%" }}>
        <canvas ref={canvasRef} aria-label="Order status summary chart" />
        <div
          className="position-absolute top-50 start-50 translate-middle text-center"
          style={{ pointerEvents: "none" }}
        >
          <div className="kpi-value fs-4 mb-0">{total}</div>
          <div className="text-secondary" style={{ fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Orders
          </div>
        </div>
      </div>
    );
  }

  window.AdminCharts = {
    SalesOverviewChart,
    OrderStatusChart
  };
})();
