// admin/js/components/charts.js
// Reusable Chart.js v4 chart wrappers cleanly destroying old instances before redrawing.

const chartInstances = new WeakMap();

function destroyExisting(canvas) {
  const prev = chartInstances.get(canvas);
  if (prev) {
    prev.destroy();
    chartInstances.delete(canvas);
  }
}

export function renderSalesOverviewChart(canvas, { labels = [], revenue = [], orders = [], currencySymbol = "₹" } = {}) {
  if (!canvas || typeof window.Chart !== "function") return;
  destroyExisting(canvas);
  const chart = new window.Chart(canvas, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          type: "line",
          label: "Active Revenue",
          data: revenue,
          yAxisID: "yRevenue",
          borderColor: "#D4A11E",
          backgroundColor: "rgba(212, 161, 30, 0.14)",
          fill: true,
          tension: 0.34,
          borderWidth: 2.5,
          pointRadius: labels.length > 24 ? 1.5 : 3,
          pointBackgroundColor: "#D4A11E"
        },
        {
          type: "bar",
          label: "Active Orders",
          data: orders,
          yAxisID: "yOrders",
          backgroundColor: "rgba(21, 20, 18, 0.72)",
          borderRadius: 4,
          maxBarThickness: 28
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", align: "end", labels: { boxWidth: 12, font: { family: "Inter", size: 12 } } },
        tooltip: {
          callbacks: {
            label: (ctx) => ctx.dataset.yAxisID === "yRevenue"
              ? ` ${ctx.dataset.label}: ${currencySymbol}${Number(ctx.raw || 0).toLocaleString("en-IN")}`
              : ` ${ctx.dataset.label}: ${ctx.raw}`
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { family: "Inter", size: 11 }, maxRotation: 0, autoSkipPadding: 14 } },
        yRevenue: {
          position: "left",
          beginAtZero: true,
          grid: { color: "#ECE7DC" },
          ticks: {
            font: { family: "Inter", size: 11 },
            callback: (v) => `${currencySymbol}${Number(v).toLocaleString("en-IN")}`
          }
        },
        yOrders: {
          position: "right",
          beginAtZero: true,
          grid: { display: false },
          ticks: { precision: 0, font: { family: "Inter", size: 11 } }
        }
      }
    }
  });
  chartInstances.set(canvas, chart);
}

export function renderStatusDoughnutChart(canvas, statusCounts = {}) {
  if (!canvas || typeof window.Chart !== "function") return;
  destroyExisting(canvas);
  const labels = ["Pending", "Confirmed", "Shipped", "Delivered", "Cancelled"];
  const values = labels.map((k) => Number(statusCounts[k]) || 0);
  const colors = ["#D4A11E", "#1D4ED8", "#5B3FA6", "#1E6B45", "#C92A2A"];

  const chart = new window.Chart(canvas, {
    type: "doughnut",
    data: {
      labels,
      datasets: [{ data: values, backgroundColor: colors, borderWidth: 2, borderColor: "#FFFFFF" }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "66%",
      plugins: {
        legend: { display: false }
      }
    }
  });
  chartInstances.set(canvas, chart);
}

export function renderSimpleBarChart(canvas, { labels = [], values = [], label = "Value", color = "#151412", currencySymbol = "" } = {}) {
  if (!canvas || typeof window.Chart !== "function") return;
  destroyExisting(canvas);
  const chart = new window.Chart(canvas, {
    type: "bar",
    data: {
      labels,
      datasets: [{ label, data: values, backgroundColor: color, borderRadius: 4, maxBarThickness: 38 }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => currencySymbol
              ? ` ${currencySymbol}${Number(ctx.raw || 0).toLocaleString("en-IN")}`
              : ` ${Number(ctx.raw || 0).toLocaleString("en-IN")}`
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { family: "Inter", size: 11 } } },
        y: {
          beginAtZero: true,
          grid: { color: "#ECE7DC" },
          ticks: {
            font: { family: "Inter", size: 11 },
            callback: (v) => currencySymbol ? `${currencySymbol}${Number(v).toLocaleString("en-IN")}` : v
          }
        }
      }
    }
  });
  chartInstances.set(canvas, chart);
}
