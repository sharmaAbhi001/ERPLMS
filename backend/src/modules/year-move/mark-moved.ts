import type { Prisma } from "../../generated/prisma";

/** Children with a place in the new year are done with the old one. */
export async function markMoved(tx: Prisma.TransactionClient, schoolId: number, toYearId: number) {
  const to = await tx.academicYear.findUniqueOrThrow({ where: { id: toYearId } });
  return tx.studentEnrollment.updateMany({
    where: {
      schoolId, status: "ACTIVE", academicYear: { startDate: { lt: to.startDate } },
      student: { enrollments: { some: { academicYearId: toYearId } } },
    },
    data: { status: "PROMOTED" },
  });
}
