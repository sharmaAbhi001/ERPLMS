import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { apiGet } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PageEmpty } from "@/components/page-empty";

/**
 * `/s/:schoolId` — straight into the school's current academic year.
 *
 * School-level roles that cannot list academic years (an accountant has fees but not
 * academics) can't use the year picker at /org/schools/:id. `/me/context` resolves the
 * year for any signed-in member, so they land in the workspace instead of a dead end.
 */
export function SchoolEntry() {
  const { schoolId } = useParams();
  const { user, setSessionContext } = useAuth();
  const [target, setTarget] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const id = Number(schoolId);
    if (!id) return setFailed(true);
    let cancelled = false;
    (async () => {
      const ctx = await apiGet<{ academicYear: { id: number } | null }>(`/me/context?schoolId=${id}`);
      const yearId = ctx.academicYear?.id;
      if (!yearId) throw new Error("No academic year");
      if (user?.academicYearId !== yearId || user?.schoolId !== id) await setSessionContext(yearId, id);
      if (!cancelled) setTarget(`/s/${id}/a/${yearId}/dashboard`);
    })().catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId]);

  if (target) return <Navigate to={target} replace />;
  if (failed) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <PageEmpty
          title="No academic year to open"
          description="This school has no academic year yet. Ask your school administrator to create one."
        />
      </div>
    );
  }
  return (
    <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">
      Opening your school…
    </div>
  );
}
