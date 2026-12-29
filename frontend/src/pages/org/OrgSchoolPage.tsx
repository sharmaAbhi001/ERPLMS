import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { FormField } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { YearFields } from "@/components/year-fields";
import { FeeChart } from "@/components/portal/fee-chart";
import {
  LoadError,
  LoadingBlock,
  NumberCard,
  NumberCards,
  PageMessage,
  PageTitle,
  PortalButton,
  SectionCard,
  ShareBar,
  StatusPill,
  type PillTone,
} from "@/components/portal/portal-kit";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { dayAfter, schoolYearFor, yearRequest } from "@/lib/academic-year";
import { apiPatch, apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { attendanceCard, count, feeCards, overviewSummary, plural, studentsNote, type Overview } from "@/lib/org-overview";
import { useOrgScope } from "@/lib/org-scope";
import { useApi } from "@/lib/use-api";
import { OnlinePayments } from "./OnlinePayments";

type Year = { id: number; name: string; status: "DRAFT" | "ACTIVE" | "ARCHIVED"; isCurrent: boolean; startDate: string; endDate: string; students: number };
type SchoolDetails = {
  id: number;
  name: string;
  code: string;
  board: string | null;
  principal: string | null;
  address: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  pin: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  year: { id: number; name: string } | null;
  levels: Array<{ name: string; students: number }>;
  years: Year[];
};

const message = (e: unknown) => (e instanceof Error ? e.message : "Please try again.");

export function OrgSchoolPage() {
  const id = Number(useParams().schoolId);
  const navigate = useNavigate();
  const { setSessionContext, hasPermission } = useAuth();
  const { apiPath, year } = useOrgScope();
  const details = useApi<SchoolDetails>(`/org-reports/schools/${id}${year ? `?year=${encodeURIComponent(year)}` : ""}`);
  const figures = useApi<Overview>(apiPath("/org-reports/overview", id));
  const [opening, setOpening] = useState(false);
  const school = details.data;
  const retry = () => {
    details.retry();
    figures.retry();
  };

  async function openWorkspace(yearId: number) {
    setOpening(true);
    try {
      await setSessionContext(yearId, id);
      navigate(`/s/${id}/a/${yearId}/dashboard`);
    } catch (e) {
      toast.add({ title: "Could not open the school workspace", description: message(e), type: "error" });
      setOpening(false);
    }
  }

  if (details.error || figures.error) {
    const missing = /not found|denied/i.test(details.error ?? "");
    return (
      <Frame title="School">
        {missing ? (
          <PageMessage alert title="This school is not in your organization" text="It may have been removed, or the link is wrong." action={<PortalButton main nativeButton={false} render={<Link to="/org/schools" />}>See all schools</PortalButton>} />
        ) : (
          <LoadError what="this school" onRetry={retry} />
        )}
      </Frame>
    );
  }
  if (!school || !figures.data) {
    return (
      <Frame title={school?.name ?? "School"} summary="Loading the latest figures…">
        <div aria-hidden className="grid gap-5">
          <NumberCards>{[1, 2, 3, 4].map((i) => <LoadingBlock key={i} className="h-[138px]" />)}</NumberCards>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><LoadingBlock className="h-80" /><LoadingBlock className="h-80" /></div>
        </div>
      </Frame>
    );
  }

  const data = figures.data;
  const [collected, outstanding] = feeCards(data);
  return (
    <Frame
      title={school.name}
      summary={overviewSummary(data.schools.filter((s) => s.id === id))}
      action={
        school.year ? (
          <PortalButton main disabled={opening} onClick={() => void openWorkspace(school.year!.id)}>
            {opening ? "Opening…" : "Open school workspace"}
          </PortalButton>
        ) : undefined
      }
    >
      <NumberCards>
        <NumberCard lead label="Students" value={count(data.totals.students)} note={studentsNote(1, data.totals.teachers)} />
        <NumberCard {...attendanceCard(data)} />
        <NumberCard {...collected} />
        <NumberCard {...outstanding} />
      </NumberCards>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <FeeChart months={data.feeMonths} inPlan={data.totals.fees !== null} />
        <Levels levels={school.levels} year={school.year?.name ?? null} />
        <Years school={school} opening={opening} onOpen={(y) => void openWorkspace(y)} onChanged={retry} />
        <Details school={school} onChanged={retry} />
        {hasPermission("org.schools.manage") ? <OnlinePayments schoolId={id} /> : null}
      </div>
    </Frame>
  );
}

function Frame({ title, summary, action, children }: { title: string; summary?: string; action?: ReactNode; children: ReactNode }) {
  const { setSchool } = useOrgScope();
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <button type="button" onClick={() => setSchool(null)} className="flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronLeft className="size-4" />All schools
        </button>
        <PageTitle title={title} summary={summary} action={action} />
      </div>
      {children}
    </div>
  );
}

function Levels({ levels, year }: { levels: SchoolDetails["levels"]; year: string | null }) {
  const total = levels.reduce((t, l) => t + l.students, 0);
  return (
    <SectionCard title="Students by level" note={total ? `${plural(total, "student")} in ${year}` : undefined}>
      {total ? (
        <ul className="grid gap-4 px-5 pb-5">
          {levels.map((l) => (
            <li key={l.name}>
              <div className="mb-1.5 flex justify-between gap-4 text-sm">
                <span>{l.name}</span>
                <span className="font-medium tabular-nums">{count(l.students)}</span>
              </div>
              <ShareBar value={(l.students / total) * 100} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-8 text-sm text-muted-foreground">No students yet. Open the school workspace to admit or import them.</p>
      )}
    </SectionCard>
  );
}

const EDITABLE: Array<{ key: string; label: string; from: (s: SchoolDetails) => string | null; type?: string }> = [
  { key: "schoolName", label: "School name", from: (s) => s.name },
  { key: "principalName", label: "Principal", from: (s) => s.principal },
  { key: "boardType", label: "Board", from: (s) => s.board },
  { key: "schoolPhoneNumber", label: "Phone", from: (s) => s.phone },
  { key: "schoolEmail", label: "Email", from: (s) => s.email, type: "email" },
  { key: "schoolWebsite", label: "Website", from: (s) => s.website },
  { key: "schoolAddress", label: "Street address", from: (s) => s.street },
  { key: "schoolCity", label: "City", from: (s) => s.city },
  { key: "schoolState", label: "State", from: (s) => s.state },
  { key: "schoolZipCode", label: "PIN code", from: (s) => s.pin },
];

function EditDetails({ school, onClose, onSaved }: { school: SchoolDetails; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(EDITABLE.map((f) => [f.key, f.from(school) ?? ""])));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiPatch(`/schools/${school.id}`, form);
      toast.add({ title: "School details saved", type: "success" });
      onSaved();
    } catch (err) {
      setError(message(err));
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit school details</DialogTitle>
          <DialogDescription>Leave a box empty if you do not have it yet.</DialogDescription>
        </DialogHeader>
        <form id="edit-school" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          {EDITABLE.map((f) => (
            <FormField key={f.key} label={f.label} htmlFor={`edit-${f.key}`}>
              <Input id={`edit-${f.key}`} type={f.type} required={f.key === "schoolName"} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
            </FormField>
          ))}
          {error ? <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p> : null}
        </form>
        <DialogFooter>
          <PortalButton onClick={onClose}>Cancel</PortalButton>
          <PortalButton main type="submit" form="edit-school" disabled={saving}>{saving ? "Saving…" : "Save details"}</PortalButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Details({ school, onChanged }: { school: SchoolDetails; onChanged: () => void }) {
  const { hasPermission } = useAuth();
  const { refresh } = useOrgScope();
  const [editing, setEditing] = useState(false);
  const rows: Array<[string, string | null]> = [
    ["Principal", school.principal],
    ["Board", school.board],
    ["Phone", school.phone],
    ["Email", school.email],
    ["Website", school.website],
    ["Address", school.address],
    ["Short code on receipts", school.code],
  ];
  return (
    <SectionCard title="School details">
      <dl className="divide-y border-t">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[minmax(7rem,2fr)_3fr] gap-4 px-5 py-3 text-sm">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={value ? "break-words" : "text-muted-foreground"}>{value ?? "Not added"}</dd>
          </div>
        ))}
      </dl>
      {hasPermission("org.schools.manage") ? (
        <div className="mt-auto border-t px-5 py-4"><PortalButton onClick={() => setEditing(true)}>Edit details</PortalButton></div>
      ) : null}
      {editing ? (
        <EditDetails
          school={school}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
            refresh();
          }}
        />
      ) : null}
    </SectionCard>
  );
}

const YEAR_STATUS: Record<Year["status"], { word: string; tone: PillTone }> = {
  ACTIVE: { word: "Active", tone: "success" },
  DRAFT: { word: "Not started", tone: "warning" },
  ARCHIVED: { word: "Closed", tone: "neutral" },
};

function Years({ school, opening, onOpen, onChanged }: { school: SchoolDetails; opening: boolean; onOpen: (yearId: number) => void; onChanged: () => void }) {
  const { hasPermission } = useAuth();
  const { refresh } = useOrgScope();
  const canManage = hasPermission("school.academics.manage");
  const [adding, setAdding] = useState(false);
  const [change, setChange] = useState<{ year: Year; to: "ACTIVE" | "ARCHIVED" } | null>(null);
  const [saving, setSaving] = useState(false);
  const active = school.years.find((y) => y.status === "ACTIVE");

  async function save() {
    if (!change) return;
    setSaving(true);
    try {
      await apiPatch(`/academics/sessions/${change.year.id}/status`, { status: change.to });
      toast.add({ title: `${change.year.name} is now ${YEAR_STATUS[change.to].word.toLowerCase()}`, type: "success" });
      setChange(null);
      onChanged();
    } catch (e) {
      toast.add({ title: `Could not change ${change.year.name}`, description: message(e), type: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard title="Academic years" note={school.years.length ? "Only one year is active at a time." : undefined}>
      {school.years.length ? (
        <ul className="divide-y border-t">
          {school.years.map((y) => (
            <li key={y.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
              <div>
                <p className="flex items-center gap-3 text-sm font-semibold">{y.name}<StatusPill tone={YEAR_STATUS[y.status].tone}>{YEAR_STATUS[y.status].word}</StatusPill></p>
                <p className="mt-1 text-[13px] text-muted-foreground">{formatDate(y.startDate)} to {formatDate(y.endDate)}, {plural(y.students, "student")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {canManage && y.status !== "ACTIVE" ? <PortalButton onClick={() => setChange({ year: y, to: "ACTIVE" })}>Make active</PortalButton> : null}
                {canManage && y.status === "ACTIVE" ? <PortalButton onClick={() => setChange({ year: y, to: "ARCHIVED" })}>Close year</PortalButton> : null}
                <PortalButton disabled={opening} aria-label={`Open ${y.name}`} onClick={() => onOpen(y.id)}>Open</PortalButton>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-4 text-sm text-muted-foreground">No academic year yet. Add the first one to open the school workspace.</p>
      )}
      {canManage ? (
        <div className="mt-auto border-t px-5 py-4"><PortalButton main={!school.years.length} onClick={() => setAdding(true)}>Add academic year</PortalButton></div>
      ) : null}

      <AddYear
        open={adding}
        onClose={() => setAdding(false)}
        school={school}
        onAdded={() => {
          setAdding(false);
          onChanged();
          refresh();
        }}
      />
      <AlertDialog open={change !== null} onOpenChange={(open) => !open && setChange(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{change?.to === "ACTIVE" ? `Make ${change.year.name} the active year?` : `Close ${change?.year.name}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {change?.to === "ACTIVE"
                ? `${active ? `${active.name} will be closed. ` : ""}${school.name} will work in ${change.year.name}. You can change this again later.`
                : `${school.name} will have no active year until you make one active. Its records are kept.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <PortalButton onClick={() => setChange(null)}>Cancel</PortalButton>
            <PortalButton main disabled={saving} onClick={() => void save()}>{change?.to === "ACTIVE" ? "Make active" : "Close year"}</PortalButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SectionCard>
  );
}

function AddYear({ open, onClose, onAdded, school }: { open: boolean; onClose: () => void; onAdded: () => void; school: SchoolDetails }) {
  const last = school.years[0];
  const [form, setForm] = useState(() => schoolYearFor(last ? dayAfter(last.endDate) : new Date()));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (form.endDate <= form.startDate) return setError("The last day must be after the first day.");
    setSaving(true);
    setError(null);
    try {
      await apiPost("/academics/sessions", yearRequest(school.id, form, school.years.length ? "DRAFT" : "ACTIVE"));
      toast.add({ title: `${form.name} added`, type: "success" });
      onAdded();
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add academic year</DialogTitle>
          <DialogDescription>{school.years.length ? "It stays not started until you make it active." : "This will be the school's active year."}</DialogDescription>
        </DialogHeader>
        <form id="add-year" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <YearFields value={form} onChange={setForm} />
          {error ? <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p> : null}
        </form>
        <DialogFooter>
          <PortalButton onClick={onClose}>Cancel</PortalButton>
          <PortalButton main type="submit" form="add-year" disabled={saving}>{saving ? "Adding…" : "Add academic year"}</PortalButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
