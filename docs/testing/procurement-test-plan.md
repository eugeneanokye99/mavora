# P5 — Procurement test plan

Status: **ready for review**. Nothing in this phase has been type-checked, built
or run by the agent. Run the checks below locally and report anything that fails.

Scope: supplier management, purchase orders, goods receipts (batch creation,
weighted-average revaluation, stock movements), automatic supplier invoices and
supplier payments. Taxes stay at `0.00` in this phase.

---

## 0. Prerequisites

1. Start the local database (Prisma Postgres, usually already running):
   ```
   npx prisma dev
   ```
2. Start the app:
   ```
   cmd /c npx next dev --port 3000
   ```
3. `npm run db:seed` if the database was reset. Seed is idempotent.
4. Test accounts (password `Password123!`):

   | Purpose | Email | Procurement rights |
   | --- | --- | --- |
   | Full access | `owner@mavora.test` | everything, including approve |
   | Approver | `manager@mavora.test` | everything, including approve |
   | Day-to-day buyer | `procurement@mavora.test` | suppliers + purchase orders + payments, **no approve, no receive** |
   | Receiver | `inventory@mavora.test` | view POs, receive goods, **no suppliers/POs/payments** |
   | Accounts | `accountant@mavora.test` | view POs/suppliers, record supplier payments |
   | No purchasing at all | `cashier@mavora.test` | none |

5. Open DevTools → Console for the whole run. **Expected: zero errors and zero
   React/Base UI warnings.**
6. Optional inspection: `npm run db:studio` and open the `PurchaseOrder`,
   `GoodsReceipt`, `GoodsReceiptItem`, `StockBatch`, `StockMovement`,
   `SupplierInvoice`, `SupplierPayment`, `SupplierPaymentAllocation` and
   `AuditLog` tables.

Seeded suppliers (`SUP-001` … `SUP-006`) all start **active**. There are no
seeded purchase orders, receipts or supplier invoices — the procurement screens
start empty, so empty states are part of the test.

Expected document numbers (year = current year):
`PO-2026-000001`, `GRN-2026-000001`, `STK-2026-…` for movements, and
`PAY-2026-000001` for supplier payments. Supplier invoice numbers are whatever
the supplier printed on their invoice.

---

## A. Suppliers

### A1. List, filters and empty state

1. Sign in as `owner@mavora.test`.
2. Open **Purchasing → Suppliers** (`/suppliers`).
   - [ ] KPI row shows supplier count, active count, open purchase orders,
         outstanding payables and compliance.
   - [ ] Six seeded suppliers are listed with code, type, phone, terms, order
         count, payable and status badge.
3. Search a name, a code and a phone fragment.
   - [ ] Results narrow to matches; **Reset** restores the list.
4. Filter by type (e.g. Manufacturer) and by status (Active).
   - [ ] Filters combine with the search and survive pagination.
5. Force the empty state with a nonsense search.
   - [ ] Empty panel offers **Clear filters**.

### A2. Create a supplier

1. Click **New supplier**.
   - [ ] The suggested code is the next `SUP-00x`.
2. Submit with the name empty.
   - [ ] Inline error says the name is required; entered values are preserved.
3. Enter a duplicate code (`SUP-001`) and submit.
   - [ ] Error: “That supplier code is already in use.”
4. Create a valid supplier (`SUP-007`, “Test Medical Supplies”, terms 14 days).
   - [ ] Redirects to the supplier page with a green **Supplier added** banner.
   - [ ] KPI counts increase; the new supplier is active.
5. Re-open **New supplier** and submit an invalid email (`not-an-email`).
   - [ ] Error: “Enter a valid email address.”

### A3. Edit, deactivate, reactivate, blacklist

1. On the new supplier, click **Edit**, change the phone and terms to `0`.
   - [ ] Redirects back with **Supplier updated**; values persisted.
   - [ ] An `AuditLog` row with action `supplier.updated` exists (Studio or SQL).
2. Click **Deactivate** and confirm.
   - [ ] Status becomes **inactive**; a warning banner explains new orders and
         deliveries are blocked.
   - [ ] Audit contains `supplier.status_changed`.
3. Try **New order** from this supplier page.
   - [ ] The button is hidden while inactive.
4. Click **Reactivate** and confirm.
   - [ ] Status returns to **active**; **New order** reappears.
5. Click **Blacklist** and confirm.
   - [ ] Status becomes **blacklisted**; no reactivate/deactivate button, only
         its history.
6. Try to create a purchase order for this supplier via
   `/purchase-orders/new?supplier=<id>`.
   - [ ] The supplier is not in the dropdown (only active suppliers are listed).
7. As `inventory@mavora.test` open `/suppliers`.
   - [ ] The list is readable but there is **no** New/Edit/status button.

---

## B. Purchase orders

Use an active supplier with known terms, e.g. `SUP-001` (30 days) or
`SUP-003` (14 days). Pick two in-stock products.

### B1. Create a draft

1. As `procurement@mavora.test` open **Purchase orders → New order**.
   - [ ] The empty state / form shows an empty line and the supplier dropdown
         contains active suppliers only.
2. Add a product, quantity `10`, unit cost `5.00`; add a second line
   (quantity `4`, unit cost `12.50`).
   - [ ] Line totals and the order total update live
         (`10×5.00 + 4×12.50 = GH₵100.00`).
3. Set an **expected delivery** date before the order date and save.
   - [ ] Error: “The expected delivery date cannot be before the order date.”
4. Add the same product twice and save.
   - [ ] Error: “Each product can only appear once. Increase the quantity
         instead.”
5. Save a valid draft.
   - [ ] Redirects to `/purchase-orders/<id>?created=1` with **Draft order
         created**.
   - [ ] Number is `PO-2026-000001` (or the next counter).
   - [ ] Status **draft**; totals match the lines; `AuditLog` has
         `purchase_order.created`.

### B2. Edit a draft

1. Click **Edit**, change a quantity, save.
   - [ ] Totals are recalculated server-side; `AuditLog` has
         `purchase_order.updated`.
2. Open **Cancel order** and confirm.
   - [ ] Status becomes **cancelled**; the order can no longer be edited,
         submitted or received.

### B3. Submit, approve, receive rules

1. Create another valid draft.
2. Click **Submit for approval** and confirm.
   - [ ] Status **awaiting approval**; `submittedAt` is set; `AuditLog` has
         `purchase_order.submitted`.
   - [ ] The **Edit** button disappears; direct `/purchase-orders/<id>/edit`
         redirects back to the order.
3. As `procurement@mavora.test` view the submitted order.
   - [ ] No **Approve** button (no `purchase_order:approve`).
   - [ ] Opening `/purchase-orders/<id>/receive` shows the branded 403 page
         (no `goods_receipt:write`).
4. As `manager@mavora.test` open the order and click **Approve**.
   - [ ] Status **approved**; approver name and time are shown; `AuditLog`
         has `purchase_order.approved`.
5. As `procurement@mavora.test` confirm there is no **Approve** button on an
   awaiting-approval order.

### B4. List and filters

1. Open **Purchase orders**.
   - [ ] KPIs: awaiting approval, open orders, committed value, drafts.
   - [ ] Orders show number, date, line count, supplier, expected date, total,
         status.
2. Filter by status (Draft / Awaiting approval / Approved / Partially received
   / Received / Cancelled), supplier, and search by number/supplier.
   - [ ] Results match; pagination and Reset work.
3. As `accountant@mavora.test` open purchase orders.
   - [ ] Read-only: no New/Edit/Submit/Approve/Cancel/Receive actions.

---

## C. Goods receipts

### C1. Happy path — partial receipt, new batches, invoice

Use an **approved** order containing at least two lines.

1. As `inventory@mavora.test` open the order and click **Receive goods**.
   - [ ] Form lists only outstanding lines with remaining quantities.
   - [ ] Default stock location is preselected.
2. Receive the full quantity of line 1 but only part of line 2.
   - [ ] Enter batch number, future expiry date, unit cost and selling price.
   - [ ] **Receive all remaining** fills outstanding quantities.
   - [ ] Accepted = received − rejected and accepted value updates live.
3. Enter an expiry date in the past and submit.
   - [ ] Blocked with “The batch for <product> is already expired.” (client) or
         “Batch … is expired and cannot be received.” (server);
         nothing is written.
4. Enter a rejected quantity greater than the received quantity.
   - [ ] Blocked client-side and server-side.
5. Enter an invoice number that already exists for this supplier (create a
   second receipt later and reuse it).
   - [ ] Error: “Invoice … is already recorded for …”.
6. Complete a valid partial receipt with an invoice number and invoice date.
   - [ ] Redirects to `/goods-receipts/<id>?created=1` with **Goods received**.
   - [ ] Receipt number `GRN-2026-000001`; status **completed**.
   - [ ] Lines show batch number, expiry, received/rejected/accepted, costs.
   - [ ] Purchase order status **partially received**; progress bar is below
         100%; ordered lines show received quantities.
   - [ ] Stock batches exist with the accepted quantities (not the rejected
         ones).
   - [ ] One `RECEIPT` `StockMovement` per accepted line with
         `sourceType = GoodsReceipt`.
   - [ ] One `SupplierInvoice` (status **open**) with the accepted value and a
         due date = invoice date + supplier terms.
   - [ ] Audit has `goods_receipt.completed` with the PO status, value and
         invoice number.
7. Open `/inventory`, `/inventory/batches` and `/inventory/movements`.
   - [ ] The new batch quantities and receipt movements are visible.
   - [ ] Product purchase price is the weighted average of active, unexpired
         batches (check the product page / DB).

### C2. Complete the order

1. Receive the remaining quantity (no invoice number this time).
   - [ ] PO status becomes **received**; progress 100%.
   - [ ] No new supplier invoice is opened when the invoice number is blank.
   - [ ] Receiving the same order again is impossible: `/purchase-orders/<id>/receive`
         shows “Everything has been received”, and a direct action attempt is
         rejected because the status is no longer receivable.

### C3. Rejected-only and over-receipt

1. Create, submit and approve a new order (quantity `5` of one product).
2. On the receive form enter received `2`, rejected `2`.
   - [ ] Accepted `0`; submitting with no accepted lines gives “Enter a
         received quantity for at least one line.”
3. Enter received `6` (remaining `5`).
   - [ ] Server rejects with “only 5 … remain to be received on this order.”
4. Reuse an existing active batch (same product + batch number + expiry +
   location) with a different unit cost.
   - [ ] The batch quantity increases and its unit cost becomes the weighted
         average of the old and new quantities; the product’s purchase price is
         revalued.
5. Receive against a **draft**, **submitted** or **cancelled** order.
   - [ ] Receive page refuses: “Only approved orders can be received.” or the
         status card; server enforces the same rule.

### C4. Supplier state during receiving

1. Start a receipt on an approved order.
2. In another tab, deactivate the supplier.
3. Submit the receipt.
   - [ ] Server rejects with “<supplier> is inactive. Reactivate the supplier
         first.” No stock, invoice or audit row is written.

### C5. Goods receipt screens

1. Open **Purchasing → Goods receipts**.
   - [ ] KPIs: receipts this month, stock value received, awaiting invoice
         (receipts without an invoice number), receipts on record.
   - [ ] Search by receipt number, PO number, invoice number or supplier;
         supplier filter works; Reset works.
2. Open a receipt.
   - [ ] Header links back to the PO and to the invoice (when one exists).
   - [ ] Supplier, delivery record, invoice date/number/status and notes are
         correct.
3. As `cashier@mavora.test` open `/goods-receipts`.
   - [ ] 403 page.

---

## D. Supplier invoices and payments

### D1. Invoice list

1. Open **Purchasing → Supplier invoices** as `accountant@mavora.test`.
   - [ ] KPIs: outstanding, overdue, paid this month, invoices on record.
   - [ ] Invoice row shows number, supplier, PO, issue/due dates, amount, paid,
         balance and status.
2. Toggle **Overdue only**.
   - [ ] Only unpaid invoices whose due date is before today remain.
3. Filter by supplier and status; search by invoice/PO/supplier.
   - [ ] Results and Reset behave as expected.

### D2. Payments

1. Open an open invoice with a balance of, say, GH₵100.00.
2. Record a partial payment of GH₵40.00 by bank transfer.
   - [ ] Success message includes the new outstanding balance (GH₵60.00).
   - [ ] Invoice status becomes **partially paid**; `amountPaid` = 40.
   - [ ] A `PAY-2026-000001` payment and allocation exist; `AuditLog` has
         `supplier_payment.recorded`.
   - [ ] Supplier list/detail payable drops by 40.
3. Try to pay more than the outstanding balance.
   - [ ] Error: “The outstanding balance on <invoice> is GH₵60.00.”
4. Pay GH₵60.00.
   - [ ] Status **paid**; balance GH₵0.00; payment form is replaced by
         “This invoice is fully paid.”
5. Re-submit a payment for the paid invoice (e.g. stale tab).
   - [ ] Server rejects with “<invoice> is already fully paid.”
6. Try an amount of `0`.
   - [ ] Validation error: “Enter an amount greater than zero.”
7. Try a future date, a cash payment and a MoMo payment.
   - [ ] All are accepted; the date and method show in payment history.
8. As `procurement@mavora.test` open an invoice.
   - [ ] Payment form is available (`supplier_payment:write`).
9. As `cashier@mavora.test` open `/supplier-invoices`.
   - [ ] 403 page.

### D3. Invoice rules

1. Receive a delivery with a **blank** invoice number.
   - [ ] No supplier invoice is created; the receipt is counted under
         **Awaiting invoice**.
2. Receive a delivery with an invoice number.
   - [ ] Invoice amount = accepted quantity × unit cost; issue date = invoice
         date; due date = issue date + supplier `paymentTermsDays`; notes
         reference the `GRN-…` number.
3. Receive with the same supplier + invoice number again.
   - [ ] Uniqueness enforced with the readable error.

---

## E. Permissions and access (summary)

| Route / action | owner / manager | procurement | inventory | accountant | cashier |
| --- | --- | --- | --- | --- | --- |
| `/suppliers` | read/write | read/write | read | read | 403 |
| New/edit supplier | yes | yes | no | no | no |
| `/purchase-orders` | read | read | read | read | 403 |
| Create/edit/submit PO | yes | yes | no | no | no |
| Approve PO | yes | no | no | no | no |
| `/goods-receipts` | read | read | read | no | 403 |
| Receive goods | yes | no (403) | yes | no | no |
| `/supplier-invoices` | read | read | no | read | 403 |
| Record supplier payment | yes | yes | no | yes | no |

Also check:
- [ ] Navigating to a hidden route by URL shows the branded 403 page, not a
      crash or a redirect loop.
- [ ] A direct Server Action without the permission returns a readable error
      (e.g. submit from a stale tab after switching to cashier).
- [ ] Signing out and hitting a procurement URL redirects to login.

---

## F. Data integrity checks (Studio or SQL)

- [ ] `PurchaseOrder` totals equal the sum of `PurchaseOrderItem.lineTotal`;
      `taxAmount = 0.00`.
- [ ] `PurchaseOrderItem.receivedQuantity` never exceeds `quantity`.
- [ ] `GoodsReceiptItem.quantity` includes rejected units;
      `rejectedQuantity` is excluded from `StockBatch.availableQty`,
      `StockMovement.quantityIn` and the PO received quantity.
- [ ] `StockMovement` rows for receipts have `type = RECEIPT`,
      `sourceType = GoodsReceipt`, `quantityOut = 0`, and a balance equal to
      the batch availability after the movement.
- [ ] `SupplierInvoice.amountPaid` equals the sum of its allocations.
- [ ] Payment allocations never exceed the invoice amount.
- [ ] Updating or deleting a `StockMovement` or `AuditLog` row is rejected by
      the database trigger.
- [ ] Every supplier/PO/receipt/payment write has a matching `AuditLog` row
      with the correct entity id.

Suggested SQL (Read-only):

```sql
SELECT po."number", po.status, po.total,
       SUM(poi."lineTotal") AS lines_total,
       SUM(poi."receivedQuantity") AS received,
       SUM(poi.quantity) AS ordered
FROM "PurchaseOrder" po
JOIN "PurchaseOrderItem" poi ON poi."purchaseOrderId" = po.id
GROUP BY po.id
ORDER BY po."number" DESC;

SELECT gr."number", gri."batchNumber", gri.quantity,
       gri."rejectedQuantity", b."availableQty"
FROM "GoodsReceiptItem" gri
JOIN "GoodsReceipt" gr ON gr.id = gri."goodsReceiptId"
LEFT JOIN "StockBatch" b ON b.id = gri."batchId"
ORDER BY gr."createdAt" DESC;

SELECT si."number", si.amount, si."amountPaid",
       COALESCE(SUM(spa.amount), 0) AS allocated
FROM "SupplierInvoice" si
LEFT JOIN "SupplierPaymentAllocation" spa ON spa."invoiceId" = si.id
GROUP BY si.id
ORDER BY si."createdAt" DESC;
```

---

## G. Regression checks

- [ ] POS still sells from the new batches using FEFO; no expired batch is
      selected.
- [ ] Inventory receive-stock still works and its weighted-average revaluation
      is unchanged.
- [ ] Product detail shows the revalued purchase price after a receipt.
- [ ] Dashboard KPIs load without errors for owner, procurement, inventory and
      accountant.
- [ ] Mobile viewport (375 px): supplier/PO/receipt/invoice tables scroll
      horizontally; forms stack; dialog confirmations fit.
- [ ] Dark mode: form surfaces, warnings, badges and totals remain legible.
- [ ] Console is clean after completing every flow above.

---

## H. Known limitations in P5 (expected)

- Taxes on purchase orders stay `0.00`; tax configuration is a later phase.
- Goods receipts are completed immediately — there is no draft receipt or
  editable receipt.
- Supplier invoice numbers are captured manually; there is no supplier invoice
  upload/OCR.
- Invoice `OVERDUE` is displayed from the due date; the stored status remains
  `OPEN`/`PARTIALLY_PAID` until paid.
- No supplier returns UI yet (schema and permission exist).
- No PDF export yet; receipts/invoices are print-to-PDF via the browser.

If any check fails, capture the route, the account, the exact message and the
console output, then send it back before P6 begins.
