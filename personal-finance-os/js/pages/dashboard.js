/* ============================================================
   pages/dashboard.js — the home overview.
   Answers: cash on hand, spent today/week/month/year, safe to
   spend, bills coming, debt owed, goal progress, net worth.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  function spentBetween(sKey, eKey) {
    return U.sum(
      PF.store.get().transactions.filter(
        (t) => PF.store.SPEND_TYPES.includes(t.type) && t.date >= sKey && t.date <= eKey),
      (t) => t.amount);
  }

  function render(el) {
    const s = PF.store.get();
    const range = PF.dateFilter.range();
    const txs = PF.store.txInRange(range);
    const tot = PF.store.totals(txs);

    const now = new Date();
    const today = U.todayKey();
    const weekStart = U.toKey(U.startOfWeek(now, s.settings.firstDayOfWeek));
    const monthStart = U.toKey(U.startOfMonth(now));
    const yearStart = `${now.getFullYear()}-01-01`;

    const cash = PF.store.cashAvailable();
    const safe = PF.store.safeToSpend();
    const netWorth = PF.store.netWorth();
    const saved = PF.store.totalSaved();
    const invested = PF.store.totalInvested();
    const debt = PF.store.totalCardDebt();
    const assets = cash + saved + invested;
    const upcoming = PF.store.upcomingBills(14);
    const billsDue30 = U.sum(PF.store.upcomingBills(30), (u) => u.bill.amount);
    const subsMonthly = PF.store.subsMonthlyTotal();

    const spendCards = [
      { label: "Today", v: spentBetween(today, today) },
      { label: "This Week", v: spentBetween(weekStart, today) },
      { label: "This Month", v: spentBetween(monthStart, today) },
      { label: "This Year", v: spentBetween(yearStart, today) },
    ];

    // greeting
    const h = now.getHours();
    const greet = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";

    el.innerHTML = `
      <div class="section-gap">

        <!-- Hero -->
        <div class="dash-hero">
          <div class="card hoverable" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">
            <div id="stst-ring"></div>
            <div class="grow" style="min-width:150px">
              <div class="stat-label">${greet} ✨</div>
              <div class="stat-label" style="margin-top:10px">Safe to Spend</div>
              <div class="stat-value ${safe >= 0 ? "" : "neg"}" id="stst-val"></div>
              <div class="stat-sub">after upcoming bills & renewals (30d)</div>
              <div style="margin-top:10px" class="flex" >
                <span class="badge ${cash >= 0 ? "badge-good" : "badge-critical"}">💵 Cash ${U.money(cash)}</span>
              </div>
            </div>
          </div>
          <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:16px">
            ${spendCards.map((c, i) => `
              <div class="card stat hoverable" style="animation-delay:${i * 60}ms">
                <div class="stat-label">Spent ${c.label}</div>
                <div class="stat-value neg" data-count="${c.v}">${U.money(c.v, { compact: true })}</div>
                <div class="stat-sub">${c.label === "Today" ? "keep it cozy 🌱" : `avg ${U.money(c.v / Math.max(1, c.label === "This Week" ? U.daysBetween(weekStart, today) + 1 : c.label === "This Month" ? now.getDate() : Math.ceil((now - new Date(now.getFullYear(),0,1)) / 86400000)))} / day`}</div>
              </div>`).join("")}
          </div>
        </div>

        <!-- Stat grid -->
        <div class="grid grid-stats">
          ${statTile("💎", "Net Worth", netWorth, netWorth >= 0 ? "you're building something" : "let's climb back up")}
          ${statTile("🏛️", "Total Assets", assets, "cash + savings + investments")}
          ${statTile("📥", "Income", tot.income, PF.dateFilter.label(), "pos")}
          ${statTile("📤", "Expenses", tot.spending, PF.dateFilter.label(), "neg")}
          ${statTile("🏦", "Savings", saved, "all-time deposits")}
          ${statTile("📈", "Investments", invested, "all-time contributions")}
          ${statTile("💳", "Card Debt", debt, debt > 0 ? "across " + s.cards.length + " card" + (s.cards.length === 1 ? "" : "s") : "debt-free 🎉", debt > 0 ? "neg" : "pos")}
          ${statTile("🧾", "Bills Due (30d)", billsDue30, upcoming.length + " upcoming")}
          ${statTile("🔄", "Subscriptions", subsMonthly, "per month")}
        </div>

        <!-- Charts row -->
        <div class="grid grid-2">
          <div class="card">
            <div class="card-header">
              <span class="card-title">💹 Cash Flow — ${U.esc(PF.dateFilter.label())}</span>
              <div class="legend-row">
                <span class="li"><span class="sw" style="background:${PF.charts.income()}"></span>Income</span>
                <span class="li"><span class="sw" style="background:${PF.charts.expense()}"></span>Spending</span>
              </div>
            </div>
            <div class="chart-box" style="height:240px"><canvas id="dash-flow"></canvas></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">🍩 Where it went</span></div>
            <div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">
              <div class="chart-box" style="height:220px;flex:1;min-width:180px"><canvas id="dash-cats"></canvas></div>
              <div id="dash-cats-legend" style="flex:1;min-width:160px;display:flex;flex-direction:column;gap:8px"></div>
            </div>
          </div>
        </div>

        <!-- Bills + goals + recent -->
        <div class="grid grid-3">
          <div class="card">
            <div class="card-header">
              <span class="card-title">📅 Bills coming soon</span>
              <a href="#/bills" class="btn btn-ghost btn-sm">All bills</a>
            </div>
            <div id="dash-bills"></div>
          </div>
          <div class="card">
            <div class="card-header">
              <span class="card-title">🎯 Savings goals</span>
              <a href="#/goals" class="btn btn-ghost btn-sm">All goals</a>
            </div>
            <div id="dash-goals" style="display:flex;flex-direction:column;gap:14px"></div>
          </div>
          <div class="card">
            <div class="card-header">
              <span class="card-title">🧾 Recent activity</span>
              <a href="#/transactions" class="btn btn-ghost btn-sm">All transactions</a>
            </div>
            <div id="dash-recent"></div>
          </div>
        </div>
      </div>`;

    // safe-to-spend ring: ratio of safe cash vs total cash
    const ratio = cash > 0 ? U.clamp(safe / cash, 0, 1) : 0;
    el.querySelector("#stst-ring").innerHTML = PF.ui.ring(ratio, {
      size: 130, stroke: 12,
      color: safe < 0 ? "var(--critical)" : ratio < 0.25 ? "var(--warning)" : "var(--accent)",
      center: `<div class="big">${Math.round(ratio * 100)}%</div><div class="small">of cash free</div>`,
    });
    U.countUp(el.querySelector("#stst-val"), safe);
    el.querySelectorAll("[data-count]").forEach((n) =>
      U.countUp(n, +n.dataset.count, { fmt: (v) => U.money(v, { compact: true }) }));

    renderFlowChart(el, txs, range);
    renderCatChart(el, txs);
    renderBills(el, upcoming);
    renderGoals(el, s);
    renderRecent(el, s);
  }

  function statTile(emoji, label, value, sub, cls = "") {
    return `
      <div class="card stat hoverable">
        <div class="stat-label"><span class="stat-icon">${emoji}</span>${U.esc(label)}</div>
        <div class="stat-value ${cls}" data-count="${value}">${U.money(value, { compact: true })}</div>
        <div class="stat-sub">${U.esc(sub)}</div>
      </div>`;
  }

  /* ---- charts ---- */
  function bucketize(txs, range) {
    // choose day or month buckets by range span
    let { start, end } = range;
    if (!start || !end) {
      const t = PF.store.get().transactions;
      start = t.length ? t.reduce((m, x) => (x.date < m ? x.date : m), U.todayKey()) : U.todayKey();
      end = U.todayKey();
    }
    const span = U.daysBetween(start, end);
    const byMonth = span > 62;
    const buckets = new Map();
    let d = U.fromKey(start);
    const endD = U.fromKey(end);
    let guard = 0;
    while (d <= endD && guard++ < 800) {
      const key = byMonth ? U.toKey(d).slice(0, 7) : U.toKey(d);
      if (!buckets.has(key)) buckets.set(key, { income: 0, spend: 0 });
      d = byMonth ? U.addMonths(new Date(d.getFullYear(), d.getMonth(), 1), 1) : U.addDays(d, 1);
    }
    for (const t of txs) {
      const key = byMonth ? t.date.slice(0, 7) : t.date;
      const b = buckets.get(key);
      if (!b) continue;
      if (t.type === "income" || t.type === "refund") b.income += t.amount;
      else if (PF.store.SPEND_TYPES.includes(t.type)) b.spend += t.amount;
    }
    const labels = [...buckets.keys()].map((k) =>
      byMonth ? U.MONTHS_S[+k.slice(5, 7) - 1] + " " + k.slice(2, 4)
              : U.fmtDateShort(k));
    return { labels, rows: [...buckets.values()] };
  }

  function renderFlowChart(el, txs, range) {
    const { labels, rows } = bucketize(txs, range);
    PF.charts.make(el.querySelector("#dash-flow"), {
      type: "bar",
      data: {
        labels,
        datasets: [
          { label: "Income", data: rows.map((r) => r.income),
            backgroundColor: PF.charts.income(), borderRadius: 4, maxBarThickness: 18 },
          { label: "Spending", data: rows.map((r) => r.spend),
            backgroundColor: PF.charts.expense(), borderRadius: 4, maxBarThickness: 18 },
        ],
      },
    });
  }

  function renderCatChart(el, txs) {
    const byCat = new Map();
    for (const t of txs) {
      if (!PF.store.SPEND_TYPES.includes(t.type)) continue;
      byCat.set(t.categoryId, (byCat.get(t.categoryId) || 0) + t.amount);
    }
    const entries = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
    const top = entries.slice(0, 6);
    const restSum = U.sum(entries.slice(6), (e) => e[1]);
    if (restSum > 0) top.push(["__rest", restSum]);
    const total = U.sum(top, (e) => e[1]);

    const canvas = el.querySelector("#dash-cats");
    const legend = el.querySelector("#dash-cats-legend");
    if (!top.length) {
      canvas.closest(".card").querySelector("div[style]").innerHTML =
        PF.ui.empty("🕊️", "No spending here", "Nothing spent in this period — enjoy it!");
      return;
    }
    const cats = top.map(([id]) => id === "__rest"
      ? { name: "Everything else", icon: "✨", color: "#8b877e" }
      : PF.store.category(id));
    PF.charts.make(canvas, {
      type: "doughnut",
      data: {
        labels: cats.map((c) => c.name),
        datasets: [{
          data: top.map((e) => e[1]),
          backgroundColor: cats.map((c) => c.color),
          borderWidth: 2,
          borderColor: PF.charts.cssVar("--surface-solid"),
          hoverOffset: 6,
        }],
      },
      options: { cutout: "68%", plugins: { tooltip: { callbacks: {
        label: (ctx) => ` ${ctx.label}: ${U.money(ctx.parsed)} (${((ctx.parsed / total) * 100).toFixed(0)}%)`,
      } } } },
    });
    legend.innerHTML = top.map(([id, v], i) => `
      <div class="flex-between" style="font-size:12.5px">
        <span class="flex" style="gap:7px"><span class="cat-dot" style="background:${cats[i].color}"></span>
          <span class="truncate">${cats[i].icon} ${U.esc(cats[i].name)}</span></span>
        <b class="mono">${U.money(v, { decimals: 0 })}</b>
      </div>`).join("");
  }

  function renderBills(el, upcoming) {
    const box = el.querySelector("#dash-bills");
    if (!upcoming.length) {
      box.innerHTML = PF.ui.empty("😌", "Nothing due soon", "No bills in the next two weeks.");
      return;
    }
    box.innerHTML = upcoming.slice(0, 5).map((u) => `
      <div class="list-row">
        <div class="tx-icon" style="background:${u.overdue ? "color-mix(in srgb, var(--critical) 14%, transparent)" : "var(--accent-soft)"}">${u.bill.icon || "🧾"}</div>
        <div class="lr-main">
          <div class="lr-title truncate">${U.esc(u.bill.name)}</div>
          <div class="lr-sub">${u.overdue
            ? `<span style="color:var(--critical);font-weight:650">Overdue ${-u.daysUntil}d</span>`
            : u.daysUntil === 0 ? `<span style="color:var(--warning);font-weight:650">Due today</span>`
            : `in ${u.daysUntil} day${u.daysUntil === 1 ? "" : "s"}`}</div>
        </div>
        <div class="lr-amount">${U.money(u.bill.amount)}</div>
      </div>`).join("");
  }

  function renderGoals(el, s) {
    const box = el.querySelector("#dash-goals");
    if (!s.goals.length) {
      box.innerHTML = PF.ui.empty("🎯", "No goals yet", "Create a savings goal to see progress here.",
        `<a class="btn btn-soft btn-sm" href="#/goals">Create a goal</a>`);
      return;
    }
    box.innerHTML = s.goals.slice(0, 4).map((g) => {
      const saved = PF.store.goalSaved(g.id);
      const r = g.target > 0 ? saved / g.target : 0;
      return `
        <div>
          <div class="flex-between" style="margin-bottom:5px;font-size:13px">
            <span style="font-weight:620">${g.emoji || "🎯"} ${U.esc(g.name)}</span>
            <span class="muted mono">${Math.round(r * 100)}%</span>
          </div>
          ${PF.ui.bar(r)}
          <div class="flex-between" style="margin-top:4px;font-size:11.5px;color:var(--text-3)">
            <span>${U.money(saved, { decimals: 0 })}</span><span>${U.money(g.target, { decimals: 0 })}</span>
          </div>
        </div>`;
    }).join("");
  }

  function renderRecent(el, s) {
    const box = el.querySelector("#dash-recent");
    const recent = [...s.transactions]
      .sort((a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")))
      .slice(0, 6);
    if (!recent.length) {
      box.innerHTML = PF.ui.empty("🌸", "No transactions yet", "Tap the + button to add your first one.");
      return;
    }
    box.innerHTML = recent.map((t) => {
      const cat = PF.store.category(t.categoryId);
      return `
        <div class="list-row">
          ${PF.ui.txIcon(t)}
          <div class="lr-main">
            <div class="lr-title truncate">${U.esc(t.merchant || cat.name)}</div>
            <div class="lr-sub">${U.fmtRelative(t.date)} · ${U.esc(cat.name)}</div>
          </div>
          <div class="lr-amount">${PF.ui.txAmount(t)}</div>
        </div>`;
    }).join("");
  }

  PF.pages.dashboard = { title: "Dashboard", icon: "🏠", render };
})(window.PF);
