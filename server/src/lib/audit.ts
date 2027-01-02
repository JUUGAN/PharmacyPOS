import { Prisma, PrismaClient } from "@prisma/client";
import prisma from "./prisma";

// Accepts an optional transaction client so callers can write the audit log
// atomically inside an existing transaction.
export async function logAudit(
  userId: string | null | undefined,
  action: string,
  entityType: string,
  entityId?: string,
  details?: Record<string, unknown>,
  branchId?: string | null,
  db?: Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">,
): Promise<void> {
  const client = (db ?? prisma) as PrismaClient;
  try {
    await client.auditLog.create({
      data: {
        userId: userId ?? null,
        action,
        entityType,
        entityId: entityId ?? null,
        details: details ? (details as Prisma.InputJsonValue) : Prisma.DbNull,
        branchId: branchId ?? null,
      },
    });
  } catch (err) {
    console.warn("[AuditLog] Write failed:", (err as Error).message);
  }
}
