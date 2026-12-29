export type ScopeChoice = { school: number | null; year: string | null };

const KEY = "erplms-org-scope";
const NONE: ScopeChoice = { school: null, year: null };

function parse(params: URLSearchParams): ScopeChoice {
  const id = Number(params.get("school"));
  return { school: Number.isInteger(id) && id > 0 ? id : null, year: params.get("year") || null };
}

/** The address wins; without a choice in it, the last one made in this tab is used. */
export function readScope(search: string): ScopeChoice {
  const params = new URLSearchParams(search);
  if (params.has("school") || params.has("year")) return parse(params);
  try {
    return parse(new URLSearchParams(window.sessionStorage.getItem(KEY) ?? ""));
  } catch {
    return NONE;
  }
}

export function saveScope(choice: ScopeChoice) {
  try {
    window.sessionStorage.setItem(KEY, toParams(new URLSearchParams(), choice).toString());
  } catch {
    // Private windows can refuse storage; the address still carries the choice.
  }
}

function toParams(params: URLSearchParams, { school, year }: ScopeChoice) {
  if (school) params.set("school", String(school));
  else params.delete("school");
  if (year) params.set("year", year);
  else params.delete("year");
  return params;
}

const ONE_SCHOOL = /^\/org\/schools\/(\d+)$/;

/** A school's own page is about that school, whatever was chosen before. */
export function schoolInPath(pathname: string): number | null {
  const id = pathname.match(ONE_SCHOOL)?.[1];
  return id ? Number(id) : null;
}

/** Choosing another school while on a school's page opens that one; "All" opens the list. */
export function pathForSchool(pathname: string, school: number | null): string {
  if (!schoolInPath(pathname)) return pathname;
  return school ? `/org/schools/${school}` : "/org/schools";
}

export function withScope(path: string, choice: ScopeChoice) {
  const url = new URL(path, "http://portal");
  toParams(url.searchParams, choice);
  return `${url.pathname}${url.search}${url.hash}`;
}
