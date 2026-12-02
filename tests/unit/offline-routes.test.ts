import { matchRoutes } from 'react-router-dom';
import { expect, it } from 'vitest';
import { router } from '@/app/router';

it('routes the removed online report page to not found while retaining POS pages', () => {
  expect(matchRoutes(router.routes, '/online-reports/shopee')?.at(-1)?.route.path).toBe('*');
  expect(matchRoutes(router.routes, '/business-data')?.at(-1)?.route.path).toBe('/business-data');
  expect(matchRoutes(router.routes, '/app/inventory-outlook')?.at(-1)?.route.path).toBe('/app/inventory-outlook');
  expect(matchRoutes(router.routes, '/app/today')?.at(-1)?.route.path).toBe('/app/today');
  expect(matchRoutes(router.routes, '/app/sales-results')?.at(-1)?.route.path).toBe('/app/sales-results');
  expect(matchRoutes(router.routes, '/app/product-performance')?.at(-1)?.route.path).toBe('/app/product-performance');
  expect(matchRoutes(router.routes, '/app/business-movement')?.at(-1)?.route.path).toBe('/app/business-movement');
});
