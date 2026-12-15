# Run the baseline and experiment together

Baseline checkout: `C:\Users\admin\ai-business-copilot\test\abc-frontend`, branch `feature/payment-purchase-workflow`, baseline commit `137ffd40071f7b7c4a2e1d8f3c0816a31b2db5bf`.

Experimental checkout: `C:\Users\admin\ai-business-copilot\test\abc-frontend-odoo`, branch `experiment/odoo-inspired-ui`.

Both checkouts were clean at isolation time. A separate Git worktree was created from the current development baseline, without switching the original checkout, stashing changes, touching other repositories, or publishing anything.

## Development servers

Use two PowerShell terminals:

```powershell
# Terminal 1: baseline
Set-Location C:\Users\admin\ai-business-copilot\test\abc-frontend
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort

# Terminal 2: experiment
Set-Location C:\Users\admin\ai-business-copilot\test\abc-frontend-odoo
npm.cmd run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Open `http://127.0.0.1:5173/login` and `http://127.0.0.1:5174/login`. Dashboard is `/app`, products `/products`, create product `/products/new`, and sales detail `/sales/:id`. All existing routes remain compatible. `npm.cmd` avoids the argument-forwarding issue observed with this machine's PowerShell `npm.ps1` shim. Direct equivalent: `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174 --strictPort`.

The experiment's `predev` hook removes the five temporary root-level `feature-parity` logs from the review before `npm.cmd run dev` starts. It uses an explicit filename list, preserves unrelated/application logs and committed evidence, and skips files that are busy. Directly invoking the Vite executable bypasses npm lifecycle hooks; use `npm.cmd run dev` for automatic cleanup.

The experimental worktree currently uses a local `node_modules` junction to the baseline's installed dependencies. Dependency versions and the lockfile are unchanged; `package.json` adds only the `predev` cleanup hook described above. On another machine, run `npm.cmd ci` independently in each checkout instead. Avoid installing/updating through the junction if you need dependency isolation. The ignored `.env` was copied locally, without printing or committing its contents. Confirm settings before connecting to any backend.

## Backend and authentication context

Use an isolated development backend, database and test account. Do not seed, migrate, reset or mutate production data for this comparison. `VITE_API_URL` should point to the intended backend (normally `http://localhost:5000/api`); `VITE_SUPABASE_URL` and the browser-safe anonymous key must match that test environment. Restart Vite after environment changes. No backend schema, API, authorization or production deployment configuration was changed by the experiment.

If both frontends use one development backend/database, record changes in one version will be visible in the other. Compare read-only views under the same user/role/business/filter state first; use separate test businesses or a disposable database for write workflows. Ports isolate frontend localStorage, so each origin must sign in independently. Cookies on the same hostname are **not** isolated by port; use separate browser profiles or configured development hostnames if the backend also sets shared cookies. Check its CORS origin allowlist for both exact frontend origins.

Allow the exact authentication callbacks for the origins you use, e.g. `http://127.0.0.1:5173/auth/callback` and `http://127.0.0.1:5174/auth/callback` (or matching `localhost` URLs). Hostname spelling matters. Verify Google sign-in, invitations, email verification and recovery against those configured callbacks. This task did not alter Supabase account settings or third-party redirects.

## Reproduce verification

```powershell
node node_modules/vitest/vitest.mjs run --maxWorkers=4
npm.cmd run test:legacy
npm.cmd run test:types
npm.cmd run build

# Existing Oxlint configuration; no dependency/lockfile change required:
npm.cmd exec --yes --package oxlint -- oxlint -c .oxlintrc.json src
```

For browser fixture screenshots, keep both servers running, make Playwright available through an installed module directory, and run from the experiment:

```powershell
$env:PLAYWRIGHT_MODULE = 'C:\path\to\node_modules\playwright'
node scripts/ui-redesign-browser.cjs
```

This script only accepts its hardcoded local origins. It uses fake session values in a fresh browser context, intercepts all API reads, blocks writes/external application services/WebSockets, and captures the actual rendered components. Public Google font assets are allowed for both versions; their actual availability is recorded in the results. Fixtures never enter the production bundle or application source. Dashboard financial values reuse the existing dashboard test scenario; filenames include `fixture`. The script writes `BROWSER_RESULTS.json` and before/after screenshots. These are visual/regression evidence under fixture conditions, not proof of live authentication or backend transaction parity. `BROWSER_OFFLINE_RESULTS.json` preserves the initial run with public fonts blocked as well.

No merge or remote push is required to compare the designs. Keep the experiment isolated until live role/workflow acceptance is complete.
