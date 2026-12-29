import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { Users, UserCheck, LogIn, Radio } from "lucide-react";

type UserRow = {
  id: number;
  emailId: string;
  name: string;
  isActive: boolean;
  school?: { id: number; schoolName: string } | null;
  roleCodes: string[];
  membershipType: string | null;
  lastLoginAt: string | null;
  signedIn: boolean;
};

type Stats = {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  everLoggedIn: number;
  signedInNow: number;
};

type School = { id: number; schoolName: string };

export function OrgUsersPage() {
  const { hasPermission } = useAuth();
  const canManage =
    hasPermission("org.staff.manage") || hasPermission("school.staff.manage");
  const [stats, setStats] = useState<Stats | null>(null);
  const [rows, setRows] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [role, setRole] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [schools, setSchools] = useState<School[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const pages = Math.max(1, Math.ceil(total / pageSize));

  async function loadStats() {
    try {
      setStats(await apiGet<Stats>("/organizations/users/stats"));
    } catch {
      setStats(null);
    }
  }

  async function loadUsers() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        status,
      });
      if (q.trim()) params.set("q", q.trim());
      if (role) params.set("role", role);
      if (schoolId) params.set("schoolId", schoolId);
      const data = await apiGet<{ items: UserRow[]; total: number }>(
        `/organizations/users?${params}`,
      );
      setRows(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load users");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStats();
    apiGet<School[]>("/schools")
      .then(setSchools)
      .catch(() => setSchools([]));
  }, []);

  useEffect(() => {
    void loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, status, role, schoolId]);

  const roleOptions = useMemo(
    () => [
      "",
      "ORG_OWNER",
      "ORG_ADMIN",
      "ORG_STAFF",
      "SCHOOL_ADMIN",
      "TEACHER",
      "STAFF",
      "ACCOUNTANT",
      "STUDENT",
      "PARENT",
    ],
    [],
  );

  async function toggleActive(user: UserRow) {
    const action = user.isActive ? "deactivate" : "reactivate";
    if (
      user.isActive &&
      !window.confirm(
        `${user.name} will not be able to log in. Student/fee history stays. Continue?`,
      )
    ) {
      return;
    }
    try {
      await apiPost(`/organizations/users/${user.id}/${action}`, {});
      await Promise.all([loadUsers(), loadStats()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed");
    }
  }

  return (
    <div className="grid gap-4">
      <PageHeader
        icon={PAGE_ICONS.users}
        title="People"
        actions={
          <Button variant="outline" nativeButton={false} render={<Link to="/org/staff" />}>
            Staff and roles
          </Button>
        }
        description="Users in your organization. Search and page through results — not the full list at once."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Users} label="Users in org" value={stats?.totalUsers ?? "—"} loading={!stats} />
        <StatCard icon={UserCheck} label="Active" value={stats?.activeUsers ?? "—"} loading={!stats} />
        <StatCard icon={LogIn} label="Have logged in" value={stats?.everLoggedIn ?? "—"} loading={!stats} />
        <StatCard icon={Radio} label="Signed in now" value={stats?.signedInNow ?? "—"} loading={!stats} />
      </div>

      <Card>
        <CardContent className="flex flex-wrap gap-2 pt-4">
          <Input
            className="max-w-xs"
            placeholder="Search name or email…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                setPage(1);
                void loadUsers();
              }
            }}
          />
          <Button
            variant="outline"
            onClick={() => {
              setPage(1);
              void loadUsers();
            }}
          >
            Search
          </Button>
          <NativeSelect
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value as typeof status);
            }}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </NativeSelect>
          <NativeSelect
            value={role}
            onChange={(e) => {
              setPage(1);
              setRole(e.target.value);
            }}
          >
            <option value="">All roles</option>
            {roleOptions.filter(Boolean).map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </NativeSelect>
          {schools.length > 0 ? (
            <NativeSelect
              value={schoolId}
              onChange={(e) => {
                setPage(1);
                setSchoolId(e.target.value);
              }}
            >
              <option value="">All schools</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.schoolName}
                </option>
              ))}
            </NativeSelect>
          ) : null}
        </CardContent>
      </Card>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="grid grid-cols-[1.4fr_1.2fr_1fr_0.8fr_0.8fr_0.7fr] gap-2 border-b bg-muted/40 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <span>Name</span>
          <span>Email</span>
          <span>Role</span>
          <span>School</span>
          <span>Last login</span>
          <span>Status</span>
        </div>
        {loading ? (
          <p className="px-4 py-8 text-sm text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="px-4 py-8 text-sm text-muted-foreground">No users match these filters.</p>
        ) : (
          rows.map((u) => (
            <div
              key={u.id}
              className={`grid grid-cols-[1.4fr_1.2fr_1fr_0.8fr_0.8fr_0.7fr] items-center gap-2 border-b px-4 py-3 text-sm ${
                u.isActive ? "" : "bg-muted/20 text-muted-foreground"
              }`}
            >
              <div>
                <p className="font-medium text-foreground">{u.name}</p>
                {u.signedIn ? (
                  <Badge variant="secondary" className="mt-1">
                    Signed in
                  </Badge>
                ) : null}
              </div>
              <span className="truncate">{u.emailId}</span>
              <span className="truncate text-xs">{u.roleCodes.join(", ") || "—"}</span>
              <span className="truncate">{u.school?.schoolName ?? "Org-wide"}</span>
              <span className="text-xs text-muted-foreground">
                {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "Never"}
              </span>
              <div className="flex flex-col items-start gap-1">
                <StatusBadge tone={u.isActive ? "success" : "muted"}>
                  {u.isActive ? "Active" : "Inactive"}
                </StatusBadge>
                {canManage && u.membershipType !== "OWNER" ? (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => void toggleActive(u)}>
                    {u.isActive ? "Remove access" : "Reactivate"}
                  </Button>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="flex items-center justify-between text-sm">
        <p className="text-muted-foreground">
          Page {page} of {pages} · {total} users
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
