/* ============================================================
   datefilter.js — the universal date filter.
   One shared control in the topbar; every page reads
   PF.dateFilter.range() and re-renders on change.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;

  const PRESETS = [
    { id: "today",        label: "Today" },
    { id: "yesterday",    label: "Yesterday" },
    { id: "last-7",       label: "Last 7 Days" },
    { id: "this-week",    label: "This Week" },
    { id: "last-week",    label: "Last Week" },
    { id: "this-month",   label: "This Month" },
    { id: "last-month",   label: "Last Month" },
    { id: "q1",           label: "Quarter 1" },
    { id: "q2",           label: "Quarter 2" },
    { id: "q3",           label: "Quarter 3" },
    { id: "q4",           label: "Quarter 4" },
    { id: "this-year",    label: "This Year" },
    { id: "last-year",    label: "Last Year" },
    { id: "all",          label: "All Time" },
  ];

  /** Compute {start, end} date keys (or nulls for all-time) for the filter. */
  function computeRange(f) {
    const now = new Date();
    const y = now.getFullYear();
    const fdow = PF.store.get().settings.firstDayOfWeek;
    const K = U.toKey;
    switch (f.preset) {
      case "today":      return { start: K(now), end: K(now) };
      case "yesterday": { const d = U.addDays(now, -1); return { start: K(d), end: K(d) }; }
      case "last-7":     return { start: K(U.addDays(now, -6)), end: K(now) };
      case "this-week": { const s = U.startOfWeek(now, fdow); return { start: K(s), end: K(U.addDays(s, 6)) }; }
      case "last-week": { const s = U.addDays(U.startOfWeek(now, fdow), -7); return { start: K(s), end: K(U.addDays(s, 6)) }; }
      case "this-month": return { start: K(U.startOfMonth(now)), end: K(U.endOfMonth(now)) };
      case "last-month": { const d = U.addMonths(now, -1); return { start: K(U.startOfMonth(d)), end: K(U.endOfMonth(d)) }; }
      case "q1": return { start: `${y}-01-01`, end: `${y}-03-31` };
      case "q2": return { start: `${y}-04-01`, end: `${y}-06-30` };
      case "q3": return { start: `${y}-07-01`, end: `${y}-09-30` };
      case "q4": return { start: `${y}-10-01`, end: `${y}-12-31` };
      case "this-year":  return { start: `${y}-01-01`, end: `${y}-12-31` };
      case "last-year":  return { start: `${y - 1}-01-01`, end: `${y - 1}-12-31` };
      case "custom-date":  return { start: f.date, end: f.date };
      case "custom-range": return { start: f.start, end: f.end };
      case "month": { // specific month: f.month = "YYYY-MM"
        const [yy, mm] = f.month.split("-").map(Number);
        return { start: `${yy}-${U.pad(mm)}-01`, end: K(new Date(yy, mm, 0)) };
      }
      case "year": return { start: `${f.year}-01-01`, end: `${f.year}-12-31` };
      case "all":
      default:     return { start: null, end: null };
    }
  }

  function label(f) {
    const p = PRESETS.find((x) => x.id === f.preset);
    if (p) return p.label;
    if (f.preset === "custom-date")  return U.fmtDate(f.date);
    if (f.preset === "custom-range") return `${U.fmtDateShort(f.start)} – ${U.fmtDate(f.end)}`;
    if (f.preset === "month") {
      const [yy, mm] = f.month.split("-").map(Number);
      return `${U.MONTHS[mm - 1]} ${yy}`;
    }
    if (f.preset === "year") return `Year ${f.year}`;
    return "This Month";
  }

  /** Number of days covered by the current range (for daily averages). */
  function rangeDays() {
    const { start, end } = range();
    if (!start || !end) {
      const txs = PF.store.get().transactions;
      if (!txs.length) return 1;
      const min = txs.reduce((m, t) => (t.date < m ? t.date : m), U.todayKey());
      return Math.max(1, U.daysBetween(min, U.todayKey()) + 1);
    }
    return Math.max(1, U.daysBetween(start, end) + 1);
  }

  function get() { return PF.store.get().ui.dateFilter; }
  function range() { return computeRange(get()); }

  function set(filter) {
    PF.store.commit("Change date filter", (s) => { s.ui.dateFilter = filter; }, { silent: true });
    render();
  }

  /* ---------- UI ---------- */
  let pop = null;

  function render() {
    const root = document.getElementById("date-filter-root");
    if (!root) return;
    root.innerHTML = `
      <button class="df-btn" id="df-btn" aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>
        <span class="df-label">${U.esc(label(get()))}</span>
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>
      </button>`;
    root.querySelector("#df-btn").addEventListener("click", togglePop);
  }

  function togglePop() {
    if (pop) { closePop(); return; }
    const f = get();
    const y = new Date().getFullYear();
    pop = U.h(`
      <div class="df-pop" role="dialog" aria-label="Date filter">
        <div class="df-grid">
          ${PRESETS.map((p) => `
            <button class="df-opt ${f.preset === p.id ? "active" : ""}" data-preset="${p.id}">${p.label}</button>
          `).join("")}
        </div>
        <div class="df-custom">
          <div class="input-row">
            <div class="field"><label>Specific date</label>
              <input type="date" class="input" id="df-date" value="${f.preset === "custom-date" ? f.date : ""}"></div>
            <div class="field"><label>Specific month</label>
              <input type="month" class="input" id="df-month" value="${f.preset === "month" ? f.month : ""}"></div>
          </div>
          <div class="input-row">
            <div class="field"><label>Range start</label>
              <input type="date" class="input" id="df-start" value="${f.preset === "custom-range" ? f.start : ""}"></div>
            <div class="field"><label>Range end</label>
              <input type="date" class="input" id="df-end" value="${f.preset === "custom-range" ? f.end : ""}"></div>
          </div>
          <div class="input-row">
            <div class="field"><label>Specific year</label>
              <select class="input" id="df-year">
                <option value="">Choose year…</option>
                ${Array.from({ length: 8 }, (_, i) => y - i).map((yy) =>
                  `<option ${f.preset === "year" && +f.year === yy ? "selected" : ""}>${yy}</option>`).join("")}
              </select></div>
            <div class="field"><label>&nbsp;</label>
              <button class="btn btn-primary" id="df-apply">Apply</button></div>
          </div>
        </div>
      </div>`);
    document.body.appendChild(pop);
    positionPop();

    pop.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-preset]");
      if (btn) { set({ preset: btn.dataset.preset }); closePop(); }
    });
    pop.querySelector("#df-apply").addEventListener("click", applyCustom);
    pop.querySelector("#df-date").addEventListener("change", (e) => {
      if (e.target.value) { set({ preset: "custom-date", date: e.target.value }); closePop(); }
    });
    pop.querySelector("#df-month").addEventListener("change", (e) => {
      if (e.target.value) { set({ preset: "month", month: e.target.value }); closePop(); }
    });
    pop.querySelector("#df-year").addEventListener("change", (e) => {
      if (e.target.value) { set({ preset: "year", year: e.target.value }); closePop(); }
    });
    setTimeout(() => {
      document.addEventListener("click", onDocClick);
      document.addEventListener("keydown", onEsc);
      window.addEventListener("resize", positionPop);
    });
  }

  function applyCustom() {
    const s = pop.querySelector("#df-start").value;
    const e = pop.querySelector("#df-end").value;
    if (s && e) {
      set({ preset: "custom-range", start: s <= e ? s : e, end: s <= e ? e : s });
      closePop();
    } else {
      PF.ui.toast("Pick both a start and end date", { type: "warn" });
    }
  }

  function positionPop() {
    if (!pop) return;
    const btn = document.getElementById("df-btn");
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const w = Math.min(window.innerWidth * 0.94, 420);
    let left = r.left + r.width / 2 - w / 2;
    left = U.clamp(left, 8, window.innerWidth - w - 8);
    pop.style.left = left + "px";
    pop.style.top = Math.min(r.bottom + 8, window.innerHeight - 100) + "px";
  }

  function onDocClick(e) {
    if (pop && !pop.contains(e.target) && !e.target.closest("#df-btn")) closePop();
  }
  function onEsc(e) { if (e.key === "Escape") closePop(); }
  function closePop() {
    if (!pop) return;
    pop.remove(); pop = null;
    document.removeEventListener("click", onDocClick);
    document.removeEventListener("keydown", onEsc);
    window.removeEventListener("resize", positionPop);
  }

  PF.dateFilter = { PRESETS, get, set, range, label: () => label(get()), rangeDays, render };
})(window.PF);
