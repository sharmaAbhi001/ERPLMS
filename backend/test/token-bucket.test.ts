import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

describe("token bucket", () => {
  let bucket: typeof import("../src/common/token-bucket");
  let jwt: typeof import("../src/common/jwt");
  let server: Server;
  let base: string;
  beforeAll(async () => {
    Object.assign(process.env, { REDIS_URL: "", DATABASE_URL: "postgresql://nobody@127.0.0.1:1/none" });
    bucket = await import("../src/common/token-bucket");
    jwt = await import("../src/common/jwt");
    const { createApp } = await import("../src/app");
    server = createApp().listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => void server?.close());

  it("lets a burst through, then one call for each token that comes back", () => {
    const size = { capacity: 3, perSecond: 0.5 };
    const at = (ms: number) => bucket.takeFromMemory("a", size, 1_000_000 + ms);
    expect([at(0), at(0), at(0), at(0)]).toEqual([0, 0, 0, 2]);
    expect(at(1000)).toBe(1);
    expect(at(2000)).toBe(0);
    expect(at(2000)).toBe(2);
    expect([at(60_000), at(60_000), at(60_000), at(60_000)]).toEqual([0, 0, 0, 2]);
  });

  const token = (sub: number, sid?: number) => jwt.signAccessToken({ sub, sid, emailId: "a@b.c", accessLevel: "SCHOOL", organizationId: 1, schoolId: 1, academicYearId: null, roleCodes: [], permissions: [] });
  const hit = (path: string, headers: Record<string, string>, method = "GET") => fetch(`${base}${path}`, { method, headers });
  const flood = async (n: number, headers: Record<string, string>, path = "/nothing-here", method = "GET") => {
    const all = await Promise.all(Array.from({ length: n }, () => hit(path, headers, method)));
    return all.filter((r) => r.status === 429);
  };

  it("slows one busy sign-in only, and says when to try again", async () => {
    const busy = { authorization: `Bearer ${token(1, 11)}` };
    const refused = await flood(160, busy);
    expect(refused.length).toBeGreaterThan(20);
    expect(refused.length).toBeLessThanOrEqual(40);
    expect(Number(refused[0]!.headers.get("retry-after"))).toBeGreaterThan(0);
    // Same address, same person on another device, another person, and an old token without a session.
    for (const t of [token(1, 12), token(2, 13), token(3)]) expect((await hit("/nothing-here", { authorization: `Bearer ${t}` })).status).toBe(404);
  });

  it("does not give a fresh bucket to a made-up token", async () => {
    const many = await Promise.all(Array.from({ length: 330 }, (_, i) => hit("/nothing-here", { authorization: `Bearer fake.${i}.token` })));
    expect(many.some((r) => r.status === 429)).toBe(true);
    expect((await hit("/nothing-here", { authorization: `Bearer ${token(9, 99)}` })).status).toBe(404);
  });

  it("counts asking to stay signed in for each sign-in, not for the address", async () => {
    const cookie = (sid: number) => ({ cookie: `refreshToken=${jwt.signRefreshToken({ sub: 1, sid })}` });
    const first = await flood(35, cookie(501), "/auth/refresh", "POST");
    expect(first.length).toBeGreaterThanOrEqual(4);
    expect(await flood(3, cookie(502), "/auth/refresh", "POST")).toHaveLength(0);
  });
});
