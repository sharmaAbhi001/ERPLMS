/** Runs against the local database filled by prisma/seed-org-test.ts; skipped without it. */
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL ?? "";
const local = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

describe.skipIf(!local)("organization reports", () => {
  let server: Server;
  let base = "";
  let prisma: typeof import("../src/infrastructure/prisma/prisma.client").prisma;
  let sign: typeof import("../src/common/jwt").signAccessToken;
  const org = new Map<string, { id: number; schools: Array<{ id: number; schoolName: string }> }>();

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, REDIS_URL: "", RESEND_API_KEY: "" });
    ({ prisma } = await import("../src/infrastructure/prisma/prisma.client"));
    ({ signAccessToken: sign } = await import("../src/common/jwt"));
    const { createApp } = await import("../src/app");
    server = createApp().listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/org-reports`;
    for (const o of await prisma.organization.findMany({ include: { schools: { orderBy: { id: "asc" } } } })) org.set(o.slug, o);
  });
  afterAll(async () => {
    server?.close();
    await prisma?.$disconnect();
  });

  const as = (slug: string, extra: object = {}) =>
    sign({ sub: 1, emailId: "t@t.test", accessLevel: "ORGANIZATION", organizationId: org.get(slug)!.id, schoolId: null, academicYearId: null, roleCodes: ["ORG_OWNER"], permissions: ["org.schools.read"], ...extra });
  const get = async (path: string, token?: string) => {
    const res = await fetch(`${base}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: res.status, data: ((await res.json()) as { data: any }).data };
  };

  it("shows only the owner's schools, with the right statuses", async () => {
    const { status, data } = await get("/overview", as("four-schools"));
    expect(status).toBe(200);
    expect(Object.fromEntries(data.schools.map((s: any) => [s.name, s.status.label]))).toEqual({
      "Sunrise Public School": "On track",
      "Greenfield Senior Secondary School": "Needs attention",
      "Little Flower School": "On track",
      "Vidya Mandir": "Marks pending",
    });
  });

  it("matches figures counted directly from the tables", async () => {
    const { data } = await get("/overview", as("four-schools"));
    const organizationId = org.get("four-schools")!.id;
    expect(data.totals.students).toBe(await prisma.studentEnrollment.count({ where: { status: "ACTIVE", school: { organizationId } } }));
    const next = new Date(`${data.month.key}-01T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const dues = await prisma.feeDue.aggregate({ where: { school: { organizationId }, dueDate: { lt: next } }, _sum: { amountDue: true, amountPaid: true } });
    expect(data.totals.fees.outstanding).toBeCloseTo(Number(dues._sum.amountDue) - Number(dues._sum.amountPaid), 2);
  });

  it("limits totals to the selected school but still compares all", async () => {
    const school = org.get("four-schools")!.schools[1]!;
    const { data } = await get(`/overview?schoolId=${school.id}`, as("four-schools"));
    expect(data.schools).toHaveLength(4);
    expect(data.totals.schools).toBe(1);
    expect(data.attention.every((a: any) => a.schoolId === school.id)).toBe(true);
  });

  it("describes one school, and refuses another organization's", async () => {
    const { data } = await get("/overview", as("four-schools"));
    const school = data.schools[0];
    const one = await get(`/schools/${school.id}`, as("four-schools"));
    expect(one.status).toBe(200);
    expect(one.data.levels.reduce((t: number, l: any) => t + l.students, 0)).toBe(school.students);
    expect(one.data.years[0].isCurrent).toBe(true);
    const foreign = org.get("one-school")!.schools[0]!.id;
    expect((await get(`/schools/${foreign}`, as("four-schools"))).status).toBe(403);
    expect((await get("/schools/999999", as("four-schools"))).status).toBe(404);
  });

  it("reports a module outside the plan as null, not zero", async () => {
    const { data } = await get("/overview", as("four-schools"));
    expect(data.schools.find((s: any) => s.name === "Little Flower School").marks).toBeNull();
  });

  it("handles a new school and an organization without schools", async () => {
    const fresh = await get("/overview", as("new-school"));
    expect(fresh.data.schools[0].status.label).toBe("Setup pending");
    expect(fresh.data.attention[0].title).toBe("No students added yet");
    const none = await get("/overview", as("no-schools"));
    expect(none).toMatchObject({ status: 200, data: { schools: [], attention: [], feeMonths: [] } });
  });

  it("agrees with the single-school module check", async () => {
    const { resolveEnabledModules, resolveModulesForSchools } = await import("../src/common/entitlements");
    const { id, schools } = org.get("four-schools")!;
    const many = await resolveModulesForSchools(id, schools.map((s) => s.id));
    for (const s of schools) expect([...many.get(s.id)!].sort()).toEqual((await resolveEnabledModules({ organizationId: id, schoolId: s.id })).sort());
  });

  it("refuses other organizations, unknown schools, families and signed-out callers", async () => {
    const foreign = org.get("one-school")!.schools[0]!.id;
    expect((await get(`/overview?schoolId=${foreign}`, as("four-schools"))).status).toBe(403);
    expect((await get("/overview?schoolId=999999", as("four-schools"))).status).toBe(404);
    for (const role of ["STUDENT", "PARENT"]) expect((await get("/overview", as("four-schools", { roleCodes: [role] }))).status).toBe(403);
    expect((await get("/overview", as("four-schools", { permissions: [] }))).status).toBe(403);
    expect((await get("/overview")).status).toBe(401);
  });

  it("keeps a school-bound account to its own school", async () => {
    const [own, other] = org.get("four-schools")!.schools;
    const token = as("four-schools", { schoolId: own!.id, accessLevel: "SCHOOL" });
    expect((await get("/overview", token)).data.schools.map((s: any) => s.id)).toEqual([own!.id]);
    expect((await get(`/overview?schoolId=${other!.id}`, token)).status).toBe(403);
  });
});
