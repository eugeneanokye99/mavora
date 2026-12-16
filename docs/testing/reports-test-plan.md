# P9 — Reports & exports test plan

Status: **ready for review**. Nothing in this phase has been type-checked, built
or run by the agent. Run the checks below locally and report anything that fails.

Scope: reports hub, sales report (daily totals, top products, cashier performance,
payment mix), stock report (valuation, low stock, expiry risk, dead stock), financial
summary (revenue/COGS/gross/net profit/expenses/cash movement/receivables), and
permission-gated CSV exports.

No database migration is required in this phase. Ensure the local DB is up to date
and seeded:

```
npx prisma dev
npm run db:generate
npm run db:seed
```

---

## 0. Prerequisites

1. Start the app: `cmd /c npx next dev --port 3000`
2. Test accounts (password `Password123!`):

   | Purpose | Email | Reports | Financial | Export |
   | --- | --- | --- | --- | --- |
   | Full access | `owner@mavora.test` | yes | yes | yes |
   | Manager | `manager@mavora.test` | yes | yes | yes |
   | Accountant | `accountant@mavora.test` | yes | yes | yes |
   | Pharmacist | `pharmacist@mavora.test` | yes | no | no |
   | Cashier | `cashier@mavora.test` | no | no | no |
   | Inventory officer | `inventory@mavora.test` | yes | no | no |

3. Open DevTools → Console for the whole run. **Expected: zero errors and zero
   React/Base UI warnings.**
4. Have some known data in range: seeded completed sales (SAL-2026-*), payments,
   expenses, stock batches, and at least one low-stock/expiring product if present.

---

## A. Access control / navigation

1. Sign in as `owner@mavora.test`.
   - [ ] **Reports** appears in the sidebar and opens `/reports`.
   - [ ] Hub shows Sales report, Stock report, and Financial summary cards.
2. Sign in as `pharmacist@mavora.test`.
   - [ ] Reports hub opens; Sales and Stock visible; **Financial summary** is hidden.
   - [ ] Visiting `/reports/financial` directly shows the 403 page.
3. Sign in as `cashier@mavora.test`.
   - [ ] Reports nav is hidden; `/reports`, `/reports/sales`, `/reports/stock` show 403.
4. Export permission:
   - [ ] Owner/manager/accountant sees Export CSV buttons.
   - [ ] Pharmacist/inventory officer sees no export buttons.
   - [ ] Direct hit to `/api/v1/reports/sales?section=daily&range=30d` as pharmacist returns 403 JSON.

---

## B. Sales report (`/reports/sales`)

1. Open with default range (Last 30 days).
   - [ ] KPI cards show total sales, gross profit estimate, average basket, discounts/refunds.
   - [ ] Numbers are plausible vs seeded sales (voided sales excluded).
2. Change range to **Today**, **Last 7 days**, **This month**, and **Custom range**.
   - [ ] Results refresh and the date label/description matches the selection.
   - [ ] Custom range with From > To does not crash (range is normalized).
3. Daily sales table.
   - [ ] Dates are grouped by Accra day (not UTC-shifted oddly for local evening sales).
   - [ ] Transactions/total/avg basket columns compute correctly.
4. Top products table.
   - [ ] Shows products sold in range ordered by revenue; quantity/revenue/profit/margin render.
   - [ ] Product link opens product detail.
5. Cashier performance table.
   - [ ] Shows cashier totals and average basket for the range.
6. Payment mix table.
   - [ ] Shows confirmed IN/OUT payments by method (cash/mobile money/card/bank transfer as applicable).
7. Exports (owner).
   - [ ] “Export daily CSV” downloads `sales-daily-*.csv` with Date/Transactions/Sales total columns.
   - [ ] Products/Cashiers/Payments export links download the matching CSV and respect the selected range.
   - [ ] CSV opens cleanly in Excel/Sheets (no broken quoting on names with commas).

---

## C. Stock report (`/reports/stock`)

1. Open `/reports/stock`.
   - [ ] KPI cards show inventory value at cost, selling value, low/out count, expiry value at risk.
2. Low stock / reorder needed.
   - [ ] Lists active products where sellable on-hand (ACTIVE, not expired, sellable location) <= reorder level.
   - [ ] Out-of-stock items show on-hand 0 / deficit.
   - [ ] Product links work.
3. Expiry risk.
   - [ ] Default window is next 90 days and includes already-expired batches still on hand.
   - [ ] Changing window (30/60/90/180) updates rows and the heading/value-at-risk KPI.
   - [ ] Days-left formatting shows “Expired Xd ago” for past-expiry rows.
4. Dead stock.
   - [ ] Shows products with on-hand stock and no sale in the selected window (or never sold).
   - [ ] Changing dead-stock window updates rows.
5. Stock valuation table.
   - [ ] Shows on-hand/value-at-cost/selling-value for active non-expired stock.
   - [ ] Footer notes “Showing top 50…”; export gives the full list.
6. Exports.
   - [ ] Valuation, low-stock, expiry, and dead-stock CSV downloads work.
   - [ ] Expiry/dead exports reflect the selected `days` window.

---

## D. Financial summary (`/reports/financial`)

1. Open as `owner@mavora.test` (or accountant).
   - [ ] KPI cards show Revenue, Gross profit, Expenses, Net profit.
   - [ ] Profit summary shows revenue, COGS, gross profit, expenses, net profit, refunds, cash in/out.
   - [ ] “Position (current)” shows outstanding receivables and current inventory value at cost with the snapshot note.
2. Date range filter works (today/7d/30d/month/custom) and updates the range-based figures.
   - [ ] Receivables/inventory snapshot note remains accurate (current snapshot, not range-limited).
3. Expenses by category.
   - [ ] Categories/totals match recorded expenses in range.
4. Cash/payment movement.
   - [ ] Matches confirmed payments in range.
5. Sanity checks (spot-check against DB/UI):
   - [ ] Gross profit ~= sum(sale item lineTotal - qty*unitCost) for non-voided sales in range.
   - [ ] Net profit = gross profit - expenses (for the same range).
   - [ ] Outstanding receivables equals sum of open sale balances (not range-limited).
6. Export.
   - [ ] Financial summary CSV downloads with metric/amount rows.
   - [ ] Expenses-by-category CSV downloads and respects range.

---

## E. Regression / safety

- [ ] Existing sales/POS/returns/expenses flows still load; no navigation regressions.
- [ ] No server errors when a range has zero data (empty states render).
- [ ] No NaN/Infinity shown (zero-division guarded).
- [ ] Console has no errors/warnings during the flows above.
- [ ] `npm run lint` / `npm run build` (or your normal local checks) pass when run by you (agent did not run them).
