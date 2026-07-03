/* ============================================================
   pages/budgets.js — monthly & weekly category budgets with
   progress bars, warnings and per-month history.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  function render(el) {
    const s = PF.store.get();
    const monthly = s.budgets.filter((b) => b.period === "monthly");
    const weekly = s.budgets.filter((b) => b.period === "weekly");
    const now = new Date();

    const totalBudget = U.sum(monthly, (b) => b.amount);
    const totalSpent = U.sum(monthly, (b) => PF.store.budgetProgress(b).spent);

    el.innerHTML = `
      <div class="section-gap">
        <div class="grid" style="grid-template-columns:minmax(260px,340px) 1fr;align-items:start">
          <div class="card" style="display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center">
            <span class="card-title">📊 ${U.MONTHS[now.getMonth()]} overview</span>
            ${PF.ui.ring(totalBudget ? totalSpent / totalBudget : 0, {
              size: 150, stroke: 13,
              center: `<div class="big">${totalBudget ? Math.round((totalSpent / totalBudget) * 100) : 0}%</div><div class="small">of budget used</div>`,
            })}
            <div style="font-size:13.5px;color:var(--text-2)">
              <b class="mono">${U.money(totalSpent)}</b> of <b class="mono">${U.money(totalBudget)}</b>
            </div>
            <div class="stat-sub">${totalBudget - totalSpent >= 0
              ? U.money(totalBudget - totalSpent) + " remaining this month"
              : "over by " + U.money(totalSpent - totalBudget) + " 😬"}</div>
            <button class="btn btn-primary w-100" id="bud-add">＋ New budget</button>
          </div>

          <div class="section-gap">
            ${section("🗓️ Monthly budgets", monthly, "monthly")}
            ${section("📆 Weekly budgets", weekly, "weekly")}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><span class="card-title">🕰️ Budget history — last 6 months</span></div>
          <div class="chart-box" style="height:220px"><canvas id="bud-hist"></canvas></div>
        </div>
      </div>`;

    renderHistory(el, monthly);
    bind(el);
  }

  function section(title, budgets, period) {
    if (!budgets.length) {
      return `<div class="card">${PF.ui.empty(period === "monthly" ? "🌙" : "🍃",
        `No ${period} budgets`, "Set limits per category to keep spending intentional.")}</div>`;
    }
    return `<div class="card">
      <div class="card-header"><span class="card-title">${title}</span></div>
      <div style="display:flex;flex-direction:column;gap:16px">
        ${budgets.map((b) => {
          const cat = PF.store.category(b.categoryId);
          const p = PF.store.budgetProgress(b);
          const remaining = b.amount - p.spent;
          const warn = p.ratio >= 1 ? `<span class="badge badge-critical">over budget</span>`
            : p.ratio >= 0.85 ? `<span class="badge badge-warning">almost there</span>` : "";
          return `
          <div data-budget="${b.id}">
            <div class="flex-between" style="margin-bottom:6px">
              <span class="flex" style="gap:8px;font-size:13.5px;font-weight:640">
                <span class="cat-dot" style="background:${cat.color}"></span>
                ${cat.icon} ${U.esc(cat.name)}${b.sub ? ` <span class="muted">· ${U.esc(b.sub)}</span>` : ""} ${warn}
              </span>
              <span class="flex" style="gap:4px">
                <button class="icon-btn" data-edit="${b.id}" title="Edit">✏️</button>
                <button class="icon-btn" data-del="${b.id}" title="Delete">🗑️</button>
              </span>
            </div>
            ${PF.ui.bar(p.ratio, { thick: true })}
            <div class="flex-between" style="margin-top:5px;font-size:12px;color:var(--text-3)">
              <span class="mono">${U.money(p.spent)} spent</span>
              <span class="mono" style="${remaining < 0 ? "color:var(--critical);font-weight:700" : ""}">
                ${remaining >= 0 ? U.money(remaining) + " left" : U.money(-remaining) + " over"} / ${U.money(b.amount)}</span>
            </div>
          </div>`;
        }).join("")}
      </div>
    </div>`;
  }

  function renderHistory(el, monthly) {
    const now = new Date();
    const labels = [], spentData = [], budgetData = [];
    for (let i = 5; i >= 0; i--) {
      const d = U.addMonths(now, -i);
      labels.push(U.MONTHS_S[d.getMonth()]);
      const spent = U.sum(monthly, (b) => PF.store.budgetProgress(b, d).spent);
      spentData.push(spent);
      budgetData.push(U.sum(monthly, (b) => b.amount));
    }
    PF.charts.make(el.querySelector("#bud-hist"), {
      type: "bar",
      data: {
        labels,
        datasets: [
          { label: "Spent", data: spentData, backgroundColor: PF.charts.expense(), borderRadius: 4, maxBarThickness: 26 },
          { label: "Budget", data: budgetData, type: "line", borderColor: PF.charts.cssVar("--chart-tick"),
            borderDash: [5, 4], borderWidth: 2, pointRadius: 0, fill: false },
        ],
      },
    });
  }

  function bind(el) {
    el.addEventListener("click", async (e) => {
      if (e.target.closest("#bud-add")) { editor(); return; }
      const ed = e.target.closest("[data-edit]");
      if (ed) { editor(ed.dataset.edit); return; }
      const del = e.target.closest("[data-del]");
      if (del) {
        const ok = await PF.ui.confirm("Delete budget?", "The category's transactions are kept — only the limit is removed.", { danger: true, okLabel: "Delete" });
        if (ok) {
          PF.store.commit("Delete budget", (s) => {
            s.budgets = s.budgets.filter((b) => b.id !== del.dataset.del);
          });
          PF.ui.toast("🗑️ Budget removed", { action: { label: "Undo", fn: () => PF.undo.undo() } });
        }
      }
    });
  }

  function editor(id = null) {
    const s = PF.store.get();
    const existing = id ? s.budgets.find((b) => b.id === id) : null;
    const b = existing ? { ...existing } : { period: "monthly", categoryId: "food", sub: "", amount: "" };
    PF.ui.modal({
      title: existing ? "Edit budget" : "New budget",
      size: "narrow",
      body: `
        <div class="field"><label>Period</label>
          <div class="seg w-100">
            <button type="button" class="${b.period === "monthly" ? "active" : ""}" data-p="monthly" style="flex:1">Monthly</button>
            <button type="button" class="${b.period === "weekly" ? "active" : ""}" data-p="weekly" style="flex:1">Weekly</button>
          </div></div>
        <div class="field"><label>Category</label>
          <select class="input" id="be-cat">${PF.ui.categoryOptions(b.categoryId, "expense")}</select></div>
        <div class="field"><label>Subcategory (optional — budget just one)</label>
          <select class="input" id="be-sub">${PF.ui.subOptions(b.categoryId, b.sub)}</select></div>
        <div class="field"><label>Limit amount</label>
          <input class="input" id="be-amount" type="number" min="0" step="0.01" value="${b.amount}" placeholder="0.00"></div>`,
      footer: `<button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="be-save">${existing ? "Save" : "Create"}</button>`,
      onOpen: (m, close) => {
        m.addEventListener("click", (e) => {
          const p = e.target.closest("[data-p]");
          if (p) {
            b.period = p.dataset.p;
            m.querySelectorAll("[data-p]").forEach((x) => x.classList.toggle("active", x === p));
          }
        });
        m.querySelector("#be-cat").addEventListener("change", (e) => {
          m.querySelector("#be-sub").innerHTML = PF.ui.subOptions(e.target.value, "");
        });
        m.querySelector("#be-save").addEventListener("click", () => {
          const amount = parseFloat(m.querySelector("#be-amount").value);
          if (!(amount > 0)) { PF.ui.toast("Enter a limit above zero"); return; }
          const data = {
            id: existing ? existing.id : U.uid(),
            period: b.period,
            categoryId: m.querySelector("#be-cat").value,
            sub: m.querySelector("#be-sub").value,
            amount: U.round2(amount),
          };
          PF.store.commit(existing ? "Edit budget" : "Create budget", (st) => {
            if (existing) {
              const i = st.budgets.findIndex((x) => x.id === existing.id);
              if (i >= 0) st.budgets[i] = data;
            } else st.budgets.push(data);
          });
          close();
          PF.ui.toast(existing ? "✅ Budget updated" : "🎯 Budget created");
        });
      },
    });
  }

  PF.pages.budgets = { title: "Budgets", icon: "🎯", render };
})(window.PF);
