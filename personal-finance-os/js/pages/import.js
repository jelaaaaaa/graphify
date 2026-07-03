/* ============================================================
   pages/import.js — Smart Import Center.
   CSV / Excel-CSV / bank & wallet statements / receipts /
   screenshots / PDF. OCR via Tesseract.js (lazy-loaded), PDF
   text via pdf.js (lazy-loaded). Candidates go through merchant
   recognition, category suggestion, duplicate detection and a
   manual review table before anything is written.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  PF.pages = PF.pages || {};

  let candidates = [];   // review queue
  let busy = false;

  /* ---------- merchant → category knowledge ---------- */
  const KNOWN = [
    [/jollibee|mcdo|mcdonald|kfc|chowking|greenwich|shakey|pizza|burger|restaurant|cafe|coffee|starbucks|tim ?hortons|dunkin/i, "food", "Restaurants"],
    [/grabfood|foodpanda|deliveroo|delivery/i, "food", "Delivery"],
    [/supermarket|grocery|puregold|sm market|waltermart|landers|s&r/i, "food", "Groceries"],
    [/7-?eleven|ministop|lawson|convenience/i, "food", "Snacks"],
    [/grab(?!food)|uber|angkas|joyride|taxi|mrt|lrt|beep/i, "transport", "Ride-hailing"],
    [/shell|petron|caltex|fuel|gas station/i, "transport", "Fuel"],
    [/shopee|lazada|amazon|zalora|uniqlo|h&m|ikea|watsons/i, "shopping", ""],
    [/meralco|electric/i, "bills", "Electricity"],
    [/maynilad|manila water|water/i, "bills", "Water"],
    [/pldt|converge|globe|smart|dito|internet|broadband/i, "bills", "Internet"],
    [/netflix|spotify|youtube|disney|hbo|prime video|canva|adobe|chatgpt|openai|claude|anthropic|icloud|google one/i, "fun", "Streaming"],
    [/mercury drug|pharmacy|hospital|clinic|doctor/i, "health", "Pharmacy"],
    [/gym|fitness|anytime/i, "health", "Fitness"],
    [/cinema|steam|playstation|nintendo|movie/i, "fun", "Movies"],
    [/salary|payroll|payout|etsy|paypal transfer received/i, null, null], // hints income
  ];

  function recognize(merchant, amountSign) {
    const s = PF.store.get();
    let conf = 35;
    let categoryId = "other", sub = "", type = amountSign > 0 ? "income" : "expense";

    // learn from existing history first (exact-ish merchant match)
    const prev = s.transactions.find((t) =>
      t.merchant && merchant &&
      t.merchant.toLowerCase() === merchant.toLowerCase());
    if (prev) {
      return { categoryId: prev.categoryId, sub: prev.sub || "", type: prev.type, conf: 92 };
    }
    for (const [re, cat, sc] of KNOWN) {
      if (re.test(merchant || "")) {
        if (cat) { categoryId = cat; sub = sc; conf = 78; }
        else { type = "income"; categoryId = "business"; conf = 70; }
        break;
      }
    }
    if (amountSign > 0) { type = "income"; if (categoryId === "other") categoryId = "business"; }
    return { categoryId, sub, type, conf };
  }

  function isDuplicate(c) {
    return PF.store.get().transactions.some((t) =>
      t.date === c.date &&
      Math.abs(t.amount - c.amount) < 0.005 &&
      (!c.merchant || !t.merchant ||
        t.merchant.toLowerCase().slice(0, 8) === c.merchant.toLowerCase().slice(0, 8)));
  }

  /* ---------- extractors ---------- */
  function candidatesFromCSV(text, filename) {
    const rows = U.parseCSV(text);
    if (!rows.length) return [];
    const header = rows[0].map((h) => h.toLowerCase().trim());
    const find = (...names) => header.findIndex((h) => names.some((n) => h.includes(n)));
    let iDate = find("date", "posted", "transaction date");
    let iDesc = find("description", "merchant", "details", "payee", "narrative", "particulars", "name");
    let iAmt  = find("amount", "value");
    const iDebit = find("debit", "withdrawal", "out");
    const iCredit = find("credit", "deposit", "in");
    const hasHeader = iDate >= 0 || iAmt >= 0 || iDebit >= 0;
    const body = hasHeader ? rows.slice(1) : rows;
    if (!hasHeader) { iDate = 0; iDesc = 1; iAmt = rows[0].length - 1; }

    const out = [];
    for (const r of body) {
      const date = U.parseLooseDate(r[iDate]);
      let amount = null, sign = -1;
      if (iAmt >= 0 && r[iAmt] !== undefined && String(r[iAmt]).trim() !== "") {
        amount = U.parseLooseAmount(r[iAmt]);
        if (amount != null) { sign = amount >= 0 ? (iCredit >= 0 || iDebit >= 0 ? -1 : Math.sign(amount) || -1) : -1; }
        // when a single signed amount col: negative = spend, positive = income
        if (amount != null && iDebit < 0 && iCredit < 0) sign = amount < 0 ? -1 : 1;
      }
      if (amount == null && iDebit >= 0) {
        const d = U.parseLooseAmount(r[iDebit]);
        if (d) { amount = d; sign = -1; }
      }
      if (amount == null && iCredit >= 0) {
        const cr = U.parseLooseAmount(r[iCredit]);
        if (cr) { amount = cr; sign = 1; }
      }
      if (!date || amount == null || Math.abs(amount) < 0.005) continue;
      const merchant = (r[iDesc] || "").trim().replace(/\s+/g, " ").slice(0, 60);
      out.push(makeCandidate({ date, amount: Math.abs(amount), sign, merchant, source: filename, confBase: 90 }));
    }
    return out;
  }

  /** Pull date+amount lines out of free text (OCR / PDF / pasted). */
  function candidatesFromText(text, filename) {
    const out = [];
    const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const dateRe = /(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s*\d{0,4})/i;
    const amtRe = /(?:php|₱|\$|usd|p)?\s*-?\d{1,3}(?:,\d{3})*(?:\.\d{2})|\b\d+\.\d{2}\b/gi;
    let lastDate = null;
    for (const line of lines) {
      const dm = line.match(dateRe);
      if (dm) lastDate = U.parseLooseDate(dm[1]) || lastDate;
      const amounts = line.match(amtRe);
      if (!amounts) continue;
      const raw = amounts[amounts.length - 1];
      const amount = U.parseLooseAmount(raw);
      if (!amount || Math.abs(amount) < 0.005) continue;
      const date = (dm && U.parseLooseDate(dm[1])) || lastDate;
      if (!date) continue;
      let merchant = line
        .replace(dateRe, "").replace(amtRe, "")
        .replace(/[|•·:*_#]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
      const neg = /-|dr\b|debit|paid|payment|purchase/i.test(line) || amount < 0;
      out.push(makeCandidate({
        date, amount: Math.abs(amount), sign: neg ? -1 : /cr\b|credit|received|deposit|refund/i.test(line) ? 1 : -1,
        merchant, source: filename, confBase: 55,
      }));
    }
    return out;
  }

  function makeCandidate({ date, amount, sign, merchant, source, confBase }) {
    const rec = recognize(merchant, sign);
    const dup = isDuplicate({ date, amount, merchant });
    return {
      id: U.uid(),
      include: !dup,
      date, amount: U.round2(amount),
      merchant: merchant || "",
      type: rec.type, categoryId: rec.categoryId, sub: rec.sub,
      conf: Math.min(98, Math.round((confBase + rec.conf) / 2) + (merchant ? 6 : -10)),
      dup, source,
    };
  }

  /* ---------- lazy libs ---------- */
  function loadScript(src) {
    return new Promise((res, rej) => {
      const sc = document.createElement("script");
      sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error("Failed to load " + src));
      document.head.appendChild(sc);
    });
  }

  async function ocrImage(file, onProgress) {
    if (typeof Tesseract === "undefined") {
      onProgress("Loading OCR engine…");
      await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
    }
    const { data } = await Tesseract.recognize(file, "eng", {
      logger: (m) => {
        if (m.status === "recognizing text") onProgress(`Reading image… ${Math.round(m.progress * 100)}%`);
      },
    });
    return data.text || "";
  }

  async function pdfText(file, onProgress) {
    if (typeof pdfjsLib === "undefined") {
      onProgress("Loading PDF engine…");
      await loadScript("https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js");
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
    }
    const buf = await file.arrayBuffer();
    const doc = await pdfjsLib.getDocument({ data: buf }).promise;
    let text = "";
    for (let p = 1; p <= Math.min(doc.numPages, 20); p++) {
      onProgress(`Reading PDF page ${p}/${doc.numPages}…`);
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      // group items into lines by y position
      const lines = new Map();
      for (const it of tc.items) {
        const y = Math.round(it.transform[5]);
        lines.set(y, (lines.get(y) || "") + " " + it.str);
      }
      text += [...lines.entries()].sort((a, b) => b[0] - a[0]).map((e) => e[1]).join("\n") + "\n";
    }
    return text;
  }

  /* ---------- file intake ---------- */
  async function handleFiles(files, el) {
    if (busy) return;
    busy = true;
    const status = el.querySelector("#imp-status");
    const setStatus = (msg) => { if (status) { status.textContent = msg; status.classList.remove("hidden"); } };
    let added = 0;
    try {
      for (const f of files) {
        const name = f.name.toLowerCase();
        setStatus(`Processing ${f.name}…`);
        let found = [];
        if (name.endsWith(".csv") || name.endsWith(".txt") || f.type === "text/csv" || f.type === "text/plain") {
          found = candidatesFromCSV(await U.readFile(f), f.name);
          if (!found.length) found = candidatesFromText(await U.readFile(f), f.name);
        } else if (name.endsWith(".xls") || name.endsWith(".xlsx")) {
          // try tab/comma text inside; true xlsx needs export-to-CSV
          const txt = await U.readFile(f);
          found = candidatesFromCSV(txt.replace(/\t/g, ","), f.name);
          if (!found.length) {
            PF.ui.toast("📊 For Excel files, please “Save as CSV” first — parsed nothing readable.", { duration: 5000 });
          }
        } else if (f.type === "application/pdf" || name.endsWith(".pdf")) {
          try {
            found = candidatesFromText(await pdfText(f, setStatus), f.name);
          } catch (err) {
            console.error(err);
            PF.ui.toast("⚠️ PDF engine unavailable (offline?). Try a screenshot or CSV instead.", { duration: 5000 });
          }
        } else if (f.type.startsWith("image/")) {
          try {
            found = candidatesFromText(await ocrImage(f, setStatus), f.name);
            if (!found.length) PF.ui.toast(`🔍 No transactions recognized in ${f.name}`);
          } catch (err) {
            console.error(err);
            PF.ui.toast("⚠️ OCR engine unavailable (offline?). OCR needs one online load to cache.", { duration: 5000 });
          }
        } else {
          PF.ui.toast(`🤔 Unsupported file type: ${f.name}`);
        }
        candidates.push(...found);
        added += found.length;
      }
    } finally {
      busy = false;
      setStatus("");
      status && status.classList.add("hidden");
      if (added) PF.ui.toast(`✨ Extracted ${added} candidate transaction${added === 1 ? "" : "s"} — review below`);
      rerender();
    }
  }

  /* ---------- render ---------- */
  function render(el) {
    const s = PF.store.get();
    const dupCount = candidates.filter((c) => c.dup).length;
    const selCount = candidates.filter((c) => c.include).length;

    el.innerHTML = `
      <div class="section-gap">
        <div class="grid grid-2">
          <div class="card">
            <div class="card-header"><span class="card-title">📥 Smart Import Center</span></div>
            <div class="dropzone" id="imp-drop" tabindex="0" role="button" aria-label="Import files">
              <div class="dz-emoji">🪄</div>
              <div style="font-weight:650;color:var(--text-2)">Drop files here or click to browse</div>
              <div style="font-size:12.5px;margin-top:6px">Bank & credit-card statements · GCash · Maya · Etsy payouts · PayPal ·
                receipts · invoices · screenshots · CSV · Excel · PDF · images (OCR)</div>
              <div id="imp-status" class="badge badge-accent hidden" style="margin-top:12px"></div>
            </div>
            <input type="file" id="imp-file" multiple class="hidden"
              accept=".csv,.txt,.xls,.xlsx,.pdf,image/*">
            <div style="margin-top:12px" class="flex" >
              <button class="btn btn-ghost btn-sm" id="imp-paste">📋 Paste text instead</button>
              <span class="muted" style="font-size:12px">OCR runs locally via Tesseract.js — nothing leaves your device.</span>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">🗂️ Import history</span></div>
            ${s.imports.length ? s.imports.slice(0, 6).map((im) => `
              <div class="list-row">
                <div class="tx-icon" style="background:var(--accent-soft)">📄</div>
                <div class="lr-main">
                  <div class="lr-title truncate">${U.esc(im.source)}</div>
                  <div class="lr-sub">${U.fmtAgo(im.ts)} · ${im.count} transactions · ${U.money(im.total)}</div>
                </div>
                <button class="btn btn-ghost btn-sm" data-undo-import="${im.id}">Undo</button>
              </div>`).join("")
            : PF.ui.empty("🌱", "No imports yet", "Your import history will appear here — every import can be undone.")}
          </div>
        </div>

        ${candidates.length ? `
        <div class="card">
          <div class="card-header" style="flex-wrap:wrap;gap:10px">
            <span class="card-title">🔎 Review before importing — ${candidates.length} found
              ${dupCount ? `<span class="badge badge-warning">${dupCount} possible duplicate${dupCount === 1 ? "" : "s"}</span>` : ""}
            </span>
            <div class="flex" style="flex-wrap:wrap">
              <button class="btn btn-ghost btn-sm" id="rev-all">Select all</button>
              <button class="btn btn-ghost btn-sm" id="rev-none">None</button>
              <button class="btn btn-ghost btn-sm" id="rev-nodup">Skip duplicates</button>
              <button class="btn btn-ghost btn-sm" id="rev-bulkcat">Set category…</button>
              <button class="btn btn-danger btn-sm" id="rev-clear">Discard all</button>
              <button class="btn btn-primary btn-sm" id="rev-import" ${selCount ? "" : "disabled"}>Import ${selCount} ✓</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr>
                <th style="width:34px"></th><th>Date</th><th>Merchant</th><th>Type</th>
                <th>Category</th><th class="num">Amount</th><th>Confidence</th><th></th>
              </tr></thead>
              <tbody>
                ${candidates.map((c) => `
                  <tr style="${c.dup ? "opacity:.62" : ""}">
                    <td><input type="checkbox" data-inc="${c.id}" ${c.include ? "checked" : ""}></td>
                    <td><input type="date" class="input" style="padding:5px 8px;font-size:12.5px;width:140px" data-f="date" data-id="${c.id}" value="${c.date}"></td>
                    <td><input class="input" style="padding:5px 8px;font-size:12.5px;min-width:140px" data-f="merchant" data-id="${c.id}" value="${U.escAttr(c.merchant)}">
                      ${c.dup ? `<div class="badge badge-warning" style="margin-top:4px">possible duplicate</div>` : ""}</td>
                    <td><select class="input" style="padding:5px 8px;font-size:12.5px" data-f="type" data-id="${c.id}">
                      ${Object.entries(PF.store.TX_TYPES).map(([k, v]) =>
                        `<option value="${k}" ${c.type === k ? "selected" : ""}>${v.label}</option>`).join("")}</select></td>
                    <td><select class="input" style="padding:5px 8px;font-size:12.5px" data-f="categoryId" data-id="${c.id}">
                      ${PF.ui.categoryOptions(c.categoryId)}</select></td>
                    <td><input type="number" step="0.01" class="input num" style="padding:5px 8px;font-size:12.5px;width:110px;text-align:right"
                      data-f="amount" data-id="${c.id}" value="${c.amount}"></td>
                    <td><span class="conf ${c.conf >= 75 ? "hi" : c.conf >= 50 ? "mid" : "lo"}">${c.conf}%</span></td>
                    <td><button class="icon-btn" data-rm="${c.id}" title="Remove">✕</button></td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>` : ""}
      </div>`;

    bind(el);
  }

  function bind(el) {
    const drop = el.querySelector("#imp-drop");
    const fileInput = el.querySelector("#imp-file");
    drop.addEventListener("click", () => fileInput.click());
    drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") fileInput.click(); });
    fileInput.addEventListener("change", () => { handleFiles([...fileInput.files], el); fileInput.value = ""; });
    ["dragover", "dragenter"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => handleFiles([...e.dataTransfer.files], el));

    el.querySelector("#imp-paste").addEventListener("click", () => {
      PF.ui.modal({
        title: "Paste statement text",
        body: `<div class="field"><label>Paste rows or receipt text — dates and amounts will be detected</label>
          <textarea class="input" id="pt-text" style="min-height:180px" placeholder="03/12/2026  STARBUCKS BGC  -185.00\n03/13/2026  GCASH TRANSFER  -500.00"></textarea></div>`,
        footer: `<button class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary" id="pt-go">Extract</button>`,
        onOpen: (m, close) => {
          m.querySelector("#pt-go").addEventListener("click", () => {
            const txt = m.querySelector("#pt-text").value;
            let found = candidatesFromCSV(txt, "pasted text");
            if (!found.length) found = candidatesFromText(txt, "pasted text");
            candidates.push(...found);
            close();
            PF.ui.toast(found.length ? `✨ Extracted ${found.length} candidates` : "Nothing recognized — check the format");
            rerender();
          });
        },
      });
    });

    el.addEventListener("change", (e) => {
      const inc = e.target.closest("[data-inc]");
      if (inc) {
        const c = candidates.find((x) => x.id === inc.dataset.inc);
        if (c) c.include = inc.checked;
        const btn = el.querySelector("#rev-import");
        const n = candidates.filter((x) => x.include).length;
        if (btn) { btn.disabled = !n; btn.textContent = `Import ${n} ✓`; }
        return;
      }
      const f = e.target.closest("[data-f]");
      if (f) {
        const c = candidates.find((x) => x.id === f.dataset.id);
        if (c) c[f.dataset.f] = f.dataset.f === "amount" ? U.round2(parseFloat(f.value) || 0) : f.value;
      }
    });

    el.addEventListener("click", async (e) => {
      if (e.target.closest("#rev-all"))  { candidates.forEach((c) => (c.include = true));  rerender(); return; }
      if (e.target.closest("#rev-none")) { candidates.forEach((c) => (c.include = false)); rerender(); return; }
      if (e.target.closest("#rev-nodup")){ candidates.forEach((c) => (c.include = !c.dup)); rerender(); return; }
      if (e.target.closest("#rev-clear")) {
        const ok = await PF.ui.confirm("Discard all candidates?", "This clears the review queue (nothing was imported yet).", { danger: true, okLabel: "Discard" });
        if (ok) { candidates = []; rerender(); }
        return;
      }
      const rm = e.target.closest("[data-rm]");
      if (rm) { candidates = candidates.filter((c) => c.id !== rm.dataset.rm); rerender(); return; }
      if (e.target.closest("#rev-bulkcat")) { bulkCat(); return; }
      if (e.target.closest("#rev-import")) { doImport(); return; }
      const undoImp = e.target.closest("[data-undo-import]");
      if (undoImp) {
        const id = undoImp.dataset.undoImport;
        PF.store.commit("Undo import", (s) => {
          const im = s.imports.find((x) => x.id === id);
          if (!im) return;
          s.transactions = s.transactions.filter((t) => t.importId !== id);
          s.imports = s.imports.filter((x) => x.id !== id);
        });
        PF.ui.toast("↩️ Import removed");
      }
    });
  }

  function bulkCat() {
    PF.ui.modal({
      title: "Set category for included rows",
      size: "narrow",
      body: `<div class="field"><label>Category</label><select class="input" id="bk-cat">${PF.ui.categoryOptions()}</select></div>`,
      footer: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" id="bk-ok">Apply</button>`,
      onOpen: (m, close) => {
        m.querySelector("#bk-ok").addEventListener("click", () => {
          const cat = m.querySelector("#bk-cat").value;
          candidates.forEach((c) => { if (c.include) c.categoryId = cat; });
          close(); rerender();
        });
      },
    });
  }

  function doImport() {
    const chosen = candidates.filter((c) => c.include);
    if (!chosen.length) return;
    const importId = U.uid();
    const sources = [...new Set(chosen.map((c) => c.source))].join(", ");
    PF.store.commit(`Import ${chosen.length} transactions`, (s) => {
      for (const c of chosen) {
        s.transactions.push({
          id: U.uid(), importId,
          type: c.type, amount: c.amount, date: c.date, time: "",
          categoryId: c.categoryId, sub: c.sub || "",
          merchant: c.merchant, notes: `Imported from ${c.source}`,
          tags: ["imported"], method: "Other", status: "cleared",
          color: "", recurring: "", favorite: false, location: "",
        });
      }
      s.imports.unshift({
        id: importId, ts: Date.now(), source: sources,
        count: chosen.length, total: U.round2(U.sum(chosen, (c) => c.amount)),
      });
      if (s.imports.length > 40) s.imports.length = 40;
    });
    candidates = candidates.filter((c) => !c.include);
    PF.ui.toast(`🎉 Imported ${chosen.length} transactions`, { action: { label: "Undo", fn: () => PF.undo.undo() } });
    rerender();
  }

  function rerender() {
    const page = document.getElementById("page");
    if (PF.router.current() === "import") render(page);
  }

  PF.pages.import = { title: "Smart Import", icon: "📥", render };
})(window.PF);
