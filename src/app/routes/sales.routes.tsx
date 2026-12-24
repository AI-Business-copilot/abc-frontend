import { Navigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import { LoadingScreen } from "@/components/common/loading-screen";
import { AppLayout } from "@/components/layout/app-layout";
import type { RouteObject } from "react-router-dom";
import { RequireBusiness } from "@/app/routing/guards";

const SalesPage = lazy(() => import("@/pages/sales/sales-page").then((module) => ({ default: module.SalesPage })));

const PromotionsPage = lazy(() => import("@/pages/promotions/promotions-page").then((module) => ({ default: module.PromotionsPage })));

const CustomerReturnsPage = lazy(() => import("@/pages/returns/customer-returns-page").then((module) => ({ default: module.CustomerReturnsPage })));

export const salesRoutes: RouteObject[] = [
{ path: "/sales/returns", element: <RequireBusiness><AppLayout><Suspense fallback={<LoadingScreen />}><CustomerReturnsPage /></Suspense></AppLayout></RequireBusiness> },
{ path: "/sales/*", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><SalesPage /></Suspense></RequireBusiness> },
{ path: "/promotions", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><PromotionsPage /></Suspense></RequireBusiness> },
{ path: "/returns/*", element: <Navigate replace to="/sales/returns" /> }
];
