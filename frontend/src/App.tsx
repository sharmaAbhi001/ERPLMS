import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth, redirectPathForUser } from "@/lib/auth";
import { RequireAuth } from "@/components/RequireAuth";
import { SuperLayout } from "@/components/layouts/SuperLayout";
import { OrgLayout } from "@/components/layouts/OrgLayout";
import { SessionLayout } from "@/components/layouts/SessionLayout";
import { LoginPage } from "@/pages/LoginPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { SuperOrgsPage } from "@/pages/super/SuperOrgsPage";
import { CreateOwnerPage } from "@/pages/super/CreateOwnerPage";
import {
  SuperDashboardPage,
  SuperPlansPage,
  SuperUsersPage,
} from "@/pages/super/SuperAdminPages";
import { OrgAddSchoolRoute, OrgHomePage, OrgSchoolRoute, OrgSchoolsRoute, OrgUsersRoute } from "@/pages/org/OrgHomePage";
import { OrgAttendancePage } from "@/pages/org/OrgAttendancePage";
import { OrgExamsPage } from "@/pages/org/OrgExamsPage";
import { OrgFeesPage } from "@/pages/org/OrgFeesPage";
import { OrgStaffPage } from "@/pages/org/OrgStaffPage";
import { OrgRbacPage } from "@/pages/org/OrgRbacPage";
import { OrgActivityPage, SuperActivityPage } from "@/pages/ActivityPage";
import { OrgPlanPage } from "@/pages/org/OrgPlanPage";
import { SuperBillingPage } from "@/pages/super/SuperBillingPage";
import { MockPayPage } from "@/pages/MockPayPage";
import { SchoolEntry } from "@/components/SchoolEntry";
import {
  AcademicsOverviewPage,
  TermsPage,
  ClassesPage,
  SchoolStaffPage,
  FeeInvoicesPage,
  PeriodsPage,
  ParentsPage,
  SubjectsPage,
} from "@/pages/session/ModulePages";
import {
  FeesPage,
  FeePaymentPage,
  FeeCategoriesPage,
  MyFeesPage,
} from "@/pages/session/FeePages";
import { TeachersPage } from "@/pages/session/TeachersPage";
import { FeeRulesPage } from "@/pages/session/FeeRulesPage";
import { YearMovePage } from "@/pages/session/YearMovePage";
import { SchoolCalendarPage } from "@/pages/shared/SchoolCalendarPage";
import { MyDocumentsPage } from "@/pages/shared/StudentDocuments";
import { StudentsDirectoryPage } from "@/pages/session/StudentsDirectoryPage";
import { StudentAdmitPage } from "@/pages/session/StudentAdmitPage";
import { SessionDashboardPage } from "@/pages/session/DashboardPage";
import { Student360Page } from "@/pages/session/Student360Page";
import { AbsenceRequestsPage } from "@/pages/session/AbsenceRequestsPage";
import { AttendanceTakePage } from "@/pages/session/AttendanceTakePage";
import { TimetableBuilderPage } from "@/pages/session/TimetableBuilderPage";
import { ExamsWorkspacePage } from "@/pages/session/ExamsWorkspacePage";
import { ResultsPage } from "@/pages/session/ResultsPage";
import { MyResultsPage } from "@/pages/session/MyResultsPage";
import { ImportWizardPage } from "@/pages/session/ImportWizardPage";
import { NoticesPage } from "@/pages/session/NoticesPage";
import { LmsPage } from "@/pages/session/LmsPage";
import {
  TransportPage,
  LibraryPage,
  HostelPage,
  HrPage,
  PayrollPage,
} from "@/pages/session/OperationsPages";
import { RouteAnnouncer } from "@/components/route-a11y";
import { FamilyHomePage } from "@/pages/family/FamilyHomePage";
import { FamilyLearningPage } from "@/pages/family/FamilyLearningPage";
import { MyAttendancePage } from "@/pages/family/MyAttendancePage";
import { StudentLayout } from "@/pages/student/StudentLayout";
import { ParentLayout } from "@/pages/parent/ParentLayout";
import { StaffLayout } from "@/pages/staff/StaffLayout";
import { MyTimetablePage } from "@/pages/me/MyTimetablePage";
import { MyLeavePage, MyLibraryPage, MyPayslipsPage } from "@/pages/me/SelfServicePages";

const FeeReportsPage = lazy(() =>
  import("@/pages/session/FeeReportsPage").then((m) => ({ default: m.FeeReportsPage })),
);
const AnalyticsPage = lazy(() =>
  import("@/pages/session/IntelligencePages").then((m) => ({ default: m.AnalyticsPage })),
);
const AiPage = lazy(() =>
  import("@/pages/session/IntelligencePages").then((m) => ({ default: m.AiPage })),
);

function RouteFallback() {
  return (
    <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">
      Loading…
    </div>
  );
}

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={redirectPathForUser(user)} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <RouteAnnouncer />
        <Suspense fallback={<RouteFallback />}>
          <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/o/:orgSlug/login" element={<LoginPage orgMode />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/o/:orgSlug/forgot-password" element={<ForgotPasswordPage orgMode />} />
          <Route path="/pay/:token" element={<MockPayPage />} />

          <Route element={<RequireAuth superAdmin />}>
            <Route path="/super" element={<SuperLayout />}>
              <Route index element={<SuperDashboardPage />} />
              <Route path="organizations" element={<SuperOrgsPage />} />
              <Route path="owners/new" element={<CreateOwnerPage />} />
              <Route path="plans" element={<SuperPlansPage />} />
              <Route path="billing" element={<SuperBillingPage />} />
              <Route path="users" element={<SuperUsersPage />} />
              <Route path="audit" element={<SuperActivityPage />} />
            </Route>
          </Route>

          <Route
            element={
              <RequireAuth
                anyPermission={["org.schools.read", "school.academics.read"]}
              />
            }
          >
            <Route path="/org" element={<OrgLayout />}>
              <Route index element={<OrgHomePage />} />
              <Route element={<RequireAuth permission="org.schools.read" />}>
                <Route path="fees" element={<OrgFeesPage />} />
                <Route path="attendance" element={<OrgAttendancePage />} />
                <Route path="exams" element={<OrgExamsPage />} />
              </Route>
              <Route path="schools" element={<OrgSchoolsRoute />} />
              <Route path="schools/new" element={<OrgAddSchoolRoute />} />
              <Route path="schools/:schoolId" element={<OrgSchoolRoute />} />
              <Route
                element={
                  <RequireAuth
                    anyPermission={["org.staff.read", "school.staff.read", "org.staff.manage"]}
                  />
                }
              >
                <Route path="users" element={<OrgUsersRoute />} />
              </Route>
              <Route element={<RequireAuth permission="org.staff.read" />}>
                <Route path="staff" element={<OrgStaffPage />} />
                <Route path="activity" element={<OrgActivityPage />} />
              </Route>
              <Route element={<RequireAuth permission="org.schools.read" />}>
                <Route path="plan" element={<OrgPlanPage />} />
              </Route>
              <Route element={<RequireAuth anyPermission={["org.rbac.read", "org.roles.configure"]} />}>
                <Route path="rbac" element={<OrgRbacPage />} />
              </Route>
            </Route>
          </Route>

          <Route element={<RequireAuth />}>
            <Route path="/s/:schoolId" element={<SchoolEntry />} />
            <Route path="/s/:schoolId/a/:academicYearId" element={<SessionLayout />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<SessionDashboardPage />} />
              <Route path="academics" element={<AcademicsOverviewPage />} />
              <Route path="academics/terms" element={<TermsPage />} />
              <Route path="classes" element={<ClassesPage />} />
              <Route path="classes/new" element={<ClassesPage />} />
              <Route path="students" element={<StudentsDirectoryPage />} />
              <Route path="students/new" element={<StudentAdmitPage />} />
              <Route path="students/:studentId" element={<Student360Page />} />
              <Route path="teachers" element={<TeachersPage />} />
              <Route path="teachers/new" element={<TeachersPage />} />
              <Route path="staff" element={<SchoolStaffPage />} />
              <Route path="staff/new" element={<SchoolStaffPage />} />
              <Route path="fees" element={<FeesPage />} />
              <Route path="fees/payments" element={<FeePaymentPage />} />
              <Route path="fees/reports" element={<FeeReportsPage />} />
              <Route path="fees/rules" element={<FeeRulesPage />} />
              <Route path="calendar" element={<SchoolCalendarPage />} />
              <Route path="year-move" element={<YearMovePage />} />
              <Route path="fees/categories" element={<FeeCategoriesPage />} />
              <Route path="fees/invoices" element={<FeeInvoicesPage />} />
              <Route path="my-fees" element={<MyFeesPage />} />
              <Route path="timetable" element={<TimetableBuilderPage />} />
              <Route path="timetable/periods" element={<PeriodsPage />} />
              <Route path="attendance" element={<AttendanceTakePage />} />
              <Route path="attendance/absences" element={<AbsenceRequestsPage />} />
              <Route path="exams" element={<ExamsWorkspacePage />} />
              <Route path="results" element={<ResultsPage />} />
              <Route path="my-results" element={<MyResultsPage />} />
              <Route path="parents" element={<ParentsPage />} />
              <Route path="subjects" element={<SubjectsPage />} />
              <Route path="import" element={<ImportWizardPage />} />
              <Route path="notices" element={<NoticesPage />} />
              <Route path="lms" element={<LmsPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="ai" element={<AiPage />} />
              <Route path="ops/transport" element={<TransportPage />} />
              <Route path="ops/library" element={<LibraryPage />} />
              <Route path="ops/hostel" element={<HostelPage />} />
              <Route path="ops/hr" element={<HrPage />} />
              <Route path="ops/payroll" element={<PayrollPage />} />
              <Route path="me/leave" element={<MyLeavePage />} />
              <Route path="me/payslips" element={<MyPayslipsPage />} />
              <Route path="me/books" element={<MyLibraryPage />} />
            </Route>
          </Route>

          {/* Personal portals: each person lands in exactly one (see lib/access portalOf). */}
          <Route element={<RequireAuth />}>
            <Route path="/student" element={<StudentLayout />}>
              <Route index element={<Navigate to="home" replace />} />
              <Route path="home" element={<FamilyHomePage />} />
              <Route path="attendance" element={<MyAttendancePage />} />
              <Route path="calendar" element={<SchoolCalendarPage />} />
              <Route path="documents" element={<MyDocumentsPage />} />
              <Route path="timetable" element={<MyTimetablePage />} />
              <Route path="my-results" element={<MyResultsPage />} />
              <Route path="my-fees" element={<MyFeesPage />} />
              <Route path="lms" element={<FamilyLearningPage />} />
              <Route path="library" element={<MyLibraryPage />} />
              <Route path="notices" element={<NoticesPage />} />
            </Route>
            <Route path="/parent" element={<ParentLayout />}>
              <Route index element={<Navigate to="home" replace />} />
              <Route path="home" element={<FamilyHomePage />} />
              <Route path="attendance" element={<MyAttendancePage />} />
              <Route path="calendar" element={<SchoolCalendarPage />} />
              <Route path="documents" element={<MyDocumentsPage />} />
              <Route path="timetable" element={<MyTimetablePage />} />
              <Route path="my-results" element={<MyResultsPage />} />
              <Route path="my-fees" element={<MyFeesPage />} />
              <Route path="library" element={<MyLibraryPage />} />
              <Route path="lms" element={<FamilyLearningPage />} />
              <Route path="notices" element={<NoticesPage />} />
            </Route>
            <Route path="/staff" element={<StaffLayout />}>
              <Route index element={<Navigate to="home" replace />} />
              <Route path="home" element={<SessionDashboardPage />} />
              <Route path="calendar" element={<SchoolCalendarPage />} />
              <Route path="timetable" element={<MyTimetablePage />} />
              <Route path="students" element={<StudentsDirectoryPage />} />
              <Route path="students/:studentId" element={<Student360Page />} />
              <Route path="attendance" element={<AttendanceTakePage />} />
              <Route path="attendance/absences" element={<AbsenceRequestsPage />} />
              <Route path="exams" element={<ExamsWorkspacePage />} />
              <Route path="results" element={<ResultsPage />} />
              <Route path="fees/payments" element={<FeePaymentPage />} />
              <Route path="lms" element={<LmsPage />} />
              <Route path="library-desk" element={<LibraryPage />} />
              <Route path="payslips" element={<MyPayslipsPage />} />
              <Route path="leave" element={<MyLeavePage />} />
              <Route path="library" element={<MyLibraryPage />} />
              <Route path="notices" element={<NoticesPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
