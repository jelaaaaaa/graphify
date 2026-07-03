/* ============================================================
   pages/goals.js — savings goals with images/emoji, priority,
   automatic progress from savings transactions, ETA estimate,
   drag-to-reorder via SortableJS.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  function eta(goal, saved) {
    // estimate from average savings rate over the past 90 days
    const cutoff = U.toKey(U.addDays(new Date(), -90));
    const recent = U.sum(
      PF.store.get().transactions.filter((t) => t.type === "savings" && t.goalId === goal.id && t.date >= cutoff),
      (t) => t.amount);
    const perMonth = recent / 3;
    const remaining = goal.target - saved;
    if (remaining <= 0) return "reached! 🎉";
    if (perMonth <= 0) return "no recent deposits";
    const months = Math.ceil(remaining / perMonth);
    const d = U.addMonths(new Date(), months);
    return `~${U.MONTHS_S[d.getMonth()]} ${d.getFullYear()} at this pace`;
  }

  const PRIO = { high: ["🔥 High", "badge-critical"], medium: ["🌤️ Medium", "badge-warning"], low: ["🍃 Low", "badge-neutral"] };

  function render(el) {
    const s = PF.store.get();
    const totalTarget = U.sum(s.goals, (g) => g.target);
    const totalSaved = U.sum(s.goals, (g) => PF.store.goalSaved(g.id));

    el.innerHTML = `
      <div class="section-gap">
        <div class="card flex-between" style="flex-wrap:wrap;gap:14px">
          <div class="flex" style="gap:22px;flex-wrap:wrap">
            <div><div class="stat-label">Saved across goals</div><div class="stat-value pos">${U.money(totalSaved)}</div></div>
            <div><div class="stat-label">Combined target</div><div class="stat-value">${U.money(totalTarget)}</div></div>
            <div><div class="stat-label">Overall</div><div class="stat-value">${totalTarget ? Math.round((totalSaved / totalTarget) * 100) : 0}%</div></div>
          </div>
          <button class="btn btn-primary" id="gl-add">＋ New goal</button>
        </div>

        ${s.goals.length ? `<div class="grid grid-3" id="gl-grid">
          ${s.goals.map(goalHtml).join("")}
        </div>
        <p class="muted" style="font-size:12px;text-align:center">Drag cards to re-prioritize ✋</p>`
        : `<div class="card">${PF.ui.empty("🎯", "Dream a little", "Create your first savings goal — a trip, a fund, a treat.")}</div>`}
      </div>`;

    bind(el);
    const grid = el.querySelector("#gl-grid");
    if (grid && typeof Sortable !== "undefined") {
      new Sortable(grid, {
        animation: 180, handle: ".goal-drag", ghostClass: "sortable-ghost",
        onEnd: () => {
          const order = [...grid.querySelectorAll("[data-goal]")].map((x) => x.dataset.goal);
          PF.store.commit("Reorder goals", (st) => {
            st.goals.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
          });
        },
      });
    }
  }

  function goalHtml(g) {
    const saved = PF.store.goalSaved(g.id);
    const r = g.target > 0 ? saved / g.target : 0;
    const [pl, pc] = PRIO[g.priority] || PRIO.medium;
    const daysLeft = g.targetDate ? U.daysBetween(U.todayKey(), g.targetDate) : null;
    return `
      <div class="card hoverable" data-goal="${g.id}">
        <div class="goal-img" style="${g.image ? `background-image:url(${g.image})` : `background:linear-gradient(135deg, color-mix(in srgb, ${g.color || "var(--accent)"} 30%, transparent), color-mix(in srgb, ${g.color || "var(--accent)"} 10%, transparent))`}">
          ${g.image ? "" : `<span>${g.emoji || "🎯"}</span>`}
        </div>
        <div class="flex-between">
          <h3 style="font-size:15.5px">${U.esc(g.name)}</h3>
          <span class="goal-drag drag-handle" title="Drag to reorder">⋮⋮</span>
        </div>
        <div class="flex" style="margin:7px 0 12px;flex-wrap:wrap">
          <span class="badge ${pc}">${pl}</span>
          ${g.targetDate ? `<span class="badge badge-neutral">📅 ${U.fmtDate(g.targetDate)}${daysLeft != null && daysLeft >= 0 ? ` · ${daysLeft}d left` : " · past due"}</span>` : ""}
        </div>
        <div style="display:flex;gap:14px;align-items:center">
          ${PF.ui.ring(r, { size: 84, stroke: 9, color: g.color || "var(--accent)",
            center: `<div style="font-size:15px;font-weight:750">${Math.round(r * 100)}%</div>` })}
          <div class="grow" style="font-size:12.5px;display:flex;flex-direction:column;gap:3px">
            <span><b class="mono pos">${U.money(saved, { decimals: 0 })}</b> <span class="muted">saved</span></span>
            <span><b class="mono">${U.money(Math.max(0, g.target - saved), { decimals: 0 })}</b> <span class="muted">to go</span></span>
            <span class="muted">${eta(g, saved)}</span>
          </div>
        </div>
        <div class="flex" style="margin-top:14px">
          <button class="btn btn-soft btn-sm grow" data-deposit="${g.id}">🏦 Deposit</button>
          <button class="icon-btn" data-edit="${g.id}" title="Edit">✏️</button>
          <button class="icon-btn" data-del="${g.id}" title="Delete">🗑️</button>
        </div>
      </div>`;
  }

  function bind(el) {
    el.addEventListener("click", async (e) => {
      if (e.target.closest("#gl-add")) { editor(); return; }
      const dep = e.target.closest("[data-deposit]");
      if (dep) {
        const g = PF.store.get().goals.find((x) => x.id === dep.dataset.deposit);
        PF.pages.transactions.openEditor(null, { type: "savings", goalId: g.id, merchant: g.name });
        return;
      }
      const ed = e.target.closest("[data-edit]");
      if (ed) { editor(ed.dataset.edit); return; }
      const del = e.target.closest("[data-del]");
      if (del) {
        const ok = await PF.ui.confirm("Delete goal?", "Savings deposits stay in your history; only the goal is removed.", { danger: true, okLabel: "Delete" });
        if (ok) {
          PF.store.commit("Delete goal", (s) => { s.goals = s.goals.filter((g) => g.id !== del.dataset.del); });
          PF.ui.toast("🗑️ Goal removed", { action: { label: "Undo", fn: () => PF.undo.undo() } });
        }
      }
    });
  }

  function editor(id = null) {
    const s = PF.store.get();
    const existing = id ? s.goals.find((g) => g.id === id) : null;
    const g = existing ? { ...existing } : {
      name: "", emoji: "🎯", target: "", targetDate: "", priority: "medium",
      color: "#1baf7a", image: "",
    };
    const emojis = ["🎯", "🛟", "✈️", "🗾", "🏠", "💻", "📱", "💍", "🐣", "🎓", "🚗", "🎁"];
    PF.ui.modal({
      title: existing ? "Edit goal" : "New savings goal",
      body: `
        <div class="input-row">
          <div class="field"><label>Goal name *</label><input class="input" id="ge-name" placeholder="Japan Trip" value="${U.escAttr(g.name)}"></div>
          <div class="field"><label>Target amount *</label><input class="input" id="ge-target" type="number" min="0" value="${g.target}"></div>
        </div>
        <div class="input-row">
          <div class="field"><label>Target date</label><input class="input" id="ge-date" type="date" value="${g.targetDate || ""}"></div>
          <div class="field"><label>Priority</label>
            <select class="input" id="ge-prio">
              ${["high", "medium", "low"].map((p) => `<option value="${p}" ${g.priority === p ? "selected" : ""}>${p[0].toUpperCase() + p.slice(1)}</option>`).join("")}
            </select></div>
        </div>
        <div class="field"><label>Emoji</label>
          <div class="flex" id="ge-emojis" style="flex-wrap:wrap">${emojis.map((em) =>
            `<button type="button" class="chip ${g.emoji === em ? "active" : ""}" data-em="${em}" style="font-size:16px">${em}</button>`).join("")}
          </div></div>
        <div class="input-row">
          <div class="field"><label>Goal image (optional, &lt;400KB)</label>
            <input class="input" id="ge-img" type="file" accept="image/*">
            <div id="ge-img-prev">${g.image ? `<img src="${g.image}" style="max-height:70px;border-radius:10px;margin-top:6px">` : ""}</div></div>
          <div class="field"><label>Accent color</label><input class="input" id="ge-color" type="color" value="${g.color || "#1baf7a"}" style="height:42px;padding:4px"></div>
        </div>`,
      footer: `<button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="ge-save">${existing ? "Save" : "Create goal"}</button>`,
      onOpen: (m, close) => {
        let image = g.image || "";
        m.querySelector("#ge-emojis").addEventListener("click", (e) => {
          const b = e.target.closest("[data-em]");
          if (!b) return;
          g.emoji = b.dataset.em;
          m.querySelectorAll("[data-em]").forEach((x) => x.classList.toggle("active", x === b));
        });
        m.querySelector("#ge-img").addEventListener("change", async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          if (f.size > 400 * 1024) { PF.ui.toast("Image too large — keep under 400KB"); e.target.value = ""; return; }
          image = await U.readFile(f, "dataurl");
          m.querySelector("#ge-img-prev").innerHTML = `<img src="${image}" style="max-height:70px;border-radius:10px;margin-top:6px">`;
        });
        m.querySelector("#ge-save").addEventListener("click", () => {
          const name = m.querySelector("#ge-name").value.trim();
          const target = parseFloat(m.querySelector("#ge-target").value);
          if (!name || !(target > 0)) { PF.ui.toast("Name and target amount are required"); return; }
          const data = {
            id: existing ? existing.id : U.uid(),
            name, target: U.round2(target),
            targetDate: m.querySelector("#ge-date").value || "",
            priority: m.querySelector("#ge-prio").value,
            emoji: g.emoji, image,
            color: m.querySelector("#ge-color").value,
          };
          PF.store.commit(existing ? "Edit goal" : "Create goal", (st) => {
            if (existing) {
              const i = st.goals.findIndex((x) => x.id === existing.id);
              if (i >= 0) st.goals[i] = data;
            } else st.goals.push(data);
          });
          close();
          PF.ui.toast(existing ? "✅ Goal updated" : "🌟 Goal created — go get it!");
        });
      },
    });
  }

  PF.pages.goals = { title: "Goals", icon: "🌟", render };
})(window.PF);
