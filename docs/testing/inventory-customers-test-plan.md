# P7 — Customers and inventory controls test plan

Status: **ready for review**. Nothing in this phase has been type-checked, built
or run by the agent. Run the checks below locally and report anything that fails.

Scope: customer directory with credit accounts and account payments, stock
adjustments (write-offs and corrections) with approval, and stock counts with a
snapshot sheet, submit/approve workflow and variance postings.

No database migration is required in this phase. Two existing models
(`StockAdjustment`, `StockCount`) and the permissions catalogue are used as-is.
Re-run the seed so the updated role presets are applied (the seed is
idempotent):

```
npm run db:seed
```

---

## 0. Prerequisites

1. Start the local database if it is not already running:
   ```
   npx prisma dev
   ```
2. Refresh roles/permissions (see above).
3. Start the app:
   ```
   cmd /c npx next dev --port 3000
   ```
4. Test accounts (password `Password123!`):

   | Purpose | Email | Customers | Adjustments | Counts |
   | --- | --- | --- | --- | --- |
   | Full access | `owner@mavora.test` | read/write | request + approve | count + approve |
   | Manager | `manager@mavora.test` | read/write | request + approve | count + approve |
   | Pharmacist | `pharmacist@mavora.test` | read/write | none (no nav) | none (no nav) |
   | Cashier | `cashier@mavora.test` | read/write | none | none |
   | Inventory officer | `inventory@mavora.test` | none | request only | count only |
   | Accountant | `accountant@mavora.test` | read/write | none | none |
   | Technician | `technician@mavora.test` | read only | request only | none |

5. Open DevTools → Console for the whole run. **Expected: zero errors and zero
   React/Base UI warnings.**
6. Optional inspection: `npm run db:studio` and open `Customer`, `Payment`,
   `StockBatch`, `StockMovement`, `StockAdjustment`, `StockAdjustmentItem`,
   `StockCount`, `StockCountItem`, `Sale` and `AuditLog`.

Seeded state:
- Customers `CUS-0001` … `CUS-0012`; `CUS-0001` is the walk-in account.
- Corporate/staff accounts have credit limits; some seeded sales left balances.
- `SAL-2026-000003` is a credit sale for Tema Oil Refinery (`CUS-0007`), so it
  is a useful account-payment example.
- Stock has `ACTIVE`, `EXPIRED` and `QUARANTINED` batches. Expired/quarantined
  batches can be written off but must never become sellable.
- Documents use `ADJ-2026-000001` and `CNT-2026-000001` (year = current year);
  new customers continue from `CUS-0013`.

---

## A. Customers

### A1. List, filters and stats

1. Sign in as `owner@mavora.test`.
2. Open **Patients → Customers** (`/customers`).
   - [ ] KPI row shows total customers, accounts with a balance, outstanding
         credit and accounts over their limit.
   - [ ] Twelve seeded customers are listed with account number, type, credit
         limit, outstanding balance and status.
   - [ ] Over-limit balances are highlighted in red.
3. Search by name, account number (`CUS-0007`), phone and email fragment.
   - [ ] Results narrow correctly; **Reset** restores the list.
4. Filter by account type and by active/inactive status.
   - [ ] Combining search + type + status works and pagination preserves the
         filters.
5. Sign in as `technician@mavora.test`.
   - [ ] Customers are visible but there is **no** “New customer” button and
         `/customers/new` returns the 403 page.

### A2. Create and edit

1. As `owner@mavora.test`, open **New customer**.
2. Submit an empty form.
   - [ ] Name and credit limit errors appear; entered values are preserved.
3. Create a customer with name, phone, email, category, a GH₵500 credit limit
   and a note.
   - [ ] Redirects to the new customer; the banner shows the allocated number.
   - [ ] Account number is the next `CUS-` number and appears in the list.
4. Edit the customer and change the credit limit and category.
   - [ ] Detail page shows an “updated” banner; the audit trail records
         `customer.updated` with before/after values.
5. Deactivate the account, then try to use it at POS.
   - [ ] The customer cannot be selected for a credit sale while inactive.
   - [ ] Reactivating restores it.

### A3. Account payment and ledger

1. Open Tema Oil Refinery (`CUS-0007`).
   - [ ] KPIs show the outstanding balance, available credit, lifetime sales
         and status.
   - [ ] Recent sales list `SAL-2026-000003`.
   - [ ] The running ledger ends at the same balance as the KPI. No mismatch
         warning is shown.
2. Record a part payment (less than the balance) by cash.
   - [ ] Redirects with a “Payment recorded” banner and the `PAY-` reference.
   - [ ] Outstanding balance, available credit and the ledger decrease by the
         payment; the sale balance due decreases too.
   - [ ] Payment history shows method, date and reference.
3. Try to pay more than the outstanding balance.
   - [ ] Rejected with a clear message; the balance is unchanged.
4. Try to pay an account with a zero balance.
   - [ ] Rejected with “no outstanding balance”.
5. Pay the rest of the balance.
   - [ ] Balance becomes GH₵0.00 and the sale status becomes Completed.
   - [ ] Audit trail records `customer.payment_received` with allocations.
6. Set a future payment date.
   - [ ] Rejected; dated payments cannot be in the future.

---

## B. Stock adjustments

### B1. Request

1. As `inventory@mavora.test`, open **Inventory → Adjustments**.
   - [ ] List loads, KPIs show pending/approved/rejected counts.
2. Open **New adjustment**.
   - [ ] Batch picker includes active, expired, quarantined and damaged batches
         with on-hand quantity and expiry.
3. Choose an expired batch and set the counted quantity to 0 with reason
   “Expired stock write-off”.
   - [ ] The line shows a negative change and the batch’s expired status.
4. Add a second batch with a positive correction and a note, then submit.
   - [ ] Redirects to the detail page; status is **Pending** and stock has not
         changed yet.
   - [ ] The list shows the request and the requester.
5. Try a row with the counted quantity equal to on-hand.
   - [ ] Rejected: the quantity must change.
6. Try “Found stock” with a reduction.
   - [ ] Rejected.

### B2. Approval and posting

1. Still signed in as inventory officer, open the pending adjustment.
   - [ ] No approve control is shown; the reject form is not available either.
2. Sign in as `manager@mavora.test` and open the same adjustment.
   - [ ] Approve and reject controls are available.
3. Reject a pending adjustment with a note.
   - [ ] Status becomes Rejected, no stock changes, audit records the decision.
4. Approve another pending adjustment.
   - [ ] Status becomes Approved, batch quantities change, and new
         `StockMovement` rows exist with `sourceType = StockAdjustment` and the
         matching `ADJ-` reference.
   - [ ] Movement reasons and quantity in/out match the lines.
   - [ ] The product’s purchase price is revalued from the remaining sellable
         batches (weighted average).
   - [ ] Expired/quarantined batches remain expired/quarantined after a partial
         adjustment; they do not become sellable.
5. Open a second browser tab and change a batch quantity after a request is
   raised but before approval (use another adjustment or a sale).
   - [ ] Approval is refused because stock moved since the request; rejecting
         and raising a new adjustment works.
6. Confirm the POS cannot sell the written-off expired stock.
   - [ ] The product/quantity is excluded or blocked.

---

## C. Stock counts

### C1. Start a count

1. As `inventory@mavora.test`, open **Inventory → Stock counts**.
   - [ ] List loads with draft/submitted/approved/cancelled KPIs.
2. Start a new count for a location with active batches.
   - [ ] Redirects to a draft count sheet; every active batch at that location
         is listed with expected quantity, batch number and expiry.
3. Start a second count for the same location while the first is still open.
   - [ ] Rejected: finish or cancel the open count first.
4. Save a partial count.
   - [ ] “Draft saved” banner; values persist after a reload; no stock changes.
5. Submit with blank lines.
   - [ ] Rejected and the blank-line count is reported; entered values are not
         lost.

### C2. Submit, approve and variance posting

1. Enter a mix of matching, short and over counts and submit.
   - [ ] Status becomes Submitted; sheet becomes read-only.
   - [ ] KPI shows variance lines, net variance and shortage value.
2. As inventory officer, open the submitted count.
   - [ ] No approve control is shown.
3. As `manager@mavora.test`, approve the count.
   - [ ] Status becomes Approved; batch quantities equal the counted values.
   - [ ] One `COUNT_VARIANCE` movement exists per non-zero variance line.
   - [ ] Lines counted at zero deplete the batch; no variance movement exists
         for matching lines.
   - [ ] Audit records `inventory.count_approved` with line count and net
         variance.
4. Cancel a draft count.
   - [ ] Status becomes Cancelled; stock unchanged; audit records the
         cancellation.
5. Approve a count after changing a batch quantity in another tab.
   - [ ] Approval is refused as stale; raising a new count works.

---

## D. Cross-cutting checks

1. **Permissions**
   - [ ] Each role only sees the nav entries and buttons listed in the table.
   - [ ] Direct URLs to forbidden actions return the 403 page (pages) or a
         clear error (actions).
2. **Immutable ledger**
   - [ ] `StockMovement` and `AuditLog` rows cannot be updated or deleted in
         Studio (database trigger).
3. **Validation and money**
   - [ ] Negative quantities, zero payments, over-limit credit and future dates
         are rejected server-side, not just in the browser.
   - [ ] Amounts display as `GH₵` with two decimals; quantities show up to three
         decimals.
4. **Responsive and dark mode**
   - [ ] Customers, adjustments and count sheets are usable at 390 px wide.
   - [ ] Tables collapse optional columns; forms stay single-column on mobile.
   - [ ] Dark mode keeps contrast for status badges and variance colours.
5. **Console**
   - [ ] No hydration, key, or Base UI warnings during the whole run.

---

## E. Commands to run locally

```
npm run db:seed
npm run typecheck
npm run lint
npm run dev
```

Report failures with the route, role, exact steps and console output. The agent
has not run any of these commands.
