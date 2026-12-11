/**
 * Read-only POS verification.
 *
 * Usage:
 *   node docs/testing/pos-verify.mjs SAL-2026-000004
 *   node docs/testing/pos-verify.mjs <sale id>
 *
 * It never writes. It checks totals, FEFO allocation, batch movements,
 * payments, credit balance and the audit entry, then prints PASS/FAIL lines.
 */

import fs from "node:fs";
import path from "node:path";
import pg from "pg";

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;

  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) {
    throw new Error("DATABASE_URL is not set and .env was not found.");
  }

  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*DATABASE_URL\s*=\s*(.+?)\s*$/);
    if (match) return match[1].replace(/^["']|["']$/g, "");
  }

  throw new Error("DATABASE_URL was not found in .env.");
}

const reference = process.argv[2];
if (!reference) {
  console.error("Usage: node docs/testing/pos-verify.mjs <sale number or id>");
  process.exit(2);
}

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok: Boolean(ok), detail });
}

function num(value) {
  return Number(value ?? 0);
}

function approx(a, b, tolerance = 0.011) {
  return Math.abs(num(a) - num(b)) <= tolerance;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

const client = new pg.Client({ connectionString: loadDatabaseUrl() });

try {
  await client.connect();

  const saleResult = await client.query(
    `SELECT s.id, s.number, s.status::text AS status, s."soldAt",
            s.subtotal::text AS subtotal, s."discountTotal"::text AS "discountTotal",
            s."taxTotal"::text AS "taxTotal", s.total::text AS total,
            s."amountPaid"::text AS "amountPaid", s."balanceDue"::text AS "balanceDue",
            s."customerId", s."prescriptionId",
            u.name AS "cashierName", c.name AS "customerName"
     FROM "Sale" s
     JOIN "User" u ON u.id = s."cashierId"
     LEFT JOIN "Customer" c ON c.id = s."customerId"
     WHERE s.number = $1 OR s.id = $1`,
    [reference],
  );

  const sale = saleResult.rows[0];
  if (!sale) {
    console.error(`No sale found for "${reference}".`);
    process.exit(1);
  }

  const itemsResult = await client.query(
    `SELECT si.id, si."productId", si.description, si.quantity::text AS quantity,
            si."unitPrice"::text AS "unitPrice",
            si."discountAmount"::text AS "discountAmount",
            si."lineTotal"::text AS "lineTotal", p.sku
     FROM "SaleItem" si
     JOIN "Product" p ON p.id = si."productId"
     WHERE si."saleId" = $1
     ORDER BY si.id`,
    [sale.id],
  );

  const items = itemsResult.rows;
  const itemIds = items.map((item) => item.id);

  const allocationsResult = await client.query(
    `SELECT sib."saleItemId", sib.quantity::text AS quantity,
            sib."unitPrice"::text AS "unitPrice",
            b.id AS "batchId", b."batchNumber", b."expiryDate"::text AS "expiryDate",
            b."availableQty"::text AS "availableQty", b.status::text AS status,
            l."isSellable"
     FROM "SaleItemBatch" sib
     JOIN "StockBatch" b ON b.id = sib."batchId"
     JOIN "StockLocation" l ON l.id = b."locationId"
     WHERE sib."saleItemId" = ANY($1::text[])
     ORDER BY sib."saleItemId"`,
    [itemIds.length > 0 ? itemIds : [""]],
  );

  const allocations = allocationsResult.rows;

  const movementsResult = await client.query(
    `SELECT reference, type::text AS type, "quantityOut"::text AS "quantityOut",
            "balanceAfter"::text AS "balanceAfter", "batchId"
     FROM "StockMovement"
     WHERE "sourceType" = 'Sale' AND "sourceId" = $1
     ORDER BY reference`,
    [sale.id],
  );
  const movements = movementsResult.rows;

  const paymentsResult = await client.query(
    `SELECT reference, method::text AS method, amount::text AS amount, status::text AS status
     FROM "Payment"
     WHERE "saleId" = $1
     ORDER BY "paidAt"`,
    [sale.id],
  );
  const payments = paymentsResult.rows;

  const auditResult = await client.query(
    `SELECT action, summary
     FROM "AuditLog"
     WHERE "entityType" = 'Sale' AND "entityId" = $1
     ORDER BY "createdAt" DESC
     LIMIT 1`,
    [sale.id],
  );
  const audit = auditResult.rows[0];

  console.log("");
  console.log(`Sale ${sale.number}  ·  ${sale.status}  ·  ${new Date(sale.soldAt).toISOString()}`);
  console.log(`Customer: ${sale.customerName ?? "Walk-in"}   Cashier: ${sale.cashierName}`);
  console.log(`Items: ${items.length}   Allocations: ${allocations.length}   Payments: ${payments.length}`);
  console.log("-".repeat(72));

  // Totals
  check(
    "subtotal - discount + tax equals total",
    approx(num(sale.subtotal) - num(sale.discountTotal) + num(sale.taxTotal), sale.total),
    `subtotal ${sale.subtotal}, discount ${sale.discountTotal}, tax ${sale.taxTotal}, total ${sale.total}`,
  );

  // Line items
  let lineTotalSum = 0;
  let lineDiscountSum = 0;
  for (const item of items) {
    lineTotalSum += num(item.lineTotal);
    lineDiscountSum += num(item.discountAmount);
    const expected = num(item.quantity) * num(item.unitPrice) - num(item.discountAmount);
    check(
      `line ${item.sku} total reconciles`,
      approx(expected, item.lineTotal),
      `${item.quantity} × ${item.unitPrice} − ${item.discountAmount} vs ${item.lineTotal}`,
    );

    const itemAllocations = allocations.filter((entry) => entry.saleItemId === item.id);
    if (itemAllocations.length > 0) {
      const allocated = itemAllocations.reduce((sum, entry) => sum + num(entry.quantity), 0);
      check(
        `line ${item.sku} quantity equals allocated batches`,
        approx(allocated, item.quantity, 0.0011),
        `item ${item.quantity}, allocated ${allocated.toFixed(3)}`,
      );
    }
  }

  check(
    "sale subtotal equals line totals before discount",
    approx(lineTotalSum + lineDiscountSum, sale.subtotal),
    `lines ${lineTotalSum.toFixed(2)} + discount ${lineDiscountSum.toFixed(2)}, subtotal ${sale.subtotal}`,
  );

  check(
    "sale discount equals sum of line discounts",
    approx(lineDiscountSum, sale.discountTotal),
    `lines ${lineDiscountSum.toFixed(2)}, sale ${sale.discountTotal}`,
  );

  // Payment reconciliation (CUSTOMER_CREDIT is not a tender)
  const paid = payments
    .filter((payment) => payment.method !== "CUSTOMER_CREDIT")
    .reduce((sum, payment) => sum + num(payment.amount), 0);
  const change = Math.max(0, num(sale.amountPaid) - num(sale.total));
  check(
    "recorded payments + credit balance reconcile with total",
    approx(paid + num(sale.balanceDue), sale.total),
    `payments ${paid.toFixed(2)} + balance ${sale.balanceDue} vs total ${sale.total}`,
  );
  check(
    "amount paid minus change equals recorded payments",
    approx(num(sale.amountPaid) - change, paid),
    `amountPaid ${sale.amountPaid} − change ${change.toFixed(2)} vs payments ${paid.toFixed(2)}`,
  );

  if (num(sale.balanceDue) > 0) {
    if (sale.customerId) {
      const customerResult = await client.query(
        `SELECT balance::text AS balance FROM "Customer" WHERE id = $1`,
        [sale.customerId],
      );
      const balance = customerResult.rows[0]?.balance ?? "0";
      check(
        "customer balance covers the credit on this sale",
        num(balance) + 0.001 >= num(sale.balanceDue),
        `customer balance ${balance}, sale balance due ${sale.balanceDue}`,
      );
    } else {
      check("credit sale has a customer", false, "balanceDue > 0 but customerId is null");
    }
  }

  // Allocations vs batch movements
  const allocatedByBatch = new Map();
  for (const allocation of allocations) {
    allocatedByBatch.set(
      allocation.batchId,
      (allocatedByBatch.get(allocation.batchId) ?? 0) + num(allocation.quantity),
    );
  }

  const movedByBatch = new Map();
  for (const movement of movements) {
    movedByBatch.set(
      movement.batchId,
      (movedByBatch.get(movement.batchId) ?? 0) + num(movement.quantityOut),
    );
  }

  for (const [batchId, allocated] of allocatedByBatch) {
    const moved = movedByBatch.get(batchId) ?? 0;
    const batch = allocations.find((entry) => entry.batchId === batchId);
    check(
      `batch ${batch?.batchNumber ?? batchId} movement matches allocation`,
      approx(moved, allocated, 0.0011),
      `allocated ${allocated.toFixed(3)}, moved out ${moved.toFixed(3)}`,
    );
  }

  // Batch safety
  for (const allocation of allocations) {
    check(
      `batch ${allocation.batchNumber} expiry is in the future`,
      allocation.expiryDate.slice(0, 10) > todayIso(),
      `${allocation.expiryDate.slice(0, 10)}`,
    );
    check(
      `batch ${allocation.batchNumber} is sellable`,
      allocation.isSellable === true && allocation.status !== "QUARANTINED",
      `location sellable=${allocation.isSellable}, status=${allocation.status}`,
    );
    check(
      `batch ${allocation.batchNumber} balance is not negative`,
      num(allocation.availableQty) >= 0,
      `available ${allocation.availableQty}`,
    );
  }

  // FEFO: nothing still available may expire before something we sold
  const productIds = [...new Set(items.map((item) => item.productId))];
  for (const productId of productIds) {
    const sellableRemaining = await client.query(
      `SELECT b.id, b."batchNumber", b."expiryDate"::text AS "expiryDate",
              b."availableQty"::text AS "availableQty"
       FROM "StockBatch" b
       JOIN "StockLocation" l ON l.id = b."locationId"
       WHERE b."productId" = $1
         AND b.status = 'ACTIVE'
         AND b."availableQty" > 0
         AND b."expiryDate" > CURRENT_DATE
         AND l."isSellable" = true
         AND l."isActive" = true`,
      [productId],
    );

    const productAllocations = allocations.filter((entry) =>
      items.some((item) => item.id === entry.saleItemId && item.productId === productId),
    );
    if (productAllocations.length === 0) continue;

    const allocatedIds = new Set(productAllocations.map((entry) => entry.batchId));
    const soldExpiries = productAllocations.map((entry) => entry.expiryDate.slice(0, 10));
    const latestSoldExpiry = soldExpiries.sort().at(-1);
    const remaining = sellableRemaining.rows.filter((row) => !allocatedIds.has(row.id));

    if (remaining.length > 0) {
      const earliestRemaining = remaining
        .map((row) => row.expiryDate.slice(0, 10))
        .sort()[0];
      const sku = items.find((item) => item.productId === productId)?.sku ?? productId;
      check(
        `FEFO respected for ${sku}`,
        latestSoldExpiry <= earliestRemaining,
        `latest sold expires ${latestSoldExpiry}, earliest unsold expires ${earliestRemaining}`,
      );
    }
  }

  // Audit
  if (audit) {
    check("audit entry sale.completed exists", audit.action === "sale.completed", audit.summary);
  } else {
    check("audit entry sale.completed exists", false, "missing (expected for sales created before P4)");
  }

  const referencePrefix = movements.every((movement) =>
    movement.reference.startsWith(sale.number),
  );
  if (movements.length > 0) {
    check(
      "movement references use the sale number",
      referencePrefix,
      movements.map((movement) => movement.reference).join(", "),
    );
  }

  console.log("");
  for (const entry of checks) {
    console.log(`${entry.ok ? "PASS" : "FAIL"}  ${entry.label}${entry.detail ? `  —  ${entry.detail}` : ""}`);
  }

  const failed = checks.filter((entry) => !entry.ok).length;
  console.log("-".repeat(72));
  console.log(`${checks.length - failed} passed, ${failed} failed`);
  process.exitCode = failed > 0 ? 1 : 0;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
