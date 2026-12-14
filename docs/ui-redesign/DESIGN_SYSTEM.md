# ABC Business Copilot design system

This experiment uses the existing React/TypeScript, Tailwind, Lucide and native dialog stack. The source of presentation tokens is `src/styles/enterprise.css`; reusable primitives remain in `src/components/ui`. `workspace-navigation.ts` defines actual module routes and their permission predicates. No API, database, authentication provider or application route was replaced.

## Identity and tokens

| Purpose | Token | Value |
|---|---|---|
| Primary action / global header | `--erp-primary` | `#714B67` |
| Primary hover | `--erp-primary-hover` | `#593952` |
| Selected surface | `--erp-primary-soft` | `#F3EDF1` |
| Financial emphasis | `--erp-accent` | `#017E84` |
| App / surface | `--erp-bg`, `--erp-surface` | `#F6F7F9`, white |
| Border / control boundary | `--erp-border`, `--erp-border-strong` | `#E2E5E9`, `#B7BEC8` |
| Text / secondary text | `--erp-ink`, `--erp-muted` | `#212529`, `#5C6877` |
| Success | `--erp-success`, `--erp-success-soft` | `#166B45`, `#EDF7F0` |
| Warning | `--erp-warning`, `--erp-warning-soft` | `#8B5C15`, `#FFF7E8` |
| Error | `--erp-error`, `--erp-error-soft` | `#B42332`, `#FFF0F1` |
| Information | `--erp-info` | `#2458A6` |
| Radius / control / row | `--erp-radius`, `--erp-control`, `--erp-row` | 6px / 38px / 46px |
| Header stacking | `--erp-header-z` | 40; modal uses native top layer |
| Focus | `--erp-focus` | Primary translucent ring plus solid keyboard outline |

Spacing tokens use 4, 8, 12, 16, 24 and 32px. Dashboard and module layouts use these values. Existing legacy component spacing is retained where changing it would affect complex transaction workflows. Shadows are reserved for menus/dialogs and the contextual assistant. Financial values use tabular numerals; VND and dashboard counts retain `Intl` formatting in `vi-VN`.

Typography uses Inter when installed, falling back to Segoe UI and Arial, so Vietnamese renders without a new font service. Body is 14px; secondary labels are 12–13px; page titles are 26px (24px on mobile); section titles 16px. `@theme` aligns the existing Tailwind font and brand tokens. Legacy semantic aliases (`--ink`, `--line`, `--violet`, etc.) point to the new tokens. Existing status palettes remain distinct from brand accents.

## Components and navigation

- **WorkspaceHeader:** shared global header, current module, actual business name, existing notifications, and native account disclosure. Account controls retain the central `useAuth().logout` path. No unsupported business switcher or notification count was invented.
- **Module launcher:** native `Modal` with searchable, permission-filtered applications; selecting a module opens its first accessible route. Searching also exposes matching subroutes. Escape closes the native dialog and returns focus; the search input receives autofocus. Accounts without an active business and with platform-admin role see only their granted platform modules.
- **Contextual navigation:** module links are horizontally scrollable, with `aria-current` supplied by NavLink. Longest-route matching identifies create/detail screens. Existing redirects remain in the router. Inventory lot/shelf/scrap visibility matches the backend's `inventory.lot.read`; purchasing requires both inventory and finance reads.
- **PageHeader:** consistent compact title, descriptive context and optional action area. Existing specialized record headers are retained.
- **Button / Input / Card / Modal:** original props and behavioral contracts; modest radius, compact desktop height, clear focus, restrained boundaries, no decorative card shadow. Modal remains native dialog, including its existing submission/close-disabled behavior.
- **CatalogHeader:** compatibility adapter for existing catalog, inventory, sales and purchasing pages. It renders the same WorkspaceHeader and preserves keyword/onSearch/bank-settings callbacks. Product search lives in the list control panel; other modules retain contextual header search where it is needed.
- **Catalog icons:** local Lucide SVGs replace the product Icon component's remote Material font dependency. Existing icon names remain compatible. Decorative SVGs are hidden from assistive technology; actionable buttons retain text, labels or titles.

## Working surfaces

The dashboard is a period-aware financial strip, sales table, financial detail, operational queues and a clearly named AI panel. No synthetic time series or growth rates were added. Metrics come directly from `OwnerDashboardData`; cash/debt/stock/tasks are labeled as current state. Refresh failures leave a visible warning alongside the last successfully loaded data. No data is shown as fabricated zero metrics when the owner response is unavailable.

Products default to the existing table, retaining the existing card view, row actions, barcode printing/scanning, Excel workflows, variant details, editing and safe deletion. Search/category/status queries and counts belong to the server, without filtering one fetched page again. Session filter state is scoped to user and business, restores on return, validates malformed storage, and remounts when business/user context changes. No unsupported sorting, bulk operation or fictitious dataset-wide control was added.

Product creation retains the existing four-step record workflow, automatic draft storage, validation, conversions, image upload and API calls. Draft reset and explicit cancellation require confirmation. Mobile prioritizes fields before photos, stacks field groups, and gives Save/Cancel/Continue a readable two-row action bar. Existing technical option values (including unit strings) are preserved to avoid changing payloads.

Other modules inherit the shared header, tokens, typography, table, form and modal presentation. Their specialized workflows, charts, evidence, submission logic and native export/print paths stay in place. This is deliberately an incremental compatibility layer over the legacy CSS, not a replacement for every module's local component implementation.

## Responsive and accessible behavior

The existing Tailwind breakpoint definitions remain authoritative for utility classes; the enterprise compatibility layer responds at 1920, 1280, 1024, 767 and 425px. Browser verification targets 1920, 1440, 1280, 768 and 390px. Desktop uses compact controls; mobile interactive controls reach 44px minimum height, navigation scrolls independently, and wide product tables scroll within a labeled keyboard-focusable region. Forms stack rather than squeezing desktop columns.

Keyboard focus is visible, the shell supplies a skip link, selected dashboard views/periods use `aria-pressed`, product filters have accessible labels, account menus support Escape and outside dismissal, and reduced motion is respected. Semantic statuses include text rather than relying on color. Native dialog focus is verified in Chrome; jsdom's test shim verifies component visibility only.

This targets practical WCAG 2.2 AA improvements. It is not a conformance certification: legacy custom overlays, all-role screen-reader testing, complete contrast measurement and live assistive-technology testing remain follow-up work. See the comparison report for observed evidence and remaining limits.
