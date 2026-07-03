/* ============================================================
   pages/subscriptions.js — subscription tracker with presets,
   renewal reminders, pause/resume, monthly & annual totals.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  function render(el) {
    const s = PF.store.get();
    const active = s.subscriptions.filter((x) => x.active !== false);
    const monthly = PF.store.subsMonthlyTotal();
    const soon = active
      .filter((x) => x.nextDate && U.daysBetween(U.todayKey(), x.nextDate) <= 7)
      .sort((a, b) => a.nextDate.localeCompare(b.nextDate));

    el.innerHTML = `
      <div class="section-gap">
        <div class="card flex-between" style="flex-wrap:wrap;gap:14px">
          <div class="flex" style="gap:22px;flex-wrap:wrap">
            <div><div class="stat-label">Monthly total</div><div class="stat-value">${U.money(monthly)}</div></div>
            <div><div class="stat-label">Annual total</div><div class="stat-value">${U.money(monthly * 12)}</div></div>
            <div><div class="stat-label">Active</div><div class="stat-value">${active.length}</div></div>
          </div>
          <button class="btn btn-primary" id="sb-add">＋ Add subscription</button>
        </div>

        ${soon.length ? `
        <div class="card" style="border-color:color-mix(in srgb, var(--warning) 40%, transparent)">
          <div class="card-header"><span class="card-title">🔔 Renewing this week</span></div>
          ${soon.map((x) => {
            const d = U.daysBetween(U.todayKey(), x.nextDate);
            return `<div class="list-row">
              <div class="tx-icon" style="background:var(--accent-soft)">${x.icon || "🔄"}</div>
              <div class="lr-main"><div class="lr-title">${U.esc(x.name)}</div>
                <div class="lr-sub" style="color:var(--warning);font-weight:600">${d <= 0 ? "renews today" : `renews in ${d} day${d === 1 ? "" : "s"}`}</div></div>
              <div class="lr-amount">${U.money(x.amount)}</div>
              <button class="btn btn-soft btn-sm" data-renew="${x.id}">Paid ✓</button>
            </div>`;
          }).join("")}
        </div>` : ""}

        ${s.subscriptions.length ? `
        <div class="grid grid-3">
          ${s.subscriptions.map(subCard).join("")}
        </div>` : `<div class="card">${PF.ui.empty("🔄", "No subscriptions tracked",
          "Add Netflix, Spotify, Claude and friends — see what they really cost per year.")}</div>`}
      </div>`;

    bind(el);
  }

  function subCard(x) {
    const inactive = x.active === false;
    const perMonth = PF.store.subMonthlyCost(x);
    return `
      <div class="card hoverable" style="${inactive ? "opacity:.55" : ""}">
        <div class="flex" style="gap:12px">
          <div class="tx-icon" style="background:var(--accent-soft);font-size:20px;width:44px;height:44px">${x.icon || "🔄"}</div>
          <div class="grow">
            <div style="font-weight:680">${U.esc(x.name)} ${inactive ? `<span class="badge badge-neutral">paused</span>` : ""}</div>
            <div class="muted" style="font-size:12px">${U.money(x.amount)} / ${x.cycle.replace("ly", "")}${x.cycle === "monthly" ? "" : ` · ≈${U.money(perMonth)}/mo`}</div>
          </div>
          <label class="switch" title="${inactive ? "Resume" : "Pause"}">
            <input type="checkbox" data-toggle="${x.id}" ${inactive ? "" : "checked"}><span class="track"></span>
          </label>
        </div>
        <div class="flex-between" style="margin-top:12px;font-size:12.5px">
          <span class="muted">${x.nextDate ? "Next: " + U.fmtDate(x.nextDate) : "No renewal date"}</span>
          <span class="flex" style="gap:2px">
            <button class="icon-btn" data-edit="${x.id}" title="Edit">✏️</button>
            <button class="icon-btn" data-del="${x.id}" title="Delete">🗑️</button>
          </span>
        </div>
      </div>`;
  }

  function bind(el) {
    el.addEventListener("click", async (e) => {
      if (e.target.closest("#sb-add")) { editor(); return; }
      const renew = e.target.closest("[data-renew]");
      if (renew) { markRenewed(renew.dataset.renew); return; }
      const ed = e.target.closest("[data-edit]");
      if (ed) { editor(ed.dataset.edit); return; }
      const del = e.target.closest("[data-del]");
      if (del) {
        const ok = await PF.ui.confirm("Delete subscription?", "Past payments stay in your transaction history.", { danger: true, okLabel: "Delete" });
        if (ok) {
          PF.store.commit("Delete subscription", (s) => {
            s.subscriptions = s.subscriptions.filter((x) => x.id !== del.dataset.del);
          });
          PF.ui.toast("🗑️ Subscription removed", { action: { label: "Undo", fn: () => PF.undo.undo() } });
        }
      }
    });
    el.addEventListener("change", (e) => {
      const tog = e.target.closest("[data-toggle]");
      if (tog) {
        PF.store.commit(tog.checked ? "Resume subscription" : "Pause subscription", (s) => {
          const x = s.subscriptions.find((y) => y.id === tog.dataset.toggle);
          if (x) x.active = tog.checked;
        });
      }
    });
  }

  function markRenewed(id) {
    const s = PF.store.get();
    const x = s.subscriptions.find((y) => y.id === id);
    if (!x) return;
    PF.store.commit(`Renew ${x.name}`, (st) => {
      const sub = st.subscriptions.find((y) => y.id === id);
      st.transactions.push({
        id: U.uid(), type: "subscription", amount: x.amount,
        date: U.todayKey(), time: U.nowTime(),
        categoryId: "fun", sub: "Streaming",
        merchant: x.name, notes: "Subscription renewal",
        tags: ["subscription"], method: "Credit Card", status: "cleared",
        color: "", recurring: x.cycle, favorite: false, location: "", subscriptionId: id,
      });
      const d = U.fromKey(sub.nextDate || U.todayKey());
      sub.nextDate = U.toKey(
        x.cycle === "yearly" ? U.addMonths(d, 12) : x.cycle === "weekly" ? U.addDays(d, 7) : U.addMonths(d, 1));
    });
    PF.ui.toast(`✅ ${x.name} renewal recorded`, { action: { label: "Undo", fn: () => PF.undo.undo() } });
  }

  function editor(id = null) {
    const s = PF.store.get();
    const existing = id ? s.subscriptions.find((x) => x.id === id) : null;
    const x = existing ? { ...existing } : {
      name: "", icon: "🔄", amount: "", cycle: "monthly",
      nextDate: U.toKey(U.addMonths(new Date(), 1)), active: true,
    };
    PF.ui.modal({
      title: existing ? "Edit subscription" : "Add subscription",
      size: "narrow",
      body: `
        ${existing ? "" : `<div class="field"><label>Quick add</label>
          <div class="flex" style="flex-wrap:wrap">${PF.store.SUB_PRESETS.map((p, i) =>
            `<button type="button" class="chip" data-preset="${i}">${p.icon} ${U.esc(p.name)}</button>`).join("")}
          </div></div>`}
        <div class="input-row">
          <div class="field"><label>Name *</label><input class="input" id="se-name" placeholder="Netflix" value="${U.escAttr(x.name)}"></div>
          <div class="field"><label>Icon (emoji)</label><input class="input" id="se-icon" maxlength="4" value="${U.escAttr(x.icon)}"></div>
        </div>
        <div class="input-row">
          <div class="field"><label>Amount *</label><input class="input" id="se-amount" type="number" min="0" step="0.01" value="${x.amount}"></div>
          <div class="field"><label>Billing cycle</label>
            <select class="input" id="se-cycle">
              ${["weekly", "monthly", "yearly"].map((c) => `<option value="${c}" ${x.cycle === c ? "selected" : ""}>${c[0].toUpperCase() + c.slice(1)}</option>`).join("")}
            </select></div>
        </div>
        <div class="field"><label>Next renewal</label><input class="input" id="se-next" type="date" value="${x.nextDate || ""}"></div>`,
      footer: `<button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="se-save">${existing ? "Save" : "Add"}</button>`,
      onOpen: (m, close) => {
        m.addEventListener("click", (e) => {
          const p = e.target.closest("[data-preset]");
          if (!p) return;
          const preset = PF.store.SUB_PRESETS[+p.dataset.preset];
          m.querySelector("#se-name").value = preset.name;
          m.querySelector("#se-icon").value = preset.icon;
          m.querySelector("#se-amount").value = preset.amount;
          m.querySelector("#se-cycle").value = preset.cycle;
        });
        m.querySelector("#se-save").addEventListener("click", () => {
          const name = m.querySelector("#se-name").value.trim();
          const amount = parseFloat(m.querySelector("#se-amount").value);
          if (!name || !(amount > 0)) { PF.ui.toast("Name and amount are required"); return; }
          const data = {
            id: existing ? existing.id : U.uid(),
            name,
            icon: m.querySelector("#se-icon").value || "🔄",
            amount: U.round2(amount),
            cycle: m.querySelector("#se-cycle").value,
            nextDate: m.querySelector("#se-next").value || "",
            active: existing ? existing.active !== false : true,
          };
          PF.store.commit(existing ? "Edit subscription" : "Add subscription", (st) => {
            if (existing) {
              const i = st.subscriptions.findIndex((y) => y.id === existing.id);
              if (i >= 0) st.subscriptions[i] = data;
            } else st.subscriptions.push(data);
          });
          close();
          PF.ui.toast(existing ? "✅ Subscription updated" : "🔄 Subscription added");
        });
      },
    });
  }

  PF.pages.subscriptions = { title: "Subscriptions", icon: "🔄", render };
})(window.PF);
