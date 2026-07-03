/* ============================================================
   store.js — application state, localStorage persistence,
   pub/sub, and derived financial computations.

   All mutations go through store.commit(label, fn) so that the
   undo system can snapshot before/after automatically.
   ============================================================ */
(function (PF) {
  "use strict";
  const U = PF.util;
  const LS_KEY = "aura.finance.v1";

  /* ---------- transaction type registry ---------- */
  // flow: +1 adds cash, -1 removes cash, 0 neutral (transfer)
  const TX_TYPES = {
    income:       { label: "Income",          emoji: "💰", flow: +1 },
    expense:      { label: "Expense",         emoji: "🛍️", flow: -1 },
    transfer:     { label: "Transfer",        emoji: "🔁", flow: 0  },
    debt:         { label: "Debt Payment",    emoji: "💳", flow: -1 },
    savings:      { label: "Savings Deposit", emoji: "🏦", flow: -1 },
    investment:   { label: "Investment",      emoji: "📈", flow: -1 },
    refund:       { label: "Refund",          emoji: "↩️", flow: +1 },
    subscription: { label: "Subscription",    emoji: "🔄", flow: -1 },
  };
  // types that count as "spending" for budgets/analytics
  const SPEND_TYPES = ["expense", "subscription", "debt"];

  const PAYMENT_METHODS = ["Cash", "GCash", "Maya", "Bank Transfer",
    "Credit Card", "Debit Card", "PayPal", "Other"];

  const TX_STATUSES = ["cleared", "pending", "scheduled"];

  const COLOR_LABELS = ["", "#e34948", "#eda100", "#1baf7a", "#2a78d6", "#4a3aa7", "#e87ba4"];

  /* ---------- default categories ---------- */
  const DEFAULT_CATEGORIES = [
    { id: "food",      name: "Food & Dining",  icon: "🍜", color: "#eb6834", type: "expense",
      subs: ["Groceries", "Restaurants", "Coffee", "Delivery", "Snacks"] },
    { id: "transport", name: "Transportation", icon: "🚗", color: "#2a78d6", type: "expense",
      subs: ["Fuel", "Ride-hailing", "Public Transit", "Parking", "Maintenance"] },
    { id: "shopping",  name: "Shopping",       icon: "🛍️", color: "#e87ba4", type: "expense",
      subs: ["Clothing", "Beauty", "Electronics", "Home", "Gifts"] },
    { id: "bills",     name: "Bills & Utilities", icon: "🧾", color: "#eda100", type: "expense",
      subs: ["Electricity", "Water", "Internet", "Phone", "Rent"] },
    { id: "health",    name: "Health",         icon: "💊", color: "#1baf7a", type: "expense",
      subs: ["Pharmacy", "Doctor", "Fitness", "Insurance"] },
    { id: "fun",       name: "Entertainment",  icon: "🎬", color: "#4a3aa7", type: "expense",
      subs: ["Streaming", "Games", "Movies", "Hobbies", "Travel"] },
    { id: "education", name: "Education",      icon: "📚", color: "#008300", type: "expense",
      subs: ["Courses", "Books", "Supplies"] },
    { id: "pets",      name: "Pets",           icon: "🐾", color: "#9a7b4f", type: "expense",
      subs: ["Food", "Vet", "Toys"] },
    { id: "other",     name: "Other",          icon: "✨", color: "#8b877e", type: "expense", subs: [] },
    { id: "salary",    name: "Salary",         icon: "💼", color: "#1baf7a", type: "income",
      subs: ["Base Pay", "Bonus", "13th Month"] },
    { id: "business",  name: "Business",       icon: "🏪", color: "#2a78d6", type: "income",
      subs: ["Etsy", "Freelance", "Sales"] },
    { id: "gifts-in",  name: "Gifts Received", icon: "🎁", color: "#e87ba4", type: "income", subs: [] },
    { id: "interest",  name: "Interest & Dividends", icon: "🏦", color: "#4a3aa7", type: "income", subs: [] },
  ];

  const SUB_PRESETS = [
    { name: "Netflix",  icon: "🎬", amount: 549,  cycle: "monthly" },
    { name: "Spotify",  icon: "🎧", amount: 149,  cycle: "monthly" },
    { name: "Canva",    icon: "🎨", amount: 549,  cycle: "monthly" },
    { name: "ChatGPT",  icon: "🤖", amount: 1150, cycle: "monthly" },
    { name: "Claude",   icon: "✨", amount: 1150, cycle: "monthly" },
    { name: "Adobe",    icon: "🖌️", amount: 1690, cycle: "monthly" },
    { name: "YouTube Premium", icon: "▶️", amount: 239, cycle: "monthly" },
    { name: "iCloud",   icon: "☁️", amount: 49,   cycle: "monthly" },
  ];

  /* ---------- initial state ---------- */
  const defaultState = () => ({
    version: 1,
    settings: {
      currency: "PHP",
      theme: "luxe",
      accent: "",            // custom accent hex ("" = theme default)
      animations: true,
      firstDayOfWeek: 1,     // Monday
      confirmDelete: true,
      startingBalance: 0,
      onboarded: false,
    },
    ui: { dateFilter: { preset: "this-month" } },
    categories: DEFAULT_CATEGORIES,
    paymentMethods: PAYMENT_METHODS,
    transactions: [],   // see docs in transactions page
    budgets: [],        // {id, period: monthly|weekly, categoryId, sub, amount}
    cards: [],          // credit cards
    goals: [],          // savings goals
    bills: [],          // {id, name, amount, due, freq, categoryId, icon, payments:[{date,txId}]}
    subscriptions: [],  // {id, name, icon, amount, cycle, nextDate, active, color}
    imports: [],        // import history entries
    activity: [],       // recent activity log (capped)
  });

  /* ---------- persistence ---------- */
  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      // merge with defaults so new keys survive upgrades
      const base = defaultState();
      return {
        ...base,
        ...parsed,
        settings: { ...base.settings, ...(parsed.settings || {}) },
        ui: { ...base.ui, ...(parsed.ui || {}) },
      };
    } catch (e) {
      console.error("Failed to load state, starting fresh:", e);
      return defaultState();
    }
  }

  const persist = U.debounce(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch (e) {
      console.error("localStorage save failed:", e);
      if (PF.ui) PF.ui.toast("⚠️ Storage full — data not saved. Remove large attachments.", { type: "warn" });
    }
  }, 120);

  /* ---------- pub/sub ---------- */
  const listeners = new Set();
  function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  function emit(meta) { listeners.forEach((fn) => { try { fn(state, meta); } catch (e) { console.error(e); } }); }

  /* ---------- mutation API ---------- */
  /**
   * Apply a mutation with undo support.
   * @param {string} label human label for history ("Add transaction")
   * @param {(s:object)=>void} fn mutator, receives live state
   * @param {object} opts {silent: skip undo stack (e.g. UI prefs)}
   */
  function commit(label, fn, opts = {}) {
    const before = opts.silent ? null : snapshotData();
    fn(state);
    if (!opts.silent) {
      logActivity(label);
      PF.undo.push({ label, before, after: snapshotData() });
    }
    persist();
    emit({ label });
  }

  /** Snapshot only undoable data (not settings/ui prefs). */
  const UNDOABLE = ["transactions", "budgets", "cards", "goals", "bills",
                    "subscriptions", "categories", "imports"];
  function snapshotData() {
    const snap = {};
    for (const k of UNDOABLE) snap[k] = JSON.stringify(state[k]);
    return snap;
  }
  function restoreSnapshot(snap) {
    for (const k of UNDOABLE) if (snap[k] != null) state[k] = JSON.parse(snap[k]);
    persist();
    emit({ label: "restore" });
  }

  function logActivity(label) {
    state.activity.unshift({ id: U.uid(), ts: Date.now(), label });
    if (state.activity.length > 300) state.activity.length = 300;
  }

  /* ---------- lookups ---------- */
  function category(id) {
    return state.categories.find((c) => c.id === id) ||
      { id: "other", name: "Other", icon: "✨", color: "#8b877e", type: "expense", subs: [] };
  }

  /* ---------- derived: transactions in range ---------- */
  /** All transactions with date key within [start,end] (keys or null = open). */
  function txInRange(range) {
    const { start, end } = range || {};
    return state.transactions.filter((t) => {
      if (start && t.date < start) return false;
      if (end && t.date > end) return false;
      return true;
    });
  }

  /** Aggregate totals for a set of transactions. */
  function totals(txs) {
    const t = { income: 0, expense: 0, savings: 0, investment: 0, debt: 0,
                refund: 0, subscription: 0, transfer: 0, net: 0, spending: 0 };
    for (const x of txs) {
      const a = Number(x.amount) || 0;
      if (t[x.type] !== undefined) t[x.type] += a;
      const flow = (TX_TYPES[x.type] || {}).flow || 0;
      t.net += flow * a;
      if (SPEND_TYPES.includes(x.type)) t.spending += a;
    }
    t.income += t.refund;
    return t;
  }

  /** Cash on hand: starting balance + net flow across ALL time. */
  function cashAvailable() {
    return U.round2(state.settings.startingBalance + totals(state.transactions).net);
  }

  function totalSaved()    { return U.sum(state.transactions.filter(t => t.type === "savings"),    t => t.amount); }
  function totalInvested() { return U.sum(state.transactions.filter(t => t.type === "investment"), t => t.amount); }
  function totalCardDebt() { return U.sum(state.cards, (c) => Number(c.balance) || 0); }
  function netWorth() {
    return U.round2(cashAvailable() + totalSaved() + totalInvested() - totalCardDebt());
  }

  /** Amount saved toward a specific goal. */
  function goalSaved(goalId) {
    return U.sum(state.transactions.filter(t => t.type === "savings" && t.goalId === goalId),
      t => t.amount);
  }

  /* ---------- bills helpers ---------- */
  /** Next unpaid due date occurrences for a bill within horizon days. */
  function billOccurrences(bill, fromKey, toKey) {
    const out = [];
    const paid = new Set((bill.payments || []).map((p) => p.due));
    let d = U.fromKey(bill.due);
    const to = U.fromKey(toKey);
    const from = U.fromKey(fromKey);
    let guard = 0;
    while (d <= to && guard++ < 400) {
      const key = U.toKey(d);
      if (d >= from || (!paid.has(key) && d < from)) {
        out.push({ date: key, paid: paid.has(key) });
      }
      if (bill.freq === "once") break;
      if (bill.freq === "weekly") d = U.addDays(d, 7);
      else if (bill.freq === "biweekly") d = U.addDays(d, 14);
      else if (bill.freq === "yearly") d = U.addMonths(d, 12);
      else if (bill.freq === "quarterly") d = U.addMonths(d, 3);
      else d = U.addMonths(d, 1); // monthly default
    }
    return out;
  }

  /** Upcoming unpaid bills within `days` (including overdue). */
  function upcomingBills(days = 30) {
    const today = U.todayKey();
    const horizon = U.toKey(U.addDays(new Date(), days));
    const out = [];
    for (const b of state.bills) {
      for (const occ of billOccurrences(b, U.toKey(U.addDays(new Date(), -60)), horizon)) {
        if (occ.paid) continue;
        out.push({
          bill: b, date: occ.date,
          overdue: occ.date < today,
          daysUntil: U.daysBetween(today, occ.date),
        });
      }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  /* ---------- subscriptions ---------- */
  function subMonthlyCost(s) {
    const a = Number(s.amount) || 0;
    if (s.cycle === "yearly") return a / 12;
    if (s.cycle === "weekly") return (a * 52) / 12;
    return a;
  }
  function subsMonthlyTotal() {
    return U.sum(state.subscriptions.filter((s) => s.active !== false), subMonthlyCost);
  }

  /** Safe-to-spend: cash − unpaid bills 30d − subs renewing 30d − remaining monthly budget commitments. */
  function safeToSpend() {
    const cash = cashAvailable();
    const billsDue = U.sum(upcomingBills(30), (u) => Number(u.bill.amount) || 0);
    const horizon = U.toKey(U.addDays(new Date(), 30));
    const subsDue = U.sum(
      state.subscriptions.filter((s) => s.active !== false && s.nextDate && s.nextDate <= horizon),
      (s) => Number(s.amount) || 0
    );
    return U.round2(cash - billsDue - subsDue);
  }

  /* ---------- budgets ---------- */
  /** Spent amount for a budget within the current period (this month / this week). */
  function budgetProgress(budget, refDate = new Date()) {
    let start, end;
    if (budget.period === "weekly") {
      start = U.startOfWeek(refDate, state.settings.firstDayOfWeek);
      end = U.addDays(start, 6);
    } else {
      start = U.startOfMonth(refDate);
      end = U.endOfMonth(refDate);
    }
    const sKey = U.toKey(start), eKey = U.toKey(end);
    const spent = U.sum(
      state.transactions.filter((t) =>
        SPEND_TYPES.includes(t.type) &&
        t.date >= sKey && t.date <= eKey &&
        (!budget.categoryId || t.categoryId === budget.categoryId) &&
        (!budget.sub || t.sub === budget.sub)
      ),
      (t) => t.amount
    );
    return { spent, start: sKey, end: eKey, ratio: budget.amount > 0 ? spent / budget.amount : 0 };
  }

  /* ---------- demo data ---------- */
  function seedDemo() {
    const rnd = (a, b) => Math.round(a + Math.random() * (b - a));
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const today = new Date();
    const txs = [];
    const merchants = {
      food: ["Jollibee", "Starbucks", "GrabFood", "SM Supermarket", "Mercury Cafe", "7-Eleven"],
      transport: ["Grab", "Shell", "Angkas", "Beep Card"],
      shopping: ["Shopee", "Lazada", "Uniqlo", "Watsons", "IKEA"],
      bills: ["Meralco", "Maynilad", "PLDT", "Globe"],
      health: ["Mercury Drug", "Anytime Fitness"],
      fun: ["Cinema 76", "Steam", "Klook"],
    };
    // 4 months of history
    for (let d = 120; d >= 0; d--) {
      const day = U.addDays(today, -d);
      const key = U.toKey(day);
      // salary on 15th & 30th
      if (day.getDate() === 15 || day.getDate() === 30) {
        txs.push({ id: U.uid(), type: "income", amount: 32500, date: key, time: "09:00",
          categoryId: "salary", sub: "Base Pay", merchant: "Acme Studio",
          method: "Bank Transfer", status: "cleared", tags: [], notes: "" });
      }
      // etsy payout weekly-ish
      if (day.getDay() === 5 && Math.random() < 0.75) {
        txs.push({ id: U.uid(), type: "income", amount: rnd(1800, 6200), date: key, time: "18:00",
          categoryId: "business", sub: "Etsy", merchant: "Etsy Payout",
          method: "PayPal", status: "cleared", tags: ["side-hustle"], notes: "" });
      }
      // daily expenses
      const n = rnd(0, 3);
      for (let i = 0; i < n; i++) {
        const catId = pick(["food", "food", "transport", "shopping", "fun", "health"]);
        const cat = category(catId);
        txs.push({
          id: U.uid(), type: "expense",
          amount: catId === "food" ? rnd(80, 850) : catId === "transport" ? rnd(50, 400) : rnd(150, 2800),
          date: key, time: `${U.pad(rnd(8, 21))}:${U.pad(rnd(0, 59))}`,
          categoryId: catId, sub: pick(cat.subs) || "",
          merchant: pick(merchants[catId] || ["Store"]),
          method: pick(["Cash", "GCash", "Credit Card", "Maya"]),
          status: "cleared", tags: [], notes: "",
        });
      }
      // monthly bills on the 5th
      if (day.getDate() === 5) {
        txs.push({ id: U.uid(), type: "expense", amount: rnd(2400, 3800), date: key, time: "10:00",
          categoryId: "bills", sub: "Electricity", merchant: "Meralco",
          method: "GCash", status: "cleared", tags: ["bill"], notes: "" });
        txs.push({ id: U.uid(), type: "expense", amount: 1699, date: key, time: "10:05",
          categoryId: "bills", sub: "Internet", merchant: "PLDT",
          method: "GCash", status: "cleared", tags: ["bill"], notes: "" });
      }
      // savings on payday
      if (day.getDate() === 16) {
        txs.push({ id: U.uid(), type: "savings", amount: 5000, date: key, time: "09:30",
          categoryId: "other", merchant: "BPI Savings", goalId: "g-emergency",
          method: "Bank Transfer", status: "cleared", tags: [], notes: "Auto-save" });
        txs.push({ id: U.uid(), type: "savings", amount: 2500, date: key, time: "09:31",
          categoryId: "other", merchant: "BPI Savings", goalId: "g-japan",
          method: "Bank Transfer", status: "cleared", tags: [], notes: "" });
      }
      if (day.getDate() === 17 && Math.random() < 0.9) {
        txs.push({ id: U.uid(), type: "investment", amount: 3000, date: key, time: "10:00",
          categoryId: "other", merchant: "COL Financial",
          method: "Bank Transfer", status: "cleared", tags: ["index-fund"], notes: "" });
      }
      // card payment on 3rd
      if (day.getDate() === 3) {
        txs.push({ id: U.uid(), type: "debt", amount: rnd(4000, 9000), date: key, time: "11:00",
          categoryId: "other", merchant: "BDO Credit Card", cardId: "c-bdo",
          method: "Bank Transfer", status: "cleared", tags: [], notes: "Statement payment" });
      }
    }

    const nm = U.toKey(U.addDays(U.endOfMonth(today), 5));
    state.transactions = txs;
    state.settings.startingBalance = 25000;
    state.cards = [
      { id: "c-bdo", bank: "BDO", name: "Visa Platinum", limit: 120000, balance: 23450,
        statementDay: 25, dueDay: 15, apr: 3.0, minPct: 5, rewards: "1 pt / ₱30", color: "#2b4a8f", last4: "4821" },
      { id: "c-ub", bank: "UnionBank", name: "Rewards Mastercard", limit: 80000, balance: 7120,
        statementDay: 10, dueDay: 28, apr: 3.5, minPct: 5, rewards: "2 pts / ₱30", color: "#c2542e", last4: "9034" },
    ];
    state.goals = [
      { id: "g-emergency", name: "Emergency Fund", emoji: "🛟", target: 120000,
        targetDate: U.toKey(U.addMonths(today, 8)), priority: "high", color: "#1baf7a", image: "" },
      { id: "g-japan", name: "Japan Trip", emoji: "🗾", target: 85000,
        targetDate: U.toKey(U.addMonths(today, 11)), priority: "medium", color: "#e87ba4", image: "" },
      { id: "g-macbook", name: "New MacBook", emoji: "💻", target: 95000,
        targetDate: U.toKey(U.addMonths(today, 14)), priority: "low", color: "#4a3aa7", image: "" },
    ];
    state.bills = [
      { id: U.uid(), name: "Rent", icon: "🏠", amount: 14000, due: U.toKey(new Date(today.getFullYear(), today.getMonth(), 1)), freq: "monthly", categoryId: "bills", payments: [] },
      { id: U.uid(), name: "Electricity", icon: "⚡", amount: 3200, due: U.toKey(new Date(today.getFullYear(), today.getMonth(), 5)), freq: "monthly", categoryId: "bills", payments: [] },
      { id: U.uid(), name: "Internet", icon: "🌐", amount: 1699, due: U.toKey(new Date(today.getFullYear(), today.getMonth(), 5)), freq: "monthly", categoryId: "bills", payments: [] },
      { id: U.uid(), name: "Car Insurance", icon: "🚗", amount: 18500, due: nm, freq: "yearly", categoryId: "bills", payments: [] },
    ];
    state.subscriptions = [
      { id: U.uid(), name: "Netflix", icon: "🎬", amount: 549, cycle: "monthly", nextDate: U.toKey(U.addDays(today, 6)), active: true },
      { id: U.uid(), name: "Spotify", icon: "🎧", amount: 149, cycle: "monthly", nextDate: U.toKey(U.addDays(today, 12)), active: true },
      { id: U.uid(), name: "Claude", icon: "✨", amount: 1150, cycle: "monthly", nextDate: U.toKey(U.addDays(today, 3)), active: true },
      { id: U.uid(), name: "Canva", icon: "🎨", amount: 549, cycle: "monthly", nextDate: U.toKey(U.addDays(today, 20)), active: true },
    ];
    state.budgets = [
      { id: U.uid(), period: "monthly", categoryId: "food", sub: "", amount: 12000 },
      { id: U.uid(), period: "monthly", categoryId: "transport", sub: "", amount: 4500 },
      { id: U.uid(), period: "monthly", categoryId: "shopping", sub: "", amount: 6000 },
      { id: U.uid(), period: "monthly", categoryId: "fun", sub: "", amount: 3500 },
      { id: U.uid(), period: "weekly", categoryId: "food", sub: "Coffee", amount: 600 },
    ];
    state.settings.onboarded = true;
  }

  /* ---------- export/import backup ---------- */
  function exportBackup() {
    return JSON.stringify(state, null, 2);
  }
  function importBackup(json) {
    const parsed = JSON.parse(json); // throws on invalid
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.transactions))
      throw new Error("Not a valid Aura backup file");
    const base = defaultState();
    state = { ...base, ...parsed, settings: { ...base.settings, ...(parsed.settings || {}) } };
    persist();
    emit({ label: "restore-backup" });
  }
  function wipeAll() {
    state = defaultState();
    state.settings.onboarded = true;
    persist();
    emit({ label: "wipe" });
  }

  PF.store = {
    get: () => state,
    subscribe, commit, persist: () => persist(),
    restoreSnapshot,
    category, txInRange, totals,
    cashAvailable, totalSaved, totalInvested, totalCardDebt, netWorth,
    goalSaved, billOccurrences, upcomingBills,
    subMonthlyCost, subsMonthlyTotal, safeToSpend, budgetProgress,
    seedDemo, exportBackup, importBackup, wipeAll,
    TX_TYPES, SPEND_TYPES, TX_STATUSES, COLOR_LABELS, SUB_PRESETS,
  };
})(window.PF);
