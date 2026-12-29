/**
 * Turns permission codes into the table owners see: one row for each part of the app and
 * four things a person can do there. The API only ever hears about codes.
 */
export type Permission = { permissionCode: string; permissionName: string; module: string; action: string; scopeLevel: "PLATFORM" | "ORGANIZATION" | "SCHOOL" };

export const ABILITIES = [
  { key: "see", label: "See all" },
  { key: "change", label: "Change all" },
  { key: "seeOwn", label: "See own only" },
  { key: "changeOwn", label: "Change own only" },
] as const;
export type Ability = (typeof ABILITIES)[number]["key"];
export type Area = { key: string; name: string; group: string; codes: Record<Ability, string[]> };

const SCHOOL_GROUPS: Array<{ group: string; areas: Record<string, string> }> = [
  { group: "People", areas: { students: "Students", parents: "Parents", teachers: "Teachers", staff: "Staff", users: "Sign-in accounts" } },
  {
    group: "Learning",
    areas: { academics: "Academic years and terms", classes: "Classes and sections", subjects: "Subjects", timetable: "Timetable", attendance: "Attendance", exams: "Exams and results", lms: "Lessons" },
  },
  { group: "Money", areas: { fees: "Fees", payroll: "Payroll" } },
  { group: "School office", areas: { communication: "Notices", hr: "HR and leave", library: "Library", transport: "Transport", hostel: "Hostel", documents: "Student documents" } },
  { group: "Tools", areas: { analytics: "Analytics", import: "Import from Excel", ai: "AI assistants", rbac: "Roles and permissions" } },
];
const ORG_GROUP = {
  group: "Whole organization",
  areas: { schools: "Schools", staff: "Staff in every school", rbac: "Roles in every school", roles: "Default roles for new schools", settings: "Organization settings", analytics: "Organization reports" } as Record<string, string>,
};

function abilityOf(code: string): Ability {
  const [, , action, reach] = code.split(".");
  if (reach) return action === "read" ? "seeOwn" : "changeOwn";
  return action === "read" ? "see" : "change";
}

export function roleAreas(permissions: Permission[], includeOrganization: boolean): Area[] {
  const areas = new Map<string, Area>();
  const place = (level: "org" | "school", module: string) => {
    if (level === "org") return { group: ORG_GROUP.group, name: ORG_GROUP.areas[module] ?? module };
    const found = SCHOOL_GROUPS.find((g) => module in g.areas);
    return { group: found?.group ?? "Tools", name: found?.areas[module] ?? module };
  };
  for (const p of permissions) {
    const [level, module] = p.permissionCode.split(".") as [string, string];
    if (level !== "school" && !(level === "org" && includeOrganization)) continue;
    const key = `${level}.${module}`;
    const area = areas.get(key) ?? { key, ...place(level as "org" | "school", module), codes: { see: [], change: [], seeOwn: [], changeOwn: [] } };
    area.codes[abilityOf(p.permissionCode)].push(p.permissionCode);
    areas.set(key, area);
  }
  const order = [
    ...Object.keys(ORG_GROUP.areas).map((m) => `org.${m}`),
    ...SCHOOL_GROUPS.flatMap((g) => Object.keys(g.areas).map((m) => `school.${m}`)),
  ];
  const at = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return [...areas.values()].sort((a, b) => at(a.key) - at(b.key));
}

export function has(area: Area, ability: Ability, chosen: ReadonlySet<string>): boolean {
  const codes = area.codes[ability];
  return codes.length > 0 && codes.every((c) => chosen.has(c));
}

/** Nobody can change what they cannot see, so the two ticks follow each other. */
export function toggle(area: Area, ability: Ability, chosen: ReadonlySet<string>): Set<string> {
  const next = new Set(chosen);
  const set = (a: Ability, on: boolean) => area.codes[a].forEach((c) => (on ? next.add(c) : next.delete(c)));
  const on = !has(area, ability, chosen);
  set(ability, on);
  if (on && ability === "change") set("see", true);
  if (on && ability === "changeOwn") set("seeOwn", true);
  if (!on && ability === "see") set("change", false);
  if (!on && ability === "seeOwn") set("changeOwn", false);
  return next;
}
