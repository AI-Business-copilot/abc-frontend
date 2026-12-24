import { lazy, Suspense } from "react";
import { LoadingScreen } from "@/components/common/loading-screen";
import { RequirePermission } from "@/components/common/require-permission";
import type { RouteObject } from "react-router-dom";
import { RequireBusiness } from "@/app/routing/guards";
import { LegacySalesRedirect, LegacyTodayRedirect, LegacyScenarioRedirect } from "@/app/routing/legacy-redirects";

const BusinessDataPage = lazy(() => import("@/pages/business-data/business-data-page").then((module) => ({ default: module.BusinessDataPage })));

const TodayPage = lazy(() => import("@/pages/ai-insights/today/today-page").then((module) => ({ default: module.TodayPage })));

const ReplenishmentPage = lazy(() => import("@/pages/ai-insights/replenishment/replenishment-page").then((module) => ({ default: module.ReplenishmentPage })));

const SalesResultsPage = lazy(() => import("@/pages/ai-insights/sales/sales-results-page").then((module) => ({ default: module.SalesResultsPage })));

const AssistantPage = lazy(() => import("@/pages/ai-insights/assistant/qa-page").then((module) => ({ default: module.AssistantPage })));

const SimulationPage = lazy(() => import("@/pages/ai-insights/simulation/simulation-page").then((module) => ({ default: module.SimulationPage })));

export const insightsRoutes: RouteObject[] = [
{ path: "/business-data", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><BusinessDataPage /></Suspense></RequireBusiness> },
{ path: "/app/today", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><TodayPage /></Suspense></RequireBusiness> },
{ path: "/app/insights", element: <LegacyTodayRedirect /> },
{ path: "/app/replenishment", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><ReplenishmentPage /></Suspense></RequireBusiness> },
{ path: "/app/sales-results", element: <RequireBusiness><RequirePermission permissions={["analytics.read", "finance.read"]}><Suspense fallback={<LoadingScreen />}><SalesResultsPage /></Suspense></RequirePermission></RequireBusiness> },
{ path: "/app/product-performance", element: <LegacySalesRedirect tab="products" /> },
{ path: "/app/business-movement", element: <LegacySalesRedirect tab="why" /> },
{ path: "/app/assistant", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><AssistantPage /></Suspense></RequireBusiness> },
{ path: "/app/scenarios", element: <RequireBusiness><RequirePermission permissions={["analytics.read", "finance.read"]}><Suspense fallback={<LoadingScreen />}><SimulationPage /></Suspense></RequirePermission></RequireBusiness> },
{ path: "/app/profit-simulation", element: <LegacyScenarioRedirect /> },
{ path: "/app/inventory-outlook", element: <LegacyTodayRedirect /> }
];
