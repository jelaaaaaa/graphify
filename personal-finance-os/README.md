# 💎 Aura — Personal Finance OS

A beautiful, offline-first personal finance operating system built entirely with
**HTML, CSS and vanilla JavaScript**. No build step, no backend, no accounts —
open `index.html` in any modern browser and everything persists in
`localStorage`.

## Run it

```bash
# option 1: just open it
open index.html            # macOS
xdg-open index.html        # Linux

# option 2: serve it (recommended for OCR/PDF import)
python3 -m http.server -d personal-finance-os 8080
# → http://localhost:8080
```

On first launch you can **load demo data** (4 months of sample finances) or
start fresh.

## Features

- **Dashboard** — safe-to-spend ring, cash on hand, spent today/week/month/year,
  net worth, assets, savings, investments, card debt, bills due, subscription
  costs, upcoming bills, goal progress, recent activity.
- **Universal date filter** — Today, Yesterday, Last 7 Days, This/Last Week,
  This/Last Month, Q1–Q4, This/Last Year, specific date/month/year, custom
  range, All Time. One control in the topbar drives every page, chart and stat.
- **Transactions** — 8 types (income, expense, transfer, debt payment, savings
  deposit, investment, refund, subscription) with category, subcategory,
  merchant, notes, tags, date, time, payment method, receipt/attachment, color
  label, recurring flag, favorites, status and location. Filtering, sorting,
  bulk edit/delete, duplicate.
- **Smart Import** — CSV / bank & wallet statements (GCash, Maya, Etsy, PayPal),
  receipts and screenshots via **Tesseract.js OCR**, PDF statements via pdf.js,
  paste-anything text extraction. Merchant recognition (learns from your own
  history), automatic category suggestions with confidence scores, duplicate
  detection, manual review with bulk editing before anything is written, and
  full import history with one-click undo.
- **Undo / Redo** — every data change is undoable (Ctrl+Z / Ctrl+Shift+Z),
  with a history timeline, restore-to-point, activity log and confirm-before-delete.
- **Global search** (Ctrl+K) — merchants, categories, amounts, tags, notes,
  bills, subscriptions, goals, cards.
- **Budgets** — monthly & weekly, per category or subcategory, progress bars,
  warnings, 6-month history chart.
- **Credit Card Manager** — multiple cards, utilization, statement/due dates,
  minimum payment, projected payoff, payment history, late-payment warnings.
- **Savings Goals** — images/emoji, priority, target dates, automatic progress
  from savings transactions, ETA estimates, drag to reorder.
- **Bills** — recurring & one-time, upcoming/overdue, calendar view, one-tap
  “mark paid” that records the expense.
- **Subscriptions** — presets (Netflix, Spotify, Canva, ChatGPT, Claude, Adobe…),
  renewal reminders, pause/resume, monthly & annual totals.
- **Analytics** — income vs expenses, cash flow, net worth trajectory, savings
  growth, debt payments, category doughnut, top merchants, spending heatmap,
  subscription costs and a 5-factor financial score.
- **Reports** — any period via the date filter; export CSV, Excel-compatible
  CSV, PDF (via print) and print.
- **Settings** — 4 themes (Cute Feminine 🎀, Luxury Minimalist 🥂, Pastel 🌸,
  Dark 🌙), custom accent color, animations toggle, currency (₱ default, 10
  currencies), week start, categories editor with drag-reorder, backup/restore
  (JSON), CSV export, demo data, full wipe.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `N` | New transaction |
| `Ctrl+K` | Global search |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / Redo |
| `1`–`9` | Jump to page |
| `T` | Cycle theme |
| `?` | Shortcut help |

## Architecture

```
index.html          app shell
css/base.css        reset, design tokens, 4 themes, layout
css/components.css  reusable UI components
js/utils.js         formatting, dates, CSV, DOM helpers   (PF.util)
js/store.js         state + localStorage + pub/sub + derived finance math
js/undo.js          snapshot-based unlimited undo/redo
js/datefilter.js    the universal date filter
js/ui.js            modals, toasts, confirm, rings, drawers
js/charts.js        Chart.js theming glue (CVD-validated palettes)
js/search.js        global search overlay
js/pages/*.js       one module per page, registered in PF.pages
js/app.js           hash router, nav, themes, FAB, shortcuts
vendor/             Chart.js + SortableJS (vendored, offline)
```

Modules are classic scripts on a `PF` namespace so the app works from `file://`
with zero tooling. All mutations flow through `PF.store.commit(label, fn)`,
which snapshots state for undo, persists (debounced auto-save), and notifies
subscribers — pages simply re-render from state.

**Note on OCR/PDF import:** Tesseract.js and pdf.js are lazy-loaded from a CDN
the first time you import an image/PDF (they're ~15MB with language data, so
they aren't vendored). Every other feature is fully offline.
