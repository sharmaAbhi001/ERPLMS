import { useState } from "react";
import { LoadError, LoadingBlock, PageMessage, PageTitle, PortalButton, SectionCard } from "@/components/portal/portal-kit";
import { NativeSelect } from "@/components/ui/native-select";
import { activityTitle, type ActivityRow } from "@/lib/activity";
import { formatDate } from "@/lib/format";
import { count } from "@/lib/org-overview";
import { useOrgScope } from "@/lib/org-scope";
import { useApi } from "@/lib/use-api";

type Page = { total: number; pageSize: number; items: ActivityRow[] };

const TOPICS = [
  ["", "Everything"],
  ["money", "Money"],
  ["people", "People and leave"],
  ["access", "Sign-in and roles"],
  ["schools", "Schools and years"],
] as const;

/** Who did what, newest first. The owner sees their schools; the Super Admin sees every organization. */
export function OrgActivityPage() {
  const { schoolId, schoolName } = useOrgScope();
  return (
    <Activity
      key={schoolId ?? "all"}
      endpoint="/org-reports/activity"
      schoolId={schoolId}
      summary={`Payments, refunds, roles and other important changes in ${schoolName ?? "all your schools"}.`}
    />
  );
}

export function SuperActivityPage() {
  return <Activity endpoint="/users/audit" showOrganization summary="Payments, plans, roles and other important changes in every organization." />;
}

function Activity({ endpoint, schoolId, summary, showOrganization = false }: { endpoint: string; schoolId?: number | null; summary: string; showOrganization?: boolean }) {
  const [topic, setTopic] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page) });
  if (topic) params.set("topic", topic);
  if (schoolId) params.set("schoolId", String(schoolId));
  const { data, error, retry } = useApi<Page>(`${endpoint}?${params}`);
  const last = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <PageTitle
        title="Activity record"
        summary={summary}
        action={
          <NativeSelect aria-label="Show" className="w-full sm:w-56" value={topic} onChange={(e) => { setTopic(e.target.value); setPage(1); }}>
            {TOPICS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </NativeSelect>
        }
      />
      {error ? (
        <LoadError what="the activity record" onRetry={retry} />
      ) : !data ? (
        <LoadingBlock className="h-96" />
      ) : !data.items.length ? (
        <PageMessage title="Nothing recorded yet" text={topic ? "No change of this kind has been made. Choose Everything to see the rest." : "Payments, refunds, role changes and new people will be listed here."} />
      ) : (
        <SectionCard title="Newest first" note={`${count(data.total)} ${data.total === 1 ? "change" : "changes"} recorded`}>
          <ul className="divide-y">
            {data.items.map((r) => {
              const where = [r.school, showOrganization ? r.organization : null].filter(Boolean).join(", ");
              return (
                <li key={r.id} className="flex flex-col gap-1 px-5 py-3.5 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                  <div className="min-w-0">
                    <p className="font-medium">{activityTitle(r)}</p>
                    <p className="break-words text-muted-foreground">
                      By {r.by ?? "the system"}{where ? `, ${where}` : ""}
                    </p>
                    {r.reason ? <p className="text-muted-foreground">Reason: {r.reason}</p> : null}
                  </div>
                  <p className="shrink-0 text-muted-foreground tabular-nums">
                    {formatDate(r.at)}, {new Date(r.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                  </p>
                </li>
              );
            })}
          </ul>
          {last > 1 ? (
            <div className="flex items-center justify-between gap-3 border-t px-5 py-4 text-sm">
              <span className="text-muted-foreground">Page {page} of {last}</span>
              <div className="flex gap-2">
                <PortalButton disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</PortalButton>
                <PortalButton disabled={page >= last} onClick={() => setPage(page + 1)}>Next</PortalButton>
              </div>
            </div>
          ) : null}
        </SectionCard>
      )}
    </div>
  );
}
