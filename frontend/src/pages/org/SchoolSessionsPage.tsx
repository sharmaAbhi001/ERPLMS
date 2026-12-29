import { useEffect, useState, type FormEvent } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Archive,
  CalendarDays,
  CalendarPlus,
  CircleAlert,
  CirclePlay,
  DoorOpen,
} from "lucide-react";
import { apiGet, apiPost, apiPatch, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { PageEmpty } from "@/components/page-empty";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth";
import { AcademicSessionsSkeleton } from "@/components/ui/session-skeleton";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type Session = {
  id: number;
  academicYear: string;
  academicYearCode: string;
  status: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
};

type School = {
  id: number;
  schoolName: string;
  schoolCode: string;
  academicYears?: Session[];
};

const EMPTY_FORM = {
  academicYear: "",
  academicYearCode: "",
  academicYearDescription: "",
  startDate: "",
  endDate: "",
  status: "DRAFT",
};

const STATUS_TONE: Record<string, StatusTone> = {
  ACTIVE: "success",
  DRAFT: "warning",
  ARCHIVED: "muted",
};

function monthsBetween(start: string, end: string) {
  const a = new Date(start);
  const b = new Date(end);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.max(1, Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24 * 30.44)));
}

function yearProgress(start: string, end: string) {
  const a = new Date(start).getTime();
  const b = new Date(end).getTime();
  const now = Date.now();
  if (!a || !b || b <= a) return 0;
  return Math.min(100, Math.max(0, ((now - a) / (b - a)) * 100));
}

export function SchoolSessionsPage() {
  const { schoolId } = useParams();
  const { setSessionContext } = useAuth();
  const navigate = useNavigate();
  const [school, setSchool] = useState<School | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  async function openSession(sessionId: number) {
    setBusyId(sessionId);
    try {
      await setSessionContext(sessionId, Number(schoolId));
      navigate(`/s/${schoolId}/a/${sessionId}/academics`);
    } finally {
      setBusyId(null);
    }
  }

  async function load() {
    const id = Number(schoolId);
    const [s, list] = await Promise.all([
      apiGet<School>(`/schools/${id}`),
      apiGet<Session[]>(`/academics/sessions?schoolId=${id}`),
    ]);
    setSchool(s);
    setSessions(list);
    setLoading(false);
  }

  useEffect(() => {
    void load().catch(() => setLoading(false));
  }, [schoolId]);

  async function createSession(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiPost("/academics/sessions", {
        schoolId: Number(schoolId),
        academicYear: form.academicYear,
        academicYearCode: form.academicYearCode,
        academicYearDescription: form.academicYearDescription || undefined,
        startDate: form.startDate,
        endDate: form.endDate,
        status: form.status,
      });
      setShowForm(false);
      setForm(EMPTY_FORM);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed");
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(id: number, status: string) {
    setBusyId(id);
    try {
      await apiPatch(`/academics/sessions/${id}/status`, { status });
      await load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <PageHeader
        icon={PAGE_ICONS.school}
        crumbs={[{ label: "Schools", to: "/org/schools" }, { label: school?.schoolName ?? "School" }]}
        title={loading && !school ? "Loading school…" : (school?.schoolName ?? "School")}
        description={
          school ? `${school.schoolCode} · Academic years` : "Academic years"
        }
        actions={
          <Button onClick={() => setShowForm(true)}>
            <CalendarPlus data-icon="inline-start" />
            New academic year
          </Button>
        }
      />

      {loading ? (
        <AcademicSessionsSkeleton />
      ) : sessions.length === 0 ? (
        <PageEmpty
          icon={CalendarDays}
          title="No academic years yet"
          description="Create the first academic year (for example 2026-27) to open the school workspace."
          action={
            <Button onClick={() => setShowForm(true)}>
              <CalendarPlus data-icon="inline-start" />
              New academic year
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {sessions.map((session) => {
            const months = monthsBetween(session.startDate, session.endDate);
            const progress = session.status === "ACTIVE" ? yearProgress(session.startDate, session.endDate) : null;
            const busy = busyId === session.id;
            return (
              <Card
                key={session.id}
                className={cn(session.isCurrent && "ring-2 ring-primary/50")}
              >
                <CardContent className="space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={cn(
                          "flex size-10 shrink-0 items-center justify-center rounded-lg",
                          session.status === "ACTIVE" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                        )}
                      >
                        <CalendarDays className="size-5" strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-lg font-semibold leading-tight">{session.academicYear}</p>
                        <p className="mt-0.5 font-mono text-xs text-muted-foreground">{session.academicYearCode}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <StatusBadge tone={STATUS_TONE[session.status] ?? "muted"} icon={false}>
                        {session.status.charAt(0) + session.status.slice(1).toLowerCase()}
                      </StatusBadge>
                      {session.isCurrent ? (
                        <span className="text-[11px] font-medium text-primary">Current year</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium tabular-nums">
                        {formatDate(session.startDate)} – {formatDate(session.endDate)}
                      </span>
                      {months ? <span className="text-xs text-muted-foreground">{months} months</span> : null}
                    </div>
                    {progress !== null ? (
                      <div className="mt-2.5">
                        <div className="h-1.5 overflow-hidden rounded-full bg-background">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">{Math.round(progress)}% of the year completed</p>
                      </div>
                    ) : null}
                  </div>
                </CardContent>
                <CardFooter className="flex-wrap gap-2">
                  <Button size="sm" disabled={busy} onClick={() => void openSession(session.id)}>
                    {busy ? <Spinner data-icon="inline-start" /> : <DoorOpen data-icon="inline-start" />}
                    Open workspace
                  </Button>
                  {session.status !== "ACTIVE" ? (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void setStatus(session.id, "ACTIVE")}>
                      <CirclePlay data-icon="inline-start" />
                      Activate
                    </Button>
                  ) : null}
                  {session.status !== "ARCHIVED" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      className="ml-auto text-muted-foreground"
                      onClick={() => void setStatus(session.id, "ARCHIVED")}
                    >
                      <Archive data-icon="inline-start" />
                      Archive
                    </Button>
                  ) : null}
                </CardFooter>
              </Card>
            );
          })}

          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="group flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex size-11 items-center justify-center rounded-xl bg-muted group-hover:bg-primary/10">
              <CalendarPlus className="size-5" />
            </span>
            <span className="text-sm font-medium">New academic year</span>
          </button>
        </div>
      )}

      <Dialog
        open={showForm}
        onOpenChange={(open) => {
          setShowForm(open);
          if (!open) setError(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New academic year</DialogTitle>
            <DialogDescription>
              {school ? `For ${school.schoolName}. ` : ""}It starts as a draft; activate it when you are ready.
            </DialogDescription>
          </DialogHeader>
          <form id="new-session" onSubmit={createSession} className="grid gap-4 sm:grid-cols-2">
            {error ? (
              <Alert variant="destructive" className="sm:col-span-2">
                <CircleAlert />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <FormField label="Name">
              <Input
                required
                placeholder="2026-27"
                value={form.academicYear}
                onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
              />
            </FormField>
            <FormField label="Code">
              <Input
                required
                placeholder="AY2627"
                value={form.academicYearCode}
                onChange={(e) => setForm({ ...form, academicYearCode: e.target.value })}
              />
            </FormField>
            <FormField label="Start date">
              <DatePicker
                required
                value={form.startDate}
                onChange={(startDate) => setForm({ ...form, startDate })}
              />
            </FormField>
            <FormField label="End date">
              <DatePicker
                required
                value={form.endDate}
                onChange={(endDate) => setForm({ ...form, endDate })}
              />
            </FormField>
            <FormField label="Description (optional)" className="sm:col-span-2">
              <Textarea
                rows={3}
                value={form.academicYearDescription}
                onChange={(e) => setForm({ ...form, academicYearDescription: e.target.value })}
              />
            </FormField>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-session" disabled={saving}>
              {saving ? <Spinner data-icon="inline-start" /> : null}
              {saving ? "Creating…" : "Create academic year"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
