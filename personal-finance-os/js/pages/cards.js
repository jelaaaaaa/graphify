/* ============================================================
   pages/cards.js — Credit Card Manager.
   Multiple cards, utilization, statement/due dates, minimum
   payment, projected payoff, payment history, late warnings.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  /** Next occurrence of a day-of-month from today. */
  function nextDay(dayOfMonth) {
    const now = new Date();
    let d = new Date(now.getFullYear(), now.getMonth(), Math.min(dayOfMonth, U.daysInMonth(now.getFullYear(), now.getMonth())));
    if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      d = new Date(now.getFullYear(), now.getMonth() + 1, Math.min(dayOfMonth, U.daysInMonth(now.getFullYear(), now.getMonth() + 1)));
    }
    return d;
  }

  /** Months to pay off balance paying `payment`/month at monthly rate `apr`%. */
  function payoffMonths(balance, payment, aprMonthlyPct) {
    if (balance <= 0) return 0;
    const r = (aprMonthlyPct || 0) / 100;
    if (payment <= balance * r) return Infinity;
    let b = balance, months = 0;
    while (b > 0 && months < 600) {
      b = b * (1 + r) - payment;
      months++;
    }
    return months;
  }

  function render(el) {
    const s = PF.store.get();
    const totalDebt = PF.store.totalCardDebt();
    const totalLimit = U.sum(s.cards, (c) => c.limit);
    const totalUtil = totalLimit ? totalDebt / totalLimit : 0;

    el.innerHTML = `
      <div class="section-gap">
        <div class="card flex-between" style="flex-wrap:wrap;gap:14px">
          <div class="flex" style="gap:22px;flex-wrap:wrap">
            <div><div class="stat-label">Total card debt</div>
              <div class="stat-value ${totalDebt > 0 ? "neg" : "pos"}">${U.money(totalDebt)}</div></div>
            <div><div class="stat-label">Combined limit</div>
              <div class="stat-value">${U.money(totalLimit)}</div></div>
            <div><div class="stat-label">Overall utilization</div>
              <div class="stat-value" style="color:${totalUtil > 0.5 ? "var(--critical)" : totalUtil > 0.3 ? "var(--warning)" : "var(--good)"}">${U.pct(totalUtil * 100)}</div></div>
          </div>
          <button class="btn btn-primary" id="cc-add">＋ Add card</button>
        </div>

        ${s.cards.length ? `<div class="grid grid-2" id="cc-list">
          ${s.cards.map(cardHtml).join("")}
        </div>` : `<div class="card">${PF.ui.empty("💳", "No cards yet",
          "Add your credit cards to track balances, due dates and payoff progress.")}</div>`}
      </div>`;

    bind(el);
  }

  function cardHtml(c) {
    const s = PF.store.get();
    const util = c.limit > 0 ? c.balance / c.limit : 0;
    const available = Math.max(0, c.limit - c.balance);
    const due = nextDay(c.dueDay || 15);
    const stmt = nextDay(c.statementDay || 1);
    const daysToDue = U.daysBetween(U.todayKey(), U.toKey(due));
    const minPay = U.round2(Math.max(500, c.balance * ((c.minPct || 5) / 100)));
    const months = payoffMonths(c.balance, minPay, c.apr);
    const payments = s.transactions
      .filter((t) => t.type === "debt" && t.cardId === c.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const lateRisk = c.balance > 0 && daysToDue <= 5;

    return `
      <div class="card hoverable" data-card="${c.id}">
        <div class="cc-visual" style="background:linear-gradient(130deg, ${c.color || "#2b4a8f"}, color-mix(in srgb, ${c.color || "#2b4a8f"} 55%, black))">
          <div class="flex-between">
            <span class="cc-bank">${U.esc(c.bank)}</span>
            <span style="font-size:20px">💳</span>
          </div>
          <div>
            <div class="cc-name">${U.esc(c.name)}</div>
            <div class="cc-num">•••• •••• •••• ${U.esc(c.last4 || "0000")}</div>
          </div>
        </div>

        <div style="margin-top:16px;display:flex;flex-direction:column;gap:12px">
          ${lateRisk ? `<div class="badge badge-critical" style="align-self:flex-start">⚠️ Payment due in ${daysToDue} day${daysToDue === 1 ? "" : "s"} — don't be late!</div>` : ""}
          <div class="flex-between" style="font-size:13px">
            <span class="muted">Balance</span><b class="mono neg">${U.money(c.balance)}</b>
          </div>
          <div class="flex-between" style="font-size:13px">
            <span class="muted">Available credit</span><b class="mono pos">${U.money(available)}</b>
          </div>
          <div>
            <div class="flex-between" style="font-size:12px;color:var(--text-3);margin-bottom:4px">
              <span>Utilization</span><span class="mono">${U.pct(util * 100)}${util > 0.3 ? " · aim below 30%" : " 👍"}</span>
            </div>
            ${PF.ui.bar(util, { warnAt: 0.3 })}
          </div>
          <div class="grid" style="grid-template-columns:1fr 1fr 1fr;gap:8px;font-size:12px">
            <div><div class="muted">Statement</div><b>${U.MONTHS_S[stmt.getMonth()]} ${stmt.getDate()}</b></div>
            <div><div class="muted">Due date</div><b style="${lateRisk ? "color:var(--critical)" : ""}">${U.MONTHS_S[due.getMonth()]} ${due.getDate()}</b></div>
            <div><div class="muted">Interest</div><b>${c.apr || 0}%/mo</b></div>
            <div><div class="muted">Min. payment</div><b class="mono">${U.money(minPay)}</b></div>
            <div><div class="muted">Payoff @ min</div><b>${months === Infinity ? "never 😱" : months === 0 ? "paid! 🎉" : months + " mo"}</b></div>
            <div><div class="muted">Rewards</div><b class="truncate" title="${U.escAttr(c.rewards || "")}">${U.esc(c.rewards || "—")}</b></div>
          </div>

          <div class="flex" style="gap:8px">
            <button class="btn btn-soft btn-sm grow" data-pay="${c.id}">💸 Record payment</button>
            <button class="icon-btn" data-edit="${c.id}" title="Edit">✏️</button>
            <button class="icon-btn" data-del="${c.id}" title="Delete">🗑️</button>
          </div>

          ${payments.length ? `
            <details>
              <summary style="font-size:12.5px;color:var(--text-3);cursor:pointer">Payment history (${payments.length})</summary>
              <div style="margin-top:6px">
                ${payments.slice(0, 5).map((p) => `
                  <div class="list-row" style="padding:7px 2px">
                    <div class="lr-main"><div class="lr-sub">${U.fmtDate(p.date)}</div></div>
                    <div class="lr-amount pos">−${U.money(p.amount)}</div>
                  </div>`).join("")}
              </div>
            </details>` : ""}
        </div>
      </div>`;
  }

  function bind(el) {
    el.addEventListener("click", async (e) => {
      if (e.target.closest("#cc-add")) { editor(); return; }
      const ed = e.target.closest("[data-edit]");
      if (ed) { editor(ed.dataset.edit); return; }
      const pay = e.target.closest("[data-pay]");
      if (pay) {
        PF.pages.transactions.openEditor(null, { type: "debt", cardId: pay.dataset.pay, merchant: cardName(pay.dataset.pay) });
        return;
      }
      const del = e.target.closest("[data-del]");
      if (del) {
        const ok = await PF.ui.confirm("Delete card?", "Past payments stay in your transactions; only the card record is removed.", { danger: true, okLabel: "Delete" });
        if (ok) {
          PF.store.commit("Delete card", (s) => { s.cards = s.cards.filter((c) => c.id !== del.dataset.del); });
          PF.ui.toast("🗑️ Card removed", { action: { label: "Undo", fn: () => PF.undo.undo() } });
        }
      }
    });
  }

  function cardName(id) {
    const c = PF.store.get().cards.find((x) => x.id === id);
    return c ? `${c.bank} ${c.name}` : "";
  }

  function editor(id = null) {
    const s = PF.store.get();
    const existing = id ? s.cards.find((c) => c.id === id) : null;
    const c = existing ? { ...existing } : {
      bank: "", name: "", limit: "", balance: 0, statementDay: 1, dueDay: 15,
      apr: 3, minPct: 5, rewards: "", color: "#2b4a8f", last4: "",
    };
    const swatches = ["#2b4a8f", "#c2542e", "#00684a", "#6b21a8", "#0f172a", "#9d174d", "#a16207"];
    PF.ui.modal({
      title: existing ? "Edit card" : "Add credit card",
      body: `
        <div class="input-row">
          <div class="field"><label>Bank *</label><input class="input" id="ce-bank" placeholder="BDO" value="${U.escAttr(c.bank)}"></div>
          <div class="field"><label>Card name *</label><input class="input" id="ce-name" placeholder="Visa Platinum" value="${U.escAttr(c.name)}"></div>
        </div>
        <div class="input-row">
          <div class="field"><label>Credit limit</label><input class="input" id="ce-limit" type="number" min="0" value="${c.limit}"></div>
          <div class="field"><label>Current balance</label><input class="input" id="ce-balance" type="number" min="0" value="${c.balance}"></div>
        </div>
        <div class="input-row">
          <div class="field"><label>Statement day (1–28)</label><input class="input" id="ce-stmt" type="number" min="1" max="28" value="${c.statementDay}"></div>
          <div class="field"><label>Due day (1–28)</label><input class="input" id="ce-due" type="number" min="1" max="28" value="${c.dueDay}"></div>
        </div>
        <div class="input-row">
          <div class="field"><label>Interest %/month</label><input class="input" id="ce-apr" type="number" min="0" step="0.1" value="${c.apr}"></div>
          <div class="field"><label>Min payment %</label><input class="input" id="ce-min" type="number" min="1" max="100" value="${c.minPct}"></div>
        </div>
        <div class="input-row">
          <div class="field"><label>Rewards</label><input class="input" id="ce-rewards" placeholder="1 pt / ₱30" value="${U.escAttr(c.rewards || "")}"></div>
          <div class="field"><label>Last 4 digits</label><input class="input" id="ce-last4" maxlength="4" inputmode="numeric" placeholder="1234" value="${U.escAttr(c.last4 || "")}"></div>
        </div>
        <div class="field"><label>Card color</label>
          <div class="flex" id="ce-colors">${swatches.map((sw) =>
            `<button type="button" class="theme-dot ${c.color === sw ? "active" : ""}" data-c="${sw}" style="background:${sw}" aria-label="${sw}"></button>`).join("")}
          </div></div>`,
      footer: `<button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="ce-save">${existing ? "Save" : "Add card"}</button>`,
      onOpen: (m, close) => {
        m.querySelector("#ce-colors").addEventListener("click", (e) => {
          const b = e.target.closest("[data-c]");
          if (!b) return;
          c.color = b.dataset.c;
          m.querySelectorAll("[data-c]").forEach((x) => x.classList.toggle("active", x === b));
        });
        m.querySelector("#ce-save").addEventListener("click", () => {
          const bank = m.querySelector("#ce-bank").value.trim();
          const name = m.querySelector("#ce-name").value.trim();
          if (!bank || !name) { PF.ui.toast("Bank and card name are required"); return; }
          const data = {
            id: existing ? existing.id : U.uid(),
            bank, name,
            limit: parseFloat(m.querySelector("#ce-limit").value) || 0,
            balance: parseFloat(m.querySelector("#ce-balance").value) || 0,
            statementDay: U.clamp(parseInt(m.querySelector("#ce-stmt").value) || 1, 1, 28),
            dueDay: U.clamp(parseInt(m.querySelector("#ce-due").value) || 15, 1, 28),
            apr: parseFloat(m.querySelector("#ce-apr").value) || 0,
            minPct: parseFloat(m.querySelector("#ce-min").value) || 5,
            rewards: m.querySelector("#ce-rewards").value.trim(),
            last4: m.querySelector("#ce-last4").value.replace(/\D/g, "").slice(0, 4),
            color: c.color,
          };
          PF.store.commit(existing ? "Edit card" : "Add card", (st) => {
            if (existing) {
              const i = st.cards.findIndex((x) => x.id === existing.id);
              if (i >= 0) st.cards[i] = data;
            } else st.cards.push(data);
          });
          close();
          PF.ui.toast(existing ? "✅ Card updated" : "💳 Card added");
        });
      },
    });
  }

  PF.pages.cards = { title: "Cards", icon: "💳", render };
})(window.PF);
