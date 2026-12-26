import {
  computeCertFingerprint,
  createDefaultCertFields,
  createSeedGlobalTemplates,
  DEFAULT_PLATFORM_CERT_POLICY,
  generateVerificationCode,
  PLATFORM_CERT_LEDGER_STORAGE_KEY,
  PLATFORM_CERT_POLICY_STORAGE_KEY,
  PLATFORM_CERT_TEMPLATES_STORAGE_KEY,
  validateCertTemplate,
  type CertTemplateRecord,
  type CertThemePreset,
  type CertTriggerEvent,
  type CertType,
  type IssuedCertificateRecord,
  type PlatformCertPolicy,
} from "@pfaas/platform-core";
import { recordAudit } from "@/lib/platform/console-store";

export interface PlatformCertAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
}

export interface PlatformCertState {
  templates: CertTemplateRecord[];
  ledger: IssuedCertificateRecord[];
  policy: PlatformCertPolicy;
  audit: PlatformCertAuditEntry[];
}

export interface TenantCertAdoptionRow {
  tenantId: string;
  tenantName: string;
  totalIssued: number;
  activeCount: number;
  revokedCount: number;
  verifications: number;
  lastIssuedAt: string;
}

const AUDIT_KEY = "pfaas_platform_cert_audit_v1";

function createSeedLedger(): IssuedCertificateRecord[] {
  const rows: Array<
    Omit<IssuedCertificateRecord, "fingerprint"> & { fingerprint?: string }
  > = [
    {
      id: "PCERT-9001",
      verificationCode: "CERT-7A9C-4F12",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital Funding",
      templateId: "gtpl-funded-gold",
      templateName: "Official Funded Trader (Classic Gold)",
      certType: "funded_trader",
      traderId: "tr-101",
      traderName: "Elena Rostova",
      traderEmail: "elena.rostova@alpha-traders.io",
      accountId: "ALP-100K-8821",
      accountSize: "$100,000",
      challengeName: "2-Step Pro Evaluation",
      payoutAmount: "$0.00",
      profitSplit: "85%",
      metricDisplay: "$100,000 Funded Account",
      status: "active",
      issuedAt: "2026-04-10T14:22:00.000Z",
      issuedBy: "Automated Milestone Engine",
      emailSentCount: 1,
      lastEmailSentAt: "2026-04-10T14:22:15.000Z",
      verificationCount: 19,
    },
    {
      id: "PCERT-9002",
      verificationCode: "CERT-3E1B-90D4",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital Funding",
      templateId: "gtpl-payout-obsidian",
      templateName: "Verified Profit Payout (Obsidian Exec)",
      certType: "payout",
      traderId: "tr-104",
      traderName: "Marcus Chen",
      traderEmail: "m.chen@alpha-traders.io",
      accountId: "ALP-200K-7410",
      accountSize: "$200,000",
      challengeName: "2-Step Elite",
      payoutAmount: "$14,820.00",
      profitSplit: "90%",
      metricDisplay: "$14,820.00 Profit Payout",
      status: "active",
      issuedAt: "2026-04-09T11:05:00.000Z",
      issuedBy: "Treasury Settlement Desk",
      emailSentCount: 2,
      lastEmailSentAt: "2026-04-09T11:30:00.000Z",
      verificationCount: 42,
    },
    {
      id: "PCERT-9003",
      verificationCode: "CERT-8F40-2B6E",
      tenantId: "tenant-beta",
      tenantName: "Beta Quant Prop",
      templateId: "gtpl-phase-emerald",
      templateName: "Evaluation Phase Passed (Emerald Inst.)",
      certType: "phase_pass",
      traderId: "tr-208",
      traderName: "Priya Nair",
      traderEmail: "priya.nair@betaquant.co",
      accountId: "BQP-50K-3309",
      accountSize: "$50,000",
      challengeName: "1-Step Quant Sprint",
      payoutAmount: "$0.00",
      profitSplit: "80%",
      metricDisplay: "Phase 1 Passed (+10.4%)",
      status: "active",
      issuedAt: "2026-04-08T17:45:00.000Z",
      issuedBy: "Automated Milestone Engine",
      emailSentCount: 1,
      lastEmailSentAt: "2026-04-08T17:45:12.000Z",
      verificationCount: 7,
    },
    {
      id: "PCERT-9004",
      verificationCode: "CERT-5C2D-19A7",
      tenantId: "tenant-beta",
      tenantName: "Beta Quant Prop",
      templateId: "gtpl-payout-obsidian",
      templateName: "Verified Profit Payout (Obsidian Exec)",
      certType: "payout",
      traderId: "tr-219",
      traderName: "Lukas Meyer",
      traderEmail: "lukas.meyer@betaquant.co",
      accountId: "BQP-100K-6188",
      accountSize: "$100,000",
      challengeName: "2-Step Quant Standard",
      payoutAmount: "$6,340.00",
      profitSplit: "80%",
      metricDisplay: "$6,340.00 Profit Payout",
      status: "revoked",
      issuedAt: "2026-04-04T09:10:00.000Z",
      issuedBy: "Beta Payout Ops",
      revokedAt: "2026-04-06T16:15:00.000Z",
      revokedBy: "Platform Risk & Compliance",
      revokedReason: "Reversed payout due to correlated copy-trading breach & chargeback dispute",
      emailSentCount: 1,
      lastEmailSentAt: "2026-04-04T09:10:08.000Z",
      verificationCount: 11,
    },
    {
      id: "PCERT-9005",
      verificationCode: "CERT-9D71-6E03",
      tenantId: "tenant-gamma",
      tenantName: "Gamma Institutional",
      templateId: "gtpl-funded-gold",
      templateName: "Official Funded Trader (Classic Gold)",
      certType: "funded_trader",
      traderId: "tr-305",
      traderName: "Sofia Al-Mansoor",
      traderEmail: "sofia@gamma-desk.ae",
      accountId: "GAM-400K-1120",
      accountSize: "$400,000",
      challengeName: "Institutional Allocation",
      payoutAmount: "$0.00",
      profitSplit: "90%",
      metricDisplay: "$400,000 Institutional Funded",
      status: "active",
      issuedAt: "2026-04-07T08:00:00.000Z",
      issuedBy: "Gamma Desk Director",
      emailSentCount: 1,
      lastEmailSentAt: "2026-04-07T08:00:20.000Z",
      verificationCount: 28,
    },
    {
      id: "PCERT-9006",
      verificationCode: "CERT-2A88-C419",
      tenantId: "tenant-gamma",
      tenantName: "Gamma Institutional",
      templateId: "gtpl-comp-trophy",
      templateName: "Championship Podium Award (Slate Bronze)",
      certType: "competition_winner",
      traderId: "tr-312",
      traderName: "Kenji Takahashi",
      traderEmail: "kenji@gamma-desk.ae",
      accountId: "GAM-COMP-9902",
      accountSize: "$100,000",
      challengeName: "Q1 Global FX Cup — 1st Place",
      payoutAmount: "$5,000.00",
      profitSplit: "100%",
      metricDisplay: "1st Place · +38.6% Return",
      status: "active",
      issuedAt: "2026-04-01T19:00:00.000Z",
      issuedBy: "Competition Ops",
      emailSentCount: 1,
      lastEmailSentAt: "2026-04-01T19:01:00.000Z",
      verificationCount: 64,
    },
  ];

  return rows.map((row) => ({
    ...row,
    fingerprint: computeCertFingerprint({
      id: row.id,
      verificationCode: row.verificationCode,
      traderEmail: row.traderEmail,
      certType: row.certType,
      issuedAt: row.issuedAt,
      metricDisplay: row.metricDisplay,
    }),
  }));
}

function createInitialState(): PlatformCertState {
  return {
    templates: createSeedGlobalTemplates(),
    ledger: createSeedLedger(),
    policy: { ...DEFAULT_PLATFORM_CERT_POLICY },
    audit: [
      {
        id: "pca-1",
        timestamp: "2026-04-08T14:20:00.000Z",
        actor: "Platform Design Team",
        action: "template.published",
        target: "Official Funded Trader (Classic Gold)",
        detail: "Published v3 global master template to all subscribed prop firms.",
      },
      {
        id: "pca-2",
        timestamp: "2026-04-06T16:15:00.000Z",
        actor: "Platform Risk & Compliance",
        action: "certificate.revoked",
        target: "PCERT-9004",
        detail: "Emergency cross-tenant takedown on Beta Quant Prop payout credential.",
      },
    ],
  };
}

const SERVER_SNAPSHOT: PlatformCertState = createInitialState();
let memoryState: PlatformCertState | null = null;
const listeners = new Set<() => void>();

function readFromStorage(): PlatformCertState {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  try {
    const rawTemplates = window.localStorage.getItem(PLATFORM_CERT_TEMPLATES_STORAGE_KEY);
    const rawLedger = window.localStorage.getItem(PLATFORM_CERT_LEDGER_STORAGE_KEY);
    const rawPolicy = window.localStorage.getItem(PLATFORM_CERT_POLICY_STORAGE_KEY);
    const rawAudit = window.localStorage.getItem(AUDIT_KEY);
    const seed = createInitialState();

    const templates = rawTemplates
      ? (JSON.parse(rawTemplates) as CertTemplateRecord[])
      : seed.templates;
    const ledger = rawLedger
      ? (JSON.parse(rawLedger) as IssuedCertificateRecord[])
      : seed.ledger;
    const policy = rawPolicy
      ? ({ ...seed.policy, ...(JSON.parse(rawPolicy) as Partial<PlatformCertPolicy>) })
      : seed.policy;
    const audit = rawAudit
      ? (JSON.parse(rawAudit) as PlatformCertAuditEntry[])
      : seed.audit;

    if (!rawTemplates) {
      window.localStorage.setItem(PLATFORM_CERT_TEMPLATES_STORAGE_KEY, JSON.stringify(templates));
    }
    if (!rawPolicy) {
      window.localStorage.setItem(PLATFORM_CERT_POLICY_STORAGE_KEY, JSON.stringify(policy));
    }
    return { templates, ledger, policy, audit };
  } catch {
    return createInitialState();
  }
}

function writeState(next: PlatformCertState): void {
  memoryState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        PLATFORM_CERT_TEMPLATES_STORAGE_KEY,
        JSON.stringify(next.templates),
      );
      window.localStorage.setItem(
        PLATFORM_CERT_LEDGER_STORAGE_KEY,
        JSON.stringify(next.ledger),
      );
      window.localStorage.setItem(
        PLATFORM_CERT_POLICY_STORAGE_KEY,
        JSON.stringify(next.policy),
      );
      window.localStorage.setItem(AUDIT_KEY, JSON.stringify(next.audit.slice(0, 80)));
    } catch {
      // Ignore storage quota errors in restricted sandboxes
    }
  }
  for (const l of listeners) l();
}

export function getPlatformCertsSnapshot(): PlatformCertState {
  if (!memoryState) {
    memoryState = readFromStorage();
  }
  return memoryState;
}

export function getPlatformCertsServerSnapshot(): PlatformCertState {
  return SERVER_SNAPSHOT;
}

export function subscribePlatformCerts(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined") {
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === PLATFORM_CERT_TEMPLATES_STORAGE_KEY ||
        e.key === PLATFORM_CERT_LEDGER_STORAGE_KEY ||
        e.key === PLATFORM_CERT_POLICY_STORAGE_KEY ||
        e.key === AUDIT_KEY
      ) {
        memoryState = readFromStorage();
        listener();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => listeners.delete(listener);
}

export function resetPlatformCertsStore(): void {
  memoryState = createInitialState();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(PLATFORM_CERT_TEMPLATES_STORAGE_KEY);
      window.localStorage.removeItem(PLATFORM_CERT_LEDGER_STORAGE_KEY);
      window.localStorage.removeItem(PLATFORM_CERT_POLICY_STORAGE_KEY);
      window.localStorage.removeItem(AUDIT_KEY);
    } catch {
      // noop
    }
  }
  for (const l of listeners) l();
}

function appendAudit(
  state: PlatformCertState,
  actor: string,
  action: string,
  target: string,
  detail: string,
): PlatformCertAuditEntry[] {
  const entry: PlatformCertAuditEntry = {
    id: `pca-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actor,
    action,
    target,
    detail,
  };
  if (typeof window !== "undefined") {
    try {
      recordAudit({
        actor,
        action: `cert.${action}`,
        target,
        detail,
        severity: action.includes("revoked") || action.includes("deleted") ? "warning" : "info",
      });
    } catch {
      /* ignore in isolated unit tests */
    }
  }
  return [entry, ...state.audit].slice(0, 80);
}

export interface CreateGlobalTemplateInput {
  name: string;
  description: string;
  certType: CertType;
  triggerEvent: CertTriggerEvent;
  theme: CertThemePreset;
  publishedToFirms: boolean;
  active?: boolean;
  autoIssueOnTrigger?: boolean;
  signatoryName?: string;
  signatoryTitle?: string;
  signatoryStyle?: "script" | "serif" | "minimal";
  qrEnabled?: boolean;
  customBackgroundDataUrl?: string;
  actor: string;
}

export function createGlobalCertTemplate(
  input: CreateGlobalTemplateInput,
): { ok: true; template: CertTemplateRecord } | { ok: false; errors: string[] } {
  const state = getPlatformCertsSnapshot();
  const now = new Date().toISOString();
  const candidate: CertTemplateRecord = {
    id: `gtpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    description: input.description.trim(),
    certType: input.certType,
    triggerEvent: input.triggerEvent,
    theme: input.theme,
    scope: "platform_global",
    publishedToFirms: input.publishedToFirms,
    version: 1,
    active: input.active ?? true,
    autoIssueOnTrigger: input.autoIssueOnTrigger ?? true,
    customBackgroundDataUrl: input.customBackgroundDataUrl,
    fields: createDefaultCertFields(input.certType, input.theme),
    qr: {
      enabled: state.policy.mandatoryQrSeal ? true : (input.qrEnabled ?? true),
      x: 83,
      y: 77,
      size: 112,
      showLabel: true,
    },
    signatory: {
      enabled: true,
      name: input.signatoryName?.trim() || "Marcus Vance",
      title: input.signatoryTitle?.trim() || "Chief Risk & Allocation Officer",
      signatureStyle: input.signatoryStyle ?? "script",
    },
    updatedAt: now,
    updatedBy: input.actor,
  };

  const validation = validateCertTemplate(candidate);
  if (!validation.valid) {
    return { ok: false, errors: validation.errors };
  }

  writeState({
    ...state,
    templates: [candidate, ...state.templates],
    audit: appendAudit(
      state,
      input.actor,
      "template.created",
      candidate.name,
      `Created global master template (${candidate.theme})${candidate.publishedToFirms ? " and published to firms" : ""}.`,
    ),
  });
  return { ok: true, template: candidate };
}

export function updateGlobalCertTemplate(
  id: string,
  patch: Partial<CertTemplateRecord>,
  actor: string,
): { ok: true; template: CertTemplateRecord } | { ok: false; errors: string[] } {
  const state = getPlatformCertsSnapshot();
  const existing = state.templates.find((t) => t.id === id);
  if (!existing) {
    return { ok: false, errors: ["Template not found."] };
  }
  const updated: CertTemplateRecord = {
    ...existing,
    ...patch,
    id: existing.id,
    scope: "platform_global",
    qr: state.policy.mandatoryQrSeal
      ? { ...(patch.qr ?? existing.qr), enabled: true }
      : (patch.qr ?? existing.qr),
    version: existing.version + 1,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  const validation = validateCertTemplate(updated);
  if (!validation.valid) {
    return { ok: false, errors: validation.errors };
  }
  writeState({
    ...state,
    templates: state.templates.map((t) => (t.id === id ? updated : t)),
    audit: appendAudit(
      state,
      actor,
      "template.updated",
      updated.name,
      `Saved v${updated.version} of global master template.`,
    ),
  });
  return { ok: true, template: updated };
}

export function cloneGlobalCertTemplate(id: string, actor: string): CertTemplateRecord | null {
  const state = getPlatformCertsSnapshot();
  const src = state.templates.find((t) => t.id === id);
  if (!src) return null;
  const copy: CertTemplateRecord = {
    ...src,
    id: `gtpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `${src.name} (Copy)`,
    publishedToFirms: false,
    version: 1,
    fields: src.fields.map((f) => ({ ...f })),
    qr: { ...src.qr },
    signatory: { ...src.signatory },
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  writeState({
    ...state,
    templates: [copy, ...state.templates],
    audit: appendAudit(state, actor, "template.cloned", copy.name, `Cloned from ${src.name}.`),
  });
  return copy;
}

export function toggleGlobalTemplatePublished(
  id: string,
  published: boolean,
  actor: string,
): CertTemplateRecord | null {
  const state = getPlatformCertsSnapshot();
  const existing = state.templates.find((t) => t.id === id);
  if (!existing) return null;
  const updated: CertTemplateRecord = {
    ...existing,
    publishedToFirms: published,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  writeState({
    ...state,
    templates: state.templates.map((t) => (t.id === id ? updated : t)),
    audit: appendAudit(
      state,
      actor,
      published ? "template.published" : "template.unpublished",
      updated.name,
      published
        ? "Published global template for all prop firm workspaces."
        : "Withdrew template from new prop firm syncs.",
    ),
  });
  return updated;
}

export function deleteGlobalCertTemplate(id: string, actor: string): boolean {
  const state = getPlatformCertsSnapshot();
  const existing = state.templates.find((t) => t.id === id);
  if (!existing) return false;
  writeState({
    ...state,
    templates: state.templates.filter((t) => t.id !== id),
    audit: appendAudit(
      state,
      actor,
      "template.deleted",
      existing.name,
      `Removed global master template ${existing.id}.`,
    ),
  });
  return true;
}

export interface IssueCrossTenantCertInput {
  tenantId: string;
  tenantName: string;
  templateId: string;
  traderName: string;
  traderEmail: string;
  accountId: string;
  accountSize: string;
  challengeName: string;
  payoutAmount?: string;
  profitSplit?: string;
  metricDisplay: string;
  notes?: string;
  actor: string;
}

export function issueCrossTenantCertificate(
  input: IssueCrossTenantCertInput,
): { ok: true; certificate: IssuedCertificateRecord } | { ok: false; error: string } {
  if (!input.traderName.trim() || !input.traderEmail.trim()) {
    return { ok: false, error: "Trader name and email are required." };
  }
  const state = getPlatformCertsSnapshot();
  const tpl = state.templates.find((t) => t.id === input.templateId) ?? state.templates[0];
  if (!tpl) {
    return { ok: false, error: "Select a valid certificate template." };
  }
  const now = new Date().toISOString();
  const id = `PCERT-${Math.floor(1000 + Math.random() * 8999)}`;
  const verificationCode = generateVerificationCode(`${id}-${input.traderEmail}-${now}`);
  const fingerprint = computeCertFingerprint({
    id,
    verificationCode,
    traderEmail: input.traderEmail,
    certType: tpl.certType,
    issuedAt: now,
    metricDisplay: input.metricDisplay.trim(),
  });
  const expiresAt =
    state.policy.defaultExpiryDays > 0
      ? new Date(Date.now() + state.policy.defaultExpiryDays * 86_400_000).toISOString()
      : undefined;

  const cert: IssuedCertificateRecord = {
    id,
    verificationCode,
    fingerprint,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    templateId: tpl.id,
    templateName: tpl.name,
    certType: tpl.certType,
    traderId: `tr-${Math.floor(1000 + Math.random() * 9000)}`,
    traderName: input.traderName.trim(),
    traderEmail: input.traderEmail.trim(),
    accountId: input.accountId.trim() || "ACC-MANUAL",
    accountSize: input.accountSize.trim() || "$100,000",
    challengeName: input.challengeName.trim() || "Evaluation Program",
    payoutAmount: input.payoutAmount?.trim() || "$0.00",
    profitSplit: input.profitSplit?.trim() || "80%",
    metricDisplay: input.metricDisplay.trim() || "$100,000 Funded",
    status: "active",
    issuedAt: now,
    issuedBy: input.actor,
    expiresAt,
    emailSentCount: 1,
    lastEmailSentAt: now,
    verificationCount: 0,
    notes: input.notes?.trim() || undefined,
  };

  writeState({
    ...state,
    ledger: [cert, ...state.ledger],
    audit: appendAudit(
      state,
      input.actor,
      "certificate.issued",
      `${cert.id} (${cert.tenantName})`,
      `Issued ${cert.templateName} to ${cert.traderName} (${cert.verificationCode}).`,
    ),
  });
  return { ok: true, certificate: cert };
}

export function revokeCrossTenantCertificate(
  id: string,
  reason: string,
  actor: string,
): { ok: true; certificate: IssuedCertificateRecord } | { ok: false; error: string } {
  const state = getPlatformCertsSnapshot();
  const existing = state.ledger.find((c) => c.id === id);
  if (!existing) return { ok: false, error: "Certificate not found." };
  if (state.policy.requireReasonOnRevoke && reason.trim().length < 5) {
    return {
      ok: false,
      error: "Governance policy requires a revocation reason (minimum 5 characters).",
    };
  }
  const updated: IssuedCertificateRecord = {
    ...existing,
    status: "revoked",
    revokedAt: new Date().toISOString(),
    revokedBy: actor,
    revokedReason: reason.trim() || "Revoked by platform governance",
  };
  writeState({
    ...state,
    ledger: state.ledger.map((c) => (c.id === id ? updated : c)),
    audit: appendAudit(
      state,
      actor,
      "certificate.revoked",
      `${updated.id} (${updated.tenantName})`,
      `Revoked credential for ${updated.traderName}: ${updated.revokedReason}`,
    ),
  });
  return { ok: true, certificate: updated };
}

export function reinstateCrossTenantCertificate(
  id: string,
  actor: string,
): IssuedCertificateRecord | null {
  const state = getPlatformCertsSnapshot();
  const existing = state.ledger.find((c) => c.id === id);
  if (!existing) return null;
  const updated: IssuedCertificateRecord = {
    ...existing,
    status: "active",
    revokedAt: undefined,
    revokedBy: undefined,
    revokedReason: undefined,
  };
  writeState({
    ...state,
    ledger: state.ledger.map((c) => (c.id === id ? updated : c)),
    audit: appendAudit(
      state,
      actor,
      "certificate.reinstated",
      `${updated.id} (${updated.tenantName})`,
      `Reinstated credential for ${updated.traderName}.`,
    ),
  });
  return updated;
}

export function updatePlatformCertPolicy(
  patch: Partial<PlatformCertPolicy>,
  actor: string,
): PlatformCertPolicy {
  const state = getPlatformCertsSnapshot();
  const nextPolicy: PlatformCertPolicy = {
    ...state.policy,
    ...patch,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  const nextTemplates = nextPolicy.mandatoryQrSeal
    ? state.templates.map((t) => ({ ...t, qr: { ...t.qr, enabled: true } }))
    : state.templates;

  writeState({
    ...state,
    policy: nextPolicy,
    templates: nextTemplates,
    audit: appendAudit(
      state,
      actor,
      "policy.updated",
      "Global Certificate Trust Policy",
      `Updated verification domain (${nextPolicy.verificationDomainPattern}) and trust controls.`,
    ),
  });
  return nextPolicy;
}

export function getTenantCertificateSummary(state: PlatformCertState): TenantCertAdoptionRow[] {
  const map = new Map<string, TenantCertAdoptionRow>();
  for (const cert of state.ledger) {
    const existing = map.get(cert.tenantId);
    if (!existing) {
      map.set(cert.tenantId, {
        tenantId: cert.tenantId,
        tenantName: cert.tenantName,
        totalIssued: 1,
        activeCount: cert.status === "active" ? 1 : 0,
        revokedCount: cert.status === "revoked" ? 1 : 0,
        verifications: cert.verificationCount,
        lastIssuedAt: cert.issuedAt,
      });
    } else {
      existing.totalIssued += 1;
      if (cert.status === "active") existing.activeCount += 1;
      if (cert.status === "revoked") existing.revokedCount += 1;
      existing.verifications += cert.verificationCount;
      if (cert.issuedAt > existing.lastIssuedAt) {
        existing.lastIssuedAt = cert.issuedAt;
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.totalIssued - a.totalIssued);
}
