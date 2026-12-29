import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BookCopy,
  BookOpen,
  CalendarClock,
  Library,
  Plus,
  RotateCcw,
  ScanBarcode,
  Settings2,
  UserRound,
  X,
} from "lucide-react";
import { apiGet, apiPatch, apiPost, apiPut, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import {
  CodeChip,
  FieldGrid,
  FieldGroupLabel,
  FormDialog,
  FormError,
  PageStack,
  SearchInput,
  SectionCard,
  StatRowSkeleton,
  TableCard,
  TableEmpty,
  TableSkeleton,
} from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { loanStatus, type Loan } from "@/pages/me/SelfServicePages";
import type { SessionCtx } from "./session-ctx";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type Summary = {
  titles: number;
  copies: number;
  available: number;
  issued: number;
  lost: number;
  damaged: number;
  activeLoans: number;
  overdue: number;
};

type Item = {
  id: number;
  title: string;
  author: string | null;
  isbn: string | null;
  publisher: string | null;
  edition: string | null;
  category: string | null;
  language: string | null;
  shelfLocation: string | null;
  copies: number;
  available: number;
  onLoan: number;
};

type Copy = {
  id: number;
  accessionNumber: string;
  condition: string;
  status: string;
  notes: string | null;
};

type ItemDetail = Omit<Item, "onLoan"> & { copiesList: Copy[]; loans: Loan[] };

type Borrower = {
  borrowerType: "STUDENT" | "STAFF";
  studentEnrollmentId?: number;
  borrowerUserId?: number;
  name: string;
  detail: string;
};

type Settings = { studentLoanDays: number; staffLoanDays: number; studentMaxBooks: number; staffMaxBooks: number };

const CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR", "DAMAGED"];

function copyTone(status: string): StatusTone {
  if (status === "AVAILABLE") return "success";
  if (status === "ISSUED") return "info";
  if (status === "LOST" || status === "WITHDRAWN") return "danger";
  return "warning";
}

const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function LibraryPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const canManage = useAuth().hasPermission("school.library.manage");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [tab, setTab] = useState(canManage ? "desk" : "catalogue");
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    apiGet<Summary>(`/ops/library/summary?schoolId=${schoolId}`)
      .then(setSummary)
      .catch(() => setSummary(null));
  }, [schoolId, version]);

  return (
    <PageStack>
      <PageHeader
        title="Library"
        description="Catalogue, copies and loans for students and staff"
        icon={Library}
      />

      {!summary ? (
        <StatRowSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard icon={BookOpen} label="Titles" value={summary.titles} hint={`${summary.copies} copies`} />
          <StatCard icon={BookCopy} label="On the shelf" value={summary.available} tone="success" />
          <StatCard icon={ArrowUpFromLine} label="On loan" value={summary.activeLoans} tone="info" />
          <StatCard
            icon={CalendarClock}
            label="Overdue"
            value={summary.overdue}
            tone={summary.overdue ? "danger" : "neutral"}
            hint={summary.lost ? `${summary.lost} lost · ${summary.damaged} damaged` : undefined}
          />
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-5">
        <TabsList className="w-full sm:w-fit">
          {canManage ? <TabsTrigger value="desk">Issue & return</TabsTrigger> : null}
          <TabsTrigger value="catalogue">Catalogue</TabsTrigger>
          <TabsTrigger value="loans">Loans</TabsTrigger>
          <TabsTrigger value="settings">Rules</TabsTrigger>
        </TabsList>
        {canManage ? (
          <TabsContent value="desk">
            <IssueDesk schoolId={schoolId} academicYearId={academicYearId} onChange={bump} version={version} />
          </TabsContent>
        ) : null}
        <TabsContent value="catalogue">
          <Catalogue schoolId={schoolId} canManage={canManage} onChange={bump} version={version} />
        </TabsContent>
        <TabsContent value="loans">
          <Loans schoolId={schoolId} canManage={canManage} onChange={bump} version={version} />
        </TabsContent>
        <TabsContent value="settings">
          <LibrarySettingsCard schoolId={schoolId} canManage={canManage} />
        </TabsContent>
      </Tabs>
    </PageStack>
  );
}

/* ------------------------------------------------------------------ */
/* Issue & return desk                                                 */
/* ------------------------------------------------------------------ */

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function BorrowerPicker({
  schoolId,
  academicYearId,
  value,
  onChange,
}: {
  schoolId: number;
  academicYearId: number;
  value: Borrower | null;
  onChange: (b: Borrower | null) => void;
}) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [results, setResults] = useState<Borrower[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (dq.trim().length < 2) {
      setResults([]);
      return;
    }
    setLoading(true);
    apiGet<Borrower[]>(
      `/ops/library/borrowers?schoolId=${schoolId}&academicYearId=${academicYearId}&q=${encodeURIComponent(dq.trim())}`,
    )
      .then(setResults)
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  }, [dq, schoolId, academicYearId]);

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5">
        <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">
          <UserRound className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{value.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {value.borrowerType === "STUDENT" ? "Student" : "Staff"} · {value.detail}
          </p>
        </div>
        <Button type="button" size="icon" variant="ghost" aria-label="Change borrower" onClick={() => onChange(null)}>
          <X />
        </Button>
      </div>
    );
  }
  return (
    <div className="relative">
      <Input
        placeholder="Search student or staff by name or roll no."
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {dq.trim().length >= 2 ? (
        <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg">
          {loading ? (
            <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
              <Spinner /> Searching…
            </div>
          ) : !results.length ? (
            <p className="p-3 text-sm text-muted-foreground">No one found.</p>
          ) : (
            results.map((b) => (
              <button
                key={`${b.borrowerType}-${b.studentEnrollmentId ?? b.borrowerUserId}`}
                type="button"
                onClick={() => {
                  onChange(b);
                  setQ("");
                }}
                className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left hover:bg-muted"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{b.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{b.detail}</span>
                </span>
                <StatusBadge tone={b.borrowerType === "STUDENT" ? "info" : "success"} icon={false}>
                  {b.borrowerType === "STUDENT" ? "Student" : "Staff"}
                </StatusBadge>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

type Lookup = { copy: Copy & { item: Item }; loan: Loan | null };

function IssueDesk({
  schoolId,
  academicYearId,
  onChange,
  version,
}: {
  schoolId: number;
  academicYearId: number;
  onChange: () => void;
  version: number;
}) {
  // Issue
  const [accession, setAccession] = useState("");
  const [found, setFound] = useState<Lookup | null>(null);
  const [borrower, setBorrower] = useState<Borrower | null>(null);
  const [days, setDays] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  // Return
  const [retAcc, setRetAcc] = useState("");
  const [retFound, setRetFound] = useState<Lookup | null>(null);
  const [condition, setCondition] = useState("GOOD");
  const [returning, setReturning] = useState(false);
  const [retError, setRetError] = useState<string | null>(null);
  const retRef = useRef<HTMLInputElement>(null);
  // Due soon
  const [due, setDue] = useState<Loan[] | null>(null);

  useEffect(() => {
    apiGet<Loan[]>(`/ops/library/issues?schoolId=${schoolId}&status=active`)
      .then((rows) => setDue(rows.slice(0, 8)))
      .catch(() => setDue([]));
  }, [schoolId, version]);

  async function lookup(acc: string) {
    return apiGet<Lookup>(`/ops/library/copies/lookup?schoolId=${schoolId}&accession=${encodeURIComponent(acc.trim())}`);
  }

  async function findIssue(e?: FormEvent) {
    e?.preventDefault();
    if (!accession.trim()) return;
    setIssueError(null);
    setFound(null);
    try {
      setFound(await lookup(accession));
    } catch (err) {
      setIssueError(errMsg(err, "Copy not found"));
    }
  }

  async function issue() {
    if (!found || !borrower) return;
    setIssuing(true);
    setIssueError(null);
    try {
      const loan = await apiPost<Loan>("/ops/library/issue", {
        schoolId,
        copyId: found.copy.id,
        borrowerType: borrower.borrowerType,
        studentEnrollmentId: borrower.studentEnrollmentId,
        borrowerUserId: borrower.borrowerUserId,
        days: days ? Number(days) : undefined,
      });
      toast.add({ title: `Issued to ${loan.borrowerName}`, description: `Due ${formatDate(loan.dueAt)}`, type: "success" });
      setAccession("");
      setFound(null);
      setDays("");
      onChange();
    } catch (err) {
      setIssueError(errMsg(err, "Could not issue"));
    } finally {
      setIssuing(false);
    }
  }

  async function findReturn(e?: FormEvent) {
    e?.preventDefault();
    if (!retAcc.trim()) return;
    setRetError(null);
    setRetFound(null);
    try {
      const r = await lookup(retAcc);
      if (!r.loan) setRetError("This copy is not on loan.");
      setRetFound(r);
    } catch (err) {
      setRetError(errMsg(err, "Copy not found"));
    }
  }

  async function doReturn(loanId: number, cond = condition) {
    setReturning(true);
    setRetError(null);
    try {
      const loan = await apiPost<Loan>(`/ops/library/issues/${loanId}/return`, { condition: cond });
      toast.add({ title: `Returned: ${loan.title}`, type: "success" });
      setRetAcc("");
      setRetFound(null);
      setCondition("GOOD");
      onChange();
      retRef.current?.focus();
    } catch (err) {
      setRetError(errMsg(err, "Could not return"));
    } finally {
      setReturning(false);
    }
  }

  const copyAvailable = found?.copy.status === "AVAILABLE";

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Issue a book" description="Scan or type the accession number" icon={ArrowUpFromLine}>
          <div className="flex flex-col gap-4">
            <form onSubmit={findIssue} className="flex gap-2">
              <div className="relative flex-1">
                <ScanBarcode className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Accession no. e.g. ACC-000123"
                  value={accession}
                  onChange={(e) => setAccession(e.target.value)}
                />
              </div>
              <Button type="submit" variant="outline">
                Find
              </Button>
            </form>
            {found ? (
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{found.copy.item.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[found.copy.item.author, found.copy.accessionNumber, cap(found.copy.condition)]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <StatusBadge tone={copyTone(found.copy.status)}>{cap(found.copy.status)}</StatusBadge>
                </div>
                {found.loan ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    With {found.loan.borrowerName}, due {formatDate(found.loan.dueAt)}
                  </p>
                ) : null}
              </div>
            ) : null}
            <FormField label="Borrower">
              <BorrowerPicker
                schoolId={schoolId}
                academicYearId={academicYearId}
                value={borrower}
                onChange={setBorrower}
              />
            </FormField>
            <FormField label="Loan days (leave empty for the default)">
              <Input type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
            </FormField>
            <FormError error={issueError} />
            <Button onClick={() => void issue()} disabled={!copyAvailable || !borrower || issuing}>
              {issuing ? <Spinner data-icon="inline-start" /> : <ArrowUpFromLine data-icon="inline-start" />}
              Issue book
            </Button>
          </div>
        </SectionCard>

        <SectionCard title="Return a book" description="Scan the accession number to check it back in" icon={ArrowDownToLine}>
          <div className="flex flex-col gap-4">
            <form onSubmit={findReturn} className="flex gap-2">
              <div className="relative flex-1">
                <ScanBarcode className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={retRef}
                  className="pl-9"
                  placeholder="Accession no."
                  value={retAcc}
                  onChange={(e) => setRetAcc(e.target.value)}
                />
              </div>
              <Button type="submit" variant="outline">
                Find
              </Button>
            </form>
            {retFound?.loan ? (
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="truncate font-semibold">{retFound.loan.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {retFound.loan.borrowerName} · {retFound.loan.borrowerDetail}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    Issued {formatDate(retFound.loan.issuedAt)} · due {formatDate(retFound.loan.dueAt)}
                  </span>
                  <StatusBadge tone={loanStatus(retFound.loan).tone}>{loanStatus(retFound.loan).label}</StatusBadge>
                </div>
              </div>
            ) : null}
            <FormField label="Condition on return">
              <NativeSelect className="w-full" value={condition} onChange={(e) => setCondition(e.target.value)}>
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {cap(c)}
                  </option>
                ))}
                <option value="LOST">Lost (not returned)</option>
              </NativeSelect>
            </FormField>
            <FormError error={retError} />
            <Button
              onClick={() => retFound?.loan && void doReturn(retFound.loan.id)}
              disabled={!retFound?.loan || returning}
            >
              {returning ? <Spinner data-icon="inline-start" /> : <ArrowDownToLine data-icon="inline-start" />}
              Check in
            </Button>
          </div>
        </SectionCard>
      </div>

      <TableCard title="Due back first" description="Open loans, earliest due date first">
        {!due ? (
          <TableSkeleton rows={4} cols={5} />
        ) : !due.length ? (
          <TableEmpty icon={BookOpen} title="Nothing on loan" description="Issued books appear here." />
        ) : (
          <LoanTable rows={due} canManage onReturn={(l) => void doReturn(l.id, "GOOD")} />
        )}
      </TableCard>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Loans                                                               */
/* ------------------------------------------------------------------ */

function LoanTable({
  rows,
  canManage,
  onReturn,
  onRenew,
}: {
  rows: Loan[];
  canManage: boolean;
  onReturn?: (l: Loan) => void;
  onRenew?: (l: Loan) => void;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Book</TableHead>
          <TableHead>Borrower</TableHead>
          <TableHead>Issued</TableHead>
          <TableHead>Due</TableHead>
          <TableHead>Status</TableHead>
          {canManage ? <TableHead /> : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((l) => {
          const st = loanStatus(l);
          return (
            <TableRow key={l.id}>
              <TableCell>
                <p className="max-w-64 truncate font-medium">{l.title}</p>
                {l.accessionNumber ? <CodeChip>{l.accessionNumber}</CodeChip> : null}
              </TableCell>
              <TableCell>
                <p className="font-medium">{l.borrowerName}</p>
                <p className="text-xs text-muted-foreground">
                  {l.borrowerType === "STUDENT" ? "Student" : "Staff"} · {l.borrowerDetail}
                </p>
              </TableCell>
              <TableCell className="whitespace-nowrap">{formatDate(l.issuedAt)}</TableCell>
              <TableCell className="whitespace-nowrap">{l.returnedAt ? formatDate(l.returnedAt) : formatDate(l.dueAt)}</TableCell>
              <TableCell>
                <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
              </TableCell>
              {canManage ? (
                <TableCell className="text-right whitespace-nowrap">
                  {!l.returnedAt ? (
                    <div className="flex justify-end gap-1">
                      {onRenew ? (
                        <Button size="sm" variant="ghost" onClick={() => onRenew(l)}>
                          <RotateCcw data-icon="inline-start" />
                          Renew
                        </Button>
                      ) : null}
                      {onReturn ? (
                        <Button size="sm" variant="outline" onClick={() => onReturn(l)}>
                          Return
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </TableCell>
              ) : null}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function Loans({
  schoolId,
  canManage,
  onChange,
  version,
}: {
  schoolId: number;
  canManage: boolean;
  onChange: () => void;
  version: number;
}) {
  const [status, setStatus] = useState("active");
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 350);
  const [rows, setRows] = useState<Loan[] | null>(null);

  useEffect(() => {
    setRows(null);
    const p = new URLSearchParams({ schoolId: String(schoolId), status });
    if (type) p.set("borrowerType", type);
    if (dq.trim()) p.set("q", dq.trim());
    apiGet<Loan[]>(`/ops/library/issues?${p}`)
      .then(setRows)
      .catch(() => setRows([]));
  }, [schoolId, status, type, dq, version]);

  async function act(url: string, ok: string) {
    try {
      await apiPost(url, {});
      toast.add({ title: ok, type: "success" });
      onChange();
    } catch (err) {
      toast.add({ title: errMsg(err, "Action failed"), type: "error" });
    }
  }

  return (
    <TableCard
      toolbar={
        <>
          <div className="flex gap-1 rounded-lg bg-muted p-1">
            {[
              ["active", "On loan"],
              ["overdue", "Overdue"],
              ["returned", "Returned"],
              ["all", "All"],
            ].map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setStatus(v)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm font-medium",
                  status === v ? "bg-background shadow-xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <NativeSelect aria-label="Borrower type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Students & staff</option>
            <option value="STUDENT">Students</option>
            <option value="STAFF">Staff</option>
          </NativeSelect>
          <SearchInput value={q} onChange={setQ} placeholder="Search book, accession or borrower" />
        </>
      }
    >
      {!rows ? (
        <TableSkeleton rows={6} cols={5} />
      ) : !rows.length ? (
        <TableEmpty icon={BookOpen} title="No loans" description="Nothing matches these filters." />
      ) : (
        <LoanTable
          rows={rows}
          canManage={canManage}
          onReturn={(l) => void act(`/ops/library/issues/${l.id}/return`, `Returned: ${l.title}`)}
          onRenew={(l) => void act(`/ops/library/issues/${l.id}/renew`, `Renewed: ${l.title}`)}
        />
      )}
    </TableCard>
  );
}

/* ------------------------------------------------------------------ */
/* Catalogue                                                           */
/* ------------------------------------------------------------------ */

const EMPTY_BOOK = {
  title: "",
  author: "",
  isbn: "",
  publisher: "",
  edition: "",
  category: "",
  language: "",
  shelfLocation: "",
  copies: "1",
  accessionNumbers: "",
};

function Catalogue({
  schoolId,
  canManage,
  onChange,
  version,
}: {
  schoolId: number;
  canManage: boolean;
  onChange: () => void;
  version: number;
}) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 350);
  const [category, setCategory] = useState("");
  const [data, setData] = useState<{ items: Item[]; categories: string[] } | null>(null);
  const [dialog, setDialog] = useState(false);
  const [form, setForm] = useState(EMPTY_BOOK);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);

  useEffect(() => {
    const p = new URLSearchParams({ schoolId: String(schoolId) });
    if (dq.trim()) p.set("q", dq.trim());
    if (category) p.set("category", category);
    apiGet<{ items: Item[]; categories: string[] }>(`/ops/library/items?${p}`)
      .then(setData)
      .catch(() => setData({ items: [], categories: [] }));
  }, [schoolId, dq, category, version]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const accessionNumbers = form.accessionNumbers
        .split(/[\s,]+/)
        .map((a) => a.trim())
        .filter(Boolean);
      const clean = (v: string) => v.trim() || undefined;
      await apiPost("/ops/library/items", {
        schoolId,
        title: form.title.trim(),
        author: clean(form.author),
        isbn: clean(form.isbn),
        publisher: clean(form.publisher),
        edition: clean(form.edition),
        category: clean(form.category),
        language: clean(form.language),
        shelfLocation: clean(form.shelfLocation),
        copies: Number(form.copies) || 0,
        accessionNumbers: accessionNumbers.length ? accessionNumbers : undefined,
      });
      toast.add({ title: "Book added", type: "success" });
      setDialog(false);
      setForm(EMPTY_BOOK);
      onChange();
    } catch (err) {
      setError(errMsg(err, "Could not add the book"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <TableCard
        actions={
          canManage ? (
            <Button onClick={() => setDialog(true)}>
              <Plus data-icon="inline-start" />
              Add book
            </Button>
          ) : undefined
        }
        title="Catalogue"
        description={data ? `${data.items.length} titles` : undefined}
        toolbar={
          <>
            <SearchInput value={q} onChange={setQ} placeholder="Title, author, ISBN or accession no." />
            <NativeSelect aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {(data?.categories ?? []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
          </>
        }
      >
        {!data ? (
          <TableSkeleton rows={6} cols={5} />
        ) : !data.items.length ? (
          <TableEmpty
            icon={BookOpen}
            title="No books yet"
            description={canManage ? "Add your first title and its copies." : "The catalogue is empty."}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Shelf</TableHead>
                <TableHead className="text-right">Copies</TableHead>
                <TableHead className="text-right">Available</TableHead>
                <TableHead className="text-right">On loan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((i) => (
                <TableRow key={i.id} className="cursor-pointer" onClick={() => setOpenId(i.id)}>
                  <TableCell>
                    <p className="max-w-80 truncate font-medium">{i.title}</p>
                    <p className="max-w-80 truncate text-xs text-muted-foreground">
                      {[i.author, i.isbn && `ISBN ${i.isbn}`].filter(Boolean).join(" · ") || "—"}
                    </p>
                  </TableCell>
                  <TableCell>{i.category ?? "—"}</TableCell>
                  <TableCell>{i.shelfLocation ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{i.copies}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    <span className={cn(i.available === 0 && "font-semibold text-destructive")}>{i.available}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{i.onLoan}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableCard>

      <FormDialog
        open={dialog}
        onOpenChange={setDialog}
        title="Add a book"
        description="Accession numbers are generated for each copy unless you type your own."
        onSubmit={save}
        submitLabel="Add book"
        saving={saving}
        error={error}
        size="lg"
      >
        <FormField label="Title">
          <Input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </FormField>
        <FieldGrid>
          <FormField label="Author">
            <Input value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} />
          </FormField>
          <FormField label="ISBN">
            <Input value={form.isbn} onChange={(e) => setForm({ ...form, isbn: e.target.value })} />
          </FormField>
          <FormField label="Publisher">
            <Input value={form.publisher} onChange={(e) => setForm({ ...form, publisher: e.target.value })} />
          </FormField>
          <FormField label="Edition">
            <Input value={form.edition} onChange={(e) => setForm({ ...form, edition: e.target.value })} />
          </FormField>
          <FormField label="Category">
            <Input
              list="library-categories"
              placeholder="e.g. Fiction, Science, Reference"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
          </FormField>
          <FormField label="Language">
            <Input value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} />
          </FormField>
          <FormField label="Shelf / rack">
            <Input value={form.shelfLocation} onChange={(e) => setForm({ ...form, shelfLocation: e.target.value })} />
          </FormField>
          <FormField label="Number of copies">
            <Input
              type="number"
              min={0}
              max={500}
              value={form.copies}
              onChange={(e) => setForm({ ...form, copies: e.target.value })}
            />
          </FormField>
        </FieldGrid>
        <FormField label="Accession numbers (optional, comma separated)">
          <Input
            placeholder="Leave empty to auto-number"
            value={form.accessionNumbers}
            onChange={(e) => setForm({ ...form, accessionNumbers: e.target.value })}
          />
        </FormField>
        <datalist id="library-categories">
          {(data?.categories ?? []).map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </FormDialog>

      <ItemSheet
        itemId={openId}
        canManage={canManage}
        onClose={() => setOpenId(null)}
        onChange={onChange}
        version={version}
      />
    </>
  );
}

function ItemSheet({
  itemId,
  canManage,
  onClose,
  onChange,
  version,
}: {
  itemId: number | null;
  canManage: boolean;
  onClose: () => void;
  onChange: () => void;
  version: number;
}) {
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [addCount, setAddCount] = useState("1");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!itemId) {
      setItem(null);
      return;
    }
    apiGet<ItemDetail>(`/ops/library/items/${itemId}`)
      .then((d) => {
        setItem(d);
        setForm({
          title: d.title,
          author: d.author ?? "",
          isbn: d.isbn ?? "",
          publisher: d.publisher ?? "",
          edition: d.edition ?? "",
          category: d.category ?? "",
          language: d.language ?? "",
          shelfLocation: d.shelfLocation ?? "",
        });
      })
      .catch(() => setItem(null));
  }, [itemId, version]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast.add({ title: ok, type: "success" });
      onChange();
    } catch (err) {
      toast.add({ title: errMsg(err, "Action failed"), type: "error" });
    } finally {
      setBusy(false);
    }
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const x of item?.copiesList ?? []) c[x.status] = (c[x.status] ?? 0) + 1;
    return c;
  }, [item]);

  return (
    <Sheet open={!!itemId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-b border-border">
          <SheetTitle>{item?.title ?? "Book"}</SheetTitle>
          <SheetDescription>
            {item ? [item.author, item.category, item.shelfLocation && `Shelf ${item.shelfLocation}`].filter(Boolean).join(" · ") : ""}
          </SheetDescription>
        </SheetHeader>
        {!item ? (
          <div className="p-5">
            <TableSkeleton rows={5} cols={3} />
          </div>
        ) : (
          <div className="flex flex-col gap-6 p-5">
            <div className="flex flex-wrap gap-2">
              {Object.entries(counts).map(([s, n]) => (
                <StatusBadge key={s} tone={copyTone(s)}>
                  {n} {cap(s).toLowerCase()}
                </StatusBadge>
              ))}
            </div>

            {canManage ? (
              edit ? (
                <form
                  className="flex flex-col gap-3 rounded-xl border border-border p-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => {
                      const body: Record<string, string | null> = {};
                      for (const [k, v] of Object.entries(form)) body[k] = k === "title" ? v.trim() : v.trim() || null;
                      await apiPatch(`/ops/library/items/${item.id}`, body);
                      setEdit(false);
                    }, "Book updated");
                  }}
                >
                  <FieldGroupLabel>Edit details</FieldGroupLabel>
                  <FieldGrid>
                    {[
                      ["title", "Title"],
                      ["author", "Author"],
                      ["isbn", "ISBN"],
                      ["publisher", "Publisher"],
                      ["edition", "Edition"],
                      ["category", "Category"],
                      ["language", "Language"],
                      ["shelfLocation", "Shelf / rack"],
                    ].map(([k, label]) => (
                      <FormField key={k} label={label}>
                        <Input
                          required={k === "title"}
                          value={form[k] ?? ""}
                          onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                        />
                      </FormField>
                    ))}
                  </FieldGrid>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setEdit(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={busy}>
                      Save
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap items-end gap-2">
                  <FormField label="Add copies" className="w-28">
                    <Input type="number" min={1} max={500} value={addCount} onChange={(e) => setAddCount(e.target.value)} />
                  </FormField>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => apiPost(`/ops/library/items/${item.id}/copies`, { count: Number(addCount) || 1 }),
                        "Copies added",
                      )
                    }
                  >
                    <Plus data-icon="inline-start" />
                    Add
                  </Button>
                  <Button variant="ghost" onClick={() => setEdit(true)}>
                    <Settings2 data-icon="inline-start" />
                    Edit details
                  </Button>
                </div>
              )
            ) : null}

            <div className="overflow-hidden rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Accession</TableHead>
                    <TableHead>Condition</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage ? <TableHead className="pr-4 text-right">Change</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {item.copiesList.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="pl-4">
                        <CodeChip>{c.accessionNumber}</CodeChip>
                      </TableCell>
                      <TableCell>
                        {canManage && c.status !== "ISSUED" ? (
                          <NativeSelect
                            aria-label="Condition"
                            size="sm"
                            value={c.condition}
                            onChange={(e) =>
                              void run(() => apiPatch(`/ops/library/copies/${c.id}`, { condition: e.target.value }), "Condition saved")
                            }
                          >
                            {CONDITIONS.map((x) => (
                              <option key={x} value={x}>
                                {cap(x)}
                              </option>
                            ))}
                          </NativeSelect>
                        ) : (
                          cap(c.condition)
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusBadge tone={copyTone(c.status)}>{cap(c.status)}</StatusBadge>
                      </TableCell>
                      {canManage ? (
                        <TableCell className="pr-4 text-right">
                          <NativeSelect
                            aria-label="Status"
                            size="sm"
                            value=""
                            onChange={(e) => {
                              const status = e.target.value;
                              if (!status) return;
                              void run(() => apiPatch(`/ops/library/copies/${c.id}`, { status }), `Marked ${cap(status).toLowerCase()}`);
                            }}
                          >
                            <option value="">Mark as…</option>
                            {(c.status === "ISSUED" ? ["LOST"] : ["AVAILABLE", "DAMAGED", "LOST", "WITHDRAWN"])
                              .filter((s) => s !== c.status)
                              .map((s) => (
                                <option key={s} value={s}>
                                  {cap(s)}
                                </option>
                              ))}
                          </NativeSelect>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div>
              <FieldGroupLabel>Loan history</FieldGroupLabel>
              {item.loans.length ? (
                <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
                  {item.loans.map((l) => {
                    const st = loanStatus(l);
                    return (
                      <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{l.borrowerName}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {l.accessionNumber} · {formatDate(l.issuedAt)}
                            {l.returnedAt ? ` → ${formatDate(l.returnedAt)}` : ""}
                          </p>
                        </div>
                        <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">Never borrowed.</p>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

function LibrarySettingsCard({ schoolId, canManage }: { schoolId: number; canManage: boolean }) {
  const [s, setS] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    apiGet<Settings>(`/ops/library/settings?schoolId=${schoolId}`)
      .then(setS)
      .catch(() => undefined);
  }, [schoolId]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!s) return;
    setSaving(true);
    setError(null);
    try {
      setS(await apiPut<Settings>("/ops/library/settings", { schoolId, ...s }));
      toast.add({ title: "Library rules saved", type: "success" });
    } catch (err) {
      setError(errMsg(err, "Could not save"));
    } finally {
      setSaving(false);
    }
  }

  const field = (k: keyof Settings, label: string) => (
    <FormField label={label}>
      <Input
        type="number"
        min={1}
        disabled={!canManage}
        value={s?.[k] ?? ""}
        onChange={(e) => s && setS({ ...s, [k]: Number(e.target.value) })}
      />
    </FormField>
  );

  return (
    <SectionCard title="Borrowing rules" description="Applied when a book is issued. There are no late fines." icon={Settings2}>
      {!s ? (
        <TableSkeleton rows={2} cols={2} />
      ) : (
        <form onSubmit={save} className="flex max-w-2xl flex-col gap-4">
          <FieldGroupLabel>Students</FieldGroupLabel>
          <FieldGrid>
            {field("studentLoanDays", "Loan period (days)")}
            {field("studentMaxBooks", "Books at a time")}
          </FieldGrid>
          <FieldGroupLabel>Teachers & staff</FieldGroupLabel>
          <FieldGrid>
            {field("staffLoanDays", "Loan period (days)")}
            {field("staffMaxBooks", "Books at a time")}
          </FieldGrid>
          <FormError error={error} />
          {canManage ? (
            <div>
              <Button type="submit" disabled={saving}>
                {saving ? <Spinner data-icon="inline-start" /> : null}
                Save rules
              </Button>
            </div>
          ) : null}
        </form>
      )}
    </SectionCard>
  );
}
