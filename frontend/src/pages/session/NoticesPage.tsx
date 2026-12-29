import { useSay } from "@/lib/words";
import { LoadError } from "@/components/portal/portal-kit";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { Megaphone, Plus } from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { FormField } from "@/components/form-field";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { FormDialog, PageStack, SearchInput, TableCard, TableEmpty, CountLabel } from "@/components/data-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import type { SessionCtx } from "./session-ctx";
import { useAuth } from "@/lib/auth";

type Notice = { id: number; title: string; body: string; publishedAt?: string };

export function NoticesPage() {
  const w = useSay();
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("school.communication.manage");
  // Managers see drafts too via /notices; everyone else reads the published circulars.
  const canReadAll = canManage || hasPermission("school.communication.read");
  const [items, setItems] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [search, setSearch] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  async function load() {
    const path = canReadAll ? "/notices" : "/me/notices";
    setItems(await apiGet<Notice[]>(`${path}?schoolId=${schoolId}&academicYearId=${academicYearId}`));
  }
  useEffect(() => {
    setLoading(true);
    setFailed(false);
    void load()
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId, academicYearId, canReadAll, attempt]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q));
  }, [items, search]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setError("Add a title and a message.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiPost("/notices", { schoolId, academicYearId, title, body, publish: true });
      setTitle("");
      setBody("");
      setOpen(false);
      toast.add({ title: "Notice published", type: "success" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not publish the notice");
    } finally {
      setSaving(false);
    }
  }

  if (failed) return <LoadError what={w("the notices")} onRetry={() => setAttempt((n) => n + 1)} />;

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.notices}
        title={w("Notices")}
        description={canManage ? "School-wide circulars. Parents and students see these in their portal." : w("News from the school, newest first.")}
        actions={
          canManage ? (
            <Button onClick={() => setOpen(true)}>
              <Plus data-icon="inline-start" />
              New notice
            </Button>
          ) : undefined
        }
      />

      <TableCard
        toolbar={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder={w("Search notices")} />
            <span className="ml-auto">
              {canManage ? <CountLabel count={visible.length} noun="notice" /> : null}
            </span>
          </>
        }
      >
        {loading ? (
          <div className="divide-y divide-border" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex gap-4 px-5 py-4">
                <Skeleton className="size-10 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-3/4" />
                </div>
              </div>
            ))}
          </div>
        ) : !visible.length ? (
          <TableEmpty
            icon={Megaphone}
            title={search ? w("No notices match your search") : w("No notices yet")}
            description={search ? undefined : canManage ? "Publish a circular to share it with every parent and student." : w("School announcements will appear here.")}
            action={
              search || !canManage ? undefined : (
                <Button size="sm" onClick={() => setOpen(true)}>
                  <Plus data-icon="inline-start" />
                  New notice
                </Button>
              )
            }
          />
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((n) => (
              <li key={n.id} className="flex gap-4 px-5 py-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Megaphone className="size-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <p className="font-semibold">{n.title}</p>
                    {n.publishedAt ? (
                      <span className="text-xs text-muted-foreground">{formatDate(n.publishedAt)}</span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm whitespace-pre-wrap text-muted-foreground">{n.body}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </TableCard>

      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="New notice"
        description="It is published straight away to the parent and student portals."
        submitLabel="Publish"
        saving={saving}
        error={error}
        onSubmit={onSubmit}
      >
        <FormField label="Title">
          <Input placeholder="e.g. School closed on Friday" value={title} onChange={(e) => setTitle(e.target.value)} />
        </FormField>
        <FormField label="Message">
          <Textarea
            rows={6}
            placeholder="Write the notice for parents and students"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </FormField>
      </FormDialog>
    </PageStack>
  );
}
