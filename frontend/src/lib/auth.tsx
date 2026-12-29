import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiGet, apiPost, getAccessToken, setAccessToken, setAuthFailureHandler, silentRefresh } from "@/lib/api";
import { useThemeStore, type ThemePreference } from "@/stores/theme-store";
import { portalHome, portalOf } from "@/lib/access";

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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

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

  useEffect(() => {
    setAuthFailureHandler(() => {
      setAccessToken(null);
      setUser(null);
    });
    return () => setAuthFailureHandler(null);
  }, []);

  useEffect(() => {
    refreshMe()
      .catch(() => {
        setAccessToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [refreshMe]);

  const login = useCallback(
    async (email: string, password: string, orgSlug?: string) => {
      const result = await apiPost<{ accessToken: string; user: AuthUser }>(
        "/auth/login",
        { email, password, orgSlug },
      );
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
    } catch {
      // ignore
    }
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

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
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
    // The year picker needs academics.read; without it (e.g. an accountant) go
    // straight into the school's current year instead.
    const canPickYear =
      user.permissions.includes("org.schools.read") ||
      user.permissions.includes("school.academics.read");
    return canPickYear ? `/org/schools/${user.schoolId}` : `/s/${user.schoolId}`;
  }
  if (user.accessLevel === "SESSION" && user.schoolId && user.academicYearId) {
    return `/s/${user.schoolId}/a/${user.academicYearId}/dashboard`;
  }
  if (user.organizationId) return "/org";
  return "/login";
}
