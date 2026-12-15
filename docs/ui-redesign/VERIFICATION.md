# Verification record

Follow-up on 2026-12-15: the [feature parity review](FEATURE_PARITY_REVIEW.md) checks all 347 original source files, 97 route declarations and 570 imported API/service call sites including arguments. It also fixes same-route launcher dismissal and adds one regression test. The follow-up full suite passes **648 unit tests and 34 legacy tests**; the 647 count below describes the original design commit's verification.

Date: 2026-12-14, Asia/Saigon. Baseline commit: `137ffd40071f7b7c4a2e1d8f3c0816a31b2db5bf`. Checks run locally against the original checkout and dedicated experimental worktree. No database seeds, mutations, migrations or external account configuration changes were performed.

| Check / exact invocation | Baseline | Experiment | Notes |
|---|---|---|---|
| `node node_modules/vitest/vitest.mjs run --maxWorkers=4` | 74 test files, 635 passed | 76 test files, 647 passed | Same explicit worker count, run sequentially; auth, permission, purchase, return, POS/payment, AI evidence/analysis and export helpers covered by existing suites |
| `npm.cmd run test:legacy` | 34 passed | 34 passed | Existing Node tests retained |
| `npm.cmd run test:types` | Exit 0 | Exit 0 | Includes tests; new unsupported Testing Library `exact` options corrected |
| `npm.cmd run build` | Exit 0 | Exit 0 | `tsc -b && vite build`; existing >500kB chunk warning remains |
| `oxlint -c .oxlintrc.json src` | Exit 0, 6 warnings | Exit 0, same 6 warnings | Existing config, temporary npm-cache runner; no dependency or lockfile edit |
| `git diff --check` | Clean baseline | Passed | Git may print its configured LF→CRLF normalization notice; no whitespace errors remain |
| `node scripts/ui-redesign-browser.cjs` | Before captures | After captures / assertions pass | Installed Chrome through Playwright; fixture-only API reads, no application writes or live backend connections |

The initial sandbox could not launch esbuild (`spawn EPERM`); build/tests were rerun with local process execution allowed. The first unconstrained baseline test attempt had two timing-related failures; a rerun passed, and the final comparable runs both use four workers. The PowerShell `npm.ps1` shim swallowed forwarded options on this machine; final controlled runs use the direct Vitest entry point, and documentation uses `npm.cmd` for npm arguments.

## Meaningful new coverage

- Permission-aware module discovery; owner-only bank settings; both inventory/finance permissions required for purchase navigation.
- Platform-only administrator context does not expose tenant modules.
- Staff without analytics retain the narrower expired-lot label and route.
- Create/detail paths resolve to the correct module by longest matching route.
- Product list shows server matches rather than re-filtering one page locally; default table is selected.
- Search restores on return, malformed saved state does not crash, and user/business keys isolate filter context.
- Missing product-management/finance permission does not expose create/cost controls.
- Existing return-route tests now exercise the launcher. All existing route targets and permission assertions remain.

The full suite contains 12 additional unit tests. Subsequent focused checks cover updated assertion types and the extra finance/create visibility assertions. No tests were deleted, disabled or relaxed to hide a regression.

## Browser evidence

The script records the exact checks in [BROWSER_RESULTS.json](BROWSER_RESULTS.json). For both versions it captures dashboard, product list, product create form and completed sales detail at 1920, 1440, 1280, 768 and 390px. The experiment passes all 20 page-overflow assertions. Wide catalog and dashboard tables remain intentionally scrollable within their region rather than clipping the page. The completed sales fixture is read-only.

Additional Chrome assertions verify native launcher Escape/focus restoration, product required-name validation, and confirmation cancellation returning to the unchanged create route. No JavaScript page exceptions or write requests were observed in the final run. Component-test dialog visibility is simulated in jsdom; real native focus is checked in Chrome.

Google font hosts were allowed for both versions to avoid deliberately handicapping the baseline. Material Symbols still could not load; `materialFontAvailable` records this. Baseline fallback icon text and any related overflow should be interpreted as behavior in this environment, not normal-online performance. [BROWSER_OFFLINE_RESULTS.json](BROWSER_OFFLINE_RESULTS.json) preserves the earlier run with fonts deliberately blocked. Login images are actual unauthenticated Chrome captures. All authenticated screenshot filenames explicitly include `fixture`, and the business is named as a test business.

## Existing warnings

Oxlint's six warnings concern ref access during render in `use-file-previews.ts`, `use-realtime.ts`, `purchase-units.tsx`, `supplier-form.tsx`, and two dependency-expression warnings in `simulation-page.tsx`. They are present on both versions and were not suppressed.

Vitest/jsdom reports canvas `getContext()` availability warnings from existing barcode/chart-related tests. Both final suites pass despite those environment messages. Vite's existing large-bundle warning is not presented as resolved by a presentation redesign.

## Not verified

Live login/logout, external OAuth/recovery/invitation callbacks, backend role/tenant enforcement, payment providers, printer/scanner/camera hardware, and real product/inventory/purchase/HR transactions were not exercised. No authorized isolated backend/account was supplied. Existing unit/contract-oriented tests are useful regression evidence, but cannot certify those integrations. Other modules inherit the shell and tokens; their complete live responsive/workflow acceptance remains necessary before adoption.

The four Odoo reference URLs were attempted and returned inaccessible errors. The implementation follows the supplied principles without claiming direct inspection of their UI or using their source, logo or proprietary assets.
