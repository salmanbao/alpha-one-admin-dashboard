/**
 * PFaaS Audit Remediation — Shared Pure Domain Logic & Cross-App Persisted Stores
 *
 * Decoupled, deterministic business rules and cross-app bridges supporting:
 *  - Pre-Funding Funded Trader Agreement E-Sign & W-8BEN / W-9 Tax Gate
 *  - Futures Prop Engine (CME attestation, EOD vs Intraday DD, contract scaling, billing)
 *  - Multi-Account Merge, Own-Account Trade Copier & Cross-Account Hedging Guard
 *  - Sim-to-Live Capital Graduation Desk <-> Trader Onboarding
 *  - Checkout Chargeback Defense (Visa VAMP / Mastercard ECP, MID Cascading, Representment)
 *  - Firm Owner Self-Service SaaS Billing <-> Platform GMV Rev-Share & COGS Margin Engine
 *  - Broker Server Login-Range Capacity & Sharding Collision Detector
 *  - Cross-Tenant Opt-In Fraud Consortium (salted SHA-256 privacy-preserving registry)
 *  - Conflict-safe custom tenant merge + tenant-scoped attention-center resolution
 */

/* -------------------------------------------------------------------------- */
/* Shared Channel Utility (storage + CustomEvent + BroadcastChannel)          */
/* -------------------------------------------------------------------------- */

function makeSyncedChannel(storageKey: string, eventName: string) {
  let version = 0;
  const listeners = new Set<() => void>();
  let bound = false;
  let bc: BroadcastChannel | null = null;

  function bump() {
    version += 1;
    listeners.forEach((fn) => fn());
  }

  function notify() {
    bump();
    if (typeof window !== "undefined") {
      try {
        window.dispatchEvent(new CustomEvent(eventName));
      } catch {
        // ignore
      }
      try {
        if (!bc && typeof BroadcastChannel !== "undefined") {
          bc = new BroadcastChannel("pfaas-audit-sync");
        }
        bc?.postMessage({ key: storageKey, ts: Date.now() });
      } catch {
        // ignore
      }
    }
  }

  function bind() {
    if (bound || typeof window === "undefined") return;
    bound = true;
    window.addEventListener("storage", (e) => {
      if (e.key === storageKey || e.key === null) bump();
    });
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel("pfaas-audit-sync");
        bc.onmessage = (msg) => {
          if (msg.data?.key === storageKey) bump();
        };
      } catch {
        // ignore
      }
    }
  }

  return {
    subscribe(fn: () => void): () => void {
      bind();
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    getVersion(): number {
      return version;
    },
    notify,
  };
}

/* -------------------------------------------------------------------------- */
/* Deterministic Salted SHA-256-Style Hash (Sync, SSR & Node Safe)            */
/* -------------------------------------------------------------------------- */

/**
 * Pure synchronous deterministic 64-hex digest (FNV-1a/Murmur-mixed multi-lane
 * salted hash) so fraud-consortium lookups and contract audit seals work
 * identically in SSR, browsers, and Node tests without async WebCrypto blocking.
 */
export function computeSaltedAuditHash(input: string, salt = "pfaas-consortium-v1"): string {
  const normalized = `${salt}::${input.trim().toLowerCase()}`;
  const seeds = [
    0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35,
    0x27d4eb2f, 0x165667b1, 0xd3a2646c, 0xfd7046c5,
  ];
  const hexParts: string[] = [];
  for (let lane = 0; lane < 8; lane += 1) {
    let h = seeds[lane] >>> 0;
    for (let i = 0; i < normalized.length; i += 1) {
      h ^= normalized.charCodeAt(i) + ((lane + 1) * 31);
      h = Math.imul(h, 0x01000193) >>> 0;
      h = ((h << 13) | (h >>> 19)) >>> 0;
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x7feb352d) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x846ca68b) >>> 0;
    h ^= h >>> 16;
    hexParts.push((h >>> 0).toString(16).padStart(8, "0"));
  }
  return hexParts.join("");
}

/* -------------------------------------------------------------------------- */
/* 1. Conflict-Safe Custom Tenants Merge & Attention Center Ack Persistence   */
/* -------------------------------------------------------------------------- */

export interface CustomTenantMinimal {
  id: string;
  updatedAt?: string;
}

/**
 * Merge local runtime tenants with freshly read `localStorage` tenants so
 * concurrent KYB approvals from Platform Admin are never clobbered by an
 * already-open Prop Admin tab.
 */
export function mergeCustomTenants<T extends CustomTenantMinimal>(
  current: T[],
  incoming: T[],
): T[] {
  const byId = new Map<string, T>();
  for (const item of current) {
    if (item && typeof item.id === "string") byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (item && typeof item.id === "string") {
      const existing = byId.get(item.id);
      if (!existing) {
        byId.set(item.id, item);
      } else {
        byId.set(item.id, { ...existing, ...item });
      }
    }
  }
  return Array.from(byId.values());
}

export const ATTENTION_ACK_STORAGE_KEY = "pfaas:demo:attention-ack";
export const ATTENTION_ACK_EVENT = "pfaas:attention-ack-updated";

export interface AttentionResolutionRecord {
  eventId: string;
  tenantId: string;
  status: "acknowledged" | "resolved";
  actor: string;
  at: string;
}

const attentionAckChannel = makeSyncedChannel(ATTENTION_ACK_STORAGE_KEY, ATTENTION_ACK_EVENT);
export const subscribeAttentionResolutions = attentionAckChannel.subscribe;
export const getAttentionResolutionsVersion = attentionAckChannel.getVersion;

export function readAttentionResolutions(): Record<string, AttentionResolutionRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(ATTENTION_ACK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, AttentionResolutionRecord>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function setAttentionEventResolution(
  tenantId: string,
  eventId: string,
  status: "acknowledged" | "resolved",
  actor: string,
): AttentionResolutionRecord {
  const key = `${tenantId}::${eventId}`;
  const rec: AttentionResolutionRecord = {
    eventId,
    tenantId,
    status,
    actor,
    at: new Date().toISOString(),
  };
  const map = readAttentionResolutions();
  map[key] = rec;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ATTENTION_ACK_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore
    }
  }
  attentionAckChannel.notify();
  return rec;
}

export function clearAttentionEventResolution(tenantId: string, eventId: string): void {
  const key = `${tenantId}::${eventId}`;
  const map = readAttentionResolutions();
  if (!(key in map)) return;
  delete map[key];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ATTENTION_ACK_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore
    }
  }
  attentionAckChannel.notify();
}

/* -------------------------------------------------------------------------- */
/* 2. Pre-Funding Funded Trader Agreement E-Sign & W-8BEN / W-9 Tax Gate      */
/* -------------------------------------------------------------------------- */

export type TaxFormType = "W-9" | "W-8BEN" | "W-8BEN-E";

export interface SignedAgreementRecord {
  accountId: string;
  contractVersion: string;
  signerFullName: string;
  signerEmail: string;
  signedAt: string;
  ipAddress: string;
  auditHash: string;
  taxFormType: TaxFormType;
  taxCountry: string;
  taxTinMasked: string;
  taxSubmittedAt: string;
  credentialsUnlocked: boolean;
}

export function validateTaxSubmission(input: {
  isUsPerson: boolean;
  legalName: string;
  country: string;
  tinOrSsn: string;
  treatyCountry?: string;
}): { valid: boolean; formType: TaxFormType; maskedTin: string; error?: string } {
  const formType: TaxFormType = input.isUsPerson ? "W-9" : "W-8BEN";
  if (input.legalName.trim().length < 3) {
    return { valid: false, formType, maskedTin: "", error: "Enter your full legal name matching KYC." };
  }
  if (!input.country.trim()) {
    return { valid: false, formType, maskedTin: "", error: "Select your country of tax residence." };
  }
  const digits = input.tinOrSsn.replace(/[^A-Za-z0-9]/g, "");
  if (input.isUsPerson && digits.length !== 9) {
    return {
      valid: false,
      formType,
      maskedTin: "",
      error: "US W-9 requires a valid 9-digit SSN or EIN.",
    };
  }
  if (!input.isUsPerson && digits.length < 5) {
    return {
      valid: false,
      formType,
      maskedTin: "",
      error: "W-8BEN requires your Foreign Tax Identifying Number (FTIN, min 5 chars).",
    };
  }
  const maskedTin = `${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
  return { valid: true, formType, maskedTin };
}

export const SIGNED_AGREEMENTS_KEY = "pfaas:demo:signed-agreements";
export const SIGNED_AGREEMENTS_EVENT = "pfaas:signed-agreements-updated";
const agreementChannel = makeSyncedChannel(SIGNED_AGREEMENTS_KEY, SIGNED_AGREEMENTS_EVENT);
export const subscribeSignedAgreements = agreementChannel.subscribe;
export const getSignedAgreementsVersion = agreementChannel.getVersion;

export function readSignedAgreements(): Record<string, SignedAgreementRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SIGNED_AGREEMENTS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, SignedAgreementRecord>;
  } catch {
    return {};
  }
}

export function saveSignedAgreement(rec: SignedAgreementRecord): void {
  const all = readSignedAgreements();
  all[rec.accountId] = rec;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SIGNED_AGREEMENTS_KEY, JSON.stringify(all));
    } catch {
      // ignore
    }
  }
  agreementChannel.notify();
}

/* -------------------------------------------------------------------------- */
/* 3. Futures Prop Engine (EOD vs Intraday DD + Contract Scaling)             */
/* -------------------------------------------------------------------------- */

export type FuturesDrawdownMode = "eod" | "intraday";

export interface FuturesDrawdownInput {
  mode: FuturesDrawdownMode;
  startingBalance: number;
  maxTrailingDrawdownUsd: number;
  currentBalance: number;
  currentEquity: number;
  eodHighWaterMark: number;
  intradayHighWaterMark: number;
  lockAtStartingBalance?: boolean;
}

export interface FuturesDrawdownResult {
  activeHighWaterMark: number;
  liquidationThresholdUsd: number;
  remainingBufferUsd: number;
  usedPct: number;
  lockedAtOrigin: boolean;
  status: "healthy" | "caution" | "breached";
}

export function computeFuturesTrailingDrawdown(
  input: FuturesDrawdownInput,
): FuturesDrawdownResult {
  const hwm =
    input.mode === "eod"
      ? Math.max(input.startingBalance, input.eodHighWaterMark)
      : Math.max(input.startingBalance, input.intradayHighWaterMark, input.currentEquity);
  const rawThreshold = hwm - input.maxTrailingDrawdownUsd;
  const lockedAtOrigin =
    Boolean(input.lockAtStartingBalance) && rawThreshold >= input.startingBalance;
  const liquidationThresholdUsd = lockedAtOrigin ? input.startingBalance : rawThreshold;
  const effectiveValue = input.mode === "eod" ? input.currentBalance : input.currentEquity;
  const remainingBufferUsd = Number((effectiveValue - liquidationThresholdUsd).toFixed(2));
  const usedUsd = Math.max(0, input.maxTrailingDrawdownUsd - remainingBufferUsd);
  const usedPct =
    input.maxTrailingDrawdownUsd > 0
      ? Number(Math.min(100, Math.max(0, (usedUsd / input.maxTrailingDrawdownUsd) * 100)).toFixed(1))
      : 0;
  const status: FuturesDrawdownResult["status"] =
    remainingBufferUsd <= 0 ? "breached" : usedPct >= 75 ? "caution" : "healthy";

  return {
    activeHighWaterMark: Number(hwm.toFixed(2)),
    liquidationThresholdUsd: Number(liquidationThresholdUsd.toFixed(2)),
    remainingBufferUsd,
    usedPct,
    lockedAtOrigin,
    status,
  };
}

export interface FuturesScalingStep {
  minProfitUsd: number;
  maxMiniContracts: number;
  maxMicroContracts: number;
  tierName: string;
}

export const DEFAULT_FUTURES_SCALING_LADDER: FuturesScalingStep[] = [
  { minProfitUsd: 0, maxMiniContracts: 2, maxMicroContracts: 20, tierName: "Tier 1 · Starter" },
  { minProfitUsd: 2000, maxMiniContracts: 4, maxMicroContracts: 40, tierName: "Tier 2 · Buffer Built" },
  { minProfitUsd: 4500, maxMiniContracts: 6, maxMicroContracts: 60, tierName: "Tier 3 · Scaled Pro" },
  { minProfitUsd: 8000, maxMiniContracts: 10, maxMicroContracts: 100, tierName: "Tier 4 · Max Allocation" },
];

export function resolveFuturesContractCap(
  realizedProfitUsd: number,
  ladder: FuturesScalingStep[] = DEFAULT_FUTURES_SCALING_LADDER,
): FuturesScalingStep {
  let active = ladder[0];
  for (const step of ladder) {
    if (realizedProfitUsd >= step.minProfitUsd) active = step;
  }
  return active;
}

/* -------------------------------------------------------------------------- */
/* 4. Multi-Account Merge, Own-Account Copier & Cross-Account Hedging Guard   */
/* -------------------------------------------------------------------------- */

export interface MergeCandidateAccount {
  id: string;
  programName: string;
  phase: string;
  status: string;
  startingBalance: number;
  openPositionCount: number;
}

export interface MergeValidationResult {
  eligible: boolean;
  combinedCapitalUsd: number;
  capUsd: number;
  reasons: string[];
}

export function validateAccountMerge(
  accounts: MergeCandidateAccount[],
  maxAllocationCapUsd = 400_000,
): MergeValidationResult {
  const reasons: string[] = [];
  if (accounts.length < 2) {
    reasons.push("Select at least 2 funded accounts to merge.");
  }
  const nonFunded = accounts.filter((a) => a.phase !== "funded" || a.status !== "active");
  if (nonFunded.length > 0) {
    reasons.push("Only active Funded accounts can be merged.");
  }
  const openPos = accounts.filter((a) => a.openPositionCount > 0);
  if (openPos.length > 0) {
    reasons.push(
      `All accounts must be flat before merge (${openPos.map((a) => a.id).join(", ")} have open positions).`,
    );
  }
  const programs = new Set(accounts.map((a) => a.programName));
  if (programs.size > 1) {
    reasons.push("Accounts must belong to the same challenge program family.");
  }
  const combinedCapitalUsd = accounts.reduce((sum, a) => sum + a.startingBalance, 0);
  if (combinedCapitalUsd > maxAllocationCapUsd) {
    reasons.push(
      `Combined capital ($${combinedCapitalUsd.toLocaleString()}) exceeds max allocation cap ($${maxAllocationCapUsd.toLocaleString()}).`,
    );
  }
  return {
    eligible: reasons.length === 0,
    combinedCapitalUsd,
    capUsd: maxAllocationCapUsd,
    reasons,
  };
}

export interface OpenPositionBrief {
  accountId: string;
  symbol: string;
  side: "BUY" | "SELL";
  lots: number;
}

export interface CrossAccountHedgeAlert {
  detected: boolean;
  conflictingAccountIds: string[];
  conflictingSide?: "BUY" | "SELL";
  totalOpposingLots: number;
  message?: string;
}

export function detectCrossAccountHedge(
  targetAccountId: string,
  symbol: string,
  proposedSide: "BUY" | "SELL",
  allOpenPositions: OpenPositionBrief[],
): CrossAccountHedgeAlert {
  const opposingSide: "BUY" | "SELL" = proposedSide === "BUY" ? "SELL" : "BUY";
  const conflicts = allOpenPositions.filter(
    (p) =>
      p.accountId !== targetAccountId &&
      p.symbol.toUpperCase() === symbol.toUpperCase() &&
      p.side === opposingSide,
  );
  if (conflicts.length === 0) {
    return { detected: false, conflictingAccountIds: [], totalOpposingLots: 0 };
  }
  const conflictingAccountIds = Array.from(new Set(conflicts.map((c) => c.accountId)));
  const totalOpposingLots = Number(
    conflicts.reduce((sum, c) => sum + c.lots, 0).toFixed(2),
  );
  return {
    detected: true,
    conflictingAccountIds,
    conflictingSide: opposingSide,
    totalOpposingLots,
    message: `Cross-account hedging warning: placing ${proposedSide} ${symbol} on ${targetAccountId} opposes ${totalOpposingLots}L ${opposingSide} currently open on ${conflictingAccountIds.join(", ")}.`,
  };
}

export function computeProportionalCopyLots(
  masterLots: number,
  masterBalance: number,
  followerBalance: number,
): number {
  if (masterLots <= 0 || masterBalance <= 0 || followerBalance <= 0) return 0.01;
  const scaled = (masterLots * followerBalance) / masterBalance;
  return Math.max(0.01, Number(scaled.toFixed(2)));
}

/* -------------------------------------------------------------------------- */
/* 5. Chargeback Defense, Visa VAMP / Mastercard ECP & MID Cascading          */
/* -------------------------------------------------------------------------- */

export interface ChargebackRatioMetrics {
  visaVampRatioPct: number;
  mastercardEcpRatioPct: number;
  visaStatus: "safe" | "warning" | "breach";
  mastercardStatus: "safe" | "warning" | "breach";
  rdrDeflectedCount: number;
  preventedLossUsd: number;
}

export function computeChargebackRatios(input: {
  visaTxCount: number;
  visaDisputes: number;
  visaTc40FraudAlerts: number;
  mcTxCount: number;
  mcDisputes: number;
  rdrDeflectedCount: number;
  avgTicketUsd: number;
}): ChargebackRatioMetrics {
  const visaVampRatioPct =
    input.visaTxCount > 0
      ? Number((((input.visaDisputes + input.visaTc40FraudAlerts) / input.visaTxCount) * 100).toFixed(2))
      : 0;
  const mastercardEcpRatioPct =
    input.mcTxCount > 0
      ? Number(((input.mcDisputes / input.mcTxCount) * 100).toFixed(2))
      : 0;
  const classify = (pct: number): "safe" | "warning" | "breach" =>
    pct >= 0.9 ? "breach" : pct >= 0.65 ? "warning" : "safe";

  return {
    visaVampRatioPct,
    mastercardEcpRatioPct,
    visaStatus: classify(visaVampRatioPct),
    mastercardStatus: classify(mastercardEcpRatioPct),
    rdrDeflectedCount: input.rdrDeflectedCount,
    preventedLossUsd: Number((input.rdrDeflectedCount * input.avgTicketUsd).toFixed(2)),
  };
}

export interface MidRouteRule {
  id: string;
  pspName: string;
  priority: number;
  regions: string[];
  cardNetworks: Array<"VISA" | "MASTERCARD" | "AMEX" | "CRYPTO">;
  approvalRatePct: number;
  vampRatioPct: number;
  enabled: boolean;
  dailyVolumeUsedUsd: number;
  dailyCapUsd: number;
}

export function selectCascadingMid(
  rules: MidRouteRule[],
  region: string,
  network: "VISA" | "MASTERCARD" | "AMEX" | "CRYPTO",
  amountUsd: number,
): MidRouteRule | null {
  const eligible = rules
    .filter(
      (r) =>
        r.enabled &&
        r.vampRatioPct < 0.9 &&
        r.dailyVolumeUsedUsd + amountUsd <= r.dailyCapUsd &&
        (r.regions.includes("GLOBAL") || r.regions.includes(region)) &&
        r.cardNetworks.includes(network),
    )
    .sort((a, b) => a.priority - b.priority);
  return eligible[0] ?? null;
}

/* -------------------------------------------------------------------------- */
/* 6. PFaaS GMV Rev-Share & Pass-Through COGS Margin Engine                   */
/* -------------------------------------------------------------------------- */

export interface TenantMarginInput {
  tenantId: string;
  tenantName: string;
  baseSaasFeeUsd: number;
  monthlyGmvUsd: number;
  revShareBps: number;
  kycVerificationsCount: number;
  kycUnitCostUsd: number;
  cmeSeatsCount: number;
  cmeSeatCostUsd: number;
  bridgeHostCostUsd: number;
  aiTokenCostUsd: number;
}

export interface TenantMarginOutput {
  revShareUsd: number;
  totalRevenueUsd: number;
  totalPassThroughCogsUsd: number;
  grossProfitUsd: number;
  grossMarginPct: number;
  unprofitable: boolean;
}

export function computeTenantMarginMetrics(input: TenantMarginInput): TenantMarginOutput {
  const revShareUsd = Number(((input.monthlyGmvUsd * input.revShareBps) / 10_000).toFixed(2));
  const totalRevenueUsd = Number((input.baseSaasFeeUsd + revShareUsd).toFixed(2));
  const totalPassThroughCogsUsd = Number(
    (
      input.kycVerificationsCount * input.kycUnitCostUsd +
      input.cmeSeatsCount * input.cmeSeatCostUsd +
      input.bridgeHostCostUsd +
      input.aiTokenCostUsd
    ).toFixed(2),
  );
  const grossProfitUsd = Number((totalRevenueUsd - totalPassThroughCogsUsd).toFixed(2));
  const grossMarginPct =
    totalRevenueUsd > 0 ? Number(((grossProfitUsd / totalRevenueUsd) * 100).toFixed(1)) : 0;

  return {
    revShareUsd,
    totalRevenueUsd,
    totalPassThroughCogsUsd,
    grossProfitUsd,
    grossMarginPct,
    unprofitable: grossMarginPct < 25 || grossProfitUsd < 0,
  };
}

/* -------------------------------------------------------------------------- */
/* 7. Broker Server Login-Range Capacity & Collision Detector                 */
/* -------------------------------------------------------------------------- */

export interface LoginRangeBlock {
  id: string;
  serverId: string;
  tenantId: string;
  tenantName: string;
  startLogin: number;
  endLogin: number;
  activeLogins: number;
}

export function evaluateLoginRangeCapacity(block: LoginRangeBlock): {
  totalSlots: number;
  utilizationPct: number;
  exhaustionWarning: boolean;
} {
  const totalSlots = Math.max(1, block.endLogin - block.startLogin + 1);
  const utilizationPct = Number(((block.activeLogins / totalSlots) * 100).toFixed(1));
  return {
    totalSlots,
    utilizationPct,
    exhaustionWarning: utilizationPct >= 80,
  };
}

export function detectLoginRangeCollision(
  existing: LoginRangeBlock[],
  candidate: Pick<LoginRangeBlock, "serverId" | "startLogin" | "endLogin"> & { id?: string },
): LoginRangeBlock | null {
  if (candidate.endLogin < candidate.startLogin) return existing[0] ?? null;
  for (const b of existing) {
    if (b.serverId !== candidate.serverId) continue;
    if (candidate.id && b.id === candidate.id) continue;
    if (candidate.startLogin <= b.endLogin && candidate.endLogin >= b.startLogin) {
      return b;
    }
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* 8. Cross-App Shared Bridges (Graduation, SaaS Upgrades, Fraud Consortium)  */
/* -------------------------------------------------------------------------- */

export const LIVE_GRADUATIONS_KEY = "pfaas:demo:live-graduations";
export const LIVE_GRADUATIONS_EVENT = "pfaas:live-graduations-updated";

export interface LiveGraduationRecord {
  id: string;
  tenantId: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  simAccountId: string;
  completedPayouts: number;
  netProfitPct: number;
  profitBufferCarryoverUsd: number;
  allocatedLiveCapitalUsd: number;
  lpVenue: string;
  liveSubAccountLogin: string;
  interviewSlot?: string;
  status: "eligible" | "invited" | "interview_scheduled" | "accepted" | "live_active";
  updatedAt: string;
}

const DEFAULT_LIVE_GRADUATIONS: LiveGraduationRecord[] = [
  {
    id: "GRAD-2026-01",
    tenantId: "tenant-alpha",
    traderId: "TR-1001",
    traderName: "Alex Rivera",
    traderEmail: "alex.rivera@apexmarkets.io",
    simAccountId: "ACC-90210",
    completedPayouts: 4,
    netProfitPct: 18.4,
    profitBufferCarryoverUsd: 12450,
    allocatedLiveCapitalUsd: 200000,
    lpVenue: "LMAX Institutional LD4 (A-Book STP)",
    liveSubAccountLogin: "LIVE-A884210",
    interviewSlot: "Thu, 15:00 UTC · Risk Desk Call",
    status: "invited",
    updatedAt: "2026-12-16T10:30:00.000Z",
  },
  {
    id: "GRAD-2026-02",
    tenantId: "tenant-alpha",
    traderId: "TR-1044",
    traderName: "Elena Rostova",
    traderEmail: "elena.r@propdesk.co",
    simAccountId: "ACC-88412",
    completedPayouts: 5,
    netProfitPct: 22.1,
    profitBufferCarryoverUsd: 18900,
    allocatedLiveCapitalUsd: 150000,
    lpVenue: "PrimeXM Equinix NY4 (A-Book)",
    liveSubAccountLogin: "LIVE-A884219",
    status: "eligible",
    updatedAt: "2026-12-15T18:10:00.000Z",
  },
  {
    id: "GRAD-2026-03",
    tenantId: "tenant-alpha",
    traderId: "TR-1099",
    traderName: "Marcus Vance",
    traderEmail: "m.vance@quantflow.io",
    simAccountId: "ACC-74209",
    completedPayouts: 6,
    netProfitPct: 27.6,
    profitBufferCarryoverUsd: 24000,
    allocatedLiveCapitalUsd: 250000,
    lpVenue: "LMAX Institutional LD4 (A-Book STP)",
    liveSubAccountLogin: "LIVE-A883904",
    status: "live_active",
    updatedAt: "2026-12-12T09:00:00.000Z",
  },
];

const gradChannel = makeSyncedChannel(LIVE_GRADUATIONS_KEY, LIVE_GRADUATIONS_EVENT);
export const subscribeLiveGraduations = gradChannel.subscribe;
export const getLiveGraduationsVersion = gradChannel.getVersion;

export function listLiveGraduations(): LiveGraduationRecord[] {
  if (typeof window === "undefined") return DEFAULT_LIVE_GRADUATIONS;
  try {
    const raw = window.localStorage.getItem(LIVE_GRADUATIONS_KEY);
    if (!raw) return DEFAULT_LIVE_GRADUATIONS;
    const parsed = JSON.parse(raw) as LiveGraduationRecord[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_LIVE_GRADUATIONS;
  } catch {
    return DEFAULT_LIVE_GRADUATIONS;
  }
}

export function upsertLiveGraduation(rec: LiveGraduationRecord): LiveGraduationRecord {
  const list = listLiveGraduations();
  const exists = list.some((g) => g.id === rec.id);
  const next = exists
    ? list.map((g) => (g.id === rec.id ? { ...rec, updatedAt: new Date().toISOString() } : g))
    : [{ ...rec, updatedAt: new Date().toISOString() }, ...list];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LIVE_GRADUATIONS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  gradChannel.notify();
  return rec;
}

/* Fraud Consortium Shared Opt-In Registry */
export const FRAUD_CONSORTIUM_KEY = "pfaas:demo:fraud-consortium";
export const FRAUD_CONSORTIUM_EVENT = "pfaas:fraud-consortium-updated";

export type FraudSignalCategory =
  | "chargeback_abuser"
  | "kyc_forgery"
  | "hft_latency_arb"
  | "payout_wallet_cluster"
  | "multi_account_hedging";

export interface FraudConsortiumSignal {
  id: string;
  hash: string;
  identifierType: "email" | "wallet" | "kyc_doc" | "device_fp";
  category: FraudSignalCategory;
  severity: "high" | "critical";
  reportedByTenantId: string;
  reportedByTenantLabel: string;
  confirmedIncidents: number;
  createdAt: string;
  notes: string;
}

export interface FraudConsortiumState {
  optedInTenantIds: string[];
  signals: FraudConsortiumSignal[];
}

const DEFAULT_FRAUD_CONSORTIUM: FraudConsortiumState = {
  optedInTenantIds: ["tenant-alpha", "tenant-beta", "tenant-delta"],
  signals: [
    {
      id: "FC-9001",
      hash: computeSaltedAuditHash("chargeback.ring@proton.me"),
      identifierType: "email",
      category: "chargeback_abuser",
      severity: "critical",
      reportedByTenantId: "tenant-beta",
      reportedByTenantLabel: "Beta Funded LLC",
      confirmedIncidents: 3,
      createdAt: "2026-12-10T14:20:00.000Z",
      notes: "Friendly fraud Visa RDR disputes filed across 3 funded evaluations after max-DD breach.",
    },
    {
      id: "FC-9002",
      hash: computeSaltedAuditHash("TX9kL8mQ2pR7vN4xW6yZ1cB5fH3jK8sM2e"),
      identifierType: "wallet",
      category: "payout_wallet_cluster",
      severity: "high",
      reportedByTenantId: "tenant-delta",
      reportedByTenantLabel: "Delta Prop Group",
      confirmedIncidents: 4,
      createdAt: "2026-12-12T08:45:00.000Z",
      notes: "TRC-20 USDT withdrawal wallet linked to 4 distinct KYC identities using mirrored hedging.",
    },
    {
      id: "FC-9003",
      hash: computeSaltedAuditHash("PASS-UK-99812044"),
      identifierType: "kyc_doc",
      category: "kyc_forgery",
      severity: "critical",
      reportedByTenantId: "tenant-alpha",
      reportedByTenantLabel: "Alpha Capital",
      confirmedIncidents: 2,
      createdAt: "2026-12-14T16:15:00.000Z",
      notes: "Synthetic ID splice detected by Sumsub liveness + manual forensic review.",
    },
  ],
};

const consortiumChannel = makeSyncedChannel(FRAUD_CONSORTIUM_KEY, FRAUD_CONSORTIUM_EVENT);
export const subscribeFraudConsortium = consortiumChannel.subscribe;
export const getFraudConsortiumVersion = consortiumChannel.getVersion;

export function readFraudConsortium(): FraudConsortiumState {
  if (typeof window === "undefined") return DEFAULT_FRAUD_CONSORTIUM;
  try {
    const raw = window.localStorage.getItem(FRAUD_CONSORTIUM_KEY);
    if (!raw) return DEFAULT_FRAUD_CONSORTIUM;
    const parsed = JSON.parse(raw) as FraudConsortiumState;
    return parsed && Array.isArray(parsed.signals) ? parsed : DEFAULT_FRAUD_CONSORTIUM;
  } catch {
    return DEFAULT_FRAUD_CONSORTIUM;
  }
}

export function writeFraudConsortium(state: FraudConsortiumState): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(FRAUD_CONSORTIUM_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }
  consortiumChannel.notify();
}

export function matchFraudConsortiumIdentifier(
  rawIdentifier: string,
  state: FraudConsortiumState = readFraudConsortium(),
): FraudConsortiumSignal | null {
  if (!rawIdentifier.trim()) return null;
  const digest = computeSaltedAuditHash(rawIdentifier);
  return state.signals.find((s) => s.hash === digest) ?? null;
}

/* Firm SaaS Billing Upgrade Requests Bridge */
export const SAAS_UPGRADE_REQUESTS_KEY = "pfaas:demo:saas-upgrade-requests";
export const SAAS_UPGRADE_REQUESTS_EVENT = "pfaas:saas-upgrade-requests-updated";

export interface SaasUpgradeRequest {
  id: string;
  tenantId: string;
  tenantName: string;
  fromPlan: string;
  toPlan: string;
  requestedAddons: string[];
  monthlyDeltaUsd: number;
  status: "pending" | "approved" | "applied";
  requestedBy: string;
  requestedAt: string;
}

const saasReqChannel = makeSyncedChannel(SAAS_UPGRADE_REQUESTS_KEY, SAAS_UPGRADE_REQUESTS_EVENT);
export const subscribeSaasUpgradeRequests = saasReqChannel.subscribe;
export const getSaasUpgradeRequestsVersion = saasReqChannel.getVersion;

export function listSaasUpgradeRequests(): SaasUpgradeRequest[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAAS_UPGRADE_REQUESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SaasUpgradeRequest[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function submitSaasUpgradeRequest(
  req: Omit<SaasUpgradeRequest, "id" | "requestedAt" | "status">,
): SaasUpgradeRequest {
  const created: SaasUpgradeRequest = {
    ...req,
    id: `UPG-${Date.now().toString(36).toUpperCase().slice(-5)}`,
    status: "pending",
    requestedAt: new Date().toISOString(),
  };
  const next = [created, ...listSaasUpgradeRequests()];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SAAS_UPGRADE_REQUESTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  saasReqChannel.notify();
  return created;
}

export function updateSaasUpgradeRequestStatus(
  id: string,
  status: SaasUpgradeRequest["status"],
): SaasUpgradeRequest | null {
  const all = listSaasUpgradeRequests();
  const target = all.find((r) => r.id === id);
  if (!target) return null;
  const updated: SaasUpgradeRequest = { ...target, status };
  const next = all.map((r) => (r.id === id ? updated : r));
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SAAS_UPGRADE_REQUESTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  saasReqChannel.notify();
  return updated;
}

/* -------------------------------------------------------------------------- */
/* 9. Shared Futures Billing, Subscriptions & CME Attestation Bridge          */
/* -------------------------------------------------------------------------- */

export const FUTURES_BILLING_STORAGE_KEY = "pfaas:demo:futures-billing";
export const FUTURES_BILLING_EVENT = "pfaas:futures-billing-updated";

export type FuturesPlatformVenue = "Rithmic" | "Tradovate" | "ProjectX";
export type FuturesBillingStatus =
  | "active"
  | "paused"
  | "dunning_grace"
  | "passed_awaiting_activation";
export type FuturesSubscriberType = "non_professional" | "professional";
export type FuturesSubscriptionAction =
  | "pause"
  | "resume"
  | "retry_dunning"
  | "pay_activation";

export interface SharedFuturesSubscription {
  id: string;
  tenantId: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  planName: string;
  platform: FuturesPlatformVenue;
  monthlyFeeUsd: number;
  status: FuturesBillingStatus;
  nextRebillDate: string;
  activationFeeUsd: number;
  activationPaid: boolean;
  realizedProfitUsd: number;
  balanceUsd: number;
  equityUsd: number;
  eodHwmUsd: number;
  intradayHwmUsd: number;
  startingBalanceUsd: number;
  maxDdUsd: number;
  exchangeFeedLabel: string;
  updatedAt: string;
}

export interface SharedCmeAttestation {
  traderId: string;
  traderName: string;
  traderEmail: string;
  subscriberType: FuturesSubscriberType;
  exchanges: string[];
  signed: boolean;
  signedAt?: string;
  monthlyExchangeFeeUsd: number;
}

export interface SharedFuturesBillingState {
  subscriptions: SharedFuturesSubscription[];
  attestations: Record<string, SharedCmeAttestation>;
}

export function computeCmeMonthlyFeeUsd(
  subscriberType: FuturesSubscriberType,
  exchanges: string[],
): number {
  return subscriberType === "non_professional" ? 0 : exchanges.length * 135;
}

export function formatCmeFeedLabel(
  subscriberType: FuturesSubscriberType,
  exchanges: string[],
): string {
  const list = exchanges.length > 0 ? exchanges.join("/") : "CME";
  if (subscriberType === "non_professional") {
    return `${list} Non-Pro ($0/mo bundled)`;
  }
  const fee = computeCmeMonthlyFeeUsd(subscriberType, exchanges);
  return `${list} Pro ($${fee}/mo)`;
}

export const DEFAULT_FUTURES_BILLING_STATE: SharedFuturesBillingState = {
  subscriptions: [
    {
      id: "FUT-50K-8821",
      tenantId: "tenant-alpha",
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      traderEmail: "alex.rivera@apexmarkets.io",
      planName: "$50K E-Mini Combine (CME)",
      platform: "Tradovate",
      monthlyFeeUsd: 49,
      status: "passed_awaiting_activation",
      nextRebillDate: "Auto-stops upon $149 Funded Activation",
      activationFeeUsd: 149,
      activationPaid: false,
      realizedProfitUsd: 3180,
      balanceUsd: 53180,
      equityUsd: 53180,
      eodHwmUsd: 53180,
      intradayHwmUsd: 53420,
      startingBalanceUsd: 50000,
      maxDdUsd: 2500,
      exchangeFeedLabel: "CME/CBOT/NYMEX/COMEX Non-Pro ($0/mo bundled)",
      updatedAt: "2026-12-16T10:15:00.000Z",
    },
    {
      id: "FUT-150K-9012",
      tenantId: "tenant-alpha",
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      traderEmail: "alex.rivera@apexmarkets.io",
      planName: "$150K Pro Combine (CME/COMEX)",
      platform: "Rithmic",
      monthlyFeeUsd: 149,
      status: "active",
      nextRebillDate: "Jan 04, 2027",
      activationFeeUsd: 149,
      activationPaid: false,
      realizedProfitUsd: 4820,
      balanceUsd: 154820,
      equityUsd: 155410,
      eodHwmUsd: 154900,
      intradayHwmUsd: 156150,
      startingBalanceUsd: 150000,
      maxDdUsd: 4500,
      exchangeFeedLabel: "CME/CBOT/NYMEX/COMEX Non-Pro ($0/mo bundled)",
      updatedAt: "2026-12-16T09:00:00.000Z",
    },
    {
      id: "FUT-25K-7704",
      tenantId: "tenant-alpha",
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      traderEmail: "alex.rivera@apexmarkets.io",
      planName: "$25K Micro Starter",
      platform: "ProjectX",
      monthlyFeeUsd: 35,
      status: "dunning_grace",
      nextRebillDate: "48h Grace · Expires in 36h",
      activationFeeUsd: 129,
      activationPaid: false,
      realizedProfitUsd: 940,
      balanceUsd: 25940,
      equityUsd: 25940,
      eodHwmUsd: 26100,
      intradayHwmUsd: 26280,
      startingBalanceUsd: 25000,
      maxDdUsd: 1500,
      exchangeFeedLabel: "CME/CBOT/NYMEX/COMEX Non-Pro ($0/mo bundled)",
      updatedAt: "2026-12-16T08:30:00.000Z",
    },
    {
      id: "FUT-150K-0904",
      tenantId: "tenant-alpha",
      traderId: "TR-1044",
      traderName: "Claire Beaumont",
      traderEmail: "claire.beaumont@propdesk.co",
      planName: "$150K Intraday Futures Pro",
      platform: "Rithmic",
      monthlyFeeUsd: 325,
      status: "dunning_grace",
      nextRebillDate: "48h Grace · Retry 2/3 in 6h",
      activationFeeUsd: 149,
      activationPaid: false,
      realizedProfitUsd: 2640,
      balanceUsd: 152640,
      equityUsd: 152910,
      eodHwmUsd: 153100,
      intradayHwmUsd: 153600,
      startingBalanceUsd: 150000,
      maxDdUsd: 4500,
      exchangeFeedLabel: "CME/CBOT Full Bundle ($39/mo)",
      updatedAt: "2026-12-15T18:20:00.000Z",
    },
    {
      id: "FUT-100K-1412",
      tenantId: "tenant-alpha",
      traderId: "TR-1088",
      traderName: "Kenji Takahashi",
      traderEmail: "kenji.t@quantflow.jp",
      planName: "$100K EOD Futures Combine",
      platform: "Tradovate",
      monthlyFeeUsd: 245,
      status: "active",
      nextRebillDate: "Funded · $0 Monthly Eval Fee",
      activationFeeUsd: 149,
      activationPaid: true,
      realizedProfitUsd: 6420,
      balanceUsd: 106420,
      equityUsd: 106420,
      eodHwmUsd: 106420,
      intradayHwmUsd: 106950,
      startingBalanceUsd: 100000,
      maxDdUsd: 3000,
      exchangeFeedLabel: "CME/NYMEX Non-Pro ($0/mo bundled)",
      updatedAt: "2026-12-14T11:45:00.000Z",
    },
  ],
  attestations: {
    "TR-1001": {
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      traderEmail: "alex.rivera@apexmarkets.io",
      subscriberType: "non_professional",
      exchanges: ["CME", "CBOT", "NYMEX", "COMEX"],
      signed: false,
      monthlyExchangeFeeUsd: 0,
    },
    "TR-1044": {
      traderId: "TR-1044",
      traderName: "Claire Beaumont",
      traderEmail: "claire.beaumont@propdesk.co",
      subscriberType: "non_professional",
      exchanges: ["CME", "CBOT"],
      signed: true,
      signedAt: "2026-12-11T14:00:00.000Z",
      monthlyExchangeFeeUsd: 0,
    },
    "TR-1088": {
      traderId: "TR-1088",
      traderName: "Kenji Takahashi",
      traderEmail: "kenji.t@quantflow.jp",
      subscriberType: "non_professional",
      exchanges: ["CME", "NYMEX"],
      signed: true,
      signedAt: "2026-12-09T09:15:00.000Z",
      monthlyExchangeFeeUsd: 0,
    },
  },
};

export function applyCmeAttestationToState(
  state: SharedFuturesBillingState,
  input: {
    traderId: string;
    traderName: string;
    traderEmail: string;
    subscriberType: FuturesSubscriberType;
    exchanges: string[];
    nowIso?: string;
  },
): SharedFuturesBillingState {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const normalizedExchanges = Array.from(new Set(input.exchanges));
  const monthlyExchangeFeeUsd = computeCmeMonthlyFeeUsd(
    input.subscriberType,
    normalizedExchanges,
  );
  const feedLabel = formatCmeFeedLabel(input.subscriberType, normalizedExchanges);

  const nextAttestation: SharedCmeAttestation = {
    traderId: input.traderId,
    traderName: input.traderName,
    traderEmail: input.traderEmail,
    subscriberType: input.subscriberType,
    exchanges: normalizedExchanges,
    signed: true,
    signedAt: nowIso,
    monthlyExchangeFeeUsd,
  };

  return {
    subscriptions: state.subscriptions.map((sub) =>
      sub.traderId === input.traderId
        ? { ...sub, exchangeFeedLabel: feedLabel, updatedAt: nowIso }
        : sub,
    ),
    attestations: {
      ...state.attestations,
      [input.traderId]: nextAttestation,
    },
  };
}

export function applyFuturesSubscriptionActionToState(
  state: SharedFuturesBillingState,
  subId: string,
  action: FuturesSubscriptionAction,
  nowIso = new Date().toISOString(),
): SharedFuturesBillingState {
  return {
    ...state,
    subscriptions: state.subscriptions.map((sub) => {
      if (sub.id !== subId) return sub;
      if (action === "pay_activation") {
        return {
          ...sub,
          activationPaid: true,
          status: "active",
          nextRebillDate: "Funded · Monthly Rebill Cancelled",
          updatedAt: nowIso,
        };
      }
      if (action === "pause") {
        return {
          ...sub,
          status: "paused",
          nextRebillDate: "Paused (data seat held)",
          updatedAt: nowIso,
        };
      }
      if (action === "resume") {
        return {
          ...sub,
          status: "active",
          nextRebillDate: "Jan 18, 2027",
          updatedAt: nowIso,
        };
      }
      // retry_dunning
      return {
        ...sub,
        status: "active",
        nextRebillDate: "Recovered · Next rebill +30d",
        updatedAt: nowIso,
      };
    }),
  };
}

const futuresBillingChannel = makeSyncedChannel(
  FUTURES_BILLING_STORAGE_KEY,
  FUTURES_BILLING_EVENT,
);
export const subscribeFuturesBilling = futuresBillingChannel.subscribe;
export const getFuturesBillingVersion = futuresBillingChannel.getVersion;

export function readFuturesBillingState(): SharedFuturesBillingState {
  if (typeof window === "undefined") return DEFAULT_FUTURES_BILLING_STATE;
  try {
    const raw = window.localStorage.getItem(FUTURES_BILLING_STORAGE_KEY);
    if (!raw) return DEFAULT_FUTURES_BILLING_STATE;
    const parsed = JSON.parse(raw) as SharedFuturesBillingState;
    if (
      parsed &&
      Array.isArray(parsed.subscriptions) &&
      parsed.subscriptions.length > 0 &&
      parsed.attestations &&
      typeof parsed.attestations === "object"
    ) {
      return parsed;
    }
    return DEFAULT_FUTURES_BILLING_STATE;
  } catch {
    return DEFAULT_FUTURES_BILLING_STATE;
  }
}

export function writeFuturesBillingState(next: SharedFuturesBillingState): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(FUTURES_BILLING_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  futuresBillingChannel.notify();
}

export function recordFuturesCmeAttestation(input: {
  traderId: string;
  traderName: string;
  traderEmail: string;
  subscriberType: FuturesSubscriberType;
  exchanges: string[];
}): SharedFuturesBillingState {
  const next = applyCmeAttestationToState(readFuturesBillingState(), input);
  writeFuturesBillingState(next);
  return next;
}

export function mutateFuturesSubscription(
  subId: string,
  action: FuturesSubscriptionAction,
): SharedFuturesBillingState {
  const next = applyFuturesSubscriptionActionToState(readFuturesBillingState(), subId, action);
  writeFuturesBillingState(next);
  return next;
}

export function resetFuturesBillingState(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(FUTURES_BILLING_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  futuresBillingChannel.notify();
}

