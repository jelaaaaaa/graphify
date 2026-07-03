/* ============================================================
   pages/settings.js — currency, themes, accent, animations,
   categories editor, payment methods, backup/restore, data mgmt.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  const THEMES = [
    ["cute", "🎀 Cute Feminine"],
    ["luxe", "🥂 Luxury Minimalist"],
    ["pastel", "🌸 Pastel"],
    ["dark", "🌙 Dark Mode"],
  ];

  function setSetting(label, fn) {
    PF.store.commit(label, (s) => fn(s.settings), { silent: true });
  }

  function render(el) {
    const s = PF.store.get();
    const st = s.settings;

    el.innerHTML = `
      <div class="section-gap">
        <div class="grid grid-2">

          <div class="card">
            <div class="card-header"><span class="card-title">🎨 Appearance</span></div>
            <div class="section-gap" style="gap:14px">
              <div class="field"><label>Theme</label>
                <div class="grid" style="grid-template-columns:1fr 1fr;gap:8px">
                  ${THEMES.map(([id, name]) => `
                    <button class="btn ${st.theme === id ? "btn-primary" : "btn-ghost"}" data-theme-pick="${id}">${name}</button>`).join("")}
                </div></div>
              <div class="input-row">
                <div class="field"><label>Custom accent color</label>
                  <div class="flex">
                    <input type="color" class="input" id="st-accent" value="${st.accent || "#7c8cf8"}" style="height:42px;padding:4px;width:70px">
                    <button class="btn btn-ghost btn-sm" id="st-accent-clear">Use theme default</button>
                  </div></div>
                <div class="field"><label>Animations</label>
                  <label class="checkbox-row" style="margin-top:8px">
                    <span class="switch"><input type="checkbox" id="st-anim" ${st.animations ? "checked" : ""}><span class="track"></span></span>
                    Smooth animations ✨</label></div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header"><span class="card-title">🌏 Preferences</span></div>
            <div class="section-gap" style="gap:14px">
              <div class="input-row">
                <div class="field"><label>Currency</label>
                  <select class="input" id="st-currency">
                    ${Object.entries(U.CURRENCIES).map(([code, c]) =>
                      `<option value="${code}" ${st.currency === code ? "selected" : ""}>${c.symbol} ${code} — ${c.name}</option>`).join("")}
                  </select></div>
                <div class="field"><label>Week starts on</label>
                  <select class="input" id="st-fdow">
                    <option value="1" ${st.firstDayOfWeek === 1 ? "selected" : ""}>Monday</option>
                    <option value="0" ${st.firstDayOfWeek === 0 ? "selected" : ""}>Sunday</option>
                  </select></div>
              </div>
              <div class="input-row">
                <div class="field"><label>Starting cash balance</label>
                  <input class="input" id="st-startbal" type="number" step="0.01" value="${st.startingBalance}"></div>
                <div class="field"><label>Deleting things</label>
                  <label class="checkbox-row" style="margin-top:8px">
                    <span class="switch"><input type="checkbox" id="st-confirm" ${st.confirmDelete ? "checked" : ""}><span class="track"></span></span>
                    Ask before deleting</label></div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <span class="card-title">🏷️ Categories</span>
              <button class="btn btn-soft btn-sm" id="cat-add">＋ Add</button>
            </div>
            <div id="cat-list" style="max-height:380px;overflow-y:auto">
              ${s.categories.map((c) => `
                <div class="list-row" data-cat="${c.id}">
                  <span class="drag-handle">⋮⋮</span>
                  <div class="tx-icon" style="background:color-mix(in srgb, ${c.color} 16%, transparent)">${c.icon}</div>
                  <div class="lr-main">
                    <div class="lr-title">${U.esc(c.name)} <span class="badge badge-neutral">${c.type}</span></div>
                    <div class="lr-sub truncate">${(c.subs || []).join(" · ") || "no subcategories"}</div>
                  </div>
                  <button class="icon-btn" data-cat-edit="${c.id}" title="Edit">✏️</button>
                  <button class="icon-btn" data-cat-del="${c.id}" title="Delete">🗑️</button>
                </div>`).join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-header"><span class="card-title">💾 Data</span></div>
            <div class="section-gap" style="gap:12px">
              <div class="flex" style="flex-wrap:wrap">
                <button class="btn btn-soft" id="dm-backup">⬇ Backup (JSON)</button>
                <button class="btn btn-soft" id="dm-restore">⬆ Restore backup</button>
                <input type="file" id="dm-restore-file" accept=".json,application/json" class="hidden">
              </div>
              <div class="flex" style="flex-wrap:wrap">
                <button class="btn btn-ghost" id="dm-export-csv">Export all transactions (CSV)</button>
                <a class="btn btn-ghost" href="#/import">Import data →</a>
              </div>
              <hr style="border:none;border-top:1px solid var(--border)">
              <div class="flex" style="flex-wrap:wrap">
                <button class="btn btn-ghost" id="dm-seed">🌱 Load demo data</button>
                <button class="btn btn-danger" id="dm-wipe">🗑️ Erase everything</button>
              </div>
              <p class="muted" style="font-size:12px">Everything lives in your browser's localStorage — private,
                offline-first, no server. Back up regularly if this device matters to you. 💛</p>
            </div>
          </div>

        </div>
      </div>`;

    bind(el);
  }

  function bind(el) {
    // theme
    el.addEventListener("click", async (e) => {
      const tp = e.target.closest("[data-theme-pick]");
      if (tp) { PF.app.applyTheme(tp.dataset.themePick); rerender(); return; }

      if (e.target.closest("#st-accent-clear")) {
        setSetting("Clear accent", (st) => (st.accent = ""));
        PF.app.applyAccent();
        PF.ui.toast("🎨 Accent reset to theme default");
        return;
      }
      if (e.target.closest("#cat-add")) { catEditor(); return; }
      const ce = e.target.closest("[data-cat-edit]");
      if (ce) { catEditor(ce.dataset.catEdit); return; }
      const cd = e.target.closest("[data-cat-del]");
      if (cd) {
        const ok = await PF.ui.confirm("Delete category?",
          "Transactions using it fall back to “Other”. Budgets on it are removed.", { danger: true, okLabel: "Delete" });
        if (ok) {
          PF.store.commit("Delete category", (s) => {
            s.categories = s.categories.filter((c) => c.id !== cd.dataset.catDel);
            s.budgets = s.budgets.filter((b) => b.categoryId !== cd.dataset.catDel);
            s.transactions.forEach((t) => { if (t.categoryId === cd.dataset.catDel) { t.categoryId = "other"; t.sub = ""; } });
          });
          PF.ui.toast("🗑️ Category deleted", { action: { label: "Undo", fn: () => PF.undo.undo() } });
        }
        return;
      }
      if (e.target.closest("#dm-backup")) {
        U.download(`aura-backup-${U.todayKey()}.json`, PF.store.exportBackup(), "application/json");
        PF.ui.toast("⬇️ Backup downloaded — keep it safe!");
        return;
      }
      if (e.target.closest("#dm-restore")) { el.querySelector("#dm-restore-file").click(); return; }
      if (e.target.closest("#dm-export-csv")) {
        const s = PF.store.get();
        const rows = [["Date","Time","Type","Merchant","Category","Subcategory","Method","Status","Tags","Notes","Amount"],
          ...s.transactions.map((t) => [t.date, t.time || "", t.type, t.merchant || "",
            PF.store.category(t.categoryId).name, t.sub || "", t.method || "", t.status || "",
            (t.tags || []).join("|"), t.notes || "", t.amount])];
        U.download(`aura-transactions-${U.todayKey()}.csv`, U.toCSV(rows), "text/csv");
        PF.ui.toast(`⬇️ Exported ${s.transactions.length} transactions`);
        return;
      }
      if (e.target.closest("#dm-seed")) {
        const ok = await PF.ui.confirm("Load demo data?",
          "This fills the app with 4 months of sample finances so you can explore. Your current data will be replaced.",
          { okLabel: "Load demo" });
        if (ok) {
          PF.store.commit("Load demo data", () => PF.store.seedDemo());
          PF.ui.toast("🌱 Demo data loaded — explore away!");
          location.hash = "#/dashboard";
        }
        return;
      }
      if (e.target.closest("#dm-wipe")) {
        const ok = await PF.ui.confirm("Erase EVERYTHING?",
          "All transactions, budgets, goals, cards, bills and history will be permanently deleted from this browser. This cannot be undone.",
          { danger: true, okLabel: "Erase all data" });
        if (ok) {
          PF.store.wipeAll();
          PF.ui.toast("🧹 Fresh start — everything erased");
          location.hash = "#/dashboard";
        }
      }
    });

    el.querySelector("#st-accent").addEventListener("change", (e) => {
      setSetting("Set accent", (st) => (st.accent = e.target.value));
      PF.app.applyAccent();
    });
    el.querySelector("#st-anim").addEventListener("change", (e) => {
      setSetting("Toggle animations", (st) => (st.animations = e.target.checked));
      PF.app.applyAnimPref();
      PF.ui.toast(e.target.checked ? "✨ Animations on" : "🧘 Animations off");
    });
    el.querySelector("#st-currency").addEventListener("change", (e) => {
      setSetting("Change currency", (st) => (st.currency = e.target.value));
      PF.ui.toast(`💱 Currency set to ${e.target.value}`);
      rerender();
    });
    el.querySelector("#st-fdow").addEventListener("change", (e) => {
      setSetting("Change week start", (st) => (st.firstDayOfWeek = +e.target.value));
    });
    el.querySelector("#st-startbal").addEventListener("change", (e) => {
      setSetting("Set starting balance", (st) => (st.startingBalance = parseFloat(e.target.value) || 0));
      PF.ui.toast("💵 Starting balance updated");
    });
    el.querySelector("#st-confirm").addEventListener("change", (e) => {
      setSetting("Toggle delete confirmation", (st) => (st.confirmDelete = e.target.checked));
    });
    el.querySelector("#dm-restore-file").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const json = await U.readFile(f);
        const ok = await PF.ui.confirm("Restore this backup?",
          "Your current data will be replaced with the backup's contents.", { okLabel: "Restore" });
        if (ok) {
          PF.store.importBackup(json);
          PF.app.applyTheme(PF.store.get().settings.theme, true);
          PF.ui.toast("✅ Backup restored");
          location.hash = "#/dashboard";
        }
      } catch (err) {
        PF.ui.toast("⚠️ That doesn't look like a valid Aura backup: " + err.message, { duration: 5000 });
      }
      e.target.value = "";
    });

    // drag to reorder categories
    const list = el.querySelector("#cat-list");
    if (list && typeof Sortable !== "undefined") {
      new Sortable(list, {
        animation: 160, handle: ".drag-handle", ghostClass: "sortable-ghost",
        onEnd: () => {
          const order = [...list.querySelectorAll("[data-cat]")].map((x) => x.dataset.cat);
          PF.store.commit("Reorder categories", (s) => {
            s.categories.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
          });
        },
      });
    }
  }

  function catEditor(id = null) {
    const s = PF.store.get();
    const existing = id ? s.categories.find((c) => c.id === id) : null;
    const c = existing ? { ...existing } : { name: "", icon: "🏷️", color: "#2a78d6", type: "expense", subs: [] };
    PF.ui.modal({
      title: existing ? "Edit category" : "New category",
      size: "narrow",
      body: `
        <div class="input-row">
          <div class="field"><label>Name *</label><input class="input" id="ct-name" value="${U.escAttr(c.name)}" placeholder="Travel"></div>
          <div class="field"><label>Emoji</label><input class="input" id="ct-icon" maxlength="4" value="${U.escAttr(c.icon)}"></div>
        </div>
        <div class="input-row">
          <div class="field"><label>Type</label>
            <select class="input" id="ct-type" ${existing ? "disabled" : ""}>
              <option value="expense" ${c.type === "expense" ? "selected" : ""}>Expense</option>
              <option value="income" ${c.type === "income" ? "selected" : ""}>Income</option>
            </select></div>
          <div class="field"><label>Color</label><input class="input" id="ct-color" type="color" value="${c.color}" style="height:42px;padding:4px"></div>
        </div>
        <div class="field"><label>Subcategories (comma separated)</label>
          <input class="input" id="ct-subs" value="${U.escAttr((c.subs || []).join(", "))}" placeholder="Flights, Hotels, Food"></div>`,
      footer: `<button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="ct-save">${existing ? "Save" : "Create"}</button>`,
      onOpen: (m, close) => {
        m.querySelector("#ct-save").addEventListener("click", () => {
          const name = m.querySelector("#ct-name").value.trim();
          if (!name) { PF.ui.toast("Give the category a name"); return; }
          const data = {
            id: existing ? existing.id : name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + U.uid().slice(-4),
            name,
            icon: m.querySelector("#ct-icon").value || "🏷️",
            color: m.querySelector("#ct-color").value,
            type: m.querySelector("#ct-type").value,
            subs: m.querySelector("#ct-subs").value.split(",").map((x) => x.trim()).filter(Boolean),
          };
          PF.store.commit(existing ? "Edit category" : "Create category", (st) => {
            if (existing) {
              const i = st.categories.findIndex((x) => x.id === existing.id);
              if (i >= 0) st.categories[i] = data;
            } else st.categories.push(data);
          });
          close();
          PF.ui.toast(existing ? "✅ Category updated" : "🏷️ Category created");
          rerender();
        });
      },
    });
  }

  function rerender() {
    const page = document.getElementById("page");
    if (PF.router.current() === "settings") render(page);
  }

  PF.pages.settings = { title: "Settings", icon: "⚙️", render };
})(window.PF);
