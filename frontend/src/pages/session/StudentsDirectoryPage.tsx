import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, CircleCheck, GraduationCap, UserPlus, Users, X } from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { StatusBadge, studentStatusTone } from "@/components/status-badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  CountLabel,
  FieldGrid,
  FormDialog,
  FormError,
  PageStack,
  PersonCell,
  SearchInput,
  TableCard,
  TableEmpty,
  TableSkeleton,
} from "@/components/data-kit";
import { cn } from "@/lib/utils";
import { formatDate, initials } from "@/lib/format";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { SessionCtx } from "./session-ctx";
import {
  primaryGuardianLabel,
  sessionEnrollment,
  type ClassOption,
  type SessionOption,
  type StudentRow,
} from "./students-types";

/** Class filter options built from the students' enrollments in this year. */
function classesFromStudents(students: StudentRow[], academicYearId: number): ClassOption[] {
  const byId = new Map<number, ClassOption>();
  for (const s of students) {
    const en = sessionEnrollment(s, academicYearId);
    if (!en) continue;
    const c = byId.get(en.class.id) ?? { id: en.class.id, className: en.class.className, sections: [] };
    if (en.section && !c.sections.some((x) => x.id === en.section!.id)) c.sections.push(en.section);
    byId.set(c.id, c);
  }
  return [...byId.values()].sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }));
}

function statusLabel(status: string) {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

export function StudentsDirectoryPage() {
  const { schoolId, academicYearId, base: areaBase } = useOutletContext<SessionCtx>();
  const { t } = useTranslation();
  const { schoolId: schoolParam, academicYearId: yearParam } = useParams();
  const base = areaBase ?? `/s/${schoolParam ?? schoolId}/a/${yearParam ?? academicYearId}`;
  const admitPath = `${base}/students/new`;
  const { user, hasPermission } = useAuth();
  // Admit / promote / import all need students.manage; read-only roles just browse.
  const canManage = !!user && (user.isSuperAdmin || user.permissions.includes("school.students.manage"));
  const canReadClasses =
    !!user && (user.isSuperAdmin || user.permissions.some((p) => p.startsWith("school.academics.read")));

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [classId, setClassId] = useState<string>("");
  const [sectionId, setSectionId] = useState<string>("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [detail, setDetail] = useState<StudentRow | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [promoteError, setPromoteError] = useState<string | null>(null);
  const [promoting, setPromoting] = useState(false);
  const [promote, setPromote] = useState({ toAcademicYearId: "", targetClassId: "", targetSectionId: "" });

  async function load() {
    setLoading(true);
    try {
      // Class and year lists feed the filter and the promote dialog. Roles without
      // academics.read (accounts, office staff) still get the list: classes are then
      // taken from the students' own enrollments.
      const [s, c, yrs] = await Promise.all([
        apiGet<StudentRow[]>(`/students?schoolId=${schoolId}&academicYearId=${academicYearId}`),
        canReadClasses
          ? apiGet<ClassOption[]>(`/academics/classes?schoolId=${schoolId}`).catch(() => null)
          : Promise.resolve(null),
        canManage
          ? apiGet<SessionOption[]>(`/academics/sessions?schoolId=${schoolId}`).catch(() => [] as SessionOption[])
          : Promise.resolve([] as SessionOption[]),
      ]);
      setStudents(s);
      setClasses(c ?? classesFromStudents(s, academicYearId));
      setSessions(yrs.filter((y) => y.id !== academicYearId));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load students");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId, academicYearId]);

  useEffect(() => {
    setSectionId("");
  }, [classId]);

  const enrolled = useMemo(
    () => students.filter((s) => Boolean(sessionEnrollment(s, academicYearId))),
    [students, academicYearId],
  );

  const sectionOptions = useMemo(() => {
    if (!classId) return [];
    return classes.find((c) => String(c.id) === classId)?.sections ?? [];
  }, [classes, classId]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return enrolled.filter((s) => {
      const en = sessionEnrollment(s, academicYearId);
      if (!en) return false;
      if (classId && String(en.class.id) !== classId) return false;
      if (sectionId && String(en.section?.id ?? "") !== sectionId) return false;
      if (!query) return true;
      const name = `${s.firstName} ${s.lastName}`.toLowerCase();
      const email = (s.email ?? "").toLowerCase();
      const roll = (en.rollNumber ?? "").toLowerCase();
      return name.includes(query) || email.includes(query) || roll.includes(query);
    });
  }, [enrolled, academicYearId, classId, sectionId, q]);

  const classCounts = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of enrolled) {
      const en = sessionEnrollment(s, academicYearId);
      if (!en) continue;
      map.set(en.class.id, (map.get(en.class.id) ?? 0) + 1);
    }
    return map;
  }, [enrolled, academicYearId]);

  const activeVisibleIds = filtered
    .filter((s) => sessionEnrollment(s, academicYearId)?.status === "ACTIVE")
    .map((s) => s.id);
  const allVisibleSelected = activeVisibleIds.length > 0 && activeVisibleIds.every((id) => selectedIds.includes(id));
  const filtersOn = Boolean(classId || sectionId || q);

  function toggleSelect(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !activeVisibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...activeVisibleIds])));
    }
  }

  async function openDetail(studentId: number) {
    setDetail(null);
    setDetailLoading(true);
    try {
      setDetail(await apiGet<StudentRow>(`/students/${studentId}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load student");
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }

  async function promoteSelected(e: FormEvent) {
    e.preventDefault();
    setPromoteError(null);
    setSuccess(null);
    if (!selectedIds.length) {
      setPromoteError("Select at least one student to promote");
      return;
    }
    setPromoting(true);
    try {
      const placements = selectedIds.map((studentId) => {
        const row = students.find((s) => s.id === studentId);
        const en = row ? sessionEnrollment(row, academicYearId) : undefined;
        return {
          studentId,
          classId: Number(promote.targetClassId),
          sectionId: Number(promote.targetSectionId),
          rollNumber: en?.rollNumber ?? String(studentId),
        };
      });
      await apiPost("/students/enrollments/promote", {
        schoolId,
        fromAcademicYearId: academicYearId,
        toAcademicYearId: Number(promote.toAcademicYearId),
        placements,
      });
      setSuccess(`Promoted ${placements.length} ${placements.length === 1 ? "student" : "students"} to the next academic year.`);
      setSelectedIds([]);
      setPromoteOpen(false);
      await load();
    } catch (err) {
      setPromoteError(err instanceof ApiError ? err.message : "Promote failed");
    } finally {
      setPromoting(false);
    }
  }

  const promoteSections = classes.find((c) => String(c.id) === promote.targetClassId)?.sections ?? [];
  const detailEnrollment = detail ? sessionEnrollment(detail, academicYearId) : undefined;

  return (
    <PageStack>
      <PageHeader
        icon={Users}
        title={t("nav.students")}
        description="Everyone enrolled in this academic year. Click a row for a quick profile."
        actions={
          canManage ? (
          <>
            {hasPermission("school.academics.manage") ? (
              <Button variant="outline" nativeButton={false} render={<Link to="../year-move" />}>
                Move to next year
              </Button>
            ) : null}
            <Button variant="outline" disabled={!selectedIds.length} onClick={() => setPromoteOpen(true)}>
              <ArrowUpRight data-icon="inline-start" />
              Move chosen{selectedIds.length ? ` (${selectedIds.length})` : ""}
            </Button>
            <Button nativeButton={false} render={<Link to={admitPath} />}>
              <UserPlus data-icon="inline-start" />
              Admit student
            </Button>
          </>
          ) : undefined
        }
      />

      <FormError error={error} />
      {success ? (
        <Alert className="border-success/30 bg-success-soft text-success-foreground">
          <CircleCheck />
          <AlertDescription className="text-success-foreground">{success}</AlertDescription>
        </Alert>
      ) : null}

      {/* Class filter */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Filter by class">
        {loading
          ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-8 w-24 shrink-0 rounded-full" />)
          : [{ id: "", className: "All classes", count: enrolled.length }, ...classes.map((c) => ({ id: String(c.id), className: c.className, count: classCounts.get(c.id) ?? 0 }))].map(
              (c) => {
                const active = c.id === classId;
                return (
                  <button
                    key={c.id || "all"}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setClassId(c.id)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {c.className}
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-xs tabular-nums",
                        active ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {c.count}
                    </span>
                  </button>
                );
              },
            )}
      </div>

      <TableCard
        toolbar={
          <>
            <SearchInput value={q} onChange={setQ} placeholder="Search name, email or roll no." />
            <NativeSelect
              className="w-40"
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              disabled={!classId}
              aria-label="Section"
            >
              <option value="">{classId ? "All sections" : "Pick a class"}</option>
              {sectionOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  Section {s.sectionName}
                </option>
              ))}
            </NativeSelect>
            {filtersOn ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQ("");
                  setClassId("");
                  setSectionId("");
                }}
              >
                <X data-icon="inline-start" />
                Clear filters
              </Button>
            ) : null}
            <div className="ml-auto">{!loading ? <CountLabel count={filtered.length} noun="student" /> : null}</div>
          </>
        }
      >
        {selectedIds.length ? (
          <div className="flex flex-wrap items-center gap-3 border-b border-border bg-primary/5 px-5 py-2.5 text-sm">
            <span className="font-medium">{selectedIds.length} selected</span>
            <Button size="sm" onClick={() => setPromoteOpen(true)}>
              <ArrowUpRight data-icon="inline-start" />
              Promote to next year
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
              Clear selection
            </Button>
          </div>
        ) : null}

        {loading ? (
          <TableSkeleton rows={8} cols={5} avatar />
        ) : !enrolled.length ? (
          <TableEmpty
            icon={GraduationCap}
            title="No students in this year yet"
            description={canManage ? "Admit students one by one or import a register from Excel." : "No one is enrolled in this academic year yet."}
            action={
              canManage ? (
              <div className="flex gap-2">
                <Button size="sm" nativeButton={false} render={<Link to={admitPath} />}>
                  <UserPlus data-icon="inline-start" />
                  Admit student
                </Button>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link to={`${base}/import`} />}>
                  Import register
                </Button>
              </div>
              ) : undefined
            }
          />
        ) : !filtered.length ? (
          <TableEmpty icon={Users} title="No students match these filters" description="Try another class or clear the search." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {canManage ? (
                <TableHead className="w-10">
                  <Checkbox
                    checked={allVisibleSelected}
                    onCheckedChange={() => toggleSelectAllVisible()}
                    aria-label="Select all visible active students"
                  />
                </TableHead>
                ) : null}
                <TableHead>Student</TableHead>
                <TableHead>Roll no.</TableHead>
                <TableHead>Class</TableHead>
                <TableHead>Guardian</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((s) => {
                const en = sessionEnrollment(s, academicYearId);
                const active = en?.status === "ACTIVE";
                const selected = selectedIds.includes(s.id);
                return (
                  <TableRow
                    key={s.id}
                    data-state={selected ? "selected" : undefined}
                    className="cursor-pointer"
                    onClick={() => void openDetail(s.id)}
                  >
                    {canManage ? (
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selected}
                        disabled={!active}
                        onCheckedChange={() => toggleSelect(s.id)}
                        aria-label={`Select ${s.firstName} ${s.lastName}`}
                      />
                    </TableCell>
                    ) : null}
                    <TableCell>
                      <PersonCell name={`${s.firstName} ${s.lastName}`} sub={s.email} />
                    </TableCell>
                    <TableCell className="tabular-nums">{en?.rollNumber ?? "—"}</TableCell>
                    <TableCell>
                      {en ? (
                        <span className="font-medium">
                          {en.class.className}
                          {en.section ? <span className="text-muted-foreground"> · {en.section.sectionName}</span> : null}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="max-w-[12rem] truncate text-muted-foreground">{primaryGuardianLabel(s)}</TableCell>
                    <TableCell>
                      {en ? <StatusBadge tone={studentStatusTone(en.status)}>{statusLabel(en.status)}</StatusBadge> : "—"}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Open full profile of ${s.firstName}`}
                        nativeButton={false}
                        render={<Link to={`${base}/students/${s.id}`} />}
                      >
                        <ArrowUpRight />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableCard>

      {/* Promote dialog */}
      <FormDialog
        open={promoteOpen}
        onOpenChange={(v) => {
          setPromoteOpen(v);
          if (!v) setPromoteError(null);
        }}
        title={`Promote ${selectedIds.length} ${selectedIds.length === 1 ? "student" : "students"}`}
        description="Creates their enrolment in the next academic year. Fee plans for the new class are assigned automatically."
        onSubmit={promoteSelected}
        submitLabel={promoting ? "Promoting…" : "Promote"}
        saving={promoting}
        error={promoteError}
      >
        {!sessions.length ? (
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-foreground">
            Create the next academic year for this school first, then come back to promote.
          </p>
        ) : null}
        <FormField label="Promote to year">
          <NativeSelect
            className="w-full"
            required
            value={promote.toAcademicYearId}
            onChange={(e) => setPromote({ ...promote, toAcademicYearId: e.target.value })}
          >
            <option value="">Select academic year</option>
            {sessions.map((y) => (
              <option key={y.id} value={y.id}>
                {y.academicYear} ({y.academicYearCode})
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FieldGrid>
          <FormField label="Class">
            <NativeSelect
              className="w-full"
              required
              value={promote.targetClassId}
              onChange={(e) => setPromote({ ...promote, targetClassId: e.target.value, targetSectionId: "" })}
            >
              <option value="">Select class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.className}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Section">
            <NativeSelect
              className="w-full"
              required
              disabled={!promote.targetClassId}
              value={promote.targetSectionId}
              onChange={(e) => setPromote({ ...promote, targetSectionId: e.target.value })}
            >
              <option value="">Select section</option>
              {promoteSections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.sectionName}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        </FieldGrid>
      </FormDialog>

      {/* Quick profile */}
      <Sheet
        open={!!detail || detailLoading}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
      >
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
          <SheetHeader className="border-b border-border p-6">
            {detail ? (
              <div className="flex items-center gap-4">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary">
                  {initials(`${detail.firstName} ${detail.lastName}`)}
                </span>
                <div className="min-w-0">
                  <SheetTitle className="truncate text-lg">
                    {detail.firstName} {detail.lastName}
                  </SheetTitle>
                  <SheetDescription className="truncate">
                    {detailEnrollment
                      ? `${detailEnrollment.class.className}${detailEnrollment.section ? ` · ${detailEnrollment.section.sectionName}` : ""} · Roll ${detailEnrollment.rollNumber}`
                      : "Not enrolled in this year"}
                  </SheetDescription>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <Skeleton className="size-14 rounded-full" />
                <div className="flex-1 space-y-2">
                  <SheetTitle className="sr-only">Loading student</SheetTitle>
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-3.5 w-28" />
                </div>
              </div>
            )}
          </SheetHeader>

          {detail ? (
            <div className="space-y-6 p-6 text-sm">
              <DetailSection title="Student">
                <DetailRow label="Email" value={detail.email} />
                <DetailRow
                  label="Login"
                  value={`${detail.user?.emailId ?? detail.email}${detail.user?.isActive === false ? " (inactive)" : ""}`}
                />
                <DetailRow label="Phone" value={detail.phoneNumber || "—"} />
                <DetailRow label="Gender" value={detail.gender || "—"} />
                <DetailRow label="Date of birth" value={formatDate(detail.dateOfBirth)} />
              </DetailSection>

              <DetailSection title="This academic year">
                {detailEnrollment ? (
                  <>
                    <DetailRow label="Year" value={detailEnrollment.academicYear?.academicYear ?? "—"} />
                    <DetailRow label="Class" value={detailEnrollment.class.className} />
                    <DetailRow label="Section" value={detailEnrollment.section?.sectionName ?? "—"} />
                    <DetailRow label="Roll no." value={detailEnrollment.rollNumber} />
                    <DetailRow
                      label="Status"
                      value={
                        <StatusBadge tone={studentStatusTone(detailEnrollment.status)}>
                          {statusLabel(detailEnrollment.status)}
                        </StatusBadge>
                      }
                    />
                    <DetailRow label="Admitted" value={formatDate(detailEnrollment.admissionDate)} />
                  </>
                ) : (
                  <p className="text-muted-foreground">Not enrolled in this year.</p>
                )}
              </DetailSection>

              <DetailSection title="Guardians">
                {detail.parentStudents?.length ? (
                  <ul className="space-y-2">
                    {detail.parentStudents.map((ps, i) => (
                      <li key={i} className="rounded-lg border border-border p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">
                            {ps.parent.firstName} {ps.parent.lastName}
                          </span>
                          <Badge variant="secondary" className="font-normal">
                            {statusLabel(ps.relationship)}
                          </Badge>
                          {ps.isPrimary ? (
                            <Badge variant="outline" className="font-normal">
                              Primary
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 break-all text-muted-foreground">{ps.parent.email}</p>
                        {ps.parent.phoneNumber ? <p className="text-muted-foreground">{ps.parent.phoneNumber}</p> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground">No linked guardians.</p>
                )}
              </DetailSection>

              {detail.enrollments.length > 1 ||
              (detail.enrollments.length === 1 && detail.enrollments[0].academicYear?.id !== academicYearId) ? (
                <DetailSection title="Enrolment history">
                  <ul className="space-y-1.5">
                    {detail.enrollments.map((en) => (
                      <li key={en.id} className="flex items-center justify-between gap-2 rounded-md bg-muted/60 px-3 py-2">
                        <span>
                          <span className="font-medium">{en.academicYear?.academicYear ?? "—"}</span>
                          <span className="text-muted-foreground">
                            {" "}
                            · {en.class.className}
                            {en.section ? `-${en.section.sectionName}` : ""} · #{en.rollNumber}
                          </span>
                        </span>
                        <StatusBadge tone={studentStatusTone(en.status)} icon={false}>
                          {statusLabel(en.status)}
                        </StatusBadge>
                      </li>
                    ))}
                  </ul>
                </DetailSection>
              ) : null}

              <Button className="w-full" nativeButton={false} render={<Link to={`${base}/students/${detail.id}`} />}>
                Open full profile
                <ArrowUpRight data-icon="inline-end" />
              </Button>
            </div>
          ) : detailLoading ? (
            <div className="space-y-6 p-6">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="space-y-3">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-4 w-3/5" />
                </div>
              ))}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </PageStack>
  );
}

function DetailSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] items-center gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 break-all">{value}</span>
    </div>
  );
}

/** @deprecated Use StudentsDirectoryPage */
export const StudentsPage = StudentsDirectoryPage;
