import { emitLifecycle } from "@pfaas/lifecycle";
import {
  BUILTIN_CERT_FONTS,
  computeCertFingerprint,
  createDefaultCertFields,
  createSeedGlobalTemplates,
  DEFAULT_PLATFORM_CERT_POLICY,
  generateVerificationCode,
  PLATFORM_CERT_POLICY_STORAGE_KEY,
  PLATFORM_CERT_TEMPLATES_STORAGE_KEY,
  PROP_CERT_FONTS_STORAGE_KEY,
  PROP_CERT_ISSUED_STORAGE_KEY,
  PROP_CERT_TEMPLATES_STORAGE_KEY,
  validateCertTemplate,
  type CertFontRecord,
  type CertTemplateRecord,
  type CertThemePreset,
  type CertTriggerEvent,
  type CertType,
  type IssuedCertificateRecord,
  type PlatformCertPolicy,
} from "@pfaas/platform-core";

export interface PropCertState {
  templates: CertTemplateRecord[];
  globalCatalog: CertTemplateRecord[];
  issued: IssuedCertificateRecord[];
  fonts: CertFontRecord[];
  policy: PlatformCertPolicy;
}

function createSeedFirmTemplates(): CertTemplateRecord[] {
  const globals = createSeedGlobalTemplates().filter((t) => t.publishedToFirms);
  const adopted: CertTemplateRecord[] = globals.map((g, idx) => ({
    ...g,
    id: `ftpl-${idx + 1}`,
    scope: "firm_local",
    sourceGlobalId: g.id,
    fields: g.fields.map((f) => ({ ...f })),
    qr: { ...g.qr },
    signatory: { ...g.signatory },
  }));

  adopted.push({
    id: "ftpl-scaling",
    name: "Capital Scaling Milestone (Firm Edition)",
    description:
      "Awarded when a funded trader qualifies for a 25% institutional capital allocation scale-up.",
    certType: "scaling_milestone",
    triggerEvent: "scaling.upgraded",
    theme: "championship-trophy",
    scope: "firm_local",
    publishedToFirms: false,
    version: 1,
    active: true,
    autoIssueOnTrigger: true,
    fields: createDefaultCertFields("scaling_milestone", "championship-trophy"),
    qr: { enabled: true, x: 83, y: 77, size: 112, showLabel: true },
    signatory: {
      enabled: true,
      name: "Claire Henderson",
      title: "Managing Director, Trader Allocations",
      signatureStyle: "serif",
    },
    updatedAt: "2026-04-07T15:10:00.000Z",
    updatedBy: "Firm Operations",
  });

  return adopted;
}

function createSeedIssued(): IssuedCertificateRecord[] {
  const base: Array<Omit<IssuedCertificateRecord, "fingerprint">> = [
    {
      id: "CERT-4101",
      verificationCode: "CERT-7A9C-4F12",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital Funding",
      templateId: "ftpl-1",
      templateName: "Official Funded Trader (Classic Gold)",
      certType: "funded_trader",
      traderId: "u-101",
      traderName: "Elena Rostova",
      traderEmail: "elena.rostova@traders.io",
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
      lastEmailSentAt: "2026-04-10T14:22:12.000Z",
      verificationCount: 19,
    },
    {
      id: "CERT-4102",
      verificationCode: "CERT-3E1B-90D4",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital Funding",
      templateId: "ftpl-2",
      templateName: "Verified Profit Payout (Obsidian Exec)",
      certType: "payout",
      traderId: "u-104",
      traderName: "Marcus Chen",
      traderEmail: "marcus.chen@traders.io",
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
      id: "CERT-4103",
      verificationCode: "CERT-8F40-2B6E",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital Funding",
      templateId: "ftpl-3",
      templateName: "Evaluation Phase Passed (Emerald Inst.)",
      certType: "phase_pass",
      traderId: "u-118",
      traderName: "Devon Brooks",
      traderEmail: "devon.brooks@traders.io",
      accountId: "ALP-50K-3309",
      accountSize: "$50,000",
      challengeName: "1-Step Rapid Evaluation",
      payoutAmount: "$0.00",
      profitSplit: "80%",
      metricDisplay: "Phase 1 Passed (+10.2%)",
      status: "active",
      issuedAt: "2026-04-08T17:45:00.000Z",
      issuedBy: "Automated Milestone Engine",
      emailSentCount: 1,
      lastEmailSentAt: "2026-04-08T17:45:08.000Z",
      verificationCount: 6,
    },
    {
      id: "CERT-4104",
      verificationCode: "CERT-5C2D-19A7",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital Funding",
      templateId: "ftpl-2",
      templateName: "Verified Profit Payout (Obsidian Exec)",
      certType: "payout",
      traderId: "u-129",
      traderName: "Liam O'Connor",
      traderEmail: "liam.oconnor@traders.io",
      accountId: "ALP-100K-6188",
      accountSize: "$100,000",
      challengeName: "2-Step Standard",
      payoutAmount: "$4,180.00",
      profitSplit: "80%",
      metricDisplay: "$4,180.00 Profit Payout",
      status: "revoked",
      issuedAt: "2026-04-04T09:10:00.000Z",
      issuedBy: "Payout Operations",
      revokedAt: "2026-04-06T16:15:00.000Z",
      revokedBy: "Risk & Compliance Lead",
      revokedReason: "Payout voided due to post-settlement latency arbitrage audit",
      emailSentCount: 1,
      lastEmailSentAt: "2026-04-04T09:10:14.000Z",
      verificationCount: 9,
    },
    {
      id: "CERT-4105",
      verificationCode: "CERT-9D71-6E03",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital Funding",
      templateId: "ftpl-scaling",
      templateName: "Capital Scaling Milestone (Firm Edition)",
      certType: "scaling_milestone",
      traderId: "u-134",
      traderName: "Amina Al-Sayed",
      traderEmail: "amina.alsayed@traders.io",
      accountId: "ALP-250K-1120",
      accountSize: "$250,000",
      challengeName: "Scaling Tier 2 (+25%)",
      payoutAmount: "$0.00",
      profitSplit: "90%",
      metricDisplay: "Scaled to $250,000 (90% Split)",
      status: "active",
      issuedAt: "2026-04-07T08:00:00.000Z",
      issuedBy: "Allocations Desk",
      emailSentCount: 1,
      lastEmailSentAt: "2026-04-07T08:00:19.000Z",
      verificationCount: 15,
    },
  ];

  return base.map((row) => ({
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

function createSeedFonts(): CertFontRecord[] {
  return [
    ...BUILTIN_CERT_FONTS,
    {
      id: "font-firm-cinzel",
      name: "Cinzel Display Serif",
      family: "Cinzel, Georgia, serif",
      style: "normal",
      weight: "700",
      format: "WOFF2",
      sizeBytes: 68420,
      source: "uploaded",
      active: true,
      uploadedAt: "2026-03-19T10:15:00.000Z",
      uploadedBy: "Brand Operations",
    },
  ];
}

function createInitialState(): PropCertState {
  return {
    templates: createSeedFirmTemplates(),
    globalCatalog: createSeedGlobalTemplates().filter((t) => t.publishedToFirms),
    issued: createSeedIssued(),
    fonts: createSeedFonts(),
    policy: { ...DEFAULT_PLATFORM_CERT_POLICY },
  };
}

const SERVER_SNAPSHOT: PropCertState = createInitialState();
let memoryState: PropCertState | null = null;
const listeners = new Set<() => void>();

function readGlobalTemplatesFromStorage(): CertTemplateRecord[] {
  if (typeof window === "undefined") {
    return createSeedGlobalTemplates().filter((t) => t.publishedToFirms);
  }
  try {
    const raw = window.localStorage.getItem(PLATFORM_CERT_TEMPLATES_STORAGE_KEY);
    if (!raw) return createSeedGlobalTemplates().filter((t) => t.publishedToFirms);
    const parsed = JSON.parse(raw) as CertTemplateRecord[];
    return parsed.filter((t) => t.publishedToFirms && t.active);
  } catch {
    return createSeedGlobalTemplates().filter((t) => t.publishedToFirms);
  }
}

function readPolicyFromStorage(): PlatformCertPolicy {
  if (typeof window === "undefined") return { ...DEFAULT_PLATFORM_CERT_POLICY };
  try {
    const raw = window.localStorage.getItem(PLATFORM_CERT_POLICY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLATFORM_CERT_POLICY };
    return { ...DEFAULT_PLATFORM_CERT_POLICY, ...(JSON.parse(raw) as Partial<PlatformCertPolicy>) };
  } catch {
    return { ...DEFAULT_PLATFORM_CERT_POLICY };
  }
}

function readStateFromStorage(): PropCertState {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  try {
    const seed = createInitialState();
    const rawTpl = window.localStorage.getItem(PROP_CERT_TEMPLATES_STORAGE_KEY);
    const rawIssued = window.localStorage.getItem(PROP_CERT_ISSUED_STORAGE_KEY);
    const rawFonts = window.localStorage.getItem(PROP_CERT_FONTS_STORAGE_KEY);

    return {
      templates: rawTpl ? (JSON.parse(rawTpl) as CertTemplateRecord[]) : seed.templates,
      globalCatalog: readGlobalTemplatesFromStorage(),
      issued: rawIssued ? (JSON.parse(rawIssued) as IssuedCertificateRecord[]) : seed.issued,
      fonts: rawFonts ? (JSON.parse(rawFonts) as CertFontRecord[]) : seed.fonts,
      policy: readPolicyFromStorage(),
    };
  } catch {
    return createInitialState();
  }
}

function writeState(next: PropCertState): void {
  memoryState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        PROP_CERT_TEMPLATES_STORAGE_KEY,
        JSON.stringify(next.templates),
      );
      window.localStorage.setItem(PROP_CERT_ISSUED_STORAGE_KEY, JSON.stringify(next.issued));
      window.localStorage.setItem(PROP_CERT_FONTS_STORAGE_KEY, JSON.stringify(next.fonts));
    } catch {
      // ignore storage quota restrictions
    }
  }
  for (const l of listeners) l();
}

export function getPropCertsSnapshot(): PropCertState {
  if (!memoryState) {
    memoryState = readStateFromStorage();
  }
  return memoryState;
}

export function getPropCertsServerSnapshot(): PropCertState {
  return SERVER_SNAPSHOT;
}

export function subscribePropCerts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function refreshGlobalCertSync(): PropCertState {
  const current = getPropCertsSnapshot();
  const next: PropCertState = {
    ...current,
    globalCatalog: readGlobalTemplatesFromStorage(),
    policy: readPolicyFromStorage(),
  };
  memoryState = next;
  for (const l of listeners) l();
  return next;
}

export function resetPropCertsStore(): void {
  memoryState = createInitialState();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(PROP_CERT_TEMPLATES_STORAGE_KEY);
      window.localStorage.removeItem(PROP_CERT_ISSUED_STORAGE_KEY);
      window.localStorage.removeItem(PROP_CERT_FONTS_STORAGE_KEY);
    } catch {
      // noop
    }
  }
  for (const l of listeners) l();
}

/* ───────────────────── Template Actions ───────────────────── */

export interface SavePropTemplateInput {
  id?: string;
  name: string;
  description: string;
  certType: CertType;
  triggerEvent: CertTriggerEvent;
  theme: CertThemePreset;
  active: boolean;
  autoIssueOnTrigger: boolean;
  customBackgroundDataUrl?: string;
  fields?: CertTemplateRecord["fields"];
  qr?: CertTemplateRecord["qr"];
  signatory?: CertTemplateRecord["signatory"];
  actor: string;
}

export function savePropCertTemplate(
  input: SavePropTemplateInput,
): { ok: true; template: CertTemplateRecord } | { ok: false; errors: string[] } {
  const state = getPropCertsSnapshot();
  const existing = input.id ? state.templates.find((t) => t.id === input.id) : undefined;
  const now = new Date().toISOString();

  const qrBase = input.qr ??
    existing?.qr ?? { enabled: true, x: 83, y: 77, size: 112, showLabel: true };
  const candidate: CertTemplateRecord = {
    id: existing?.id ?? `ftpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    description: input.description.trim(),
    certType: input.certType,
    triggerEvent: input.triggerEvent,
    theme: input.theme,
    scope: "firm_local",
    sourceGlobalId: existing?.sourceGlobalId,
    publishedToFirms: false,
    version: existing ? existing.version + 1 : 1,
    active: input.active,
    autoIssueOnTrigger: input.autoIssueOnTrigger,
    customBackgroundDataUrl: input.customBackgroundDataUrl,
    fields:
      input.fields && input.fields.length > 0
        ? input.fields.map((f) => ({ ...f }))
        : createDefaultCertFields(input.certType, input.theme),
    qr: state.policy.mandatoryQrSeal ? { ...qrBase, enabled: true } : { ...qrBase },
    signatory: input.signatory ??
      existing?.signatory ?? {
        enabled: true,
        name: "Claire Henderson",
        title: "Managing Director",
        signatureStyle: "script",
      },
    updatedAt: now,
    updatedBy: input.actor,
  };

  const validation = validateCertTemplate(candidate);
  if (!validation.valid) {
    return { ok: false, errors: validation.errors };
  }

  const nextTemplates = existing
    ? state.templates.map((t) => (t.id === existing.id ? candidate : t))
    : [candidate, ...state.templates];

  writeState({ ...state, templates: nextTemplates });
  return { ok: true, template: candidate };
}

export function clonePropCertTemplate(id: string, actor: string): CertTemplateRecord | null {
  const state = getPropCertsSnapshot();
  const src = state.templates.find((t) => t.id === id);
  if (!src) return null;
  const copy: CertTemplateRecord = {
    ...src,
    id: `ftpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `${src.name} (Copy)`,
    version: 1,
    fields: src.fields.map((f) => ({ ...f })),
    qr: { ...src.qr },
    signatory: { ...src.signatory },
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  writeState({ ...state, templates: [copy, ...state.templates] });
  return copy;
}

export function adoptGlobalCertTemplate(
  globalTemplateId: string,
  actor: string,
): CertTemplateRecord | null {
  const state = getPropCertsSnapshot();
  const src = state.globalCatalog.find((g) => g.id === globalTemplateId);
  if (!src) return null;
  const adopted: CertTemplateRecord = {
    ...src,
    id: `ftpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    scope: "firm_local",
    sourceGlobalId: src.id,
    publishedToFirms: false,
    version: 1,
    fields: src.fields.map((f) => ({ ...f })),
    qr: { ...src.qr, enabled: state.policy.mandatoryQrSeal ? true : src.qr.enabled },
    signatory: { ...src.signatory },
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  writeState({ ...state, templates: [adopted, ...state.templates] });
  return adopted;
}

export function deletePropCertTemplate(id: string): boolean {
  const state = getPropCertsSnapshot();
  if (!state.templates.some((t) => t.id === id)) return false;
  writeState({
    ...state,
    templates: state.templates.filter((t) => t.id !== id),
  });
  return true;
}

/* ───────────────────── Issued Certificate Actions ───────────────────── */

export interface IssuePropCertInput {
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

export function issuePropCertificate(
  input: IssuePropCertInput,
): { ok: true; certificate: IssuedCertificateRecord } | { ok: false; error: string } {
  if (!input.traderName.trim() || !input.traderEmail.trim()) {
    return { ok: false, error: "Trader full name and email are required." };
  }
  const state = getPropCertsSnapshot();
  const tpl = state.templates.find((t) => t.id === input.templateId) ?? state.templates[0];
  if (!tpl) {
    return { ok: false, error: "Create or select a certificate template first." };
  }

  const now = new Date().toISOString();
  const id = `CERT-${Math.floor(4200 + Math.random() * 5700)}`;
  const verificationCode = generateVerificationCode(`${id}-${input.traderEmail}-${now}`);
  const metricDisplay = input.metricDisplay.trim() || `${input.accountSize} ${tpl.name}`;
  const fingerprint = computeCertFingerprint({
    id,
    verificationCode,
    traderEmail: input.traderEmail,
    certType: tpl.certType,
    issuedAt: now,
    metricDisplay,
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
    traderId: `u-${Math.floor(200 + Math.random() * 800)}`,
    traderName: input.traderName.trim(),
    traderEmail: input.traderEmail.trim(),
    accountId: input.accountId.trim() || "ALP-MANUAL",
    accountSize: input.accountSize.trim() || "$100,000",
    challengeName: input.challengeName.trim() || "2-Step Evaluation",
    payoutAmount: input.payoutAmount?.trim() || "$0.00",
    profitSplit: input.profitSplit?.trim() || "85%",
    metricDisplay,
    status: "active",
    issuedAt: now,
    issuedBy: input.actor,
    expiresAt,
    emailSentCount: 1,
    lastEmailSentAt: now,
    verificationCount: 0,
    notes: input.notes?.trim() || undefined,
  };

  writeState({ ...state, issued: [cert, ...state.issued] });
  emitLifecycle({
    entity: { kind: "certificate", id: cert.id },
    name: "certificate.issued",
    actor: "prop-admin",
    key: `cert-issued:${cert.id}`,
    payload: {
      certificateId: cert.id,
      verificationCode: cert.verificationCode,
      certType: cert.certType,
      traderName: cert.traderName,
      traderEmail: cert.traderEmail,
      accountId: cert.accountId,
      metricDisplay: cert.metricDisplay,
      issuedBy: cert.issuedBy,
    },
  });
  return { ok: true, certificate: cert };
}

export function updatePropCertificate(
  id: string,
  patch: Partial<
    Pick<
      IssuedCertificateRecord,
      | "traderName"
      | "traderEmail"
      | "accountId"
      | "accountSize"
      | "challengeName"
      | "payoutAmount"
      | "profitSplit"
      | "metricDisplay"
      | "templateId"
      | "templateName"
      | "certType"
      | "notes"
    >
  >,
): IssuedCertificateRecord | null {
  const state = getPropCertsSnapshot();
  const existing = state.issued.find((c) => c.id === id);
  if (!existing) return null;
  const updated: IssuedCertificateRecord = {
    ...existing,
    ...patch,
  };
  updated.fingerprint = computeCertFingerprint({
    id: updated.id,
    verificationCode: updated.verificationCode,
    traderEmail: updated.traderEmail,
    certType: updated.certType,
    issuedAt: updated.issuedAt,
    metricDisplay: updated.metricDisplay,
  });
  writeState({
    ...state,
    issued: state.issued.map((c) => (c.id === id ? updated : c)),
  });
  return updated;
}

export function revokePropCertificate(
  id: string,
  reason: string,
  actor: string,
): { ok: true; certificate: IssuedCertificateRecord } | { ok: false; error: string } {
  const state = getPropCertsSnapshot();
  const existing = state.issued.find((c) => c.id === id);
  if (!existing) return { ok: false, error: "Certificate not found." };
  if (state.policy.requireReasonOnRevoke && reason.trim().length < 5) {
    return { ok: false, error: "Please enter a revocation reason (at least 5 characters)." };
  }
  const updated: IssuedCertificateRecord = {
    ...existing,
    status: "revoked",
    revokedAt: new Date().toISOString(),
    revokedBy: actor,
    revokedReason: reason.trim() || "Revoked by firm administrator",
  };
  writeState({
    ...state,
    issued: state.issued.map((c) => (c.id === id ? updated : c)),
  });
  emitLifecycle({
    entity: { kind: "certificate", id: updated.id },
    name: "certificate.revoked",
    actor: "prop-admin",
    key: `cert-revoked:${updated.id}:${updated.revokedAt}`,
    payload: {
      certificateId: updated.id,
      verificationCode: updated.verificationCode,
      traderName: updated.traderName,
      traderEmail: updated.traderEmail,
      reason: updated.revokedReason,
      revokedBy: actor,
    },
  });
  return { ok: true, certificate: updated };
}

export function reinstatePropCertificate(id: string): IssuedCertificateRecord | null {
  const state = getPropCertsSnapshot();
  const existing = state.issued.find((c) => c.id === id);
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
    issued: state.issued.map((c) => (c.id === id ? updated : c)),
  });
  return updated;
}

export function reissuePropCertificate(
  id: string,
  actor: string,
): { ok: true; replacement: IssuedCertificateRecord; previous: IssuedCertificateRecord } | {
  ok: false;
  error: string;
} {
  const state = getPropCertsSnapshot();
  const existing = state.issued.find((c) => c.id === id);
  if (!existing) return { ok: false, error: "Original certificate not found." };

  const now = new Date().toISOString();
  const newId = `CERT-${Math.floor(4200 + Math.random() * 5700)}`;
  const newCode = generateVerificationCode(`${newId}-${existing.traderEmail}-${now}`);
  const fingerprint = computeCertFingerprint({
    id: newId,
    verificationCode: newCode,
    traderEmail: existing.traderEmail,
    certType: existing.certType,
    issuedAt: now,
    metricDisplay: existing.metricDisplay,
  });

  const replacement: IssuedCertificateRecord = {
    ...existing,
    id: newId,
    verificationCode: newCode,
    fingerprint,
    status: "active",
    issuedAt: now,
    issuedBy: actor,
    revokedAt: undefined,
    revokedBy: undefined,
    revokedReason: undefined,
    supersededById: undefined,
    reissuedFromId: existing.id,
    emailSentCount: 1,
    lastEmailSentAt: now,
    verificationCount: 0,
  };

  const previous: IssuedCertificateRecord = {
    ...existing,
    status: "superseded",
    supersededById: replacement.id,
  };

  writeState({
    ...state,
    issued: [replacement, ...state.issued.map((c) => (c.id === id ? previous : c))],
  });

  return { ok: true, replacement, previous };
}

export function recordCertificateEmailResent(id: string): IssuedCertificateRecord | null {
  const state = getPropCertsSnapshot();
  const existing = state.issued.find((c) => c.id === id);
  if (!existing) return null;
  const updated: IssuedCertificateRecord = {
    ...existing,
    emailSentCount: existing.emailSentCount + 1,
    lastEmailSentAt: new Date().toISOString(),
  };
  writeState({
    ...state,
    issued: state.issued.map((c) => (c.id === id ? updated : c)),
  });
  return updated;
}

export function deletePropCertificate(id: string): boolean {
  const state = getPropCertsSnapshot();
  if (!state.issued.some((c) => c.id === id)) return false;
  writeState({
    ...state,
    issued: state.issued.filter((c) => c.id !== id),
  });
  return true;
}

/* ───────────────────── Font Registry Actions ───────────────────── */

export interface AddPropFontInput {
  name: string;
  family: string;
  style: "normal" | "italic";
  weight: "400" | "500" | "600" | "700";
  format: "TTF" | "OTF" | "WOFF" | "WOFF2";
  sizeBytes: number;
  dataUrl?: string;
  actor: string;
}

export function addPropCertFont(
  input: AddPropFontInput,
): { ok: true; font: CertFontRecord } | { ok: false; error: string } {
  if (!input.name.trim() || !input.family.trim()) {
    return { ok: false, error: "Font name and CSS family are required." };
  }
  const state = getPropCertsSnapshot();
  const font: CertFontRecord = {
    id: `font-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    family: input.family.trim(),
    style: input.style,
    weight: input.weight,
    format: input.format,
    sizeBytes: Math.max(0, input.sizeBytes),
    source: "uploaded",
    dataUrl: input.dataUrl,
    active: true,
    uploadedAt: new Date().toISOString(),
    uploadedBy: input.actor,
  };
  writeState({ ...state, fonts: [font, ...state.fonts] });
  return { ok: true, font };
}

export function togglePropCertFont(id: string, active: boolean): CertFontRecord | null {
  const state = getPropCertsSnapshot();
  const target = state.fonts.find((f) => f.id === id);
  if (!target) return null;
  const updated = { ...target, active };
  writeState({
    ...state,
    fonts: state.fonts.map((f) => (f.id === id ? updated : f)),
  });
  return updated;
}

export function deletePropCertFont(id: string): boolean {
  const state = getPropCertsSnapshot();
  const target = state.fonts.find((f) => f.id === id);
  if (!target || target.source === "builtin") return false;
  writeState({
    ...state,
    fonts: state.fonts.filter((f) => f.id !== id),
  });
  return true;
}
