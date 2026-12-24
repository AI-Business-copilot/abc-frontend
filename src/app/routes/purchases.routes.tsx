import { lazy, Suspense } from "react";
import { LoadingScreen } from "@/components/common/loading-screen";
import { AppLayout } from "@/components/layout/app-layout";
import type { RouteObject } from "react-router-dom";
import { RequireBusiness } from "@/app/routing/guards";

const PurchasesPage = lazy(() => import("@/pages/purchases/purchases-page").then((module) => ({ default: module.PurchasesPage })));

const VendorReturnsPage = lazy(() => import("@/pages/returns/vendor-returns-page").then((module) => ({ default: module.VendorReturnsPage })));

export const purchasesRoutes: RouteObject[] = [
{
        path: "/purchases/returns",
        element: <RequireBusiness><AppLayout><Suspense fallback={<LoadingScreen />}><VendorReturnsPage /></Suspense></AppLayout></RequireBusiness>,
      },
{
        path: "/purchases/*",
        element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><PurchasesPage /></Suspense></RequireBusiness>,
      }
];
