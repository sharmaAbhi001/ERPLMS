import { prisma } from "../infrastructure/prisma/prisma.client";

export async function emitDomainEvent(input: {
  eventType: string;
  organizationId?: number | null;
  schoolId?: number | null;
  academicYearId?: number | null;
  actorId?: number | null;
  entityType: string;
  entityId: string | number;
  metadata?: unknown;
}) {
  try {
    await prisma.domainEvent.create({
      data: {
        eventType: input.eventType,
        organizationId: input.organizationId ?? null,
        schoolId: input.schoolId ?? null,
        academicYearId: input.academicYearId ?? null,
        actorId: input.actorId ?? null,
        entityType: input.entityType,
        entityId: String(input.entityId),
        metadata: input.metadata as object | undefined,
      },
    });
  } catch (error) {
    console.warn("Domain event write failed", error);
  }
}
