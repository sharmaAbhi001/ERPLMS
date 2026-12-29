import { prisma } from "../infrastructure/prisma/prisma.client";

/** The bell opens the matching page of the reader's own portal from this type (frontend lib/notification-link.ts). */
export type NotificationType =
  | "ABSENT"
  | "ATTENDANCE_CORRECTED"
  | "PAYMENT_RECEIVED"
  | "RESULTS_PUBLISHED"
  | "LEAVE_REQUESTED"
  | "LEAVE_DECIDED";

type Message = { title: string; body: string };

/** A message that cannot be written must never undo or fail the work it reports. */
async function quietly(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    console.warn("Notification write failed", error);
  }
}

export function inr(amount: number) {
  return amount.toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 });
}

/** "5 Jan 2026" for a date stored at midnight UTC. */
export function plainDay(date: Date) {
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export async function notifyUsers(userIds: number[], schoolId: number, type: NotificationType, message: Message) {
  if (!userIds.length) return;
  await quietly(() =>
    prisma.appNotification.createMany({
      data: [...new Set(userIds)].map((userId) => ({ userId, schoolId, type, ...message })),
    }),
  );
}

/** Tells each student and their linked parents. `message` gets the student's first name. */
export async function notifyFamilies(studentIds: number[], schoolId: number, type: NotificationType, message: (firstName: string) => Message) {
  if (!studentIds.length) return;
  await quietly(async () => {
    const students = await prisma.student.findMany({
      where: { id: { in: studentIds }, schoolId },
      select: {
        firstName: true,
        user: { select: { id: true, isActive: true } },
        parentStudents: { select: { parent: { select: { user: { select: { id: true, isActive: true } } } } } },
      },
    });
    const data = students.flatMap((s) => {
      const accounts = [s.user, ...s.parentStudents.map((p) => p.parent.user)].filter((u) => u?.isActive);
      return [...new Set(accounts.map((u) => u!.id))].map((userId) => ({ userId, schoolId, type, ...message(s.firstName) }));
    });
    if (data.length) await prisma.appNotification.createMany({ data });
  });
}

/** Active people whose role in this school holds the permission. */
export async function usersWithPermission(schoolId: number, permissionCode: string) {
  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      roles: { some: { role: { schoolId, rolePermissions: { some: { permission: { permissionCode } } } } } },
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
}
