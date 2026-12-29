import { prisma } from "../infrastructure/prisma/prisma.client";

export async function writeAuditLog(input: {
  action: string;
  entityType: string;
  entityId?: string | number | null;
  metadata?: unknown;
  userId?: number | null;
  organizationId?: number | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId != null ? String(input.entityId) : null,
        metadata: input.metadata as object | undefined,
        userId: input.userId ?? null,
        organizationId: input.organizationId ?? null,
      },
    });
  } catch (error) {
    console.warn("Audit log write failed", error);
  }
}
