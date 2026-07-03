/* ============================================================
   app.js — bootstrap: hash router, sidebar nav, theme engine,
   FAB quick-add, keyboard shortcuts, store→UI wiring.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;

  const NAV = [
    "dashboard", "transactions", "import", "budgets", "cards",
    "goals", "bills", "subscriptions", "analytics", "reports", "settings",
  ];

  /* ---------- router ---------- */
  let currentPage = "dashboard";

  function route() {
    const hash = location.hash.replace(/^#\/?/, "") || "dashboard";
    const name = PF.pages[hash] ? hash : "dashboard";
    currentPage = name;
    const page = PF.pages[name];
    const el = document.getElementById("page");
    document.getElementById("page-title").textContent = page.title;
    document.title = `${page.title} — Aura Finance OS`;
    // restart page entrance animation
    el.style.animation = "none";
    void el.offsetHeight;
    el.style.animation = "";
    try {
      page.render(el);
    } catch (err) {
      console.error(err);
      el.innerHTML = PF.ui.empty("😵", "Something went wrong rendering this page",
        String(err.message || err),
        `<button class="btn btn-soft btn-sm" onclick="location.reload()">Reload app</button>`);
    }
    // nav active state
    U.els(".nav-item").forEach((a) => a.classList.toggle("active", a.dataset.page === name));
    document.querySelector(".app").classList.remove("nav-open");
    window.scrollTo({ top: 0 });
  }

  PF.router = { current: () => currentPage, go: (p) => (location.hash = "#/" + p) };

  /* ---------- sidebar nav ---------- */
  function renderNav() {
    const overdue = PF.store.upcomingBills(0).filter((u) => u.overdue).length;
    document.getElementById("nav").innerHTML = NAV.map((name, i) => {
      const p = PF.pages[name];
      const badge = name === "bills" && overdue
        ? `<span class="nav-badge" title="${overdue} overdue">${overdue}</span>` : "";
      return `<a class="nav-item ${name === currentPage ? "active" : ""}" href="#/${name}" data-page="${name}">
        <span style="font-size:16px;width:20px;text-align:center">${p.icon}</span>${p.title}
        ${badge}
        ${i < 9 ? `<kbd style="margin-left:auto;opacity:.5">${i + 1}</kbd>` : ""}
      </a>`;
    }).join("");
  }

  /* ---------- themes ---------- */
  const THEME_ORDER = ["cute", "luxe", "pastel", "dark"];

  function applyTheme(theme, skipSave) {
    document.documentElement.dataset.theme = theme;
    if (!skipSave) {
      PF.store.commit("Switch theme", (s) => (s.settings.theme = theme), { silent: true });
    }
    applyAccent();
    renderThemeDots();
    // re-render current page so charts pick up new palette
    route();
  }

  function applyAccent() {
    const accent = PF.store.get().settings.accent;
    const rootStyle = document.documentElement.style;
    if (accent) {
      rootStyle.setProperty("--accent", accent);
      rootStyle.setProperty("--accent-soft", hexAlpha(accent, 0.14));
      rootStyle.setProperty("--ring", hexAlpha(accent, 0.35));
      rootStyle.setProperty("--nav-active-bg", hexAlpha(accent, 0.12));
      rootStyle.setProperty("--fab-grad", `linear-gradient(135deg, ${accent}, ${accent})`);
    } else {
      ["--accent", "--accent-soft", "--ring", "--nav-active-bg", "--fab-grad"]
        .forEach((v) => rootStyle.removeProperty(v));
    }
  }

  function hexAlpha(hex, a) {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  function applyAnimPref() {
    document.documentElement.dataset.anim = PF.store.get().settings.animations ? "on" : "off";
  }

  function renderThemeDots() {
    const cur = document.documentElement.dataset.theme;
    document.getElementById("theme-dots").innerHTML = THEME_ORDER.map((t) =>
      `<button class="theme-dot ${t === cur ? "active" : ""}" data-t="${t}" role="radio"
        aria-checked="${t === cur}" title="${t}" aria-label="Theme ${t}"></button>`).join("");
  }

  /* ---------- FAB ---------- */
  function setupFab() {
    const wrap = document.getElementById("fab-wrap");
    const fab = document.getElementById("fab");
    const menu = document.getElementById("fab-menu");
    const items = [
      ["expense", "🛍️", "Expense"],
      ["income", "💰", "Income"],
      ["savings", "🏦", "Savings deposit"],
      ["debt", "💳", "Debt payment"],
      ["transfer", "🔁", "Transfer"],
    ];
    menu.innerHTML = items.map(([type, emoji, label]) =>
      `<button class="fab-mini" data-fabtype="${type}"><span class="emoji">${emoji}</span>${label}</button>`).join("");
    fab.addEventListener("click", () => wrap.classList.toggle("open"));
    menu.addEventListener("click", (e) => {
      const b = e.target.closest("[data-fabtype]");
      if (!b) return;
      wrap.classList.remove("open");
      PF.pages.transactions.openEditor(null, { type: b.dataset.fabtype });
    });
    document.addEventListener("click", (e) => {
      if (!wrap.contains(e.target)) wrap.classList.remove("open");
    });
  }

  /* ---------- keyboard shortcuts ---------- */
  function setupKeys() {
    document.addEventListener("keydown", (e) => {
      const mod = e.ctrlKey || e.metaKey;
      // always-on chords
      if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); PF.search.open(); return; }
      if (mod && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); PF.undo.undo(); return; }
      if ((mod && e.shiftKey && e.key.toLowerCase() === "z") || (mod && e.key.toLowerCase() === "y")) {
        e.preventDefault(); PF.undo.redo(); return;
      }
      // single keys only when not typing / no dialog
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
      if (typing || PF.ui.anyModalOpen()) return;
      if (e.key === "n" || e.key === "N") { e.preventDefault(); PF.pages.transactions.openEditor(); }
      else if (e.key === "?") { PF.ui.openShortcuts(); }
      else if (e.key === "t" || e.key === "T") {
        const cur = document.documentElement.dataset.theme;
        applyTheme(THEME_ORDER[(THEME_ORDER.indexOf(cur) + 1) % THEME_ORDER.length]);
      }
      else if (/^[1-9]$/.test(e.key)) {
        const target = NAV[+e.key - 1];
        if (target) PF.router.go(target);
      }
    });
  }

  /* ---------- first-run welcome ---------- */
  function maybeWelcome() {
    const s = PF.store.get();
    if (s.settings.onboarded || s.transactions.length) return;
    PF.ui.modal({
      title: "Welcome to Aura 💎",
      size: "narrow",
      body: `
        <p style="font-size:14px;color:var(--text-2);line-height:1.6">
          Your cozy little <b>Personal Finance OS</b> — everything stays in this browser,
          offline-first, no accounts, no servers.</p>
        <p style="font-size:14px;color:var(--text-2);line-height:1.6">
          Start fresh, or load <b>demo data</b> to explore with 4 months of sample finances.</p>`,
      footer: `
        <button class="btn btn-ghost" id="wl-fresh">Start fresh</button>
        <button class="btn btn-primary" id="wl-demo">🌱 Load demo data</button>`,
      onOpen: (m, close) => {
        m.querySelector("#wl-fresh").addEventListener("click", () => {
          PF.store.commit("Complete setup", (st) => (st.settings.onboarded = true), { silent: true });
          close();
          PF.ui.toast("✨ Welcome! Tap ＋ to add your first transaction");
        });
        m.querySelector("#wl-demo").addEventListener("click", () => {
          PF.store.commit("Load demo data", () => PF.store.seedDemo());
          close();
          route();
          PF.ui.toast("🌱 Demo data loaded — explore away!");
        });
      },
    });
  }

  /* ---------- boot ---------- */
  function boot() {
    const s = PF.store.get();
    document.documentElement.dataset.theme = s.settings.theme || "luxe";
    applyAccent();
    applyAnimPref();
    renderThemeDots();
    renderNav();
    PF.dateFilter.render();
    setupFab();
    setupKeys();
    PF.undo.refreshButtons();

    // topbar buttons
    document.getElementById("btn-search").addEventListener("click", () => PF.search.open());
    document.getElementById("btn-undo").addEventListener("click", () => PF.undo.undo());
    document.getElementById("btn-redo").addEventListener("click", () => PF.undo.redo());
    document.getElementById("btn-history").addEventListener("click", () => PF.ui.openHistory());
    document.getElementById("btn-lock").addEventListener("click", () => PF.ui.openShortcuts());
    document.getElementById("btn-menu").addEventListener("click", () =>
      document.querySelector(".app").classList.toggle("nav-open"));
    document.getElementById("sidebar-scrim").addEventListener("click", () =>
      document.querySelector(".app").classList.remove("nav-open"));
    document.getElementById("theme-dots").addEventListener("click", (e) => {
      const dot = e.target.closest("[data-t]");
      if (dot) applyTheme(dot.dataset.t);
    });

    // any data change re-renders the active page + nav badges
    PF.store.subscribe((_s, meta) => {
      if (meta.label === "Change date filter") { route(); return; }
      renderNav();
      route();
    });

    window.addEventListener("hashchange", route);
    route();
    maybeWelcome();
  }

  PF.app = { applyTheme, applyAccent, applyAnimPref };
  document.readyState === "loading"
    ? document.addEventListener("DOMContentLoaded", boot)
    : boot();
})(window.PF);
