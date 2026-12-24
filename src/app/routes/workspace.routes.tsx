import { lazy, Suspense } from "react";
import { LoadingScreen } from "@/components/common/loading-screen";
import { AdminPage } from "@/pages/admin/admin-page";
import { BusinessPage } from "@/pages/business/business-page";
import { TeamPage } from "@/pages/business/team-page";
import { SecurityPage } from "@/pages/auth/security-page";
import { OperationsPage } from "@/pages/products/operations-page";
import { OrdersOperationsPage } from "@/pages/purchases/orders-operations-page";
import { CashShiftsPage } from "@/pages/cash-shifts/cash-shifts-page";
import { BankSettingsPage } from "@/pages/business/bank-settings-page";
import type { RouteObject } from "react-router-dom";
import { RequireBusiness } from "@/app/routing/guards";
import { AppIndex } from "@/app/routing/screens";
import { LegacyPurchaseRedirect } from "@/app/routing/legacy-redirects";

const AdminBusinessesPage = lazy(() => import("@/pages/admin/admin-management-page").then((module) => ({ default: module.AdminBusinessesPage })));

const AdminUsersPage = lazy(() => import("@/pages/admin/admin-management-page").then((module) => ({ default: module.AdminUsersPage })));

const AdminAuditPage = lazy(() => import("@/pages/admin/admin-management-page").then((module) => ({ default: module.AdminAuditPage })));

const BusinessActivityPage = lazy(() => import("@/pages/admin/admin-management-page").then((module) => ({ default: module.BusinessActivityPage })));

const BusinessRolesPage = lazy(() => import("@/pages/business/business-roles-page").then((module) => ({ default: module.BusinessRolesPage })));

export const workspaceRoutes: RouteObject[] = [
{ path: "/app/business/payments", element: <RequireBusiness><BankSettingsPage /></RequireBusiness> },
{
        path: "/app",
        children: [
          { index: true, element: <AppIndex /> },
          { path: "products", element: <OperationsPage /> },
          { path: "orders", element: <RequireBusiness><OrdersOperationsPage /></RequireBusiness> },
          { path: "orders/*", element: <RequireBusiness><LegacyPurchaseRedirect /></RequireBusiness> },
          { path: "team", element: <RequireBusiness><TeamPage /></RequireBusiness> },
          { path: "business/roles", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><BusinessRolesPage /></Suspense></RequireBusiness> },
          { path: "business", element: <RequireBusiness><BusinessPage /></RequireBusiness> },
          { path: "security", element: <SecurityPage /> },
          { path: "cash-shifts", element: <CashShiftsPage /> },
          { path: "admin", element: <AdminPage /> },
          { path: "admin/businesses", element: <Suspense fallback={<LoadingScreen />}><AdminBusinessesPage /></Suspense> },
          { path: "admin/users", element: <Suspense fallback={<LoadingScreen />}><AdminUsersPage /></Suspense> },
          { path: "admin/activity", element: <Suspense fallback={<LoadingScreen />}><AdminAuditPage /></Suspense> },
          { path: "activity", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><BusinessActivityPage /></Suspense></RequireBusiness> },
        ],
      }
];
