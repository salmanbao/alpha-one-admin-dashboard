/**
 * Pure Domain Logic for the Web Trading Terminal Control Plane
 * (`?view=trading-terminal-control`).
 *
 * Zero React, DOM, or runtime store imports — directly testable via `bun test`.
 *
 * Complements `@pfaas/platform-core`'s two-tier entitlement matrix with
 * institutional prop-firm execution governance:
 * - Phase / Cohort Policy Matrix (Phase 1 Evaluation, Phase 2 Verification, Funded)
 * - Advanced Execution Guardrails (fat-finger confirm threshold, max slippage,
 *   price deviation guard, anti-HFT order-rate throttle, minimum Stop-Loss distance,
 *   auto news-embargo banner, scheduled maintenance window with close-only lead time)
 * - Asset-Class Emergency Kill Switches (FX Majors, FX Exotics, Metals, Indices,
 *   Crypto, Energy)
 * - One-click Operational Playbooks (Normal, News Lockdown, LP Degraded Safe Mode,
 *   Conservative Funded Desk)
 * - Interactive Order Pre-Flight Policy Simulator
 */

import type {
  EffectiveTerminalPolicy,
  TenantTerminalGovernanceConfig,
} from "@pfaas/platform-core";
import type { BridgeServer } from "@/modules/trading/pages/bridge-infrastructure-pages";

export type TerminalCohortPhase = "phase-1" | "phase-2" | "funded";

export type AssetClassId =
  | "fx-majors"
  | "fx-exotics"
  | "metals"
  | "indices"
  | "crypto"
  | "energy";

export type AssetClassTerminalStatus = "active" | "close_only" | "halted";

export type TerminalPlaybookId =
  | "normal"
  | "news-lockdown"
  | "lp-degraded"
  | "conservative-funded";

export interface MaintenanceWindowConfig {
  enabled: boolean;
  startUtc: string; // ISO or ""
  endUtc: string; // ISO or ""
  closeOnlyLeadMinutes: number;
  reason: string;
}

export interface ExecutionGuardrailsConfig {
  confirmAboveLots: number;
  maxSlippagePips: number;
  maxPriceDeviationPips: number;
  maxOrdersPerMinute: number;
  minSlDistancePips: number;
  autoBannerOnNewsEmbargo: boolean;
  maintenanceWindow: MaintenanceWindowConfig;
}

export interface PhaseTerminalPolicy {
  phase: TerminalCohortPhase;
  label: string;
  maxOrderLots: number;
  maxOpenPositions: number;
  requireStopLoss: boolean;
  closeOnly: boolean;
  allowOneClick: boolean;
  allowAccountCopier: boolean;
}

export interface AssetClassTerminalPolicy {
  id: AssetClassId;
  label: string;
  sampleSymbols: string[];
  status: AssetClassTerminalStatus;
  maxLotsOverride: number | null;
  note: string;
}

export interface TerminalGovernanceLogEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  severity: "info" | "warning" | "critical";
  summary: string;
  reason?: string;
}

export interface FirmTerminalOpsConfig {
  guardrails: ExecutionGuardrailsConfig;
  phasePolicies: Record<TerminalCohortPhase, PhaseTerminalPolicy>;
  assetClassPolicies: AssetClassTerminalPolicy[];
  activePlaybook: TerminalPlaybookId | "custom";
  logs: TerminalGovernanceLogEntry[];
}

export interface TerminalPlaybookPreset {
  id: TerminalPlaybookId;
  label: string;
  shortLabel: string;
  description: string;
  severity: "info" | "warning" | "critical";
  firmSettings: {
    firmCloseOnlyMode: boolean;
    firmRequireStopLoss: boolean;
    firmMaxOrderLots: number;
    firmAnnouncementBanner: string;
  };
  guardrailsPatch: Partial<ExecutionGuardrailsConfig>;
  phasePatch: Partial<Record<TerminalCohortPhase, Partial<PhaseTerminalPolicy>>>;
  assetClassStatuses: Partial<Record<AssetClassId, AssetClassTerminalStatus>>;
}

export interface OrderPreflightInput {
  phase: TerminalCohortPhase;
  assetClassId: AssetClassId;
  symbol: string;
  side: "buy" | "sell";
  lots: number;
  orderMode: "market" | "limit" | "one_click";
  hasStopLoss: boolean;
  slDistancePips: number;
  ordersLastMinute: number;
  requestedSlippagePips: number;
  isClosingPosition: boolean;
  newsWindowActive: boolean;
  newsWindowName?: string;
}

export interface PreflightCheckItem {
  rule: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface OrderPreflightResult {
  outcome: "ALLOWED" | "CONFIRM_REQUIRED" | "REJECTED";
  checks: PreflightCheckItem[];
}

export interface TerminalControlMetrics {
  accountsCount: number;
  openPositionsCount: number;
  openLotsTotal: number;
  onlineServersCount: number;
  totalServersCount: number;
  highRiskEnabledCount: number;
  restrictedAssetClassesCount: number;
  activeNewsWindowsCount: number;
  blockedTradesCount: number;
  maintenanceScheduled: boolean;
}

export const TERMINAL_PLAYBOOK_META: ReadonlyArray<{
  id: TerminalPlaybookId;
  label: string;
  shortLabel: string;
  description: string;
  severity: "info" | "warning" | "critical";
}> = [
  {
    id: "normal",
    label: "Normal Market Ops",
    shortLabel: "Normal Ops",
    description: "Full two-way execution across all asset classes and standard phase limits.",
    severity: "info",
  },
  {
    id: "news-lockdown",
    label: "High-Impact News Lockdown",
    shortLabel: "News Lockdown",
    description:
      "Halts new entries on Metals & Indices, enforces mandatory SL, cuts Funded/Eval lot caps by 50%, and posts a trader warning banner.",
    severity: "warning",
  },
  {
    id: "lp-degraded",
    label: "LP / Bridge Degraded Safe Mode",
    shortLabel: "LP Safe Mode",
    description:
      "Switches firm terminal to Close-Only, disables 1-click bursts, throttles order rate to 4/min, and alerts traders.",
    severity: "critical",
  },
  {
    id: "conservative-funded",
    label: "Conservative Funded Desk",
    shortLabel: "Conservative Funded",
    description:
      "Keeps Evaluation cohorts open while enforcing mandatory SL, tighter lots, and no 1-click execution on Funded accounts.",
    severity: "info",
  },
];

const DEFAULT_ASSET_CLASSES: ReadonlyArray<
  Pick<AssetClassTerminalPolicy, "id" | "label" | "sampleSymbols">
> = [
  {
    id: "fx-majors",
    label: "FX Majors",
    sampleSymbols: ["EURUSD", "GBPUSD", "USDJPY", "USDCHF"],
  },
  {
    id: "fx-exotics",
    label: "FX Exotics & Minors",
    sampleSymbols: ["USDTRY", "USDMXN", "EURZAR", "GBPNZD"],
  },
  {
    id: "metals",
    label: "Metals",
    sampleSymbols: ["XAUUSD", "XAGUSD"],
  },
  {
    id: "indices",
    label: "Indices",
    sampleSymbols: ["US30", "NAS100", "SPX500", "GER40"],
  },
  {
    id: "crypto",
    label: "Crypto CFDs",
    sampleSymbols: ["BTCUSD", "ETHUSD", "SOLUSD"],
  },
  {
    id: "energy",
    label: "Energy",
    sampleSymbols: ["USOIL", "UKOIL", "XNGUSD"],
  },
];

function roundLots(value: number): number {
  return Math.max(0.01, Math.round(value * 100) / 100);
}

export function createDefaultFirmTerminalOpsConfig(
  platformMaxLots: number,
  platformMaxPos: number,
): FirmTerminalOpsConfig {
  const maxLots = Math.max(1, platformMaxLots);
  const maxPos = Math.max(1, platformMaxPos);
  return {
    guardrails: {
      confirmAboveLots: roundLots(Math.min(10, maxLots * 0.25)),
      maxSlippagePips: 3,
      maxPriceDeviationPips: 5,
      maxOrdersPerMinute: 12,
      minSlDistancePips: 3,
      autoBannerOnNewsEmbargo: true,
      maintenanceWindow: {
        enabled: false,
        startUtc: "",
        endUtc: "",
        closeOnlyLeadMinutes: 15,
        reason: "Scheduled liquidity bridge upgrade",
      },
    },
    phasePolicies: {
      "phase-1": {
        phase: "phase-1",
        label: "Phase 1 — Evaluation",
        maxOrderLots: roundLots(maxLots),
        maxOpenPositions: maxPos,
        requireStopLoss: false,
        closeOnly: false,
        allowOneClick: true,
        allowAccountCopier: true,
      },
      "phase-2": {
        phase: "phase-2",
        label: "Phase 2 — Verification",
        maxOrderLots: roundLots(Math.min(maxLots, maxLots * 0.85)),
        maxOpenPositions: Math.max(1, Math.round(maxPos * 0.85)),
        requireStopLoss: false,
        closeOnly: false,
        allowOneClick: true,
        allowAccountCopier: true,
      },
      funded: {
        phase: "funded",
        label: "Funded Account",
        maxOrderLots: roundLots(Math.min(maxLots, maxLots * 0.6)),
        maxOpenPositions: Math.max(1, Math.round(maxPos * 0.7)),
        requireStopLoss: true,
        closeOnly: false,
        allowOneClick: true,
        allowAccountCopier: false,
      },
    },
    assetClassPolicies: DEFAULT_ASSET_CLASSES.map((item) => ({
      ...item,
      status: "active",
      maxLotsOverride: null,
      note: "",
    })),
    activePlaybook: "normal",
    logs: [],
  };
}

export function resolvePlaybookPreset(
  playbookId: TerminalPlaybookId,
  platformMaxLots: number,
  platformMaxPos: number,
): TerminalPlaybookPreset {
  const maxLots = Math.max(1, platformMaxLots);
  const maxPos = Math.max(1, platformMaxPos);

  switch (playbookId) {
    case "news-lockdown":
      return {
        id: "news-lockdown",
        label: "High-Impact News Lockdown",
        shortLabel: "News Lockdown",
        description:
          "Metals & Indices set to Close-Only, mandatory SL enabled, tighter order caps, and trader embargo banner posted.",
        severity: "warning",
        firmSettings: {
          firmCloseOnlyMode: false,
          firmRequireStopLoss: true,
          firmMaxOrderLots: roundLots(maxLots * 0.5),
          firmAnnouncementBanner:
            "High-impact news protection active: Metals & Indices are Close-Only and Stop-Loss is mandatory on all new orders.",
        },
        guardrailsPatch: {
          maxSlippagePips: 2,
          maxOrdersPerMinute: 6,
          minSlDistancePips: 5,
        },
        phasePatch: {
          "phase-1": {
            maxOrderLots: roundLots(maxLots * 0.5),
            requireStopLoss: true,
            allowOneClick: false,
          },
          "phase-2": {
            maxOrderLots: roundLots(maxLots * 0.4),
            requireStopLoss: true,
            allowOneClick: false,
          },
          funded: {
            maxOrderLots: roundLots(maxLots * 0.25),
            requireStopLoss: true,
            allowOneClick: false,
          },
        },
        assetClassStatuses: {
          "fx-majors": "active",
          "fx-exotics": "close_only",
          metals: "close_only",
          indices: "close_only",
          crypto: "active",
          energy: "close_only",
        },
      };

    case "lp-degraded":
      return {
        id: "lp-degraded",
        label: "LP / Bridge Degraded Safe Mode",
        shortLabel: "LP Safe Mode",
        description:
          "Global Close-Only enabled, 1-click disabled, aggressive order throttling active, and incident banner shown.",
        severity: "critical",
        firmSettings: {
          firmCloseOnlyMode: true,
          firmRequireStopLoss: true,
          firmMaxOrderLots: roundLots(Math.min(5, maxLots * 0.2)),
          firmAnnouncementBanner:
            "Bridge/LP Safe Mode active: only position exits are permitted until execution latency normalizes.",
        },
        guardrailsPatch: {
          maxOrdersPerMinute: 4,
          maxSlippagePips: 1.5,
          maxPriceDeviationPips: 2,
        },
        phasePatch: {
          "phase-1": { closeOnly: true, allowOneClick: false },
          "phase-2": { closeOnly: true, allowOneClick: false },
          funded: { closeOnly: true, allowOneClick: false },
        },
        assetClassStatuses: {
          "fx-majors": "close_only",
          "fx-exotics": "halted",
          metals: "close_only",
          indices: "close_only",
          crypto: "halted",
          energy: "close_only",
        },
      };

    case "conservative-funded":
      return {
        id: "conservative-funded",
        label: "Conservative Funded Desk",
        shortLabel: "Conservative Funded",
        description:
          "Funded accounts restricted to mandatory SL, lower lot caps, and no 1-click/copier while Evaluations stay flexible.",
        severity: "info",
        firmSettings: {
          firmCloseOnlyMode: false,
          firmRequireStopLoss: false,
          firmMaxOrderLots: roundLots(maxLots),
          firmAnnouncementBanner:
            "Funded risk controls active: Funded accounts require Stop-Loss and tighter lot sizing.",
        },
        guardrailsPatch: {
          maxSlippagePips: 2.5,
          maxOrdersPerMinute: 10,
          minSlDistancePips: 4,
        },
        phasePatch: {
          "phase-1": {
            maxOrderLots: roundLots(maxLots),
            maxOpenPositions: maxPos,
            requireStopLoss: false,
            closeOnly: false,
            allowOneClick: true,
          },
          "phase-2": {
            maxOrderLots: roundLots(maxLots * 0.8),
            requireStopLoss: false,
            closeOnly: false,
            allowOneClick: true,
          },
          funded: {
            maxOrderLots: roundLots(maxLots * 0.35),
            maxOpenPositions: Math.max(1, Math.round(maxPos * 0.5)),
            requireStopLoss: true,
            closeOnly: false,
            allowOneClick: false,
            allowAccountCopier: false,
          },
        },
        assetClassStatuses: {
          "fx-majors": "active",
          "fx-exotics": "active",
          metals: "active",
          indices: "active",
          crypto: "active",
          energy: "active",
        },
      };

    case "normal":
    default:
      return {
        id: "normal",
        label: "Normal Market Ops",
        shortLabel: "Normal Ops",
        description: "Restores standard execution across all asset classes and phases.",
        severity: "info",
        firmSettings: {
          firmCloseOnlyMode: false,
          firmRequireStopLoss: false,
          firmMaxOrderLots: roundLots(maxLots),
          firmAnnouncementBanner: "",
        },
        guardrailsPatch: {
          confirmAboveLots: roundLots(Math.min(10, maxLots * 0.25)),
          maxSlippagePips: 3,
          maxPriceDeviationPips: 5,
          maxOrdersPerMinute: 12,
          minSlDistancePips: 3,
        },
        phasePatch: {
          "phase-1": {
            maxOrderLots: roundLots(maxLots),
            maxOpenPositions: maxPos,
            requireStopLoss: false,
            closeOnly: false,
            allowOneClick: true,
            allowAccountCopier: true,
          },
          "phase-2": {
            maxOrderLots: roundLots(maxLots * 0.85),
            maxOpenPositions: Math.max(1, Math.round(maxPos * 0.85)),
            requireStopLoss: false,
            closeOnly: false,
            allowOneClick: true,
            allowAccountCopier: true,
          },
          funded: {
            maxOrderLots: roundLots(maxLots * 0.6),
            maxOpenPositions: Math.max(1, Math.round(maxPos * 0.7)),
            requireStopLoss: true,
            closeOnly: false,
            allowOneClick: true,
            allowAccountCopier: false,
          },
        },
        assetClassStatuses: {
          "fx-majors": "active",
          "fx-exotics": "active",
          metals: "active",
          indices: "active",
          crypto: "active",
          energy: "active",
        },
      };
  }
}

export function validateCriticalToggleReason(reason: string): {
  valid: boolean;
  error: string | null;
} {
  if (reason.trim().length < 5) {
    return {
      valid: false,
      error: "Provide a mandatory audit reason (minimum 5 characters).",
    };
  }
  return { valid: true, error: null };
}

export function validateGuardrailsInput(input: {
  firmMaxLots: number;
  platformMaxLots: number;
  guardrails: ExecutionGuardrailsConfig;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const { firmMaxLots, platformMaxLots, guardrails } = input;

  if (!Number.isFinite(firmMaxLots) || firmMaxLots < 0.01 || firmMaxLots > platformMaxLots) {
    errors.push(`Firm max order size must be between 0.01 and ${platformMaxLots} lots.`);
  }
  if (!Number.isFinite(guardrails.confirmAboveLots) || guardrails.confirmAboveLots < 0.01) {
    errors.push("Fat-finger confirmation threshold must be at least 0.01 lots.");
  }
  if (!Number.isFinite(guardrails.maxSlippagePips) || guardrails.maxSlippagePips <= 0 || guardrails.maxSlippagePips > 100) {
    errors.push("Max slippage tolerance must be between 0.1 and 100 pips.");
  }
  if (
    !Number.isFinite(guardrails.maxPriceDeviationPips) ||
    guardrails.maxPriceDeviationPips <= 0 ||
    guardrails.maxPriceDeviationPips > 100
  ) {
    errors.push("Max price deviation must be between 0.1 and 100 pips.");
  }
  if (
    !Number.isFinite(guardrails.maxOrdersPerMinute) ||
    guardrails.maxOrdersPerMinute < 1 ||
    guardrails.maxOrdersPerMinute > 300
  ) {
    errors.push("Order-rate throttle must be between 1 and 300 orders/minute.");
  }
  if (
    !Number.isFinite(guardrails.minSlDistancePips) ||
    guardrails.minSlDistancePips < 0 ||
    guardrails.minSlDistancePips > 200
  ) {
    errors.push("Minimum Stop-Loss distance must be between 0 and 200 pips.");
  }

  const mw = guardrails.maintenanceWindow;
  if (mw.enabled) {
    const startMs = Date.parse(mw.startUtc);
    const endMs = Date.parse(mw.endUtc);
    if (!mw.startUtc || !mw.endUtc || Number.isNaN(startMs) || Number.isNaN(endMs)) {
      errors.push("Enabled maintenance window requires valid start and end timestamps.");
    } else if (endMs <= startMs) {
      errors.push("Maintenance window end time must be after start time.");
    }
    if (!Number.isFinite(mw.closeOnlyLeadMinutes) || mw.closeOnlyLeadMinutes < 0 || mw.closeOnlyLeadMinutes > 240) {
      errors.push("Maintenance close-only lead time must be between 0 and 240 minutes.");
    }
  }

  return { valid: errors.length === 0, errors };
}

export function evaluateTerminalOrderPreflight(input: {
  policy: EffectiveTerminalPolicy;
  opsConfig: FirmTerminalOpsConfig;
  order: OrderPreflightInput;
}): OrderPreflightResult {
  const { policy, opsConfig, order } = input;
  const checks: PreflightCheckItem[] = [];
  const phasePolicy = opsConfig.phasePolicies[order.phase];
  const assetPolicy = opsConfig.assetClassPolicies.find(
    (a) => a.id === order.assetClassId,
  );

  // 1. Terminal online check
  if (!policy.terminalEnabled) {
    checks.push({
      rule: "Terminal Access",
      status: "fail",
      detail: `Web Terminal is offline (${policy.disabledReason ?? "disabled"}).`,
    });
  } else {
    checks.push({
      rule: "Terminal Access",
      status: "pass",
      detail: "Web Terminal is live for traders.",
    });
  }

  // 2. Asset-class kill switch
  if (assetPolicy?.status === "halted") {
    checks.push({
      rule: "Asset-Class Gate",
      status: "fail",
      detail: `${assetPolicy.label} is HALTED — all orders blocked.`,
    });
  } else if (assetPolicy?.status === "close_only" && !order.isClosingPosition) {
    checks.push({
      rule: "Asset-Class Gate",
      status: "fail",
      detail: `${assetPolicy.label} is Close-Only — new entries blocked.`,
    });
  } else {
    checks.push({
      rule: "Asset-Class Gate",
      status: "pass",
      detail: `${assetPolicy?.label ?? order.assetClassId} permits this ${
        order.isClosingPosition ? "exit" : "entry"
      }.`,
    });
  }

  // 3. Close-only mode (firm, platform, or phase)
  if (!order.isClosingPosition && (policy.closeOnlyMode || phasePolicy.closeOnly)) {
    const src = policy.closeOnlyMode
      ? `global ${policy.closeOnlySource ?? "firm"}`
      : `${phasePolicy.label}`;
    checks.push({
      rule: "Close-Only Mode",
      status: "fail",
      detail: `Blocked by ${src} Close-Only enforcement.`,
    });
  } else {
    checks.push({
      rule: "Close-Only Mode",
      status: "pass",
      detail: order.isClosingPosition
        ? "Position exit permitted."
        : "Two-way order entry open.",
    });
  }

  // 4. One-Click entitlement & phase rule
  if (order.orderMode === "one_click") {
    if (!policy.features.one_click_trading || !phasePolicy.allowOneClick) {
      checks.push({
        rule: "One-Click Execution",
        status: "fail",
        detail: !policy.features.one_click_trading
          ? "One-Click Trading feature is disabled."
          : `One-Click disabled for ${phasePolicy.label}.`,
      });
    } else {
      checks.push({
        rule: "One-Click Execution",
        status: "pass",
        detail: "One-Click permitted for this cohort.",
      });
    }
  }

  // 5. Effective lot cap (min of global, phase, and asset override)
  const capCandidates = [policy.maxOrderLots, phasePolicy.maxOrderLots];
  if (assetPolicy?.maxLotsOverride && assetPolicy.maxLotsOverride > 0) {
    capCandidates.push(assetPolicy.maxLotsOverride);
  }
  const effectiveLotCap = Math.min(...capCandidates);
  if (order.lots > effectiveLotCap) {
    checks.push({
      rule: "Max Order Lots",
      status: "fail",
      detail: `${order.lots} lots exceeds effective cap of ${effectiveLotCap} lots.`,
    });
  } else if (!order.isClosingPosition && order.lots >= opsConfig.guardrails.confirmAboveLots) {
    checks.push({
      rule: "Fat-Finger Guard",
      status: "warn",
      detail: `${order.lots} lots >= confirmation threshold (${opsConfig.guardrails.confirmAboveLots} lots).`,
    });
  } else {
    checks.push({
      rule: "Max Order Lots",
      status: "pass",
      detail: `${order.lots} lots within ${effectiveLotCap} lot cap.`,
    });
  }

  // 6. Mandatory Stop-Loss & minimum SL distance
  const requireSl =
    !order.isClosingPosition &&
    (policy.requireStopLoss || phasePolicy.requireStopLoss);
  if (requireSl && !order.hasStopLoss) {
    checks.push({
      rule: "Mandatory Stop-Loss",
      status: "fail",
      detail: "A protective Stop-Loss is required on new entries.",
    });
  } else if (
    !order.isClosingPosition &&
    order.hasStopLoss &&
    order.slDistancePips < opsConfig.guardrails.minSlDistancePips
  ) {
    checks.push({
      rule: "Min SL Distance",
      status: "fail",
      detail: `SL distance ${order.slDistancePips} pips is below minimum ${opsConfig.guardrails.minSlDistancePips} pips.`,
    });
  } else {
    checks.push({
      rule: "Stop-Loss Policy",
      status: "pass",
      detail: order.hasStopLoss
        ? `Protective SL at ${order.slDistancePips} pips.`
        : "SL optional on this order.",
    });
  }

  // 7. Rate throttle & slippage
  if (order.ordersLastMinute >= opsConfig.guardrails.maxOrdersPerMinute) {
    checks.push({
      rule: "Order-Rate Throttle",
      status: "fail",
      detail: `${order.ordersLastMinute}/min hits ceiling (${opsConfig.guardrails.maxOrdersPerMinute}/min).`,
    });
  } else {
    checks.push({
      rule: "Order-Rate Throttle",
      status: "pass",
      detail: `${order.ordersLastMinute}/${opsConfig.guardrails.maxOrdersPerMinute} orders/min.`,
    });
  }

  if (order.requestedSlippagePips > opsConfig.guardrails.maxSlippagePips) {
    checks.push({
      rule: "Max Slippage",
      status: "fail",
      detail: `${order.requestedSlippagePips} pips exceeds ${opsConfig.guardrails.maxSlippagePips} pip tolerance.`,
    });
  }

  // 8. Active News Window warning / embargo
  if (order.newsWindowActive && !order.isClosingPosition) {
    checks.push({
      rule: "News Embargo Window",
      status: "warn",
      detail: `Active news event (${order.newsWindowName ?? "Red-folder event"}) — subject to pre-trade embargo checks.`,
    });
  }

  const hasFail = checks.some((c) => c.status === "fail");
  const hasWarn = checks.some((c) => c.status === "warn");

  return {
    outcome: hasFail ? "REJECTED" : hasWarn ? "CONFIRM_REQUIRED" : "ALLOWED",
    checks,
  };
}

export function computeTerminalControlMetrics(input: {
  accountsCount: number;
  openPositionsCount: number;
  openLotsTotal: number;
  bridgeServers: BridgeServer[];
  opsConfig: FirmTerminalOpsConfig;
  highRiskEnabledCount: number;
  activeNewsWindowsCount: number;
  blockedTradesCount: number;
}): TerminalControlMetrics {
  const onlineServersCount = input.bridgeServers.filter(
    (s) => s.status === "online",
  ).length;
  const restrictedAssetClassesCount = input.opsConfig.assetClassPolicies.filter(
    (a) => a.status !== "active",
  ).length;

  return {
    accountsCount: input.accountsCount,
    openPositionsCount: input.openPositionsCount,
    openLotsTotal: Number(input.openLotsTotal.toFixed(2)),
    onlineServersCount,
    totalServersCount: input.bridgeServers.length,
    highRiskEnabledCount: input.highRiskEnabledCount,
    restrictedAssetClassesCount,
    activeNewsWindowsCount: input.activeNewsWindowsCount,
    blockedTradesCount: input.blockedTradesCount,
    maintenanceScheduled: input.opsConfig.guardrails.maintenanceWindow.enabled,
  };
}

export interface TerminalPolicyExportRow {
  tenantId: string;
  scope: string;
  item: string;
  value: string;
  detail: string;
}

export function buildTerminalPolicyExportRows(
  config: TenantTerminalGovernanceConfig,
  policy: EffectiveTerminalPolicy,
  opsConfig: FirmTerminalOpsConfig,
): TerminalPolicyExportRow[] {
  const rows: TerminalPolicyExportRow[] = [
    {
      tenantId: config.tenantId,
      scope: "GLOBAL",
      item: "Terminal Status",
      value: policy.terminalEnabled ? "ENABLED" : "DISABLED",
      detail: `Tier: ${config.platformTier} · Playbook: ${opsConfig.activePlaybook}`,
    },
    {
      tenantId: config.tenantId,
      scope: "GLOBAL",
      item: "Close-Only Mode",
      value: policy.closeOnlyMode ? "ON" : "OFF",
      detail: policy.closeOnlySource ?? "none",
    },
    {
      tenantId: config.tenantId,
      scope: "GUARDRAILS",
      item: "Max Order Lots / Confirm Above",
      value: `${policy.maxOrderLots} / ${opsConfig.guardrails.confirmAboveLots}`,
      detail: `Platform ceiling: ${config.platformMaxOrderLots}`,
    },
    {
      tenantId: config.tenantId,
      scope: "GUARDRAILS",
      item: "Slippage / Deviation / Rate / Min SL",
      value: `${opsConfig.guardrails.maxSlippagePips}p / ${opsConfig.guardrails.maxPriceDeviationPips}p / ${opsConfig.guardrails.maxOrdersPerMinute}/m / ${opsConfig.guardrails.minSlDistancePips}p`,
      detail: `Mandatory SL: ${policy.requireStopLoss ? "YES" : "NO"}`,
    },
  ];

  for (const phaseKey of ["phase-1", "phase-2", "funded"] as const) {
    const p = opsConfig.phasePolicies[phaseKey];
    rows.push({
      tenantId: config.tenantId,
      scope: "PHASE",
      item: p.label,
      value: p.closeOnly ? "CLOSE_ONLY" : "ACTIVE",
      detail: `Max ${p.maxOrderLots} lots · ${p.maxOpenPositions} pos · SL ${
        p.requireStopLoss ? "REQ" : "OPT"
      } · 1-Click ${p.allowOneClick ? "ON" : "OFF"}`,
    });
  }

  for (const asset of opsConfig.assetClassPolicies) {
    rows.push({
      tenantId: config.tenantId,
      scope: "ASSET_CLASS",
      item: asset.label,
      value: asset.status.toUpperCase(),
      detail: asset.maxLotsOverride
        ? `Override cap: ${asset.maxLotsOverride} lots${asset.note ? ` · ${asset.note}` : ""}`
        : asset.note || asset.sampleSymbols.join(", "),
    });
  }

  return rows;
}
