import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CantReachSchool } from "@/components/cant-reach";
import { forgetCopies } from "@/lib/device-copy";
import { openOutbox } from "@/lib/outbox";
import { apiGet, apiPost, getAccessToken, isPassing, setAccessToken, setAuthFailureHandler, silentRefresh } from "@/lib/api";
import { useThemeStore, type ThemePreference } from "@/stores/theme-store";
import { managesYears, portalHome, portalOf } from "@/lib/access";

export type AccessLevel = "PLATFORM" | "ORGANIZATION" | "SCHOOL" | "SESSION";

export type AuthUser = {
  id: number;
  emailId: string;
  accessLevel: AccessLevel;
  organizationId: number | null;
  schoolId: number | null;
  academicYearId: number | null;
  roleCodes: string[];
  permissions: string[];
  isSuperAdmin: boolean;
  membershipType: "OWNER" | "STAFF" | null;
  profile?: {
    firstName: string;
    lastName: string;
  } | null;
  organization?: {
    id: number;
    name: string;
    slug: string;
    logoUrl?: string | null;
    primaryColor?: string | null;
  } | null;
  school?: {
    id: number;
    schoolName: string;
  } | null;
  themePreference?: ThemePreference;
};

function hydrateTheme(user: AuthUser) {
  if (user.themePreference) {
    useThemeStore.getState().hydrateFromProfile(user.themePreference);
  }
}

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string, orgSlug?: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  setSessionContext: (academicYearId: number | null, schoolId?: number | null) => Promise<AuthUser>;
  hasPermission: (...codes: string[]) => boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** Set when someone signs out without internet, so the server is told before anything else next time. */
const SIGNED_OUT = "erplms-signed-out";
const signedOutHere = {
  get: () => { try { return localStorage.getItem(SIGNED_OUT) === "1"; } catch { return false; } },
  set: (on: boolean) => { try { if (on) localStorage.setItem(SIGNED_OUT, "1"); else localStorage.removeItem(SIGNED_OUT); } catch { /* storage is off */ } },
};
const RETRY_MS = [2000, 5000, 10_000, 20_000, 30_000];

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  /** How often we failed to reach the server while opening the app; null = not failing. */
  const [unreached, setUnreached] = useState<number | null>(null);

  const refreshMe = useCallback(async () => {
    if (!getAccessToken()) {
      const refreshed = await silentRefresh();
      if (!refreshed) {
        setUser(null);
        return;
      }
    }
    const me = await apiGet<AuthUser>("/auth/me");
    setUser(me);
    hydrateTheme(me);
  }, []);

  const opening = useRef(false);
  const open = useCallback(async () => {
    if (opening.current) return;
    opening.current = true;
    try {
      if (signedOutHere.get()) {
        await apiPost("/auth/logout", {});
        signedOutHere.set(false);
      }
      await refreshMe();
      setUnreached(null);
      setLoading(false);
    } catch (e) {
      if (isPassing(e) && !signedOutHere.get()) {
        setUnreached((n) => (n ?? 0) + 1);
        return;
      }
      setAccessToken(null);
      setUser(null);
      setUnreached(null);
      setLoading(false);
    } finally {
      opening.current = false;
    }
  }, [refreshMe]);

  useEffect(() => {
    setAuthFailureHandler(() => {
      setAccessToken(null);
      setUser(null);
    });
    return () => setAuthFailureHandler(null);
  }, []);

  useEffect(() => {
    void open();
  }, [open]);

  // Still signed in, only not connected: keep trying, sooner when the internet comes back.
  useEffect(() => {
    if (unreached === null) return;
    const again = () => void open();
    const timer = setTimeout(again, RETRY_MS[Math.min(unreached, RETRY_MS.length) - 1]);
    window.addEventListener("online", again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", again);
    };
  }, [unreached, open]);

  const userId = user?.id ?? null;
  useEffect(() => openOutbox(userId), [userId]);

  const login = useCallback(
    async (email: string, password: string, orgSlug?: string) => {
      const result = await apiPost<{ accessToken: string; user: AuthUser }>(
        "/auth/login",
        { email, password, orgSlug },
      );
      signedOutHere.set(false);
      setAccessToken(result.accessToken);
      setUser(result.user);
      hydrateTheme(result.user);
      return result.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiPost("/auth/logout", {});
    } catch (e) {
      if (isPassing(e)) signedOutHere.set(true);
    }
    forgetCopies();
    setAccessToken(null);
    setUser(null);
  }, []);

  const setSessionContext = useCallback(async (academicYearId: number | null, schoolId?: number | null) => {
    const result = await apiPost<{ accessToken: string; user: AuthUser }>(
      "/auth/context",
      { academicYearId, schoolId: schoolId ?? undefined },
    );
    setAccessToken(result.accessToken);
    setUser(result.user);
    hydrateTheme(result.user);
    return result.user;
  }, []);

  const hasPermission = useCallback(
    (...codes: string[]) => {
      if (!user) return false;
      if (user.isSuperAdmin) return true;
      return codes.every((c) => user.permissions.includes(c));
    },
    [user],
  );

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      logout,
      refreshMe,
      setSessionContext,
      hasPermission,
    }),
    [user, loading, login, logout, refreshMe, setSessionContext, hasPermission],
  );

  return <AuthContext.Provider value={value}>{unreached !== null ? <CantReachSchool onRetry={() => void open()} /> : children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function redirectPathForUser(user: AuthUser): string {
  if (user.isSuperAdmin || user.accessLevel === "PLATFORM") return "/super";
  const portal = portalOf(user);
  if (portal) return portalHome(portal);
  if (user.accessLevel === "SCHOOL" && user.schoolId) {
    // An accountant or receptionist has no years to manage: open the current one.
    return managesYears(user) ? `/org/schools/${user.schoolId}` : `/s/${user.schoolId}`;
  }
  if (user.accessLevel === "SESSION" && user.schoolId && user.academicYearId) {
    return `/s/${user.schoolId}/a/${user.academicYearId}/dashboard`;
  }
  if (user.organizationId) return "/org";
  return "/login";
}
