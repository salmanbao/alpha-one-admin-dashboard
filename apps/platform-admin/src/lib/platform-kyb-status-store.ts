export type KybStatus = "pending" | "docs_requested" | "approved" | "rejected";
export type KybRiskTier = "low" | "medium" | "high";
export type KybDocumentStatus = "verified" | "pending" | "rejected";

export interface KybDocumentUpload {
  id: string;
  kind: "incorporation_certificate" | "director_id" | "aml_policy";
  label: string;
  filename: string;
  sizeLabel: string;
  checksum: string;
  uploadedAt: string;
  status?: KybDocumentStatus;
  rejectionReason?: string;
}

export interface TenantKybCase {
  id: string;
  applicationCode: string;
  tenantId: string;
  tenantName: string;
  legalEntity: string;
  jurisdiction: string;
  registrationNumber: string;
  uboVerified: boolean;
  sanctionsScreening: "clear" | "review_required";
  paymentUnderwritingStatus: "approved" | "pending_docs" | "in_review";
  riskTier: KybRiskTier;
  status: KybStatus;
  submittedAt: string;
  updatedAt: string;
  updatedBy: string;
  lastDecisionNote: string;
  /** Optional founder self-serve intake fields (from /apply wizard). */
  saasPlan?: "starter" | "growth" | "scale" | "enterprise";
  customDomain?: string;
  brandColor?: string;
  uboName?: string;
  uboOwnershipPct?: number;
  contactEmail?: string;
  documents?: KybDocumentUpload[];
  /** Tenant ID registered in tenant-store upon KYB approval. */
  provisionedTenantId?: string;
}

export interface KybApprovalAttestation {
  uboVerified: boolean;
  sanctionsCleared: boolean;
  paymentUnderwritingApproved: boolean;
  verifiedDocumentIds: string[];
}

export type RolloutStage = "canary" | "staged" | "ga" | "rolled_back";

export interface RuleEngineRelease {
  version: string;
  codename: string;
  stage: RolloutStage;
  rolloutPct: number;
  pinnedTenantIds: string[];
  releaseNotes: string;
  publishedAt: string;
  updatedBy: string;
}

export type ComponentHealth =
  | "operational"
  | "degraded"
  | "partial_outage"
  | "major_outage";

export interface StatusComponent {
  id: string;
  name: string;
  group: "Core Trading" | "Payouts & Billing" | "Portals & API";
  status: ComponentHealth;
  uptime30dPct: number;
  latencyMs: number;
  updatedAt: string;
}

export type IncidentSeverity = "minor" | "major" | "critical";
export type IncidentStatus =
  | "investigating"
  | "identified"
  | "monitoring"
  | "resolved";

export interface StatusIncident {
  id: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  affectedComponentIds: string[];
  message: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  author: string;
  incidentCenterId?: string;
}

export interface GovernanceAuditEntry {
  id: string;
  domain: "kyb" | "engine_rollout" | "status_page";
  targetId: string;
  action: string;
  actor: string;
  reason: string;
  timestamp: string;
}

export interface PlatformKybStatusState {
  kybCases: TenantKybCase[];
  engineReleases: RuleEngineRelease[];
  components: StatusComponent[];
  incidents: StatusIncident[];
  auditLog: GovernanceAuditEntry[];
}

const STORAGE_KEY = "pfaas:platform-admin:kyb-rollout-status:v1";

// Tenant options are sourced live from `@/lib/platform/tenant-store` (`useTenants` / `readTenants`).

export function createSeedPlatformKybStatusState(): PlatformKybStatusState {
  return {
    kybCases: [
      {
        id: "KYB-9041",
        applicationCode: "APP-GAMMA-2026",
        tenantId: "tnt-gulf",
        tenantName: "Gulf Horizon Trading",
        legalEntity: "Gulf Horizon Financial Technologies FZCO",
        jurisdiction: "United Arab Emirates (DMCC)",
        registrationNumber: "DMCC-884120",
        uboVerified: true,
        sanctionsScreening: "clear",
        paymentUnderwritingStatus: "in_review",
        riskTier: "medium",
        status: "pending",
        submittedAt: "2026-04-12T08:15:00Z",
        updatedAt: "2026-04-12T08:15:00Z",
        updatedBy: "system.onboarding",
        lastDecisionNote: "Trade license and UBO passports uploaded; awaiting final underwriting sign-off.",
        saasPlan: "scale",
        customDomain: "portal.gulfhorizontrading.ae",
        brandColor: "#0f766e",
        uboName: "Tariq Al-Mansoor",
        uboOwnershipPct: 70,
        contactEmail: "compliance@gulfhorizontrading.ae",
        documents: [
          {
            id: "doc-gulf-inc",
            kind: "incorporation_certificate",
            label: "Certificate of Incorporation",
            filename: "dmcc-trade-license-884120.pdf",
            sizeLabel: "1.8 MB",
            checksum: "4e91c8a20b731d5ea4f9c210",
            uploadedAt: "2026-04-12T08:12:00Z",
            status: "verified",
          },
          {
            id: "doc-gulf-ubo",
            kind: "director_id",
            label: "Director / UBO Government ID",
            filename: "ubo-passport-almansoor.pdf",
            sizeLabel: "2.3 MB",
            checksum: "9a30f4b18e620c11a4f9c210",
            uploadedAt: "2026-04-12T08:13:00Z",
            status: "pending",
          },
          {
            id: "doc-gulf-aml",
            kind: "aml_policy",
            label: "AML / Payout Compliance Policy",
            filename: "gulf-horizon-aml-cft-2026.pdf",
            sizeLabel: "960 KB",
            checksum: "7c18d3e94a55f204a4f9c210",
            uploadedAt: "2026-04-12T08:14:00Z",
            status: "pending",
          },
        ],
      },
      {
        id: "KYB-9038",
        applicationCode: "APP-BETA-2026",
        tenantId: "tnt-meridian",
        tenantName: "Meridian Futures Group",
        legalEntity: "Meridian Digital Markets Ltd.",
        jurisdiction: "Saint Lucia",
        registrationNumber: "IBC-2025-04419",
        uboVerified: false,
        sanctionsScreening: "review_required",
        paymentUnderwritingStatus: "pending_docs",
        riskTier: "high",
        status: "docs_requested",
        submittedAt: "2026-04-09T14:20:00Z",
        updatedAt: "2026-04-11T16:40:00Z",
        updatedBy: "sarah.compliance@pfaas.io",
        lastDecisionNote: "Requested notarized proof of address for 25%+ beneficial owner and acquiring bank letter.",
        saasPlan: "growth",
        customDomain: "app.meridianfutures.io",
        brandColor: "#b45309",
        uboName: "Nikolas Vance",
        uboOwnershipPct: 55,
        contactEmail: "legal@meridianfutures.io",
        documents: [
          {
            id: "doc-meridian-inc",
            kind: "incorporation_certificate",
            label: "Certificate of Incorporation",
            filename: "st-lucia-ibc-04419-extract.pdf",
            sizeLabel: "1.5 MB",
            checksum: "2b84e1c09d447f3ea4f9c210",
            uploadedAt: "2026-04-09T14:15:00Z",
            status: "verified",
          },
          {
            id: "doc-meridian-ubo",
            kind: "director_id",
            label: "Director / UBO Government ID",
            filename: "ubo-id-vance-cropped.pdf",
            sizeLabel: "1.1 MB",
            checksum: "8f62a9d03c112b9ea4f9c210",
            uploadedAt: "2026-04-09T14:17:00Z",
            status: "rejected",
            rejectionReason:
              "Passport scan is cropped and missing notarized proof of residential address dated within 90 days for 25%+ beneficial owner.",
          },
          {
            id: "doc-meridian-aml",
            kind: "aml_policy",
            label: "AML / Payout Compliance Policy",
            filename: "meridian-aml-draft-v1.pdf",
            sizeLabel: "620 KB",
            checksum: "5d19b7a41e883c20a4f9c210",
            uploadedAt: "2026-04-09T14:19:00Z",
            status: "rejected",
            rejectionReason:
              "Missing signed acquiring bank confirmation letter and Rise/crypto payout screening appendix.",
          },
        ],
      },
      {
        id: "KYB-9012",
        applicationCode: "APP-ALPHA-2026",
        tenantId: "tnt-apex",
        tenantName: "Apex Funded Markets",
        legalEntity: "Apex Prop Solutions LLC",
        jurisdiction: "United Kingdom",
        registrationNumber: "UK-14829011",
        uboVerified: true,
        sanctionsScreening: "clear",
        paymentUnderwritingStatus: "approved",
        riskTier: "low",
        status: "approved",
        submittedAt: "2026-01-18T11:00:00Z",
        updatedAt: "2026-01-21T09:30:00Z",
        updatedBy: "marcus.legal@pfaas.io",
        lastDecisionNote: "Full KYB + Stripe/Riseworks underwriting cleared.",
        saasPlan: "enterprise",
        customDomain: "funded.apexmarkets.co.uk",
        brandColor: "#1d4ed8",
        uboName: "Hannah Lindqvist",
        uboOwnershipPct: 80,
        contactEmail: "founders@apexmarkets.co.uk",
        documents: [
          {
            id: "doc-apex-inc",
            kind: "incorporation_certificate",
            label: "Certificate of Incorporation",
            filename: "companies-house-14829011.pdf",
            sizeLabel: "1.2 MB",
            checksum: "1a47c2e89b310d7fa4f9c210",
            uploadedAt: "2026-01-18T10:52:00Z",
            status: "verified",
          },
          {
            id: "doc-apex-ubo",
            kind: "director_id",
            label: "Director / UBO Government ID",
            filename: "ubo-passport-lindqvist.pdf",
            sizeLabel: "2.0 MB",
            checksum: "6e29d0f41c784a12a4f9c210",
            uploadedAt: "2026-01-18T10:55:00Z",
            status: "verified",
          },
          {
            id: "doc-apex-aml",
            kind: "aml_policy",
            label: "AML / Payout Compliance Policy",
            filename: "apex-aml-compliance-2026.pdf",
            sizeLabel: "1.1 MB",
            checksum: "3c85f1a20d996e4ba4f9c210",
            uploadedAt: "2026-01-18T10:58:00Z",
            status: "verified",
          },
        ],
      },
      {
        id: "KYB-9025",
        applicationCode: "APP-DELTA-2026",
        tenantId: "tnt-nordic",
        tenantName: "Nordic Capital Prop",
        legalEntity: "Nordic Capital Evaluation AB",
        jurisdiction: "Sweden",
        registrationNumber: "SE-559381-4402",
        uboVerified: true,
        sanctionsScreening: "clear",
        paymentUnderwritingStatus: "approved",
        riskTier: "low",
        status: "approved",
        submittedAt: "2026-02-10T10:15:00Z",
        updatedAt: "2026-02-12T15:10:00Z",
        updatedBy: "marcus.legal@pfaas.io",
        lastDecisionNote: "Verified EU corporate registry extract and UBO ledger.",
        saasPlan: "scale",
        customDomain: "portal.nordiccapitalprop.se",
        brandColor: "#4a7c59",
        uboName: "Erik Soderberg",
        uboOwnershipPct: 100,
        contactEmail: "ops@nordiccapitalprop.se",
        documents: [
          {
            id: "doc-nordic-inc",
            kind: "incorporation_certificate",
            label: "Certificate of Incorporation",
            filename: "bolagsverket-559381-4402.pdf",
            sizeLabel: "1.3 MB",
            checksum: "7b30e4d12f619c8aa4f9c210",
            uploadedAt: "2026-02-10T10:08:00Z",
            status: "verified",
          },
          {
            id: "doc-nordic-ubo",
            kind: "director_id",
            label: "Director / UBO Government ID",
            filename: "ubo-swedish-id-soderberg.pdf",
            sizeLabel: "1.9 MB",
            checksum: "4f12a8b73e551d90a4f9c210",
            uploadedAt: "2026-02-10T10:10:00Z",
            status: "verified",
          },
          {
            id: "doc-nordic-aml",
            kind: "aml_policy",
            label: "AML / Payout Compliance Policy",
            filename: "nordic-eu-aml-policy-v3.pdf",
            sizeLabel: "890 KB",
            checksum: "9d63c5e28a147b03a4f9c210",
            uploadedAt: "2026-02-10T10:12:00Z",
            status: "verified",
          },
        ],
      },
    ],
    engineReleases: [
      {
        version: "v2.4.1-lts",
        codename: "Granite",
        stage: "ga",
        rolloutPct: 80,
        pinnedTenantIds: ["tnt-apex", "tnt-nordic", "tnt-atlas"],
        releaseNotes: "Production LTS rule evaluator: equity-based daily drawdown, news window lockouts, and consistency scoring.",
        publishedAt: "2026-02-20T00:00:00Z",
        updatedBy: "release-bot@pfaas.io",
      },
      {
        version: "v2.5.0-canary",
        codename: "Cobalt",
        stage: "staged",
        rolloutPct: 20,
        pinnedTenantIds: ["tnt-gulf"],
        releaseNotes: "Adds sub-second cross-account latency arbitrage fingerprinting, tick-scalp duration histograms, and MT5/cTrader dual-feed reconciliation.",
        publishedAt: "2026-04-10T09:00:00Z",
        updatedBy: "elena.risk@pfaas.io",
      },
      {
        version: "v2.5.1-rc1",
        codename: "Cobalt-Hotfix",
        stage: "canary",
        rolloutPct: 5,
        pinnedTenantIds: ["tnt-meridian"],
        releaseNotes: "Canary build for floating-equity trailing drawdown lock on funded payout milestones.",
        publishedAt: "2026-04-13T17:30:00Z",
        updatedBy: "elena.risk@pfaas.io",
      },
    ],
    components: [
      {
        id: "cmp-risk-engine",
        name: "Real-Time Rule & Risk Evaluation Engine",
        group: "Core Trading",
        status: "operational",
        uptime30dPct: 99.99,
        latencyMs: 18,
        updatedAt: "2026-04-14T08:00:00Z",
      },
      {
        id: "cmp-mt5-bridge",
        name: "MT5 / cTrader / TradeLocker Broker Bridges",
        group: "Core Trading",
        status: "operational",
        uptime30dPct: 99.96,
        latencyMs: 42,
        updatedAt: "2026-04-14T08:00:00Z",
      },
      {
        id: "cmp-payout-rails",
        name: "Payout Execution Rails (Rise / Wise / Crypto)",
        group: "Payouts & Billing",
        status: "degraded",
        uptime30dPct: 99.62,
        latencyMs: 310,
        updatedAt: "2026-04-14T07:45:00Z",
      },
      {
        id: "cmp-webhook-queue",
        name: "Tenant Webhook & Event Dispatch Queue",
        group: "Portals & API",
        status: "operational",
        uptime30dPct: 99.98,
        latencyMs: 26,
        updatedAt: "2026-04-14T08:00:00Z",
      },
      {
        id: "cmp-trader-cdn",
        name: "Trader Portal & Custom Domain Edge CDN",
        group: "Portals & API",
        status: "operational",
        uptime30dPct: 99.99,
        latencyMs: 14,
        updatedAt: "2026-04-14T08:00:00Z",
      },
    ],
    incidents: [
      {
        id: "INC-4102",
        title: "Elevated settlement latency on USDT-TRC20 payout rail",
        severity: "minor",
        status: "monitoring",
        affectedComponentIds: ["cmp-payout-rails"],
        message: "Upstream liquidity provider confirmation times are averaging 11 minutes instead of 2 minutes. Automated retries are succeeding with zero lost transfers.",
        createdAt: "2026-04-14T06:20:00Z",
        updatedAt: "2026-04-14T07:45:00Z",
        author: "ops-oncall@pfaas.io",
      },
    ],
    auditLog: [
      {
        id: "AUD-7001",
        domain: "engine_rollout",
        targetId: "v2.5.0-canary",
        action: "STAGE_PROMOTED",
        actor: "elena.risk@pfaas.io",
        reason: "Zero false-positive breaches across 48h soak test on Gulf Horizon Trading.",
        timestamp: "2026-04-12T10:00:00Z",
      },
    ],
  };
}

function validateReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < 5) {
    throw new Error("A written audit reason of at least 5 characters is required.");
  }
  return trimmed;
}

export interface TenantKybApplicationInput {
  brandName: string;
  saasPlan: "starter" | "growth" | "scale" | "enterprise";
  customDomain: string;
  brandColor: string;
  legalEntity: string;
  jurisdiction: string;
  registrationNumber: string;
  uboName: string;
  uboOwnershipPct?: number;
  contactEmail: string;
  documents: KybDocumentUpload[];
  now?: string;
}

function buildApplicationCode(brandName: string, caseNumber: number, seed: string): string {
  const cleaned = brandName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 5);
  const prefix = cleaned.length >= 2 ? cleaned : "FIRM";
  let hash = 0x811c9dc5 ^ caseNumber;
  for (let i = 0; i < seed.length; i++) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 0x01000193) >>> 0;
  }
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let suffix = "";
  let n = hash;
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[n % alphabet.length];
    n = Math.floor(n / alphabet.length) || (hash + i * 17);
  }
  return `APP-${prefix}-${suffix}`;
}

export function applyTenantKybApplication(
  state: PlatformKybStatusState,
  input: TenantKybApplicationInput,
): { state: PlatformKybStatusState; created: TenantKybCase } {
  const tenantName = input.brandName.trim();
  const legalEntity = input.legalEntity.trim();
  const jurisdiction = input.jurisdiction.trim();
  const registrationNumber = input.registrationNumber.trim();
  const customDomain = input.customDomain.trim().toLowerCase();
  const contactEmail = input.contactEmail.trim().toLowerCase();

  if (tenantName.length < 2) {
    throw new Error("Firm brand name must be at least 2 characters.");
  }
  if (legalEntity.length < 3) {
    throw new Error("Legal entity name is required.");
  }
  if (!jurisdiction || !registrationNumber) {
    throw new Error("Jurisdiction and corporate registration number are required.");
  }

  const now = input.now ?? new Date().toISOString();
  const slug = tenantName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "firm";
  const nextNumber = 9050 + state.kybCases.length * 7;
  const caseId = `KYB-${nextNumber}`;
  const applicationCode = buildApplicationCode(
    tenantName,
    nextNumber,
    `${registrationNumber}:${customDomain}:${nextNumber}`,
  );
  const highRiskJurisdictions = ["saint lucia", "seychelles", "st. vincent", "marshall islands"];
  const riskTier: KybRiskTier = highRiskJurisdictions.some((j) =>
    jurisdiction.toLowerCase().includes(j),
  )
    ? "high"
    : input.documents.length >= 3
      ? "low"
      : "medium";

  const normalizedDocs: KybDocumentUpload[] = input.documents.map((doc) => ({
    ...doc,
    status: doc.status ?? "pending",
  }));

  const created: TenantKybCase = {
    id: caseId,
    applicationCode,
    tenantId: `tnt-${slug}`,
    tenantName,
    legalEntity,
    jurisdiction,
    registrationNumber,
    uboVerified: false,
    sanctionsScreening: "clear",
    paymentUnderwritingStatus: "in_review",
    riskTier,
    status: "pending",
    submittedAt: now,
    updatedAt: now,
    updatedBy: contactEmail || "founder.intake",
    lastDecisionNote: `Self-serve ${input.saasPlan.toUpperCase()} application (${applicationCode}) submitted via /apply (${normalizedDocs.length} KYB document${normalizedDocs.length === 1 ? "" : "s"} attached). Pending Review.`,
    saasPlan: input.saasPlan,
    customDomain,
    brandColor: input.brandColor,
    uboName: input.uboName.trim(),
    uboOwnershipPct: input.uboOwnershipPct ?? 100,
    contactEmail,
    documents: normalizedDocs,
  };

  const entry: GovernanceAuditEntry = {
    id: `AUD-${Date.now()}`,
    domain: "kyb",
    targetId: caseId,
    action: "KYB_APPLICATION_SUBMITTED",
    actor: contactEmail || "founder.intake",
    reason: `New prop firm ${tenantName} (${applicationCode} · ${input.saasPlan.toUpperCase()} · ${customDomain}) submitted for KYB underwriting.`,
    timestamp: now,
  };

  return {
    created,
    state: {
      ...state,
      kybCases: [created, ...state.kybCases],
      auditLog: [entry, ...state.auditLog],
    },
  };
}

export function findTenantKybApplicationByCodeInState(
  state: PlatformKybStatusState,
  codeOrId: string,
): TenantKybCase | undefined {
  const normalized = codeOrId.trim().toLowerCase();
  if (!normalized) return undefined;
  return state.kybCases.find(
    (c) =>
      c.applicationCode.toLowerCase() === normalized ||
      c.id.toLowerCase() === normalized ||
      c.tenantId.toLowerCase() === normalized,
  );
}

export function applyResubmitTenantKybDocument(
  state: PlatformKybStatusState,
  input: {
    caseId: string;
    docId: string;
    newFileName: string;
    checksum: string;
    sizeLabel?: string;
    now?: string;
  },
): { state: PlatformKybStatusState; updated: TenantKybCase } {
  const trimmedName = input.newFileName.trim();
  if (!trimmedName) {
    throw new Error("Replacement document filename is required.");
  }
  const target = state.kybCases.find((c) => c.id === input.caseId);
  if (!target) {
    throw new Error(`KYB case ${input.caseId} not found.`);
  }
  const existingDocs = target.documents ?? [];
  const docTarget = existingDocs.find((d) => d.id === input.docId);
  if (!docTarget) {
    throw new Error(`KYB document ${input.docId} not found on case ${input.caseId}.`);
  }

  const now = input.now ?? new Date().toISOString();
  const nextDocs: KybDocumentUpload[] = existingDocs.map((d) => {
    if (d.id !== input.docId) return d;
    const { rejectionReason: _removed, ...rest } = d;
    void _removed;
    return {
      ...rest,
      filename: trimmedName,
      checksum: input.checksum,
      sizeLabel: input.sizeLabel ?? d.sizeLabel,
      uploadedAt: now,
      status: "pending",
    };
  });

  const actor = target.contactEmail || "applicant.portal";
  const note = `Applicant re-uploaded ${docTarget.label} (${trimmedName}) on ${now.slice(0, 16).replace("T", " ")} UTC — moved back to Under Review.`;

  const updated: TenantKybCase = {
    ...target,
    status: "pending",
    paymentUnderwritingStatus: "in_review",
    updatedAt: now,
    updatedBy: actor,
    lastDecisionNote: note,
    documents: nextDocs,
  };

  const nextCases = state.kybCases.map((c) => (c.id === target.id ? updated : c));
  const entry: GovernanceAuditEntry = {
    id: `AUD-${Date.now()}`,
    domain: "kyb",
    targetId: target.id,
    action: "KYB_DOCUMENT_RESUBMITTED",
    actor,
    reason: `${target.applicationCode}: re-uploaded ${docTarget.label} (${trimmedName} · SHA-256 ${input.checksum.slice(0, 12)})`,
    timestamp: now,
  };

  return {
    updated,
    state: {
      ...state,
      kybCases: nextCases,
      auditLog: [entry, ...state.auditLog],
    },
  };
}

export function decideTenantKyb(
  state: PlatformKybStatusState,
  input: {
    caseId: string;
    decision: KybStatus;
    reason: string;
    actor: string;
    now?: string;
    /** Document IDs explicitly marked rejected when requesting updated docs. */
    rejectedDocIds?: string[];
    /** Rejection note attached to each rejected document. */
    docRejectionReason?: string;
    /** Provisioned tenant ID stored when KYB is approved. */
    provisionedTenantId?: string;
    /** Reviewer confirmations required before approval can clear KYB checks. */
    verification?: KybApprovalAttestation;
  },
): PlatformKybStatusState {
  const reason = validateReason(input.reason);
  const now = input.now ?? new Date().toISOString();
  const target = state.kybCases.find((c) => c.id === input.caseId);
  if (!target) {
    throw new Error(`KYB case ${input.caseId} not found.`);
  }
  if (input.decision === "approved") {
    const verification = input.verification;
    if (!verification?.uboVerified) {
      throw new Error("Confirm that the beneficial owner has been verified.");
    }
    if (!verification.sanctionsCleared) {
      throw new Error("Confirm that sanctions screening is clear.");
    }
    if (!verification.paymentUnderwritingApproved) {
      throw new Error("Confirm that payment underwriting is approved.");
    }
    const documentIds = new Set((target.documents ?? []).map((doc) => doc.id));
    const verifiedDocumentIds = new Set(verification.verifiedDocumentIds);
    if (
      verifiedDocumentIds.size !== documentIds.size ||
      [...documentIds].some((id) => !verifiedDocumentIds.has(id))
    ) {
      throw new Error("Verify every KYB document before approving this case.");
    }
  }
  const rejectedSet = new Set(input.rejectedDocIds ?? []);
  const docReason = (input.docRejectionReason ?? "").trim() || reason;

  const nextCases = state.kybCases.map((c) => {
    if (c.id !== input.caseId) return c;
    let nextDocs = c.documents;
    if (Array.isArray(c.documents) && c.documents.length > 0) {
      if (input.decision === "docs_requested" && rejectedSet.size > 0) {
        nextDocs = c.documents.map((doc) =>
          rejectedSet.has(doc.id)
            ? { ...doc, status: "rejected" as const, rejectionReason: docReason }
            : doc,
        );
      } else if (input.decision === "approved") {
        nextDocs = c.documents.map((doc) => {
          const { rejectionReason: _removed, ...rest } = doc;
          void _removed;
          return { ...rest, status: "verified" as const };
        });
      }
    }
    return {
      ...c,
      status: input.decision,
      uboVerified: input.decision === "approved" ? true : c.uboVerified,
      sanctionsScreening:
        input.decision === "approved" ? "clear" : c.sanctionsScreening,
      paymentUnderwritingStatus:
        input.decision === "approved"
          ? ("approved" as const)
          : input.decision === "docs_requested"
            ? ("pending_docs" as const)
            : c.paymentUnderwritingStatus,
      documents: nextDocs,
      provisionedTenantId:
        input.decision === "approved"
          ? (input.provisionedTenantId ?? c.provisionedTenantId ?? c.tenantId)
          : c.provisionedTenantId,
      updatedAt: now,
      updatedBy: input.actor,
      lastDecisionNote: reason,
    };
  });
  const entry: GovernanceAuditEntry = {
    id: `AUD-${Date.now()}`,
    domain: "kyb",
    targetId: input.caseId,
    action: `KYB_${input.decision.toUpperCase()}`,
    actor: input.actor,
    reason:
      input.decision === "approved"
        ? `${reason} | Reviewer attested: UBO verified; sanctions clear; payment underwriting approved; all KYB documents verified.`
        : reason,
    timestamp: now,
  };
  return {
    ...state,
    kybCases: nextCases,
    auditLog: [entry, ...state.auditLog],
  };
}

export function advanceEngineRollout(
  state: PlatformKybStatusState,
  input: {
    version: string;
    nextStage: RolloutStage;
    rolloutPct: number;
    reason: string;
    actor: string;
    now?: string;
  },
): PlatformKybStatusState {
  const reason = validateReason(input.reason);
  const now = input.now ?? new Date().toISOString();
  const clampedPct = Math.max(0, Math.min(100, Math.round(input.rolloutPct)));
  const found = state.engineReleases.some((r) => r.version === input.version);
  if (!found) {
    throw new Error(`Rule engine release ${input.version} not found.`);
  }
  const effectivePct = input.nextStage === "rolled_back" ? 0 : clampedPct;
  const nextReleases = state.engineReleases.map((r) =>
    r.version === input.version
      ? {
          ...r,
          stage: input.nextStage,
          rolloutPct: effectivePct,
          updatedBy: input.actor,
        }
      : r,
  );
  const entry: GovernanceAuditEntry = {
    id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    domain: "engine_rollout",
    targetId: input.version,
    action: `ROLLOUT_${input.nextStage.toUpperCase()}_${effectivePct}%`,
    actor: input.actor,
    reason,
    timestamp: now,
  };
  return {
    ...state,
    engineReleases: nextReleases,
    auditLog: [entry, ...state.auditLog],
  };
}

export function pinTenantToEngineVersion(
  state: PlatformKybStatusState,
  input: {
    tenantId: string;
    version: string;
    reason: string;
    actor: string;
    now?: string;
  },
): PlatformKybStatusState {
  const reason = validateReason(input.reason);
  const now = input.now ?? new Date().toISOString();
  const found = state.engineReleases.some((r) => r.version === input.version);
  if (!found) {
    throw new Error(`Rule engine release ${input.version} not found.`);
  }
  const nextReleases = state.engineReleases.map((r) => {
    const withoutTenant = r.pinnedTenantIds.filter((id) => id !== input.tenantId);
    if (r.version === input.version) {
      return {
        ...r,
        pinnedTenantIds: [...withoutTenant, input.tenantId],
        updatedBy: input.actor,
      };
    }
    return { ...r, pinnedTenantIds: withoutTenant };
  });
  const entry: GovernanceAuditEntry = {
    id: `AUD-${Date.now()}`,
    domain: "engine_rollout",
    targetId: `${input.tenantId}@${input.version}`,
    action: "TENANT_ENGINE_PINNED",
    actor: input.actor,
    reason,
    timestamp: now,
  };
  return {
    ...state,
    engineReleases: nextReleases,
    auditLog: [entry, ...state.auditLog],
  };
}

export function updateComponentHealth(
  state: PlatformKybStatusState,
  input: {
    componentId: string;
    status: ComponentHealth;
    reason: string;
    actor: string;
    now?: string;
  },
): PlatformKybStatusState {
  const reason = validateReason(input.reason);
  const now = input.now ?? new Date().toISOString();
  const found = state.components.some((c) => c.id === input.componentId);
  if (!found) {
    throw new Error(`Status component ${input.componentId} not found.`);
  }
  const nextComponents = state.components.map((c) =>
    c.id === input.componentId
      ? { ...c, status: input.status, updatedAt: now }
      : c,
  );
  const entry: GovernanceAuditEntry = {
    id: `AUD-${Date.now()}`,
    domain: "status_page",
    targetId: input.componentId,
    action: `COMPONENT_${input.status.toUpperCase()}`,
    actor: input.actor,
    reason,
    timestamp: now,
  };
  return {
    ...state,
    components: nextComponents,
    auditLog: [entry, ...state.auditLog],
  };
}

export function publishStatusIncident(
  state: PlatformKybStatusState,
  input: {
    title: string;
    severity: IncidentSeverity;
    affectedComponentIds: string[];
    message: string;
    actor: string;
    now?: string;
  },
): PlatformKybStatusState {
  const title = input.title.trim();
  if (title.length < 4) {
    throw new Error("Incident title must be at least 4 characters.");
  }
  const message = validateReason(input.message);
  const now = input.now ?? new Date().toISOString();
  const incident: StatusIncident = {
    id: `INC-${Math.floor(4103 + state.incidents.length * 7)}`,
    title,
    severity: input.severity,
    status: "investigating",
    affectedComponentIds: input.affectedComponentIds,
    message,
    createdAt: now,
    updatedAt: now,
    author: input.actor,
  };
  const degradedHealth: ComponentHealth =
    input.severity === "critical"
      ? "major_outage"
      : input.severity === "major"
        ? "partial_outage"
        : "degraded";
  const nextComponents = state.components.map((c) =>
    input.affectedComponentIds.includes(c.id)
      ? { ...c, status: degradedHealth, updatedAt: now }
      : c,
  );
  const entry: GovernanceAuditEntry = {
    id: `AUD-${Date.now()}`,
    domain: "status_page",
    targetId: incident.id,
    action: "INCIDENT_PUBLISHED",
    actor: input.actor,
    reason: title,
    timestamp: now,
  };
  return {
    ...state,
    components: nextComponents,
    incidents: [incident, ...state.incidents],
    auditLog: [entry, ...state.auditLog],
  };
}

export function resolveStatusIncident(
  state: PlatformKybStatusState,
  input: {
    incidentId: string;
    resolutionNote: string;
    actor: string;
    now?: string;
  },
): PlatformKybStatusState {
  const note = validateReason(input.resolutionNote);
  const now = input.now ?? new Date().toISOString();
  const target = state.incidents.find((i) => i.id === input.incidentId);
  if (!target) {
    throw new Error(`Incident ${input.incidentId} not found.`);
  }
  const nextIncidents = state.incidents.map((i) =>
    i.id === input.incidentId
      ? {
          ...i,
          status: "resolved" as const,
          message: `${i.message}\n\nResolution (${now.slice(0, 16).replace("T", " ")} UTC): ${note}`,
          updatedAt: now,
          resolvedAt: now,
        }
      : i,
  );
  const stillAffected = new Set(
    nextIncidents
      .filter((i) => i.status !== "resolved")
      .flatMap((i) => i.affectedComponentIds),
  );
  const nextComponents = state.components.map((c) =>
    target.affectedComponentIds.includes(c.id) && !stillAffected.has(c.id)
      ? { ...c, status: "operational" as const, updatedAt: now }
      : c,
  );
  const entry: GovernanceAuditEntry = {
    id: `AUD-${Date.now()}`,
    domain: "status_page",
    targetId: input.incidentId,
    action: "INCIDENT_RESOLVED",
    actor: input.actor,
    reason: note,
    timestamp: now,
  };
  return {
    ...state,
    components: nextComponents,
    incidents: nextIncidents,
    auditLog: [entry, ...state.auditLog],
  };
}

export function buildPublicStatusFeedJson(state: PlatformKybStatusState): string {
  const activeIncidents = state.incidents.filter((i) => i.status !== "resolved");
  const worstStatus: ComponentHealth = state.components.some(
    (c) => c.status === "major_outage",
  )
    ? "major_outage"
    : state.components.some((c) => c.status === "partial_outage")
      ? "partial_outage"
      : state.components.some((c) => c.status === "degraded")
        ? "degraded"
        : "operational";

  return JSON.stringify(
    {
      schema: "pfaas.public-status.v1",
      generatedAt: new Date().toISOString(),
      overallStatus: worstStatus,
      activeIncidentCount: activeIncidents.length,
      components: state.components,
      incidents: state.incidents,
    },
    null,
    2,
  );
}

// ── Reactive client store (SSR-safe useSyncExternalStore) ──

const SERVER_SNAPSHOT = createSeedPlatformKybStatusState();
let memoryState: PlatformKybStatusState | null = null;
const listeners = new Set<() => void>();

function hydrateKybCases(
  stored: TenantKybCase[],
  seedCases: TenantKybCase[],
): TenantKybCase[] {
  const seedById = new Map(seedCases.map((c) => [c.id, c]));
  return stored.map((c, idx) => {
    const seed = seedById.get(c.id);
    return {
      ...seed,
      ...c,
      applicationCode:
        c.applicationCode ??
        seed?.applicationCode ??
        buildApplicationCode(c.tenantName, 9050 + idx * 7, c.registrationNumber || c.id),
      documents: c.documents && c.documents.length > 0 ? c.documents : seed?.documents,
    };
  });
}

function readClientState(): PlatformKybStatusState {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  if (memoryState) return memoryState;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlatformKybStatusState>;
      if (Array.isArray(parsed.kybCases) && Array.isArray(parsed.engineReleases)) {
        const seed = createSeedPlatformKybStatusState();
        memoryState = {
          ...seed,
          ...parsed,
          kybCases: hydrateKybCases(parsed.kybCases, seed.kybCases),
        };
        return memoryState;
      }
    }
  } catch {
    // Ignore storage read errors and fall back to seed
  }
  memoryState = createSeedPlatformKybStatusState();
  return memoryState;
}

function writeClientState(next: PlatformKybStatusState) {
  memoryState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  listeners.forEach((l) => l());
}

export function unpinTenantFromEngineVersion(
  state: PlatformKybStatusState,
  input: {
    tenantId: string;
    reason: string;
    actor: string;
    now?: string;
  },
): PlatformKybStatusState {
  const reason = validateReason(input.reason);
  const now = input.now ?? new Date().toISOString();
  const nextReleases = state.engineReleases.map((r) => ({
    ...r,
    pinnedTenantIds: r.pinnedTenantIds.filter((id) => id !== input.tenantId),
  }));
  const entry: GovernanceAuditEntry = {
    id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    domain: "engine_rollout",
    targetId: input.tenantId,
    action: `TENANT_UNPINNED`,
    actor: input.actor,
    reason,
    timestamp: now,
  };
  return {
    ...state,
    engineReleases: nextReleases,
    auditLog: [entry, ...state.auditLog],
  };
}

export function subscribePlatformKybStatus(listener: () => void): () => void {
  listeners.add(listener);
  const handleStorage = (ev: StorageEvent) => {
    if (!ev.key || ev.key === STORAGE_KEY) {
      memoryState = null;
      listener();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

export function getPlatformKybStatusSnapshot(): PlatformKybStatusState {
  return readClientState();
}

export function getPlatformKybStatusServerSnapshot(): PlatformKybStatusState {
  return SERVER_SNAPSHOT;
}

export function mutatePlatformKybStatus(
  updater: (prev: PlatformKybStatusState) => PlatformKybStatusState,
): PlatformKybStatusState {
  const next = updater(readClientState());
  writeClientState(next);
  return next;
}

/**
 * Persists a new self-serve prop firm KYB application directly into the
 * platform KYB underwriting queue (status: "pending" / Pending Review).
 */
export function submitTenantKybApplication(
  input: TenantKybApplicationInput,
): TenantKybCase {
  const { state, created } = applyTenantKybApplication(readClientState(), input);
  writeClientState(state);
  return created;
}

/**
 * Looks up a prop firm KYB application by human-friendly applicationCode
 * (e.g., APP-BETA-2026) or KYB case ID (e.g., KYB-9038).
 */
export function findTenantKybApplicationByCode(
  codeOrId: string,
): TenantKybCase | undefined {
  return findTenantKybApplicationByCodeInState(readClientState(), codeOrId);
}

/**
 * Re-uploads a rejected/action-required KYB document, clearing its rejection
 * reason, moving it to "pending", and moving the case back to "pending"
 * (Under Review) so Super-Admin KYB review queue reflects the resubmission.
 */
export function resubmitTenantKybDocument(
  caseId: string,
  docId: string,
  newFileName: string,
  checksum: string,
  sizeLabel?: string,
): TenantKybCase {
  const { state, updated } = applyResubmitTenantKybDocument(readClientState(), {
    caseId,
    docId,
    newFileName,
    checksum,
    sizeLabel,
  });
  writeClientState(state);
  return updated;
}
