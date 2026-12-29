import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useApi } from "@/lib/use-api";
import { pathForSchool, readScope, saveScope, schoolInPath, withScope } from "@/lib/org-scope-url";

type Options = { schools: Array<{ id: number; name: string }>; years: string[] };

type OrgScope = {
  schools: Options["schools"];
  years: string[];
  optionsError: boolean;
  /** Null means all schools. */
  schoolId: number | null;
  schoolName: string | null;
  /** Null means each school's current year. */
  year: string | null;
  /** Loads the school list again, after one is added. */
  refresh: () => void;
  setSchool: (id: number | null) => void;
  setYear: (year: string | null) => void;
  /** Adds the chosen school and year to a link inside the portal. */
  link: (path: string, schoolId?: number) => string;
  /** The same choice as query parameters for the API. */
  apiPath: (path: string, schoolId?: number) => string;
};

const Context = createContext<OrgScope | null>(null);

/** Keeps the chosen school and year while the user moves between organization pages. */
export function OrgScopeProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { data, error, retry } = useApi<Options>("/org-reports/options");
  const { year, ...saved } = readScope(location.search);
  const school = schoolInPath(location.pathname) ?? saved.school;
  // An old link can name a school that is gone or belongs to someone else.
  const known = !data || school === null || data.schools.some((s) => s.id === school);
  const schoolId = known ? school : null;

  useEffect(() => saveScope({ school: schoolId, year }), [schoolId, year]);

  const change = useCallback(
    (next: { school: number | null; year: string | null }) => {
      saveScope(next);
      navigate(withScope(`${pathForSchool(location.pathname, next.school)}${location.search}${location.hash}`, next), { replace: true });
    },
    [location, navigate],
  );

  const value = useMemo<OrgScope>(() => {
    const scope = { school: schoolId, year };
    return {
      schools: data?.schools ?? [],
      years: data?.years ?? [],
      optionsError: Boolean(error),
      schoolId,
      schoolName: data?.schools.find((s) => s.id === schoolId)?.name ?? null,
      year,
      refresh: retry,
      setSchool: (id) => change({ school: id, year }),
      setYear: (y) => change({ school: schoolId, year: y }),
      link: (path, id) => withScope(path, id ? { school: id, year } : scope),
      apiPath: (path, id) => {
        const params = new URLSearchParams();
        if (id ?? schoolId) params.set("schoolId", String(id ?? schoolId));
        if (year) params.set("year", year);
        const query = params.toString();
        return query ? `${path}?${query}` : path;
      },
    };
  }, [data, error, retry, schoolId, year, change]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useOrgScope() {
  const scope = useContext(Context);
  if (!scope) throw new Error("useOrgScope must be used inside OrgScopeProvider");
  return scope;
}
