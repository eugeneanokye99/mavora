# P4 — Point of Sale test plan

Status: **ready for review**. Nothing in this phase has been type-checked, built or run yet.

Scope: POS checkout, FEFO allocation, split payments, change, credit sales,
discount limits, prescription/controlled-medicine gating, sales history and
receipts. Prescription **capture** is P6, so the database has no prescriptions
seeded — see section E for how to test the positive prescription path.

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

   | Purpose | Email |
   | --- | --- |
   | Full access | `owner@mavora.test` |
   | POS + discounts + credit (manager) | `manager@mavora.test` |
   | POS as cashier (no credit) | `cashier@mavora.test` |
   | Pharmacist (prescriptions + controlled) | `pharmacist@mavora.test` |
   | Forbidden screen | `accountant@mavora.test` |

5. Open DevTools → Console for the whole run. **Expected: zero errors.** Base UI
   warnings must not appear.
6. Optional helper used below — after each sale, run:
   ```
   node docs/testing/pos-verify.mjs SAL-2026-00000X
   ```
   It only reads data and prints PASS/FAIL checks.

---

## A. Happy path — OTC product, single cash payment, FEFO

1. Sign in as `owner@mavora.test`.
2. Click **Point of sale** (`/pos`). Products with sellable stock are listed.
3. Search for an OTC product (for example a vitamin/antacid/device — anything
   without an Rx badge).
4. Confirm these behaviours:
   - [ ] Product card shows name, SKU, stock and selling price.
   - [ ] Clicking the card adds it to **Current sale** with quantity 1.
   - [ ] Clicking again increments the quantity (never above available stock).
   - [ ] `-` reduces, `+` increases, bin removes the line.
   - [ ] Typing an exact SKU in the search box and pressing **Enter** adds it
         and clears the search.
   - [ ] Cart shows subtotal = total when no discount.
5. Click **Charge GH₵X**.
   - [ ] Dialog opens with one **Cash** line pre-filled with the exact total.
   - [ ] Tendered equals total, Change shows GH₵0.00.
6. Click **Complete sale**.
   - [ ] Redirects to `/sales/<id>?created=1`.
   - [ ] Green banner says **Sale completed.**
   - [ ] Receipt shows pharmacy name/address, sale number `SAL-2026-…`, date,
         cashier, item(s), totals, payment line and footer.
   - [ ] Status badge shows **completed**.
7. Run `node docs/testing/pos-verify.mjs <sale number>`. Every check should PASS.
   Use the sale you just created — the three seeded demo sales use `SEED-OUT-`
   movement references and have no `sale.completed` audit row, so a couple of
   checks are expected to fail on them.

Expected database side effects for this sale:

- `Sale` row with `status = COMPLETED`, `amountPaid = total`, `balanceDue = 0`.
- One `SaleItem` + `SaleItemBatch` per product.
- One `StockMovement` per batch used, `type = SALE`, reference
  `<sale number>-M<n>`, `sourceType = Sale`.
- Batches used are the **earliest-expiring, sellable, active, unexpired**
  batches; no quarantined or expired batch may be touched.
- `Payment` row(s) with `PAY-2026-…` references.
- `AuditLog` row `sale.completed`.
- Batch `availableQty` decreases exactly once.

FEFO spot-check: pick a product with two sellable batches and sell a quantity
smaller than the first batch. The receipt's small batch line under the item must
show the earliest-expiring batch only.

---

## B. Split payment and change

1. Add an OTC item worth, say, GH₵62.00.
2. Charge → **Add payment method**.
3. Enter GH₵30.00 **Cash** and GH₵40.00 **MTN MoMo** (with an optional
   transaction reference).
   - [ ] Tendered GH₵70.00, Change GH₵8.00.
4. Complete the sale.
   - [ ] Receipt lists both payment methods with the reference on MoMo.
   - [ ] `Payment` rows sum to the sale total (62.00), `amountPaid` = 70.00
         (cash tendered) and the receipt shows 8.00 change. Change is not
         recorded as revenue.
5. Negative check: non-cash overpayment.
   - [ ] One MoMo line of GH₵100.00 on a GH₵62.00 sale must fail with
         *"Non-cash payments cannot be more than the sale total."*
   - [ ] No sale row, movement or payment is written.
6. Negative check: underpayment without credit permission (use
   `cashier@mavora.test`).
   - [ ] Underpaying shows *"…you do not have permission to sell on credit."*
   - [ ] No data is written.

---

## C. Credit sale

1. Sign in as `owner@mavora.test` or `manager@mavora.test`.
2. Add items, choose a corporate customer with a credit limit in the cart
   (for example **Tema Oil Refinery Ltd**, limit GH₵5,000).
3. Charge, reduce the cash amount so part of the total is outstanding.
   - [ ] Cart footer/customer hint shows credit limit, outstanding and available.
   - [ ] Dialog shows **Outstanding** (amber), not Change.
   - [ ] Message says the shortfall will be added to the customer's credit balance.
4. Complete the sale.
   - [ ] Sale status is **credit**, `balanceDue > 0`.
   - [ ] Customer `balance` increases by exactly the shortfall.
   - [ ] Receipt shows **Balance due** and, if no deposit, "No payment recorded —
         this sale is fully on credit."
5. Negative checks:
   - [ ] Walk-in customer + shortfall → *"Choose a customer before selling on credit."*
   - [ ] Cashier account + shortfall → permission error, nothing written.
   - [ ] Shortfall above available credit → rejected with a readable message.
   - [ ] Customer with limit 0 (e.g. **Kofi Adu**) → *"has no credit limit"*.

---

## D. Discounts

1. As `cashier@mavora.test` (has `sale:discount`, no override):
   - [ ] A discount input appears on each cart line.
   - [ ] A discount within the limit (profile default 10%) is accepted.
   - [ ] A discount above 10% is rejected by the server with the approval-limit
         message; the cart stays intact and no sale is written.
2. As `technician@mavora.test` (no `sale:discount`):
   - [ ] No discount input is shown.
   - [ ] A hand-crafted payload with a discount is rejected with
         *"You do not have permission to apply discounts."* (server-side check).
3. As `owner@mavora.test` (has override):
   - [ ] Discounts above 10% are accepted.
4. Confirm totals: `subtotal − discountTotal = total`, and line
   `lineTotal = gross − discountAmount`.

---

## E. Prescription gating

No prescriptions are seeded, so these are the expected negatives:

1. Add **Amoxicillin 500mg Capsules** (Rx badge, `PRESCRIPTION_ONLY`).
   - [ ] Cart shows "1 prescription-only line in this cart."
   - [ ] Charge is disabled with *"…no prescriptions are on file yet."*
2. As `cashier@mavora.test`, the prescription select is empty and Rx items
   cannot be sold.
3. Pharmacy-only products (for example **Diclofenac 50mg**, **Omeprazole 20mg**)
   show an info badge but **do not** need a prescription:
   - [ ] They can be added and charged without linking a prescription.
   - [ ] The server accepts the sale (only `PRESCRIPTION_ONLY` and `CONTROLLED`
         are gated).

Optional positive path (creates test data directly in the DB via Prisma Studio
or SQL; delete afterwards if you like):

```sql
-- ids
SELECT id FROM "User" WHERE email = 'owner@mavora.test';
SELECT id, "firstName", "lastName" FROM "Patient" LIMIT 5;
SELECT id, sku FROM "Product" WHERE sku IN ('AMX-500-CAP', 'DZP-5-TAB');

INSERT INTO "Prescription"
  (id, reference, "patientId", "prescriberName", "issuedAt", status, "createdById", "createdAt", "updatedAt")
VALUES
  ('rx_test_amox', 'RX-TEST-AMOX', '<patientId>', 'Dr Ama Boateng', CURRENT_DATE, 'VERIFIED', '<ownerId>', now(), now());

INSERT INTO "PrescriptionItem"
  (id, "prescriptionId", "productId", "dosageInstructions", "quantityPrescribed", "quantityDispensed", "refillsAllowed", "refillsUsed")
VALUES
  ('rxi_test_amox', 'rx_test_amox', '<amoxProductId>', '500mg three times daily for 7 days', 21, 0, 0, 0);
```

Then:
- [ ] Reload `/pos`: the prescription appears in the select.
- [ ] Selling Amoxicillin with that prescription succeeds.
- [ ] `DispensingRecord` rows exist per batch, the prescription item's
      `quantityDispensed` increases, and the prescription status becomes
      `PARTIALLY_DISPENSED` or `DISPENSED`.
- [ ] Selling more than the prescribed quantity is rejected.
- [ ] Selling a different Rx product not on the prescription is rejected.
- [ ] Reusing the same prescription for a second sale is rejected
      (*"already linked to sale…"*).

---

## F. Controlled medicines

1. As `cashier@mavora.test` or `manager@mavora.test`: add **Diazepam 5mg** or
   **Tramadol 50mg**.
   - [ ] Charge blocked with *"Only a registered pharmacist can dispense controlled medicines."*
2. As `pharmacist@mavora.test` with a `VERIFIED` controlled prescription:
   - [ ] Sale succeeds.
   - [ ] `RestrictedMedicineRegister` rows are written (patient name, prescriber,
         quantity, batch, dispenser).
3. As pharmacist with a `RECEIVED` (unverified) controlled prescription:
   - [ ] Blocked with the verification message.

Create the controlled prescription used above (SQL, same pattern as section E):

```sql
INSERT INTO "Prescription"
  (id, reference, "patientId", "prescriberName", "issuedAt", status, "createdById", "createdAt", "updatedAt")
VALUES
  ('rx_test_dzp', 'RX-TEST-DZP', '<patientId>', 'Dr Ama Boateng', CURRENT_DATE, 'VERIFIED', '<pharmacistId>', now(), now());

INSERT INTO "PrescriptionItem"
  (id, "prescriptionId", "productId", "dosageInstructions", "quantityPrescribed", "quantityDispensed", "refillsAllowed", "refillsUsed")
VALUES
  ('rxi_test_dzp', 'rx_test_dzp', '<dzpProductId>', '5mg at night for 5 days', 10, 0, 0, 0);
```

To test the unverified case, set the prescription `status` to `'RECEIVED'`.

---

## G. Stock exclusion and limits

1. Expired batches: pick a product whose stock summary counts only unexpired
   batches (seed marks every 11th product with an expired batch). Sell the full
   sellable quantity.
   - [ ] Sale never uses the expired batch; its `availableQty` is unchanged.
2. Quarantined location: seed puts every 13th product's quarantine stock in
   `loc_quarantine`.
   - [ ] Quarantined units are not counted as sellable and never allocated.
3. Out-of-stock product: seed marks every 9th product out of stock.
   - [ ] It does not appear on the POS product grid.
4. Over-selling:
   - [ ] Increasing quantity stops at available stock in the UI.
   - [ ] A crafted payload above stock is rejected by the server with
         *"Only X … are available for sale."* and writes nothing.
5. Batch depletion:
   - [ ] Selling the last units of a batch sets that batch to `DEPLETED` and
         `availableQty = 0`; the batch disappears from FEFO.

---

## H. Sales history and receipts

1. Go to **Sales** (`/sales`).
   - [ ] Cards show today's revenue, today's sale count, average basket and
         outstanding credit.
   - [ ] Newest sale is first.
   - [ ] Search by sale number and by customer name works.
   - [ ] Status filter and Today / 7 days / 30 days / All time work together.
   - [ ] Pagination appears once there are more than 20 matches.
   - [ ] Credit rows show "GH₵X due" under the total.
2. Open a sale.
   - [ ] Receipt page matches the completed sale and is readable on mobile.
   - [ ] Batch numbers appear under each line.
   - [ ] **Print receipt** opens the browser print dialog.
   - [ ] In print preview: sidebar, top bar, mobile tab bar and page actions are
         hidden; only the receipt content prints.
   - [ ] `?created=1` banner only appears immediately after checkout.
3. Direct URL checks:
   - [ ] `/sales/<unknown-id>` shows the 404 page.
   - [ ] `/sales` as `accountant@mavora.test` is allowed (`sale:read`);
         `/pos` as accountant shows the 403 page.

---

## I. Permissions matrix

| Account | `/pos` | Sell | Discount | Credit | Controlled |
| --- | --- | --- | --- | --- | --- |
| owner | yes | yes | yes | yes | no (not a registered pharmacist) |
| manager | yes | yes | yes | yes | no (not a registered pharmacist) |
| cashier | yes | yes | ≤10% | no | no |
| technician | yes | yes | no | no | no |
| pharmacist | yes | yes | yes | yes | yes (verified Rx) |
| accountant | 403 | — | — | — | — |

Note: controlled dispensing requires the `prescription:dispense` permission **and**
an active `ProfessionalProfile` of type `PHARMACIST`. Only the seeded pharmacist
qualifies; the owner and manager have full business permissions but no clinical
registration, so they are blocked.

- [ ] Sign in as each account and confirm the nav item and page access.
- [ ] Direct POSTs with a forged payload are still permission-checked
      server-side (all actions go through `runAction`).

---

## J. Integrity and audit

Run `node docs/testing/pos-verify.mjs <sale number>` and confirm:

- [ ] Sale totals reconcile (`subtotal − discount + tax = total`).
- [ ] Each `SaleItem` quantity equals the sum of its `SaleItemBatch` rows.
- [ ] Each `SaleItemBatch` has a matching `StockMovement` (`quantityOut`).
- [ ] Allocated batches are unexpired and sellable (FEFO).
- [ ] No batch has negative `availableQty`.
- [ ] `AuditLog` has `sale.completed` for the sale (new POS sales).
- [ ] Payments + credit balance reconcile with the sale total.

Immutability (same as inventory phase, still worth confirming):

```sql
UPDATE "StockMovement" SET "quantityOut" = 999 WHERE "sourceType" = 'Sale';
-- expect: Table StockMovement is append-only; use a compensating record instead
```

Also check Prisma Studio: `Sale`, `SaleItem`, `SaleItemBatch`, `Payment`,
`StockMovement`, `AuditLog`, `Customer.balance` and `StockBatch.availableQty`.

---

## K. Responsive and console checks

- [ ] At ~390px wide: product grid is 2 columns, sticky cart bar sits above the
      bottom tab bar, tapping it opens the cart sheet at 85% height, and the cart
      is usable without horizontal scrolling.
- [ ] Payment dialog fits on mobile; discount and payment inputs are tappable.
- [ ] Tablet (~768px) and desktop (~1280px) layouts look intentional.
- [ ] No console errors on `/pos`, `/sales`, `/sales/[id]` after a full sale.
- [ ] No hydration warnings.
- [ ] Back/forward navigation after a sale does not resubmit the checkout.

---

## Known limitations / intentional scope

- **No prescription capture UI yet (P6).** Rx-only and controlled sales need a
  prescription inserted manually (section E) until then.
- **One sale per prescription** (`Sale.prescriptionId` is unique). Refills are P6.
- **VAT is 0**; prices are treated as VAT-inclusive. Tax configuration is P7.
- **No returns/refunds UI** (P7). Receipts are read-only.
- **No cash-session drawer reconciliation** yet (P7); payments are recorded but
  not tied to a cash session.
- **Batch-level price wins.** Line price is the weighted average of the batch
  prices actually allocated; seeded batches all use the product price, so the
  cart preview matches the receipt.
- **No offline mode** — checkout requires the server.
