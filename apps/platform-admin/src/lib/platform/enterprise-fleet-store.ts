"use client";

/**
 * Persistent Enterprise Fleet Store for all 14 Platform Super Admin Audit Consoles.
 * Uses localStorage + useSyncExternalStore with cached snapshots to prevent React 19 hydration loops.
 * Bridges to console-store (recordAudit, initiateApproval), tenant-store (addTenant), and @pfaas/platform-core.
 */

import { useSyncExternalStore } from "react";
import {
  computeSaltedAuditHash,
  publishCrossAppEvent,
  publishGlobalIncidentBanner,
  readFraudConsortium,
  readGlobalIncidentBanners,
  resolveGlobalIncidentBanner,
  writeFraudConsortium,
} from "@pfaas/platform-core";
import {
  initiateApproval,
  recordAudit,
  type ApprovalRequest,
  type OperatorRef,
} from "@/lib/platform/console-store";
import { addTenant, readTenants } from "@/lib/platform/tenant-store";
import type { TenantContext } from "@/lib/platform/types";
import {
  evaluateDealDeskQuote,
  evaluateDsarLegalHold,
  type BlueprintConfigSnapshot,
} from "@/lib/platform/enterprise-fleet-logic";

const STORAGE_KEY = "pfaas:platform-admin:enterprise-fleet:v1";
export const SHARED_MARKET_CALENDAR_KEY = "pfaas:shared:market-calendar";

/* ------------------------------------------------------------------ */
/* Entity Types                                                        */
/* ------------------------------------------------------------------ */

export interface HoldingGroup {
  id: string;
  name: string;
  legalEntity: string;
  hqCountry: string;
  consolidatedInvoicing: boolean;
  sharedOperatorSso: boolean;
  billingEmail: string;
  childTenantIds: string[];
  /** Synthetic GMV/fee benchmarks per child tenant id for cross-brand rollup. */
  childFinancials: Record<string, { monthlyGmvUsd: number; monthlyFeeUsd: number; activeTraders: number }>;
  createdAt: string;
}

export interface ResellerPartner {
  id: string;
  name: string;
  slug: string;
  tier: "silver" | "gold" | "platinum";
  contactEmail: string;
  feeSharePct: number;
  gmvBps: number;
  subTenantIds: string[];
  subTenantMonthlyFeesUsd: number;
  subTenantMonthlyGmvUsd: number;
  pendingPayoutUsd: number;
  lifetimePaidUsd: number;
  status: "active" | "onboarding" | "paused";
  lastSettledAt?: string;
}

export interface EnterpriseQuote {
  id: string;
  prospectName: string;
  prospectSlug: string;
  contactName: string;
  contactEmail: string;
  plan: TenantContext["plan"];
  listSetupFeeUsd: number;
  quotedSetupFeeUsd: number;
  listMonthlyFeeUsd: number;
  quotedMonthlyFeeUsd: number;
  gmvRevShareBps: number;
  includedServers: number;
  kycPassThroughUsd: number;
  termMonths: number;
  msaStatus: "draft" | "pending_approval" | "sent_for_esign" | "signed" | "provisioned";
  approvalRequestId?: string;
  provisionedTenantId?: string;
  createdBy: string;
  createdAt: string;
}

export interface TenantBlueprint {
  id: string;
  name: string;
  sourceTenantId: string;
  sourceTenantName: string;
  assetFocus:
    | "CFD & FX"
    | "CME Futures"
    | "Equities & Options"
    | "Crypto Derivatives"
    | "Hybrid Multi-Asset";
  version: string;
  lastSyncedAt: string;
  goldenConfig: BlueprintConfigSnapshot;
  siblings: Array<{
    tenantId: string;
    tenantName: string;
    holdingGroupName: string;
    currentConfig: BlueprintConfigSnapshot;
    lastReconciledAt: string;
  }>;
}

export interface SystemicSymbolPosition {
  id: string;
  symbol: string;
  assetClass:
    | "Metals"
    | "Indices"
    | "FX"
    | "Energies"
    | "Futures"
    | "Equities"
    | "Options"
    | "Crypto";
  longNotionalUsd: number;
  shortNotionalUsd: number;
  activeTenants: number;
  totalTenants: number;
  upcomingCatalyst: string;
  alertDispatchedAt?: string;
}

export interface ToxicSyndicateCluster {
  id: string;
  detectedAt: string;
  symbol: string;
  latencyWindowMs: number;
  affectedTenantIds: string[];
  affectedTenantNames: string[];
  accountCount: number;
  sharedFingerprint: string;
  estimatedExposureUsd: number;
  status: "open" | "alert_sent" | "escalated_consortium" | "mitigated";
}

export interface MarketScheduleEvent {
  id: string;
  title: string;
  venue:
    | "CME"
    | "FX / London-NY"
    | "US Indices"
    | "US Equities / Options"
    | "Energy / Commodities"
    | "Crypto";
  category: "holiday" | "early_close" | "dst_rollover" | "news_embargo";
  startsAt: string;
  endsAt: string;
  affectedSymbols: string[];
  embargoMinutesBefore: number;
  embargoMinutesAfter: number;
  broadcasted: boolean;
  broadcastedAt?: string;
}

export interface SymbolHaltRule {
  id: string;
  symbol: string;
  reason: string;
  halted: boolean;
  scope:
    | "all_tenants"
    | "futures_only"
    | "cfd_only"
    | "equities_options_only"
    | "crypto_only";
  updatedBy: string;
  updatedAt: string;
}

export interface CmeTenantAuditRecord {
  id: string;
  tenantId: string;
  tenantName: string;
  feedVendor: "Rithmic" | "Tradovate" | "CQG";
  exchanges: string[];
  nonProSeats: number;
  proSeats: number;
  flaggedProDiscrepancies: number;
  billedToTenantUsd: number;
  lastAttestationSyncAt: string;
  auditNotifiedAt?: string;
}

export interface JurisdictionPolicy {
  id: string;
  regionCode: string;
  regionName: string;
  regulator: string;
  cfdStatus: "allowed" | "disclaimer_required" | "geo_blocked";
  futuresStatus: "allowed" | "disclaimer_required" | "geo_blocked";
  equitiesOptionsStatus?: "allowed" | "disclaimer_required" | "geo_blocked";
  cryptoStatus: "allowed" | "disclaimer_required" | "geo_blocked";
  nonOverridableCheckoutBlock: boolean;
  legalVersion: string;
  mandatoryDisclaimer: string;
  lastUpdatedAt: string;
  updatedBy: string;
}

export interface TenantVampRecord {
  id: string;
  tenantId: string;
  tenantName: string;
  processor: "Stripe" | "Checkout.com" | "Nuvei" | "NMI";
  cardTxCount30d: number;
  disputeCount30d: number;
  tc40FraudAlerts30d: number;
  monthlyCardVolumeUsd: number;
  reserveHeldUsd: number;
  reserveRatePct: number;
  reserveReleaseWindowDays: number;
  cardCheckoutThrottled: boolean;
  lastActionAt?: string;
}

export interface VendorPayableEntry {
  id: string;
  vendor: string;
  category: "KYC" | "Payout Rails" | "Trading Bridge" | "Email/Comms" | "eSign" | "Cloud Infra";
  billingPeriod: string;
  invoiceNumber: string;
  wholesaleInvoiceUsd: number;
  meteredTenantRecoveryUsd: number;
  dueDate: string;
  status: "pending_review" | "approved" | "paid" | "disputed";
  approvedBy?: string;
  paidBy?: string;
  paidAt?: string;
  disputeReason?: string;
}

export interface DunningSoftLockMeta {
  checkoutSoftLocked: boolean;
  graceExtendedUntil?: string;
  graceReason?: string;
  retryScheduleStep: "Day 1" | "Day 3" | "Day 7" | "Day 14";
  paymentLinkDispatchedAt?: string;
}

export interface PublicStatusComponent {
  id: string;
  name: string;
  group: "Core Portal" | "Trading Infrastructure" | "Payments & KYC";
  status: "operational" | "degraded" | "partial_outage" | "major_outage" | "maintenance";
  uptime30dPct: number;
  linkedIncidentId?: string;
  updatedAt: string;
}

export interface MaintenanceWindow {
  id: string;
  title: string;
  components: string[];
  startsAtUtc: string;
  endsAtUtc: string;
  timezoneNote: string;
  impact: "no_downtime" | "brief_interruption" | "read_only";
  publishedToStatusPage: boolean;
}

export interface RcaPostMortem {
  id: string;
  incidentId: string;
  title: string;
  publishedAt: string;
  author: string;
  rootCause: string;
  customerImpact: string;
  remediationItems: string[];
  status: "draft" | "published";
}

export interface DsarRequest {
  id: string;
  regulation: "GDPR" | "CCPA" | "UK-GDPR";
  requestType: "erasure" | "access_export" | "rectification";
  traderName: string;
  traderEmail: string;
  tenantIds: string[];
  submittedAt: string;
  slaDueAt: string;
  lastPayoutYear?: number;
  hasActiveDispute: boolean;
  downstreamSystems: Array<{
    system: string;
    status: "pending" | "erased" | "legal_hold_preserved" | "exported" | "rectified";
  }>;
  status: "intake" | "verifying" | "completed" | "legal_hold_partial";
  certificateHash?: string;
  completedAt?: string;
}

export type ReleaseRingName = "canary_5" | "early_20" | "ga_standard" | "enterprise_lts";

export interface TenantReleaseRing {
  id: string;
  tenantId: string;
  tenantName: string;
  ring: ReleaseRingName;
  traderPortalVersion: string;
  propAdminVersion: string;
  apiSchemaVersion: string;
  errorRatePct: number;
  p95LatencyMs: number;
  pinnedUntil?: string;
  lastUpdatedAt: string;
}

export interface EnterpriseFleetState {
  holdingGroups: HoldingGroup[];
  resellers: ResellerPartner[];
  quotes: EnterpriseQuote[];
  blueprints: TenantBlueprint[];
  symbolExposures: SystemicSymbolPosition[];
  syndicates: ToxicSyndicateCluster[];
  marketEvents: MarketScheduleEvent[];
  symbolHalts: SymbolHaltRule[];
  cmeAudits: CmeTenantAuditRecord[];
  jurisdictions: JurisdictionPolicy[];
  vampRecords: TenantVampRecord[];
  vendorPayables: VendorPayableEntry[];
  dunningSoftLocks: Record<string, DunningSoftLockMeta>;
  statusComponents: PublicStatusComponent[];
  maintenanceWindows: MaintenanceWindow[];
  rcaReports: RcaPostMortem[];
  dsarRequests: DsarRequest[];
  releaseRings: TenantReleaseRing[];
  releaseRolloutFrozen?: boolean;
}

/* ------------------------------------------------------------------ */
/* Seed State                                                          */
/* ------------------------------------------------------------------ */

const SEED_STATE: EnterpriseFleetState = {
  holdingGroups: [
    {
      id: "hg-apex-ventures",
      name: "Apex Quantitative Holdings",
      legalEntity: "Apex Quant Holdings Ltd. (DIFC)",
      hqCountry: "United Arab Emirates",
      consolidatedInvoicing: true,
      sharedOperatorSso: true,
      billingEmail: "treasury@apexquant.example",
      childTenantIds: ["tenant-alpha", "tenant-beta"],
      childFinancials: {
        "tenant-alpha": { monthlyGmvUsd: 3_420_000, monthlyFeeUsd: 10_000, activeTraders: 4_280 },
        "tenant-beta": { monthlyGmvUsd: 1_850_000, monthlyFeeUsd: 4_900, activeTraders: 2_190 },
      },
      createdAt: "2026-01-14T10:00:00Z",
    },
    {
      id: "hg-meridian-futures",
      name: "Meridian Derivatives Group",
      legalEntity: "Meridian Prop Group LLC (Delaware)",
      hqCountry: "United States",
      consolidatedInvoicing: false,
      sharedOperatorSso: false,
      billingEmail: "finance@meridiangroup.example",
      childTenantIds: ["tenant-gamma"],
      childFinancials: {
        "tenant-gamma": { monthlyGmvUsd: 1_120_000, monthlyFeeUsd: 4_900, activeTraders: 1_340 },
      },
      createdAt: "2026-04-02T14:30:00Z",
    },
  ],
  resellers: [
    {
      id: "res-vanguard-wl",
      name: "Vanguard Fintech Agency",
      slug: "vanguard-wl",
      tier: "platinum",
      contactEmail: "partners@vanguardfintech.example",
      feeSharePct: 22,
      gmvBps: 12,
      subTenantIds: ["tenant-alpha", "tenant-beta"],
      subTenantMonthlyFeesUsd: 14_900,
      subTenantMonthlyGmvUsd: 5_270_000,
      pendingPayoutUsd: 9_602,
      lifetimePaidUsd: 84_250,
      status: "active",
      lastSettledAt: "2026-10-31",
    },
    {
      id: "res-nova-broker",
      name: "Nova Liquidity & Tech Partners",
      slug: "nova-tech",
      tier: "gold",
      contactEmail: "channel@novaliquidity.example",
      feeSharePct: 18,
      gmvBps: 8,
      subTenantIds: ["tenant-gamma"],
      subTenantMonthlyFeesUsd: 4_900,
      subTenantMonthlyGmvUsd: 1_120_000,
      pendingPayoutUsd: 1_778,
      lifetimePaidUsd: 19_400,
      status: "active",
      lastSettledAt: "2026-10-31",
    },
    {
      id: "res-latam-launch",
      name: "Andes Prop Launch Studio",
      slug: "andes-studio",
      tier: "silver",
      contactEmail: "ops@andeslaunch.example",
      feeSharePct: 15,
      gmvBps: 5,
      subTenantIds: [],
      subTenantMonthlyFeesUsd: 0,
      subTenantMonthlyGmvUsd: 0,
      pendingPayoutUsd: 0,
      lifetimePaidUsd: 0,
      status: "onboarding",
    },
  ],
  quotes: [
    {
      id: "Q-2026-401",
      prospectName: "Helios Prime Funding",
      prospectSlug: "helios-prime",
      contactName: "Daniel Mercer",
      contactEmail: "d.mercer@heliosprime.example",
      plan: "enterprise",
      listSetupFeeUsd: 25_000,
      quotedSetupFeeUsd: 20_000,
      listMonthlyFeeUsd: 12_000,
      quotedMonthlyFeeUsd: 10_200,
      gmvRevShareBps: 35,
      includedServers: 4,
      kycPassThroughUsd: 1.85,
      termMonths: 24,
      msaStatus: "signed",
      createdBy: "Elena Vance",
      createdAt: "2026-11-12T09:15:00Z",
    },
    {
      id: "Q-2026-402",
      prospectName: "Kestrel Futures Desk",
      prospectSlug: "kestrel-futures",
      contactName: "Nadia Al-Mansoor",
      contactEmail: "nadia@kestrelfutures.example",
      plan: "scale",
      listSetupFeeUsd: 15_000,
      quotedSetupFeeUsd: 10_500,
      listMonthlyFeeUsd: 7_500,
      quotedMonthlyFeeUsd: 5_400,
      gmvRevShareBps: 40,
      includedServers: 2,
      kycPassThroughUsd: 2.1,
      termMonths: 12,
      msaStatus: "pending_approval",
      createdBy: "Elena Vance",
      createdAt: "2026-11-15T16:40:00Z",
    },
  ],
  blueprints: [
    {
      id: "bp-global-cfd",
      name: "Golden 2-Phase CFD Standard v4.2",
      sourceTenantId: "tenant-alpha",
      sourceTenantName: "Alpha Capital",
      assetFocus: "CFD & FX",
      version: "4.2.0",
      lastSyncedAt: "2026-11-14T11:00:00Z",
      goldenConfig: {
        challengeCatalogVersion: "v4.2-2phase",
        dailyDrawdownLimitPct: 5,
        maxDrawdownLimitPct: 10,
        payoutSplitCapPct: 80,
        kycProvider: "Sumsub",
        checkoutStack: ["Stripe", "Crypto (NOWPayments)", "Apple Pay"],
        emailTemplatesVersion: "transactional-v3.8",
        rbacTemplateVersion: "prop-ops-v2.4",
      },
      siblings: [
        {
          tenantId: "tenant-beta",
          tenantName: "Beta Trading",
          holdingGroupName: "Apex Quantitative Holdings",
          lastReconciledAt: "2026-10-28T09:20:00Z",
          currentConfig: {
            challengeCatalogVersion: "v4.2-2phase",
            dailyDrawdownLimitPct: 4,
            maxDrawdownLimitPct: 10,
            payoutSplitCapPct: 90,
            kycProvider: "Sumsub",
            checkoutStack: ["Stripe", "Crypto (NOWPayments)"],
            emailTemplatesVersion: "transactional-v3.5",
            rbacTemplateVersion: "prop-ops-v2.4",
          },
        },
        {
          tenantId: "tenant-gamma",
          tenantName: "Gamma Futures",
          holdingGroupName: "Meridian Derivatives Group",
          lastReconciledAt: "2026-11-10T14:00:00Z",
          currentConfig: {
            challengeCatalogVersion: "v4.2-2phase",
            dailyDrawdownLimitPct: 5,
            maxDrawdownLimitPct: 10,
            payoutSplitCapPct: 80,
            kycProvider: "Veriff",
            checkoutStack: ["Stripe", "Crypto (NOWPayments)", "Apple Pay"],
            emailTemplatesVersion: "transactional-v3.8",
            rbacTemplateVersion: "prop-ops-v2.4",
          },
        },
      ],
    },
    {
      id: "bp-cme-futures",
      name: "CME Futures Evaluation Standard v2.1",
      sourceTenantId: "tenant-gamma",
      sourceTenantName: "Gamma Futures",
      assetFocus: "CME Futures",
      version: "2.1.0",
      lastSyncedAt: "2026-11-16T08:30:00Z",
      goldenConfig: {
        challengeCatalogVersion: "v2.1-futures",
        dailyDrawdownLimitPct: 3,
        maxDrawdownLimitPct: 6,
        payoutSplitCapPct: 90,
        kycProvider: "Veriff",
        checkoutStack: ["Stripe", "ACH / Wire"],
        emailTemplatesVersion: "futures-v2.1",
        rbacTemplateVersion: "prop-ops-v2.4",
      },
      siblings: [],
    },
    {
      id: "bp-equities-options",
      name: "Equities & Options Margin Program v1.4",
      sourceTenantId: "tenant-delta",
      sourceTenantName: "Delta Equities",
      assetFocus: "Equities & Options",
      version: "1.4.0",
      lastSyncedAt: "2026-11-15T15:00:00Z",
      goldenConfig: {
        challengeCatalogVersion: "v1.4-eq-opt",
        dailyDrawdownLimitPct: 2,
        maxDrawdownLimitPct: 6,
        payoutSplitCapPct: 80,
        kycProvider: "Persona",
        checkoutStack: ["Stripe", "Wire Transfer"],
        emailTemplatesVersion: "equities-v1.4",
        rbacTemplateVersion: "prop-ops-v2.4",
      },
      siblings: [],
    },
    {
      id: "bp-crypto-perps",
      name: "24/7 Crypto Derivatives Standard v1.8",
      sourceTenantId: "tenant-beta",
      sourceTenantName: "Beta Trading",
      assetFocus: "Crypto Derivatives",
      version: "1.8.0",
      lastSyncedAt: "2026-11-16T12:15:00Z",
      goldenConfig: {
        challengeCatalogVersion: "v1.8-crypto-perp",
        dailyDrawdownLimitPct: 5,
        maxDrawdownLimitPct: 10,
        payoutSplitCapPct: 85,
        kycProvider: "Sumsub",
        checkoutStack: ["Crypto (NOWPayments)", "Stripe", "Apple Pay"],
        emailTemplatesVersion: "crypto-v1.8",
        rbacTemplateVersion: "prop-ops-v2.4",
      },
      siblings: [],
    },
  ],
  symbolExposures: [
    {
      id: "sym-xau",
      symbol: "XAUUSD",
      assetClass: "Metals",
      longNotionalUsd: 88_400_000,
      shortNotionalUsd: 19_200_000,
      activeTenants: 14,
      totalTenants: 16,
      upcomingCatalyst: "US CPI Release (13:30 UTC)",
    },
    {
      id: "sym-nas",
      symbol: "NAS100",
      assetClass: "Indices",
      longNotionalUsd: 64_100_000,
      shortNotionalUsd: 28_900_000,
      activeTenants: 15,
      totalTenants: 16,
      upcomingCatalyst: "FOMC Minutes (19:00 UTC)",
    },
    {
      id: "sym-eur",
      symbol: "EURUSD",
      assetClass: "FX",
      longNotionalUsd: 24_800_000,
      shortNotionalUsd: 29_100_000,
      activeTenants: 16,
      totalTenants: 16,
      upcomingCatalyst: "ECB Lagarde Speech",
    },
    {
      id: "sym-nq",
      symbol: "NQZ6 (E-mini Nasdaq)",
      assetClass: "Indices",
      longNotionalUsd: 16_200_000,
      shortNotionalUsd: 49_500_000,
      activeTenants: 7,
      totalTenants: 16,
      upcomingCatalyst: "US NFP Payrolls",
    },
    {
      id: "sym-btc",
      symbol: "BTCUSD",
      assetClass: "Crypto",
      longNotionalUsd: 18_400_000,
      shortNotionalUsd: 16_900_000,
      activeTenants: 11,
      totalTenants: 16,
      upcomingCatalyst: "Weekend Liquidity Window",
    },
    {
      id: "sym-usoil",
      symbol: "USOIL",
      assetClass: "Energies",
      longNotionalUsd: 14_200_000,
      shortNotionalUsd: 11_600_000,
      activeTenants: 10,
      totalTenants: 16,
      upcomingCatalyst: "EIA Weekly Crude Inventory",
    },
    {
      id: "sym-es",
      symbol: "ESZ26 (E-mini S&P 500)",
      assetClass: "Futures",
      longNotionalUsd: 42_800_000,
      shortNotionalUsd: 19_400_000,
      activeTenants: 6,
      totalTenants: 16,
      upcomingCatalyst: "CME Quarterly Rollover",
    },
    {
      id: "sym-nvda",
      symbol: "NVDA",
      assetClass: "Equities",
      longNotionalUsd: 11_900_000,
      shortNotionalUsd: 8_300_000,
      activeTenants: 4,
      totalTenants: 16,
      upcomingCatalyst: "Quarterly Earnings After-Hours",
    },
    {
      id: "sym-spy-opt",
      symbol: "SPY 520C",
      assetClass: "Options",
      longNotionalUsd: 4_600_000,
      shortNotionalUsd: 3_100_000,
      activeTenants: 3,
      totalTenants: 16,
      upcomingCatalyst: "OPRA Monthly Expiration",
    },
  ],
  syndicates: [
    {
      id: "syn-901",
      detectedAt: "2026-11-16T13:29:58Z",
      symbol: "XAUUSD",
      latencyWindowMs: 184,
      affectedTenantIds: ["tenant-alpha", "tenant-beta", "tenant-gamma"],
      affectedTenantNames: ["Alpha Capital", "Beta Trading", "Gamma Futures"],
      accountCount: 19,
      sharedFingerprint: "ASN-14061 / VPS-FRA-09 / EA-Magic#8841",
      estimatedExposureUsd: 14_600_000,
      status: "open",
    },
    {
      id: "syn-902",
      detectedAt: "2026-11-16T08:15:12Z",
      symbol: "NAS100",
      latencyWindowMs: 310,
      affectedTenantIds: ["tenant-alpha", "tenant-beta"],
      affectedTenantNames: ["Alpha Capital", "Beta Trading"],
      accountCount: 8,
      sharedFingerprint: "Subnet 185.220.101.0/24 · Inverse Hedge Pair",
      estimatedExposureUsd: 5_900_000,
      status: "alert_sent",
    },
  ],
  marketEvents: [
    {
      id: "mkt-thanksgiving",
      title: "US Thanksgiving — CME Equity & Metals Early Close",
      venue: "CME",
      category: "early_close",
      startsAt: "2026-11-26T18:00:00Z",
      endsAt: "2026-11-26T23:00:00Z",
      affectedSymbols: ["ES", "NQ", "GC", "XAUUSD", "NAS100"],
      embargoMinutesBefore: 15,
      embargoMinutesAfter: 15,
      broadcasted: true,
      broadcastedAt: "2026-11-14T10:00:00Z",
    },
    {
      id: "mkt-cpi",
      title: "US Core CPI YoY — High-Impact News Embargo",
      venue: "FX / London-NY",
      category: "news_embargo",
      startsAt: "2026-11-18T13:30:00Z",
      endsAt: "2026-11-18T13:40:00Z",
      affectedSymbols: ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "NAS100"],
      embargoMinutesBefore: 5,
      embargoMinutesAfter: 5,
      broadcasted: false,
    },
    {
      id: "mkt-dst",
      title: "EU / UK Winter DST Rollover (Server Clock +1h)",
      venue: "FX / London-NY",
      category: "dst_rollover",
      startsAt: "2026-11-29T01:00:00Z",
      endsAt: "2026-11-29T02:00:00Z",
      affectedSymbols: ["ALL_FX", "GER40", "UK100"],
      embargoMinutesBefore: 0,
      embargoMinutesAfter: 0,
      broadcasted: false,
    },
    {
      id: "mkt-opex",
      title: "US Monthly Options Expiration (OPEX / Short Locate Freeze)",
      venue: "US Equities / Options",
      category: "early_close",
      startsAt: "2026-12-18T20:00:00Z",
      endsAt: "2026-12-18T21:00:00Z",
      affectedSymbols: ["SPY", "QQQ", "NVDA", "AAPL", "SPY 520C"],
      embargoMinutesBefore: 30,
      embargoMinutesAfter: 0,
      broadcasted: true,
      broadcastedAt: "2026-11-16T09:30:00Z",
    },
    {
      id: "mkt-crypto-funding",
      title: "24/7 Perpetual Funding Settlement (8h Interval)",
      venue: "Crypto",
      category: "news_embargo",
      startsAt: "2026-12-19T16:00:00Z",
      endsAt: "2026-12-19T16:05:00Z",
      affectedSymbols: ["BTCUSD", "ETHUSD", "SOL-PERP"],
      embargoMinutesBefore: 0,
      embargoMinutesAfter: 0,
      broadcasted: true,
      broadcastedAt: "2026-11-16T08:00:00Z",
    },
  ],
  symbolHalts: [
    {
      id: "halt-xau",
      symbol: "XAUUSD",
      reason: "Normal liquidity — monitoring CPI spread widening",
      halted: false,
      scope: "all_tenants",
      updatedBy: "System",
      updatedAt: "2026-11-16T08:00:00Z",
    },
    {
      id: "halt-rub",
      symbol: "USDRUB",
      reason: "OFAC sanctions & liquidity provider suspension",
      halted: true,
      scope: "all_tenants",
      updatedBy: "Elena Vance",
      updatedAt: "2026-10-01T12:00:00Z",
    },
    {
      id: "halt-ng",
      symbol: "NG (Natural Gas Futures)",
      reason: "Normal trading",
      halted: false,
      scope: "futures_only",
      updatedBy: "System",
      updatedAt: "2026-11-15T14:00:00Z",
    },
    {
      id: "halt-nvda",
      symbol: "NVDA",
      reason: "Normal trading — locate pool healthy",
      halted: false,
      scope: "equities_options_only",
      updatedBy: "System",
      updatedAt: "2026-11-16T08:30:00Z",
    },
    {
      id: "halt-sol-perp",
      symbol: "SOL-PERP",
      reason: "Normal 24/7 continuous trading",
      halted: false,
      scope: "crypto_only",
      updatedBy: "System",
      updatedAt: "2026-11-16T08:30:00Z",
    },
  ],
  cmeAudits: [
    {
      id: "cme-gamma",
      tenantId: "tenant-gamma",
      tenantName: "Gamma Futures",
      feedVendor: "Rithmic",
      exchanges: ["CME", "CBOT", "NYMEX", "COMEX"],
      nonProSeats: 842,
      proSeats: 18,
      flaggedProDiscrepancies: 6,
      billedToTenantUsd: 12_534,
      lastAttestationSyncAt: "2026-11-16T09:00:00Z",
    },
    {
      id: "cme-alpha",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      feedVendor: "Tradovate",
      exchanges: ["CME", "CBOT"],
      nonProSeats: 410,
      proSeats: 4,
      flaggedProDiscrepancies: 0,
      billedToTenantUsd: 5_460,
      lastAttestationSyncAt: "2026-11-16T09:00:00Z",
    },
    {
      id: "cme-beta",
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      feedVendor: "CQG",
      exchanges: ["CME", "NYMEX"],
      nonProSeats: 265,
      proSeats: 9,
      flaggedProDiscrepancies: 2,
      billedToTenantUsd: 4_120,
      lastAttestationSyncAt: "2026-11-15T22:15:00Z",
    },
  ],
  jurisdictions: [
    {
      id: "jur-us",
      regionCode: "US",
      regionName: "United States",
      regulator: "CFTC / NFA",
      cfdStatus: "geo_blocked",
      futuresStatus: "disclaimer_required",
      equitiesOptionsStatus: "disclaimer_required",
      cryptoStatus: "disclaimer_required",
      nonOverridableCheckoutBlock: true,
      legalVersion: "US-FUT-2026.4",
      mandatoryDisclaimer: "Simulated evaluation accounts only. Retail off-exchange CFDs are strictly prohibited for US persons.",
      lastUpdatedAt: "2026-11-01",
      updatedBy: "Legal Counsel",
    },
    {
      id: "jur-uk",
      regionCode: "GB",
      regionName: "United Kingdom",
      regulator: "FCA",
      cfdStatus: "disclaimer_required",
      futuresStatus: "allowed",
      equitiesOptionsStatus: "disclaimer_required",
      cryptoStatus: "geo_blocked",
      nonOverridableCheckoutBlock: true,
      legalVersion: "UK-FCA-2026.2",
      mandatoryDisclaimer: "FCA Crypto-derivative retail ban enforced. Evaluation fees are non-investment educational assessments.",
      lastUpdatedAt: "2026-10-18",
      updatedBy: "Legal Counsel",
    },
    {
      id: "jur-eu",
      regionCode: "EU",
      regionName: "European Union (EEA)",
      regulator: "ESMA / MiFID II",
      cfdStatus: "disclaimer_required",
      futuresStatus: "allowed",
      equitiesOptionsStatus: "allowed",
      cryptoStatus: "disclaimer_required",
      nonOverridableCheckoutBlock: false,
      legalVersion: "EU-ESMA-2026.3",
      mandatoryDisclaimer: "Simulated trading environment. No client deposits are accepted for live brokerage execution.",
      lastUpdatedAt: "2026-10-12",
      updatedBy: "Legal Counsel",
    },
    {
      id: "jur-in",
      regionCode: "IN",
      regionName: "India",
      regulator: "RBI / FEMA",
      cfdStatus: "disclaimer_required",
      futuresStatus: "disclaimer_required",
      equitiesOptionsStatus: "geo_blocked",
      cryptoStatus: "geo_blocked",
      nonOverridableCheckoutBlock: false,
      legalVersion: "IN-FEMA-2026.1",
      mandatoryDisclaimer: "Cross-border FX remittance restrictions apply under FEMA. Domestic INR card rails restricted.",
      lastUpdatedAt: "2026-09-29",
      updatedBy: "Legal Counsel",
    },
    {
      id: "jur-ofac",
      regionCode: "OFAC",
      regionName: "OFAC Sanctioned Jurisdictions (KP, IR, SY, CU, RU)",
      regulator: "US Treasury OFAC / EU Sanctions",
      cfdStatus: "geo_blocked",
      futuresStatus: "geo_blocked",
      equitiesOptionsStatus: "geo_blocked",
      cryptoStatus: "geo_blocked",
      nonOverridableCheckoutBlock: true,
      legalVersion: "OFAC-2026.11",
      mandatoryDisclaimer: "Hard IP, BIN, and KYC country block enforced across all products and tenants.",
      lastUpdatedAt: "2026-11-10",
      updatedBy: "Chief Compliance Officer",
    },
  ],
  vampRecords: [
    {
      id: "vamp-alpha",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      processor: "Stripe",
      cardTxCount30d: 4_820,
      disputeCount30d: 14,
      tc40FraudAlerts30d: 9,
      monthlyCardVolumeUsd: 1_940_000,
      reserveHeldUsd: 97_000,
      reserveRatePct: 5,
      reserveReleaseWindowDays: 90,
      cardCheckoutThrottled: false,
    },
    {
      id: "vamp-beta",
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      processor: "Checkout.com",
      cardTxCount30d: 2_150,
      disputeCount30d: 11,
      tc40FraudAlerts30d: 7,
      monthlyCardVolumeUsd: 860_000,
      reserveHeldUsd: 86_000,
      reserveRatePct: 10,
      reserveReleaseWindowDays: 90,
      cardCheckoutThrottled: true,
      lastActionAt: "2026-11-15T18:20:00Z",
    },
    {
      id: "vamp-gamma",
      tenantId: "tenant-gamma",
      tenantName: "Gamma Futures",
      processor: "Nuvei",
      cardTxCount30d: 1_400,
      disputeCount30d: 9,
      tc40FraudAlerts30d: 5,
      monthlyCardVolumeUsd: 620_000,
      reserveHeldUsd: 62_000,
      reserveRatePct: 10,
      reserveReleaseWindowDays: 90,
      cardCheckoutThrottled: true,
      lastActionAt: "2026-11-16T07:45:00Z",
    },
  ],
  vendorPayables: [
    {
      id: "ap-sumsub",
      vendor: "Sumsub Verification Ltd.",
      category: "KYC",
      billingPeriod: "2026-11",
      invoiceNumber: "SUM-2026-1184",
      wholesaleInvoiceUsd: 14_820,
      meteredTenantRecoveryUsd: 19_450,
      dueDate: "2026-11-30",
      status: "pending_review",
    },
    {
      id: "ap-metaquotes",
      vendor: "MetaQuotes / Bridge Hosting",
      category: "Trading Bridge",
      billingPeriod: "2026-11",
      invoiceNumber: "MQ-2026-0912",
      wholesaleInvoiceUsd: 26_400,
      meteredTenantRecoveryUsd: 24_900,
      dueDate: "2026-11-25",
      status: "pending_review",
    },
    {
      id: "ap-rise",
      vendor: "Riseworks Treasury Rails",
      category: "Payout Rails",
      billingPeriod: "2026-11",
      invoiceNumber: "RISE-2026-441",
      wholesaleInvoiceUsd: 8_950,
      meteredTenantRecoveryUsd: 12_300,
      dueDate: "2026-11-28",
      status: "approved",
      approvedBy: "Priya Shah",
    },
    {
      id: "ap-postmark",
      vendor: "Postmark Transactional Email",
      category: "Email/Comms",
      billingPeriod: "2026-11",
      invoiceNumber: "PM-2026-7721",
      wholesaleInvoiceUsd: 3_140,
      meteredTenantRecoveryUsd: 4_880,
      dueDate: "2026-11-22",
      status: "paid",
      approvedBy: "Elena Vance",
      paidAt: "2026-11-14",
    },
    {
      id: "ap-aws",
      vendor: "AWS Global Multi-Region Cluster",
      category: "Cloud Infra",
      billingPeriod: "2026-11",
      invoiceNumber: "AWS-2026-1109",
      wholesaleInvoiceUsd: 31_200,
      meteredTenantRecoveryUsd: 48_600,
      dueDate: "2026-12-05",
      status: "pending_review",
    },
  ],
  dunningSoftLocks: {
    "dun-1": {
      checkoutSoftLocked: false,
      retryScheduleStep: "Day 7",
    },
    "dun-2": {
      checkoutSoftLocked: true,
      retryScheduleStep: "Day 14",
    },
  },
  statusComponents: [
    {
      id: "sc-trader",
      name: "Trader Portal & Challenge Dashboard",
      group: "Core Portal",
      status: "operational",
      uptime30dPct: 99.98,
      updatedAt: "2026-11-16T10:00:00Z",
    },
    {
      id: "sc-mt5",
      name: "MT5 / TradeLocker Execution Bridges",
      group: "Trading Infrastructure",
      status: "degraded",
      uptime30dPct: 99.62,
      linkedIncidentId: "INC-001",
      updatedAt: "2026-11-16T10:12:00Z",
    },
    {
      id: "sc-checkout",
      name: "Checkout Cashier & Card Orchestrator",
      group: "Payments & KYC",
      status: "operational",
      uptime30dPct: 99.99,
      updatedAt: "2026-11-16T09:00:00Z",
    },
    {
      id: "sc-rise",
      name: "Riseworks & Crypto Payout Rails",
      group: "Payments & KYC",
      status: "operational",
      uptime30dPct: 99.94,
      updatedAt: "2026-11-16T08:30:00Z",
    },
    {
      id: "sc-sumsub",
      name: "Sumsub KYC & Biometric Verification",
      group: "Payments & KYC",
      status: "operational",
      uptime30dPct: 99.97,
      updatedAt: "2026-11-16T08:00:00Z",
    },
  ],
  maintenanceWindows: [
    {
      id: "mw-mt5-failover",
      title: "MT5 Singapore POP Bridge Upgrade (v5.14)",
      components: ["MT5 / TradeLocker Execution Bridges"],
      startsAtUtc: "2026-11-22T02:00:00Z",
      endsAtUtc: "2026-11-22T03:00:00Z",
      timezoneNote: "Scheduled during Sunday FX market close (02:00–03:00 UTC)",
      impact: "brief_interruption",
      publishedToStatusPage: true,
    },
  ],
  rcaReports: [
    {
      id: "RCA-2026-019",
      incidentId: "INC-003",
      title: "NOWPayments Checkout Webhook Timeout Post-Mortem",
      publishedAt: "2026-11-15T17:00:00Z",
      author: "Priya Nair",
      rootCause: "Upstream TLS session exhaustion on NOWPayments EU edge caused 504 timeouts on IPN callbacks for 18 minutes.",
      customerImpact: "14 crypto challenge orders on Gamma Futures stayed in Pending Confirmation until automatic webhook replay cleared the queue.",
      remediationItems: [
        "Added secondary webhook replay worker with exponential backoff.",
        "Enabled automatic failover alert at >3% 5xx rate over 2 minutes.",
      ],
      status: "published",
    },
  ],
  dsarRequests: [
    {
      id: "DSAR-2026-081",
      regulation: "GDPR",
      requestType: "erasure",
      traderName: "Lukas Meyer",
      traderEmail: "lukas.meyer@example.de",
      tenantIds: ["tenant-alpha", "tenant-beta"],
      submittedAt: "2026-11-12",
      slaDueAt: "2026-12-12",
      lastPayoutYear: 2025,
      hasActiveDispute: false,
      downstreamSystems: [
        { system: "Trader Profile & Marketing (Klaviyo)", status: "pending" },
        { system: "Prop Admin Support Tickets", status: "pending" },
        { system: "Sumsub KYC Vault (AML 7-yr)", status: "pending" },
        { system: "Payout & Tax Ledger (W-8BEN / 1099)", status: "pending" },
      ],
      status: "verifying",
    },
    {
      id: "DSAR-2026-082",
      regulation: "CCPA",
      requestType: "erasure",
      traderName: "Jordan Vance",
      traderEmail: "j.vance@example.com",
      tenantIds: ["tenant-gamma"],
      submittedAt: "2026-11-14",
      slaDueAt: "2026-12-29",
      lastPayoutYear: undefined,
      hasActiveDispute: false,
      downstreamSystems: [
        { system: "Trader Profile & Marketing (Klaviyo)", status: "pending" },
        { system: "Prop Admin Support Tickets", status: "pending" },
        { system: "Postgres Read Replicas & S3 Exports", status: "pending" },
      ],
      status: "intake",
    },
  ],
  releaseRings: [
    {
      id: "rr-alpha",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      ring: "enterprise_lts",
      traderPortalVersion: "v4.8.2-lts",
      propAdminVersion: "v4.8.2-lts",
      apiSchemaVersion: "2026-09-01",
      errorRatePct: 0.04,
      p95LatencyMs: 142,
      pinnedUntil: "2027-01-15",
      lastUpdatedAt: "2026-11-01",
    },
    {
      id: "rr-beta",
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      ring: "canary_5",
      traderPortalVersion: "v4.10.0-rc3",
      propAdminVersion: "v4.10.0-rc3",
      apiSchemaVersion: "2026-11-15",
      errorRatePct: 0.18,
      p95LatencyMs: 196,
      lastUpdatedAt: "2026-11-16",
    },
    {
      id: "rr-gamma",
      tenantId: "tenant-gamma",
      tenantName: "Gamma Futures",
      ring: "early_20",
      traderPortalVersion: "v4.9.4",
      propAdminVersion: "v4.9.4",
      apiSchemaVersion: "2026-11-01",
      errorRatePct: 0.62,
      p95LatencyMs: 288,
      lastUpdatedAt: "2026-11-15",
    },
    {
      id: "rr-delta",
      tenantId: "tenant-delta",
      tenantName: "Delta Equities",
      ring: "ga_standard",
      traderPortalVersion: "v4.9.2",
      propAdminVersion: "v4.9.2",
      apiSchemaVersion: "2026-10-15",
      errorRatePct: 0.09,
      p95LatencyMs: 164,
      lastUpdatedAt: "2026-12-10",
    },
  ],
  releaseRolloutFrozen: false,
};

/* ------------------------------------------------------------------ */
/* Cached Store Plumbing (React 19 hydration-safe)                     */
/* ------------------------------------------------------------------ */

let cachedState: EnterpriseFleetState = SEED_STATE;
let hydrated = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

function hydrateOnce(): EnterpriseFleetState {
  if (hydrated || typeof window === "undefined") return cachedState;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EnterpriseFleetState>;
      const mergeById = <T extends { id: string }>(defaults: T[], stored?: T[]): T[] => {
        if (!Array.isArray(stored) || stored.length === 0) return defaults;
        const ids = new Set(stored.map((item) => item.id));
        const missing = defaults.filter((item) => !ids.has(item.id));
        return missing.length > 0 ? [...stored, ...missing] : stored;
      };
      cachedState = {
        ...SEED_STATE,
        ...parsed,
        blueprints: mergeById(SEED_STATE.blueprints, parsed.blueprints),
        symbolExposures: mergeById(SEED_STATE.symbolExposures, parsed.symbolExposures),
        syndicates: mergeById(SEED_STATE.syndicates, parsed.syndicates),
        marketEvents: mergeById(SEED_STATE.marketEvents, parsed.marketEvents),
        symbolHalts: mergeById(SEED_STATE.symbolHalts, parsed.symbolHalts),
        cmeAudits: mergeById(SEED_STATE.cmeAudits, parsed.cmeAudits),
        jurisdictions: mergeById(SEED_STATE.jurisdictions, parsed.jurisdictions),
        vampRecords: mergeById(SEED_STATE.vampRecords, parsed.vampRecords),
        vendorPayables: mergeById(SEED_STATE.vendorPayables, parsed.vendorPayables),
        dsarRequests: mergeById(SEED_STATE.dsarRequests, parsed.dsarRequests),
        releaseRings: mergeById(SEED_STATE.releaseRings, parsed.releaseRings),
      };
    }
  } catch {
    cachedState = SEED_STATE;
  }
  return cachedState;
}

function writeState(next: EnterpriseFleetState) {
  cachedState = next;
  hydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
  }
  notify();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (typeof window !== "undefined") {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        hydrated = false;
        hydrateOnce();
        cb();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(cb);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    listeners.delete(cb);
  };
}

function getSnapshot(): EnterpriseFleetState {
  return hydrateOnce();
}

function getServerSnapshot(): EnterpriseFleetState {
  return SEED_STATE;
}

export function useEnterpriseFleet(): EnterpriseFleetState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function readEnterpriseFleet(): EnterpriseFleetState {
  return hydrateOnce();
}

/* ------------------------------------------------------------------ */
/* Pillar A Mutations                                                  */
/* ------------------------------------------------------------------ */

export function createHoldingGroup(
  input: {
    name: string;
    legalEntity: string;
    hqCountry: string;
    billingEmail: string;
    consolidatedInvoicing: boolean;
    sharedOperatorSso: boolean;
    childTenantIds: string[];
  },
  actor: string,
): HoldingGroup {
  const s = hydrateOnce();
  const childFinancials: HoldingGroup["childFinancials"] = {};
  for (const tid of input.childTenantIds) {
    childFinancials[tid] = { monthlyGmvUsd: 1_250_000, monthlyFeeUsd: 4_900, activeTraders: 1_100 };
  }
  const group: HoldingGroup = {
    id: `hg-${Date.now().toString(36)}`,
    ...input,
    childFinancials,
    createdAt: new Date().toISOString(),
  };
  writeState({ ...s, holdingGroups: [group, ...s.holdingGroups] });
  recordAudit({
    actor,
    action: "holding_group.created",
    target: group.name,
    severity: "info",
    detail: `Created holding group ${group.name} (${group.legalEntity}) with ${group.childTenantIds.length} child brands.`,
  });
  return group;
}

export function toggleHoldingGroupSetting(
  groupId: string,
  field: "consolidatedInvoicing" | "sharedOperatorSso",
  actor: string,
): void {
  const s = hydrateOnce();
  const target = s.holdingGroups.find((g) => g.id === groupId);
  if (!target) return;
  const nextVal = !target[field];
  writeState({
    ...s,
    holdingGroups: s.holdingGroups.map((g) => (g.id === groupId ? { ...g, [field]: nextVal } : g)),
  });
  recordAudit({
    actor,
    action: `holding_group.${field}_updated`,
    target: target.name,
    severity: "info",
    detail: `${field === "sharedOperatorSso" ? "Shared Operator SSO" : "Consolidated Parent Invoicing"} set to ${nextVal ? "enabled" : "disabled"} for ${target.name}.`,
  });
}

export function assignTenantToHoldingGroup(groupId: string, tenantId: string, actor: string): boolean {
  const s = hydrateOnce();
  const target = s.holdingGroups.find((g) => g.id === groupId);
  if (!target || target.childTenantIds.includes(tenantId)) return false;
  writeState({
    ...s,
    holdingGroups: s.holdingGroups.map((g) =>
      g.id === groupId
        ? {
            ...g,
            childTenantIds: [...g.childTenantIds, tenantId],
            childFinancials: {
              ...g.childFinancials,
              [tenantId]: g.childFinancials[tenantId] ?? {
                monthlyGmvUsd: 980_000,
                monthlyFeeUsd: 3_500,
                activeTraders: 890,
              },
            },
          }
        : g,
    ),
  });
  recordAudit({
    actor,
    action: "holding_group.tenant_assigned",
    target: target.name,
    tenantId,
    severity: "info",
    detail: `Assigned tenant ${tenantId} under parent holding group ${target.name}.`,
  });
  return true;
}

export function removeTenantFromHoldingGroup(groupId: string, tenantId: string, actor: string): boolean {
  const s = hydrateOnce();
  const target = s.holdingGroups.find((g) => g.id === groupId);
  if (!target || !target.childTenantIds.includes(tenantId)) return false;
  writeState({
    ...s,
    holdingGroups: s.holdingGroups.map((g) =>
      g.id === groupId
        ? {
            ...g,
            childTenantIds: g.childTenantIds.filter((id) => id !== tenantId),
          }
        : g,
    ),
  });
  recordAudit({
    actor,
    action: "holding_group.tenant_removed",
    target: target.name,
    tenantId,
    severity: "warning",
    detail: `Removed tenant ${tenantId} from parent holding group ${target.name}.`,
  });
  return true;
}

export function createResellerPartner(
  input: {
    name: string;
    slug: string;
    tier: ResellerPartner["tier"];
    contactEmail: string;
    feeSharePct: number;
    gmvBps: number;
  },
  actor: string,
): ResellerPartner {
  const s = hydrateOnce();
  const partner: ResellerPartner = {
    id: `res-${Date.now().toString(36)}`,
    name: input.name.trim(),
    slug: input.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-"),
    tier: input.tier,
    contactEmail: input.contactEmail.trim(),
    feeSharePct: input.feeSharePct,
    gmvBps: input.gmvBps,
    subTenantIds: [],
    subTenantMonthlyFeesUsd: 0,
    subTenantMonthlyGmvUsd: 0,
    pendingPayoutUsd: 0,
    lifetimePaidUsd: 0,
    status: "active",
  };
  writeState({ ...s, resellers: [partner, ...s.resellers] });
  recordAudit({
    actor,
    action: "reseller.onboarded",
    target: partner.name,
    severity: "info",
    detail: `Onboarded ${partner.tier} reseller partner ${partner.name} (${partner.feeSharePct}% fee share / ${partner.gmvBps} bps GMV).`,
  });
  return partner;
}

export function settleResellerCommission(partnerId: string, actor: string): number {
  const s = hydrateOnce();
  const partner = s.resellers.find((r) => r.id === partnerId);
  if (!partner || partner.pendingPayoutUsd <= 0) return 0;
  const paid = partner.pendingPayoutUsd;
  const today = new Date().toISOString().slice(0, 10);
  writeState({
    ...s,
    resellers: s.resellers.map((r) =>
      r.id === partnerId
        ? { ...r, pendingPayoutUsd: 0, lifetimePaidUsd: r.lifetimePaidUsd + paid, lastSettledAt: today }
        : r,
    ),
  });
  recordAudit({
    actor,
    action: "reseller.commission_settled",
    target: partner.name,
    severity: "info",
    detail: `Settled $${paid.toLocaleString()} recurring commission payout to ${partner.name}.`,
  });
  return paid;
}

export function updateResellerPartner(
  partnerId: string,
  patch: Partial<Pick<ResellerPartner, "tier" | "feeSharePct" | "gmvBps" | "contactEmail" | "status">>,
  actor: string,
): ResellerPartner | null {
  const s = hydrateOnce();
  const partner = s.resellers.find((r) => r.id === partnerId);
  if (!partner) return null;
  const updated: ResellerPartner = { ...partner, ...patch };
  writeState({
    ...s,
    resellers: s.resellers.map((r) => (r.id === partnerId ? updated : r)),
  });
  recordAudit({
    actor,
    action: "reseller.updated",
    target: updated.name,
    severity: "info",
    detail: `Updated reseller ${updated.name}: tier=${updated.tier}, feeShare=${updated.feeSharePct}%, gmvBps=${updated.gmvBps}, status=${updated.status}.`,
  });
  return updated;
}

export function assignSubTenantToReseller(partnerId: string, tenantId: string, actor: string): boolean {
  const s = hydrateOnce();
  const partner = s.resellers.find((r) => r.id === partnerId);
  if (!partner || partner.subTenantIds.includes(tenantId)) return false;
  writeState({
    ...s,
    resellers: s.resellers.map((r) =>
      r.id === partnerId ? { ...r, subTenantIds: [...r.subTenantIds, tenantId] } : r,
    ),
  });
  recordAudit({
    actor,
    action: "reseller.sub_tenant_assigned",
    target: partner.name,
    tenantId,
    severity: "info",
    detail: `Attributed tenant ${tenantId} to reseller partner ${partner.name}.`,
  });
  return true;
}

export function createDealDeskQuote(
  input: Omit<EnterpriseQuote, "id" | "msaStatus" | "createdAt" | "approvalRequestId" | "provisionedTenantId">,
  initiator: OperatorRef,
  options?: { saveAsDraft?: boolean },
): EnterpriseQuote {
  const s = hydrateOnce();
  const quoteId = `Q-2026-${403 + s.quotes.length}`;
  const evalRes = evaluateDealDeskQuote(input);
  let approvalRequestId: string | undefined;
  let msaStatus: EnterpriseQuote["msaStatus"] = options?.saveAsDraft
    ? "draft"
    : "sent_for_esign";

  if (!options?.saveAsDraft && evalRes.requiresApprovalCenter) {
    msaStatus = "pending_approval";
    const req = initiateApproval({
      actionKey: "deal_desk.discount_override",
      actionLabel: `Approve ${evalRes.blendedDiscountPct}% Deal Desk quote — ${input.prospectName}`,
      blastRadius: [
        `Setup fee discounted ${evalRes.setupDiscountPct}% ($${input.listSetupFeeUsd.toLocaleString()} → $${input.quotedSetupFeeUsd.toLocaleString()})`,
        `Monthly fee discounted ${evalRes.monthlyDiscountPct}% ($${input.listMonthlyFeeUsd.toLocaleString()} → $${input.quotedMonthlyFeeUsd.toLocaleString()})`,
        `ACV $${evalRes.annualContractValueUsd.toLocaleString()} with ${input.gmvRevShareBps} bps GMV share`,
      ],
      initiator,
      payload: { quoteId },
      detail: evalRes.approvalReason,
      beforeState: {
        listSetupFeeUsd: input.listSetupFeeUsd,
        listMonthlyFeeUsd: input.listMonthlyFeeUsd,
      },
      afterState: {
        quotedSetupFeeUsd: input.quotedSetupFeeUsd,
        quotedMonthlyFeeUsd: input.quotedMonthlyFeeUsd,
        blendedDiscountPct: evalRes.blendedDiscountPct,
      },
    });
    approvalRequestId = req.id;
  }

  const quote: EnterpriseQuote = {
    ...input,
    id: quoteId,
    msaStatus,
    approvalRequestId,
    createdAt: new Date().toISOString(),
  };

  writeState({ ...s, quotes: [quote, ...s.quotes] });
  recordAudit({
    actor: initiator.name,
    action: options?.saveAsDraft ? "deal_desk.draft_saved" : "deal_desk.quote_created",
    target: quote.id,
    severity: !options?.saveAsDraft && evalRes.requiresApprovalCenter ? "warning" : "info",
    detail: options?.saveAsDraft
      ? `Saved draft enterprise quote ${quote.id} for ${quote.prospectName} (${evalRes.blendedDiscountPct}% discount).`
      : `Created enterprise quote ${quote.id} for ${quote.prospectName} (${evalRes.blendedDiscountPct}% discount, status: ${msaStatus}).`,
  });
  return quote;
}

export function submitDraftQuote(quoteId: string, initiator: OperatorRef): EnterpriseQuote | null {
  const s = hydrateOnce();
  const q = s.quotes.find((item) => item.id === quoteId);
  if (!q || q.msaStatus !== "draft") return null;

  const evalRes = evaluateDealDeskQuote(q);
  let approvalRequestId: string | undefined;
  let msaStatus: EnterpriseQuote["msaStatus"] = "sent_for_esign";

  if (evalRes.requiresApprovalCenter) {
    msaStatus = "pending_approval";
    const req = initiateApproval({
      actionKey: "deal_desk.discount_override",
      actionLabel: `Approve ${evalRes.blendedDiscountPct}% Deal Desk quote — ${q.prospectName}`,
      blastRadius: [
        `Setup fee discounted ${evalRes.setupDiscountPct}% ($${q.listSetupFeeUsd.toLocaleString()} → $${q.quotedSetupFeeUsd.toLocaleString()})`,
        `Monthly fee discounted ${evalRes.monthlyDiscountPct}% ($${q.listMonthlyFeeUsd.toLocaleString()} → $${q.quotedMonthlyFeeUsd.toLocaleString()})`,
        `ACV $${evalRes.annualContractValueUsd.toLocaleString()} with ${q.gmvRevShareBps} bps GMV share`,
      ],
      initiator,
      payload: { quoteId: q.id },
      detail: evalRes.approvalReason,
      beforeState: {
        listSetupFeeUsd: q.listSetupFeeUsd,
        listMonthlyFeeUsd: q.listMonthlyFeeUsd,
      },
      afterState: {
        quotedSetupFeeUsd: q.quotedSetupFeeUsd,
        quotedMonthlyFeeUsd: q.quotedMonthlyFeeUsd,
        blendedDiscountPct: evalRes.blendedDiscountPct,
      },
    });
    approvalRequestId = req.id;
  }

  const updated: EnterpriseQuote = { ...q, msaStatus, approvalRequestId };
  writeState({
    ...s,
    quotes: s.quotes.map((item) => (item.id === quoteId ? updated : item)),
  });
  recordAudit({
    actor: initiator.name,
    action: "deal_desk.draft_submitted",
    target: q.id,
    severity: evalRes.requiresApprovalCenter ? "warning" : "info",
    detail: `Submitted draft quote ${q.id} (${q.prospectName}) — status: ${msaStatus}.`,
  });
  return updated;
}

export function updateDealDeskQuote(
  quoteId: string,
  patch: Partial<Omit<EnterpriseQuote, "id" | "createdAt" | "provisionedTenantId">>,
  actor: string,
): EnterpriseQuote | null {
  const s = hydrateOnce();
  const existing = s.quotes.find((item) => item.id === quoteId);
  if (!existing || existing.msaStatus === "provisioned") return null;

  const updated: EnterpriseQuote = {
    ...existing,
    ...patch,
    msaStatus: patch.msaStatus ?? "draft",
    approvalRequestId:
      patch.msaStatus === "draft" ? undefined : (patch.approvalRequestId ?? existing.approvalRequestId),
  };
  writeState({
    ...s,
    quotes: s.quotes.map((item) => (item.id === quoteId ? updated : item)),
  });
  recordAudit({
    actor,
    action: "deal_desk.quote_revised",
    target: quoteId,
    severity: "info",
    detail: `Revised enterprise quote ${quoteId} (${updated.prospectName}) — $${updated.quotedMonthlyFeeUsd.toLocaleString()}/mo, ${updated.termMonths}m term.`,
  });
  return updated;
}

export function applyDealDeskApproval(
  request: ApprovalRequest,
): { title: string; description: string } | void {
  const s = hydrateOnce();
  const payloadQuoteId =
    request.payload && typeof request.payload === "object"
      ? (request.payload as { quoteId?: unknown }).quoteId
      : undefined;
  const target = s.quotes.find(
    (q) =>
      (typeof payloadQuoteId === "string" && q.id === payloadQuoteId) ||
      q.approvalRequestId === request.id,
  );
  if (!target) return;

  if (target.msaStatus === "pending_approval") {
    writeState({
      ...s,
      quotes: s.quotes.map((item) =>
        item.id === target.id ? { ...item, msaStatus: "sent_for_esign" } : item,
      ),
    });
  }
  recordAudit({
    actor: request.approver?.name ?? "Peer Operator",
    action: "deal_desk.approval_applied",
    target: target.id,
    severity: "info",
    detail: `Approved Deal Desk discount override for ${target.id} (${target.prospectName}); quote advanced to sent_for_esign.`,
  });
  return {
    title: "Deal Desk quote approved",
    description: `${target.id} (${target.prospectName}) is now sent for MSA e-signature.`,
  };
}

export function advanceQuoteStatus(quoteId: string, nextStatus: EnterpriseQuote["msaStatus"], actor: string): void {
  const s = hydrateOnce();
  const q = s.quotes.find((item) => item.id === quoteId);
  if (!q) return;
  writeState({
    ...s,
    quotes: s.quotes.map((item) => (item.id === quoteId ? { ...item, msaStatus: nextStatus } : item)),
  });
  recordAudit({
    actor,
    action: "deal_desk.msa_status_updated",
    target: q.id,
    severity: "info",
    detail: `Quote ${q.id} (${q.prospectName}) transitioned to ${nextStatus}.`,
  });
}

export function convertQuoteToTenant(quoteId: string, actor: string): TenantContext | null {
  const s = hydrateOnce();
  const q = s.quotes.find((item) => item.id === quoteId);
  if (!q) return null;
  const slug = q.prospectSlug.toLowerCase().replace(/[^a-z0-9-]/g, "");
  const id = `tenant-${slug}`;
  const initials = q.prospectName
    .split(/\s+/)
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const tenant: TenantContext = {
    id,
    slug,
    name: q.prospectName,
    application: "prop-admin",
    branding: {
      name: q.prospectName,
      tagline: "Enterprise Prop Firm",
      initials: initials || "PF",
      primaryColor: "#1e3a5f",
      accentColor: "#0f766e",
      surfaceColor: "#f8fafc",
      radius: "0.5rem",
    },
    locale: "en-US",
    timezone: "America/New_York",
    currency: "USD",
    domain: `${slug}.alpha1.io`,
    subdomain: slug,
    enabledModules: ["trading", "challenges", "risk", "payouts", "settings"],
    enabledFeatures: ["challenges.two-phase", "risk.daily-drawdown"],
    moduleRollout: {},
    terminology: { challenge: "Evaluation", trader: "Trader", payout: "Payout" },
    plan: q.plan,
    status: "onboarding",
    createdAt: new Date().toISOString(),
    owner: q.contactName,
    ownerEmail: q.contactEmail,
    priceOverride: q.quotedMonthlyFeeUsd,
    billingCycle: "monthly",
    contract: {
      startedAt: new Date().toISOString().slice(0, 10),
      term: `${q.termMonths} months`,
    },
  };

  addTenant(tenant);
  writeState({
    ...s,
    quotes: s.quotes.map((item) =>
      item.id === quoteId ? { ...item, msaStatus: "provisioned", provisionedTenantId: id } : item,
    ),
  });
  recordAudit({
    actor,
    action: "deal_desk.converted_to_tenant",
    target: tenant.name,
    tenantId: id,
    severity: "info",
    detail: `Converted signed MSA quote ${q.id} into provisioned tenant ${tenant.name} (${tenant.domain}).`,
  });
  return tenant;
}

export function cloneGoldenBlueprintToBrand(
  blueprintId: string,
  input: { brandName: string; slug: string; holdingGroupName: string },
  actor: string,
): TenantContext | null {
  const s = hydrateOnce();
  const bp = s.blueprints.find((b) => b.id === blueprintId);
  if (!bp) return null;

  const cleanSlug = input.slug.toLowerCase().replace(/[^a-z0-9-]/g, "");
  const tenantId = `tenant-${cleanSlug}`;
  const initials = input.brandName
    .split(/\s+/)
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const existing = readTenants().find((t) => t.id === tenantId);
  const newTenant: TenantContext = existing ?? {
    id: tenantId,
    slug: cleanSlug,
    name: input.brandName.trim(),
    application: "prop-admin",
    branding: {
      name: input.brandName.trim(),
      tagline: `Cloned from ${bp.name}`,
      initials: initials || "SB",
      primaryColor: "#0f766e",
      accentColor: "#1d4ed8",
      surfaceColor: "#f8fafc",
      radius: "0.5rem",
    },
    locale: "en-US",
    timezone: "America/New_York",
    currency: "USD",
    domain: `${cleanSlug}.alpha1.io`,
    subdomain: cleanSlug,
    enabledModules: ["trading", "challenges", "risk", "payouts", "settings"],
    enabledFeatures: ["challenges.two-phase", "risk.daily-drawdown"],
    moduleRollout: {},
    terminology: { challenge: "Evaluation", trader: "Trader", payout: "Payout" },
    plan: "growth",
    status: "onboarding",
    kycProvider: bp.goldenConfig.kycProvider.toLowerCase(),
    createdAt: new Date().toISOString(),
  };

  if (!existing) addTenant(newTenant);

  const nowIso = new Date().toISOString();
  const alreadySibling = bp.siblings.some((sib) => sib.tenantId === tenantId);
  const nextHoldingGroups = s.holdingGroups.map((g) => {
    if (
      g.name.toLowerCase() === input.holdingGroupName.trim().toLowerCase() &&
      !g.childTenantIds.includes(tenantId)
    ) {
      return {
        ...g,
        childTenantIds: [...g.childTenantIds, tenantId],
        childFinancials: {
          ...g.childFinancials,
          [tenantId]: g.childFinancials[tenantId] ?? {
            monthlyGmvUsd: 980_000,
            monthlyFeeUsd: 3_500,
            activeTraders: 890,
          },
        },
      };
    }
    return g;
  });

  writeState({
    ...s,
    holdingGroups: nextHoldingGroups,
    blueprints: s.blueprints.map((b) =>
      b.id === blueprintId
        ? {
            ...b,
            siblings: alreadySibling
              ? b.siblings
              : [
                  {
                    tenantId,
                    tenantName: input.brandName.trim(),
                    holdingGroupName: input.holdingGroupName,
                    currentConfig: { ...bp.goldenConfig, checkoutStack: [...bp.goldenConfig.checkoutStack] },
                    lastReconciledAt: nowIso,
                  },
                  ...b.siblings,
                ],
          }
        : b,
    ),
  });
  recordAudit({
    actor,
    action: "blueprint.cloned_sister_brand",
    target: input.brandName.trim(),
    tenantId,
    severity: "info",
    detail: `Cloned golden blueprint ${bp.name} (${bp.version}) to new sister brand ${input.brandName.trim()}.`,
  });
  return newTenant;
}

export function reconcileSiblingDrift(blueprintId: string, tenantId: string, actor: string): void {
  const s = hydrateOnce();
  const bp = s.blueprints.find((b) => b.id === blueprintId);
  if (!bp) return;
  const nowIso = new Date().toISOString();
  writeState({
    ...s,
    blueprints: s.blueprints.map((b) =>
      b.id === blueprintId
        ? {
            ...b,
            siblings: b.siblings.map((sib) =>
              sib.tenantId === tenantId
                ? {
                    ...sib,
                    currentConfig: { ...bp.goldenConfig, checkoutStack: [...bp.goldenConfig.checkoutStack] },
                    lastReconciledAt: nowIso,
                  }
                : sib,
            ),
          }
        : b,
    ),
  });
  recordAudit({
    actor,
    action: "blueprint.drift_reconciled",
    target: tenantId,
    tenantId,
    severity: "warning",
    detail: `Reconciled configuration drift on ${tenantId} to golden blueprint ${bp.name} (${bp.version}).`,
  });
}

export function reconcileAllBlueprintDrift(blueprintId: string, actor: string): number {
  const s = hydrateOnce();
  const bp = s.blueprints.find((b) => b.id === blueprintId);
  if (!bp || bp.siblings.length === 0) return 0;
  const nowIso = new Date().toISOString();
  writeState({
    ...s,
    blueprints: s.blueprints.map((b) =>
      b.id === blueprintId
        ? {
            ...b,
            siblings: b.siblings.map((sib) => ({
              ...sib,
              currentConfig: { ...bp.goldenConfig, checkoutStack: [...bp.goldenConfig.checkoutStack] },
              lastReconciledAt: nowIso,
            })),
          }
        : b,
    ),
  });
  recordAudit({
    actor,
    action: "blueprint.all_drift_reconciled",
    target: bp.name,
    severity: "warning",
    detail: `Reconciled configuration drift across ${bp.siblings.length} sibling brand(s) to ${bp.name} (${bp.version}).`,
  });
  return bp.siblings.length;
}

export function attachSiblingToBlueprint(
  blueprintId: string,
  tenant: { id: string; name: string },
  holdingGroupName: string,
  actor: string,
): boolean {
  const s = hydrateOnce();
  const bp = s.blueprints.find((b) => b.id === blueprintId);
  if (!bp || bp.siblings.some((sib) => sib.tenantId === tenant.id)) return false;
  const nowIso = new Date().toISOString();
  writeState({
    ...s,
    blueprints: s.blueprints.map((b) =>
      b.id === blueprintId
        ? {
            ...b,
            siblings: [
              {
                tenantId: tenant.id,
                tenantName: tenant.name,
                holdingGroupName,
                currentConfig: { ...bp.goldenConfig, checkoutStack: [...bp.goldenConfig.checkoutStack] },
                lastReconciledAt: nowIso,
              },
              ...b.siblings,
            ],
          }
        : b,
    ),
  });
  recordAudit({
    actor,
    action: "blueprint.sibling_attached",
    target: tenant.name,
    tenantId: tenant.id,
    severity: "info",
    detail: `Attached existing tenant ${tenant.name} to golden blueprint ${bp.name} (${bp.version}).`,
  });
  return true;
}

/* ------------------------------------------------------------------ */
/* Pillar B Mutations                                                  */
/* ------------------------------------------------------------------ */

export function dispatchFleetSymbolRiskAlert(symbolId: string, actor: string): void {
  const s = hydrateOnce();
  const sym = s.symbolExposures.find((x) => x.id === symbolId);
  if (!sym) return;
  const nowIso = new Date().toISOString();
  writeState({
    ...s,
    symbolExposures: s.symbolExposures.map((x) =>
      x.id === symbolId ? { ...x, alertDispatchedAt: nowIso } : x,
    ),
  });
  publishCrossAppEvent({
    type: "consortium.flagged",
    source: "platform-admin",
    tenantId: "all",
    actor,
    title: `Fleet Systemic Risk Alert: ${sym.symbol}`,
    detail: `Cross-tenant directional concentration detected on ${sym.symbol} ahead of ${sym.upcomingCatalyst}. Review hedging & spread widening limits.`,
    severity: "critical",
  });
  recordAudit({
    actor,
    action: "fleet_risk.symbol_alert_dispatched",
    target: sym.symbol,
    severity: "warning",
    detail: `Dispatched fleet-wide directional risk alert for ${sym.symbol} across ${sym.activeTenants} tenants.`,
  });
}

export function escalateSyndicateCluster(
  syndicateId: string,
  nextStatus: ToxicSyndicateCluster["status"],
  actor: string,
): void {
  const s = hydrateOnce();
  const syn = s.syndicates.find((x) => x.id === syndicateId);
  if (!syn) return;
  writeState({
    ...s,
    syndicates: s.syndicates.map((x) => (x.id === syndicateId ? { ...x, status: nextStatus } : x)),
  });
  if (nextStatus === "escalated_consortium") {
    const fc = readFraudConsortium();
    const digest = computeSaltedAuditHash(syn.sharedFingerprint);
    const existing = fc.signals.find((sig) => sig.hash === digest);
    const nextSignals = existing
      ? fc.signals.map((sig) =>
          sig.hash === digest
            ? {
                ...sig,
                confirmedIncidents: sig.confirmedIncidents + syn.accountCount,
                notes: `${sig.notes} | Escalated syndicate ${syn.id} (${syn.symbol}, ${syn.affectedTenantNames.join(", ")})`,
              }
            : sig,
        )
      : [
          {
            id: `FC-${Date.now().toString(36).slice(-4).toUpperCase()}`,
            hash: digest,
            identifierType: "device_fp" as const,
            category: "multi_account_hedging" as const,
            severity: "critical" as const,
            reportedByTenantId: "platform",
            reportedByTenantLabel: `Platform Risk (${syn.affectedTenantNames.length} firms)`,
            confirmedIncidents: syn.accountCount,
            createdAt: new Date().toISOString(),
            notes: `Escalated from Systemic Symbol Radar ${syn.id} (${syn.symbol}, $${syn.estimatedExposureUsd.toLocaleString()} exposure).`,
          },
          ...fc.signals,
        ];
    writeFraudConsortium({ ...fc, signals: nextSignals });
    publishCrossAppEvent({
      type: "consortium.flagged",
      source: "platform-admin",
      tenantId: "all",
      actor,
      title: `Syndicate Escalated to Consortium: ${syn.symbol}`,
      detail: `Shared fingerprint from ${syn.id} (${syn.accountCount} accounts across ${syn.affectedTenantNames.length} firms) added to consortium shield.`,
      severity: "critical",
    });
  }
  recordAudit({
    actor,
    action: `fleet_risk.syndicate_${nextStatus}`,
    target: syn.id,
    severity: nextStatus === "escalated_consortium" ? "critical" : "warning",
    detail: `Toxic-flow syndicate ${syn.id} (${syn.symbol}, ${syn.accountCount} accounts across ${syn.affectedTenantNames.length} firms) updated to ${nextStatus}.`,
  });
}

function syncMarketCalendarToSharedStorage(events: MarketScheduleEvent[], halts: SymbolHaltRule[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SHARED_MARKET_CALENDAR_KEY,
      JSON.stringify({
        updatedAt: new Date().toISOString(),
        broadcastedEvents: events.filter((e) => e.broadcasted),
        activeHalts: halts.filter((h) => h.halted),
      }),
    );
  } catch {
    /* ignore */
  }
}

function formatEmbargoWindow(before: number, after: number): string {
  return before === after ? `±${before}m` : `-${before}m / +${after}m`;
}

export function addMarketScheduleEvent(
  input: Omit<MarketScheduleEvent, "id" | "broadcasted" | "broadcastedAt">,
  actor: string,
  options?: { draft?: boolean },
): MarketScheduleEvent {
  const s = hydrateOnce();
  const isDraft = options?.draft === true;
  const nowIso = new Date().toISOString();
  const ev: MarketScheduleEvent = {
    ...input,
    id: `mkt-${Date.now().toString(36)}`,
    broadcasted: !isDraft,
    broadcastedAt: isDraft ? undefined : nowIso,
  };
  const nextEvents = [ev, ...s.marketEvents];
  writeState({ ...s, marketEvents: nextEvents });
  syncMarketCalendarToSharedStorage(nextEvents, s.symbolHalts);
  if (!isDraft) {
    publishGlobalIncidentBanner({
      incidentId: `MKT-${ev.id}`,
      title: `Market Schedule Notice: ${ev.title}`,
      message: `${ev.venue} · Affected symbols: ${ev.affectedSymbols.join(", ")}. Embargo window: ${formatEmbargoWindow(ev.embargoMinutesBefore, ev.embargoMinutesAfter)}.`,
      category: "maintenance",
      severity: "info",
      target: "all",
      publishedBy: actor,
    });
  }
  recordAudit({
    actor,
    action: isDraft ? "market_calendar.event_drafted" : "market_calendar.event_broadcasted",
    target: ev.title,
    severity: "info",
    detail: `${isDraft ? "Saved draft" : "Published & broadcasted"} ${ev.venue} ${ev.category} event "${ev.title}" (${ev.affectedSymbols.join(", ")}).`,
  });
  return ev;
}

export function updateMarketScheduleEvent(
  eventId: string,
  patch: Partial<Omit<MarketScheduleEvent, "id">>,
  actor: string,
): MarketScheduleEvent | null {
  const s = hydrateOnce();
  const target = s.marketEvents.find((e) => e.id === eventId);
  if (!target) return null;
  const updated: MarketScheduleEvent = { ...target, ...patch };
  const nextEvents = s.marketEvents.map((e) => (e.id === eventId ? updated : e));
  writeState({ ...s, marketEvents: nextEvents });
  syncMarketCalendarToSharedStorage(nextEvents, s.symbolHalts);
  recordAudit({
    actor,
    action: "market_calendar.event_updated",
    target: updated.title,
    severity: "info",
    detail: `Updated ${updated.venue} ${updated.category} event "${updated.title}".`,
  });
  return updated;
}

export function deleteMarketScheduleEvent(eventId: string, actor: string): void {
  const s = hydrateOnce();
  const target = s.marketEvents.find((e) => e.id === eventId);
  if (!target) return;
  const nextEvents = s.marketEvents.filter((e) => e.id !== eventId);
  writeState({ ...s, marketEvents: nextEvents });
  syncMarketCalendarToSharedStorage(nextEvents, s.symbolHalts);
  recordAudit({
    actor,
    action: "market_calendar.event_deleted",
    target: target.title,
    severity: "warning",
    detail: `Removed market schedule event "${target.title}" (${target.venue}).`,
  });
}

export function addEmergencySymbolHalt(
  input: { symbol: string; scope: SymbolHaltRule["scope"]; reason: string; halted?: boolean },
  actor: string,
): SymbolHaltRule {
  const s = hydrateOnce();
  const cleanSymbol = input.symbol.trim().toUpperCase();
  const rule: SymbolHaltRule = {
    id: `halt-${Date.now().toString(36)}`,
    symbol: cleanSymbol,
    scope: input.scope,
    reason: input.reason.trim() || "Emergency halt rule created",
    halted: Boolean(input.halted),
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
  };
  const nextHalts = [rule, ...s.symbolHalts];
  writeState({ ...s, symbolHalts: nextHalts });
  syncMarketCalendarToSharedStorage(s.marketEvents, nextHalts);
  if (rule.halted) {
    publishGlobalIncidentBanner({
      incidentId: `HALT-${rule.symbol}`,
      title: `Emergency Symbol Halt: ${rule.symbol}`,
      message: `Trading on ${rule.symbol} (${rule.scope.replace(/_/g, " ")}) is halted by Platform Risk Ops. Reason: ${rule.reason}`,
      category: "security",
      severity: "critical",
      target: "all",
      publishedBy: actor,
    });
  }
  recordAudit({
    actor,
    action: "market_calendar.symbol_rule_added",
    target: rule.symbol,
    severity: rule.halted ? "critical" : "info",
    detail: `Added emergency symbol halt rule for ${rule.symbol} (${rule.scope.replace(/_/g, " ")}), initial state=${rule.halted ? "HALTED" : "LIVE"}.`,
  });
  return rule;
}

export function broadcastMarketScheduleEvent(eventId: string, actor: string): void {
  const s = hydrateOnce();
  const ev = s.marketEvents.find((e) => e.id === eventId);
  if (!ev) return;
  const nowIso = new Date().toISOString();
  const nextEvents = s.marketEvents.map((e) =>
    e.id === eventId ? { ...e, broadcasted: true, broadcastedAt: nowIso } : e,
  );
  writeState({ ...s, marketEvents: nextEvents });
  syncMarketCalendarToSharedStorage(nextEvents, s.symbolHalts);
  publishGlobalIncidentBanner({
    incidentId: `MKT-${ev.id}`,
    title: `Market Schedule Notice: ${ev.title}`,
    message: `${ev.venue} · Affected symbols: ${ev.affectedSymbols.join(", ")}. Embargo window: ${formatEmbargoWindow(ev.embargoMinutesBefore, ev.embargoMinutesAfter)}.`,
    category: "maintenance",
    severity: "info",
    target: "all",
    publishedBy: actor,
  });
  recordAudit({
    actor,
    action: "market_calendar.broadcast_pushed",
    target: ev.title,
    severity: "info",
    detail: `Broadcasted market event "${ev.title}" atomically to Prop Admin and Trader economic calendars.`,
  });
}

export function toggleEmergencySymbolHalt(symbolId: string, reason: string, actor: string): void {
  const s = hydrateOnce();
  const target = s.symbolHalts.find((h) => h.id === symbolId);
  if (!target) return;
  const nextHalted = !target.halted;
  const nextHalts = s.symbolHalts.map((h) =>
    h.id === symbolId
      ? {
          ...h,
          halted: nextHalted,
          reason: reason.trim() || (nextHalted ? "Emergency liquidity halt engaged" : "Trading resumed"),
          updatedBy: actor,
          updatedAt: new Date().toISOString(),
        }
      : h,
  );
  writeState({ ...s, symbolHalts: nextHalts });
  syncMarketCalendarToSharedStorage(s.marketEvents, nextHalts);

  if (nextHalted) {
    publishGlobalIncidentBanner({
      incidentId: `HALT-${target.symbol}`,
      title: `Emergency Symbol Halt: ${target.symbol}`,
      message: `Trading on ${target.symbol} (${target.scope.replace(/_/g, " ")}) is halted by Platform Risk Ops. Reason: ${reason || target.reason}`,
      category: "security",
      severity: "critical",
      target: "all",
      publishedBy: actor,
    });
  } else {
    for (const b of readGlobalIncidentBanners()) {
      if (b.active && b.incidentId === `HALT-${target.symbol}`) {
        resolveGlobalIncidentBanner(b.id);
      }
    }
  }

  recordAudit({
    actor,
    action: nextHalted ? "market_calendar.symbol_halted" : "market_calendar.symbol_resumed",
    target: target.symbol,
    severity: nextHalted ? "critical" : "info",
    detail: `${target.symbol} ${nextHalted ? "HALTED" : "RESUMED"} (${target.scope.replace(/_/g, " ")}): ${reason || target.reason}`,
  });
}

export function flagCmeTenantAuditNotice(auditId: string, actor: string): void {
  const s = hydrateOnce();
  const row = s.cmeAudits.find((r) => r.id === auditId);
  if (!row) return;
  const nowIso = new Date().toISOString();
  writeState({
    ...s,
    cmeAudits: s.cmeAudits.map((r) =>
      r.id === auditId ? { ...r, auditNotifiedAt: nowIso } : r,
    ),
  });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId: row.tenantId,
    actor,
    title: `CME Pro-Status Re-Attestation Required`,
    detail: `${row.flaggedProDiscrepancies} trader seat(s) on ${row.feedVendor} require Professional status re-attestation.`,
    severity: "warning",
  });
  recordAudit({
    actor,
    action: "cme_compliance.audit_remediation_sent",
    target: row.tenantName,
    tenantId: row.tenantId,
    severity: "warning",
    detail: `Issued CME Professional-status re-attestation notice to ${row.tenantName} (${row.flaggedProDiscrepancies} flagged traders; discrepancies remain open until verified).`,
  });
}

export function resolveCmeTenantDiscrepancy(
  auditId: string,
  mode: "converted_to_pro" | "verified_non_pro",
  actor: string,
): void {
  const s = hydrateOnce();
  const row = s.cmeAudits.find((r) => r.id === auditId);
  if (!row || row.flaggedProDiscrepancies <= 0) return;
  const resolvedCount = row.flaggedProDiscrepancies;
  writeState({
    ...s,
    cmeAudits: s.cmeAudits.map((r) =>
      r.id === auditId
        ? {
            ...r,
            flaggedProDiscrepancies: 0,
            nonProSeats:
              mode === "converted_to_pro"
                ? Math.max(0, r.nonProSeats - resolvedCount)
                : r.nonProSeats,
            proSeats:
              mode === "converted_to_pro" ? r.proSeats + resolvedCount : r.proSeats,
            lastAttestationSyncAt: new Date().toISOString(),
          }
        : r,
    ),
  });
  recordAudit({
    actor,
    action: "cme_compliance.discrepancy_resolved",
    target: row.tenantName,
    tenantId: row.tenantId,
    severity: "info",
    detail:
      mode === "converted_to_pro"
        ? `Converted ${resolvedCount} flagged ${row.feedVendor} seat(s) to Professional status for ${row.tenantName}.`
        : `Verified ${resolvedCount} flagged ${row.feedVendor} seat(s) as eligible Non-Professional for ${row.tenantName}.`,
  });
}

function bumpLegalVersion(ver: string): string {
  if (/\d+$/.test(ver)) {
    return ver.replace(/(\d+)$/, (n) => String(Number(n) + 1));
  }
  return `${ver}.1`;
}

export function updateJurisdictionPolicy(
  id: string,
  patch: Partial<Pick<JurisdictionPolicy, "cfdStatus" | "futuresStatus" | "equitiesOptionsStatus" | "cryptoStatus" | "nonOverridableCheckoutBlock" | "mandatoryDisclaimer">>,
  actor: string,
): void {
  const s = hydrateOnce();
  const jur = s.jurisdictions.find((j) => j.id === id);
  if (!jur) return;
  const nextVer = bumpLegalVersion(jur.legalVersion);
  writeState({
    ...s,
    jurisdictions: s.jurisdictions.map((j) =>
      j.id === id
        ? { ...j, ...patch, legalVersion: nextVer, lastUpdatedAt: new Date().toISOString().slice(0, 10), updatedBy: actor }
        : j,
    ),
  });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId: "all",
    actor,
    title: `Jurisdiction Geo-Fence Updated: ${jur.regionCode}`,
    detail: `${jur.regionName} policy bumped to ${nextVer}${patch.nonOverridableCheckoutBlock !== undefined ? ` (hard lock: ${patch.nonOverridableCheckoutBlock ? "ON" : "OFF"})` : ""}.`,
    severity: patch.nonOverridableCheckoutBlock === false ? "critical" : "warning",
  });
  recordAudit({
    actor,
    action: "jurisdiction.policy_updated",
    target: `${jur.regionCode} (${jur.regionName})`,
    severity: "warning",
    detail: `Updated regulatory geo-fence for ${jur.regionName} to version ${nextVer}.`,
  });
}

export function addJurisdictionPolicy(
  input: Omit<JurisdictionPolicy, "id" | "lastUpdatedAt" | "updatedBy">,
  actor: string,
): JurisdictionPolicy {
  const s = hydrateOnce();
  const code = input.regionCode.trim().toUpperCase();
  const policy: JurisdictionPolicy = {
    ...input,
    id: `jur-${code.toLowerCase()}-${Date.now().toString(36).slice(-4)}`,
    regionCode: code,
    lastUpdatedAt: new Date().toISOString().slice(0, 10),
    updatedBy: actor,
  };
  writeState({ ...s, jurisdictions: [policy, ...s.jurisdictions] });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId: "all",
    actor,
    title: `Jurisdiction Added: ${policy.regionCode}`,
    detail: `Added regulatory geo-fence policy for ${policy.regionName} (${policy.regulator}).`,
    severity: policy.nonOverridableCheckoutBlock ? "warning" : "info",
  });
  recordAudit({
    actor,
    action: "jurisdiction.policy_created",
    target: `${policy.regionCode} (${policy.regionName})`,
    severity: "info",
    detail: `Added jurisdiction policy for ${policy.regionName} (${policy.legalVersion}).`,
  });
  return policy;
}

/* ------------------------------------------------------------------ */
/* Pillar C Mutations                                                  */
/* ------------------------------------------------------------------ */

export function toggleVampCardThrottle(vampId: string, actor: string): void {
  const s = hydrateOnce();
  const rec = s.vampRecords.find((r) => r.id === vampId);
  if (!rec) return;
  const nextThrottled = !rec.cardCheckoutThrottled;
  writeState({
    ...s,
    vampRecords: s.vampRecords.map((r) =>
      r.id === vampId
        ? { ...r, cardCheckoutThrottled: nextThrottled, lastActionAt: new Date().toISOString() }
        : r,
    ),
  });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId: rec.tenantId,
    actor,
    title: nextThrottled
      ? `Card Checkout Throttled: ${rec.tenantName}`
      : `Card Checkout Restored: ${rec.tenantName}`,
    detail: `${nextThrottled ? "Card checkout rails routed to crypto/wire fallback" : "Card checkout rails restored"} due to Visa VAMP / Mastercard ECP reserve monitoring.`,
    severity: nextThrottled ? "critical" : "info",
  });
  recordAudit({
    actor,
    action: nextThrottled ? "vamp.card_checkout_throttled" : "vamp.card_checkout_restored",
    target: rec.tenantName,
    tenantId: rec.tenantId,
    severity: nextThrottled ? "critical" : "info",
    detail: `${nextThrottled ? "Throttled card checkout rails (routed to crypto/wire)" : "Restored card checkout rails"} for ${rec.tenantName}.`,
  });
}

export function adjustTenantRollingReserve(
  vampId: string,
  deltaUsd: number,
  nextRatePct: number,
  actor: string,
): number {
  const s = hydrateOnce();
  const rec = s.vampRecords.find((r) => r.id === vampId);
  if (!rec) return 0;
  const clampedRate = Math.max(0, Math.min(50, Number.isFinite(nextRatePct) ? nextRatePct : rec.reserveRatePct));
  const nextHeld = Math.max(0, rec.reserveHeldUsd + deltaUsd);
  const actualDelta = nextHeld - rec.reserveHeldUsd;
  writeState({
    ...s,
    vampRecords: s.vampRecords.map((r) =>
      r.id === vampId
        ? {
            ...r,
            reserveHeldUsd: nextHeld,
            reserveRatePct: clampedRate,
            lastActionAt: new Date().toISOString(),
          }
        : r,
    ),
  });
  recordAudit({
    actor,
    action: actualDelta >= 0 ? "vamp.reserve_held" : "vamp.reserve_released",
    target: rec.tenantName,
    tenantId: rec.tenantId,
    severity: "info",
    detail: `${actualDelta >= 0 ? "Held" : "Released"} $${Math.abs(actualDelta).toLocaleString()} rolling reserve for ${rec.tenantName} (new balance $${nextHeld.toLocaleString()} at ${clampedRate}%).`,
  });
  return actualDelta;
}

export function updateVendorPayableStatus(
  apId: string,
  status: VendorPayableEntry["status"],
  actor: string,
  disputeReason?: string,
): void {
  const s = hydrateOnce();
  const bill = s.vendorPayables.find((b) => b.id === apId);
  if (!bill) return;
  const today = new Date().toISOString().slice(0, 10);
  writeState({
    ...s,
    vendorPayables: s.vendorPayables.map((b) =>
      b.id === apId
        ? {
            ...b,
            status,
            approvedBy: status === "approved" ? actor : b.approvedBy,
            paidBy: status === "paid" ? actor : b.paidBy,
            paidAt: status === "paid" ? today : b.paidAt,
            disputeReason: status === "disputed" ? (disputeReason?.trim() || "Under reconciliation review") : undefined,
          }
        : b,
    ),
  });
  recordAudit({
    actor,
    action: `vendor_ap.${status}`,
    target: `${bill.vendor} (${bill.invoiceNumber})`,
    severity: status === "disputed" ? "warning" : "info",
    detail: `Wholesale AP bill ${bill.invoiceNumber} ($${bill.wholesaleInvoiceUsd.toLocaleString()}) marked ${status}${disputeReason ? ` — ${disputeReason}` : ""}.`,
  });
}

export function addVendorPayable(
  input: Omit<VendorPayableEntry, "id" | "status">,
  actor: string,
): VendorPayableEntry {
  const s = hydrateOnce();
  const created: VendorPayableEntry = {
    ...input,
    id: `ap-${Date.now().toString(36)}`,
    status: "pending_review",
  };
  writeState({ ...s, vendorPayables: [created, ...s.vendorPayables] });
  recordAudit({
    actor,
    action: "vendor_ap.created",
    target: `${created.vendor} (${created.invoiceNumber})`,
    severity: "info",
    detail: `Logged vendor payable ${created.invoiceNumber} for $${created.wholesaleInvoiceUsd.toLocaleString()} (recovery $${created.meteredTenantRecoveryUsd.toLocaleString()}).`,
  });
  return created;
}

export function updateDunningSoftLock(
  dunningId: string,
  tenantId: string,
  tenantName: string,
  patch: Partial<DunningSoftLockMeta>,
  actor: string,
  detail: string,
): void {
  const s = hydrateOnce();
  const prev = s.dunningSoftLocks[dunningId] ?? {
    checkoutSoftLocked: false,
    retryScheduleStep: "Day 3" as const,
  };
  writeState({
    ...s,
    dunningSoftLocks: {
      ...s.dunningSoftLocks,
      [dunningId]: { ...prev, ...patch },
    },
  });
  recordAudit({
    actor,
    action: "dunning.collections_updated",
    target: tenantName,
    tenantId,
    severity: patch.checkoutSoftLocked ? "warning" : "info",
    detail,
  });
}

/* ------------------------------------------------------------------ */
/* Pillar D Mutations                                                  */
/* ------------------------------------------------------------------ */

export function updatePublicStatusComponent(
  componentId: string,
  status: PublicStatusComponent["status"],
  actor: string,
): void {
  const s = hydrateOnce();
  const comp = s.statusComponents.find((c) => c.id === componentId);
  if (!comp) return;
  writeState({
    ...s,
    statusComponents: s.statusComponents.map((c) =>
      c.id === componentId ? { ...c, status, updatedAt: new Date().toISOString() } : c,
    ),
  });
  recordAudit({
    actor,
    action: "status_page.component_updated",
    target: comp.name,
    severity: status === "major_outage" ? "critical" : status === "operational" ? "info" : "warning",
    detail: `Public status page component "${comp.name}" set to ${status}.`,
  });
}

export function restoreAllStatusComponents(actor: string): number {
  const s = hydrateOnce();
  const impacted = s.statusComponents.filter((c) => c.status !== "operational");
  if (impacted.length === 0) return 0;
  const nowIso = new Date().toISOString();
  writeState({
    ...s,
    statusComponents: s.statusComponents.map((c) =>
      c.status === "operational" ? c : { ...c, status: "operational", updatedAt: nowIso },
    ),
  });
  recordAudit({
    actor,
    action: "status_page.all_restored",
    target: "status.platform.com",
    severity: "info",
    detail: `Restored ${impacted.length} public status component(s) to operational: ${impacted.map((c) => c.name).join(", ")}.`,
  });
  return impacted.length;
}

export function publishIncidentToStatusPage(
  incidentId: string,
  title: string,
  impact: string,
  actor: string,
): void {
  publishGlobalIncidentBanner({
    incidentId: `STATUS-${incidentId}`,
    title: `Public Status Update: ${title}`,
    message: impact,
    category: "bridge-degradation",
    severity: "warning",
    target: "all",
    publishedBy: actor,
  });
  recordAudit({
    actor,
    action: "status_page.incident_published",
    target: incidentId,
    severity: "warning",
    detail: `Published incident ${incidentId} ("${title}") to customer-facing status.platform.com.`,
  });
}

export function scheduleMaintenanceWindow(
  input: Omit<MaintenanceWindow, "id">,
  actor: string,
): MaintenanceWindow {
  const s = hydrateOnce();
  const win: MaintenanceWindow = { ...input, id: `mw-${Date.now().toString(36)}` };
  writeState({ ...s, maintenanceWindows: [win, ...s.maintenanceWindows] });
  recordAudit({
    actor,
    action: "status_page.maintenance_scheduled",
    target: win.title,
    severity: "info",
    detail: `Scheduled maintenance window "${win.title}" (${win.startsAtUtc} → ${win.endsAtUtc}).`,
  });
  return win;
}

export function publishRcaPostMortem(
  input: Omit<RcaPostMortem, "id" | "publishedAt">,
  actor: string,
): RcaPostMortem {
  const s = hydrateOnce();
  const rca: RcaPostMortem = {
    ...input,
    id: `RCA-2026-0${20 + s.rcaReports.length}`,
    publishedAt: new Date().toISOString(),
  };
  writeState({ ...s, rcaReports: [rca, ...s.rcaReports] });
  recordAudit({
    actor,
    action: "status_page.rca_published",
    target: rca.id,
    severity: "info",
    detail: `Published RCA post-mortem ${rca.id} for incident ${rca.incidentId}: "${rca.title}".`,
  });
  return rca;
}

export function executeDsarWorkflow(requestId: string, actor: string): DsarRequest | null {
  const s = hydrateOnce();
  const req = s.dsarRequests.find((r) => r.id === requestId);
  if (!req) return null;

  const decision = evaluateDsarLegalHold({
    requestId: req.id,
    traderEmail: req.traderEmail,
    lastPayoutYear: req.lastPayoutYear,
    hasActiveDispute: req.hasActiveDispute,
  });

  const updated: DsarRequest = {
    ...req,
    status:
      req.requestType === "erasure" && decision.mustPreserveAmlTaxLedger
        ? "legal_hold_partial"
        : "completed",
    certificateHash: decision.certificateHash,
    completedAt: new Date().toISOString(),
    downstreamSystems: req.downstreamSystems.map((sys) => {
      if (req.requestType === "access_export") {
        return { ...sys, status: "exported" };
      }
      if (req.requestType === "rectification") {
        return { ...sys, status: "rectified" };
      }
      const isAmlOrTax = /aml|tax|payout|kyc/i.test(sys.system);
      return {
        ...sys,
        status: isAmlOrTax && decision.mustPreserveAmlTaxLedger ? "legal_hold_preserved" : "erased",
      };
    }),
  };

  writeState({
    ...s,
    dsarRequests: s.dsarRequests.map((r) => (r.id === requestId ? updated : r)),
  });
  recordAudit({
    actor,
    action: "dsar.orchestration_executed",
    target: req.id,
    severity: "info",
    detail: `Executed ${req.regulation} ${req.requestType} for ${req.traderEmail} — status: ${updated.status}, proof hash: ${decision.certificateHash}.`,
  });
  return updated;
}

export function createDsarRequest(
  input: {
    regulation: DsarRequest["regulation"];
    requestType: DsarRequest["requestType"];
    traderName: string;
    traderEmail: string;
    tenantIds: string[];
    lastPayoutYear?: number;
    hasActiveDispute: boolean;
  },
  actor: string,
): DsarRequest {
  const s = hydrateOnce();
  const today = new Date();
  const slaDays = input.regulation === "CCPA" ? 45 : 30;
  const due = new Date(today.getTime() + slaDays * 24 * 60 * 60 * 1000);
  const year = today.getFullYear();
  const nextSeq = String(83 + s.dsarRequests.length).padStart(3, "0");
  const req: DsarRequest = {
    id: `DSAR-${year}-${nextSeq}`,
    ...input,
    submittedAt: today.toISOString().slice(0, 10),
    slaDueAt: due.toISOString().slice(0, 10),
    downstreamSystems: [
      { system: "Trader Profile & Marketing (Klaviyo)", status: "pending" },
      { system: "Prop Admin Support Tickets", status: "pending" },
      { system: "Sumsub KYC Vault (AML 7-yr)", status: "pending" },
      { system: "Payout & Tax Ledger (W-8BEN / 1099)", status: "pending" },
    ],
    status: "intake",
  };
  writeState({ ...s, dsarRequests: [req, ...s.dsarRequests] });
  recordAudit({
    actor,
    action: "dsar.request_logged",
    target: req.id,
    severity: "info",
    detail: `Logged ${req.regulation} ${req.requestType} DSAR ${req.id} for ${req.traderEmail}.`,
  });
  return req;
}

export const RING_VERSIONS: Record<ReleaseRingName, { trader: string; admin: string; api: string }> = {
  canary_5: { trader: "v4.10.0-rc3", admin: "v4.10.0-rc3", api: "2026-11-15" },
  early_20: { trader: "v4.9.4", admin: "v4.9.4", api: "2026-11-01" },
  ga_standard: { trader: "v4.9.2", admin: "v4.9.2", api: "2026-10-15" },
  enterprise_lts: { trader: "v4.8.2-lts", admin: "v4.8.2-lts", api: "2026-09-01" },
};

function defaultLtsPinDate(): string {
  return new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function ensureTenantReleaseRing(
  tenantId: string,
  tenantName: string,
  plan?: string,
): TenantReleaseRing {
  const s = hydrateOnce();
  const existing = s.releaseRings.find((r) => r.tenantId === tenantId);
  if (existing) return existing;
  const ring: ReleaseRingName = plan === "enterprise" ? "enterprise_lts" : "ga_standard";
  const v = RING_VERSIONS[ring];
  const created: TenantReleaseRing = {
    id: `rr-${tenantId.replace(/[^a-z0-9_-]/gi, "")}`,
    tenantId,
    tenantName,
    ring,
    traderPortalVersion: v.trader,
    propAdminVersion: v.admin,
    apiSchemaVersion: v.api,
    errorRatePct: 0.06,
    p95LatencyMs: 158,
    pinnedUntil: ring === "enterprise_lts" ? defaultLtsPinDate() : undefined,
    lastUpdatedAt: new Date().toISOString().slice(0, 10),
  };
  writeState({ ...s, releaseRings: [...s.releaseRings, created] });
  return created;
}

export function moveTenantReleaseRing(
  ringRecordId: string,
  nextRing: ReleaseRingName,
  actor: string,
  reason: string,
  opts?: { pinnedUntil?: string; gateOverride?: boolean },
): void {
  const s = hydrateOnce();
  const rec = s.releaseRings.find((r) => r.id === ringRecordId);
  if (!rec) return;
  const v = RING_VERSIONS[nextRing];
  const isStabilize = nextRing === "enterprise_lts" || nextRing === "ga_standard";
  writeState({
    ...s,
    releaseRings: s.releaseRings.map((r) => {
      if (r.id !== ringRecordId) return r;
      const pinnedUntil =
        nextRing === "enterprise_lts"
          ? opts?.pinnedUntil ?? r.pinnedUntil ?? defaultLtsPinDate()
          : undefined;
      return {
        ...r,
        ring: nextRing,
        traderPortalVersion: v.trader,
        propAdminVersion: v.admin,
        apiSchemaVersion: v.api,
        errorRatePct: isStabilize ? Math.min(r.errorRatePct, 0.05) : r.errorRatePct,
        p95LatencyMs: isStabilize ? Math.min(r.p95LatencyMs, 160) : r.p95LatencyMs,
        pinnedUntil,
        lastUpdatedAt: new Date().toISOString().slice(0, 10),
      };
    }),
  });
  recordAudit({
    actor,
    action: opts?.gateOverride ? "release_ring.gate_overridden" : "release_ring.tenant_moved",
    target: rec.tenantName,
    tenantId: rec.tenantId,
    severity: opts?.gateOverride || nextRing === "enterprise_lts" ? "warning" : "info",
    detail: `Moved ${rec.tenantName} from ${rec.ring} to ${nextRing} (${v.trader}). Reason: ${reason}`,
  });
  publishCrossAppEvent({
    type: "incident.published",
    title: `Release ring updated: ${rec.tenantName}`,
    detail: `Assigned to ${nextRing} (${v.trader}).`,
    actor,
    tenantId: rec.tenantId,
    source: "platform-admin",
    severity: isStabilize ? "info" : "warning",
  });
}

export function setReleaseRingPin(
  ringRecordId: string,
  pinnedUntil: string | undefined,
  actor: string,
  reason: string,
): void {
  const s = hydrateOnce();
  const rec = s.releaseRings.find((r) => r.id === ringRecordId);
  if (!rec) return;
  writeState({
    ...s,
    releaseRings: s.releaseRings.map((r) =>
      r.id === ringRecordId
        ? { ...r, pinnedUntil: pinnedUntil || undefined, lastUpdatedAt: new Date().toISOString().slice(0, 10) }
        : r,
    ),
  });
  recordAudit({
    actor,
    action: pinnedUntil ? "release_ring.pin_updated" : "release_ring.pin_cleared",
    target: rec.tenantName,
    tenantId: rec.tenantId,
    severity: "info",
    detail: pinnedUntil
      ? `LTS freeze for ${rec.tenantName} set until ${pinnedUntil}. Reason: ${reason}`
      : `LTS freeze cleared for ${rec.tenantName}. Reason: ${reason}`,
  });
}

export function toggleGlobalRolloutFreeze(
  frozen: boolean,
  actor: string,
  reason: string,
): void {
  const s = hydrateOnce();
  writeState({ ...s, releaseRolloutFrozen: frozen });
  recordAudit({
    actor,
    action: frozen ? "release_ring.global_freeze_enabled" : "release_ring.global_freeze_lifted",
    target: "release-rings",
    severity: frozen ? "critical" : "warning",
    detail: `${frozen ? "Global canary rollout freeze engaged" : "Global canary rollout freeze lifted"}. Reason: ${reason}`,
  });
  publishCrossAppEvent({
    type: "incident.published",
    title: frozen ? "Global canary rollout freeze engaged" : "Canary rollouts resumed",
    detail: reason,
    actor,
    source: "platform-admin",
    severity: frozen ? "warning" : "info",
  });
}

/**
 * Approval-bridge handler for `market_calendar.*`, `jurisdiction.*`, and `dsar.*`
 * two-operator requests.
 */
export function applyFleetGovernanceApproval(
  request: ApprovalRequest,
): { title: string; description: string } | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const actor = request.approver?.name ?? "Two-operator approval";

  if (request.actionKey === "market_calendar.symbol_halt") {
    const symbolId = typeof payload.symbolId === "string" ? payload.symbolId : undefined;
    const reason =
      typeof payload.reason === "string" && payload.reason.trim()
        ? payload.reason.trim()
        : request.detail ?? "Approved via two-operator maker-checker";
    if (!symbolId) return;
    toggleEmergencySymbolHalt(symbolId, reason, actor);
    return {
      title: "Symbol halt state updated",
      description: `${request.actionLabel} executed by ${actor}.`,
    };
  }

  if (request.actionKey === "jurisdiction.policy_override") {
    const id = typeof payload.id === "string" ? payload.id : undefined;
    const patch = payload.patch as
      | Partial<
          Pick<
            JurisdictionPolicy,
            | "cfdStatus"
            | "futuresStatus"
            | "equitiesOptionsStatus"
            | "cryptoStatus"
            | "nonOverridableCheckoutBlock"
            | "mandatoryDisclaimer"
          >
        >
      | undefined;
    if (!id || !patch) return;
    updateJurisdictionPolicy(id, patch, actor);
    return {
      title: "Jurisdiction geo-fence updated",
      description: `${request.actionLabel} applied after two-operator approval.`,
    };
  }

  if (request.actionKey === "dsar.hard_erasure") {
    const requestId = typeof payload.requestId === "string" ? payload.requestId : undefined;
    if (!requestId) return;
    const updated = executeDsarWorkflow(requestId, actor);
    if (!updated) return;
    return {
      title: "DSAR workflow executed",
      description: `${updated.id} completed with status "${updated.status}" (${updated.certificateHash}).`,
    };
  }
}
