import "server-only";

import type { Prisma } from "@/generated/prisma/client";

/**
 * Allocates the next human-readable document number for a counter
 * (`SAL-2026-000004`). Uses a single UPDATE ... RETURNING so concurrent
 * requests can never receive the same number.
 */
export async function nextDocumentNumber(
  tx: Prisma.TransactionClient,
  key: string,
  fallbackPrefix: string,
): Promise<string> {
  await tx.$executeRaw`
    INSERT INTO "DocumentCounter" ("key", "prefix", "nextValue", "updatedAt")
    VALUES (${key}, ${fallbackPrefix}, 1, NOW())
    ON CONFLICT ("key") DO NOTHING
  `;

  const rows = await tx.$queryRaw<{ prefix: string; nextValue: number }[]>`
    UPDATE "DocumentCounter"
    SET "nextValue" = "nextValue" + 1, "updatedAt" = NOW()
    WHERE "key" = ${key}
    RETURNING "prefix", "nextValue"
  `;

  const counter = rows[0];
  if (!counter) {
    throw new Error(`Document counter "${key}" could not be allocated.`);
  }

  const sequence = counter.nextValue - 1;
  const year = new Date().getUTCFullYear();
  return `${counter.prefix}-${year}-${String(sequence).padStart(6, "0")}`;
}
