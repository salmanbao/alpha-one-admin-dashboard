# Three-Dashboard UX & Workflow Gap Analysis

**Date:** 2026-12-16  
**Audit base:** `2b2d04d` — `feat: complete 4-sprint UX, workflow, and cross-app sync overhaul across all 3 dashboards`  
**Surfaces:** `apps/trader`, `apps/prop-admin`, `apps/platform-admin`  
**Purpose:** identify the user flows and UX work still missing when all three dashboards are run on mock data.

## Executive summary

The latest overhaul materially improves the mock product: the trader lifecycle has coherent stage transitions, Prop Admin's 139 visible product navigation items resolve to store-backed pages, platform-admin has route/view parity, and the major cross-surface queues and governance controls now have stateful implementations. The remaining work is not primarily “add more pages” or “connect a production API.” It is to make the existing mock workflows discoverable, tenant-correct, repeatable, and demonstrably end-to-end.

The highest-impact gaps are:

1. **The default local app ports do not support the advertised three-app demo.** Trader and Prop Admin both declare port `3000`, while the handoff helpers assume Trader is on `3002`; the lifecycle bus only shares data on one origin.
2. **Cross-app events are not tenant-scoped or acknowledged in Prop Admin's Attention Center.** Firm operators can see unrelated events, and handled events remain in the attention list.
3. **The new-tenant flow is not live in an already-open Prop Admin session.** Prop Admin snapshots the shared tenant list at mount and does not subscribe to storage updates.
4. **The applicant KYB form advertises three required documents but enables review with only one.**
5. **The scenario launcher is not a deterministic reset-and-seed system.** Most admin scenarios only change identity and route; the trader persona changes selected fields while retaining other persisted state.
6. **Important surfaces remain hard to discover or misleading.** Prop Admin is at 139/150 navigation leaves, some risk workflows are route-only, and dashboard date-range controls do not consistently control the displayed data.

These are mock-mode workflow/UX issues, not a request to add a backend. The report treats local fixtures, local persistence, and simulated actions as valid for this phase, provided the interface labels them honestly and the state transitions remain coherent.

## Scope and method

- Reviewed current route shells, dashboard landing compositions, cross-app event/state modules, tenant and KYB flows, scenario launchers, and the existing dashboard audit.
- Re-checked the current navigation, storage, and trader lifecycle gates:
  - Prop Admin navigation: **139 product leaves / 150 cap; 0 dead links, 0 unguarded posters, 0 unlabeled posters**.
  - Registry/route parity gate: **PASS** for platform-admin and Prop Admin.
  - Storage census: **PASS**; Prop Admin reset covers 104 demo keys.
  - Trader stage check: **PASS** for browsing → purchase/verification → payout-ready and backward reset cases.
- This is a **static source and workflow audit**, not a rendered-browser visual inspection or a live multi-tab acceptance run. No production API is expected in the current mock-data phase. Findings below are based on current source, not presumed to remain from the older `dashboard-module-ui-audit.md`.

## Flows that are now present

| User journey | Current implementation | Remaining qualification |
|---|---|---|
| Trader challenge purchase → operator purchase/provisioning queue → account activation | Trader store emits lifecycle events; Prop Admin derives its intake queues from the lifecycle log. The trader stage gate confirms the progression and reversal behavior. | Cross-app state requires a shared origin; the default dev-port configuration does not provide one. |
| Trader KYC / payout / account lifecycle → operator decision → trader-facing outcome | The shared lifecycle event vocabulary and trader verdict projection cover the main review loop; payout/KYC decisions are represented as state, not only toast feedback. | Needs an actual same-origin cross-app smoke run and tenant-scoped attention handling. |
| Breach → appeal → operator verdict / reversal | Trader appeal UI and Prop Admin appeals queue/store are present; breach reversal has a lifecycle event. | The checked-in lifecycle script does not exercise the complete browser journey, including stale, rejected, and reopened cases. |
| New firm application → KYB review → tenant record and go-live run | `/apply` supports application submission and tracking; KYB approval can add a tenant, brand it, and start the go-live run. | Document validation is weaker than the stated requirements; the new tenant is not pushed into an already-mounted Prop Admin context. |
| Platform governance / incident → operator and trader notices | Shared governance and global incident/banner stores provide the mock broadcast surfaces. | Broadcast delivery depends on the same-origin demo transport and should be tested through the actual supported launch configuration. |

## Findings

### F-01 — Integrated demo topology is inconsistent

**Priority:** P0 for cross-dashboard demos; individual apps can still be run separately.

The shared lifecycle and governance stores rely on `localStorage`, which is origin-scoped. The lifecycle module explicitly documents that `localhost:3000/3001/3002` do not share storage and that cross-app intake is empty in that setup. However:

- Trader's `dev` script binds to `3000`.
- Prop Admin's `dev` script also binds to `3000`.
- Platform Admin binds to `3001`.
- `cross-app-handoff.ts` assumes Prop Admin is `3000` and Trader is `3002`.
- The Caddy gateway can proxy to a port via `XTransformPort`, but the default URL builders emit direct localhost ports rather than a shared-origin gateway URL.

As a result, there is no consistent default way to run all three apps together and see shared lifecycle events, cross-dashboard mock state, and handoffs. A demo may appear functional within one app while the linked queue in another app remains unchanged.

**Recommendation:** provide one canonical three-app development/demo launcher and align it with the handoff URL builders. Prefer a single-origin gateway configuration for the mock bus, or explicitly support separate origins with a transport other than localStorage. Add a visible “cross-app demo transport connected / unavailable” status instead of silently showing empty queues.

**Evidence:** `apps/trader/package.json`, `apps/prop-admin/package.json`, `apps/platform-admin/package.json`; `packages/platform-core/src/cross-app-handoff.ts:48-85`; `packages/lifecycle/src/lifecycle.ts:27-37,351-372`; `Caddyfile:1-17`.

### F-02 — Prop Admin's cross-app attention feed is global and has no acknowledge/resolve path

**Priority:** P1.

`CrossAppEventRecord` carries an optional `tenantId`, but Prop Admin's Attention Center reads the entire event list and renders its first six events without filtering by the active tenant. It only routes the user to a destination. The component has no acknowledge, dismiss, resolve, or “handled” action. The topbar notification read state is separate, in-memory React state; marking an event read there does not remove it from Attention Center and is lost on reload.

This weakens the central “what needs my attention?” workflow: operators can see another firm's activity, completed work continues to look new, and older events can remain visible until the fixed 40-event retention window evicts them.

**Recommendation:** filter tenant events by the active tenant, with an explicit platform-wide category for truly global notices. Add a persistent demo acknowledgement/resolution state and expose status, age, severity, and destination; keep read state and work-item resolution as distinct concepts.

**Evidence:** `packages/platform-core/src/cross-app-broadcast.ts:346-359,406-429`; `apps/prop-admin/src/components/platform/attention-center.tsx:114-169`; `apps/prop-admin/src/lib/platform/platform-context.tsx:357-368,619-640`.

### F-03 — New KYB-approved tenants do not refresh in an already-open Prop Admin

**Priority:** P1.

KYB approval adds a tenant through platform-admin's `tenant-store`, persisting it under `pfaas:customTenants`. Prop Admin reads that key once when `PlatformProvider` mounts, then writes its in-memory `customTenants` array back to the same key. It has no `storage` listener or merge-on-update behavior for that roster. If Platform Admin approves an applicant while Prop Admin is already open, the operator will not see the new tenant in the tenant switcher until reload; a later Prop Admin write can also overwrite the newer shared roster with its stale in-memory list.

**Recommendation:** make the tenant roster a reactive shared mock store with storage-event synchronization and conflict-safe merge semantics. Add a clear “tenant provisioned—open workspace” next action from the KYB success state and verify that it opens the newly created tenant without requiring a manual refresh.

**Evidence:** `apps/platform-admin/src/modules/super-admin/platform-kyb-status-page.tsx:190-240`; `apps/platform-admin/src/lib/platform/tenant-store.ts:20,40-45,96-120`; `apps/prop-admin/src/lib/platform/platform-context.tsx:327-343,405-407,507-511`.

### F-04 — KYB document requirements and form validation disagree

**Priority:** P1.

The applicant form presents three document requirements (incorporation certificate, director/UBO ID, and AML policy), and the surrounding copy offers an “Attach All Sample Docs” action. But `canAdvanceStep3` checks only `uploadedDocsList.length >= 1`. An applicant can proceed to review and submit with only one document, even though the UI communicates a three-document KYB pack.

Actual binary upload is not expected in mock mode; the gap is the mock workflow accepting a state that the UI says is incomplete.

**Recommendation:** encode required document kinds explicitly and block review until each required kind is present, or revise the copy/model to state which documents are conditional. Show per-document missing/rejected status and keep resubmission focused on the rejected item.

**Evidence:** `apps/platform-admin/src/app/apply/page.tsx:145-160,432-468,1415-1424`.

### F-05 — Scenario presets do not reliably reset and seed a known state

**Priority:** P1 for demos and QA; P2 for ordinary users.

The shared catalog describes scenarios as presets with seeded states. In practice, Prop Admin and Platform Admin scenarios mostly switch user/tenant/view; they do not reset the stores or seed a complete scenario-specific dataset. The “New SaaS Applicant” entry navigates to `/apply` but does not create or load a named application case. Trader scenarios do call `applyTraderDemoPersona`, but that function starts from the persisted trader state and changes selected account/profile fields; for example, an existing Phase-1 account is reused instead of being restored from a pristine fixture. Prior decisions, alerts, and lifecycle events can therefore affect the next run.

**Recommendation:** define scenario fixtures as explicit, idempotent state bundles per surface. Make “launch scenario” seed only the named demo domain (and disclose whether it resets shared state); include a “reset this scenario” action. Keep global “reset all surfaces” separate and confirm its blast radius.

**Evidence:** `packages/platform-core/src/cross-app-broadcast.ts:20-150`; `apps/prop-admin/src/lib/platform/platform-context.tsx:422-444`; `apps/prop-admin/src/components/shell/topbar.tsx:294-309`; `apps/platform-admin/src/components/shell/topbar.tsx:130-174`; `apps/trader/src/components/shell/trader-shell.tsx:459-470`; `apps/trader/src/lib/trader-store.ts:4130-4163`.

### F-06 — Route completeness is better than workflow discoverability

**Priority:** P1.

Prop Admin now passes the nav census with 139 store-backed product leaves, but it is at the 150-leaf cap. Several meaningful risk tasks are deliberately registered as route-only because the cap is reached, including Risk Rule Engine, Appeals Queue, Correlation Clusters, Drawdown Model, and Pre-Trade Restrictions. Some are reachable from contextual links, but they are absent from primary navigation and the census gate checks route parity—not whether a user can discover each workflow from the relevant workspace.

The Trader portal also exposes a broad multi-group navigation, while Platform Admin's module declares many operational surfaces. Adding routes without a task-first map risks making the sidebar an index of features rather than a map of the user's work.

**Recommendation:** do not add more sidebar leaves to solve discovery. Add role-aware work queues, entity workspaces, and contextual links from breach/payout/trader detail; audit every route-only view for at least one obvious inbound path and a breadcrumb/back path. Group low-frequency configuration under progressive disclosure.

**Evidence:** nav census output (139/150, all store-backed); `apps/prop-admin/src/modules/risk/manifest.ts:78-106`; `apps/platform-admin/src/modules/super-admin/super-admin-module.ts`.

### F-07 — Prop Admin overview is not tailored to Finance, Risk, and Marketing jobs

**Priority:** P2.

The overview builds its KPI summary from enabled modules and the current tenant. The role name is displayed, but the summary builder does not receive a role and the Attention Center only switches between trader-personal items and the general operator groups. A Finance Manager, Risk Manager, and Marketing Manager therefore do not get an explicitly prioritized operating center for their own queues and decisions.

**Recommendation:** keep one shared dashboard shell, but define compact role-specific priorities: finance (payout exceptions/reconciliation), risk (near-breach accounts/appeals), marketing (campaign health/conversion). Each should retain a common attention strip and link to a full workspace; avoid duplicating entire dashboards.

**Evidence:** `apps/prop-admin/src/modules/overview/overview-page.tsx:45-80,435-441`; `apps/prop-admin/src/components/platform/attention-center.tsx:114-131`.

### F-08 — Dashboard time-range controls can imply filtering they do not perform

**Priority:** P2.

Platform Admin's overview range control updated the URL and called `data.retry()`, but the MRR series was a fixed fixture (`JUN 24` through `MAY 25`) and the KPI delta values were constants whose labels changed with the selected range. As of 2026-12-17, that misleading selector and the fabricated deltas have been removed; the page identifies its aggregates as a current snapshot and keeps the MRR fixture labeled as demo data. In Prop Admin, the range is passed to the summary KPI builder, but the page also describes it as dashboard-wide while recent payout/risk widgets and the dashboard grid do not receive that range.

**Recommendation:** either derive each time-sensitive visualization and comparison from the selected range or scope the control and label to the exact widgets it changes. Persist and restore the chosen range from the URL; label fixed historical fixtures as illustrative demo data.

**Evidence:** `apps/platform-admin/src/modules/super-admin/super-overview.tsx:69-78,117-130,393-441,589-593`; `apps/prop-admin/src/modules/overview/overview-page.tsx:52-80,188-196,435-441`.

### F-09 — Cross-dashboard browser acceptance coverage is still missing

**Priority:** P1 before treating the three dashboards as a coherent demo.

The current checked-in gates validate navigation/route parity, storage-key hygiene, and trader lifecycle calculations. The app test inventory is predominantly store/helper/unit tests; no checked-in browser E2E suite was found for the complete multi-surface journeys. These gates cannot catch the origin/port mismatch, stale tenant roster, wrong-tenant attention events, or visual handoff problems.

**Recommendation:** add a small acceptance suite for the supported demo topology, not a page-by-page test explosion. Cover application → KYB → tenant workspace; challenge purchase → provisioning → trader account; payout request → decision → trader status; breach → appeal → reversal; and global incident → Prop Admin/Trader banner → resolution. Include both clean-state and repeat-run cases.

**Evidence:** `scripts/nav-census.ts`, `scripts/storage-census.ts`, `scripts/trader-stage-check.ts`; app-level tests are store/helper focused, e.g. `apps/platform-admin/src/lib/platform-kyb-status-store.test.ts`, `apps/prop-admin/tests/demo-persistence.test.ts`, and `apps/trader/src/lib/trader-flow-helpers.test.ts`.

## Recommendations by order

| Order | Work | Acceptance outcome |
|---|---|---|
| **P0** | Align all three app ports and cross-app URL generation; define one supported launch path for the same-origin mock bus. | All three apps open together; a trader action appears in the correct Prop Admin queue without manual data copying. |
| **P1** | Tenant-scope and acknowledge cross-app Attention Center items. | An operator sees only their tenant's actionable events; handled events stop appearing as unhandled. |
| **P1** | Synchronize newly provisioned tenant records into mounted Prop Admin sessions without stale overwrite. | KYB approval immediately enables the new tenant workspace in another open tab. |
| **P1** | Align KYB requirements and validation. | Review/submit cannot proceed with required documents missing; rejected document resubmission returns to the correct queue state. |
| **P1** | Make scenario presets deterministic and repeatable. | Running the same preset twice yields the same intended state and does not inherit unrelated prior decisions. |
| **P1** | Add a compact multi-dashboard browser acceptance suite. | The five end-to-end journeys above pass on the documented demo launcher. |
| **P2** | Improve role-based attention and route-only workflow discovery without adding more nav breadth. | Each operator persona sees its highest-value queue and can reach advanced work from the relevant entity workspace. |
| **P2** | Make date-range behavior honest and consistent. | Every range label applies only to data that actually changes with that range. |

## Suggested mock-data acceptance scenarios

1. **New firm:** incomplete application → missing-document validation → complete submission → request-more-documents → resubmit → approve → tenant appears in Prop Admin → go-live checklist.
2. **Trader purchase:** checkout success → purchase queue → provisioning failure → retry → credentials delivered → account visible to trader.
3. **Payout:** funded trader requests payout → operator reviews risk/compliance → approve and reject branches → trader sees the matching state and explanation.
4. **Risk/appeal:** near-limit warning → breach with explanation → appeal submitted → accepted and breach reversed, plus rejected appeal branch.
5. **Platform incident:** publish targeted incident → verify correct Prop Admin/Trader audience → dismiss informational notice or resolve incident → ensure stale attention item is cleared.
6. **Repeatability and tenancy:** run each scenario twice, switch tenants while events exist, reset one scenario, and reset all demo state; verify no cross-tenant leakage or stale state.

## Final assessment

All three dashboards now have substantial mock-data workflow coverage, and the latest structural gates confirm that route declarations and seeded-state utilities are in better shape than the previous audit recorded. The next iteration should prioritize integrated runtime behavior and task discovery—not more page count. In mock mode, “complete” should mean a deterministic state transition, a clear explanation, the correct tenant/persona context, a next action, and a recoverable/resettable outcome across the surfaces that participate in the workflow.
