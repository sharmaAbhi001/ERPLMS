import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiGet, apiPost } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Building2, School, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { PlanCards, toPlanCardModels } from "@/components/plan-cards";

export function SuperDashboardPage() {
  const [data, setData] = useState<{ orgs: number; schools: number; users: number } | null>(null);
  useEffect(() => {
    apiGet<{ orgs: number; schools: number; users: number }>("/dashboard/platform")
      .then(setData)
      .catch(() => setData(null));
  }, []);
  return (
    <div>
      <PageHeader icon={Building2} title="Platform" description="Organizations, plans, and audit." />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard icon={Building2} label="Organizations" value={data?.orgs ?? "—"} loading={data == null} />
        <StatCard icon={School} label="Schools" value={data?.schools ?? "—"} loading={data == null} />
        <StatCard icon={Users} label="Users" value={data?.users ?? "—"} loading={data == null} />
      </div>
      <Link to="/super/organizations"><Button>Manage organizations</Button></Link>
    </div>
  );
}

export function SuperPlansPage() {
  const [plans, setPlans] = useState<
    Array<{
      id: number;
      planName: string;
      planCode: string;
      planDescription?: string | null;
      planPrice: string | number;
      durationInDays: number;
      planModules?: Array<{ module: { moduleCode: string; moduleName: string } }>;
    }>
  >([]);
  const [orgs, setOrgs] = useState<Array<{ id: number; name: string }>>([]);
  const [orgId, setOrgId] = useState("");
  const [planCode, setPlanCode] = useState("ENTERPRISE");
  useEffect(() => {
    void Promise.all([apiGet<typeof plans>("/plans"), apiGet<typeof orgs>("/organizations")]).then(
      ([p, o]) => {
        setPlans(p);
        setOrgs(o);
        if (o[0]) setOrgId(String(o[0].id));
        if (p[0]) setPlanCode(p[0].planCode);
      },
    );
  }, []);
  return (
    <div className="space-y-6">
      <PageHeader icon={PAGE_ICONS.org} title="Plans & entitlements" description="Catalog and manual assign (prefer invoice flow on create owner)." />
      <div className="flex flex-wrap gap-2">
        <NativeSelect value={orgId} onChange={(e) => setOrgId(e.target.value)}>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={planCode} onChange={(e) => setPlanCode(e.target.value)}>
          {plans.map((p) => (
            <option key={p.planCode} value={p.planCode}>
              {p.planName}
            </option>
          ))}
        </NativeSelect>
        <Button
          onClick={() =>
            void apiPost("/entitlements/org", { organizationId: Number(orgId), planCode })
          }
        >
          Assign plan
        </Button>
      </div>
      <PlanCards plans={toPlanCardModels(plans)} />
    </div>
  );
}

export function SuperAuditPage() {
  const [rows, setRows] = useState<Array<{ id: number; action: string; entityType: string; createdAt: string; user?: { emailId: string } }>>([]);
  useEffect(() => {
    apiGet<typeof rows>("/users/audit").then(setRows).catch(() => setRows([]));
  }, []);
  return (
    <div>
      <PageHeader icon={PAGE_ICONS.shield} title="Audit log" />
      <div className="rounded-xl border bg-card text-sm">
        {rows.map((r) => (
          <div key={r.id} className="flex justify-between border-b px-4 py-2">
            <span>{r.action} · {r.entityType}</span>
            <span className="text-muted-foreground">{r.user?.emailId} · {new Date(r.createdAt).toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SuperUsersPage() {
  const [rows, setRows] = useState<Array<{ id: number; emailId: string; isActive: boolean }>>([]);
  useEffect(() => {
    apiGet<typeof rows>("/users").then(setRows).catch(() => setRows([]));
  }, []);
  return (
    <div>
      <PageHeader icon={PAGE_ICONS.users} title="Users" />
      {rows.map((u) => <p key={u.id} className="border-b py-2 text-sm">{u.emailId} {u.isActive ? "" : "(inactive)"}</p>)}
    </div>
  );
}
