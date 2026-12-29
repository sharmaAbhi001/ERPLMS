import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

export const testDbUrl = process.env.TEST_DATABASE_URL ?? "";
export const isLocalDb = /@(127\.0\.0\.1|localhost)[:/]/.test(testDbUrl);

type Prisma = typeof import("../src/infrastructure/prisma/prisma.client").prisma;
type Who = { id: number; permissions?: string[]; roles?: string[]; level?: string; superAdmin?: boolean; sid?: number };

const address = { phoneNumber: "0", address: "-", city: "-", state: "-", zipCode: "-", country: "-" };
const guardian = { fatherName: "-", motherName: "-", guardianName: "-", guardianPhoneNumber: "-", guardianEmail: "-", guardianAddress: "-", guardianCity: "-", guardianState: "-", guardianZipCode: "-", guardianCountry: "-" };

/** A new organization and school of its own, so nothing seeded is touched. `close` removes it all. */
export async function openSchool(env: Record<string, string> = {}) {
  Object.assign(process.env, { DATABASE_URL: testDbUrl, REDIS_URL: "", RESEND_API_KEY: "", ...env });
  const { prisma } = (await import("../src/infrastructure/prisma/prisma.client")) as { prisma: Prisma };
  const jwt = await import("../src/common/jwt");
  const { createApp } = await import("../src/app");
  const server: Server = createApp().listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const tag = `t${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const org = await prisma.organization.create({ data: { name: tag, slug: tag } });
  const plan = await prisma.plan.findFirstOrThrow({ where: { planCode: "ENTERPRISE" } });
  await prisma.organizationSubscription.create({ data: { organizationId: org.id, planId: plan.id, status: "ACTIVE", expiresAt: new Date(Date.now() + 86_400_000 * 300) } });
  const school = await prisma.school.create({ data: { schoolName: tag, schoolCode: tag, organizationId: org.id } });
  const year = await prisma.academicYear.create({
    data: { schoolId: school.id, academicYear: "2026-27", academicYearCode: "2026-27", startDate: new Date("2026-04-01"), endDate: new Date("2027-03-31"), status: "ACTIVE", isCurrent: true },
  });
  let n = 0;
  const user = async () => (await prisma.user.create({ data: { emailId: `${tag}-${++n}@test.local`, password: "x", organizationId: org.id, schoolId: school.id } })).id;
  const cls = (className: string, sections: string[]) =>
    prisma.class.create({ data: { className, classCode: className.replace(/\W/g, "").toUpperCase(), schoolId: school.id, sections: { create: sections.map((s) => ({ sectionName: s, sectionCode: s })) } }, include: { sections: true } });
  const parent = async (firstName: string) => prisma.parent.create({ data: { userId: await user(), schoolId: school.id, firstName, lastName: "Parent", email: `${tag}-p${n}@test.local`, ...address } });
  const child = async (firstName: string, at: { classId: number; sectionId: number }, o: { parentId?: number; born?: string; roll?: string } = {}) => {
    const student = await prisma.student.create({
      data: { schoolId: school.id, userId: await user(), firstName, lastName: "Test", dateOfBirth: new Date(o.born ?? "2015-01-01"), gender: "FEMALE", email: `${tag}-s${n}@test.local`, ...address, ...guardian, ...(o.parentId ? { parentStudents: { create: { parentId: o.parentId } } } : {}) },
    });
    return prisma.studentEnrollment.create({ data: { rollNumber: o.roll ?? `R${n}`, admissionDate: year.startDate, studentId: student.id, academicYearId: year.id, schoolId: school.id, ...at }, include: { student: true } });
  };
  const token = (w: Who) =>
    jwt.signAccessToken({ sub: w.id, emailId: "t@t.test", accessLevel: (w.level ?? "SCHOOL") as never, organizationId: org.id, schoolId: school.id, academicYearId: year.id, roleCodes: w.roles ?? ["SCHOOL_ADMIN"], permissions: w.permissions ?? [], sid: w.sid });
  const call = async (w: Who, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) => {
    const form = body instanceof FormData;
    const res = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token(w)}`, ...(form ? {} : { "content-type": "application/json" }), ...extra }, body: form ? body : body ? JSON.stringify(body) : undefined });
    const json = (await res.json().catch(() => ({}))) as { data?: any; message?: string };
    return { status: res.status, data: json.data, message: json.message, headers: res.headers };
  };
  const close = async () => {
    await prisma.auditLog.deleteMany({ where: { organizationId: org.id } });
    await prisma.domainEvent.deleteMany({ where: { schoolId: school.id } });
    await prisma.student.deleteMany({ where: { schoolId: school.id } });
    await prisma.school.delete({ where: { id: school.id } });
    await prisma.user.deleteMany({ where: { emailId: { startsWith: tag } } });
    await prisma.organization.delete({ where: { id: org.id } });
    server.close();
    await prisma.$disconnect();
  };
  return { prisma, base, tag, org, school, year, user, cls, parent, child, token, call, close };
}
export type TestSchool = Awaited<ReturnType<typeof openSchool>>;
