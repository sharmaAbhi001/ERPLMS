import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiGet, apiPatch, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, genericStatusTone } from "@/components/status-badge";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { Building2, UserPlus } from "lucide-react";
import { formatInr } from "@/components/plan-cards";

type OrgRow = {
  id: number;
  name: string;
  slug: string;
  status: string;
  email?: string | null;
  userCount: number;
  activeUserCount: number;
  signedInNow: number;
  _count: { schools: number; members: number };
  currentPlan: {
    planCode: string;
    planName: string;
    planPrice: string | number;
    expiresAt: string;
    status: string;
  } | null;
  billing: {
    invoiceNumber: string;
    amount: string | number;
    status: string;
    paidAt?: string | null;
    dueAt?: string | null;
  } | null;
  members: Array<{
    user: {
      emailId: string;
      schoolCreatorProfile?: { firstName: string; lastName: string } | null;
    };
  }>;
};

export function SuperOrgsPage() {
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setOrgs(await apiGet<OrgRow[]>("/organizations"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function toggleStatus(org: OrgRow) {
    const status = org.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    await apiPatch(`/organizations/${org.id}/status`, { status });
    await load();
  }

  return (
    <div>
      <PageHeader
        icon={Building2}
        title="Organizations"
        description="Create school-owner accounts, assign plans, and track users & billing."
        actions={
          <Link to="/super/owners/new">
            <Button>
              <UserPlus data-icon="inline-start" />
              Create org owner
            </Button>
          </Link>
        }
      />
      {error ? <p className="mb-4 text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-col gap-3">
        {orgs.length === 0 && !error ? (
          <PageEmpty
            icon={Building2}
            title="No organizations"
            description="Create an org owner to get started."
          />
        ) : null}
        {orgs.map((org) => {
          const owner = org.members[0]?.user;
          const ownerName = owner?.schoolCreatorProfile
            ? `${owner.schoolCreatorProfile.firstName} ${owner.schoolCreatorProfile.lastName}`.trim()
            : null;
          const loginPath = `/o/${org.slug}/login`;

          return (
            <Card key={org.id} size="sm">
              <CardHeader className="border-b">
                <CardTitle className="text-base font-semibold">{org.name}</CardTitle>
                <CardDescription>
                  slug: {org.slug} · schools: {org._count.schools} · users: {org.userCount} (
                  {org.activeUserCount} active
                  {org.signedInNow ? `, ${org.signedInNow} signed in` : ""})
                </CardDescription>
                <CardAction>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {org.currentPlan ? (
                      <Badge variant="outline">{org.currentPlan.planName}</Badge>
                    ) : (
                      <Badge variant="secondary">No plan</Badge>
                    )}
                    {org.billing ? (
                      <StatusBadge tone={genericStatusTone(org.billing.status)}>
                        {org.billing.status} · {formatInr(org.billing.amount)}
                      </StatusBadge>
                    ) : null}
                    <StatusBadge tone={genericStatusTone(org.status)} className="uppercase">
                      {org.status}
                    </StatusBadge>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void toggleStatus(org)}
                    >
                      {org.status === "ACTIVE" ? "Suspend" : "Activate"}
                    </Button>
                    <Link to={loginPath}>
                      <Button variant="outline" size="sm">
                        Org login
                      </Button>
                    </Link>
                  </div>
                </CardAction>
              </CardHeader>
              <CardContent className="space-y-1 text-sm text-muted-foreground">
                {owner ? (
                  <p>
                    Owner: {ownerName || "—"} ({owner.emailId})
                  </p>
                ) : (
                  <p>Owner: —</p>
                )}
                {org.currentPlan ? (
                  <p>
                    Plan expires {new Date(org.currentPlan.expiresAt).toLocaleDateString()}
                    {org.billing ? ` · Invoice ${org.billing.invoiceNumber}` : ""}
                  </p>
                ) : null}
                <p>Org login path: {loginPath}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
