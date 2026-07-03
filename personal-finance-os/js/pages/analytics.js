/* ============================================================
   pages/analytics.js — interactive analytics.
   Income vs expenses, cash flow, categories, monthly trends,
   debt reduction, savings growth, net worth, spending heatmap,
   top merchants, subscription costs, financial score.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  function monthlySeries(monthsBack = 12) {
    const s = PF.store.get();
    const now = new Date();
    const out = [];
    for (let i = monthsBack - 1; i >= 0; i--) {
      const d = U.addMonths(now, -i);
      const sKey = U.toKey(U.startOfMonth(d));
      const eKey = U.toKey(U.endOfMonth(d));
      const txs = s.transactions.filter((t) => t.date >= sKey && t.date <= eKey);
      const tot = PF.store.totals(txs);
      out.push({ label: U.MONTHS_S[d.getMonth()] + (d.getMonth() === 0 ? " " + d.getFullYear() : ""), ...tot });
    }
    return out;
  }

  function financialScore() {
    const s = PF.store.get();
    const now = new Date();
    const mKey = U.toKey(U.startOfMonth(now));
    const monthTx = s.transactions.filter((t) => t.date >= mKey);
    const tot = PF.store.totals(monthTx);
    const parts = [];

    // 1) savings rate (25 pts): saved+invested / income
    const rate = tot.income > 0 ? (tot.savings + tot.investment) / tot.income : 0;
    parts.push({ label: "Savings rate", pts: U.clamp(rate / 0.2, 0, 1) * 25, tip: `${Math.round(rate * 100)}% of income (aim 20%+)` });
    // 2) spending vs income (25 pts)
    const spendRatio = tot.income > 0 ? tot.spending / tot.income : 1;
    parts.push({ label: "Spend vs income", pts: U.clamp(1.1 - spendRatio, 0, 1) * 25, tip: `spending ${Math.round(spendRatio * 100)}% of income` });
    // 3) card utilization (20 pts)
    const limit = U.sum(s.cards, (c) => c.limit);
    const util = limit > 0 ? PF.store.totalCardDebt() / limit : 0;
    parts.push({ label: "Card utilization", pts: U.clamp(1 - util / 0.5, 0, 1) * 20, tip: `${Math.round(util * 100)}% used (aim <30%)` });
    // 4) bills on time (15 pts)
    const overdue = PF.store.upcomingBills(30).filter((u) => u.overdue).length;
    parts.push({ label: "Bills on time", pts: overdue === 0 ? 15 : Math.max(0, 15 - overdue * 5), tip: overdue ? `${overdue} overdue` : "nothing overdue" });
    // 5) emergency cushion (15 pts): cash+savings vs 3 months avg spending
    const avgSpend = U.sum(monthlySeries(3), (m) => m.spending) / 3 || 1;
    const cushion = (PF.store.cashAvailable() + PF.store.totalSaved()) / (avgSpend * 3);
    parts.push({ label: "Emergency cushion", pts: U.clamp(cushion, 0, 1) * 15, tip: `${(cushion * 3).toFixed(1)} months covered (aim 3+)` });

    const score = Math.round(U.sum(parts, (p) => p.pts));
    return { score, parts };
  }

  function render(el) {
    const s = PF.store.get();
    const range = PF.dateFilter.range();
    const txs = PF.store.txInRange(range);
    const { score, parts } = financialScore();
    const grade = score >= 80 ? ["Excellent", "var(--good)"] : score >= 60 ? ["Solid", "var(--accent)"]
      : score >= 40 ? ["Getting there", "var(--warning)"] : ["Needs love", "var(--critical)"];

    el.innerHTML = `
      <div class="section-gap">
        <div class="grid" style="grid-template-columns:minmax(280px,360px) 1fr;align-items:stretch">
          <div class="card" style="display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center">
            <span class="card-title">🏆 Financial Score</span>
            ${PF.ui.ring(score / 100, { size: 150, stroke: 13, color: grade[1],
              center: `<div class="big" style="font-size:30px">${score}</div><div class="small">out of 100</div>` })}
            <b style="color:${grade[1]}">${grade[0]}</b>
            <div style="display:flex;flex-direction:column;gap:7px;width:100%;margin-top:6px;text-align:left">
              ${parts.map((p) => `
                <div style="font-size:12px">
                  <div class="flex-between"><span>${p.label}</span><span class="muted">${p.tip}</span></div>
                  ${PF.ui.bar(p.pts / (p.label === "Savings rate" || p.label === "Spend vs income" ? 25 : p.label === "Card utilization" ? 20 : 15))}
                </div>`).join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <span class="card-title">📈 Income vs Expenses — 12 months</span>
              <div class="legend-row">
                <span class="li"><span class="sw" style="background:${PF.charts.income()}"></span>Income</span>
                <span class="li"><span class="sw" style="background:${PF.charts.expense()}"></span>Spending</span>
              </div>
            </div>
            <div class="chart-box" style="height:280px"><canvas id="an-ive"></canvas></div>
          </div>
        </div>

        <div class="grid grid-2">
          <div class="card">
            <div class="card-header"><span class="card-title">💹 Net cash flow by month</span></div>
            <div class="chart-box" style="height:230px"><canvas id="an-flow"></canvas></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">💎 Net worth trajectory</span></div>
            <div class="chart-box" style="height:230px"><canvas id="an-nw"></canvas></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">🏦 Savings growth (cumulative)</span></div>
            <div class="chart-box" style="height:230px"><canvas id="an-savings"></canvas></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">💳 Debt payments by month</span></div>
            <div class="chart-box" style="height:230px"><canvas id="an-debt"></canvas></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">🍩 Categories — ${U.esc(PF.dateFilter.label())}</span></div>
            <div class="chart-box" style="height:250px"><canvas id="an-cats"></canvas></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">🏪 Top merchants — ${U.esc(PF.dateFilter.label())}</span></div>
            <div class="chart-box" style="height:250px"><canvas id="an-merchants"></canvas></div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <span class="card-title">🔥 Spending heatmap — last 6 months</span>
            <span class="muted" style="font-size:12px">darker = more spent that day</span>
          </div>
          <div class="heatmap" id="an-heat"></div>
        </div>

        <div class="card">
          <div class="card-header"><span class="card-title">🔄 Subscription costs</span></div>
          <div class="chart-box" style="height:200px"><canvas id="an-subs"></canvas></div>
        </div>
      </div>`;

    const series = monthlySeries(12);
    const labels = series.map((m) => m.label);
    const tick = PF.charts.cssVar("--chart-tick");

    // income vs expenses
    PF.charts.make(el.querySelector("#an-ive"), {
      type: "bar",
      data: { labels, datasets: [
        { label: "Income", data: series.map((m) => m.income), backgroundColor: PF.charts.income(), borderRadius: 4, maxBarThickness: 18 },
        { label: "Spending", data: series.map((m) => m.spending), backgroundColor: PF.charts.expense(), borderRadius: 4, maxBarThickness: 18 },
      ] },
    });

    // net flow line
    PF.charts.make(el.querySelector("#an-flow"), {
      type: "line",
      data: { labels, datasets: [{
        label: "Net flow", data: series.map((m) => m.net),
        borderColor: PF.charts.accent(), borderWidth: 2,
        backgroundColor: PF.charts.alpha(PF.charts.accent(), 0.15),
        fill: true, tension: 0.35, pointRadius: 0, pointHitRadius: 12,
      }] },
    });

    // net worth trajectory: reconstruct by walking months backward from today
    const nwNow = PF.store.netWorth();
    const nwData = [];
    let acc = nwNow;
    for (let i = series.length - 1; i >= 0; i--) {
      nwData[i] = acc;
      acc -= series[i].net; // remove that month's net to step back
    }
    PF.charts.make(el.querySelector("#an-nw"), {
      type: "line",
      data: { labels, datasets: [{
        label: "Net worth", data: nwData,
        borderColor: PF.charts.palette()[0], borderWidth: 2,
        backgroundColor: PF.charts.alpha(PF.charts.palette()[0], 0.14),
        fill: true, tension: 0.3, pointRadius: 0, pointHitRadius: 12,
      }] },
    });

    // savings cumulative
    let run = 0;
    PF.charts.make(el.querySelector("#an-savings"), {
      type: "line",
      data: { labels, datasets: [{
        label: "Saved", data: series.map((m) => (run += m.savings)),
        borderColor: PF.charts.income(), borderWidth: 2,
        backgroundColor: PF.charts.alpha(PF.charts.income(), 0.15),
        fill: true, tension: 0.3, pointRadius: 0, pointHitRadius: 12,
      }] },
    });

    // debt payments
    PF.charts.make(el.querySelector("#an-debt"), {
      type: "bar",
      data: { labels, datasets: [{
        label: "Debt payments", data: series.map((m) => m.debt),
        backgroundColor: PF.charts.palette()[4], borderRadius: 4, maxBarThickness: 22,
      }] },
    });

    // categories polar
    const byCat = new Map();
    for (const t of txs) {
      if (!PF.store.SPEND_TYPES.includes(t.type)) continue;
      byCat.set(t.categoryId, (byCat.get(t.categoryId) || 0) + t.amount);
    }
    const catEntries = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    PF.charts.make(el.querySelector("#an-cats"), {
      type: "doughnut",
      data: {
        labels: catEntries.map(([id]) => PF.store.category(id).name),
        datasets: [{
          data: catEntries.map(([, v]) => v),
          backgroundColor: catEntries.map(([id]) => PF.store.category(id).color),
          borderWidth: 2, borderColor: PF.charts.cssVar("--surface-solid"), hoverOffset: 6,
        }],
      },
      options: { cutout: "62%", plugins: { legend: { display: true, position: "right",
        labels: { color: tick, boxWidth: 10, boxHeight: 10, font: { size: 11 } } } } },
    });

    // top merchants horizontal bar
    const byM = new Map();
    for (const t of txs) {
      if (!PF.store.SPEND_TYPES.includes(t.type) || !t.merchant) continue;
      byM.set(t.merchant, (byM.get(t.merchant) || 0) + t.amount);
    }
    const topM = [...byM.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    PF.charts.make(el.querySelector("#an-merchants"), {
      type: "bar",
      data: { labels: topM.map(([m]) => m), datasets: [{
        label: "Spent", data: topM.map(([, v]) => v),
        backgroundColor: PF.charts.palette()[7], borderRadius: 4, maxBarThickness: 16,
      }] },
      options: { indexAxis: "y", scales: {
        x: { grid: { color: PF.charts.cssVar("--grid-line") }, ticks: { color: tick, callback: (v) => U.money(v, { compact: true, decimals: 0 }) } },
        y: { grid: { display: false }, ticks: { color: tick, font: { size: 11 } } },
      } },
    });

    // subscriptions bar
    const subs = s.subscriptions.filter((x) => x.active !== false)
      .map((x) => [x.name, PF.store.subMonthlyCost(x)]).sort((a, b) => b[1] - a[1]);
    PF.charts.make(el.querySelector("#an-subs"), {
      type: "bar",
      data: { labels: subs.map(([n]) => n), datasets: [{
        label: "Per month", data: subs.map(([, v]) => v),
        backgroundColor: PF.charts.palette()[2], borderRadius: 4, maxBarThickness: 30,
      }] },
    });

    renderHeatmap(el, s);
  }

  function renderHeatmap(el, s) {
    const box = el.querySelector("#an-heat");
    const days = 182;
    const byDay = new Map();
    const startKey = U.toKey(U.addDays(new Date(), -days + 1));
    for (const t of s.transactions) {
      if (!PF.store.SPEND_TYPES.includes(t.type) || t.date < startKey) continue;
      byDay.set(t.date, (byDay.get(t.date) || 0) + t.amount);
    }
    const max = Math.max(1, ...byDay.values());
    let html = "";
    for (let i = days - 1; i >= 0; i--) {
      const key = U.toKey(U.addDays(new Date(), -i));
      const v = byDay.get(key) || 0;
      // sequential single-hue ramp via opacity of the expense hue
      const alpha = v === 0 ? 0 : 0.15 + 0.85 * Math.sqrt(v / max);
      html += `<i title="${U.fmtDate(key)} — ${U.money(v)}" style="${v ? `background:${PF.charts.alpha(PF.charts.expense(), alpha)};border-color:transparent` : ""}"></i>`;
    }
    box.innerHTML = html;
  }

  PF.pages.analytics = { title: "Analytics", icon: "📊", render };
})(window.PF);
