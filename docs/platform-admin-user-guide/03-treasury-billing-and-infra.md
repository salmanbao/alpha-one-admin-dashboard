# Chapter 3 — Treasury, Billing, Payouts & Trading Infra

> **Sidebar Groups:** **Group 4: Treasury, Billing & Payouts** (26 views) · **Group 5: Trading Infra & Releases** (20 views) · **Detail Views** (`invoice-detail`, `payout-detail`)
> **Back to Master Index:** [README.md](./README.md)

---

## Part A — Group 4: Treasury, Billing & Payouts (26 views + 2 detail views)

### `plans` — Plans & Subscriptions
- **URL:** `/?view=plans` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Purpose:** Defines PFaaS SaaS tiers, seat/account quotas, included modules, and add-on entitlements.

![Plans & Subscriptions](./screenshots/04-treasury-billing-payouts/plans.png)

### `plan-transition` — Plan Transition
- **URL:** `/?view=plan-transition` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Purpose:** Mid-cycle upgrade/downgrade workflow with interactive proration simulator, overage preview, and 2FA approval.

![Plan Transition](./screenshots/04-treasury-billing-payouts/plan-transition.png)

### `platform-billing` — Billing & Invoices
- **URL:** `/?view=platform-billing` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Purpose:** Fleet invoice directory, payment statuses, dunning state, and drill-down into `invoice-detail`.

![Billing & Invoices](./screenshots/04-treasury-billing-payouts/platform-billing.png)

### `invoice-detail` — Invoice Detail (Hidden Parameterized View)
- **URL:** `/?view=invoice-detail&id=inv-1` · **RBAC:** `"platform.billing.manage"`
- **Purpose:** Line-item invoice view with the **Dunning & Dispute Resolution Drawer** (pause suspension, issue partial SLA credit, mark settled).

![Invoice Detail](./screenshots/08-detail-and-aliases/invoice-detail.png)

### `dunning-collections` *(new)* — Dunning, Collections & Soft-Locks
- **URL:** `/?view=dunning-collections` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Actions:** `Grant Grace Period`
- **Purpose:** Manages Day 1/3/7/14 retry schedules across past-due tenant invoices, toggles non-destructive checkout soft-locks, and dispatches 1-click payment links.

![Dunning, Collections & Soft-Locks](./screenshots/04-treasury-billing-payouts/dunning-collections.png)

### `rev-share-margin` *(new)* — GMV Rev-Share, Pass-Through COGS & Tenant Margin
- **URL:** `/?view=rev-share-margin` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Store:** Store-backed (`localStorage`/store)
- **Purpose:** Tracks hybrid PFaaS unit economics per tenant — Base SaaS + GMV revenue share minus pass-through Sumsub KYC, CME exchange seats, bridge hosting, and AI inference costs.

![Rev-Share & Tenant Margin](./screenshots/04-treasury-billing-payouts/rev-share-margin.png)

### `fleet-vamp-reserves` *(new)* — Fleet Chargeback (VAMP/ECP) & Rolling Reserve Console
- **URL:** `/?view=fleet-vamp-reserves` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Actions:** `Export VAMP CSV`
- **Purpose:** Monitors cross-tenant Visa VAMP (0.90% combined ceiling) and Mastercard ECP thresholds, enforces automated 0.80% card-checkout throttling, and manages 90-day tenant rolling security reserves.

![Fleet VAMP & Reserves](./screenshots/04-treasury-billing-payouts/fleet-vamp-reserves.png)

### `vendor-payables` *(new)* — Wholesale Vendor Payables (AP) & COGS Reconciliation
- **URL:** `/?view=vendor-payables` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Actions:** `Export AP Ledger CSV`
- **Purpose:** Reconciles outbound wholesale invoices from Sumsub, MetaQuotes/TradeLocker, Riseworks, Postmark, and AWS against metered tenant pass-through billing.

![Vendor Payables (AP)](./screenshots/04-treasury-billing-payouts/vendor-payables.png)

### `platform-financials` — Platform Financials
- **URL:** `/?view=platform-financials` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Purpose:** Executive P&L view covering MRR, ARR, churn, expansion revenue, and gross margin.

![Platform Financials](./screenshots/04-treasury-billing-payouts/platform-financials.png)

### `platform-transactions` — Platform Transactions
- **URL:** `/?view=platform-transactions` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Purpose:** Cross-tenant transaction ledger across subscriptions, add-ons, credits, and refunds.

![Platform Transactions](./screenshots/04-treasury-billing-payouts/platform-transactions.png)

### `payout-operations` — Payout Operations Console
- **URL:** `/?view=payout-operations` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Global payout liability oversight and audited operational interventions across all prop firms.

![Payout Operations Console](./screenshots/04-treasury-billing-payouts/payout-operations.png)

### `payout-detail` — Payout Detail (Hidden Parameterized View)
- **URL:** `/?view=payout-detail&payoutId=pay-tenant-alpha-1` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Full lifecycle record for a single payout (`WD-10001`), rail metadata, compliance history, and settlement audit.

![Payout Detail](./screenshots/08-detail-and-aliases/payout-detail.png)

### `payout-statistics` — Payout Statistics
- **URL:** `/?view=payout-statistics` · **RBAC:** `["payout.read", "payout.*", "platform.billing.*"]`
- **Data:** Refactored to read reactive `usePayouts()` (`PlatformPayout`) & `useTenants()`, including `on-hold`, `failed`, and `cancelled` states.

![Payout Statistics](./screenshots/04-treasury-billing-payouts/payout-statistics.png)

### `payout-ledger` — Payout Money-Movement Ledger
- **URL:** `/?view=payout-ledger` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Append-only settlement ledger documenting every disbursement, reversal, and fee debit.

![Payout Ledger](./screenshots/04-treasury-billing-payouts/payout-ledger.png)

### `payout-exceptions` — Payout Exception Console
- **URL:** `/?view=payout-exceptions` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Triage board for failed and stuck payouts with provider reason codes and retry controls.

![Payout Exceptions](./screenshots/04-treasury-billing-payouts/payout-exceptions.png)

### `payout-compliance-hold` — Payout Compliance Hold Queue
- **URL:** `/?view=payout-compliance-hold` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Houses the unified **Compliance Hold Case Drawer** (Hold → Request Docs → Preview Proof → Release/Reject).

![Payout Compliance Holds](./screenshots/04-treasury-billing-payouts/payout-compliance-hold.png)

### `payout-anomaly` — Payout Anomaly Review Board
- **URL:** `/?view=payout-anomaly` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Flags unusual payout velocity, split changes, and high-ratio withdrawal spikes.

![Payout Anomaly Review Board](./screenshots/04-treasury-billing-payouts/payout-anomaly.png)

### `payout-profit-split` — Profit-Split Governance
- **URL:** `/?view=payout-profit-split` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Reviews and governs trader/firm profit-split tiers across tenants.

![Profit-Split Governance](./screenshots/04-treasury-billing-payouts/payout-profit-split.png)

### `payout-currency-exposure` — Payout Currency Exposure
- **URL:** `/?view=payout-currency-exposure` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Native per-currency payout liability totals without silent FX conversion.

![Payout Currency Exposure](./screenshots/04-treasury-billing-payouts/payout-currency-exposure.png)

### `payout-stage-composition` — Payout Stage Composition
- **URL:** `/?view=payout-stage-composition` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Request-vs-execution breakdown across requested, review, approved, processing, and paid stages.

![Payout Stage Composition](./screenshots/04-treasury-billing-payouts/payout-stage-composition.png)

### `payout-provider-health` — Payout Provider Health Board
- **URL:** `/?view=payout-provider-health` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Live rail health matrix across Rise, Wise, Bank Wire, and crypto settlement providers.

![Payout Provider Health Board](./screenshots/04-treasury-billing-payouts/payout-provider-health.png)

### `payout-policy` — Payout Policy Console
- **URL:** `/?view=payout-policy` · **RBAC:** `["payout.read", "payout.*", "payout.policy"]`
- **Purpose:** Configures global SLAs, payout caps, velocity rules, and manual-review thresholds.

![Payout Policy Console](./screenshots/04-treasury-billing-payouts/payout-policy.png)

### `crypto-treasury-monitor` *(new)* — Multi-Chain Crypto Treasury & MPC Custody Monitor
- **URL:** `/?view=crypto-treasury-monitor` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Purpose:** Real-time stablecoin hot/cold vault balances across Fireblocks & BitGo for Crypto prop firm payouts on ARB, TRC20, SOL, BASE, and ERC20.

![Crypto Treasury Monitor](./screenshots/04-treasury-billing-payouts/crypto-treasury-monitor.png)

### `trader-disputes` — Trader Disputes
- **URL:** `/?view=trader-disputes` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Escalated trader payout disputes and chargeback resolution tracking.

![Trader Disputes](./screenshots/04-treasury-billing-payouts/trader-disputes.png)

### `time-to-first-payout` — Time-to-First-Payout
- **URL:** `/?view=time-to-first-payout` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** SLA latency distribution from trader funding to first approved payout.

![Time-to-First-Payout](./screenshots/04-treasury-billing-payouts/time-to-first-payout.png)

### `tax-currency` — Tax & Currency
- **URL:** `/?view=tax-currency` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Purpose:** VAT/GST rules, regional tax exemptions, invoice currencies, and rounding policies.

![Tax & Currency](./screenshots/04-treasury-billing-payouts/tax-currency.png)

### `churn-prevention` — Churn Prevention
- **URL:** `/?view=churn-prevention` · **RBAC:** `["platform.billing.manage", "platform.billing.*"]`
- **Purpose:** Identifies at-risk tenants using declining sales velocity, open support escalations, and overdue invoices.

![Churn Prevention](./screenshots/04-treasury-billing-payouts/churn-prevention.png)

### `send-billing` — Send-Based Usage Billing Rollup
- **URL:** `/?view=send-billing` · **RBAC:** `["platform.developer.manage", "platform.billing.manage"]`
- **Tabs:** `Per-tenant rollup`, `Invoice lines`, `Plan-tier thresholds`, `Anomaly flags (2)`
- **Purpose:** Meters outbound email/SMS/push usage and produces billable overage invoice lines.

![Send-Based Usage Billing](./screenshots/04-treasury-billing-payouts/send-billing.png)

---

## Part B — Group 5: Trading Infra & Releases (20 views)

### `trading-terminal-governance` *(new)* — Web Trading Terminal Governance
- **URL:** `/?view=trading-terminal-governance` · **RBAC:** `"platform.infra.manage"`
- **Tabs:** `Fleet & Firm Provisioning`, `Access Requests (2)`
- **Store:** Store-backed (`localStorage`/store)
- **Purpose:** Enables the built-in Web Trading Terminal per prop firm, provisions 14 granular terminal features, enforces risk ceilings (max lots, close-only guardrails), and reviews access requests.

![Web Trading Terminal Governance](./screenshots/05-trading-infra-releases/trading-terminal-governance.png)

### `broker-servers` — Trading Servers & Liquidity Bridges
- **URL:** `/?view=broker-servers` · **RBAC:** `"platform.infra.manage"`
- **Safety:** **Commit Bridge Failover** is gated by `SensitiveActionDialog` with 2FA OTP and required reason.

![Trading Servers & Bridges](./screenshots/05-trading-infra-releases/broker-servers.png)

### `broker-sharding` *(new)* — Broker Server Licensing & Login-Range Sharding
- **URL:** `/?view=broker-sharding` · **RBAC:** `"platform.infra.manage"`
- **Actions:** `Reserve Range Block`
- **Purpose:** Allocates collision-free MT5/cTrader/TradeLocker/Rithmic login blocks, flags ≥80% exhaustion thresholds, and manages Manager API key rotation.

![Broker Sharding & Ranges](./screenshots/05-trading-infra-releases/broker-sharding.png)

### `tenant-sandbox` *(new)* — Tenant Sandbox & Staging Promotion Manager
- **URL:** `/?view=tenant-sandbox` · **RBAC:** `"platform.infra.manage"`
- **Actions:** `Clone`, `Execute Production Promotion` *(note: four-eyes checkbox is currently UI-only; see README Section 5.2)*
- **Purpose:** Provisions isolated staging mirrors (`sandbox.<tenant>`) to test challenge pricing, risk rules, and templates prior to production promotion.

![Tenant Sandboxes](./screenshots/05-trading-infra-releases/tenant-sandbox.png)

### `release-rings` *(new)* — Tenant UI/API Version Pinning & Canary Rollout Rings
- **URL:** `/?view=release-rings` · **RBAC:** `"platform.infra.manage"`
- **Purpose:** Assigns prop firms to staged rollout cohorts (Canary 5% → Early Adopter 20% → GA → Enterprise LTS Pinned) with automated error-rate promotion gates and rollback.

![Release Rings & Pinning](./screenshots/05-trading-infra-releases/release-rings.png)

### `mobile-releases` *(new)* — White-Label Mobile App Release Pipeline
- **URL:** `/?view=mobile-releases` · **RBAC:** `"platform.infra.manage"`
- **Purpose:** Orchestrates branded iOS App Store & Google Play builds per tenant — Apple Team IDs, bundle signing, APNs/FCM push certificates, and TestFlight/Play Console promotion.

![Mobile App Releases](./screenshots/05-trading-infra-releases/mobile-releases.png)

### `deployments` — Deployments
- **URL:** `/?view=deployments` · **RBAC:** `"platform.infra.manage"`
- **Safety:** Rollback triggers `SensitiveActionDialog` with 2FA and Maker-Checker approval.

![Deployments](./screenshots/05-trading-infra-releases/deployments.png)

### `backups-dr` — Backups & Disaster Recovery
- **URL:** `/?view=backups-dr` · **RBAC:** `"platform.infra.manage"`
- **Safety:** Production cutover PITR restores enforce `SensitiveActionDialog` (`twoOperator`, `confirmPhrase="RESTORE"`, handled in `deployments-store.ts`).

![Backups & DR](./screenshots/05-trading-infra-releases/backups-dr.png)

### `backup-policies` — Backup Policies
- **URL:** `/?view=backup-policies` · **RBAC:** `"platform.infra.manage"`
- **Purpose:** Configures snapshot schedules, retention tiers, cross-region replication, and RPO/RTO targets.

![Backup Policies](./screenshots/05-trading-infra-releases/backup-policies.png)

### `system-health` — System Health
- **URL:** `/?view=system-health` · **RBAC:** `"platform.system-health.read"`
- **Purpose:** Live uptime, latency, and node telemetry across platform microservices.

![System Health](./screenshots/05-trading-infra-releases/system-health.png)

### `sla-monitoring` — SLA Monitoring
- **URL:** `/?view=sla-monitoring` · **RBAC:** `"platform.sla.read"`
- **Purpose:** Tracks SLA attainment targets, downtime budgets, and credit eligibility.

![SLA Monitoring](./screenshots/05-trading-infra-releases/sla-monitoring.png)

### `cross-tenant-queues` — Cross-Tenant Queues
- **URL:** `/?view=cross-tenant-queues` · **RBAC:** `"platform.queues.read"`
- **Purpose:** Operational backlog monitor across payouts, KYC, breaches, and support queues fleet-wide.

![Cross-Tenant Queues](./screenshots/05-trading-infra-releases/cross-tenant-queues.png)

### `bridge-sync-log` — Bridge Sync Log
- **URL:** `/?view=bridge-sync-log` · **RBAC:** `"platform.infra.manage"`
- **Purpose:** Event log and retry actions for MT5/cTrader/DXTrade/TradeLocker bridge sync jobs.

![Bridge Sync Log](./screenshots/05-trading-infra-releases/bridge-sync-log.png)

### `bridge-cluster-telemetry` *(new)* — Multi-Bridge Cluster Health & Seat Metering
- **URL:** `/?view=bridge-cluster-telemetry` · **RBAC:** `"platform.infra.manage"`
- **Purpose:** Live visibility into MT4/MT5 Manager connection pools, cTrader Open API rate limits, TradeLocker webhook lag, and Match-Trader / DXTrade seat utilization.

![Bridge Cluster Telemetry](./screenshots/05-trading-infra-releases/bridge-cluster-telemetry.png)

### `exchange-data-metering` *(new)* — Futures Exchange Data Vendor Metering
- **URL:** `/?view=exchange-data-metering` · **RBAC:** `"platform.infra.manage"`
- **Actions:** `Export Vendor Ledger`
- **Purpose:** Sub-vendor monthly seat metering and pass-through fee billing across Rithmic, Tradovate, CQG, and ProjectX for CME Group bundles.

![Exchange Data Metering](./screenshots/05-trading-infra-releases/exchange-data-metering.png)

### `corporate-actions-feed` *(new)* — Equities Corporate Actions & Split/Dividend Feed
- **URL:** `/?view=corporate-actions-feed` · **RBAC:** `"platform.infra.manage"`
- **Actions:** `Publish Feed Event` · **Store:** Store-backed (`localStorage`/store)
- **Purpose:** Publishes global stock splits, cash dividends, ticker migrations, and trading halts to Equities & Options firms and trader portals.

![Corporate Actions Feed](./screenshots/05-trading-infra-releases/corporate-actions-feed.png)

### `clearing-opra-console` *(new)* — Equities Clearing & OPRA Options Licensing Console
- **URL:** `/?view=clearing-opra-console` · **RBAC:** `"platform.infra.manage"`
- **Purpose:** Manages clearing broker routing (DAS Trader, Sterling, IBKR, Alpaca), Polygon/OPRA options feeds, HTB locate inventory pools, and 0DTE liquidation guards.

![Clearing & OPRA Console](./screenshots/05-trading-infra-releases/clearing-opra-console.png)

### `platform-audit` — Platform Audit Log
- **URL:** `/?view=platform-audit` · **RBAC:** `"platform.audit.read"`
- **Purpose:** Infrastructure-facing platform audit stream covering config changes, retries, and admin actions.

![Platform Audit](./screenshots/05-trading-infra-releases/platform-audit.png)

### `usage-metering` — Tenant Usage & Overage
- **URL:** `/?view=usage-metering` · **RBAC:** `"platform.infra.manage"`
- **Purpose:** Tracks active accounts, seats, API calls, and storage against contracted quotas with live search filtering.

![Tenant Usage & Overage](./screenshots/05-trading-infra-releases/usage-metering.png)

### `tenant-api-usage` — Tenant API Usage
- **URL:** `/?view=tenant-api-usage` · **RBAC:** `"platform.infra.manage"`
- **Purpose:** Per-tenant API request volume, error rates, and rate-limit throttle events.

![Tenant API Usage](./screenshots/05-trading-infra-releases/tenant-api-usage.png)
