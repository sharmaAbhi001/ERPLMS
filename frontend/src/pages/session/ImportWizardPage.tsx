import { useEffect, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { apiGet, apiPost, apiUpload, ApiError, getAccessToken, API_URL } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { Check, Columns3, Download, FileSpreadsheet, History, Info, Undo2, Upload } from "lucide-react";
import { PageStack, SectionCard, TableCard, TableEmpty } from "@/components/data-kit";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/toast";
import type { SessionCtx } from "./session-ctx";

type Job = {
  id: number;
  status: string;
  fileName: string;
  columnMap?: Record<string, string> | null;
  rows?: Array<{
    id: number;
    rowIndex: number;
    status: string;
    mapped?: Record<string, string> | null;
    issues?: string[] | null;
    raw: Record<string, string>;
  }>;
};

const FIELDS = [
  "firstName",
  "lastName",
  "admissionNumber",
  "rollNumber",
  "className",
  "sectionName",
  "gender",
  "dateOfBirth",
  "email",
  "phoneNumber",
  "fatherName",
  "motherName",
  "guardianPhoneNumber",
  "guardianEmail",
];

export function ImportWizardPage() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [createClasses, setCreateClasses] = useState(true);
  const [createLogins, setCreateLogins] = useState(false);
  const [busy, setBusy] = useState(false);

  async function loadJobs() {
    setJobs(await apiGet<Job[]>(`/imports?schoolId=${schoolId}`));
  }

  useEffect(() => {
    void loadJobs().catch(() => undefined);
  }, [schoolId]);

  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("schoolId", String(schoolId));
      fd.append("academicYearId", String(academicYearId));
      fd.append("entityType", "STUDENTS");
      const created = await apiUpload<Job>("/imports", fd);
      setJob(created);
      toast.add({ title: "Parsed. Review rows before commit.", type: "success" });
      await loadJobs();
    } catch (err) {
      toast.add({ title: err instanceof ApiError ? err.message : "Upload failed", type: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function remap(header: string, field: string) {
    if (!job) return;
    const columnMap = { ...(job.columnMap ?? {}), [header]: field };
    const next = await apiPost<Job>(`/imports/${job.id}/map`, { columnMap });
    setJob(next);
  }

  async function commit() {
    if (!job) return;
    setBusy(true);
    try {
      const next = await apiPost<Job>(`/imports/${job.id}/commit`, {
        createMissingClasses: createClasses,
        createLogins,
      });
      setJob(next);
      toast.add({ title: "Import committed", type: "success" });
    } catch (err) {
      toast.add({ title: err instanceof ApiError ? err.message : "Commit failed", type: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function rollback() {
    if (!job) return;
    await apiPost(`/imports/${job.id}/rollback`, {});
    toast.add({ title: "Rolled back this import only", type: "success" });
    setJob(await apiGet<Job>(`/imports/${job.id}`));
  }

  const headers = job?.rows?.[0] ? Object.keys(job.rows[0].raw) : [];
  const rows = job?.rows ?? [];
  const invalid = rows.filter((r) => (r.issues ?? []).length > 0).length;
  const step = !job ? 1 : job.status === "COMPLETED" || job.status === "ROLLED_BACK" ? 3 : 2;

  async function downloadTemplate() {
    const token = getAccessToken();
    const res = await fetch(`${API_URL}/imports/template?entityType=STUDENTS`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "students-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.import}
        title="Import from registers"
        description="Upload a CSV, Excel sheet or scanned register. Nothing is saved until you commit, and you can roll back a job."
        actions={
          <Button variant="outline" onClick={() => void downloadTemplate()}>
            <Download data-icon="inline-start" />
            CSV template
          </Button>
        }
      />

      <ol className="grid gap-3 sm:grid-cols-3">
        {[
          { n: 1, title: "Upload file", hint: "CSV, Excel, PDF or photo" },
          { n: 2, title: "Map & review", hint: "Match columns, check issues" },
          { n: 3, title: "Commit", hint: "Save valid rows to students" },
        ].map((s) => (
          <li
            key={s.n}
            className={cn(
              "flex items-center gap-3 rounded-xl border bg-card px-4 py-3",
              step === s.n ? "border-primary/40 ring-2 ring-primary/10" : "border-border",
            )}
          >
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                step > s.n
                  ? "bg-success-soft text-success-foreground"
                  : step === s.n
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground",
              )}
            >
              {step > s.n ? <Check className="size-4" /> : s.n}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{s.title}</p>
              <p className="truncate text-xs text-muted-foreground">{s.hint}</p>
            </div>
          </li>
        ))}
      </ol>

      <SectionCard title="Upload a register" description="We read the file and show every row before anything is saved." icon={Upload}>
        <form className="flex flex-col gap-4 sm:flex-row sm:items-center" onSubmit={(e) => void upload(e)}>
          <label className="flex flex-1 cursor-pointer items-center gap-4 rounded-xl border-2 border-dashed border-border px-5 py-5 transition-colors hover:border-primary/50 hover:bg-primary/5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FileSpreadsheet className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{file ? file.name : "Choose a file"}</span>
              <span className="block text-xs text-muted-foreground">
                {file ? `${Math.max(1, Math.round(file.size / 1024))} KB` : ".csv, .xlsx, .xls, .pdf, .png, .jpg"}
              </span>
            </span>
            <input
              type="file"
              className="sr-only"
              accept=".csv,.xlsx,.xls,.pdf,.png,.jpg,.jpeg"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <Button type="submit" disabled={!file || busy}>
            {busy ? <Spinner data-icon="inline-start" /> : <Upload data-icon="inline-start" />}
            {busy ? "Reading file…" : "Upload & extract"}
          </Button>
        </form>
        <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          Handwritten scans need an AI key on the server. Always check the rows: text read from a scan can be wrong.
        </p>
      </SectionCard>

      {job ? (
        <>
          {headers.length ? (
            <SectionCard
              title="Match columns"
              description="Tell us which student field each column in your file holds."
              icon={Columns3}
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {headers.map((h) => (
                  <label key={h} className="grid gap-1.5 rounded-lg border border-border p-3">
                    <span className="truncate text-xs font-medium text-muted-foreground">Column “{h}”</span>
                    <NativeSelect
                      className="w-full"
                      value={job.columnMap?.[h] ?? ""}
                      onChange={(e) => void remap(h, e.target.value)}
                    >
                      <option value="">Ignore this column</option>
                      {FIELDS.map((f) => (
                        <option key={f} value={f}>
                          {FIELD_LABEL[f] ?? f}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                ))}
              </div>
            </SectionCard>
          ) : null}

          <TableCard
            title={job.fileName}
            description={`Job #${job.id} · ${rows.length} rows${invalid ? ` · ${invalid} with issues` : ""}`}
            actions={<StatusBadge tone={jobTone(job.status)}>{job.status.replace(/_/g, " ").toLowerCase()}</StatusBadge>}
            footer={
              <>
                <div className="flex flex-wrap items-center gap-4 text-sm text-foreground">
                  <label className="flex items-center gap-2">
                    <Checkbox checked={createClasses} onCheckedChange={(v) => setCreateClasses(Boolean(v))} />
                    Create missing classes and sections
                  </label>
                  <label className="flex items-center gap-2">
                    <Checkbox checked={createLogins} onCheckedChange={(v) => setCreateLogins(Boolean(v))} />
                    Create student and parent logins
                  </label>
                </div>
                <div className="flex gap-2">
                  {job.status === "COMPLETED" ? (
                    <Button variant="outline" className="text-destructive" onClick={() => void rollback()}>
                      <Undo2 data-icon="inline-start" />
                      Roll back
                    </Button>
                  ) : null}
                  <Button onClick={() => void commit()} disabled={busy || job.status === "ROLLED_BACK"}>
                    {busy ? <Spinner data-icon="inline-start" /> : <Check data-icon="inline-start" />}
                    Commit valid rows
                  </Button>
                </div>
              </>
            }
          >
            {!rows.length ? (
              <TableEmpty icon={FileSpreadsheet} title="No rows found in this file" />
            ) : (
              <div className="max-h-[440px] overflow-auto">
                <Table>
                  <TableHeader className="sticky top-0 z-10">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-14">Row</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Class</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Issues</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => {
                      const issues = r.issues ?? [];
                      return (
                        <TableRow key={r.id} className={issues.length ? "bg-destructive-soft/30" : undefined}>
                          <TableCell className="text-muted-foreground tabular-nums">{r.rowIndex + 1}</TableCell>
                          <TableCell className="font-medium">
                            {[r.mapped?.firstName, r.mapped?.lastName].filter(Boolean).join(" ") || "—"}
                          </TableCell>
                          <TableCell>
                            {[r.mapped?.className, r.mapped?.sectionName].filter(Boolean).join(" · ") || "—"}
                          </TableCell>
                          <TableCell>
                            <StatusBadge tone={rowTone(r.status, issues.length)}>
                              {r.status.replace(/_/g, " ").toLowerCase()}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="max-w-md text-xs text-destructive">{issues.join("; ")}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </TableCard>
        </>
      ) : (
        <TableCard title="Recent imports" description="Open a past job to review or roll it back.">
          {!jobs.length ? (
            <TableEmpty icon={History} title="No imports yet" description="Your uploaded files will be listed here." />
          ) : (
            <ul className="divide-y divide-border">
              {jobs.map((j) => (
                <li key={j.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-muted/50"
                    onClick={() => void apiGet<Job>(`/imports/${j.id}`).then(setJob).catch(() => undefined)}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <FileSpreadsheet className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate text-sm font-medium">{j.fileName}</span>
                      <span className="text-xs text-muted-foreground">#{j.id}</span>
                    </span>
                    <StatusBadge tone={jobTone(j.status)}>{j.status.replace(/_/g, " ").toLowerCase()}</StatusBadge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </TableCard>
      )}
    </PageStack>
  );
}

const FIELD_LABEL: Record<string, string> = {
  firstName: "First name",
  lastName: "Last name",
  admissionNumber: "Admission no.",
  rollNumber: "Roll no.",
  className: "Class",
  sectionName: "Section",
  gender: "Gender",
  dateOfBirth: "Date of birth",
  email: "Email",
  phoneNumber: "Phone",
  fatherName: "Father's name",
  motherName: "Mother's name",
  guardianPhoneNumber: "Guardian phone",
  guardianEmail: "Guardian email",
};

function jobTone(status: string) {
  if (status === "COMPLETED") return "success" as const;
  if (status === "FAILED") return "danger" as const;
  if (status === "ROLLED_BACK") return "muted" as const;
  return "info" as const;
}

function rowTone(status: string, issues: number) {
  if (issues > 0 || status === "INVALID" || status === "FAILED") return "danger" as const;
  if (status === "IMPORTED" || status === "COMMITTED") return "success" as const;
  return "muted" as const;
}
