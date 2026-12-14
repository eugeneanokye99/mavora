# P6 — Prescriptions test plan

Status: **ready for review**. Nothing in this phase has been type-checked, built
or run by the agent. Run the checks below locally and report anything that fails.

Scope: patient directory with allergies, prescription capture and editing, the
received → verified → dispensed state machine, rejection/cancellation, POS
prescription prefill and partial dispensing across multiple sales, and the
restricted medicine register view for controlled medicines.

This phase includes a schema change. **Run the migration before testing:**

```
npm run db:migrate
```

That applies `20261214120000_prescription_multi_sale` (a prescription may now be
settled across several sales) and regenerates the Prisma client. `npm run db:seed`
is still idempotent.

---

## 0. Prerequisites

1. Start the local database (Prisma Postgres, usually already running):
   ```
   npx prisma dev
   ```
2. Apply the migration and regenerate the client (see above).
3. Start the app:
   ```
   cmd /c npx next dev --port 3000
   ```
4. Test accounts (password `Password123!`):

   | Purpose | Email | Clinical rights |
   | --- | --- | --- |
   | Full access | `owner@mavora.test` | all prescription + patient rights |
   | Manager | `manager@mavora.test` | all prescription + patient rights |
   | Pharmacist | `pharmacist@mavora.test` | read/create/verify/dispense, patients read/write |
   | Technician | `technician@mavora.test` | read/dispense only, patients read only |
   | Cashier | `cashier@mavora.test` | patients **read only**, no prescriptions |
   | Inventory buyer | `inventory@mavora.test` | no clinical rights (403) |
   | Accounts | `accountant@mavora.test` | no clinical rights (403) |

5. Open DevTools → Console for the whole run. **Expected: zero errors and zero
   React/Base UI warnings.**
6. Optional inspection: `npm run db:studio` and open `Patient`,
   `PatientAllergy`, `Prescription`, `PrescriptionItem`, `DispensingRecord`,
   `RestrictedMedicineRegister`, `Sale`, `SaleItemBatch` and `AuditLog`.

Seeded state:
- Six patients, `PAT-0001` … `PAT-0006`.
- **No prescriptions, dispensing records or register entries.** The screening
  screens start empty, so empty states are part of the test.
- Controlled medicines for the register test: **Tramadol 50mg** and
  **Diazepam 5mg**.
- Prescription-only examples: Amoxicillin, Co-amoxiclav, Azithromycin,
  Ciprofloxacin, Metronidazole, Artemether/Lumefantrine, Amlodipine, Metformin,
  Insulin, Salbutamol.

Expected references: new patients continue at `PAT-0007`; prescriptions use
`RX-2026-000001` (year = current year).

---

## A. Patients

### A1. List, filters and empty state

1. Sign in as `owner@mavora.test`.
2. Open **Patients → Patients** (`/patients`).
   - [ ] KPI row shows total patients, new this month, allergy alerts and
         linked customers.
   - [ ] Six seeded patients are listed with reference, contact, age/gender,
         customer link and prescription count.
3. Search by first name, last name, reference (`PAT-0003`), phone fragment and
   NHIS number.
   - [ ] Results narrow to matches; **Reset** restores the list.
4. Filter by customer link (linked / no customer account).
   - [ ] Filter combines with search and survives pagination.
5. Force the empty state with a nonsense search.
   - [ ] Empty panel offers **Clear filters**.

### A2. Create a patient

1. Click **New patient**.
   - [ ] Form opens with a **Register patient** button and no reference field.
2. Submit with both names empty.
   - [ ] Inline errors name the missing fields; entered values are preserved.
3. Pick a future date of birth and submit.
   - [ ] Error: “Date of birth cannot be in the future.”
4. Create a valid patient (e.g. “Kofi Mensah”, gender Male, phone, no customer).
   - [ ] Redirects to the patient page with a green **Patient registered** banner.
   - [ ] Reference is the next `PAT-####` and does not collide with seeded ones.
   - [ ] KPIs on `/patients` increase.
5. Create a second patient linked to a customer (e.g. the seeded walk-in
   customer) and confirm the customer link and “Linked customers” KPI update.
6. Check the audit trail (`/audit`) for a `patient.created` entry.

### A3. Edit, allergies and history

1. Open the patient, click **Edit**, change the phone and notes, save.
   - [ ] Green **Patient updated** banner; audit shows `patient.updated`.
2. On the patient page, add an allergy (e.g. Penicillin, reaction “Rash”,
   severity Severe).
   - [ ] The allergy appears in the list and a red **Allergy alert** banner
         appears with the allergen.
   - [ ] `Allergy alerts` KPI on the list increases.
   - [ ] Audit shows `patient.allergy_added`.
3. Remove the allergy with the confirmation dialog.
   - [ ] Banner disappears; audit shows `patient.allergy_removed`.
4. Re-add at least one allergy for the patient you will use in part B.
5. Confirm **Prescription history** and **Sales** panels show empty states for a
   new patient.

---

## B. Prescriptions

### B1. Capture

1. From the patient page click **New prescription** (or **New prescription** on
   `/prescriptions`).
   - [ ] The patient is preselected when arriving from the patient page.
   - [ ] Date issued defaults to today.
2. Submit with no medicine.
   - [ ] Error asks for at least one prescribed medicine.
3. Add a medicine, leave dosage blank, submit.
   - [ ] The browser blocks the submission and flags the dosage field (or a
         server error appears above the medicine list); the selected medicine
         and other values are kept (the form refills itself).
4. Add the same medicine twice.
   - [ ] Error: “Each medicine can only appear once. Increase its quantity
         instead.”
5. Set a future date issued and submit.
   - [ ] Error: “The prescription date cannot be in the future.”
6. Fill a valid prescription:
   - Patient with the recorded allergy.
   - Prescriber “Dr. Ama Mensah”, qualification `MBChB`, registration, contact.
   - Two prescription-only medicines, e.g. Amoxicillin (21 units, 7 days,
     1 refill) and Metronidazole (15 units, 5 days, no refill).
   - Click **Capture prescription**.
   - [ ] Redirects to the prescription detail with a green **Prescription
         captured** banner.
   - [ ] Status badge shows **Received**.
   - [ ] Reference is `RX-2026-000001`.
   - [ ] The red allergy alert banner is visible.
   - [ ] Items show remaining quantities, dosage, duration and refill text.

### B2. Edit a received prescription

1. While the prescription is **Received**, click **Edit**.
   - [ ] All values round-trip (patient, prescriber, date, lines, dosage,
         quantity, duration, refills).
2. Change a quantity and add a third medicine; save.
   - [ ] Green **Prescription updated** banner; totals update; audit shows
         `prescription.updated`.
3. Try a direct URL to `/prescriptions/<id>/edit` after verification (part B3).
   - [ ] Redirects back to the detail page; the edit form is not reachable.

### B3. Verify, reject, cancel

1. On a **Received** prescription, click **Verify** and confirm.
   - [ ] Status becomes **Verified**; “Verified …” hint and verifier name show.
   - [ ] Audit shows `prescription.verified`.
   - [ ] The **Edit** button disappears.
   - [ ] KPI “Awaiting verification” decreases and “Ready to dispense”
         increases on `/prescriptions`.
2. Capture a second prescription and reject it with a reason.
   - [ ] Status **Rejected**; reason is appended to the notes as
         `[Rejected by …]`.
   - [ ] Audit shows `prescription.rejected`.
   - [ ] A rejected prescription cannot be verified, rejected again, cancelled
         or dispensed (POS no longer lists it).
3. Capture a third prescription, verify it, then cancel it with a reason.
   - [ ] Status **Cancelled**; audit shows `prescription.cancelled`.
   - [ ] Cancelling is refused once anything has been dispensed (check the
         message after a partial fill in part C).
4. Try verifying an already-verified prescription from a stale tab.
   - [ ] Readable error, no crash.

### B4. List and filters

1. Open `/prescriptions`.
   - [ ] KPIs reflect received / verified / partial / dispensed this month.
   - [ ] Rows show reference, patient, prescriber, medicine count and status.
2. Search by reference, patient name and prescriber.
3. Filter by status.
   - [ ] Filters combine and survive pagination.
4. As `technician@mavora.test`:
   - [ ] `/prescriptions` is readable, but **New prescription**, **Edit**,
         **Verify**, **Reject** and **Cancel** are hidden.

---

## C. Dispensing at the POS

### C1. Prefill from the prescription

1. As `pharmacist@mavora.test` (or owner), open the verified prescription and
   click **Dispense at POS**.
   - [ ] POS opens with that prescription already selected in the prescription
         dropdown.
   - [ ] The **Add N prescribed items (remaining)** button is shown.
2. Click it.
   - [ ] Every remaining medicine is added to the cart with the remaining
         quantity (rounded down to whole units), capped by shelf stock.
   - [ ] Adding again does not double the cart lines.

### C2. Partial fill (multiple sales per prescription)

1. Reduce one line so only part of that medicine is sold, keep the other full,
   collect cash and complete the sale.
   - [ ] Sale completes and redirects to the receipt.
2. Return to the prescription.
   - [ ] Status is **Partially dispensed**.
   - [ ] Dispensing history lists batch number, expiry, quantity, time and
         pharmacist.
   - [ ] Sales panel lists the sale with its total.
   - [ ] Remaining quantities reflect only what was sold.
   - [ ] KPI “Outstanding” and the per-item progress bar update.
3. Open POS again via **Dispense at POS** and dispense the remainder.
   - [ ] A **second sale** is allowed for the same prescription (this is new in
         P6 — the old one-sale limit is gone).
   - [ ] Status becomes **Dispensed**; outstanding is 0; progress bars full.
4. Check `/inventory/movements` and `/inventory/batches`.
   - [ ] Stock left in FEFO order; sale movements reference the sale.
5. Check `/audit`.
   - [ ] Each `sale.completed` entry records the prescription reference.

### C3. Gating still works

1. Build a cart with a prescription-only medicine and no prescription.
   - [ ] **Complete sale** blocks with “Choose a prescription for the
     prescription-only items in this cart.”
2. Link a prescription that does not contain that medicine.
   - [ ] Blocks with “<medicine> is not on prescription <ref>.”
3. Link a prescription but add only OTC items.
   - [ ] Blocks with “This cart has no prescription-only items. Remove the
     prescription link.”
4. Add more than the remaining prescribed quantity and try to sell.
   - [ ] Server refuses with the prescribed/remaining cap message.
5. Sell a prescription medicine from a prescription that is still **Received**
   (not verified).
   - [ ] Non-controlled prescription-only medicine is allowed (P4 policy).
   - [ ] Controlled medicine is blocked until a pharmacist verifies.
6. As `technician@mavora.test`, add Tramadol or Diazepam and try to sell.
   - [ ] Blocked: only a registered pharmacist can dispense controlled
         medicines.

### C4. Controlled register

1. As the pharmacist, capture and verify a prescription for Tramadol (or
   Diazepam), then dispense it at the POS.
   - [ ] The sale completes and a `RestrictedMedicineRegister` row is written.
   - [ ] The prescription detail shows the **Restricted medicine register**
         panel with medicine, quantity, time and pharmacist.
   - [ ] `/audit` shows the sale with the prescription reference.

---

## D. Permissions and access (summary)

| Route / action | owner / manager | pharmacist | technician | cashier | inventory / accountant |
| --- | --- | --- | --- | --- | --- |
| `/patients` | read/write | read/write | read | read | 403 |
| `/prescriptions` | read | read | read | 403 | 403 |
| Capture / edit prescription | yes | yes | no | no | no |
| Verify / reject / cancel | yes | yes | no | no | no |
| Add / remove allergy | yes | yes | no | no | no |
| Dispense at POS | yes | yes (incl. controlled) | yes (**not** controlled) | OTC only — no prescription access | no |

Also check:
- [ ] Navigating to a hidden route by URL shows the branded 403 page, not a
      crash or a redirect loop.
- [ ] A direct Server Action without the permission returns a readable error
      (e.g. verify from a stale tab after switching to cashier).
- [ ] Signing out and hitting a clinical URL redirects to login.
- [ ] Cashier can read patients but cannot reach prescriptions.

---

## E. Data integrity checks (Studio or SQL)

- [ ] Every new patient reference matches `PAT-[0-9]{4}` and is unique.
- [ ] `PrescriptionItem.quantityDispensed` equals the sum of its
      `DispensingRecord.quantity` rows and never exceeds
      `quantityPrescribed`.
- [ ] `DispensingRecord.saleId` points at the sale that caused the dispense.
- [ ] `RestrictedMedicineRegister.patientName` and `prescriberName` match the
      prescription; `saleId` and `prescriptionId` are populated.
- [ ] A prescription can have several `Sale` rows (`Sale.prescriptionId` is no
      longer unique — the new index exists).
- [ ] `Prescription.status` is `DISPENSED` only when every item is fully
      dispensed; otherwise `PARTIALLY_DISPENSED`.
- [ ] Updating or deleting a `StockMovement` or `AuditLog` row is still rejected
      by the database trigger.
- [ ] Every patient/prescription write has a matching `AuditLog` row with the
      correct entity id.

Suggested SQL (read-only):

```sql
SELECT p.reference, p.status,
       i."quantityPrescribed", i."quantityDispensed",
       COALESCE(SUM(d.quantity), 0) AS dispensed_records
FROM "Prescription" p
JOIN "PrescriptionItem" i ON i."prescriptionId" = p.id
LEFT JOIN "DispensingRecord" d ON d."prescriptionItemId" = i.id
GROUP BY p.id, i.id
ORDER BY p."createdAt" DESC;

SELECT s."number", s."prescriptionId", s.total, s.status
FROM "Sale" s
WHERE s."prescriptionId" IS NOT NULL
ORDER BY s."soldAt" DESC;

SELECT r."dispensedAt", pr.name, r.quantity, r."patientName", r."prescriberName"
FROM "RestrictedMedicineRegister" r
JOIN "Product" pr ON pr.id = r."productId"
ORDER BY r."dispensedAt" DESC;

SELECT indexname FROM pg_indexes
WHERE tablename = 'Sale' AND indexname LIKE '%prescriptionId%';
```

---

## F. Regression checks

- [ ] POS still sells OTC medicines with no prescription selected.
- [ ] Split payments, cash change and credit limits behave exactly as in P4.
- [ ] Sales history, receipt print and the `.no-print` layout are unchanged.
- [ ] Inventory, batches, movements and procurement screens still load for
      owner/manager.
- [ ] Dashboard KPIs load for every role.
- [ ] Mobile viewport (375 px): patient/prescription tables scroll horizontally;
      the prescription form stacks; the cart and payment dialog fit.
- [ ] Dark mode: form surfaces, allergy/controlled warnings, progress bars and
      badges remain legible.
- [ ] Console is clean after completing every flow above.

---

## G. Known limitations in P6 (expected)

- **Refills are recorded only.** `refillsAllowed` is stored and shown, but a
  sale is still capped by `quantityPrescribed − quantityDispensed`; there is no
  automatic refill counter or extra allowance yet.
- Prescriptions never change to **EXPIRED** automatically; the status exists but
  must be set in a later job/automation.
- No prescription document upload/attachment UI yet (schema model exists).
- No label printing or counselling notes beyond `dosageInstructions`.
- The POS adds remaining quantities as whole units (it rounds down); a
  prescription for a fractional quantity is dispensed in whole units.
- Controlled-register entries are visible on the prescription detail only; there
  is no standalone register report yet.
- No patient merge/deduplication; a duplicate patient must be edited manually.

If any check fails, capture the route, the account, the exact message and the
console output, then send it back before P7 begins.
