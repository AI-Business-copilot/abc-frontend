# Before / after: ABC enterprise UI experiment

Follow-up, 2026-12-15: see the [feature parity review](FEATURE_PARITY_REVIEW.md) for the complete source/route/API comparison and updated regression results (648 unit tests, 34 legacy tests).

## Decision

**Partially adopt, subject to development-account acceptance.** Adopt the shared header/launcher, permission-filtered contextual navigation, design tokens, table-first products and responsive form patterns as the direction for further validation. Keep this branch isolated until live workflow acceptance is complete. Automated tests and rendered fixture comparisons are positive evidence; they do not establish production transaction parity or measured user productivity.

The baseline remains `137ffd40071f7b7c4a2e1d8f3c0816a31b2db5bf` on `feature/payment-purchase-workflow`. The experiment is in a separate sibling worktree on `experiment/odoo-inspired-ui`. The original checkout was not switched or edited. No remote publication, merge, backend change, migration, new endpoint or deployment change was performed.

## What changed

| Area / module | Previous structure | Experimental structure / problems addressed | Functional parity and trade-offs |
|---|---|---|---|
| Global workspace / platform admin | All-group sidebar for some modules; unrelated catalog header for others | One plum header, searchable native-dialog module launcher, contextual module links, actual business context and central account controls | Same routes, auth guards and notifications; launcher items are permission-filtered; switching modules now requires opening the launcher instead of scanning a permanent sidebar |
| Dashboard: executive / staff | Greeting card, independent KPI cards, three alert/AI cards, sales ranking beneath them | Compact PageHeader, selected period/view controls, financial strip, sales and financial tables, operational queues, AI panel | Every executive financial/inventory/approval/AI field remains sourced from the existing response; staff view retained; existing unsupported AI shortcut URLs corrected; no invented trends or new calculations |
| Products | Default product cards, duplicated header/page search, server query followed by local filtering of one result page | Default existing table with optional cards, one product control panel, API-owned results/totals, labeled filters, user/business-scoped saved state, local SVG icons | Existing server contract, images, variants, price/cost permission, categories, edits, deletion, barcode and Excel actions remain; no unsupported bulk or sort operation; default view changes to table |
| Product create / attribute / variant / opening stock steps | Four-step wizard with internal schema vocabulary, fixed desktop columns, long action bar | Same four-step flow with readable step labels, shared shell/primitives, fields before photos on mobile, stacked fields and clear action bar; confirmation before discarding/canceling | Same payloads, validation, unit values/conversions, automatic draft storage, image uploads and creation/activation sequence; other wizard steps receive shared visual treatment rather than a rewritten flow |
| Sales / customers / cash shifts / order detail | Separate catalog navigation and local transaction CSS | Shared navigation and semantic brand tokens; existing specialized POS and record header remain; table/form/print presentation aligned | Payment and shift checks, return links, receipt settings, PayOS return handling, money calculations, cash tender/change, printing and reload behavior preserved; record detail captured read-only |
| Purchases / suppliers / receiving / payments | Another catalog navigation variant and independent visual tokens | Shared module header and preserved contextual search, compact form/table primitives, semantic accents | Existing order/detail/editor, supplier products/terms, photos, vouchers, receiving quantities, debt and payment behavior retained; navigation requires inventory plus finance read |
| Inventory / ledgers / shelves / lots | Independent catalog shell and mixed controls | Same header and design tokens, contextual inventory links, harmonized tables, dialogs and actions | FEFO, expiry, audit counting/review/assignment, scrap/dossier workflows, shelves, imports and printing retained; lot/shelf/scrap links follow verified lot-read permission |
| Customer / vendor returns | Shared sidebar shell plus independent return styles | New shared AppLayout header and aligned return/status/form accents | Existing split routes, refund and exchange histories, supplier debt and return calculations retained; route assertions now exercise launcher navigation |
| Promotions | Standalone module inside sidebar shell | Shared header, restrained common panel/form treatment | Existing eligibility, lot options and editor/list behavior retained |
| Business reports | Report page with its own local charts/tables | Shared report module navigation and global typography/surface/control treatment | Same periods, exports, finance/analytics permissions and calculations; no standalone expense module invented |
| AI alerts / forecasts / thresholds | Independent AI page styling within the sidebar shell | Dedicated AI module context; harmonized evidence surfaces, dialogs and semantic brand accents | All evidence, settings, uncertainty, forecast calculations and expired-lot workflows retained |
| AI replenishment | Recommendation cards, cart and review flow | Same specialized flow with shared application shell and aligned accents | Review remains necessary before existing purchase creation; quantities and algorithms unchanged |
| AI sales analysis / scenarios | Independent chart and simulation vocabulary | Report/AI module context, shared typography and compatible module tokens | All existing time filters, product drawer, profit bridge, assumptions, scenario and lot calculations retained |
| AI assistant / contextual widget | Question catalog/history and blue floating widget with separate styling | Dedicated assistant route in launcher, consistent header and plum widget/panel treatment | History, free questions, clarification, evidence, consent, follow-ups, errors and loading retained; no generated answer or automatic transaction added |
| HR / payroll / attendance | All HR screens listed in an oversized global sidebar | Contextual HR navigation, shared surfaces, financial typography and compact common primitives | Personal profile/schedule, employee permissions, camera attendance, policies, templates, salaries and payroll calculations remain; live HR workflows not exercised |
| Business / team / roles / banks / security | Settings dispersed through sidebar groups | Business module plus a consistent account disclosure menu | Actual business context preserved; no fictional workspace selector; owner-only bank access, invitations, role controls and security handlers retained |
| Auth / onboarding / public | Decorative HUD and marketing claims in auth shell | Calm shared auth layout using existing fields, handlers, support links and primary actions; onboarding inherits primitives | Supabase flow, callback, verification, password recovery and validation unchanged; public marketing page remains a separate public experience |

These changes include shared presentation across all discovered web modules. The dashboard and product working surfaces received structural changes; many complex modules intentionally retain their existing specialized component arrangements under the shared shell. This is not a claim that every local component was rebuilt or every workflow visually inspected.

## Visual evidence

Screenshots are actual Chrome captures, not generated mockups. Compare the same role (owner), test business, route, fixture data, filter state and viewport. The baseline product table is explicitly selected for the table comparison; its original default card view is also captured. Login captures show the actual unauthenticated page.

| Screen | Before | After |
|---|---|---|
| Dashboard, 1440px | [Original](screenshots/before/dashboard-fixture-1440.png) | [Experiment](screenshots/after/dashboard-fixture-1440.png) |
| Dashboard, 390px | [Original](screenshots/before/dashboard-fixture-390.png) | [Experiment](screenshots/after/dashboard-fixture-390.png) |
| Products, same table / 1440px | [Original](screenshots/before/products-fixture-1440.png) | [Experiment](screenshots/after/products-fixture-1440.png) |
| Products, 390px | [Original](screenshots/before/products-fixture-390.png) | [Experiment](screenshots/after/products-fixture-390.png) |
| Product form, 1440px | [Original](screenshots/before/product-form-fixture-1440.png) | [Experiment](screenshots/after/product-form-fixture-1440.png) |
| Product form, 390px | [Original](screenshots/before/product-form-fixture-390.png) | [Experiment](screenshots/after/product-form-fixture-390.png) |
| Sales detail, 1440px | [Original](screenshots/before/sale-detail-fixture-1440.png) | [Experiment](screenshots/after/sale-detail-fixture-1440.png) |
| Sales detail, 390px | [Original](screenshots/before/sale-detail-fixture-390.png) | [Experiment](screenshots/after/sale-detail-fixture-390.png) |
| Login, 1440px | [Original](screenshots/before/login-1440.png) | [Experiment](screenshots/after/login-1440.png) |

Additional captures exist at 1920, 1280 and 768px for all four authenticated representative screens. [Launcher](screenshots/after/launcher-fixture-1440.png) shows the shared module switcher. File names containing `fixture` identify isolated test data. No production data was written, and fixtures do not enter application code or the production bundle.

**Asset limitation:** the original Material Symbols font did not load in this environment, even after allowing its public Google font hosts. The browser report records `materialFontAvailable: false`; some baseline catalog icons consequently display fallback text. This affects visual comparison and some baseline overflow findings. Do not treat those captures as proof of how the baseline renders when its remote fonts load normally. The experimental catalog uses bundled Lucide SVGs and does not need that font. The initial fully offline run is retained separately as `BROWSER_OFFLINE_RESULTS.json`.

## Verification results

See [VERIFICATION.md](VERIFICATION.md) for commands and evidence. Summary:

| Check | Baseline | Experiment |
|---|---|---|
| Unit suite, same `--maxWorkers=4` | 74 files / 635 tests passed | 76 files / 647 tests passed |
| Legacy Node suite | 34 passed | 34 passed |
| Test TypeScript | Passed | Passed after correcting new test option types |
| Production build | Passed | Passed; existing large-chunk warning remains |
| Oxlint with existing configuration | 0 errors / 6 warnings | 0 errors / same 6 warnings |
| Representative Chrome layouts | Captured at five widths | All 20 screen/width combinations have no page-level horizontal overflow |
| Launcher keyboard | Baseline has sidebar navigation | Escape closes native dialog and restores trigger focus |
| Live authentication / transactions | Not exercised | Not exercised; requires isolated backend and account |

Two timing-related failures occurred on the first unconstrained baseline unit run. A subsequent baseline run passed all 635 tests, and the final baseline/experiment runs use the same explicit worker setting. Existing jsdom canvas warnings appear in both suites; they did not fail tests. Tests were not removed or weakened: two existing navigation assertions were updated to open/search the launcher, and new tests cover permission filtering, platform isolation, longest-route matching, server-owned product results, malformed saved state and cross-business filter isolation.

## Expert heuristic evaluation

These are provisional reviewer judgments, **not user-testing results**, measured productivity improvements or production acceptance scores. Source inspection and the representative captures support each observation; font and live-access limits reduce confidence, especially outside the four representative screens.

| Criterion | Maximum | Before | After | Supporting observation / caveat |
|---|---:|---:|---:|---|
| Visual consistency | 15 | 8 | 13 | Two shell families and repeated brand literals become one header and semantic tokens; some legacy module colors/layout rules remain |
| Information architecture | 15 | 9 | 13 | All-group sidebar and unrelated catalog tabs become permission-aware modules with contextual links and searchable subroutes; discoverability needs user validation |
| Workflow efficiency | 20 | 12 | 16 | Product state restores on return, duplicate product search removed, work queues link to actual destinations, mobile form actions are usable; no timed task study performed |
| Data readability | 15 | 10 | 13 | Table-first catalog, tabular amounts and clear current/period labels; wide mobile tables still require deliberate scrolling; baseline font failure is not counted as a normal-online defect |
| Responsive design | 10 | 5 | 8 | Five viewport captures and overflow checks support the representative layouts; all other module-specific breakpoints need live acceptance |
| Accessibility | 10 | 6 | 8 | Native launcher, focus return, skip links, labels, selected states and motion reduction; legacy div overlays and full screen-reader/contrast audit remain |
| Brand identity | 5 | 3 | 4 | Consistent ABC wordmark/primary color plus visible AI workspace; public marketing identity remains intentionally separate |
| Maintainability | 10 | 6 | 8 | One permission catalog and header replace duplicate shell code; shared tokens/primitives reduce repeated primary literals; legacy CSS compatibility layer still exists |
| **Total** | **100** | **59** | **83** | Heuristic assessment only; feature/security acceptance gates override this score |

## Remaining limitations and next acceptance steps

- Complete live login/logout, invitation/recovery callback, role and tenant switching checks using an authorized development account. The current business selector is informational because no switch API exists.
- Exercise product create/edit/variants, stock receipt/audit/scrap, POS/PayOS/returns, purchasing/receiving/payment, HR/payroll, report exports and AI conversations against isolated data. Do not use production records for mutation tests.
- Review every module with representative long data and denied roles. Shared shell adoption is broader than the screens directly captured here.
- Audit legacy custom overlays for focus containment, screen-reader semantics, and unsaved changes beyond the automatically saved product draft. Perform complete contrast and assistive-technology testing before claiming WCAG conformance.
- Continue retiring duplicate legacy CSS incrementally; avoid turning the compatibility layer into a second component system. Existing large bundles and six unrelated lint warnings remain follow-up work.
- Restore external reference access if a direct Odoo comparison is required. All four supplied reference URLs were attempted but inaccessible; no claim of having inspected their application screens is made.

Run both versions using [RUN_BOTH_VERSIONS.md](RUN_BOTH_VERSIONS.md). Review the [audit](UI_UX_AUDIT.md), [design system](DESIGN_SYSTEM.md), [changed-file manifest](CHANGED_FILES.md) and [browser results](BROWSER_RESULTS.json). No automatic merge or remote publication should follow from this heuristic assessment.
