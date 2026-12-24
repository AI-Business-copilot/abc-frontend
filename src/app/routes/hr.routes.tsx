import { Navigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import { LoadingScreen } from "@/components/common/loading-screen";
import type { RouteObject } from "react-router-dom";
import { RequireBusiness } from "@/app/routing/guards";

const EmployeesPage = lazy(() => import("@/pages/hr/employees-page").then((module) => ({ default: module.EmployeesPage })));

const AttendancePage = lazy(() => import("@/pages/hr/attendance-page").then((module) => ({ default: module.AttendancePage })));

const MyAttendancePage = lazy(() => import("@/pages/hr/my-attendance-page").then((module) => ({ default: module.MyAttendancePage })));

const MyEmployeeProfilePage = lazy(() => import("@/pages/hr/my-employee-profile-page").then((module) => ({ default: module.MyEmployeeProfilePage })));

const AttendanceRecordsPage = lazy(() => import("@/pages/hr/attendance-records-page").then((module) => ({ default: module.AttendanceRecordsPage })));

const SalaryTemplatesPage = lazy(() => import("@/pages/hr/salary-templates-page").then((module) => ({ default: module.SalaryTemplatesPage })));

const SalariesPage = lazy(() => import("@/pages/hr/salaries-page").then((module) => ({ default: module.SalariesPage })));

const PoliciesPage = lazy(() => import("@/pages/hr/policies-page").then((module) => ({ default: module.PoliciesPage })));

const PayrollPage = lazy(() => import("@/pages/hr/payroll-page").then((module) => ({ default: module.PayrollPage })));

export const hrRoutes: RouteObject[] = [
{ path: "/hr/employees", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><EmployeesPage /></Suspense></RequireBusiness> },
{ path: "/hr/attendance", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><AttendancePage /></Suspense></RequireBusiness> },
{ path: "/hr/my-profile", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><MyEmployeeProfilePage /></Suspense></RequireBusiness> },
{ path: "/hr/my-attendance", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><MyAttendancePage /></Suspense></RequireBusiness> },
{ path: "/hr/attendance-records", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><AttendanceRecordsPage /></Suspense></RequireBusiness> },
{ path: "/hr/payroll-settings", element: <Navigate replace to="/hr/salary-templates" /> },
{ path: "/hr/salary-templates", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><SalaryTemplatesPage /></Suspense></RequireBusiness> },
{ path: "/hr/salaries", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><SalariesPage /></Suspense></RequireBusiness> },
{ path: "/hr/policies", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><PoliciesPage /></Suspense></RequireBusiness> },
{ path: "/hr/payroll", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><PayrollPage /></Suspense></RequireBusiness> }
];
