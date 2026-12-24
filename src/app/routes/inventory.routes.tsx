import { lazy } from "react";
import { InventoryPage } from "@/pages/inventory/inventory-page";
import { InventoryCreatePage } from "@/pages/inventory/inventory-create-page";
import { StockLogPage } from "@/pages/inventory/stock-log-page";
import { AuditListPage } from "@/pages/inventory/audit/audit-list-page";
import { AuditCreatePage } from "@/pages/inventory/audit/audit-create-page";
import { AuditItemDetailPage } from "@/pages/inventory/audit/audit-item-detail-page";
import { ShelvesPage } from "@/pages/inventory/shelves-page";
import { ScrapListPage } from "@/pages/inventory/scrap/scrap-list-page";
import type { RouteObject } from "react-router-dom";
import { RequireBusiness } from "@/app/routing/guards";

const AuditDetailPage = lazy(() => import("@/pages/inventory/audit/audit-detail-page").then((module) => ({ default: module.AuditDetailPage })));

const AuditCountPage = lazy(() => import("@/pages/inventory/audit/audit-count-page").then((module) => ({ default: module.AuditCountPage })));

const LotsPage = lazy(() => import("@/pages/inventory/scrap/lots-page").then((module) => ({ default: module.LotsPage })));

const ScrapDetailPage = lazy(() => import("@/pages/inventory/scrap/scrap-detail-page").then((module) => ({ default: module.ScrapDetailPage })));

export const inventoryRoutes: RouteObject[] = [
{
        path: "/inventory",
        element: (
          <RequireBusiness>
            <InventoryPage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/new",
        element: (
          <RequireBusiness>
            <InventoryCreatePage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/stock-log",
        element: (
          <RequireBusiness>
            <StockLogPage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/lots",
        element: (
          <RequireBusiness>
            <LotsPage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/shelves",
        element: (
          <RequireBusiness>
            <ShelvesPage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/scrap",
        element: (
          <RequireBusiness>
            <ScrapListPage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/scrap/:orderId",
        element: (
          <RequireBusiness>
            <ScrapDetailPage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/audit",
        element: (
          <RequireBusiness>
            <AuditListPage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/audit/create",
        element: (
          <RequireBusiness>
            <AuditCreatePage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/audit/:auditId",
        element: (
          <RequireBusiness>
            <AuditDetailPage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/audit/:auditId/items/:itemId",
        element: (
          <RequireBusiness>
            <AuditItemDetailPage />
          </RequireBusiness>
        ),
      },
{
        path: "/inventory/audit/:auditId/count",
        element: (
          <RequireBusiness>
            <AuditCountPage />
          </RequireBusiness>
        ),
      }
];
