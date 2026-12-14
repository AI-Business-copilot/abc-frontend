/* Local browser verification only. Fixtures are intercepted in the browser; no test data or
 * authentication bypass is added to application code. External services and writes are blocked;
 * the baseline's public Google font assets are allowed for a fair visual comparison.
 * Usage: set PLAYWRIGHT_MODULE to an installed playwright module directory, start both Vite servers,
 * then node scripts/ui-redesign-browser.cjs. Never run this against a deployed origin. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'docs/ui-redesign/screenshots');
const env = fs.readFileSync(path.join(root, '.env'), 'utf8');
const supabaseUrl = env.match(/^VITE_SUPABASE_URL\s*=\s*["']?([^\s"']+)/m)?.[1];
if (!supabaseUrl) throw new Error('Local Supabase URL is needed to match the normal session storage key.');
const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
const permissions = ['orders.read', 'orders.create', 'cash.shift.read', 'products.read', 'products.manage', 'inventory.read', 'inventory.receive', 'inventory.lot.read', 'inventory.shelf.manage', 'inventory.audit.create', 'finance.read', 'analytics.read', 'promotions.manage', 'business.read', 'invitations.manage', 'business.roles.manage', 'business.audit.read', 'employees.read', 'attendance.manage', 'payroll.read'];
const profile = { user: { id: 'ui-test-user', fullName: 'Nguyễn Minh An', email: 'ui-test@example.invalid', emailVerified: true }, business: { id: 'ui-test-business', name: 'Cửa hàng kiểm thử ABC', role: 'OWNER', roleName: 'Chủ doanh nghiệp', status: 'ACTIVE', membershipStatus: 'ACTIVE', industryType: 'FASHION' }, permissions, platformRoles: [], canManageSystemAdmins: false, onboardingRequired: false };
const owner = { financials: { netRevenue: 24000000, totalCogs: 14400000, grossProfit: 9600000, operatingExpenses: 2100000, estNetProfit: 7500000, orderCount: 48, aov: 500000, totalSupplierDebt: 45000000, currentCashInDrawer: 3200000, hasOpenShift: true }, inventory: { totalVariants: 120, lowStockCount: 4, nearExpiryLotsCount: 2, expiredLotsCount: 0 }, pendingApprovals: { pendingAuditsCount: 1, pendingScrapCount: 1, pendingIncomingPOCount: 3 }, aiInsights: { openInsightsCount: 5 }, topProducts: [{ variantId: 'v-10', sku: 'VAY-HOA-01', name: 'Váy hoa mùa xuân', unitsSold: 25, salesAmount: 7500000 }] };
const staff = { shift: { isOpen: false, shiftId: null, cashierName: null, isMyShift: false, openedAt: null, openingCash: 0 }, personalStats: { myOrdersCount: 0, myUnitsSold: 0 }, operationalTasks: { incomingPOs: [], activeAudits: [] }, counterAlerts: { urgentLowStock: [], priorityLots: [] }, activePromotions: [] };
const categories = [{ id: 'c1', name: 'Thời trang', parentId: null, parentName: null, count: 3 }, { id: 'c2', name: 'Áo', parentId: 'c1', parentName: 'Thời trang', count: 3 }];
const products = ['Áo thun cơ bản', 'Áo sơ mi cotton', 'Váy hoa mùa xuân'].map((name, i) => ({ id: `p${i}`, code: `SP00${i + 1}`, name, description: null, imageUrl: null, unitOfMeasure: 'Cái', hasLotTracking: false, isActive: true, categoryId: 'c2', categoryName: 'Áo', categoryPath: 'Thời trang / Áo', variantCount: 1, stockQty: 20 + i, stockValue: 1600000, retailValue: 3000000, avgCost: 80000, avgPrice: 150000, skus: [{ id: `v${i}`, sku: `SP00${i + 1}-M`, barcode: null, basePrice: 150000, costPrice: 80000, stockQty: 20 + i, safetyStockQty: 5 }] }));
const stats = { totalTemplates: 3, totalVariants: 3, totalCategories: 2, level1Count: 1, level2Count: 1, activePercent: 100, totalStockValue: 4800000, grossMarginPercent: 46.67, missingCategoryCount: 0, topCategories: [{ id: 'c2', name: 'Áo', count: 3 }] };
const sale = { id: 'ui-sale', orderCode: 'POS-TEST-001', status: 'COMPLETED', cashierId: profile.user.id, shiftId: 'test-shift', createdAt: '2026-12-01T01:00:00Z', totalGrossAmount: '150000', discountAmount: '0', totalNetAmount: '150000', customer: { id: 'test-customer', name: 'Khách kiểm thử', phone: null }, promotionId: null, promotionSnapshot: null, orderItems: [{ id: 'line', variantId: 'v0', quantity: 3, unitPrice: '50000', discountAmount: '0', subtotal: '150000', variant: { sku: 'SP001-M', template: { name: 'Áo thun cơ bản', unitOfMeasure: 'Cái' } }, lotItem: null }], orderPayments: [{ id: 'payment', paymentMethod: 'CASH', amount: '150000', paymentReference: null, createdAt: '2026-12-01T01:00:00Z' }], inventoryLedger: [], customerReturns: [], exchangeFromReturn: null };
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: profile.user.id, exp: 4102444800, role: 'authenticated' })}.ui-test-signature`;
const session = { access_token: token, refresh_token: 'ui-test-refresh', token_type: 'bearer', expires_at: 4102444800, expires_in: 86400, user: { id: profile.user.id, email: profile.user.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-14T00:00:00Z' } };

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const report = { dataset: 'Isolated browser fixtures; financial values reuse tests/dashboard-role.test.cjs. No live backend or writes.', checks: [], consoleErrors: [], blockedRequests: [] };
  try {
    for (const [version, port] of [['before', 5173], ['after', 5174]]) {
      const origin = `http://127.0.0.1:${port}`;
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Ho_Chi_Minh', locale: 'vi-VN', reducedMotion: 'reduce' });
      await context.routeWebSocket('**/*', (socket) => socket.close());
      await context.route('**/*', async (route) => {
        const request = route.request(), url = new URL(request.url());
        if (url.pathname.startsWith('/api/')) {
          if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': origin, 'access-control-allow-headers': '*' } });
          if (request.method() !== 'GET') { report.blockedRequests.push(`${version} ${request.method()} ${url.pathname}`); return route.abort(); }
          let body;
          if (url.pathname.endsWith('/auth/me')) body = profile;
          else if (url.pathname.endsWith('/dashboard/owner')) body = owner;
          else if (url.pathname.endsWith('/dashboard/staff')) body = staff;
          else if (url.pathname.endsWith('/notifications')) body = { items: [], total: 0, unreadCount: 0, page: 1, pageSize: 20 };
          else if (url.pathname.endsWith('/products/list')) body = { stats, categories, items: products, pagination: { page: 1, pageSize: 12, total: 3, totalPages: 1 } };
          else if (url.pathname.endsWith('/categories')) body = { items: [{ ...categories[0], children: [categories[1]] }] };
          else if (url.pathname.endsWith('/sales/orders/ui-sale')) body = sale;
          else if (/assistant.*catalog/.test(url.pathname)) body = { intents: [], groups: [] };
          else if (/conversations/.test(url.pathname)) body = { items: [], total: 0 };
          else body = {};
          return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': origin }, contentType: 'application/json', body: JSON.stringify(body) });
        }
        if (url.origin === origin) return route.continue();
        if (url.pathname.endsWith('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': origin }, body: JSON.stringify(session.user) });
        if (request.method() === 'GET' && ['fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) return route.continue();
        // External application services are deliberately blocked.
        return route.abort();
      });
      await context.addInitScript(({ storageKey, session }) => localStorage.setItem(storageKey, JSON.stringify(session)), { storageKey, session });
      const page = await context.newPage();
      page.on('pageerror', (error) => report.consoleErrors.push({ version, message: error.message }));
      await page.goto(`${origin}/app`);
      await page.getByText('24.000.000', { exact: false }).first().waitFor().catch(async (error) => {
        await page.screenshot({ path: path.join(output, version, 'fixture-failure.png'), fullPage: true });
        console.error('Fixture page:', page.url(), await page.locator('body').innerText());
        throw error;
      });
      await page.evaluate(() => document.fonts.ready.then(() => true));
      report.checks.push({ version, page: 'assets', materialFontAvailable: await page.evaluate(() => document.fonts.check('16px "Material Symbols Outlined"')) });
      for (const width of [1920, 1440, 1280, 768, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.screenshot({ path: path.join(output, version, `dashboard-fixture-${width}.png`), fullPage: true });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        report.checks.push({ version, page: 'dashboard', width, pageOverflow: overflow });
        if (version === 'after') assert.equal(overflow, false, `dashboard overflow at ${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      if (version === 'after') {
        await page.getByRole('button', { name: 'Mở ứng dụng', exact: true }).click();
        await page.getByRole('dialog', { name: 'Ứng dụng', exact: true }).waitFor();
        await page.screenshot({ path: path.join(output, version, 'launcher-fixture-1440.png') });
        await page.keyboard.press('Escape');
        assert.equal(await page.getByRole('dialog', { name: 'Ứng dụng', exact: true }).count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Mở ứng dụng', exact: true }).evaluate((el) => el === document.activeElement), true);
        report.checks.push({ version, page: 'launcher', escapeClosesAndRestoresFocus: true });
      }
      await page.goto(`${origin}/products`);
      await page.getByText('Áo thun cơ bản', { exact: true }).first().waitFor();
      // Compare the same table view, while retaining before's default grid in a separate screenshot.
      if (version === 'before') {
        await page.screenshot({ path: path.join(output, version, 'products-default-fixture-1440.png'), fullPage: true });
        await page.getByRole('button', { name: 'Bảng danh sách' }).click();
      }
      for (const width of [1920, 1440, 1280, 768, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.screenshot({ path: path.join(output, version, `products-fixture-${width}.png`), fullPage: true });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        report.checks.push({ version, page: 'products', width, pageOverflow: overflow });
        if (version === 'after') assert.equal(overflow, false, `products overflow at ${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(`${origin}/products/new`);
      await page.locator('h1').waitFor();
      for (const width of [1920, 1440, 1280, 768, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.screenshot({ path: path.join(output, version, `product-form-fixture-${width}.png`), fullPage: true });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        report.checks.push({ version, page: 'product form', width, pageOverflow: overflow });
        if (version === 'after') assert.equal(overflow, false, `form overflow at ${width}`);
      }
      if (version === 'after') {
        await page.getByRole('button', { name: 'Tiếp tục: Thuộc tính', exact: true }).click();
        await page.getByText(/Vui lòng nhập tên/).waitFor();
        await page.getByRole('button', { name: 'Hủy', exact: true }).click();
        const confirmation = page.getByRole('dialog', { name: 'Rời quy trình tạo sản phẩm?', exact: true });
        await confirmation.waitFor();
        await confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
        assert.equal(new URL(page.url()).pathname, '/products/new');
        report.checks.push({ version, page: 'product form', validationAndCancelConfirmation: true });
      }
      await page.goto(`${origin}/sales/ui-sale`);
      await page.getByRole('heading', { name: 'POS-TEST-001', exact: true }).waitFor();
      for (const width of [1920, 1440, 1280, 768, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.screenshot({ path: path.join(output, version, `sale-detail-fixture-${width}.png`), fullPage: true });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        report.checks.push({ version, page: 'sale detail', width, pageOverflow: overflow });
        if (version === 'after') assert.equal(overflow, false, `sale detail overflow at ${width}`);
      }
      await context.close();
    }
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(root, 'docs/ui-redesign/BROWSER_RESULTS.json'), JSON.stringify(report, null, 2));
  }
  assert.equal(report.consoleErrors.length, 0, 'Unexpected JavaScript exceptions; inspect BROWSER_RESULTS.json');
  assert.equal(report.blockedRequests.length, 0, 'Unexpected write attempted during read-only verification');
  console.log(JSON.stringify(report, null, 2));
})().catch((error) => { console.error(error); process.exitCode = 1; });
