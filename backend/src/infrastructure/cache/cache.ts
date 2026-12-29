import {
  redisDel,
  redisDelByPattern,
  redisGet,
  redisSet,
} from "../redis/redis.client";

export const CACHE_TTL = {
  lookup: 300,
  feeStructures: 120,
  students: 30,
  dashboard: 30,
} as const;

const PREFIX = "erplms:v1";

export const cacheKeys = {
  classes: (schoolId: number) => `${PREFIX}:school:${schoolId}:classes`,
  sessions: (schoolId: number) => `${PREFIX}:school:${schoolId}:sessions`,
  session: (yearId: number) => `${PREFIX}:session:${yearId}`,
  terms: (schoolId: number, yearId: number) =>
    `${PREFIX}:school:${schoolId}:year:${yearId}:terms`,
  subjects: (schoolId: number) => `${PREFIX}:school:${schoolId}:subjects`,
  teachers: (schoolId: number) => `${PREFIX}:school:${schoolId}:teachers`,
  entitlements: (schoolId: number) => `${PREFIX}:school:${schoolId}:entitlements`,
  feeSettings: (schoolId: number) => `${PREFIX}:school:${schoolId}:fee-settings`,
  feeStructures: (schoolId: number, yearId: number) =>
    `${PREFIX}:school:${schoolId}:year:${yearId}:fee-structures`,
  periods: (schoolId: number) => `${PREFIX}:school:${schoolId}:periods`,
  students: (schoolId: number, yearId?: number) =>
    yearId
      ? `${PREFIX}:school:${schoolId}:year:${yearId}:students`
      : `${PREFIX}:school:${schoolId}:students`,
  dashboard: (schoolId: number, yearId?: number) =>
    yearId
      ? `${PREFIX}:school:${schoolId}:year:${yearId}:dashboard`
      : `${PREFIX}:school:${schoolId}:dashboard`,
  analytics: (schoolId: number, yearId?: number) =>
    yearId
      ? `${PREFIX}:school:${schoolId}:year:${yearId}:analytics`
      : `${PREFIX}:school:${schoolId}:analytics`,
  orgDashboard: (orgId: number) => `${PREFIX}:org:${orgId}:dashboard`,
  orgReport: (orgId: number, name: string, schoolId?: number | null, year?: string) =>
    `${PREFIX}:org:${orgId}:report:${name}:${schoolId ?? "all"}:${encodeURIComponent(year ?? "current")}`,
  platformDashboard: () => `${PREFIX}:platform:dashboard`,
};

function toJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function cacheGetOrSet<T>(
  key: string,
  ttlSeconds: number,
  fetchFn: () => Promise<T>,
): Promise<T> {
  const hit = await redisGet(key);
  if (hit) {
    try {
      return JSON.parse(hit) as T;
    } catch {
      await redisDel(key);
    }
  }

  const fresh = await fetchFn();
  const payload = toJson(fresh);
  await redisSet(key, JSON.stringify(payload), ttlSeconds);
  return payload;
}

export async function cacheInvalidate(...keys: string[]): Promise<void> {
  const unique = [...new Set(keys.filter(Boolean))];
  if (!unique.length) return;
  await redisDel(...unique);
}

export async function cacheInvalidatePrefix(pattern: string): Promise<void> {
  await redisDelByPattern(pattern);
}

/** After a school or academic year changes, the organization's figures must not lag behind. */
export async function invalidateOrgReports(orgId: number): Promise<void> {
  await cacheInvalidatePrefix(`${PREFIX}:org:${orgId}:report:*`);
}

export async function invalidateSchoolDashboards(opts: {
  schoolId: number;
  academicYearId?: number | null;
  organizationId?: number | null;
  platform?: boolean;
}): Promise<void> {
  const keys = [
    cacheKeys.dashboard(opts.schoolId),
    cacheKeys.analytics(opts.schoolId),
  ];
  if (opts.academicYearId) {
    keys.push(
      cacheKeys.dashboard(opts.schoolId, opts.academicYearId),
      cacheKeys.analytics(opts.schoolId, opts.academicYearId),
    );
  } else {
    await cacheInvalidatePrefix(`${PREFIX}:school:${opts.schoolId}:year:*:dashboard`);
    await cacheInvalidatePrefix(`${PREFIX}:school:${opts.schoolId}:year:*:analytics`);
  }
  if (opts.organizationId) {
    keys.push(cacheKeys.orgDashboard(opts.organizationId));
  }
  if (opts.platform) {
    keys.push(cacheKeys.platformDashboard());
  }
  await cacheInvalidate(...keys);
}

export async function invalidateStudentRoster(
  schoolId: number,
  academicYearId?: number | null,
): Promise<void> {
  const keys = [cacheKeys.students(schoolId)];
  if (academicYearId) {
    keys.push(cacheKeys.students(schoolId, academicYearId));
  } else {
    await cacheInvalidatePrefix(`${PREFIX}:school:${schoolId}:year:*:students`);
  }
  await cacheInvalidate(...keys);
}
