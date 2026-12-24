import type { UserFlowGuide } from "./user-guide-flows";

/**
 * Deep-Dive Intra-Page, Shell, Authentication, Sub-Tab & 2FA ActionKey Flows
 * (10 additional runbooks) expanding total coverage from 29 → 39 flows.
 */
export const DEEP_USER_FLOW_GUIDES: UserFlowGuide[] = [
  {
    id: "auth-2fa-session-expiry-locked",
    category: "Shell, Auth & Productivity",
    title: "Sign In, Complete Mandatory 2FA OTP, Recover Password, Handle Session Expiry & Locked Accounts",
    summary:
      "Walk through the complete Platform Console authentication lifecycle: credentials sign-in, password reset dialog, mandatory 6-digit 2FA OTP verification (valid vs. rejected test code), 5-minute session expiry recovery via /login?next=…, and the public /account-locked restricted operator screen.",
    estimatedTime: "3–5 min",
    requiredRoles: ["All Platform Operators"],
    requiredPermissions: ["Public / Auth Gate (no console permission required)"],
    guardrails: ["Mandatory 6-digit 2FA OTP (CON-01)", "000000 intentionally rejected", "Deep-link preservation via /login?next=…"],
    outcome:
      "Operators authenticate cleanly with MFA, recover expired sessions without losing their place, and understand how restricted accounts appeal lockouts.",
    troubleshooting: [
      "Demo password for all operator accounts is demo-password; valid demo OTP is 123456 (000000 tests invalid-OTP error handling).",
      "Direct visits to /account-locked bypass both ConsoleLogin and AuthenticatedAppShell cleanly.",
      "Signing in with locked@pfaas.io lands directly on AccountLockedPage (CASE-2026-1142).",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Sign in with credentials & test Forgot Password",
        viewId: "super-overview",
        whereToClick: "Unauthenticated root / → ConsoleLogin",
        instructions: [
          "Enter a demo operator email (e.g., alex@pfaas.io or dana.w@pfaas.io) and password demo-password, then click Continue.",
          "Optionally click Forgot password? to inspect the password-recovery dialog before continuing.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-auth/login-credentials.png",
          alt: "Console Login Credentials",
        },
      },
      {
        stepNumber: 2,
        title: "Verify password reset flow",
        viewId: "profile",
        whereToClick: "ConsoleLogin → Forgot password? (or My Profile → Update Password when signed in)",
        instructions: [
          "Inside the Forgot password? dialog, enter your operator email to trigger the mock reset flow.",
          "Once authenticated, password rotation is also available inside My Profile.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-auth/login-forgot-password.png",
          alt: "Forgot Password Dialog",
        },
      },
      {
        stepNumber: 3,
        title: "Complete mandatory 6-digit 2FA OTP step-up",
        viewId: "super-overview",
        whereToClick: "ConsoleLogin Step 2 → InputOTP → Verify & enter console",
        instructions: [
          "Click Fill Demo OTP (123456) or type 123456 manually; enter 000000 to verify invalid-code rejection.",
          "Click Verify & enter console to establish sessionStorage['pfaas:session'] = '1'.",
        ],
        guardrailNote: "Entering 000000 intentionally fails OTP validation so testers can verify error handling.",
        screenshot: {
          src: "/user-guide/screenshots/00-auth/login-2fa-otp.png",
          alt: "Login 2FA OTP Verification",
        },
      },
      {
        stepNumber: 4,
        title: "Handle Session Expiry Banner & sign-out preservation",
        viewId: "my-sessions",
        whereToClick: "Global SessionExpiryBanner (5 min warning) → Sign out (/login?next=…)",
        instructions: [
          "Five minutes before expiry, SessionExpiryBanner appears fixed at the top with a live countdown.",
          "Clicking Sign out routes through /login?next=<current-url> (same-app path validation) so re-login returns you to the exact view.",
          "Use My Sessions to inspect and 2FA-revoke any active console devices.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/my-sessions.png",
          alt: "My Sessions",
        },
      },
      {
        stepNumber: 5,
        title: "Understand Locked / Restricted Operator recovery (/account-locked)",
        viewId: "security-overview",
        whereToClick: "Sign in as locked@pfaas.io or visit /account-locked directly",
        instructions: [
          "Review the restriction reasons, 24-hour lockout duration, and 4-step regain-access checklist (identity check, password reset, session review, Platform Security).",
          "Use Contact security (mailto pre-filled with CASE-2026-1142) to appeal or click Back to sign-in.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-auth/account-locked.png",
          alt: "Account Restricted / Locked Page",
        },
      },
    ],
  },
  {
    id: "shell-navigation-shortcuts-locale-demo",
    category: "Shell, Auth & Productivity",
    title: "Master Global Shell Navigation, Shortcuts, Locale/RTL, Dark Mode & Demo Reset",
    summary:
      "Navigate all 147 views faster using the 6-pillar Essential/All sidebar, Command Menu (⌘K), Global Search (/), keyboard chords (G D/S/T/A/P/R, B, ?), Notification Drawer, AI Copilot Drawer (⌘J), Role Switcher, 3-Surface Scenario Launcher, EN/AR RTL locale, Dark Mode, and 1-Click Reset Mock Data.",
    estimatedTime: "4–6 min",
    requiredRoles: ["All Platform Operators"],
    requiredPermissions: ["Open (authenticated shell controls)"],
    guardrails: ["RBAC filters sidebar items & redirects unauthorized views on role switch", "Reset clears pfaas:* localStorage cleanly"],
    outcome:
      "Operators can jump to any screen, inspect alerts, test secondary roles or RTL layouts, and reset demo state in seconds.",
    troubleshooting: [
      "Keyboard shortcuts are ignored while focused inside inputs, textareas, or open dialogs.",
      "If switching to a lower-privilege persona (e.g., Audit Reviewer) while on a restricted page, the console auto-redirects to super-overview.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Use the 6-pillar sidebar (Essential vs. All), filter & collapse (B)",
        viewId: "super-overview",
        whereToClick: "Left Sidebar → Filter menu… / Essential / All toggle / B key",
        instructions: [
          "Toggle Essential for role-scoped daily views or All (141) to browse every platform item across the 6 collapsed pillars.",
          "Type inside Filter menu… for instant nav matching, or press B on desktop to collapse/expand the sidebar rail.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-shell/super-overview-full.png",
          alt: "Platform Overview & Sidebar Shell",
        },
      },
      {
        stepNumber: 2,
        title: "Jump anywhere with Command Menu (⌘K) & keyboard chords",
        viewId: "super-overview",
        whereToClick: "Press ⌘K (or Ctrl+K) · Press ? for shortcut help",
        instructions: [
          "Open Command Menu (⌘K) to search all views (including hidden detail pages), switch tenants, switch personas, launch demo scenarios, or toggle dark mode.",
          "Use quick chords: G D (overview), G S (global defaults), G T (tenants), G A (analytics), G P (financials), G R (abuse signals), and ? (shortcuts help).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-shell/command-menu.png",
          alt: "Command Menu (⌘K)",
        },
      },
      {
        stepNumber: 3,
        title: "Find tenants, payouts & views with Global Search (/)",
        viewId: "super-overview",
        whereToClick: "Press / or click Topbar Search…",
        instructions: [
          "Search across entities, views, and documentation items from anywhere in the console and press Esc to close.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-shell/global-search.png",
          alt: "Global Search Dialog",
        },
      },
      {
        stepNumber: 4,
        title: "Triage alerts via Notification Inbox, Page Guide & AI Copilot (⌘J)",
        viewId: "notifications",
        whereToClick: "Topbar → Bell icon · BookOpen icon · Sparkles icon (⌘J)",
        instructions: [
          "Click the Bell icon to open the slide-over Notification Inbox Drawer with unread counts and quick navigation.",
          "Click the BookOpen icon on any screen to open the contextual Page User Guide showing that view's screenshot, RBAC, and matching flows.",
          "Click Sparkles (or press ⌘J) to open the AI Task Copilot side drawer without leaving your current page.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-shell/topbar-notification-drawer.png",
          alt: "Topbar Notification Inbox Drawer",
        },
      },
      {
        stepNumber: 5,
        title: "Switch Roles, Launch 3-Surface Scenarios & Reset Mock Data",
        viewId: "super-overview",
        whereToClick: "Topbar → Role Perspective Menu & User Menu",
        instructions: [
          "Open the Role Perspective dropdown to switch across all 7 platform personas, open the Role & Access Guide Sheet, or launch 3-Surface Demo Scenarios across Platform Admin, Prop Admin, and Trader Portal.",
          "Use the Locale/Currency menu (e.g., EN/AR RTL + USD/EUR/GBP) to verify directionality and formatting.",
          "From Command Menu (⌘K) or Topbar Reset control, run 1-Click Reset Mock Data to restore seeded fixtures cleanly.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-shell/demo-persona-scenario-menu.png",
          alt: "Role Perspective & 3-Surface Scenario Menu",
        },
      },
      {
        stepNumber: 6,
        title: "Toggle Dark Mode / Light Mode",
        viewId: "super-overview",
        whereToClick: "Topbar → User Menu → Switch to Dark Mode / Switch to Light Mode",
        instructions: [
          "Toggle theme polarity instantaneously across all charts, tables, drawers, and modals.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-shell/dark-mode-preview.png",
          alt: "Dark Mode Preview",
        },
      },
    ],
  },
  {
    id: "single-tenant-12-tab-admin",
    category: "Onboarding & Provisioning",
    title: "Deep-Dive Single-Tenant Administration (All 12 Tabs & Discount Override)",
    summary:
      "Operate every control inside a single tenant's 12-tab console (tenant-detail): inspect health/analytics/activity/incidents, configure modules/checkout/Web Terminal, review users/risk/payouts, and execute 2FA + Maker-Checker discount overrides.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin", "Tenant Operator"],
    requiredPermissions: ["platform.tenants.read", "platform.tenants.manage"],
    guardrails: ["Suspend & terminate enforce twoOperator Maker-Checker", "Commercial discount change (tenant.discount.change) requires 2FA + MC"],
    outcome:
      "Operators can administer every facet of an individual prop firm from one unified 12-tab screen with full dual-control safety.",
    troubleshooting: [
      "Deep-link straight to any tab via ?view=tenant-detail&id=tenant-alpha&tab=checkout-methods (or risk, billing, modules, web-terminal).",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Inspect Overview, Analytics, Activity & Incidents tabs",
        viewId: "tenant-detail",
        queryParams: { id: "tenant-alpha" },
        whereToClick: "Tenants → click Alpha Capital → Overview / Analytics / Activity / Incidents",
        instructions: [
          "Review tenant status badge, region pin, owner contact, and SLA metrics on Overview.",
          "Inspect growth curves on Analytics, audit trail events on Activity, and open outages on Incidents.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/08-detail-and-aliases/tenant-detail.png",
          alt: "Tenant Detail 12-Tab Console",
        },
      },
      {
        stepNumber: 2,
        title: "Manage Modules, Configuration, Checkout Methods & Web Terminal",
        viewId: "tenant-detail",
        queryParams: { id: "tenant-alpha", tab: "modules" },
        whereToClick: "Tenant Detail → Modules / Configuration / Checkout Methods / Web Terminal",
        instructions: [
          "Review active module toggles and rollout state in Modules and firm overrides in Configuration.",
          "Open Checkout Methods (?tab=checkout-methods) to inspect enabled payment rails and Web Terminal to review terminal provisioning status.",
        ],
      },
      {
        stepNumber: 3,
        title: "Review Users, Risk & Payouts tabs (+ 2FA Login-As)",
        viewId: "tenant-detail",
        queryParams: { id: "tenant-alpha", tab: "risk" },
        whereToClick: "Tenant Detail → Users / Risk / Payouts",
        instructions: [
          "Inspect tenant admin seats in Users (launch 2FA-verified Login-As / View-As when troubleshooting).",
          "Review exposure and breach counts in Risk and pending disbursement liability in Payouts.",
        ],
      },
      {
        stepNumber: 4,
        title: "Apply Commercial Discount Override (tenant.discount.change) or Lifecycle Action",
        viewId: "tenant-detail",
        queryParams: { id: "tenant-alpha", tab: "billing" },
        whereToClick: "Tenant Detail → Billing → Discount Override / Header Actions (Suspend / Terminate)",
        instructions: [
          "Review SaaS invoices and plan tier inside Billing.",
          "Changing the firm's commercial discount triggers SensitiveActionDialog (actionKey='tenant.discount.change') with Before/After diff, 2FA OTP, and Approval Center routing.",
          "Header Suspend and Terminate buttons similarly enforce twoOperator Maker-Checker sign-off.",
        ],
        guardrailNote: "tenant.discount.change, tenant.suspend, and tenant.terminate all enforce 2FA + two-operator approval.",
      },
    ],
  },
  {
    id: "whitelabel-domains-ssl-smtp-styling",
    category: "Integrations & Ecosystem",
    title: "Configure White-Label Vanity Domains, SSL Certificates, SMTP/DKIM & Portal Styling",
    summary:
      "Walk through all 4 tabs of Custom Domains & White-Label Branding: map custom FQDNs and verify DNS via the wizard, monitor TLS 1.3 SSL certificates, authenticate outbound SMTP/DKIM/SPF/DMARC records, and preview portal colors & logos.",
    estimatedTime: "5–7 min",
    requiredRoles: ["Super Admin", "Tenant Operator"],
    requiredPermissions: ["platform.tenants.manage"],
    guardrails: ["Simulated DNS/DKIM verification before SSL active", "Brand tokens propagate to Prop Admin & Trader Portal"],
    outcome:
      "The tenant operates on its own verified custom domain with active TLS 1.3 SSL, authenticated transactional email, and branded UI styling.",
    troubleshooting: [
      "Always complete Vanity Domain & DNS verification before expecting SSL Certificates to transition to active TLS 1.3.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Configure Vanity Domain & DNS via the DNS & SSL Wizard",
        viewId: "tenant-branding",
        whereToClick: "Sidebar → Tenants & Channels → Custom Domains & Branding → Vanity Domain & DNS tab",
        instructions: [
          "Select the target tenant and open the DNS & SSL Wizard button.",
          "Copy the required CNAME and TXT ownership records, then trigger Verify DNS Records to advance validation state.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-tenant-branding-dns.png",
          alt: "Tenant Branding DNS & SSL Wizard",
        },
      },
      {
        stepNumber: 2,
        title: "Verify TLS 1.3 SSL Certificate status",
        viewId: "tenant-branding",
        whereToClick: "Custom Domains & Branding → SSL Certificates tab",
        instructions: [
          "Confirm automated TLS 1.3 issuance status, issuer details, and renewal countdown badges.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-branding.png",
          alt: "Custom Domains & White-Label Branding",
        },
      },
      {
        stepNumber: 3,
        title: "Verify SMTP Email Auth (DKIM / SPF / DMARC)",
        viewId: "tenant-branding",
        whereToClick: "Custom Domains & Branding → SMTP Email Auth tab",
        instructions: [
          "Inspect required DKIM selector CNAME/TXT, SPF, and DMARC records so transactional challenge/payout emails pass inbox authentication.",
        ],
      },
      {
        stepNumber: 4,
        title: "Customize Portal & Styling tokens",
        viewId: "tenant-branding",
        whereToClick: "Custom Domains & Branding → Portal & Styling tab",
        instructions: [
          "Adjust primary/accent colors, surface tokens, border radius, and logo assets, then inspect the live preview card before saving.",
        ],
      },
    ],
  },
  {
    id: "shared-provider-pool-quarantine-quota",
    category: "Integrations & Ecosystem",
    title: "Manage Shared ESP/SMS/WhatsApp Pool, Reputation Quarantine & Quota Approvals",
    summary:
      "Operate the shared messaging subaccount pool: monitor Quota Rings and Reputation Gauges, quarantine spammy tenants into isolated pools (with typed-name confirmation), reallocate subaccounts across providers with rollback safety, tune capacity settings, and approve marketing.quota.adjust requests.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.marketing.manage", "platform.approvals.approve"],
    guardrails: ["Quarantine requires selecting reason + typing exact tenant name", "marketing.quota.adjust routes to Approval Center"],
    outcome:
      "One abusive tenant never burns shared IP deliverability for the fleet, and legitimate quota increases flow through Maker-Checker approval.",
    troubleshooting: [
      "Reputation gauge thresholds: Poor (<40, rose), Fair (40–69, amber), Good (≥70, emerald).",
      "IP pool choices include shared-us-east, shared-eu-west, warmup-pool-2, and isolated-quarantine.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Monitor Shared Subaccount Pool quotas & reputation",
        viewId: "provider-pool",
        whereToClick: "Sidebar → Analytics, Content & Docs → Provider Pool → Shared Subaccount Pool tab",
        instructions: [
          "Switch to the Shared Subaccount Pool tab to inspect Email (SMTP), SMS, and WhatsApp (Cloud API) shared providers.",
          "Check each tenant's Quota Ring/Bar and Reputation Gauge (Poor / Fair / Good).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/provider-pool.png",
          alt: "Provider Pool & Shared Subaccount Pool",
        },
      },
      {
        stepNumber: 2,
        title: "Quarantine an abusive tenant subaccount (or Release)",
        viewId: "provider-pool",
        whereToClick: "Shared Subaccount Pool → Quarantine button on tenant row",
        instructions: [
          "Click Quarantine to open QuarantineDrawer for the offending tenant.",
          "Select a quarantine reason (complaint rate, spam traps, or abuse report) and type the exact tenant name to confirm.",
          "Traffic re-routes exclusively to iso-<subaccount> without affecting other firms; use Release once remediated.",
        ],
        guardrailNote: "Requires typing the exact tenant name + reason code to isolate traffic.",
      },
      {
        stepNumber: 3,
        title: "Reallocate subaccounts, add providers & tune capacity",
        viewId: "provider-pool",
        whereToClick: "Shared Subaccount Pool → Reallocate / Add shared provider / Capacity settings",
        instructions: [
          "Click Reallocate to move a tenant subaccount to another provider via ReallocateDialog (failure path rolls back and logs an incident).",
          "Use Add shared provider to register new ESP/SMS/WhatsApp pool capacity, and Capacity settings to adjust daily cap, warmup days, and max subaccounts per provider.",
        ],
      },
      {
        stepNumber: 4,
        title: "Submit & approve marketing quota adjustments (marketing.quota.adjust)",
        viewId: "marketing",
        whereToClick: "Sidebar → Analytics, Content & Docs → Tenant Marketing Usage → Submit for approval",
        instructions: [
          "Request a quota adjustment on Tenant Marketing Usage — this calls initiateApproval({ actionKey: 'marketing.quota.adjust' }).",
          "Have a peer operator approve the request in Approval Center (?view=approval-center).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/marketing.png",
          alt: "Tenant Marketing Usage",
        },
      },
    ],
  },
  {
    id: "rule-engine-rollouts-status-components",
    category: "Trading Infra & Terminals",
    title: "Orchestrate Rule Engine Rollouts & Live Public Status Components",
    summary:
      "Promote evaluation/risk rule-engine versions across prop firms inside platform-kyb-status Tab 2, update live component states inside Tab 3, and coordinate external maintenance windows and RCAs via Public Status Publisher.",
    estimatedTime: "4–6 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.tenants.manage", "platform.incidents.read"],
    guardrails: ["Staged rollout visibility per tenant", "Customer-facing status transparency"],
    outcome:
      "Rule-engine upgrades roll out cleanly across firms with synchronized public component status and post-mortem transparency.",
    troubleshooting: [
      "Use Release Rings (?view=release-rings) alongside Rule Engine Rollouts when pinning Enterprise LTS tenants to a fixed UI/API cohort.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Manage Rule Engine Rollouts per firm",
        viewId: "platform-kyb-status",
        whereToClick: "Sidebar → Tenants & Channels → KYB, Rollouts & Status → Rule Engine Rollouts tab",
        instructions: [
          "Switch to the Rule Engine Rollouts tab to inspect engine versions and rollout status across all prop firms.",
          "Promote approved releases gradually before updating the entire fleet.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/platform-kyb-status.png",
          alt: "KYB, Engine Rollouts & Status Page",
        },
      },
      {
        stepNumber: 2,
        title: "Update Public Status Page component states & publish RCAs",
        viewId: "public-status-publisher",
        whereToClick: "KYB, Rollouts & Status → Public Status Page tab & Command Center → Public Status Publisher",
        instructions: [
          "Verify component health entries inside Tab 3 of KYB, Rollouts & Status.",
          "Switch to Public Status Publisher to bridge internal incidents into customer-facing banners, click Publish Window for maintenance notices, or Publish Customer RCA after recovery.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/public-status-publisher.png",
          alt: "Public Status Page Publisher",
        },
      },
    ],
  },
  {
    id: "bulk-suspend-and-risk-freeze-tenants",
    category: "Risk, Compliance & Security",
    title: "Bulk-Suspend Multiple Tenants, Apply Risk Freeze & Reactivate Safely",
    summary:
      "Execute fleet-wide compliance actions: multi-select active firms on Tenants for two-operator bulk suspension (tenant.bulk_suspend), apply a targeted 2FA risk freeze (tenant.risk_freeze), approve via peer operator, and manage reactivation in Tenant Lifecycle.",
    estimatedTime: "4–6 min",
    requiredRoles: ["Super Admin (Operator A + Peer Operator B)"],
    requiredPermissions: ["platform.tenants.manage", "platform.approvals.approve"],
    guardrails: ["tenant.bulk_suspend enforces twoOperator + Before/After diff + 2FA", "tenant.risk_freeze requires 2FA OTP"],
    outcome:
      "Suspensions only execute after peer approval (skipping already suspended/terminated tenants safely) and risk freezes log to audit immediately.",
    troubleshooting: [
      "The tenant.bulk_suspend handler in tenant-approvals.ts automatically skips ineligible targets (already suspended or terminated) and records one audit row per affected tenant.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Trigger Bulk Suspend (tenant.bulk_suspend) on Tenants",
        viewId: "tenants",
        whereToClick: "Sidebar → Tenants & Channels → Tenants → select checkboxes → Bulk Suspend",
        instructions: [
          "Select multiple active firms in the Tenants table and trigger Suspend / Bulk Suspend.",
          "Review blast-radius bullets and Before/After diff inside SensitiveActionDialog, enter reason, and complete 2FA OTP.",
          "The staged payload enters Approval Center as pending_approval.",
        ],
        guardrailNote: "Both single row tenant.suspend and bulk tenant.bulk_suspend enforce twoOperator dual control.",
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenants.png",
          alt: "Tenants Directory",
        },
      },
      {
        stepNumber: 2,
        title: "Apply a targeted Risk Freeze (tenant.risk_freeze)",
        viewId: "tenant-risk",
        whereToClick: "Sidebar → Tenants & Channels → Tenant Risk & Limits → Save Risk Limits / Freeze",
        instructions: [
          "Open Tenant Risk & Capital Limits, select the breaching firm, and engage a risk freeze or tighten leverage/drawdown caps.",
          "Complete 2FA verification inside SensitiveActionDialog (actionKey='tenant.risk_freeze').",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-risk.png",
          alt: "Tenant Risk & Capital Limits",
        },
      },
      {
        stepNumber: 3,
        title: "Approve staged suspensions & manage reactivation",
        viewId: "tenant-lifecycle",
        whereToClick: "Approval Center (as Dana Whitfield) → Tenant Lifecycle",
        instructions: [
          "Switch to peer operator Dana Whitfield, approve the tenant.bulk_suspend request in Approval Center with 2FA OTP.",
          "Open Tenant Lifecycle to confirm suspended status and manage future restoration transitions once cleared.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-lifecycle.png",
          alt: "Tenant Lifecycle",
        },
      },
    ],
  },
  {
    id: "escalate-resolve-incidents-and-rollbacks",
    category: "Governance & Operations",
    title: "Escalate/Resolve Incidents (2FA), Submit Custom Approvals & Roll Back Deployments",
    summary:
      "Cover the remaining high-privilege operational actionKeys: console.escalate_incident, console.resolve_incident, manual control.custom_escalation requests inside Approval Center, and two-operator platform.rollback inside Deployments.",
    estimatedTime: "4–6 min",
    requiredRoles: ["Super Admin", "Security Officer"],
    requiredPermissions: ["platform.incidents.read", "platform.approvals.read", "platform.infra.manage"],
    guardrails: ["2FA OTP on escalate/resolve incident & new approval request", "Two-operator approval on production rollback"],
    outcome:
      "Incident state changes, ad-hoc escalations, and production rollbacks all execute cleanly through audited dual-control paths.",
    troubleshooting: [
      "Manual New Approval Requests created in Approval Center run through applyControlApproval() and record a console.control_escalation_executed audit event.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Escalate or Resolve an incident with 2FA",
        viewId: "incident-center",
        whereToClick: "Sidebar → Command Center → Incidents → Escalate / Resolve",
        instructions: [
          "Open an active incident inside Incident Control Center.",
          "Click Escalate (actionKey='console.escalate_incident') or Resolve (actionKey='console.resolve_incident') and confirm via SensitiveActionDialog + 2FA OTP.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/incident-center.png",
          alt: "Incident Control Center",
        },
      },
      {
        stepNumber: 2,
        title: "Submit a custom New Approval Request (2FA-gated)",
        viewId: "approval-center",
        whereToClick: "Sidebar → Command Center → Approval Center → New Request",
        instructions: [
          "Click New Request to log an ad-hoc Maker-Checker escalation (e.g., policy exception or emergency intervention).",
          "Submission opens TwoFactorDialog — enter 6-digit OTP 123456 to queue it with a 10-minute TTL.",
        ],
        guardrailNote: "New Approval Request submission is gated by TwoFactorDialog.",
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/approval-center.png",
          alt: "Approval Center",
        },
      },
      {
        stepNumber: 3,
        title: "Initiate a two-operator Production Rollback",
        viewId: "deployments",
        whereToClick: "Sidebar → Trading Infra & Releases → Deployments → Rollback",
        instructions: [
          "Locate the target previous release in deployment history and click Rollback.",
          "Complete SensitiveActionDialog (actionKey='platform.rollback') with reason, 2FA OTP, and peer sign-off in Approval Center.",
        ],
        guardrailNote: "platform.rollback requires 2FA + two-operator approval.",
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/deployments.png",
          alt: "Deployments",
        },
      },
    ],
  },
  {
    id: "first-visit-onboarding-wizard-and-tenant-scope",
    category: "Shell, Auth & Productivity",
    title: "Run the Guided 5-Step Onboarding Wizard & Switch Acting Tenant Scope",
    summary:
      "Understand the first-visit 5-step modal Onboarding Wizard (Welcome, Modules, Branding, Team invites, Finish) and how the Topbar Acting Tenant context switcher scopes views without altering operator RBAC permissions.",
    estimatedTime: "3–4 min",
    requiredRoles: ["Super Admin", "Tenant Operator"],
    requiredPermissions: ["Open (authenticated)"],
    guardrails: ["Authorization identity never changes when switching acting tenant", "pfaas:onboarded persists wizard completion"],
    outcome:
      "New tenants or operators finish initial orientation quickly and understand the difference between acting tenant context and View-As impersonation.",
    troubleshooting: [
      "Use 1-Click Reset Mock Data to clear pfaas:onboarded and replay the first-visit Onboarding Wizard modal.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Complete the 5-step Onboarding Wizard & Getting Started checklist",
        viewId: "getting-started",
        whereToClick: "First-visit Onboarding Wizard modal · Sidebar → Analytics, Content & Docs → Getting Started",
        instructions: [
          "Step through Welcome → Modules → Branding (color presets) → Team (invite emails) → Finish inside the modal wizard (skipped tenants won't see it again).",
          "Continue operator orientation inside Getting Started using the 5-step persistent checklist and permission-filtered Quick Directory.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/getting-started.png",
          alt: "Getting Started",
        },
      },
      {
        stepNumber: 2,
        title: "Switch Topbar Acting Tenant context safely",
        viewId: "super-overview",
        whereToClick: "Topbar → Platform / Tenant context dropdown",
        instructions: [
          "Switch between Platform (fleet-wide view) and an individual prop firm (e.g., Alpha Capital or Beta Trading).",
          "Use Tenant View-As (?view=tenant-view-as) instead whenever you need a true 15-minute read-only impersonation session with audit logging.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-shell/super-overview-full.png",
          alt: "Topbar Acting Tenant Switcher",
        },
      },
    ],
  },
  {
    id: "platform-wide-exports-and-audit-evidence",
    category: "Governance & Operations",
    title: "Export Sealed Audit Bundles, Regulatory CSVs & Financial/Risk Ledgers",
    summary:
      "Single quick-reference playbook covering every exportable compliance bundle, SHA-256 sealed JSON/e-Discovery package, regulatory exchange report, risk snapshot, and financial CSV ledger across Platform Admin.",
    estimatedTime: "4–6 min",
    requiredRoles: ["Super Admin", "Audit Reviewer", "Billing Admin", "Security Officer"],
    requiredPermissions: ["platform.audit.read", "payout.read", "platform.billing.manage", "platform.archive.read"],
    guardrails: ["Every e-Discovery open/export is audit-logged", "Sealed JSON bundles include SHA-256 checksums"],
    outcome:
      "External auditors, regulators, acquirers, and finance teams receive deterministic, verifiable export packages directly from the console.",
    troubleshooting: [
      "Always click Verify Chain in Model Audit Log before handing AI proof bundles to external compliance reviewers.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Export sealed cryptographic & legal discovery bundles",
        viewId: "auditor-evidence-pack",
        whereToClick: "Auditor Evidence Pack · Cross-Tenant Archive · Model Audit Log",
        instructions: [
          "Auditor Evidence Pack (?view=auditor-evidence-pack): filter payouts and export CSV or SHA-256 sealed JSON packages.",
          "Cross-Tenant Archive (?view=cross-tenant-archive): search sent messaging traffic and export sealed deterministic case bundles.",
          "Model Audit Log (?view=model-audit-log): click Verify Chain to confirm hash integrity, then click Download JSON.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/auditor-evidence-pack.png",
          alt: "Auditor Evidence Pack",
        },
      },
      {
        stepNumber: 2,
        title: "Export regulatory, exchange, risk & drain reports",
        viewId: "exchange-data-compliance",
        whereToClick: "CME Exchange Audits · Exchange Data Metering · Systemic Radar · Kill-Switch Verification · Compliance Reports",
        instructions: [
          "CME Exchange Audits: click Export Monthly CME CSV for Non-Pro vs. Pro redistribution reporting.",
          "Exchange Data Metering: click Export Vendor Ledger for sub-vendor seat fee reconciliation.",
          "Systemic Symbol Radar: click Export Exposure CSV; Kill-Switch Verification: click Export Drain Report; Compliance Reports: generate SOC2/GDPR packets.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/exchange-data-compliance.png",
          alt: "CME Exchange Redistribution Audits",
        },
      },
      {
        stepNumber: 3,
        title: "Export finance, treasury, VAMP, AP, channel & certificate CSVs",
        viewId: "vendor-payables",
        whereToClick: "Vendor Payables · Fleet VAMP · Send Billing · Financials · Holding Groups · Resellers · Certificates",
        instructions: [
          "Finance & Acquiring: Export VAMP CSV (fleet-vamp-reserves), Export AP Ledger CSV (vendor-payables), Export overage CSV (send-billing), Export CSV (platform-financials / platform-transactions / payout-operations / payout-anomaly / payout-profit-split / payout-currency-exposure / time-to-first-payout).",
          "Channels & Trust: Export Rollup CSV (holding-groups), Export Ledger CSV (reseller-partners), Export CSV (platform-certificates, cross-tenant-queues, sla-monitoring, churn-prevention).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/vendor-payables.png",
          alt: "Wholesale Vendor Payables (AP)",
        },
      },
    ],
  },
];
