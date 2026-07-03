/* ============================================================
   search.js — global search overlay (Ctrl+K).
   Searches transactions, bills, subscriptions, goals, cards,
   budgets, categories — by merchant, notes, tags, amount, date…
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  let overlay = null;
  let sel = 0;
  let hits = [];

  function open() {
    if (overlay) return;
    overlay = U.h(`
      <div class="search-overlay">
        <div class="search-panel">
          <div class="search-input-row">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="var(--text-3)" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input id="gs-input" placeholder="Search merchants, categories, amounts, tags, bills…" autocomplete="off">
            <kbd>Esc</kbd>
          </div>
          <div class="search-results" id="gs-results"></div>
          <div class="search-foot">
            <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
            <span><kbd>↵</kbd> open</span>
            <span>Search everything — income, expenses, debt, bills, subscriptions, goals</span>
          </div>
        </div>
      </div>`);
    document.getElementById("search-root").appendChild(overlay);
    const input = overlay.querySelector("#gs-input");
    input.focus();
    input.addEventListener("input", U.debounce(() => run(input.value), 120));
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter") { e.preventDefault(); openHit(hits[sel]); }
    });
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
      const hit = e.target.closest(".search-hit");
      if (hit) openHit(hits[+hit.dataset.i]);
    });
    document.addEventListener("keydown", onEsc);
    run("");
  }

  function onEsc(e) { if (e.key === "Escape") close(); }

  function close() {
    if (!overlay) return;
    overlay.remove(); overlay = null;
    document.removeEventListener("keydown", onEsc);
  }

  function mark(text, q) {
    if (!q) return U.esc(text);
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return U.esc(text);
    return U.esc(text.slice(0, i)) + "<mark>" + U.esc(text.slice(i, i + q.length)) + "</mark>" + U.esc(text.slice(i + q.length));
  }

  function run(q) {
    const s = PF.store.get();
    q = q.trim();
    const ql = q.toLowerCase();
    const qNum = U.parseLooseAmount(q);
    hits = [];

    const matchTx = (t) => {
      if (!q) return true;
      const cat = PF.store.category(t.categoryId);
      const hay = [t.merchant, t.notes, t.sub, cat.name, t.method, t.status, t.date,
        (t.tags || []).join(" "), (PF.store.TX_TYPES[t.type] || {}).label].join(" ").toLowerCase();
      if (hay.includes(ql)) return true;
      if (qNum != null && Math.abs(t.amount - qNum) < 0.005) return true;
      return false;
    };

    for (const t of [...s.transactions].sort((a, b) => b.date.localeCompare(a.date))) {
      if (hits.length >= 30) break;
      if (matchTx(t)) {
        const cat = PF.store.category(t.categoryId);
        hits.push({
          kind: "tx", id: t.id,
          icon: PF.ui.txIcon(t),
          title: mark(t.merchant || cat.name, q),
          sub: `${U.fmtRelative(t.date)} · ${U.esc(cat.name)}${t.tags?.length ? " · " + t.tags.map((x) => "#" + U.esc(x)).join(" ") : ""}`,
          right: PF.ui.txAmount(t),
        });
      }
    }
    const push = (cond, obj) => { if (cond && hits.length < 42) hits.push(obj); };
    for (const b of s.bills) push(!q || (b.name + " bill").toLowerCase().includes(ql),
      { kind: "bill", id: b.id, icon: `<div class="tx-icon" style="background:var(--accent-soft)">${b.icon || "🧾"}</div>`,
        title: mark(b.name, q), sub: `Bill · due ${U.fmtDate(b.due)}`, right: `<span class="mono" style="font-weight:700">${U.money(b.amount)}</span>` });
    for (const x of s.subscriptions) push(!q || (x.name + " subscription").toLowerCase().includes(ql),
      { kind: "sub", id: x.id, icon: `<div class="tx-icon" style="background:var(--accent-soft)">${x.icon || "🔄"}</div>`,
        title: mark(x.name, q), sub: `Subscription · ${x.cycle}`, right: `<span class="mono" style="font-weight:700">${U.money(x.amount)}</span>` });
    for (const g of s.goals) push(!q || (g.name + " goal savings").toLowerCase().includes(ql),
      { kind: "goal", id: g.id, icon: `<div class="tx-icon" style="background:var(--accent-soft)">${g.emoji || "🎯"}</div>`,
        title: mark(g.name, q), sub: "Savings goal", right: `<span class="mono muted">${U.money(g.target)}</span>` });
    for (const c of s.cards) push(!q || (c.bank + " " + c.name + " card credit").toLowerCase().includes(ql),
      { kind: "card", id: c.id, icon: `<div class="tx-icon" style="background:var(--accent-soft)">💳</div>`,
        title: mark(`${c.bank} ${c.name}`, q), sub: "Credit card", right: `<span class="mono neg" style="font-weight:700">${U.money(c.balance)}</span>` });

    sel = 0;
    render(q);
  }

  function render(q) {
    const box = overlay.querySelector("#gs-results");
    if (!hits.length) {
      box.innerHTML = `<div class="search-empty">Nothing matches “${U.esc(q)}” — try a merchant, tag, amount or category.</div>`;
      return;
    }
    box.innerHTML = hits.map((h, i) => `
      <button class="search-hit ${i === sel ? "sel" : ""}" data-i="${i}">
        ${h.icon}
        <div class="hit-main">
          <div class="hit-title truncate">${h.title}</div>
          <div class="hit-sub truncate">${h.sub}</div>
        </div>
        ${h.right || ""}
      </button>`).join("");
  }

  function move(dir) {
    sel = U.clamp(sel + dir, 0, hits.length - 1);
    const box = overlay.querySelector("#gs-results");
    box.querySelectorAll(".search-hit").forEach((el, i) => el.classList.toggle("sel", i === sel));
    const cur = box.querySelector(".sel");
    if (cur) cur.scrollIntoView({ block: "nearest" });
  }

  function openHit(h) {
    if (!h) return;
    close();
    const nav = { tx: "transactions", bill: "bills", sub: "subscriptions", goal: "goals", card: "cards" };
    location.hash = "#/" + (nav[h.kind] || "dashboard");
    if (h.kind === "tx") {
      // brief highlight once the page renders
      setTimeout(() => {
        const row = document.querySelector(`[data-txid="${h.id}"]`);
        if (row) {
          row.scrollIntoView({ block: "center", behavior: "smooth" });
          row.style.background = "var(--accent-soft)";
          setTimeout(() => (row.style.background = ""), 1600);
        } else if (PF.pages.transactions.edit) {
          PF.pages.transactions.edit(h.id);
        }
      }, 220);
    }
  }

  PF.search = { open, close };
})(window.PF);
