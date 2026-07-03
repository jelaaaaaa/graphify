/* ============================================================
   ui.js — shared UI primitives: modals, toasts, confirm dialogs,
   progress rings, empty states, drawers, common form pieces.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  const UI = {};

  /* ---------- toasts ---------- */
  UI.toast = (msg, opts = {}) => {
    const root = document.getElementById("toast-root");
    if (!root) return;
    const t = U.h(`<div class="toast" role="status">
      <span>${msg}</span>
      ${opts.action ? `<button type="button">${U.esc(opts.action.label)}</button>` : ""}
    </div>`);
    if (opts.action) t.querySelector("button").addEventListener("click", () => {
      opts.action.fn(); dismiss();
    });
    root.appendChild(t);
    const dismiss = () => { t.classList.add("out"); setTimeout(() => t.remove(), 240); };
    setTimeout(dismiss, opts.duration || 3400);
    // keep max 3 stacked
    while (root.children.length > 3) root.firstChild.remove();
  };

  /* ---------- modal ---------- */
  let modalStack = [];

  /**
   * Open a modal. Returns {el, close}.
   * @param {object} o {title, body (html or element), footer (html), size, onOpen(el, close)}
   */
  UI.modal = (o) => {
    const root = document.getElementById("modal-root");
    const overlay = U.h(`
      <div class="modal-overlay">
        <div class="modal ${o.size || ""}" role="dialog" aria-modal="true" aria-label="${U.esc(o.title || "")}">
          <div class="modal-head">
            <h2>${U.esc(o.title || "")}</h2>
            <button class="icon-btn" data-close aria-label="Close">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
            </button>
          </div>
          <div class="modal-body"></div>
          ${o.footer ? `<div class="modal-foot">${o.footer}</div>` : ""}
        </div>
      </div>`);
    const body = overlay.querySelector(".modal-body");
    if (typeof o.body === "string") body.innerHTML = o.body;
    else if (o.body) body.appendChild(o.body);

    const close = () => {
      overlay.remove();
      modalStack = modalStack.filter((m) => m !== overlay);
      if (o.onClose) o.onClose();
    };
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay || e.target.closest("[data-close]")) close();
    });
    overlay.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
    root.appendChild(overlay);
    modalStack.push(overlay);
    const first = overlay.querySelector("input, select, textarea, button:not([data-close])");
    if (first) setTimeout(() => first.focus(), 60);
    if (o.onOpen) o.onOpen(overlay, close);
    return { el: overlay, close };
  };

  UI.anyModalOpen = () => modalStack.length > 0 || !!document.querySelector(".search-overlay, .drawer");

  /** Confirmation dialog -> Promise<boolean>. */
  UI.confirm = (title, message, opts = {}) =>
    new Promise((resolve) => {
      const m = UI.modal({
        title,
        size: "narrow",
        body: `<p style="font-size:14px;color:var(--text-2)">${message}</p>`,
        footer: `
          <button class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn ${opts.danger ? "btn-danger" : "btn-primary"}" id="cf-ok">${U.esc(opts.okLabel || "Confirm")}</button>`,
        onClose: () => resolve(false),
      });
      m.el.querySelector("#cf-ok").addEventListener("click", () => {
        resolve(true);
        m.el.querySelector("[data-close]") && m.close();
      });
    });

  /* ---------- progress ring (SVG) ---------- */
  /**
   * @param {number} ratio 0..1+
   * @param {object} o {size, stroke, color, center (html), overColor}
   */
  UI.ring = (ratio, o = {}) => {
    const size = o.size || 120;
    const stroke = o.stroke || 10;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const clamped = U.clamp(ratio, 0, 1);
    const color = ratio > 1 ? "var(--critical)" : (o.color || "var(--accent)");
    return `
      <div class="ring-wrap" style="width:${size}px;height:${size}px" role="img" aria-label="${Math.round(ratio * 100)}%">
        <svg width="${size}" height="${size}">
          <circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>
          <circle class="ring-bar" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"
            stroke="${color}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - clamped)}"/>
        </svg>
        <div class="ring-center">${o.center || ""}</div>
      </div>`;
  };

  /* ---------- linear progress ---------- */
  UI.bar = (ratio, o = {}) => {
    const cls = ratio > 1 ? "over" : ratio > (o.warnAt ?? 0.85) ? "warn" : "";
    return `<div class="progress ${o.thick ? "thick" : ""}"><i class="${cls}" style="width:${U.clamp(ratio * 100, 0, 100)}%"></i></div>`;
  };

  /* ---------- empty state ---------- */
  UI.empty = (emoji, title, sub, actionHtml = "") => `
    <div class="empty-state">
      <div class="big-emoji">${emoji}</div>
      <h3>${U.esc(title)}</h3>
      <p>${U.esc(sub)}</p>
      ${actionHtml}
    </div>`;

  /* ---------- category select options ---------- */
  UI.categoryOptions = (selectedId, type = null) => {
    const cats = PF.store.get().categories.filter((c) => !type || c.type === type);
    return cats.map((c) =>
      `<option value="${U.esc(c.id)}" ${c.id === selectedId ? "selected" : ""}>${c.icon} ${U.esc(c.name)}</option>`
    ).join("");
  };

  UI.subOptions = (catId, selected) => {
    const cat = PF.store.category(catId);
    return `<option value="">—</option>` + (cat.subs || []).map((s) =>
      `<option ${s === selected ? "selected" : ""}>${U.esc(s)}</option>`).join("");
  };

  /* ---------- transaction row icon ---------- */
  UI.txIcon = (t) => {
    const cat = PF.store.category(t.categoryId);
    const typeInfo = PF.store.TX_TYPES[t.type] || {};
    const emoji = ["expense", "subscription"].includes(t.type) ? cat.icon : typeInfo.emoji || "✨";
    const color = t.color || cat.color;
    return `<div class="tx-icon" style="background:color-mix(in srgb, ${color} 16%, transparent)">${emoji}</div>`;
  };

  /* ---------- amount cell with sign coloring ---------- */
  UI.txAmount = (t) => {
    const flow = (PF.store.TX_TYPES[t.type] || {}).flow || 0;
    const cls = flow > 0 ? "pos" : flow < 0 ? "neg" : "muted";
    const sign = flow > 0 ? "+" : flow < 0 ? "−" : "";
    return `<span class="${cls} mono" style="font-weight:700">${sign}${U.money(t.amount)}</span>`;
  };

  /* ---------- history drawer ---------- */
  UI.openHistory = () => {
    const s = PF.store.get();
    const stack = PF.undo.stack();
    const overlay = U.h(`<div class="drawer-overlay"></div>`);
    const drawer = U.h(`
      <div class="drawer" role="dialog" aria-label="History">
        <div class="drawer-head">
          <h2 style="font-size:16px;flex:1">🕘 History & Activity</h2>
          <button class="icon-btn" data-close aria-label="Close">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <div class="drawer-body">
          <div style="padding:6px 4px 12px">
            <div class="seg w-100">
              <button class="active" data-tab="undo" style="flex:1">Undo Timeline</button>
              <button data-tab="log" style="flex:1">Activity Log</button>
            </div>
          </div>
          <div id="hist-body"></div>
        </div>
      </div>`);

    const renderTab = (tab) => {
      const body = drawer.querySelector("#hist-body");
      if (tab === "undo") {
        body.innerHTML = stack.length
          ? [...stack].reverse().map((e, ri) => {
              const i = stack.length - 1 - ri;
              return `
              <div class="timeline-item">
                <div class="timeline-dot">●</div>
                <div class="timeline-main">
                  <div class="timeline-label">${U.esc(e.label)}</div>
                  <div class="timeline-time">step ${i + 1} of ${stack.length}</div>
                </div>
                <button class="btn btn-ghost btn-sm" data-restore="${i}">Restore</button>
              </div>`;
            }).join("")
          : UI.empty("🕊️", "Nothing to undo", "Actions you take will appear here so you can time-travel back.");
      } else {
        body.innerHTML = s.activity.length
          ? s.activity.slice(0, 80).map((a) => `
              <div class="timeline-item">
                <div class="timeline-dot">✦</div>
                <div class="timeline-main">
                  <div class="timeline-label">${U.esc(a.label)}</div>
                  <div class="timeline-time">${U.fmtAgo(a.ts)}</div>
                </div>
              </div>`).join("")
          : UI.empty("🌱", "No activity yet", "Your recent changes will be listed here.");
      }
    };
    renderTab("undo");

    drawer.addEventListener("click", async (e) => {
      const tabBtn = e.target.closest("[data-tab]");
      if (tabBtn) {
        drawer.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b === tabBtn));
        renderTab(tabBtn.dataset.tab);
        return;
      }
      const restore = e.target.closest("[data-restore]");
      if (restore) {
        const ok = await UI.confirm("Restore previous version?",
          "This rewinds your data to before this action. You can redo afterwards.", { okLabel: "Restore" });
        if (ok) { PF.undo.restoreTo(+restore.dataset.restore); close(); }
        return;
      }
      if (e.target.closest("[data-close]")) close();
    });
    overlay.addEventListener("click", close);
    function close() { overlay.remove(); drawer.remove(); }
    document.body.append(overlay, drawer);
  };

  /* ---------- keyboard shortcut sheet ---------- */
  UI.openShortcuts = () => {
    UI.modal({
      title: "⌨️ Keyboard Shortcuts",
      size: "narrow",
      body: `<div class="kbd-grid">
        <span><kbd>N</kbd></span><span>New transaction</span>
        <span><kbd>Ctrl</kbd>+<kbd>K</kbd></span><span>Global search</span>
        <span><kbd>Ctrl</kbd>+<kbd>Z</kbd></span><span>Undo</span>
        <span><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd></span><span>Redo</span>
        <span><kbd>1</kbd>–<kbd>9</kbd></span><span>Jump to page</span>
        <span><kbd>T</kbd></span><span>Cycle theme</span>
        <span><kbd>?</kbd></span><span>This help</span>
        <span><kbd>Esc</kbd></span><span>Close dialogs</span>
      </div>`,
    });
  };

  PF.ui = UI;
})(window.PF);
