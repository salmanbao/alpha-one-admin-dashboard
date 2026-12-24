# Chapter 2 — Fleet Risk & Compliance

> **Sidebar Group:** **Group 3: Fleet Risk & Compliance** (21 views)
> **Back to Master Index:** [README.md](./README.md)

---

### `systemic-symbol-radar` *(new)* — Cross-Tenant Systemic Symbol & Toxic-Flow Radar
- **URL:** `/?view=systemic-symbol-radar` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Actions:** `Export Exposure CSV`
- **Purpose:** Monitors real-time net directional concentration across every prop firm ahead of CPI/NFP catalysts, plus sub-500ms cross-tenant syndicate detection.

![Systemic Symbol Radar](./screenshots/03-fleet-risk-compliance/systemic-symbol-radar.png)

### `fleet-risk-exposure` — Fleet Risk & Funded Capital
- **URL:** `/?view=fleet-risk-exposure` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.operations.read"]`
- **Safety:** **Halt New Evaluations** is gated by `SensitiveActionDialog` with 2FA OTP and required reason.
- **Purpose:** Aggregates fleet funded capital, floating P&L, capital utilization %, leverage caps, and breach velocity across all prop firms.

![Fleet Risk & Funded Capital](./screenshots/03-fleet-risk-compliance/fleet-risk-exposure.png)

### `fraud-consortium` *(new)* — Cross-Tenant Fraud & Abuse Consortium
- **URL:** `/?view=fraud-consortium` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Store:** Persisted store (`localStorage`/store)
- **Purpose:** Privacy-preserving salted SHA-256 hash intelligence network protecting opted-in prop firms from friendly-fraud rings, KYC forgers, and cross-firm arbitrage clusters — zero raw PII stored.

![Fraud Consortium Shield](./screenshots/03-fleet-risk-compliance/fraud-consortium.png)

### `abuse-signals` — Cross-Tenant Abuse Signals
- **URL:** `/?view=abuse-signals` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Purpose:** Surfaces cross-firm alerts for copy-trading rings, latency arbitrage, IP/device clustering, and policy violations (e.g. `AB-131` blocking View-As on `tenant-gamma`).

![Abuse Signals](./screenshots/03-fleet-risk-compliance/abuse-signals.png)

### `global-market-calendar` *(new)* — Global Market Hours, Holiday & Symbol-Halt Broadcaster
- **URL:** `/?view=global-market-calendar` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Actions:** `Publish & Broadcast`
- **Purpose:** Authoritative fleet calendar for CME/FX/Indices/Crypto holidays, early closes, DST rollovers, news embargo windows, and 1-click emergency symbol halts synced across Prop Admin and Trader portals.

![Global Market Calendar](./screenshots/03-fleet-risk-compliance/global-market-calendar.png)

### `jurisdiction-matrix` *(new)* — Global Regulatory & Jurisdiction Geo-Fence Matrix
- **URL:** `/?view=jurisdiction-matrix` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Actions:** `Publish Policy Version`
- **Purpose:** Platform-wide legality matrix across CFD, Futures, Equities & Options, and Crypto per jurisdiction with non-overridable checkout enforcement.

![Jurisdiction Geo-Fence Matrix](./screenshots/03-fleet-risk-compliance/jurisdiction-matrix.png)

### `exchange-data-compliance` *(new)* — Futures Exchange (CME) Redistribution Audit Console
- **URL:** `/?view=exchange-data-compliance` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Actions:** `Export Monthly CME CSV`
- **Purpose:** Aggregates Non-Professional vs. Professional market-data attestations across CME, CBOT, NYMEX, and COMEX via Rithmic, Tradovate, and CQG.

![CME Exchange Redistribution Audits](./screenshots/03-fleet-risk-compliance/exchange-data-compliance.png)

### `dsar-legal-hold` *(new)* — Cross-Tenant DSAR & Legal Hold Orchestrator
- **URL:** `/?view=dsar-legal-hold` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Actions:** `Log Request` (also checks `can(["*", "platform.security.manage", "platform.audit.*"], user)` in-page)
- **Purpose:** Executes GDPR/CCPA access and deletion workflows across Trader Portal, Prop Admin, Postgres, S3 backups, Sumsub, and Klaviyo while protecting mandatory 7-year AML/tax legal holds.

![DSAR & Legal Hold Orchestrator](./screenshots/03-fleet-risk-compliance/dsar-legal-hold.png)

### `compliance-reports` — Compliance Reports
- **URL:** `/?view=compliance-reports` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Purpose:** Generates exportable compliance packets covering AML, KYC, data access, and regulatory controls.

![Compliance Reports](./screenshots/03-fleet-risk-compliance/compliance-reports.png)

### `auditor-evidence-pack` — Auditor Evidence Pack
- **URL:** `/?view=auditor-evidence-pack` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Filtered export bundling payout records, decision notes, approvals, and ledger hashes for external auditors.

![Auditor Evidence Pack](./screenshots/03-fleet-risk-compliance/auditor-evidence-pack.png)

### `audit-log` — Platform Audit Log
- **URL:** `/?view=audit-log` · **RBAC:** `"platform.audit.read"`
- **Purpose:** Searchable, append-only cross-tenant audit trail covering operator actions, 2FA events, approvals, and security alerts.

![Platform Audit Log](./screenshots/03-fleet-risk-compliance/audit-log.png)

### `crypto-kyt-governance` *(new)* — Crypto KYT Screening & Sanctions Governance
- **URL:** `/?view=crypto-kyt-governance` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Store:** Store-backed (`localStorage`/store)
- **Purpose:** Configures Chainalysis & TRM Labs KYT risk thresholds, mandatory new-address cooldown windows, and cross-tenant wallet quarantine enforcement.

![Crypto KYT Governance](./screenshots/03-fleet-risk-compliance/crypto-kyt-governance.png)

### `residency-report` — Data Residency
- **URL:** `/?view=residency-report` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Purpose:** Maps tenant storage regions (`us-east-1`, `eu-west-1`, `ap-southeast-1`) against regional data-residency requirements.

![Data Residency](./screenshots/03-fleet-risk-compliance/residency-report.png)

### `global-consent-ledger` — Global Consent & Suppression Ledger
- **URL:** `/?view=global-consent-ledger` · **RBAC:** `["platform.marketing.manage", "platform.marketing.read"]`
- **Purpose:** Fleet-wide opt-out, unsubscribe, and regulatory suppression registry across email/SMS/push channels.

![Global Consent & Suppression Ledger](./screenshots/03-fleet-risk-compliance/global-consent-ledger.png)

### `cross-tenant-archive` — Cross-Tenant Message Archive (e-Discovery)
- **URL:** `/?view=cross-tenant-archive` · **RBAC:** `["platform.archive.read", "platform.marketing.manage"]`
- **Purpose:** e-Discovery search and sealed case bundle exports across tenant outbound messaging history.

![Cross-Tenant Message Archive](./screenshots/03-fleet-risk-compliance/cross-tenant-archive.png)

### `security-overview` — Security Overview
- **URL:** `/?view=security-overview` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Purpose:** Platform security posture summarizing MFA adoption, active sessions, anomaly events, and key rotation status.

![Security Overview](./screenshots/03-fleet-risk-compliance/security-overview.png)

### `tenant-view-as` — Tenant View-As
- **URL:** `/?view=tenant-view-as&tenant=tenant-alpha` · **RBAC:** `"platform.tenants.impersonate"`
- **Safety:** Requires target user selection, support reason, and 2FA OTP to open a 15-minute read-only session (`tenant-gamma` blocked by policy `AB-131`).

![Tenant View-As](./screenshots/03-fleet-risk-compliance/tenant-view-as.png)

### `impersonation-audit` — Impersonation Audit Trail
- **URL:** `/?view=impersonation-audit` · **RBAC:** `["platform.audit.read", "platform.audit.*"]`
- **Purpose:** Immutable log of every View-As impersonation session, actor, target tenant, reason, and duration.

![Impersonation Audit Trail](./screenshots/03-fleet-risk-compliance/impersonation-audit.png)

### `tenant-sessions` — Tenant Sessions
- **URL:** `/?view=tenant-sessions` · **RBAC:** `["platform.security.manage", "platform.audit.read", "platform.config.manage"]`
- **Safety:** Force-revoke requires 2FA confirmation.

![Tenant Sessions](./screenshots/03-fleet-risk-compliance/tenant-sessions.png)

### `my-sessions` — My Sessions
- **URL:** `/?view=my-sessions` · **RBAC:** Open (authenticated)
- **Safety:** Revoking active operator sessions triggers 2FA verification.

![My Sessions](./screenshots/03-fleet-risk-compliance/my-sessions.png)

### `profile` — My Profile
- **URL:** `/?view=profile` · **RBAC:** Open (authenticated)
- **Purpose:** Operator account summary, MFA enrollment state, locale preferences, and notification settings.

![My Profile](./screenshots/03-fleet-risk-compliance/profile.png)
