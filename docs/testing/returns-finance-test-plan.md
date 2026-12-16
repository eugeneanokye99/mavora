# P8 — Returns & finance test plan

Status: **ready for review**. Nothing in this phase has been type-checked, built
or run by the agent. Run the checks below locally and report anything that fails.

Scope: customer returns/refunds against a sale (with stock disposition and
credit/cash settlement), supplier returns (draft → complete/cancel with stock
movement and revaluation), expenses (append-only), and cash sessions (open/close
with expected-cash/variance reconciliation).

No database migration is required in this phase. The schema already contains
`SalesReturn`, `SalesReturnItem`, `SupplierReturn`, `SupplierReturnItem`,
`Expense`, `ExpenseCategory`, `CashSession`, `CashRegister`, and the
`RETURN_IN`/`RETURN_OUT` movement types. Ensure the local DB is up to date and
seeded (idempotent):

```
npx prisma dev
npm run db:generate
npm run db:seed
```

---

## 0. Prerequisites

1. Start the local database:
   ```
   npx prisma dev
   ```
2. Start the app:
   ```
   cmd /c npx next dev --port 3000
   ```
3. Test accounts (password `Password123!`):

   | Purpose | Email | Returns | Supplier returns | Expenses | Cash sessions |
   | --- | --- | --- | --- | --- | --- |
   | Full access | `owner@mavora.test` | yes | yes | yes | yes |
   | Manager | `manager@mavora.test` | yes | yes | yes | yes |
   | Pharmacist | `pharmacist@mavora.test` | yes | no | no | no |
   | Cashier | `cashier@mavora.test` | no | no | no | no |
   | Procurement | `procurement@mavora.test` | no | yes | no | no |
   | Accountant | `accountant@mavora.test` | no | no | read/write | yes |
   | Inventory officer | `inventory@mavora.test` | no | no | no | no |

4. Open DevTools → Console for the whole run. **Expected: zero errors and zero
   React/Base UI warnings.**
5. Optional inspection: `npm run db:studio` and open `SalesReturn`,
   `SalesReturnItem`, `SupplierReturn`, `SupplierReturnItem`, `Expense`,
   `CashSession`, `Payment`, `StockBatch`, `StockMovement`, `Sale`, `Customer`
   and `AuditLog`.

Seeded state to use:
- `SAL-2026-000003` is a **credit** sale for `CUS-0007` (Tema Oil Refinery) with
  an outstanding balance. Good for the “credit absorbed first” case.
- `SAL-2026-000001` / `SAL-2026-000002` are completed paid sales (good for cash
  refund cases).
- Cash register exists: **Front Counter** (`loc_dispensary`).
- Expense categories exist (Rent, Utilities, Salaries, Transport, Maintenance,
  Supplies, Marketing, Bank Charges, Other).
- Supplier-linked stock batches exist (from seeded receipts) for supplier returns.

---

## A. Customer returns & refunds

### A1. Permissions and navigation
1. Sign in as `owner@mavora.test`.
   - [ ] **Returns** appears in the sidebar (Overview group) and opens `/returns`.
2. Sign in as `pharmacist@mavora.test`.
   - [ ] Returns is visible (pharmacist has `sale:refund`).
3. Sign in as `cashier@mavora.test`.
   - [ ] Returns is not visible; visiting `/returns` or `/returns/new` shows the
         403 page.

### A2. Find a sale and return lines
1. As `owner@mavora.test`, open `/returns/new`.
   - [ ] The page asks for a receipt number.
2. Search for `SAL-2026-000002` (or another completed paid sale).
   - [ ] The sale loads with returnable lines, quantities sold/returned/remaining,
         reason, disposition and refund method fields.
3. Enter a return quantity larger than the remaining quantity.
   - [ ] Rejected with a clear message; no return is created.
4. Return part of one line with disposition **Return to sellable stock**.
   - [ ] Success redirects to the return detail page with a “Return processed”
         banner.
   - [ ] Detail shows refund value, credited-to-account amount, cash/MoMo paid
         back, and per-line disposition.

### A3. Refund settlement rules
1. Return against `SAL-2026-000003` (credit sale, balance due > 0).
   - [ ] The summary shows the refund is credited to the customer account first.
   - [ ] If the refund is <= balance due, no cash refund is required and no OUT
         payment is created.
   - [ ] The sale balance due decreases; the customer balance decreases by the
         same amount (check Customer detail / DB).
2. Return enough value that it exceeds the sale balance due (use a paid sale, or
   fully clear the credit then return more in a separate case).
   - [ ] The form requires a refund method for the cash/MoMo portion.
   - [ ] A `Payment` row is created with `direction = OUT`, `status = CONFIRMED`,
         correct method, amount = cash portion, and notes referencing the sale and
         return number.
3. Try to return the same line again beyond what remains.
   - [ ] Rejected (“Only X can still be returned”).

### A4. Stock disposition and safety
1. For a return line marked **Restock** on a normal ACTIVE batch:
   - [ ] The batch `availableQty` increases by the returned quantity.
   - [ ] A `StockMovement` is created with `type = RETURN_IN`, correct
         `sourceType = SalesReturn`, source id, quantityIn and balanceAfter.
2. For a line marked **Dispose**:
   - [ ] No stock is added back; no RETURN_IN movement is written.
3. For a line marked **Quarantine**:
   - [ ] Stock is added back but batch status becomes `QUARANTINED` (or stays in a
         non-sellable state as appropriate) and movement is written.
4. Expired/quarantined/damaged batch safety:
   - [ ] If a sold batch is expired/quarantined/damaged and the user picks
         Restock, the service forces it to quarantine (never sellable). Confirm by
         inspecting the created return item disposition/batch status/movement reason
         in DB/UI.
5. Fully return a sale.
   - [ ] Sale status becomes `REFUNDED` (partial returns become
         `PARTIALLY_REFUNDED`).

### A5. Sale detail integration
1. Open the original sale detail page.
   - [ ] A **Return items** button is shown (users with `sale:refund`).
   - [ ] The Returns section lists the return number, reason and refund amount,
         linking to the return detail.

### A6. Audit
- [ ] `sales_return.created` audit entry exists with refund/credit/cash amounts
      and line dispositions.

---

## B. Supplier returns

### B1. Permissions and navigation
1. As `procurement@mavora.test` (or owner), open **Purchasing → Supplier returns**.
   - [ ] List page loads with KPI cards and empty/list state.
2. As `cashier@mavora.test`, supplier returns nav is hidden and direct URL is 403.

### B2. Draft a supplier return
1. Open **New supplier return**.
   - [ ] Supplier picker shows active suppliers; batch picker shows only batches
         with on-hand quantity linked to the selected supplier.
2. Select a supplier, add one or two batches, enter quantities and a reason.
   - [ ] Saving creates a **DRAFT** return and redirects to detail.
   - [ ] No stock changes yet (`StockBatch.availableQty` unchanged, no RETURN_OUT
         movement). Confirm in DB.

### B3. Complete a supplier return
1. On a draft return detail page, click **Complete return** and confirm.
   - [ ] Status becomes `COMPLETED`.
   - [ ] Each batch `availableQty` decreases by the returned quantity.
   - [ ] A `StockMovement` row exists per line with `type = RETURN_OUT`,
         correct quantityOut, balanceAfter, sourceType `SupplierReturn`.
   - [ ] A batch returned to zero becomes `DEPLETED`.
   - [ ] Product `purchasePrice` is revalued from remaining ACTIVE non-expired
         stock (weighted average) when applicable.
2. Try completing an already completed/cancelled return (or double-submit).
   - [ ] Rejected with a clear status message.

### B4. Cancel a supplier return
1. Create another draft return.
2. Cancel it from the detail page.
   - [ ] Status becomes `CANCELLED`.
   - [ ] No stock movement and no quantity change.

### B5. Validation / edge cases
- [ ] Cannot return more than a batch’s available quantity.
- [ ] Cannot select the same batch twice.
- [ ] A batch from a different supplier is rejected.
- [ ] Completing a draft after stock was reduced elsewhere is rejected with the
      “now has X left…” message.

### B6. Supplier detail integration
- [ ] Supplier detail page shows a Recent returns section with links; “New return”
      opens the supplier-return form preselected to that supplier.

### B7. Audit
- [ ] `supplier_return.created`, `supplier_return.completed`, and
      `supplier_return.cancelled` audit entries exist.

---

## C. Expenses

### C1. Permissions and navigation
1. As `accountant@mavora.test`, open **Finance → Expenses**.
   - [ ] List loads with month total, categories and records.
2. As `cashier@mavora.test`, Expenses nav is hidden and direct URL is 403.

### C2. Record an expense
1. Open **Record expense**.
2. Submit invalid/empty data (missing category/amount/description).
   - [ ] Validation errors shown; entered values preserved.
3. Record a valid cash expense (category, amount, today, method Cash, payee,
   description).
   - [ ] Redirects to `/expenses?recorded=EXP-...` with success banner.
   - [ ] Expense appears in list with reference, category, method, amount, recorder.
4. Record a non-cash expense (MoMo/Card/Bank transfer).
   - [ ] Saved correctly; method displayed.

### C3. Rules
- [ ] Future-dated expense is rejected.
- [ ] Amount <= 0 is rejected.
- [ ] Expense is immutable in UI (no edit/delete action exposed).
- [ ] Audit entry `expense.recorded` exists.

---

## D. Cash sessions

### D1. Permissions and navigation
1. As `owner@mavora.test` or `accountant@mavora.test`, open **Finance → Cash sessions**.
   - [ ] List loads; open-session KPI and expected-cash figure render.
2. As `cashier@mavora.test`, Cash sessions nav is hidden and direct URL is 403.

### D2. Open a session
1. Open **Open session**.
   - [ ] Active register (Front Counter) is selectable.
2. Open with an opening float (e.g. GH₵200.00) and note.
   - [ ] Redirects to session detail; status is OPEN; opening float shown.
3. Try opening the same register again while it is open.
   - [ ] Rejected (“already has an open session”).

### D3. Expected cash and close
1. With a session open, create a small cash sale in POS (or use existing cash
   movement context) and/or record a cash expense and/or process a cash refund.
2. Refresh/open the cash session detail.
   - [ ] Breakdown shows opening float, cash payments in, cash refunds out, cash
         expenses.
   - [ ] Expected cash = opening float + cash IN (CASH, CONFIRMED) − cash OUT
         (CASH, CONFIRMED) − cash expenses (CASH) since session opened.
3. Close the session:
   - [ ] Enter counted cash different from expected; variance preview updates live.
   - [ ] Submit; session becomes CLOSED with expected/counted/variance stored.
   - [ ] Closing an already-closed session is rejected.

### D4. Audit
- [ ] `cash_session.opened` and `cash_session.closed` audit entries exist with
      register/amount/variance details.

---

## E. Regression / safety checks

- [ ] `/sales`, `/sales/[id]`, POS checkout, customer payment, goods receipt, and
      stock adjustment/count flows still work as before.
- [ ] No expired/quarantined batch becomes sellable through a restock disposition.
- [ ] Customer return credit reduces `Sale.balanceDue` and `Customer.balance`
      consistently (no negative balances).
- [ ] Supplier return completion never makes `StockBatch.availableQty` negative.
- [ ] Cash session expected figure excludes non-cash payments and excludes
      records before the session `openedAt`.
- [ ] Console has no errors/warnings during the flows above.
- [ ] `npm run lint` / `npm run build` (or your normal local checks) pass when run
      by you (agent did not run them).
