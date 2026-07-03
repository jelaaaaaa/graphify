/* ============================================================
   pages/transactions.js — transaction ledger.
   Full editor with every field, filters, sorting, bulk actions,
   recurring templates, favorites, receipts/attachments.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  // page-local view state (not persisted)
  const view = { type: "all", q: "", sort: "date", dir: -1, selected: new Set(), showCount: 100 };

  /* ============================ list ============================ */
  function render(el) {
    const s = PF.store.get();
    const range = PF.dateFilter.range();
    let txs = PF.store.txInRange(range);

    if (view.type !== "all") {
      if (view.type === "fav") txs = txs.filter((t) => t.favorite);
      else txs = txs.filter((t) => t.type === view.type);
    }
    if (view.q) {
      const q = view.q.toLowerCase();
      const qn = U.parseLooseAmount(view.q);
      txs = txs.filter((t) => {
        const cat = PF.store.category(t.categoryId);
        return [t.merchant, t.notes, t.sub, cat.name, t.method, (t.tags || []).join(" ")]
          .join(" ").toLowerCase().includes(q) ||
          (qn != null && Math.abs(t.amount - qn) < 0.005);
      });
    }
    const dir = view.dir;
    txs.sort((a, b) => {
      if (view.sort === "amount") return (a.amount - b.amount) * dir;
      if (view.sort === "merchant") return (a.merchant || "").localeCompare(b.merchant || "") * dir;
      return (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")) * dir;
    });

    const tot = PF.store.totals(txs);
    const types = [["all", "All"], ...Object.entries(PF.store.TX_TYPES).map(([k, v]) => [k, v.label]), ["fav", "★ Favorites"]];
    const shown = txs.slice(0, view.showCount);

    el.innerHTML = `
      <div class="section-gap">
        <div class="card" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center">
          <div class="seg">${types.map(([k, l]) =>
            `<button class="${view.type === k ? "active" : ""}" data-type="${k}">${l}</button>`).join("")}
          </div>
          <input class="input" id="tx-q" placeholder="Filter by merchant, tag, amount…"
            value="${U.escAttr(view.q)}" style="max-width:240px;flex:1;min-width:160px">
          <span class="grow"></span>
          <span class="badge badge-good">In ${U.money(tot.income)}</span>
          <span class="badge badge-critical">Out ${U.money(tot.spending + tot.savings + tot.investment)}</span>
          <button class="btn btn-primary btn-sm" id="tx-add">＋ Add</button>
        </div>

        <div class="card" style="padding:6px 10px">
          <div id="bulk-bar" class="flex-between hidden" style="padding:8px 8px 10px;border-bottom:1px solid var(--border)">
            <span style="font-size:13px;font-weight:640"><span id="bulk-count">0</span> selected</span>
            <div class="flex">
              <button class="btn btn-ghost btn-sm" id="bulk-cat">Set category</button>
              <button class="btn btn-danger btn-sm" id="bulk-del">Delete</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr>
                <th style="width:34px"><input type="checkbox" id="sel-all" aria-label="Select all"></th>
                <th class="sortable" data-sort="merchant">Transaction ${arrow("merchant")}</th>
                <th class="sortable" data-sort="date">Date ${arrow("date")}</th>
                <th>Category</th>
                <th>Method</th>
                <th>Status</th>
                <th class="num sortable" data-sort="amount">Amount ${arrow("amount")}</th>
                <th style="width:110px"></th>
              </tr></thead>
              <tbody id="tx-body">
                ${shown.length ? shown.map(rowHtml).join("") : `
                  <tr><td colspan="8">${PF.ui.empty("🧾", "No transactions here",
                    view.q ? "Try a different filter or search." : "Add one with the ＋ button, or seed demo data from Settings.")}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${txs.length > view.showCount ? `
            <div style="text-align:center;padding:12px">
              <button class="btn btn-ghost btn-sm" id="tx-more">Show ${Math.min(100, txs.length - view.showCount)} more (${txs.length - view.showCount} hidden)</button>
            </div>` : ""}
        </div>
      </div>`;

    bind(el);
  }

  function arrow(k) {
    if (view.sort !== k) return "";
    return view.dir < 0 ? "↓" : "↑";
  }

  function rowHtml(t) {
    const cat = PF.store.category(t.categoryId);
    const typeInfo = PF.store.TX_TYPES[t.type] || {};
    return `
      <tr data-txid="${t.id}" style="${t.color ? `box-shadow: inset 3px 0 0 ${t.color}` : ""}">
        <td><input type="checkbox" data-sel="${t.id}" ${view.selected.has(t.id) ? "checked" : ""} aria-label="Select"></td>
        <td>
          <div class="flex" style="gap:10px">
            ${PF.ui.txIcon(t)}
            <div style="min-width:0">
              <div class="truncate" style="font-weight:620;max-width:220px">
                ${t.favorite ? "⭐ " : ""}${U.esc(t.merchant || cat.name)}
                ${t.recurring ? `<span class="tag" title="Recurring">↻</span>` : ""}
                ${t.attachment ? `<span title="Has receipt">📎</span>` : ""}
              </div>
              <div class="muted truncate" style="font-size:11.5px;max-width:220px">
                ${U.esc(typeInfo.label || t.type)}${t.sub ? " · " + U.esc(t.sub) : ""}
                ${(t.tags || []).map((x) => `<span class="tag">#${U.esc(x)}</span>`).join(" ")}
              </div>
            </div>
          </div>
        </td>
        <td style="white-space:nowrap">${U.fmtRelative(t.date)}${t.time ? `<div class="muted" style="font-size:11px">${U.fmtTime(t.time)}</div>` : ""}</td>
        <td><span class="flex" style="gap:6px"><span class="cat-dot" style="background:${cat.color}"></span>${U.esc(cat.name)}</span></td>
        <td class="muted">${U.esc(t.method || "—")}</td>
        <td>${statusBadge(t.status)}</td>
        <td class="num">${PF.ui.txAmount(t)}</td>
        <td>
          <div class="row-actions">
            <button class="icon-btn" data-fav="${t.id}" title="${t.favorite ? "Unfavorite" : "Favorite"}">${t.favorite ? "★" : "☆"}</button>
            <button class="icon-btn" data-dup="${t.id}" title="Duplicate">⧉</button>
            <button class="icon-btn" data-edit="${t.id}" title="Edit">✏️</button>
            <button class="icon-btn" data-del="${t.id}" title="Delete">🗑️</button>
          </div>
        </td>
      </tr>`;
  }

  function statusBadge(st) {
    if (st === "pending") return `<span class="badge badge-warning">pending</span>`;
    if (st === "scheduled") return `<span class="badge badge-neutral">scheduled</span>`;
    return `<span class="badge badge-good">cleared</span>`;
  }

  function bind(el) {
    el.querySelector("#tx-add").addEventListener("click", () => openEditor());
    const q = el.querySelector("#tx-q");
    q.addEventListener("input", U.debounce(() => { view.q = q.value; view.showCount = 100; rerender(); }, 180));
    el.addEventListener("click", async (e) => {
      const typeBtn = e.target.closest("[data-type]");
      if (typeBtn) { view.type = typeBtn.dataset.type; view.showCount = 100; rerender(); return; }
      const sortTh = e.target.closest("[data-sort]");
      if (sortTh) {
        const k = sortTh.dataset.sort;
        if (view.sort === k) view.dir *= -1; else { view.sort = k; view.dir = -1; }
        rerender(); return;
      }
      const more = e.target.closest("#tx-more");
      if (more) { view.showCount += 100; rerender(); return; }

      const edit = e.target.closest("[data-edit]");
      if (edit) { openEditor(edit.dataset.edit); return; }
      const del = e.target.closest("[data-del]");
      if (del) { await deleteTx([del.dataset.del]); return; }
      const dup = e.target.closest("[data-dup]");
      if (dup) { duplicateTx(dup.dataset.dup); return; }
      const fav = e.target.closest("[data-fav]");
      if (fav) {
        PF.store.commit("Toggle favorite", (s) => {
          const t = s.transactions.find((x) => x.id === fav.dataset.fav);
          if (t) t.favorite = !t.favorite;
        });
        return;
      }
      const bulkDel = e.target.closest("#bulk-del");
      if (bulkDel) { await deleteTx([...view.selected]); return; }
      const bulkCat = e.target.closest("#bulk-cat");
      if (bulkCat) { bulkCategory(); return; }
    });
    el.addEventListener("change", (e) => {
      const sel = e.target.closest("[data-sel]");
      if (sel) {
        sel.checked ? view.selected.add(sel.dataset.sel) : view.selected.delete(sel.dataset.sel);
        refreshBulkBar(el);
      }
      if (e.target.id === "sel-all") {
        const boxes = el.querySelectorAll("[data-sel]");
        boxes.forEach((b) => {
          b.checked = e.target.checked;
          e.target.checked ? view.selected.add(b.dataset.sel) : view.selected.delete(b.dataset.sel);
        });
        refreshBulkBar(el);
      }
    });
    refreshBulkBar(el);
  }

  function refreshBulkBar(el) {
    const bar = el.querySelector("#bulk-bar");
    if (!bar) return;
    bar.classList.toggle("hidden", view.selected.size === 0);
    const c = el.querySelector("#bulk-count");
    if (c) c.textContent = view.selected.size;
  }

  function rerender() {
    const page = document.getElementById("page");
    if (PF.router.current() === "transactions") render(page);
  }

  async function deleteTx(ids) {
    const s = PF.store.get();
    if (s.settings.confirmDelete) {
      const ok = await PF.ui.confirm("Delete transaction" + (ids.length > 1 ? "s" : "") + "?",
        `This removes ${ids.length} transaction${ids.length > 1 ? "s" : ""}. You can undo afterwards.`,
        { danger: true, okLabel: "Delete" });
      if (!ok) return;
    }
    PF.store.commit(`Delete ${ids.length} transaction${ids.length > 1 ? "s" : ""}`, (st) => {
      st.transactions = st.transactions.filter((t) => !ids.includes(t.id));
    });
    ids.forEach((id) => view.selected.delete(id));
    PF.ui.toast(`🗑️ Deleted ${ids.length} transaction${ids.length > 1 ? "s" : ""}`, {
      action: { label: "Undo", fn: () => PF.undo.undo() },
    });
  }

  function duplicateTx(id) {
    PF.store.commit("Duplicate transaction", (s) => {
      const t = s.transactions.find((x) => x.id === id);
      if (t) s.transactions.push({ ...t, id: U.uid(), date: U.todayKey(), time: U.nowTime(), favorite: false });
    });
    PF.ui.toast("⧉ Duplicated to today");
  }

  function bulkCategory() {
    PF.ui.modal({
      title: "Set category for selected",
      size: "narrow",
      body: `<div class="field"><label>Category</label>
        <select class="input" id="bc-cat">${PF.ui.categoryOptions()}</select></div>`,
      footer: `<button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="bc-ok">Apply</button>`,
      onOpen: (elm, close) => {
        elm.querySelector("#bc-ok").addEventListener("click", () => {
          const cat = elm.querySelector("#bc-cat").value;
          const ids = [...view.selected];
          PF.store.commit(`Recategorize ${ids.length} transactions`, (s) => {
            s.transactions.forEach((t) => { if (ids.includes(t.id)) { t.categoryId = cat; t.sub = ""; } });
          });
          view.selected.clear();
          close();
          PF.ui.toast("🏷️ Category updated");
        });
      },
    });
  }

  /* ============================ editor ============================ */
  /**
   * Open the transaction editor.
   * @param {string|null} id existing tx id, or null for new
   * @param {object} preset optional prefilled fields for new tx
   */
  function openEditor(id = null, preset = {}) {
    const s = PF.store.get();
    const existing = id ? s.transactions.find((t) => t.id === id) : null;
    const t = existing ? { ...existing } : {
      type: "expense", amount: "", date: U.todayKey(), time: U.nowTime(),
      categoryId: "food", sub: "", merchant: "", notes: "", tags: [],
      method: s.paymentMethods[0], status: "cleared", color: "",
      recurring: "", favorite: false, location: "", attachment: null,
      ...preset,
    };

    const typeButtons = Object.entries(PF.store.TX_TYPES).map(([k, v]) =>
      `<button type="button" class="${t.type === k ? "active" : ""}" data-txtype="${k}">${v.emoji} ${v.label}</button>`).join("");

    const m = PF.ui.modal({
      title: existing ? "Edit Transaction" : "New Transaction",
      size: "wide",
      body: `
        <div class="seg w-100" id="te-types" style="flex-wrap:nowrap;overflow-x:auto">${typeButtons}</div>

        <div class="input-row">
          <div class="field"><label>Amount *</label>
            <input class="input" id="te-amount" type="number" min="0" step="0.01" inputmode="decimal"
              placeholder="0.00" value="${t.amount !== "" ? U.escAttr(t.amount) : ""}" style="font-size:20px;font-weight:700"></div>
          <div class="field"><label>Merchant / Payee</label>
            <input class="input" id="te-merchant" placeholder="e.g. Starbucks" value="${U.escAttr(t.merchant)}" list="te-merchants">
            <datalist id="te-merchants">${[...new Set(s.transactions.map((x) => x.merchant).filter(Boolean))].slice(0, 60)
              .map((mn) => `<option value="${U.escAttr(mn)}">`).join("")}</datalist></div>
        </div>

        <div class="input-row">
          <div class="field"><label>Date</label><input class="input" id="te-date" type="date" value="${t.date}"></div>
          <div class="field"><label>Time</label><input class="input" id="te-time" type="time" value="${t.time || ""}"></div>
        </div>

        <div class="input-row" id="te-cat-row">
          <div class="field"><label>Category</label>
            <select class="input" id="te-cat">${PF.ui.categoryOptions(t.categoryId, catType(t.type))}</select></div>
          <div class="field"><label>Subcategory</label>
            <select class="input" id="te-sub">${PF.ui.subOptions(t.categoryId, t.sub)}</select></div>
        </div>

        <div class="input-row" id="te-link-row"></div>

        <div class="input-row">
          <div class="field"><label>Payment method</label>
            <select class="input" id="te-method">${s.paymentMethods.map((pm) =>
              `<option ${pm === t.method ? "selected" : ""}>${U.esc(pm)}</option>`).join("")}</select></div>
          <div class="field"><label>Status</label>
            <select class="input" id="te-status">${PF.store.TX_STATUSES.map((st) =>
              `<option ${st === t.status ? "selected" : ""}>${st}</option>`).join("")}</select></div>
        </div>

        <div class="input-row">
          <div class="field"><label>Tags (comma separated)</label>
            <input class="input" id="te-tags" placeholder="coffee, work" value="${U.escAttr((t.tags || []).join(", "))}"></div>
          <div class="field"><label>Location (optional)</label>
            <input class="input" id="te-location" placeholder="BGC, Manila" value="${U.escAttr(t.location || "")}"></div>
        </div>

        <div class="field"><label>Notes</label>
          <textarea class="input" id="te-notes" placeholder="Anything worth remembering…">${U.esc(t.notes || "")}</textarea></div>

        <div class="input-row">
          <div class="field"><label>Color label</label>
            <div class="flex" id="te-colors">${PF.store.COLOR_LABELS.map((c) => c
              ? `<button type="button" class="theme-dot ${t.color === c ? "active" : ""}" data-color="${c}" style="background:${c}" aria-label="Color ${c}"></button>`
              : `<button type="button" class="theme-dot ${!t.color ? "active" : ""}" data-color="" style="background:var(--surface-2);border:1px dashed var(--border-strong)" aria-label="No color"></button>`).join("")}
            </div></div>
          <div class="field"><label>Repeats</label>
            <select class="input" id="te-recurring">
              ${["", "daily", "weekly", "biweekly", "monthly", "yearly"].map((r) =>
                `<option value="${r}" ${t.recurring === r ? "selected" : ""}>${r ? r[0].toUpperCase() + r.slice(1) : "Doesn't repeat"}</option>`).join("")}
            </select></div>
        </div>

        <div class="input-row">
          <div class="field"><label>Receipt / attachment</label>
            <input class="input" id="te-file" type="file" accept="image/*,.pdf">
            <div id="te-file-preview">${t.attachment ? attachmentPreview(t.attachment) : ""}</div></div>
          <div class="field"><label>&nbsp;</label>
            <label class="checkbox-row"><input type="checkbox" id="te-fav" ${t.favorite ? "checked" : ""}> ⭐ Mark as favorite</label></div>
        </div>`,
      footer: `
        ${existing ? `<button class="btn btn-danger left" id="te-delete">Delete</button>` : ""}
        <button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary btn-lg" id="te-save">${existing ? "Save changes" : "Add transaction"}</button>`,
      onOpen: (elm, close) => bindEditor(elm, close, t, existing),
    });
    return m;
  }

  function catType(txType) {
    return ["income", "refund"].includes(txType) ? "income" : "expense";
  }

  function attachmentPreview(att) {
    if (!att) return "";
    if (att.startsWith("data:image")) {
      return `<img src="${att}" alt="receipt" style="max-height:90px;border-radius:10px;margin-top:8px">`;
    }
    return `<span class="badge badge-accent" style="margin-top:8px">📎 attachment saved</span>`;
  }

  function bindEditor(elm, close, t, existing) {
    const s = PF.store.get();
    let attachment = t.attachment || null;

    // type switch re-filters categories & link row
    const renderLinkRow = () => {
      const row = elm.querySelector("#te-link-row");
      if (t.type === "savings") {
        row.innerHTML = `<div class="field"><label>Toward goal</label>
          <select class="input" id="te-goal"><option value="">— none —</option>
            ${s.goals.map((g) => `<option value="${g.id}" ${t.goalId === g.id ? "selected" : ""}>${g.emoji || "🎯"} ${U.esc(g.name)}</option>`).join("")}
          </select></div><div></div>`;
      } else if (t.type === "debt") {
        row.innerHTML = `<div class="field"><label>Pays down card</label>
          <select class="input" id="te-card"><option value="">— none —</option>
            ${s.cards.map((c) => `<option value="${c.id}" ${t.cardId === c.id ? "selected" : ""}>💳 ${U.esc(c.bank)} ${U.esc(c.name)}</option>`).join("")}
          </select></div><div></div>`;
      } else row.innerHTML = "";
    };
    renderLinkRow();

    elm.querySelector("#te-types").addEventListener("click", (e) => {
      const b = e.target.closest("[data-txtype]");
      if (!b) return;
      t.type = b.dataset.txtype;
      elm.querySelectorAll("[data-txtype]").forEach((x) => x.classList.toggle("active", x === b));
      elm.querySelector("#te-cat").innerHTML = PF.ui.categoryOptions(null, catType(t.type));
      elm.querySelector("#te-sub").innerHTML = PF.ui.subOptions(elm.querySelector("#te-cat").value, "");
      renderLinkRow();
    });

    elm.querySelector("#te-cat").addEventListener("change", (e) => {
      elm.querySelector("#te-sub").innerHTML = PF.ui.subOptions(e.target.value, "");
    });

    elm.querySelector("#te-colors").addEventListener("click", (e) => {
      const b = e.target.closest("[data-color]");
      if (!b) return;
      t.color = b.dataset.color;
      elm.querySelectorAll("[data-color]").forEach((x) => x.classList.toggle("active", x === b));
    });

    elm.querySelector("#te-file").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 900 * 1024) {
        PF.ui.toast("⚠️ File too large — keep receipts under 900KB", { type: "warn" });
        e.target.value = "";
        return;
      }
      attachment = await U.readFile(f, "dataurl");
      elm.querySelector("#te-file-preview").innerHTML = attachmentPreview(attachment);
    });

    if (existing) {
      elm.querySelector("#te-delete").addEventListener("click", async () => {
        close();
        await deleteTx([existing.id]);
      });
    }

    const save = () => {
      const amount = parseFloat(elm.querySelector("#te-amount").value);
      if (!(amount > 0)) {
        PF.ui.toast("Enter an amount greater than zero 💸", { type: "warn" });
        elm.querySelector("#te-amount").focus();
        return;
      }
      const goalSel = elm.querySelector("#te-goal");
      const cardSel = elm.querySelector("#te-card");
      const data = {
        id: existing ? existing.id : U.uid(),
        type: t.type,
        amount: U.round2(amount),
        date: elm.querySelector("#te-date").value || U.todayKey(),
        time: elm.querySelector("#te-time").value || "",
        categoryId: elm.querySelector("#te-cat").value,
        sub: elm.querySelector("#te-sub").value,
        merchant: elm.querySelector("#te-merchant").value.trim(),
        notes: elm.querySelector("#te-notes").value.trim(),
        tags: elm.querySelector("#te-tags").value.split(",").map((x) => x.trim()).filter(Boolean),
        method: elm.querySelector("#te-method").value,
        status: elm.querySelector("#te-status").value,
        color: t.color || "",
        recurring: elm.querySelector("#te-recurring").value,
        favorite: elm.querySelector("#te-fav").checked,
        location: elm.querySelector("#te-location").value.trim(),
        attachment,
        goalId: goalSel ? goalSel.value || undefined : existing?.goalId,
        cardId: cardSel ? cardSel.value || undefined : existing?.cardId,
      };

      PF.store.commit(existing ? "Edit transaction" : `Add ${PF.store.TX_TYPES[t.type].label.toLowerCase()}`, (st) => {
        if (existing) {
          const i = st.transactions.findIndex((x) => x.id === existing.id);
          if (i >= 0) st.transactions[i] = data;
        } else {
          st.transactions.push(data);
        }
        // debt payment reduces linked card balance
        if (data.type === "debt" && data.cardId) {
          const card = st.cards.find((c) => c.id === data.cardId);
          if (card) {
            if (existing && existing.cardId === data.cardId) card.balance += existing.amount;
            card.balance = U.round2(Math.max(0, card.balance - data.amount));
          }
        }
      });
      close();
      PF.ui.toast(existing ? "✅ Transaction updated" : "✨ Transaction added", {
        action: { label: "Undo", fn: () => PF.undo.undo() },
      });
    };

    elm.querySelector("#te-save").addEventListener("click", save);
    elm.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
    });
  }

  PF.pages.transactions = { title: "Transactions", icon: "🧾", render, openEditor, edit: (id) => openEditor(id) };
})(window.PF);
