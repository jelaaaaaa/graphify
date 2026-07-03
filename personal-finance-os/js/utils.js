/* ============================================================
   utils.js — shared helpers (formatting, dates, DOM, misc)
   Everything hangs off the global `PF` namespace so the app
   runs from file:// with no build step.
   ============================================================ */
window.PF = window.PF || {};

(function (PF) {
  "use strict";

  const U = {};

  /* ---------- ids ---------- */
  U.uid = () =>
    Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

  /* ---------- escaping ---------- */
  U.esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  U.escAttr = U.esc;

  /* ---------- money ---------- */
  U.CURRENCIES = {
    PHP: { symbol: "₱", name: "Philippine Peso" },
    USD: { symbol: "$", name: "US Dollar" },
    EUR: { symbol: "€", name: "Euro" },
    GBP: { symbol: "£", name: "British Pound" },
    JPY: { symbol: "¥", name: "Japanese Yen" },
    KRW: { symbol: "₩", name: "Korean Won" },
    SGD: { symbol: "S$", name: "Singapore Dollar" },
    AUD: { symbol: "A$", name: "Australian Dollar" },
    CAD: { symbol: "C$", name: "Canadian Dollar" },
    INR: { symbol: "₹", name: "Indian Rupee" },
  };

  U.currencySymbol = () => {
    const code = PF.store ? PF.store.get().settings.currency : "PHP";
    return (U.CURRENCIES[code] || U.CURRENCIES.PHP).symbol;
  };

  /** Format a number as money, e.g. ₱12,345.67 */
  U.money = (n, opts = {}) => {
    const sym = opts.symbol ?? U.currencySymbol();
    const v = Number(n) || 0;
    const abs = Math.abs(v);
    const compact = opts.compact && abs >= 100000;
    let body;
    if (compact) {
      body = abs >= 1e6 ? (abs / 1e6).toFixed(2) + "M" : (abs / 1e3).toFixed(1) + "K";
    } else {
      body = abs.toLocaleString(undefined, {
        minimumFractionDigits: opts.decimals ?? 2,
        maximumFractionDigits: opts.decimals ?? 2,
      });
    }
    return (v < 0 ? "−" : "") + sym + body;
  };

  /** Signed money with explicit +/− prefix. */
  U.moneySigned = (n) => {
    const v = Number(n) || 0;
    return (v >= 0 ? "+" : "−") + U.money(Math.abs(v));
  };

  U.pct = (n, d = 0) => (Number(n) || 0).toFixed(d) + "%";

  U.clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  U.sum = (arr, fn) => arr.reduce((a, x) => a + (fn ? fn(x) : x), 0);
  U.round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

  /* ---------- dates (all date-only keys are "YYYY-MM-DD" local) ---------- */
  U.pad = (n) => String(n).padStart(2, "0");

  /** Local date -> "YYYY-MM-DD" */
  U.toKey = (d) =>
    `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}`;

  /** "YYYY-MM-DD" -> local Date at midnight */
  U.fromKey = (key) => {
    const [y, m, d] = String(key).slice(0, 10).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  };

  U.todayKey = () => U.toKey(new Date());

  U.addDays = (d, n) => {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  };
  U.addMonths = (d, n) => {
    const x = new Date(d);
    x.setMonth(x.getMonth() + n);
    return x;
  };
  U.startOfWeek = (d, firstDay = 1) => {
    const x = new Date(d);
    const diff = (x.getDay() - firstDay + 7) % 7;
    x.setDate(x.getDate() - diff);
    x.setHours(0, 0, 0, 0);
    return x;
  };
  U.startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
  U.endOfMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
  U.daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();

  U.MONTHS = ["January","February","March","April","May","June","July",
              "August","September","October","November","December"];
  U.MONTHS_S = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  U.DOW_S = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

  /** Human date, e.g. "Mar 4, 2026" */
  U.fmtDate = (key) => {
    if (!key) return "—";
    const d = U.fromKey(key);
    return `${U.MONTHS_S[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  };
  /** Short date, e.g. "Mar 4" */
  U.fmtDateShort = (key) => {
    if (!key) return "—";
    const d = U.fromKey(key);
    return `${U.MONTHS_S[d.getMonth()]} ${d.getDate()}`;
  };
  U.fmtTime = (t) => {
    if (!t) return "";
    const [h, m] = t.split(":").map(Number);
    const ap = h >= 12 ? "PM" : "AM";
    return `${((h + 11) % 12) + 1}:${U.pad(m)} ${ap}`;
  };
  /** Relative label: Today / Yesterday / date */
  U.fmtRelative = (key) => {
    const today = U.todayKey();
    if (key === today) return "Today";
    if (key === U.toKey(U.addDays(new Date(), -1))) return "Yesterday";
    return U.fmtDate(key);
  };
  U.fmtAgo = (ts) => {
    const s = Math.floor((Date.now() - ts) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    return Math.floor(s / 86400) + "d ago";
  };
  U.nowTime = () => {
    const d = new Date();
    return `${U.pad(d.getHours())}:${U.pad(d.getMinutes())}`;
  };
  /** Days between two "YYYY-MM-DD" keys (b - a). */
  U.daysBetween = (a, b) =>
    Math.round((U.fromKey(b) - U.fromKey(a)) / 86400000);

  /* ---------- DOM ---------- */
  U.el = (sel, root = document) => root.querySelector(sel);
  U.els = (sel, root = document) => [...root.querySelectorAll(sel)];

  /** Build an element from an HTML string. */
  U.h = (html) => {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };

  U.on = (root, event, sel, fn) => {
    root.addEventListener(event, (e) => {
      const target = e.target.closest(sel);
      if (target && root.contains(target)) fn(e, target);
    });
  };

  U.debounce = (fn, ms = 200) => {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    };
  };

  /** Animated count-up for a money value inside `el`. */
  U.countUp = (el, to, { duration = 650, fmt = U.money } = {}) => {
    if (document.documentElement.dataset.anim === "off") {
      el.textContent = fmt(to);
      return;
    }
    const start = performance.now();
    const from = 0;
    const step = (now) => {
      const p = U.clamp((now - start) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(from + (to - from) * eased);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  /* ---------- CSV ---------- */
  /** Minimal RFC-4180-ish CSV parser (handles quotes, commas, newlines). */
  U.parseCSV = (text) => {
    const rows = [];
    let row = [], cell = "", inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else inQ = false;
        } else cell += c;
      } else if (c === '"') inQ = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        if (row.length > 1 || row[0] !== "") rows.push(row);
        row = [];
      } else cell += c;
    }
    row.push(cell);
    if (row.length > 1 || row[0] !== "") rows.push(row);
    return rows;
  };

  U.toCSV = (rows) =>
    rows.map((r) =>
      r.map((c) => {
        const s = String(c ?? "");
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(",")
    ).join("\r\n");

  U.download = (filename, content, mime = "text/plain") => {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  U.readFile = (file, as = "text") =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = rej;
      if (as === "dataurl") r.readAsDataURL(file);
      else r.readAsText(file);
    });

  /** Fuzzy-ish date parsing for imports: supports many common formats. */
  U.parseLooseDate = (s) => {
    if (!s) return null;
    s = String(s).trim();
    // ISO
    let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (m) return `${m[1]}-${U.pad(+m[2])}-${U.pad(+m[3])}`;
    // MM/DD/YYYY or DD/MM/YYYY (assume MM/DD when ambiguous, flip if month>12)
    m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
    if (m) {
      let [, a, b, y] = m;
      a = +a; b = +b; y = +y;
      if (y < 100) y += 2000;
      let mo = a, da = b;
      if (mo > 12 && da <= 12) [mo, da] = [da, mo];
      if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31)
        return `${y}-${U.pad(mo)}-${U.pad(da)}`;
      return null;
    }
    // "Mar 4, 2026" / "4 March 2026"
    const months = U.MONTHS.map((x) => x.toLowerCase());
    m = s.toLowerCase().match(/([a-z]{3,9})\.?\s+(\d{1,2}),?\s*(\d{4})?/);
    if (m) {
      const mi = months.findIndex((x) => x.startsWith(m[1].slice(0, 3)));
      if (mi >= 0) {
        const y = m[3] ? +m[3] : new Date().getFullYear();
        return `${y}-${U.pad(mi + 1)}-${U.pad(+m[2])}`;
      }
    }
    m = s.toLowerCase().match(/(\d{1,2})\s+([a-z]{3,9})\.?\s*(\d{4})?/);
    if (m) {
      const mi = months.findIndex((x) => x.startsWith(m[2].slice(0, 3)));
      if (mi >= 0) {
        const y = m[3] ? +m[3] : new Date().getFullYear();
        return `${y}-${U.pad(mi + 1)}-${U.pad(+m[1])}`;
      }
    }
    const d = new Date(s);
    return isNaN(d) ? null : U.toKey(d);
  };

  /** Extract a money amount from arbitrary text, e.g. "PHP 1,234.56". */
  U.parseLooseAmount = (s) => {
    if (s == null) return null;
    if (typeof s === "number") return s;
    const m = String(s).replace(/[, ]/g, "").match(/-?\d+(?:\.\d{1,2})?/);
    return m ? parseFloat(m[0]) : null;
  };

  PF.util = U;
})(window.PF);
