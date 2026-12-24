import { createBrowserRouter } from "react-router-dom";

import { RequireOnboarding, RequireProfile } from "@/app/routing/guards";
import { NotFoundPage } from "@/app/routing/screens";
import { publicRoutes } from "@/app/routes/public.routes";
import { productsRoutes } from "@/app/routes/products.routes";
import { inventoryRoutes } from "@/app/routes/inventory.routes";
import { purchasesRoutes } from "@/app/routes/purchases.routes";
import { salesRoutes } from "@/app/routes/sales.routes";
import { insightsRoutes } from "@/app/routes/insights.routes";
import { hrRoutes } from "@/app/routes/hr.routes";
import { workspaceRoutes } from "@/app/routes/workspace.routes";
import { PayosReturnBoundary } from "@/pages/sales/payos-return-boundary";

export const router = createBrowserRouter([
  {
    element: <PayosReturnBoundary />,
    children: [
      ...publicRoutes,
      {
        element: <RequireProfile />,
        children: [
          { path: "/onboarding", element: <RequireOnboarding /> },
          ...productsRoutes,
          ...inventoryRoutes,
          ...purchasesRoutes,
          ...salesRoutes,
          ...insightsRoutes,
          ...hrRoutes,
          ...workspaceRoutes,
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
