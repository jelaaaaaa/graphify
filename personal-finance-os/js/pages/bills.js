/* ============================================================
   pages/bills.js — recurring & one-time bills, upcoming and
   overdue lists, mark-as-paid (creates a transaction), and a
   month calendar view with due-date dots.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  let calMonth = null; // Date for calendar month being viewed

  function render(el) {
    const s = PF.store.get();
    if (!calMonth) calMonth = U.startOfMonth(new Date());
    const upcoming = PF.store.upcomingBills(45);
    const overdue = upcoming.filter((u) => u.overdue);
    const soon = upcoming.filter((u) => !u.overdue);
    const monthTotal = U.sum(PF.store.upcomingBills(30), (u) => u.bill.amount);

    el.innerHTML = `
      <div class="section-gap">
        <div class="card flex-between" style="flex-wrap:wrap;gap:14px">
          <div class="flex" style="gap:22px;flex-wrap:wrap">
            <div><div class="stat-label">Due next 30 days</div><div class="stat-value">${U.money(monthTotal)}</div></div>
            <div><div class="stat-label">Overdue</div>
              <div class="stat-value" style="color:${overdue.length ? "var(--critical)" : "var(--good)"}">${overdue.length ? U.money(U.sum(overdue, (u) => u.bill.amount)) : "None 🎉"}</div></div>
          </div>
          <button class="btn btn-primary" id="bl-add">＋ Add bill</button>
        </div>

        <div class="grid" style="grid-template-columns:minmax(300px,1.2fr) minmax(280px,1fr);align-items:start">
          <div class="section-gap">
            ${overdue.length ? `
              <div class="card" style="border-color:color-mix(in srgb, var(--critical) 35%, transparent)">
                <div class="card-header"><span class="card-title" style="color:var(--critical)">🚨 Overdue</span></div>
                ${overdue.map(rowHtml).join("")}
              </div>` : ""}
            <div class="card">
              <div class="card-header"><span class="card-title">⏳ Upcoming</span></div>
              ${soon.length ? soon.map(rowHtml).join("") : PF.ui.empty("😌", "All clear", "Nothing due in the next 45 days.")}
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title">📋 All bills</span></div>
              ${s.bills.length ? s.bills.map(manageRow).join("") : PF.ui.empty("🧾", "No bills yet", "Add rent, utilities, insurance — recurring or one-time.")}
            </div>
          </div>

          <div class="card">
            <div class="cal">
              <div class="cal-head">
                <button class="icon-btn" id="cal-prev" aria-label="Previous month">‹</button>
                <b>${U.MONTHS[calMonth.getMonth()]} ${calMonth.getFullYear()}</b>
                <button class="icon-btn" id="cal-next" aria-label="Next month">›</button>
              </div>
              <div class="cal-grid" id="cal-grid"></div>
              <div class="legend-row" style="justify-content:center;padding-top:6px">
                <span class="li"><span class="sw" style="background:var(--warning);border-radius:50%"></span>due</span>
                <span class="li"><span class="sw" style="background:var(--critical);border-radius:50%"></span>overdue</span>
                <span class="li"><span class="sw" style="background:var(--good);border-radius:50%"></span>paid</span>
              </div>
            </div>
          </div>
        </div>
      </div>`;

    renderCalendar(el);
    bind(el);
  }

  function rowHtml(u) {
    const b = u.bill;
    return `
      <div class="list-row">
        <div class="tx-icon" style="background:${u.overdue ? "color-mix(in srgb, var(--critical) 14%, transparent)" : "var(--accent-soft)"}">${b.icon || "🧾"}</div>
        <div class="lr-main">
          <div class="lr-title truncate">${U.esc(b.name)}</div>
          <div class="lr-sub">${u.overdue
            ? `<span style="color:var(--critical);font-weight:650">${-u.daysUntil}d overdue</span> · ${U.fmtDate(u.date)}`
            : u.daysUntil === 0 ? `<span style="color:var(--warning);font-weight:650">Due today</span>`
            : `${U.fmtDate(u.date)} · in ${u.daysUntil}d`}
            ${b.freq !== "once" ? ` · ↻ ${b.freq}` : ""}</div>
        </div>
        <div class="lr-amount">${U.money(b.amount)}</div>
        <button class="btn btn-soft btn-sm" data-paybill="${b.id}" data-due="${u.date}">Pay ✓</button>
      </div>`;
  }

  function manageRow(b) {
    return `
      <div class="list-row">
        <div class="tx-icon" style="background:var(--accent-soft)">${b.icon || "🧾"}</div>
        <div class="lr-main">
          <div class="lr-title truncate">${U.esc(b.name)}</div>
          <div class="lr-sub">${b.freq === "once" ? "one-time" : "repeats " + b.freq} · from ${U.fmtDate(b.due)} · ${(b.payments || []).length} paid</div>
        </div>
        <div class="lr-amount">${U.money(b.amount)}</div>
        <button class="icon-btn" data-edit="${b.id}" title="Edit">✏️</button>
        <button class="icon-btn" data-del="${b.id}" title="Delete">🗑️</button>
      </div>`;
  }

  function renderCalendar(el) {
    const s = PF.store.get();
    const grid = el.querySelector("#cal-grid");
    const first = U.startOfMonth(calMonth);
    const fdow = s.settings.firstDayOfWeek;
    const start = U.startOfWeek(first, fdow);
    const today = U.todayKey();
    const monthStart = U.toKey(first);
    const monthEnd = U.toKey(U.endOfMonth(calMonth));

    // occurrences per day for this month
    const byDay = new Map();
    for (const b of s.bills) {
      for (const occ of PF.store.billOccurrences(b, monthStart, monthEnd)) {
        if (occ.date < monthStart || occ.date > monthEnd) continue;
        if (!byDay.has(occ.date)) byDay.set(occ.date, []);
        byDay.get(occ.date).push({ bill: b, paid: occ.paid });
      }
    }

    const dows = [];
    for (let i = 0; i < 7; i++) dows.push(U.DOW_S[(fdow + i) % 7]);
    let html = dows.map((d) => `<div class="cal-dow">${d}</div>`).join("");
    let d = new Date(start);
    for (let i = 0; i < 42; i++) {
      const key = U.toKey(d);
      const inMonth = d.getMonth() === calMonth.getMonth();
      const occs = byDay.get(key) || [];
      const dots = occs.slice(0, 3).map((o) =>
        `<i class="${o.paid ? "paid" : key < today ? "overdue" : "due"}"></i>`).join("");
      const tip = occs.map((o) => `${o.bill.name} ${U.money(o.bill.amount)}${o.paid ? " ✓" : ""}`).join("\n");
      html += `
        <div class="cal-day ${inMonth ? "" : "other"} ${key === today ? "today" : ""}" ${tip ? `title="${U.escAttr(tip)}"` : ""}>
          <span>${d.getDate()}</span>
          <span class="dots">${dots}</span>
        </div>`;
      d = U.addDays(d, 1);
    }
    grid.innerHTML = html;
  }

  function bind(el) {
    el.querySelector("#cal-prev").addEventListener("click", () => { calMonth = U.addMonths(calMonth, -1); rerender(); });
    el.querySelector("#cal-next").addEventListener("click", () => { calMonth = U.addMonths(calMonth, 1); rerender(); });
    el.addEventListener("click", async (e) => {
      if (e.target.closest("#bl-add")) { editor(); return; }
      const pay = e.target.closest("[data-paybill]");
      if (pay) { payBill(pay.dataset.paybill, pay.dataset.due); return; }
      const ed = e.target.closest("[data-edit]");
      if (ed) { editor(ed.dataset.edit); return; }
      const del = e.target.closest("[data-del]");
      if (del) {
        const ok = await PF.ui.confirm("Delete bill?", "Payments already recorded stay in your transactions.", { danger: true, okLabel: "Delete" });
        if (ok) {
          PF.store.commit("Delete bill", (s) => { s.bills = s.bills.filter((b) => b.id !== del.dataset.del); });
          PF.ui.toast("🗑️ Bill removed", { action: { label: "Undo", fn: () => PF.undo.undo() } });
        }
      }
    });
  }

  function payBill(billId, dueKey) {
    const s = PF.store.get();
    const b = s.bills.find((x) => x.id === billId);
    if (!b) return;
    PF.store.commit(`Pay bill: ${b.name}`, (st) => {
      const bill = st.bills.find((x) => x.id === billId);
      const txId = U.uid();
      st.transactions.push({
        id: txId, type: "expense", amount: b.amount,
        date: U.todayKey(), time: U.nowTime(),
        categoryId: b.categoryId || "bills", sub: "",
        merchant: b.name, notes: `Bill payment (due ${U.fmtDate(dueKey)})`,
        tags: ["bill"], method: "GCash", status: "cleared",
        color: "", recurring: "", favorite: false, location: "", billId,
      });
      bill.payments = bill.payments || [];
      bill.payments.push({ due: dueKey, date: U.todayKey(), txId });
    });
    PF.ui.toast(`✅ ${b.name} marked paid — expense recorded`, { action: { label: "Undo", fn: () => PF.undo.undo() } });
  }

  function editor(id = null) {
    const s = PF.store.get();
    const existing = id ? s.bills.find((b) => b.id === id) : null;
    const b = existing ? { ...existing } : {
      name: "", icon: "🧾", amount: "", due: U.todayKey(), freq: "monthly", categoryId: "bills",
    };
    const icons = ["🧾", "🏠", "⚡", "💧", "🌐", "📱", "🚗", "🛡️", "🎓", "🏥"];
    PF.ui.modal({
      title: existing ? "Edit bill" : "Add bill",
      size: "narrow",
      body: `
        <div class="field"><label>Bill name *</label><input class="input" id="bi-name" placeholder="Rent" value="${U.escAttr(b.name)}"></div>
        <div class="input-row">
          <div class="field"><label>Amount *</label><input class="input" id="bi-amount" type="number" min="0" step="0.01" value="${b.amount}"></div>
          <div class="field"><label>Next due date</label><input class="input" id="bi-due" type="date" value="${b.due}"></div>
        </div>
        <div class="input-row">
          <div class="field"><label>Repeats</label>
            <select class="input" id="bi-freq">
              ${["once", "weekly", "biweekly", "monthly", "quarterly", "yearly"].map((f) =>
                `<option value="${f}" ${b.freq === f ? "selected" : ""}>${f === "once" ? "One-time" : f[0].toUpperCase() + f.slice(1)}</option>`).join("")}
            </select></div>
          <div class="field"><label>Category</label>
            <select class="input" id="bi-cat">${PF.ui.categoryOptions(b.categoryId, "expense")}</select></div>
        </div>
        <div class="field"><label>Icon</label>
          <div class="flex" id="bi-icons" style="flex-wrap:wrap">${icons.map((ic) =>
            `<button type="button" class="chip ${b.icon === ic ? "active" : ""}" data-ic="${ic}" style="font-size:16px">${ic}</button>`).join("")}
          </div></div>`,
      footer: `<button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="bi-save">${existing ? "Save" : "Add bill"}</button>`,
      onOpen: (m, close) => {
        m.querySelector("#bi-icons").addEventListener("click", (e) => {
          const btn = e.target.closest("[data-ic]");
          if (!btn) return;
          b.icon = btn.dataset.ic;
          m.querySelectorAll("[data-ic]").forEach((x) => x.classList.toggle("active", x === btn));
        });
        m.querySelector("#bi-save").addEventListener("click", () => {
          const name = m.querySelector("#bi-name").value.trim();
          const amount = parseFloat(m.querySelector("#bi-amount").value);
          if (!name || !(amount > 0)) { PF.ui.toast("Name and amount are required"); return; }
          const data = {
            id: existing ? existing.id : U.uid(),
            name, icon: b.icon,
            amount: U.round2(amount),
            due: m.querySelector("#bi-due").value || U.todayKey(),
            freq: m.querySelector("#bi-freq").value,
            categoryId: m.querySelector("#bi-cat").value,
            payments: existing ? existing.payments || [] : [],
          };
          PF.store.commit(existing ? "Edit bill" : "Add bill", (st) => {
            if (existing) {
              const i = st.bills.findIndex((x) => x.id === existing.id);
              if (i >= 0) st.bills[i] = data;
            } else st.bills.push(data);
          });
          close();
          PF.ui.toast(existing ? "✅ Bill updated" : "🧾 Bill added");
        });
      },
    });
  }

  PF.pages.bills = { title: "Bills", icon: "📅", render };
})(window.PF);
