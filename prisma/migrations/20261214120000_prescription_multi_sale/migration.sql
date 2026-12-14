-- Partial dispensing and refills: a prescription may now be settled across
-- more than one sale, so the one-to-one link becomes one-to-many.
DROP INDEX IF EXISTS "Sale_prescriptionId_key";

CREATE INDEX IF NOT EXISTS "Sale_prescriptionId_idx" ON "Sale"("prescriptionId");
