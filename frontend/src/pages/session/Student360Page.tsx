import { useEffect, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Award,
  Banknote,
  History,
  IndianRupee,
  Landmark,
  Mail,
  Printer,
  Receipt,
  UserRound,
} from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { PAGE_ICONS } from "@/lib/nav-icons";
import { feeStatusTone, StatusBadge } from "@/components/status-badge";
import { PageStack, SectionCard, StatRowSkeleton, TableEmpty } from "@/components/data-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { formatAllocationLabel, printFeeReceiptFromApi } from "./feeReceiptPrint";
import { printReportCard } from "./reportCardPrint";
import { TermResultCard } from "@/components/results/term-result-card";
import { BoardResultCard } from "@/components/results/board-result-card";
import { GradeBadge } from "@/components/results/grade-badge";
import { ScoreRing } from "@/components/results/score-ring";
import { cgpaFromTerms, gradeTone, groupResultsByTerm, overallFromTerms, type BoardResult, type ExamResultRow } from "@/lib/results";
import { formatINR, initials } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { StudentDocuments } from "@/pages/shared/StudentDocuments";
import { StudentLateFee } from "./StudentLateFee";
import type { SessionCtx } from "./session-ctx";
import { cn } from "@/lib/utils";

type Due = {
  id: number;
  periodKey: string;
  feeLineType: string;
  amountDue: string;
  amountPaid: string;
  concessionAmount?: string;
  status: string;
  dueDate?: string;
  classFeeLine?: { label?: string | null } | null;
};

type Payment = {
  id: number;
  receiptNumber: string;
  amount: string | number;
  modeOfPayment: string;
  paidAt: string;
  paidByName?: string | null;
  allocations?: Array<{
    amount: string | number;
    feeDue: { periodKey: string; feeLineType: string; classFeeLine?: { label?: string | null } | null };
  }>;
};

function label(value?: string | null) {
  if (!value) return "—";
  return value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
}

export function Student360Page() {
  const { schoolId, academicYearId } = useOutletContext<SessionCtx>();
  const { studentId } = useParams();
  const { hasPermission } = useAuth();
  const { t } = useTranslation();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!studentId) return;
    setLoading(true);
    apiGet<Record<string, unknown>>(`/students/${studentId}/360?academicYearId=${academicYearId}`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [studentId, academicYearId, schoolId]);

  const student = data?.student as
    | { firstName: string; lastName: string; admissionNumber?: string; email: string; gender?: string; phoneNumber?: string; dateOfBirth?: string }
    | undefined;
  const enrollment = data?.enrollment as
    | { id: number; rollNumber: string; status?: string; class?: { id: number; className: string }; section?: { sectionName: string } }
    | undefined;
  const fees = data?.fees as { dues?: Due[]; payments?: Payment[]; hidden?: boolean } | undefined;
  // The API withholds fees from teachers who aren't this student's class teacher.
  const feesHidden = fees?.hidden === true;
  const attendance = data?.attendance as { percentage?: number | null } | undefined;
  const exams = (data?.exams as ExamResultRow[] | undefined) ?? [];
  const boardResults = (data?.boardResults as BoardResult[] | undefined) ?? [];
  const timeline = (data?.timeline as Array<{ eventType: string; createdAt: string }> | undefined) ?? [];
  const terms = groupResultsByTerm(exams);
  const overall = overallFromTerms(terms);
  const cgpa = cgpaFromTerms(terms);
  const studentName = student ? `${student.firstName} ${student.lastName}` : "Student";
  const collectHref =
    enrollment?.id && enrollment.class?.id
      ? `../fees/payments?classId=${enrollment.class.id}&enrollmentId=${enrollment.id}`
      : "../fees/payments";

  const dues = fees?.dues ?? [];
  const payments = fees?.payments ?? [];
  const totalDue = dues.reduce((n, d) => n + Number(d.amountDue || 0), 0);
  const totalPaid = dues.reduce((n, d) => n + Number(d.amountPaid || 0), 0);
  const totalConcession = dues.reduce((n, d) => n + Number(d.concessionAmount || 0), 0);
  const outstanding = Math.max(0, totalDue - totalPaid - totalConcession);
  const attendancePct = attendance?.percentage ?? null;

  async function reprint(paymentId: number) {
    try {
      const receipt = await apiGet<Parameters<typeof printFeeReceiptFromApi>[0]>(`/fees/payments/${paymentId}/receipt?schoolId=${schoolId}`);
      printFeeReceiptFromApi(receipt);
    } catch (e) {
      toast.add({ title: e instanceof ApiError ? e.message : "Could not print the receipt.", type: "error" });
    }
  }

  return (
    <PageStack>
      <PageHeader
        icon={PAGE_ICONS.students}
        title={loading ? "Student profile" : studentName}
        description="Fees, results, profile and activity in one place."
        crumbs={[{ label: t("nav.students"), to: "../students" }, { label: loading ? "…" : studentName }]}
        actions={
          enrollment?.id ? (
            <>
              <Button variant="outline" onClick={() => void printReportCard(enrollment.id, academicYearId)}>
                <Printer data-icon="inline-start" />
                Report card
              </Button>
              <Button nativeButton={false} render={<Link to={collectHref} />}>
                <Banknote data-icon="inline-start" />
                {t("ledger.collect")}
              </Button>
            </>
          ) : null
        }
      />

      {/* Profile hero */}
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-5 p-5">
          {loading ? (
            <>
              <Skeleton className="size-16 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-4 w-64" />
              </div>
            </>
          ) : !student ? (
            <p className="text-sm text-muted-foreground">This student could not be loaded.</p>
          ) : (
            <>
              <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xl font-semibold text-primary">
                {initials(studentName)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-xl font-semibold tracking-tight">{studentName}</h2>
                  {enrollment?.status ? (
                    <StatusBadge tone={enrollment.status === "ACTIVE" ? "success" : "muted"} icon={false}>
                      {label(enrollment.status)}
                    </StatusBadge>
                  ) : null}
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  {enrollment ? (
                    <span>
                      {enrollment.class?.className}
                      {enrollment.section ? ` · Section ${enrollment.section.sectionName}` : ""} · Roll {enrollment.rollNumber}
                    </span>
                  ) : (
                    <span>Not enrolled this year</span>
                  )}
                  {student.admissionNumber ? <span>Adm. no. {student.admissionNumber}</span> : null}
                  <span className="inline-flex items-center gap-1">
                    <Mail className="size-3.5" />
                    {student.email}
                  </span>
                </p>
              </div>
            </>
          )}
        </div>
      </Card>

      {loading ? (
        <StatRowSkeleton />
      ) : (
        <div className={cn("grid gap-4 sm:grid-cols-2", feesHidden ? "xl:grid-cols-2" : "xl:grid-cols-4")}>
          <StatCard
            label="Attendance"
            value={attendancePct != null ? `${attendancePct}%` : "—"}
            hint={attendancePct != null && attendancePct < 75 ? "Below 75%" : "This academic year"}
          />
          {feesHidden ? null : (
            <>
              <StatCard label="Fees paid" value={formatINR(totalPaid)} hint={`of ${formatINR(totalDue)} due`} />
              <StatCard
                label="Outstanding"
                value={formatINR(outstanding)}
                hint={outstanding > 0 ? "Pending fees" : "All clear"}
              />
            </>
          )}
          <StatCard
            label="Overall result"
            value={terms.length ? `${Math.round(overall.percentage)}%` : "—"}
            hint={terms.length ? `${terms.length} ${terms.length === 1 ? "term" : "terms"}${cgpa != null ? ` · CGPA ${cgpa.toFixed(2)}` : ""}` : "No marks yet"}
          />
        </div>
      )}

      {enrollment?.id && !feesHidden && hasPermission("school.fees.read") ? <StudentLateFee schoolId={schoolId} enrollmentId={enrollment.id} name={studentName} /> : null}

      <Tabs key={feesHidden ? "nofees" : "fees"} defaultValue={feesHidden ? "exams" : "fees"} className="gap-4">
        <TabsList>
          {feesHidden ? null : <TabsTrigger value="fees">Fees</TabsTrigger>}
          <TabsTrigger value="exams">Results</TabsTrigger>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          {hasPermission("school.students.read") ? <TabsTrigger value="documents">Documents</TabsTrigger> : null}
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </TabsList>

        <TabsContent value="documents">
          {studentId && hasPermission("school.students.read") ? <StudentDocuments studentId={Number(studentId)} canEdit={hasPermission("school.students.manage")} /> : null}
        </TabsContent>

        {/* Fees */}
        <TabsContent value="fees" className={cn("grid gap-6 xl:grid-cols-5", feesHidden && "hidden")}>
          <SectionCard className="xl:col-span-3" icon={IndianRupee} title={t("ledger.dues")} description="Every fee line for this year." contentClassName="p-0">
            {loading ? (
              <div className="space-y-3 p-5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-8" />
                ))}
              </div>
            ) : dues.length === 0 ? (
              <TableEmpty icon={IndianRupee} title="No dues yet" description="Dues appear once a fee plan is assigned to this student's class." />
            ) : (
              <Table className="[&_td:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:first-child]:pl-5 [&_th:last-child]:pr-5">
                <TableHeader>
                  <TableRow>
                    <TableHead>Fee</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Due</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dues.map((d) => (
                    <TableRow key={d.id ?? d.periodKey}>
                      <TableCell className="font-medium">{formatAllocationLabel(d.feeLineType, d.periodKey, d.classFeeLine?.label)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(Number(d.amountPaid))}</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{formatINR(Number(d.amountDue))}</TableCell>
                      <TableCell>
                        <StatusBadge tone={feeStatusTone(d.status)}>{label(d.status)}</StatusBadge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </SectionCard>

          <SectionCard className="xl:col-span-2" icon={Receipt} title={t("ledger.payments")} description="Receipts issued this year." contentClassName="p-0">
            {loading ? (
              <div className="space-y-3 p-5">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            ) : payments.length === 0 ? (
              <TableEmpty icon={Receipt} title={t("ledger.emptyPayments")} />
            ) : (
              <ul className="divide-y divide-border">
                {payments.map((p) => (
                  <li key={p.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-xs text-muted-foreground">{p.receiptNumber}</p>
                        <p className="mt-0.5 text-lg font-semibold tabular-nums">{formatINR(Number(p.amount))}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(p.paidAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · {label(p.modeOfPayment)}
                        </p>
                      </div>
                      <Button type="button" size="sm" variant="outline" onClick={() => void reprint(p.id)}>
                        <Printer data-icon="inline-start" />
                        {t("ledger.reprint")}
                      </Button>
                    </div>
                    {p.allocations?.length ? (
                      <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                        {p.allocations.map((a, i) => (
                          <li key={i} className="flex justify-between gap-2">
                            <span className="truncate">{formatAllocationLabel(a.feeDue.feeLineType, a.feeDue.periodKey, a.feeDue.classFeeLine?.label)}</span>
                            <span className="tabular-nums">{formatINR(Number(a.amount))}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </TabsContent>

        {/* Results */}
        <TabsContent value="exams" className="grid gap-6">
          {terms.length ? (
            <>
              <Card className="flex-row flex-wrap items-center gap-5 bg-gradient-to-br from-primary/8 to-transparent px-5">
                <ScoreRing percentage={overall.percentage} tone={gradeTone(overall.grade)} size="md" caption="overall" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold tracking-tight">Year performance</p>
                  <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">
                    {overall.obtained} / {overall.total} marks across {terms.length} {terms.length === 1 ? "term" : "terms"}
                    {cgpa == null ? "" : ` · CGPA ${cgpa.toFixed(2)}`}
                  </p>
                  <div className="mt-2">
                    <GradeBadge grade={overall.grade} />
                  </div>
                </div>
              </Card>
              <div className="grid gap-4">
                {terms.map((term, i) => (
                  <TermResultCard key={term.key} term={term} index={i} />
                ))}
              </div>
            </>
          ) : (
            <Card>
              <TableEmpty icon={Award} title="No results yet" description="Marks entered in the Exams workspace appear here, grouped by term." />
            </Card>
          )}

          {boardResults.length ? (
            <section className="grid gap-3">
              <h2 className="text-base font-semibold tracking-tight">Board results</h2>
              {boardResults.map((result) => (
                <BoardResultCard key={result.id} result={result} />
              ))}
            </section>
          ) : (
            <Card>
              <TableEmpty icon={Landmark} title="No board result on record" description="Class 10 and Class 12 marksheets are recorded from the Results page." />
            </Card>
          )}
        </TabsContent>

        {/* Profile */}
        <TabsContent value="profile">
          <SectionCard icon={UserRound} title="Personal details">
            {student ? (
              <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <Detail label="Full name" value={studentName} />
                <Detail label="Email" value={student.email} />
                <Detail label="Phone" value={student.phoneNumber} />
                <Detail label="Gender" value={student.gender} />
                <Detail
                  label="Date of birth"
                  value={student.dateOfBirth ? new Date(student.dateOfBirth).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : undefined}
                />
                <Detail label="Admission no." value={student.admissionNumber} />
                <Detail label="Class" value={enrollment?.class?.className} />
                <Detail label="Section" value={enrollment?.section?.sectionName} />
                <Detail label="Roll no." value={enrollment?.rollNumber} />
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">No profile data.</p>
            )}
          </SectionCard>
        </TabsContent>

        {/* Timeline */}
        <TabsContent value="timeline">
          <SectionCard icon={History} title="Activity" description="Admissions, imports and other events for this student.">
            {timeline.length ? (
              <ol className="relative space-y-5 border-l border-border pl-6">
                {timeline.map((e, i) => (
                  <li key={i} className="relative">
                    <span className="absolute top-1 -left-[29px] size-2.5 rounded-full bg-primary ring-4 ring-card" />
                    <p className="text-sm font-medium">{label(e.eventType.replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase())}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(e.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <TableEmpty icon={History} title="No events yet" />
            )}
          </SectionCard>
        </TabsContent>
      </Tabs>
    </PageStack>
  );
}

function Detail({ label: l, value }: { label: string; value?: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{l}</dt>
      <dd className="mt-0.5 truncate text-sm">{value || "—"}</dd>
    </div>
  );
}
