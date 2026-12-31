import { Prisma } from "@prisma/client";
import prisma from "./prisma";

export async function logAudit(
  userId: string | null | undefined,
  action: string,
  entityType: string,
  entityId?: string,
  details?: Record<string, unknown>,
  branchId?: string | null,
): Promise<void> {
  try {
    await prisma.auditLog.create({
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
