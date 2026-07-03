/* ============================================================
   pages/reports.js — period reports with export to CSV /
   Excel-compatible CSV / PDF (via print) / print.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  function buildReport(range) {
    const s = PF.store.get();
    const txs = PF.store.txInRange(range)
      .sort((a, b) => a.date.localeCompare(b.date));
    const tot = PF.store.totals(txs);
    const byCat = new Map();
    for (const t of txs) {
      if (!PF.store.SPEND_TYPES.includes(t.type)) continue;
      byCat.set(t.categoryId, (byCat.get(t.categoryId) || 0) + t.amount);
    }
    const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
    const byMethod = new Map();
    for (const t of txs) {
      if (!PF.store.SPEND_TYPES.includes(t.type)) continue;
      byMethod.set(t.method || "Other", (byMethod.get(t.method || "Other") || 0) + t.amount);
    }
    return { txs, tot, cats, byMethod: [...byMethod.entries()].sort((a, b) => b[1] - a[1]) };
  }

  function render(el) {
    const range = PF.dateFilter.range();
    const label = PF.dateFilter.label();
    const r = buildReport(range);
    const days = PF.dateFilter.rangeDays();

    el.innerHTML = `
      <div class="section-gap">
        <div class="card flex-between" style="flex-wrap:wrap;gap:12px">
          <div>
            <span class="card-title">🧮 Report — ${U.esc(label)}</span>
            <div class="muted" style="font-size:12.5px;margin-top:3px">
              Change the period with the date filter above · daily, weekly, monthly, quarterly, yearly or custom.</div>
          </div>
          <div class="flex" style="flex-wrap:wrap">
            <button class="btn btn-ghost btn-sm" id="rp-csv">⬇ CSV</button>
            <button class="btn btn-ghost btn-sm" id="rp-xls">⬇ Excel</button>
            <button class="btn btn-ghost btn-sm" id="rp-pdf">⬇ PDF</button>
            <button class="btn btn-primary btn-sm" id="rp-print">🖨 Print</button>
          </div>
        </div>

        <div class="grid grid-stats">
          ${tile("Income", r.tot.income, "pos")}
          ${tile("Spending", r.tot.spending, "neg")}
          ${tile("Net", r.tot.net, r.tot.net >= 0 ? "pos" : "neg")}
          ${tile("Saved + Invested", r.tot.savings + r.tot.investment)}
          ${tile("Avg spend / day", r.tot.spending / days, "neg")}
          ${tile("Transactions", r.txs.length, "", true)}
        </div>

        <div class="grid grid-2">
          <div class="card">
            <div class="card-header"><span class="card-title">By category</span></div>
            ${r.cats.length ? `<div class="table-wrap"><table class="tbl" style="min-width:0">
              <thead><tr><th>Category</th><th class="num">Spent</th><th class="num">Share</th></tr></thead>
              <tbody>${r.cats.map(([id, v]) => {
                const c = PF.store.category(id);
                return `<tr><td><span class="flex" style="gap:7px"><span class="cat-dot" style="background:${c.color}"></span>${c.icon} ${U.esc(c.name)}</span></td>
                  <td class="num">${U.money(v)}</td>
                  <td class="num muted">${((v / (r.tot.spending || 1)) * 100).toFixed(1)}%</td></tr>`;
              }).join("")}</tbody></table></div>` : PF.ui.empty("🌿", "No spending", "Nothing spent in this period.")}
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">By payment method</span></div>
            ${r.byMethod.length ? `<div class="table-wrap"><table class="tbl" style="min-width:0">
              <thead><tr><th>Method</th><th class="num">Spent</th></tr></thead>
              <tbody>${r.byMethod.map(([m, v]) =>
                `<tr><td>${U.esc(m)}</td><td class="num">${U.money(v)}</td></tr>`).join("")}</tbody></table></div>`
              : PF.ui.empty("💳", "No data", "Payment methods appear once you spend.")}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><span class="card-title">All transactions in period (${r.txs.length})</span></div>
          <div class="table-wrap" style="max-height:420px;overflow-y:auto">
            <table class="tbl">
              <thead><tr><th>Date</th><th>Type</th><th>Merchant</th><th>Category</th><th>Method</th><th class="num">Amount</th></tr></thead>
              <tbody>${r.txs.map((t) => {
                const c = PF.store.category(t.categoryId);
                return `<tr><td style="white-space:nowrap">${U.fmtDate(t.date)}</td>
                  <td>${(PF.store.TX_TYPES[t.type] || {}).label || t.type}</td>
                  <td>${U.esc(t.merchant || "—")}</td>
                  <td>${U.esc(c.name)}${t.sub ? ` <span class="muted">· ${U.esc(t.sub)}</span>` : ""}</td>
                  <td class="muted">${U.esc(t.method || "—")}</td>
                  <td class="num">${PF.ui.txAmount(t)}</td></tr>`;
              }).join("") || `<tr><td colspan="6" class="muted" style="text-align:center;padding:24px">No transactions in this period</td></tr>`}</tbody>
            </table>
          </div>
        </div>
      </div>`;

    el.querySelector("#rp-csv").addEventListener("click", () => exportCSV(r, label));
    el.querySelector("#rp-xls").addEventListener("click", () => exportCSV(r, label, true));
    el.querySelector("#rp-print").addEventListener("click", () => window.print());
    el.querySelector("#rp-pdf").addEventListener("click", () => {
      PF.ui.toast("🖨 Use your browser's print dialog → “Save as PDF”", { duration: 4200 });
      setTimeout(() => window.print(), 600);
    });
  }

  function tile(label, v, cls = "", raw = false) {
    return `<div class="card stat"><div class="stat-label">${label}</div>
      <div class="stat-value ${cls}">${raw ? v : U.money(v)}</div></div>`;
  }

  function exportCSV(r, label, excel = false) {
    const rows = [
      ["Aura Finance Report", label],
      [],
      ["Date", "Time", "Type", "Merchant", "Category", "Subcategory", "Method", "Status", "Tags", "Notes", "Amount"],
      ...r.txs.map((t) => [
        t.date, t.time || "", (PF.store.TX_TYPES[t.type] || {}).label || t.type,
        t.merchant || "", PF.store.category(t.categoryId).name, t.sub || "",
        t.method || "", t.status || "", (t.tags || []).join("|"), t.notes || "",
        ((PF.store.TX_TYPES[t.type] || {}).flow || 0) < 0 ? -t.amount : t.amount,
      ]),
      [],
      ["Total income", "", "", "", "", "", "", "", "", "", r.tot.income],
      ["Total spending", "", "", "", "", "", "", "", "", "", -r.tot.spending],
      ["Net", "", "", "", "", "", "", "", "", "", r.tot.net],
    ];
    const name = `aura-report-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    // Excel flavor: BOM so it opens with proper encoding
    const content = (excel ? "﻿" : "") + U.toCSV(rows);
    U.download(name, content, "text/csv;charset=utf-8");
    PF.ui.toast(`⬇️ Exported ${r.txs.length} rows`);
  }

  PF.pages.reports = { title: "Reports", icon: "🧮", render };
})(window.PF);
