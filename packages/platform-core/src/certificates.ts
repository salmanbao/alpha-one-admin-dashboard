/**
 * PFaaS Shared Certificate Engine — pure domain logic, templates,
 * interpolation, cryptographic verification, SVG vector generation,
 * and RFC-4180 CSV export.
 *
 * Pure TypeScript with zero browser/DOM/React dependencies so it is
 * directly unit-testable via `node:test` and shared across Platform Admin,
 * Prop Firm Admin, and Trader Portal.
 */

export type CertType =
  | "funded_trader"
  | "payout"
  | "phase_pass"
  | "challenge_completed"
  | "competition_winner"
  | "scaling_milestone";

export type CertThemePreset =
  | "classic-gold"
  | "obsidian-exec"
  | "emerald-inst"
  | "championship-trophy";

export type CertTriggerEvent =
  | "challenge.funded"
  | "payout.completed"
  | "phase.passed"
  | "challenge.passed"
  | "competition.won"
  | "scaling.upgraded"
  | "manual";

export type CertTextCase = "preserve" | "uppercase" | "lowercase" | "capitalize";
export type CertDateFormat = "DD MMM YYYY" | "YYYY-MM-DD" | "MMM DD, YYYY" | "DD/MM/YYYY";
export type CertTextAlign = "left" | "center" | "right";
export type CertStatus = "active" | "revoked" | "expired" | "superseded";

export interface CertFieldLayout {
  id: string;
  key: string;
  label: string;
  templateText: string;
  /** Horizontal position in percent (0..100) */
  x: number;
  /** Vertical position in percent (0..100) */
  y: number;
  fontFamily: string;
  fontSize: number;
  fontWeight: "400" | "500" | "600" | "700";
  color: string;
  align: CertTextAlign;
  textCase: CertTextCase;
  maxChars: number;
  dateFormat?: CertDateFormat;
  visible: boolean;
}

export interface CertQrConfig {
  enabled: boolean;
  /** Center X in percent (0..100) */
  x: number;
  /** Center Y in percent (0..100) */
  y: number;
  /** Square side length in virtual 1120x792 canvas pixels */
  size: number;
  showLabel: boolean;
}

export interface CertSignatoryConfig {
  enabled: boolean;
  name: string;
  title: string;
  signatureStyle: "script" | "serif" | "minimal";
}

export interface CertTemplateRecord {
  id: string;
  name: string;
  description: string;
  certType: CertType;
  triggerEvent: CertTriggerEvent;
  theme: CertThemePreset;
  scope: "platform_global" | "firm_local";
  sourceGlobalId?: string;
  publishedToFirms: boolean;
  version: number;
  active: boolean;
  autoIssueOnTrigger: boolean;
  customBackgroundDataUrl?: string;
  fields: CertFieldLayout[];
  qr: CertQrConfig;
  signatory: CertSignatoryConfig;
  updatedAt: string;
  updatedBy: string;
}

export interface CertFontRecord {
  id: string;
  name: string;
  family: string;
  style: "normal" | "italic";
  weight: "400" | "500" | "600" | "700";
  format: "TTF" | "OTF" | "WOFF" | "WOFF2" | "SYSTEM";
  sizeBytes: number;
  source: "builtin" | "uploaded";
  dataUrl?: string;
  active: boolean;
  uploadedAt: string;
  uploadedBy: string;
}

export interface IssuedCertificateRecord {
  id: string;
  verificationCode: string;
  fingerprint: string;
  tenantId: string;
  tenantName: string;
  templateId: string;
  templateName: string;
  certType: CertType;
  traderId: string;
  traderName: string;
  traderEmail: string;
  accountId: string;
  accountSize: string;
  challengeName: string;
  payoutAmount: string;
  profitSplit: string;
  metricDisplay: string;
  status: CertStatus;
  issuedAt: string;
  issuedBy: string;
  expiresAt?: string;
  revokedAt?: string;
  revokedBy?: string;
  revokedReason?: string;
  supersededById?: string;
  reissuedFromId?: string;
  emailSentCount: number;
  lastEmailSentAt?: string;
  verificationCount: number;
  notes?: string;
}

export interface PlatformCertPolicy {
  mandatoryQrSeal: boolean;
  showCryptographicHash: boolean;
  autoRevokeOnFraudChargeback: boolean;
  allowFirmCustomBackgrounds: boolean;
  allowFirmCustomFonts: boolean;
  verificationDomainPattern: string;
  defaultExpiryDays: number;
  requireReasonOnRevoke: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface CertSampleData {
  traderName: string;
  accountSize: string;
  challengeName: string;
  payoutAmount: string;
  profitSplit: string;
  issuedDateIso: string;
  verificationCode: string;
  firmName: string;
  metricDisplay?: string;
}

export interface CertThemeSpec {
  id: CertThemePreset;
  label: string;
  description: string;
  bgStart: string;
  bgEnd: string;
  surface: string;
  borderOuter: string;
  borderInner: string;
  accent: string;
  textPrimary: string;
  textMuted: string;
  isDark: boolean;
}

export interface CertVerificationResult {
  status: "valid" | "revoked" | "expired" | "superseded" | "not_found";
  certificate: IssuedCertificateRecord | null;
  message: string;
}

export const PLATFORM_CERT_TEMPLATES_STORAGE_KEY = "pfaas_platform_cert_templates_v1";
export const PLATFORM_CERT_POLICY_STORAGE_KEY = "pfaas_platform_cert_policy_v1";
export const PLATFORM_CERT_LEDGER_STORAGE_KEY = "pfaas_platform_cert_ledger_v1";

export const PROP_CERT_TEMPLATES_STORAGE_KEY = "pfaas_prop_cert_templates_v1";
export const PROP_CERT_ISSUED_STORAGE_KEY = "pfaas_prop_cert_issued_v1";
export const PROP_CERT_FONTS_STORAGE_KEY = "pfaas_prop_cert_fonts_v1";

export const CERT_CANVAS_WIDTH = 1120;
export const CERT_CANVAS_HEIGHT = 792;

export const CERT_TYPE_LABELS: Record<CertType, string> = {
  funded_trader: "Funded Trader",
  payout: "Profit Payout",
  phase_pass: "Evaluation Phase Pass",
  challenge_completed: "Challenge Completed",
  competition_winner: "Competition Winner",
  scaling_milestone: "Scaling Milestone",
};

export const CERT_TRIGGER_LABELS: Record<CertTriggerEvent, string> = {
  "challenge.funded": "On Funded Account Activation",
  "payout.completed": "On Payout Disbursement",
  "phase.passed": "On Evaluation Phase Pass",
  "challenge.passed": "On Full Challenge Pass",
  "competition.won": "On Competition Podium Finish",
  "scaling.upgraded": "On Capital Scaling Upgrade",
  manual: "Manual Issuance Only",
};

export const CERT_THEMES: Record<CertThemePreset, CertThemeSpec> = {
  "classic-gold": {
    id: "classic-gold",
    label: "Classic Ivory & Gold",
    description: "Traditional parchment ivory with burnished antique gold framing",
    bgStart: "#FAF7F0",
    bgEnd: "#F2EBDC",
    surface: "#FFFDF9",
    borderOuter: "#9A742B",
    borderInner: "#C8A962",
    accent: "#8A621C",
    textPrimary: "#1C1917",
    textMuted: "#57534E",
    isDark: false,
  },
  "obsidian-exec": {
    id: "obsidian-exec",
    label: "Obsidian Executive",
    description: "Deep charcoal matte slate with brushed champagne gold linework",
    bgStart: "#121316",
    bgEnd: "#1B1D22",
    surface: "#17191E",
    borderOuter: "#C5A059",
    borderInner: "#6B5730",
    accent: "#D9B872",
    textPrimary: "#F8F7F4",
    textMuted: "#A8A29E",
    isDark: true,
  },
  "emerald-inst": {
    id: "emerald-inst",
    label: "Institutional Emerald",
    description: "Crisp alabaster paper paired with sovereign deep emerald accents",
    bgStart: "#F6FAF8",
    bgEnd: "#E9F2EE",
    surface: "#FFFFFF",
    borderOuter: "#0F5132",
    borderInner: "#4E8B6F",
    accent: "#0D5C3B",
    textPrimary: "#111827",
    textMuted: "#4B5563",
    isDark: false,
  },
  "championship-trophy": {
    id: "championship-trophy",
    label: "Championship Slate",
    description: "High-contrast warm graphite with bronze-amber championship borders",
    bgStart: "#1B1917",
    bgEnd: "#292524",
    surface: "#231F1D",
    borderOuter: "#D97706",
    borderInner: "#92400E",
    accent: "#F59E0B",
    textPrimary: "#FAFAF9",
    textMuted: "#A8A29E",
    isDark: true,
  },
};

export const CERT_PLACEHOLDERS: Array<{ token: string; label: string; example: string }> = [
  { token: "{{trader_name}}", label: "Trader Name", example: "Elena Rostova" },
  { token: "{{account_size}}", label: "Account Size", example: "$100,000" },
  { token: "{{challenge_name}}", label: "Challenge Name", example: "2-Step Evaluation" },
  { token: "{{payout_amount}}", label: "Payout Amount", example: "$8,420.00" },
  { token: "{{profit_split}}", label: "Profit Split", example: "85%" },
  { token: "{{issued_date}}", label: "Issued Date", example: "14 Apr 2026" },
  { token: "{{verification_code}}", label: "Verification Code", example: "CERT-7A9C-4F12" },
  { token: "{{firm_name}}", label: "Firm Name", example: "Alpha Capital Funding" },
];

export const BUILTIN_CERT_FONTS: CertFontRecord[] = [
  {
    id: "font-builtin-georgia",
    name: "Georgia Classic Serif",
    family: "Georgia, serif",
    style: "normal",
    weight: "700",
    format: "SYSTEM",
    sizeBytes: 0,
    source: "builtin",
    active: true,
    uploadedAt: "2026-01-01T00:00:00.000Z",
    uploadedBy: "Platform Default",
  },
  {
    id: "font-builtin-inter",
    name: "Inter Institutional Sans",
    family: "Inter, system-ui, sans-serif",
    style: "normal",
    weight: "600",
    format: "SYSTEM",
    sizeBytes: 0,
    source: "builtin",
    active: true,
    uploadedAt: "2026-01-01T00:00:00.000Z",
    uploadedBy: "Platform Default",
  },
  {
    id: "font-builtin-palatino",
    name: "Palatino Editorial Serif",
    family: "'Palatino Linotype', 'Book Antiqua', Palatino, serif",
    style: "normal",
    weight: "600",
    format: "SYSTEM",
    sizeBytes: 0,
    source: "builtin",
    active: true,
    uploadedAt: "2026-01-01T00:00:00.000Z",
    uploadedBy: "Platform Default",
  },
  {
    id: "font-builtin-mono",
    name: "JetBrains Verification Mono",
    family: "'JetBrains Mono', ui-monospace, monospace",
    style: "normal",
    weight: "500",
    format: "SYSTEM",
    sizeBytes: 0,
    source: "builtin",
    active: true,
    uploadedAt: "2026-01-01T00:00:00.000Z",
    uploadedBy: "Platform Default",
  },
];

export const DEFAULT_PLATFORM_CERT_POLICY: PlatformCertPolicy = {
  mandatoryQrSeal: true,
  showCryptographicHash: true,
  autoRevokeOnFraudChargeback: true,
  allowFirmCustomBackgrounds: true,
  allowFirmCustomFonts: true,
  verificationDomainPattern: "https://verify.{tenant}.pfaas.io/c/{code}",
  defaultExpiryDays: 0,
  requireReasonOnRevoke: true,
  updatedAt: "2026-04-01T09:00:00.000Z",
  updatedBy: "Platform Risk & Governance",
};

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

export function formatCertDate(iso: string, format: CertDateFormat = "DD MMM YYYY"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const mmm = months[d.getUTCMonth()] ?? "Jan";
  const yyyy = d.getUTCFullYear();
  switch (format) {
    case "YYYY-MM-DD":
      return `${yyyy}-${mm}-${dd}`;
    case "MMM DD, YYYY":
      return `${mmm} ${dd}, ${yyyy}`;
    case "DD/MM/YYYY":
      return `${dd}/${mm}/${yyyy}`;
    case "DD MMM YYYY":
    default:
      return `${dd} ${mmm} ${yyyy}`;
  }
}

export function applyTextCase(value: string, textCase: CertTextCase = "preserve"): string {
  switch (textCase) {
    case "uppercase":
      return value.toUpperCase();
    case "lowercase":
      return value.toLowerCase();
    case "capitalize":
      return value.replace(/\b\w/g, (ch) => ch.toUpperCase());
    case "preserve":
    default:
      return value;
  }
}

export function truncateCertText(value: string, maxChars: number): string {
  if (!maxChars || maxChars <= 0 || value.length <= maxChars) return value;
  return `${value.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function interpolateCertText(
  templateText: string,
  data: CertSampleData,
  options?: { textCase?: CertTextCase; maxChars?: number; dateFormat?: CertDateFormat },
): string {
  const formattedDate = formatCertDate(data.issuedDateIso, options?.dateFormat ?? "DD MMM YYYY");
  const replaced = templateText
    .replaceAll("{{trader_name}}", data.traderName)
    .replaceAll("{{account_size}}", data.accountSize)
    .replaceAll("{{challenge_name}}", data.challengeName)
    .replaceAll("{{payout_amount}}", data.payoutAmount)
    .replaceAll("{{profit_split}}", data.profitSplit)
    .replaceAll("{{issued_date}}", formattedDate)
    .replaceAll("{{verification_code}}", data.verificationCode)
    .replaceAll("{{firm_name}}", data.firmName);

  const cased = applyTextCase(replaced, options?.textCase ?? "preserve");
  return truncateCertText(cased, options?.maxChars ?? 0);
}

function fnv1aHex(input: string, seedOffset = 0): string {
  let hash = (0x811c9dc5 ^ seedOffset) >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, "0");
}

export function computeCertFingerprint(input: {
  id: string;
  verificationCode: string;
  traderEmail: string;
  certType: CertType;
  issuedAt: string;
  metricDisplay: string;
}): string {
  const payload = [
    input.id,
    input.verificationCode,
    input.traderEmail.toLowerCase(),
    input.certType,
    input.issuedAt,
    input.metricDisplay,
  ].join("|");
  const a = fnv1aHex(payload, 0x1357);
  const b = fnv1aHex(payload.split("").reverse().join(""), 0x2468);
  return `PF-${a.slice(0, 4)}-${a.slice(4, 8)}-${b.slice(0, 4)}-${b.slice(4, 8)}`;
}

export function generateVerificationCode(seedInput?: string): string {
  const raw = seedInput ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const h1 = fnv1aHex(raw, 0x9e37);
  const h2 = fnv1aHex(`${raw}:salt`, 0x7f4a);
  return `CERT-${h1.slice(0, 4)}-${h2.slice(0, 4)}`;
}

export function buildVerificationUrl(
  verificationCode: string,
  domainPattern = DEFAULT_PLATFORM_CERT_POLICY.verificationDomainPattern,
  tenantSlug = "alpha-capital",
): string {
  const slug = tenantSlug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "firm";
  return domainPattern
    .replaceAll("{tenant}", slug)
    .replaceAll("{code}", encodeURIComponent(verificationCode));
}

export function createDefaultCertFields(
  certType: CertType,
  theme: CertThemePreset,
): CertFieldLayout[] {
  const palette = CERT_THEMES[theme] ?? CERT_THEMES["classic-gold"];
  const titleByType: Record<CertType, string> = {
    funded_trader: "CERTIFICATE OF FUNDED TRADER",
    payout: "OFFICIAL PROFIT PAYOUT CERTIFICATE",
    phase_pass: "EVALUATION PHASE PASSED",
    challenge_completed: "CHALLENGE COMPLETION CERTIFICATE",
    competition_winner: "CHAMPIONSHIP PODIUM AWARD",
    scaling_milestone: "CAPITAL SCALING MILESTONE",
  };
  const metricByType: Record<CertType, string> = {
    funded_trader: "{{account_size}} Funded Capital · {{challenge_name}}",
    payout: "Verified Profit Payout · {{payout_amount}} ({{profit_split}} Split)",
    phase_pass: "Successfully Passed {{challenge_name}} · {{account_size}}",
    challenge_completed: "Completed {{challenge_name}} · {{account_size}} Allocation",
    competition_winner: "Top Ranked Performance · {{challenge_name}}",
    scaling_milestone: "Scaled Allocation to {{account_size}} · {{profit_split}} Split",
  };

  return [
    {
      id: "fld-firm",
      key: "firm_name",
      label: "Issuing Firm",
      templateText: "{{firm_name}}",
      x: 50,
      y: 13.5,
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 16,
      fontWeight: "600",
      color: palette.accent,
      align: "center",
      textCase: "uppercase",
      maxChars: 48,
      visible: true,
    },
    {
      id: "fld-headline",
      key: "headline",
      label: "Certificate Title",
      templateText: titleByType[certType],
      x: 50,
      y: 23,
      fontFamily: "Georgia, serif",
      fontSize: 34,
      fontWeight: "700",
      color: palette.textPrimary,
      align: "center",
      textCase: "uppercase",
      maxChars: 56,
      visible: true,
    },
    {
      id: "fld-subtitle",
      key: "subtitle",
      label: "Presentation Line",
      templateText: "THIS OFFICIAL CREDENTIAL IS PROUDLY PRESENTED TO",
      x: 50,
      y: 33.5,
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 13,
      fontWeight: "500",
      color: palette.textMuted,
      align: "center",
      textCase: "uppercase",
      maxChars: 72,
      visible: true,
    },
    {
      id: "fld-trader",
      key: "trader_name",
      label: "Trader Full Name",
      templateText: "{{trader_name}}",
      x: 50,
      y: 45,
      fontFamily: "Georgia, serif",
      fontSize: 52,
      fontWeight: "700",
      color: palette.textPrimary,
      align: "center",
      textCase: "capitalize",
      maxChars: 38,
      visible: true,
    },
    {
      id: "fld-metric",
      key: "metric_highlight",
      label: "Achievement & Metric",
      templateText: metricByType[certType],
      x: 50,
      y: 57,
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 22,
      fontWeight: "600",
      color: palette.accent,
      align: "center",
      textCase: "preserve",
      maxChars: 72,
      visible: true,
    },
    {
      id: "fld-date",
      key: "issued_date",
      label: "Issued Date",
      templateText: "Issued {{issued_date}}",
      x: 24,
      y: 78,
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 15,
      fontWeight: "500",
      color: palette.textMuted,
      align: "center",
      textCase: "preserve",
      maxChars: 32,
      dateFormat: "DD MMM YYYY",
      visible: true,
    },
    {
      id: "fld-code",
      key: "verification_code",
      label: "Verification Code",
      templateText: "ID: {{verification_code}}",
      x: 24,
      y: 83,
      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
      fontSize: 13,
      fontWeight: "500",
      color: palette.textMuted,
      align: "center",
      textCase: "uppercase",
      maxChars: 32,
      visible: true,
    },
  ];
}

export function createSeedGlobalTemplates(): CertTemplateRecord[] {
  return [
    {
      id: "gtpl-funded-gold",
      name: "Official Funded Trader (Classic Gold)",
      description: "Flagship parchment-and-gold credential automatically issued when a trader activates a funded account.",
      certType: "funded_trader",
      triggerEvent: "challenge.funded",
      theme: "classic-gold",
      scope: "platform_global",
      publishedToFirms: true,
      version: 3,
      active: true,
      autoIssueOnTrigger: true,
      fields: createDefaultCertFields("funded_trader", "classic-gold"),
      qr: { enabled: true, x: 83, y: 77, size: 112, showLabel: true },
      signatory: {
        enabled: true,
        name: "Marcus Vance",
        title: "Chief Risk & Allocation Officer",
        signatureStyle: "script",
      },
      updatedAt: "2026-04-08T14:20:00.000Z",
      updatedBy: "Platform Design Team",
    },
    {
      id: "gtpl-payout-obsidian",
      name: "Verified Profit Payout (Obsidian Exec)",
      description: "High-contrast dark executive certificate showcasing disbursed trader payout amounts and split tier.",
      certType: "payout",
      triggerEvent: "payout.completed",
      theme: "obsidian-exec",
      scope: "platform_global",
      publishedToFirms: true,
      version: 2,
      active: true,
      autoIssueOnTrigger: true,
      fields: createDefaultCertFields("payout", "obsidian-exec"),
      qr: { enabled: true, x: 83, y: 77, size: 112, showLabel: true },
      signatory: {
        enabled: true,
        name: "Elena Kovács",
        title: "Head of Treasury & Settlements",
        signatureStyle: "serif",
      },
      updatedAt: "2026-04-06T11:05:00.000Z",
      updatedBy: "Platform Design Team",
    },
    {
      id: "gtpl-phase-emerald",
      name: "Evaluation Phase Passed (Emerald Inst.)",
      description: "Crisp institutional white-and-emerald credential celebrating Phase 1 / Phase 2 evaluation milestones.",
      certType: "phase_pass",
      triggerEvent: "phase.passed",
      theme: "emerald-inst",
      scope: "platform_global",
      publishedToFirms: true,
      version: 2,
      active: true,
      autoIssueOnTrigger: true,
      fields: createDefaultCertFields("phase_pass", "emerald-inst"),
      qr: { enabled: true, x: 83, y: 77, size: 112, showLabel: true },
      signatory: {
        enabled: true,
        name: "Daniel Osei",
        title: "Director of Trader Evaluations",
        signatureStyle: "minimal",
      },
      updatedAt: "2026-04-02T16:40:00.000Z",
      updatedBy: "Platform Design Team",
    },
    {
      id: "gtpl-comp-trophy",
      name: "Championship Podium Award (Slate Bronze)",
      description: "Monthly trading competition trophy certificate for podium finishers and verified leaderboard winners.",
      certType: "competition_winner",
      triggerEvent: "competition.won",
      theme: "championship-trophy",
      scope: "platform_global",
      publishedToFirms: false,
      version: 1,
      active: true,
      autoIssueOnTrigger: false,
      fields: createDefaultCertFields("competition_winner", "championship-trophy"),
      qr: { enabled: true, x: 83, y: 77, size: 112, showLabel: true },
      signatory: {
        enabled: true,
        name: "Hannah Lindqvist",
        title: "VP of Trading Competitions",
        signatureStyle: "script",
      },
      updatedAt: "2026-03-28T10:15:00.000Z",
      updatedBy: "Platform Design Team",
    },
  ];
}

export function validateCertTemplate(template: Partial<CertTemplateRecord>): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!template.name || template.name.trim().length < 2) {
    errors.push("Template name must be at least 2 characters.");
  }
  if (template.theme && !CERT_THEMES[template.theme]) {
    errors.push("Invalid visual theme preset.");
  }
  if (!template.fields || template.fields.length === 0) {
    errors.push("At least one text field is required on the certificate.");
  } else {
    for (const f of template.fields) {
      if (!f.label.trim()) {
        errors.push(`Field "${f.id}" must have a label.`);
      }
      if (f.x < 0 || f.x > 100 || f.y < 0 || f.y > 100) {
        errors.push(`Field "${f.label || f.id}" coordinates must be within 0-100%.`);
      }
      if (f.fontSize < 8 || f.fontSize > 120) {
        errors.push(`Field "${f.label || f.id}" font size must be between 8 and 120px.`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function verifyCertificateByCode(
  codeOrId: string,
  ledger: IssuedCertificateRecord[],
  nowIso: string = new Date().toISOString(),
): CertVerificationResult {
  const normalized = codeOrId.trim().toUpperCase();
  if (!normalized) {
    return {
      status: "not_found",
      certificate: null,
      message: "Enter a certificate ID or verification code to inspect authenticity.",
    };
  }

  const found =
    ledger.find(
      (c) =>
        c.verificationCode.toUpperCase() === normalized ||
        c.id.toUpperCase() === normalized ||
        c.fingerprint.toUpperCase() === normalized,
    ) ?? null;

  if (!found) {
    return {
      status: "not_found",
      certificate: null,
      message: `No issued certificate matched "${codeOrId.trim()}". Check for typos or confirm issuance.`,
    };
  }

  if (found.status === "revoked") {
    return {
      status: "revoked",
      certificate: found,
      message: `Revoked on ${formatCertDate(found.revokedAt ?? found.issuedAt)}${found.revokedReason ? ` — ${found.revokedReason}` : ""}.`,
    };
  }

  if (found.status === "superseded") {
    return {
      status: "superseded",
      certificate: found,
      message: found.supersededById
        ? `Superseded by reissued certificate ${found.supersededById}.`
        : "This certificate has been superseded by a newer issuance.",
    };
  }

  if (found.status === "expired" || (found.expiresAt && found.expiresAt < nowIso)) {
    return {
      status: "expired",
      certificate: found,
      message: `Expired on ${formatCertDate(found.expiresAt ?? found.issuedAt)}.`,
    };
  }

  return {
    status: "valid",
    certificate: found,
    message: `Authentic credential issued to ${found.traderName} by ${found.tenantName}.`,
  };
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function deriveMonogram(firmName: string): string {
  const parts = firmName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "PF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? "P"}${parts[1][0] ?? "F"}`.toUpperCase();
}

/**
 * Generates a self-contained, print-grade 1120x792 landscape SVG certificate.
 * Works identically in Node tests and browser previews/downloads.
 */
export function buildCertificateSvg(
  template: CertTemplateRecord,
  data: CertSampleData,
  options?: {
    qrDataUrl?: string;
    showHashFooter?: boolean;
    fingerprint?: string;
    verificationUrl?: string;
  },
): string {
  const w = CERT_CANVAS_WIDTH;
  const h = CERT_CANVAS_HEIGHT;
  const theme = CERT_THEMES[template.theme] ?? CERT_THEMES["classic-gold"];
  const monogram = escapeXml(deriveMonogram(data.firmName));

  const backgroundLayer = template.customBackgroundDataUrl
    ? `<image href="${escapeXml(template.customBackgroundDataUrl)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" />
       <rect x="0" y="0" width="${w}" height="${h}" fill="${theme.isDark ? "rgba(12,13,16,0.45)" : "rgba(255,253,249,0.32)"}" />`
    : `<rect x="0" y="0" width="${w}" height="${h}" fill="url(#certBg)" />
       <circle cx="${w / 2}" cy="${h * 0.44}" r="260" fill="${theme.accent}" fill-opacity="${theme.isDark ? "0.06" : "0.045"}" />`;

  const fieldsSvg = template.fields
    .filter((f) => f.visible)
    .map((f) => {
      const text = escapeXml(
        interpolateCertText(f.templateText, data, {
          textCase: f.textCase,
          maxChars: f.maxChars,
          dateFormat: f.dateFormat,
        }),
      );
      const px = Math.round((clampPercent(f.x) / 100) * w);
      const py = Math.round((clampPercent(f.y) / 100) * h);
      const anchor = f.align === "left" ? "start" : f.align === "right" ? "end" : "middle";
      const letterSpacing = f.key === "subtitle" || f.key === "firm_name" ? "3" : f.key === "headline" ? "1.5" : "0";
      return `<text x="${px}" y="${py}" text-anchor="${anchor}" fill="${escapeXml(f.color)}" font-family="${escapeXml(f.fontFamily)}" font-size="${f.fontSize}" font-weight="${f.fontWeight}" letter-spacing="${letterSpacing}">${text}</text>`;
    })
    .join("\n  ");

  const dividerSvg = `<line x1="${w * 0.28}" y1="${h * 0.505}" x2="${w * 0.72}" y2="${h * 0.505}" stroke="${theme.borderInner}" stroke-width="1.25" stroke-opacity="0.7" />`;

  const sig = template.signatory;
  const signatorySvg = sig.enabled
    ? (() => {
        const sx = w * 0.5;
        const sy = h * 0.785;
        const sigFont =
          sig.signatureStyle === "script"
            ? "'Brush Script MT', 'Snell Roundhand', Georgia, cursive"
            : sig.signatureStyle === "serif"
              ? "Georgia, serif"
              : "Inter, system-ui, sans-serif";
        const sigStyleAttr = sig.signatureStyle === "script" ? ' font-style="italic"' : "";
        return `<g>
    <text x="${sx}" y="${sy - 14}" text-anchor="middle" fill="${theme.textPrimary}" font-family="${sigFont}" font-size="${sig.signatureStyle === "script" ? 30 : 20}"${sigStyleAttr}>${escapeXml(sig.name)}</text>
    <line x1="${sx - 125}" y1="${sy}" x2="${sx + 125}" y2="${sy}" stroke="${theme.borderInner}" stroke-width="1.2" />
    <text x="${sx}" y="${sy + 20}" text-anchor="middle" fill="${theme.textPrimary}" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="600">${escapeXml(sig.name)}</text>
    <text x="${sx}" y="${sy + 38}" text-anchor="middle" fill="${theme.textMuted}" font-family="Inter, system-ui, sans-serif" font-size="11">${escapeXml(sig.title)}</text>
  </g>`;
      })()
    : "";

  const qr = template.qr;
  const qrSvg = qr.enabled
    ? (() => {
        const size = Math.max(64, Math.min(180, qr.size || 112));
        const cx = Math.round((clampPercent(qr.x) / 100) * w);
        const cy = Math.round((clampPercent(qr.y) / 100) * h);
        const x0 = Math.round(cx - size / 2);
        const y0 = Math.round(cy - size / 2);
        const pad = 8;
        const qrContent = options?.qrDataUrl
          ? `<image href="${escapeXml(options.qrDataUrl)}" x="${x0}" y="${y0}" width="${size}" height="${size}" />`
          : `<rect x="${x0}" y="${y0}" width="${size}" height="${size}" fill="#FFFFFF" stroke="${theme.borderInner}" stroke-width="1" />
             <rect x="${x0 + 10}" y="${y0 + 10}" width="24" height="24" fill="#111827" />
             <rect x="${x0 + size - 34}" y="${y0 + 10}" width="24" height="24" fill="#111827" />
             <rect x="${x0 + 10}" y="${y0 + size - 34}" width="24" height="24" fill="#111827" />
             <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#111827" font-family="ui-monospace, monospace" font-size="10" font-weight="700">QR VERIFY</text>`;
        const label = qr.showLabel
          ? `<text x="${cx}" y="${y0 + size + pad + 14}" text-anchor="middle" fill="${theme.textMuted}" font-family="'JetBrains Mono', ui-monospace, monospace" font-size="10" letter-spacing="1.2">SCAN TO VERIFY</text>`
          : "";
        return `<g>
    <rect x="${x0 - pad}" y="${y0 - pad}" width="${size + pad * 2}" height="${size + pad * 2}" rx="6" fill="#FFFFFF" stroke="${theme.borderInner}" stroke-width="1.25" />
    ${qrContent}
    ${label}
  </g>`;
      })()
    : "";

  const footerText =
    options?.showHashFooter !== false && (options?.fingerprint || options?.verificationUrl)
      ? `<text x="${w / 2}" y="${h - 46}" text-anchor="middle" fill="${theme.textMuted}" font-family="'JetBrains Mono', ui-monospace, monospace" font-size="10.5" letter-spacing="0.8">${escapeXml(
          [
            options?.fingerprint ? `SEAL ${options.fingerprint}` : null,
            options?.verificationUrl ? options.verificationUrl : null,
          ]
            .filter(Boolean)
            .join("  ·  "),
        )}</text>`
      : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="certBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${theme.bgStart}" />
      <stop offset="100%" stop-color="${theme.bgEnd}" />
    </linearGradient>
  </defs>
  ${backgroundLayer}
  <!-- Double institutional hairline frame -->
  <rect x="26" y="26" width="${w - 52}" height="${h - 52}" fill="none" stroke="${theme.borderOuter}" stroke-width="2.5" />
  <rect x="38" y="38" width="${w - 76}" height="${h - 76}" fill="none" stroke="${theme.borderInner}" stroke-width="1" />
  <!-- Corner registration marks -->
  <path d="M 38 72 L 38 38 L 72 38 M ${w - 72} 38 L ${w - 38} 38 L ${w - 38} 72 M 38 ${h - 72} L 38 ${h - 38} L 72 ${h - 38} M ${w - 72} ${h - 38} L ${w - 38} ${h - 38} L ${w - 38} ${h - 72}" fill="none" stroke="${theme.borderOuter}" stroke-width="3.5" />
  <!-- Top center crest seal -->
  <g transform="translate(${w / 2}, 62)">
    <circle cx="0" cy="0" r="22" fill="${theme.surface}" stroke="${theme.borderOuter}" stroke-width="1.75" />
    <circle cx="0" cy="0" r="17" fill="none" stroke="${theme.borderInner}" stroke-width="0.9" stroke-dasharray="2 2" />
    <text x="0" y="5" text-anchor="middle" fill="${theme.accent}" font-family="Georgia, serif" font-size="14" font-weight="700" letter-spacing="1">${monogram}</text>
  </g>
  ${dividerSvg}
  ${fieldsSvg}
  ${signatorySvg}
  ${qrSvg}
  ${footerText}
</svg>`;
}

function escapeCsvCell(value: string): string {
  const s = String(value ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function serializeCertificatesCsv(records: IssuedCertificateRecord[]): string {
  const headers = [
    "Certificate ID",
    "Verification Code",
    "Cryptographic Seal",
    "Tenant",
    "Certificate Type",
    "Template",
    "Trader Name",
    "Trader Email",
    "Account ID",
    "Account Size",
    "Metric",
    "Status",
    "Issued At",
    "Issued By",
    "Revoked Reason",
  ];
  const rows = records.map((r) =>
    [
      r.id,
      r.verificationCode,
      r.fingerprint,
      r.tenantName,
      CERT_TYPE_LABELS[r.certType] ?? r.certType,
      r.templateName,
      r.traderName,
      r.traderEmail,
      r.accountId,
      r.accountSize,
      r.metricDisplay,
      r.status,
      r.issuedAt,
      r.issuedBy,
      r.revokedReason ?? "",
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  return [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
}
