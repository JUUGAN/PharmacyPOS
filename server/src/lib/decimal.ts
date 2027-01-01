import { Prisma } from "@prisma/client";

/**
 * Convert a Prisma Decimal (or plain number / null / undefined) to a JS number.
 * Use this wherever a Decimal field read from the DB is used in arithmetic.
 */
export const toN = (d: Prisma.Decimal | number | null | undefined): number =>
  d == null ? 0 : Number(d);
