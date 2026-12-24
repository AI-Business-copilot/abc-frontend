import { lazy } from "react";
import CategoriesPage from "@/pages/products/categories-page";
import { ProductCreatePage } from "@/pages/products/product-create-page";
import { ProductAttributesPage } from "@/pages/products/product-attributes-page";
import { ProductVariantsPage } from "@/pages/products/product-variants-page";
import { ProductInventoryPage } from "@/pages/products/product-inventory-page";
import { AttributesPage } from "@/pages/products/attributes-page";
import { AttributeValuePage } from "@/pages/products/attribute-value-page";
import type { RouteObject } from "react-router-dom";
import { RequireBusiness } from "@/app/routing/guards";

const ProductsPage = lazy(() => import("@/pages/products/products-page"));

export const productsRoutes: RouteObject[] = [
{
        path: "/products",
        element: (
          <RequireBusiness>
            <ProductsPage />
          </RequireBusiness>
        ),
      },
{
        path: "/products/new",
        element: (
          <RequireBusiness>
            <ProductCreatePage />
          </RequireBusiness>
        ),
      },
{
        path: "/products/new/attributes",
        element: (
          <RequireBusiness>
            <ProductAttributesPage />
          </RequireBusiness>
        ),
      },
{
        path: "/products/attributes-selection",
        element: (
          <RequireBusiness>
            <ProductAttributesPage />
          </RequireBusiness>
        ),
      },
{
        path: "/products/new/variants",
        element: (
          <RequireBusiness>
            <ProductVariantsPage />
          </RequireBusiness>
        ),
      },
{
        path: "/products/new/inventory",
        element: (
          <RequireBusiness>
            <ProductInventoryPage />
          </RequireBusiness>
        ),
      },
{
        path: "/products/categories",
        element: (
          <RequireBusiness>
            <CategoriesPage />
          </RequireBusiness>
        ),
      },
{
        path: "/products/attributes",
        element: (
          <RequireBusiness>
            <AttributesPage />
          </RequireBusiness>
        ),
      },
{
        path: "/products/attributes/:attributeId",
        element: (
          <RequireBusiness>
            <AttributeValuePage />
          </RequireBusiness>
        ),
      }
];
