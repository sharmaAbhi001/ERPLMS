import { Navigate, Outlet, useLocation } from "react-router-dom";
import { redirectPathForUser, useAuth } from "@/lib/auth";

export function RequireAuth({
  permission,
  anyPermission,
  superAdmin,
}: {
  permission?: string | string[];
  anyPermission?: string[];
  superAdmin?: boolean;
}) {
  const { user, loading, hasPermission } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">
        Loading session…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (superAdmin && !user.isSuperAdmin) {
    return <Navigate to="/org" replace />;
  }

  if (permission) {
    const codes = Array.isArray(permission) ? permission : [permission];
    if (!hasPermission(...codes) && !user.isSuperAdmin) {
      return <Denied home={redirectPathForUser(user)} here={location.pathname} />;
    }
  }

  if (anyPermission?.length) {
    const ok =
      user.isSuperAdmin || anyPermission.some((c) => user.permissions.includes(c));
    if (!ok) {
      return <Denied home={redirectPathForUser(user)} here={location.pathname} />;
    }
  }

  return <Outlet />;
}

/**
 * Send a user who can't open this route to their home. If their home *is* this route
 * (their role and the route guard disagree), redirecting would loop forever and blank
 * the page, so say so instead.
 */
function Denied({ home, here }: { home: string; here: string }) {
  if (home !== here) return <Navigate to={home} replace />;
  return (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div className="max-w-sm space-y-2">
        <p className="text-base font-semibold">No access to this area</p>
        <p className="text-sm text-muted-foreground">
          Your role has no page here yet. Ask your school administrator to check your permissions.
        </p>
      </div>
    </div>
  );
}
