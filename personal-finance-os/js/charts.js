/* ============================================================
   charts.js — Chart.js theming glue.
   Reads CSS custom properties so charts re-skin with the theme.
   Palette: fixed categorical slot order (CVD-validated), income
   = slot 2 (aqua/green family), expense = slot 6 (red).
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  const registry = new Set();

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function palette() {
    return [1, 2, 3, 4, 5, 6, 7, 8].map((i) => cssVar(`--s${i}`));
  }

  function baseOptions() {
    const tick = cssVar("--chart-tick");
    const grid = cssVar("--grid-line");
    const text = cssVar("--text");
    const surface = cssVar("--surface-solid");
    const animOff = document.documentElement.dataset.anim === "off";
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: animOff ? false : { duration: 600, easing: "easeOutQuart" },
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: surface,
          titleColor: text,
          bodyColor: cssVar("--text-2"),
          borderColor: cssVar("--border-strong"),
          borderWidth: 1,
          cornerRadius: 10,
          padding: 10,
          boxPadding: 4,
          usePointStyle: true,
          callbacks: {
            label: (ctx) => {
              const v = ctx.parsed.y ?? ctx.parsed;
              return ` ${ctx.dataset.label || ctx.label}: ${U.money(typeof v === "object" ? v.r ?? 0 : v)}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: tick, font: { size: 11 }, maxRotation: 0, autoSkip: true, autoSkipPadding: 12 },
          border: { color: grid },
        },
        y: {
          grid: { color: grid, drawTicks: false },
          ticks: {
            color: tick, font: { size: 11 }, padding: 6, maxTicksLimit: 6,
            callback: (v) => U.money(v, { compact: true, decimals: 0 }),
          },
          border: { display: false },
        },
      },
    };
  }

  /** Deep-ish merge helper for chart options. */
  function merge(a, b) {
    const out = { ...a };
    for (const k in b) {
      out[k] = b[k] && typeof b[k] === "object" && !Array.isArray(b[k]) && a[k] && typeof a[k] === "object"
        ? merge(a[k], b[k]) : b[k];
    }
    return out;
  }

  /**
   * Create (or replace) a chart on a canvas. Auto-destroys the old
   * instance and tracks it so theme switches can re-render.
   */
  function make(canvas, config) {
    if (!canvas || typeof Chart === "undefined") return null;
    if (canvas._chart) { canvas._chart.destroy(); registry.delete(canvas._chart); }
    const cfg = { ...config, options: merge(baseOptions(), config.options || {}) };
    if (["doughnut", "pie", "polarArea", "radar"].includes(config.type)) {
      delete cfg.options.scales;
    }
    const chart = new Chart(canvas.getContext("2d"), cfg);
    canvas._chart = chart;
    registry.add(chart);
    return chart;
  }

  /** Semi-transparent fill version of a color. */
  function alpha(hex, a) {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  const income = () => cssVar("--s2");
  const expense = () => cssVar("--s6");
  const accent = () => cssVar("--accent");

  PF.charts = { make, palette, cssVar, alpha, income, expense, accent, baseOptions };
})(window.PF);
