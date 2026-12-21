/**
 * Two-Tier Web Trading Terminal Governance & Feature Entitlement Engine
 *
 * Shared across all three PFaaS applications (`platform-admin`, `prop-admin`, `trader`):
 *
 *  - Tier 1 — Platform Super Admin (`apps/platform-admin`):
 *      * Enables or disables the Web Trading Terminal per prop firm (tenant).
 *      * Selectively provisions individual terminal features per firm.
 *      * Optionally locks individual features (locked active or locked disabled)
 *        with a compliance/plan reason so a firm cannot override platform policy.
 *      * Enforces platform-level risk ceilings (max order lots, max open positions,
 *        emergency close-only kill switch).
 *      * Reviews and approves or declines prop firm activation / feature requests.
 *
 *  - Tier 2 — Prop Firm Admin (`apps/prop-admin`):
 *      * Sees the firm's live Platform Terminal entitlement and all provisioned features.
 *      * Enables or disables any unlocked provisioned feature for their traders.
 *      * Toggles firm-level Web Terminal access, Close-Only mode, mandatory Stop-Loss,
 *        firm lot ceiling (clamped to platform ceiling), default timeframe, and notice banner.
 *      * Submits activation or feature access requests to Platform Super Admin for
 *        unprovisioned features.
 *
 *  - Tier 3 — Trader Portal (`apps/trader`):
 *      * Subscribes live to the effective resolved policy via `resolveEffectiveTerminalPolicy`
 *        and dynamically gates `/web-terminal` access, controls, order types, charting tools,
 *        blotter actions, copier, alerts, and guardrails.
 */

export type TerminalFeatureCategory =
  | "execution"
  | "charting"
  | "risk_sizing"
  | "workspace";

export type TerminalFeatureId =
  | "one_click_trading"
  | "pending_orders"
  | "dom_ladder"
  | "partial_close_and_reverse"
  | "bulk_flatten"
  | "chart_trading"
  | "technical_indicators"
  | "drawing_tools"
  | "risk_sizing_calculator"
  | "trailing_stops"
  | "own_account_copier"
  | "price_alerts"
  | "execution_journal_export"
  | "keyboard_hotkeys";

export type TerminalTierId = "starter" | "pro" | "institutional" | "custom";

export type TerminalTimeframeOption = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";

export type TerminalRequestTarget = TerminalFeatureId | "__terminal_activation__";

export interface TerminalFeatureCatalogItem {
  id: TerminalFeatureId;
  label: string;
  shortLabel: string;
  category: TerminalFeatureCategory;
  categoryLabel: string;
  description: string;
  traderSurfaceHint: string;
  recommendedTier: Exclude<TerminalTierId, "custom">;
  riskSensitivity: "low" | "medium" | "high";
}

export const TERMINAL_FEATURE_CATEGORY_LABELS: Record<TerminalFeatureCategory, string> = {
  execution: "Order Execution",
  charting: "Charting & Analysis",
  risk_sizing: "Risk & Automation",
  workspace: "Workspace & Audit",
};

export const TERMINAL_FEATURE_CATALOG: readonly TerminalFeatureCatalogItem[] = [
  {
    id: "one_click_trading",
    label: "One-Click Market Execution",
    shortLabel: "1-Click Trading",
    category: "execution",
    categoryLabel: "Order Execution",
    description:
      "Instant Buy/Sell execution from dealer quote buttons, watchlist hover buttons, and the floating chart quick-trade bar.",
    traderSurfaceHint: "Order Desk 1-Click toggle, Watchlist quick buttons, Chart quick-trade bar",
    recommendedTier: "pro",
    riskSensitivity: "high",
  },
  {
    id: "pending_orders",
    label: "Pending & Working Orders",
    shortLabel: "Pending Orders",
    category: "execution",
    categoryLabel: "Order Execution",
    description:
      "Allows traders to stage Limit and Stop working orders with trigger price editing and pending-order blotter management.",
    traderSurfaceHint: "Limit / Stop tabs in Order Desk & Pending Orders blotter tab",
    recommendedTier: "starter",
    riskSensitivity: "low",
  },
  {
    id: "dom_ladder",
    label: "L2 Depth of Market (DOM) Ladder",
    shortLabel: "DOM Ladder",
    category: "execution",
    categoryLabel: "Order Execution",
    description:
      "Interactive multi-level bid/ask order book ladder with single-click limit and stop placement directly on price levels.",
    traderSurfaceHint: "DOM (L2) tab inside Order Desk dock",
    recommendedTier: "pro",
    riskSensitivity: "medium",
  },
  {
    id: "partial_close_and_reverse",
    label: "Partial Scale-Out, Reverse & Break-Even",
    shortLabel: "Partial & Reverse",
    category: "execution",
    categoryLabel: "Order Execution",
    description:
      "Position management controls for 25%/50%/custom partial closes, 1-click SL-to-breakeven, position reverse, and double-up scale-in.",
    traderSurfaceHint: "BE, Scale %, Reverse, and 2x buttons on Open Positions rows",
    recommendedTier: "pro",
    riskSensitivity: "medium",
  },
  {
    id: "bulk_flatten",
    label: "Bulk Flatten & Mass Cancel",
    shortLabel: "Bulk Flatten",
    category: "execution",
    categoryLabel: "Order Execution",
    description:
      "Emergency portfolio liquidation controls: Flatten All Positions, Close Winners, Close Losers, and Cancel All Working Orders.",
    traderSurfaceHint: "Bulk action bar in Open Positions and Pending Orders dock",
    recommendedTier: "pro",
    riskSensitivity: "medium",
  },
  {
    id: "chart_trading",
    label: "Visual Chart Order & SL/TP Dragging",
    shortLabel: "Chart Trading",
    category: "charting",
    categoryLabel: "Charting & Analysis",
    description:
      "Drag entry, stop-loss, and take-profit lines directly on the candlestick canvas and quick-close positions from chart badges.",
    traderSurfaceHint: "Draggable price handles & inline close badges on Candlestick Chart",
    recommendedTier: "starter",
    riskSensitivity: "medium",
  },
  {
    id: "technical_indicators",
    label: "Technical Indicators & Chart Styles",
    shortLabel: "Indicators",
    category: "charting",
    categoryLabel: "Charting & Analysis",
    description:
      "EMA 20/50, VWAP, Bollinger Bands, Volume histogram, RSI(14) oscillator pane, PDH/PDL levels, and Heikin-Ashi candles.",
    traderSurfaceHint: "Indicators dropdown & Candle/Heikin-Ashi style switcher on Chart",
    recommendedTier: "starter",
    riskSensitivity: "low",
  },
  {
    id: "drawing_tools",
    label: "Interactive Chart Drawing Suite",
    shortLabel: "Drawing Tools",
    category: "charting",
    categoryLabel: "Charting & Analysis",
    description:
      "Trendlines, horizontal support/resistance rays, Fibonacci retracements, and pip/price measurement tools.",
    traderSurfaceHint: "Left drawing toolbar on Candlestick Chart",
    recommendedTier: "pro",
    riskSensitivity: "low",
  },
  {
    id: "risk_sizing_calculator",
    label: "Auto Risk-Sizing Calculator",
    shortLabel: "Risk Sizing",
    category: "risk_sizing",
    categoryLabel: "Risk & Automation",
    description:
      "Automatically computes lot/contract size from dollar risk or % of account balance relative to stop-loss distance.",
    traderSurfaceHint: "$ Risk & % Risk quick-sizing controls in Order Desk",
    recommendedTier: "starter",
    riskSensitivity: "low",
  },
  {
    id: "trailing_stops",
    label: "Trailing Stop-Loss Automation",
    shortLabel: "Trailing Stops",
    category: "risk_sizing",
    categoryLabel: "Risk & Automation",
    description:
      "Dynamic pip-distance trailing stop inputs on order tickets and open-position stop modification popovers.",
    traderSurfaceHint: "Trailing Stop input in Order Desk & Position Stops popover",
    recommendedTier: "pro",
    riskSensitivity: "medium",
  },
  {
    id: "own_account_copier",
    label: "Own-Account Trade Copier",
    shortLabel: "Account Copier",
    category: "risk_sizing",
    categoryLabel: "Risk & Automation",
    description:
      "Mirrors executions proportionally by balance across the trader's own eligible evaluation or funded accounts.",
    traderSurfaceHint: "Own-Account Trade Copier card inside Order Desk",
    recommendedTier: "institutional",
    riskSensitivity: "high",
  },
  {
    id: "price_alerts",
    label: "Live Price Alerts",
    shortLabel: "Price Alerts",
    category: "workspace",
    categoryLabel: "Workspace & Audit",
    description:
      "Create crossing-above/below price alerts directly on chart levels or from the blotter Alerts tab.",
    traderSurfaceHint: "Price Alerts tab in Blotter Dock & Chart alert creation",
    recommendedTier: "starter",
    riskSensitivity: "low",
  },
  {
    id: "execution_journal_export",
    label: "Execution Audit Log & Export",
    shortLabel: "Exec Audit Log",
    category: "workspace",
    categoryLabel: "Workspace & Audit",
    description:
      "Immutable timestamped execution log tab with slippage/latency audit records and CSV export for trade reviews.",
    traderSurfaceHint: "Execution Log tab & export actions in Blotter Dock",
    recommendedTier: "starter",
    riskSensitivity: "low",
  },
  {
    id: "keyboard_hotkeys",
    label: "Keyboard Hotkeys & Sound Feedback",
    shortLabel: "Hotkeys & Audio",
    category: "workspace",
    categoryLabel: "Workspace & Audit",
    description:
      "Power-trader keyboard shortcuts (B/S/F/?) and audible fill/alert/rejection cues in the terminal telemetry bar.",
    traderSurfaceHint: "Hotkeys legend modal, keyboard listeners & audio toggle in Telemetry Bar",
    recommendedTier: "pro",
    riskSensitivity: "low",
  },
] as const;

export const TERMINAL_FEATURE_IDS: readonly TerminalFeatureId[] = TERMINAL_FEATURE_CATALOG.map(
  (item) => item.id,
);

export const TERMINAL_TIMEFRAME_OPTIONS: readonly TerminalTimeframeOption[] = [
  "1m",
  "5m",
  "15m",
  "1h",
  "4h",
  "1d",
];

export interface TerminalPresetSpec {
  id: string;
  label: string;
  tier: Exclude<TerminalTierId, "custom">;
  description: string;
  maxOrderLots: number;
  maxOpenPositions: number;
  provisioned: TerminalFeatureId[];
  firmDefaults: TerminalFeatureId[];
  lockedOn?: TerminalFeatureId[];
  lockedOff?: TerminalFeatureId[];
}

export const TERMINAL_PRESETS: readonly TerminalPresetSpec[] = [
  {
    id: "starter",
    label: "Starter Desk",
    tier: "starter",
    description:
      "Core market/pending orders, indicators, chart dragging, risk calculator, price alerts, and execution audit log.",
    maxOrderLots: 20,
    maxOpenPositions: 10,
    provisioned: [
      "pending_orders",
      "chart_trading",
      "technical_indicators",
      "risk_sizing_calculator",
      "price_alerts",
      "execution_journal_export",
    ],
    firmDefaults: [
      "pending_orders",
      "chart_trading",
      "technical_indicators",
      "risk_sizing_calculator",
      "price_alerts",
      "execution_journal_export",
    ],
    lockedOn: ["execution_journal_export"],
  },
  {
    id: "pro",
    label: "Pro Trader Desk",
    tier: "pro",
    description:
      "Full active-trader suite with 1-Click, L2 DOM, drawing tools, partial scale-out, bulk flatten, trailing stops, and hotkeys (excludes Copier).",
    maxOrderLots: 50,
    maxOpenPositions: 25,
    provisioned: [
      "one_click_trading",
      "pending_orders",
      "dom_ladder",
      "partial_close_and_reverse",
      "bulk_flatten",
      "chart_trading",
      "technical_indicators",
      "drawing_tools",
      "risk_sizing_calculator",
      "trailing_stops",
      "price_alerts",
      "execution_journal_export",
      "keyboard_hotkeys",
    ],
    firmDefaults: [
      "one_click_trading",
      "pending_orders",
      "dom_ladder",
      "partial_close_and_reverse",
      "bulk_flatten",
      "chart_trading",
      "technical_indicators",
      "drawing_tools",
      "risk_sizing_calculator",
      "price_alerts",
      "execution_journal_export",
      "keyboard_hotkeys",
    ],
    lockedOn: ["execution_journal_export"],
  },
  {
    id: "institutional",
    label: "Institutional Full Suite",
    tier: "institutional",
    description:
      "All 14 Web Terminal capabilities unlocked including Own-Account Trade Copier and elevated order/position ceilings.",
    maxOrderLots: 100,
    maxOpenPositions: 50,
    provisioned: [...TERMINAL_FEATURE_IDS],
    firmDefaults: [...TERMINAL_FEATURE_IDS],
    lockedOn: ["execution_journal_export"],
  },
  {
    id: "compliance_safe",
    label: "Compliance Safe Mode",
    tier: "starter",
    description:
      "Strict risk-governed terminal: locks 1-Click execution and Account Copier OFF while retaining ticket orders, indicators, and audit logs.",
    maxOrderLots: 10,
    maxOpenPositions: 8,
    provisioned: [
      "pending_orders",
      "technical_indicators",
      "risk_sizing_calculator",
      "price_alerts",
      "execution_journal_export",
    ],
    firmDefaults: [
      "pending_orders",
      "technical_indicators",
      "risk_sizing_calculator",
      "price_alerts",
      "execution_journal_export",
    ],
    lockedOn: ["execution_journal_export"],
    lockedOff: ["one_click_trading", "own_account_copier"],
  },
] as const;

export interface TenantTerminalFeatureState {
  featureId: TerminalFeatureId;
  /** Tier 1 — provisioned by Platform Super Admin for this prop firm */
  platformProvisioned: boolean;
  /** Tier 1 — when true, Prop Firm Admin cannot toggle this feature */
  platformLocked: boolean;
  /** Explanation shown to Prop Firm Admin when locked by Platform */
  lockReason?: string;
  /** Tier 2 — enabled by Prop Firm Admin for their traders (only applies if provisioned & unlocked) */
  firmEnabledForTraders: boolean;
}

export interface TenantTerminalGovernanceConfig {
  tenantId: string;
  /** Tier 1 — Platform Super Admin master terminal entitlement */
  platformTerminalEnabled: boolean;
  platformTier: TerminalTierId;
  /** Tier 1 — Platform-level emergency close-only kill switch */
  platformCloseOnlyLock: boolean;
  /** Tier 1 — Platform ceiling on maximum single order size (lots/contracts) */
  platformMaxOrderLots: number;
  /** Tier 1 — Platform ceiling on concurrent open positions */
  platformMaxOpenPositions: number;
  platformNotes?: string;
  /** Per-feature two-tier matrix */
  features: Record<TerminalFeatureId, TenantTerminalFeatureState>;
  /** Tier 2 — Prop Firm Admin master toggle for their traders */
  firmTerminalEnabled: boolean;
  /** Tier 2 — Prop Firm Admin close-only toggle */
  firmCloseOnlyMode: boolean;
  /** Tier 2 — Require non-zero Stop-Loss on all new trader entries */
  firmRequireStopLoss: boolean;
  /** Tier 2 — Firm max order lots (clamped to platformMaxOrderLots) */
  firmMaxOrderLots: number;
  /** Tier 2 — Default candlestick timeframe for traders */
  firmDefaultTimeframe: TerminalTimeframeOption;
  /** Tier 2 — Optional notice banner displayed in Trader Web Terminal */
  firmAnnouncementBanner?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface EffectiveTerminalPolicy {
  tenantId: string;
  terminalEnabled: boolean;
  disabledReason: "disabled_by_platform" | "disabled_by_firm" | null;
  closeOnlyMode: boolean;
  closeOnlySource: "platform" | "firm" | null;
  requireStopLoss: boolean;
  maxOrderLots: number;
  maxOpenPositions: number;
  defaultTimeframe: TerminalTimeframeOption;
  announcementBanner: string | null;
  platformTier: TerminalTierId;
  features: Record<TerminalFeatureId, boolean>;
  provisionedCount: number;
  firmEnabledCount: number;
  effectiveEnabledCount: number;
  lockedCount: number;
}

export interface TerminalFeatureAccessRequest {
  id: string;
  tenantId: string;
  tenantName: string;
  target: TerminalRequestTarget;
  requestedBy: string;
  justification: string;
  status: "pending" | "approved" | "declined";
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
}

export interface FirmTerminalMutationResult {
  ok: boolean;
  reason?: string;
  config: TenantTerminalGovernanceConfig;
}

export const TERMINAL_GOVERNANCE_STORAGE_KEY = "pfaas:trading-terminal-governance:v1";
export const TERMINAL_REQUESTS_STORAGE_KEY = "pfaas:trading-terminal-requests:v1";
export const TERMINAL_GOVERNANCE_EVENT = "pfaas:trading-terminal-governance";

function buildFeatureMap(options: {
  provisioned: TerminalFeatureId[];
  firmEnabled: TerminalFeatureId[];
  lockedOn?: TerminalFeatureId[];
  lockedOff?: TerminalFeatureId[];
  lockReasons?: Partial<Record<TerminalFeatureId, string>>;
}): Record<TerminalFeatureId, TenantTerminalFeatureState> {
  const provisionedSet = new Set(options.provisioned);
  const firmEnabledSet = new Set(options.firmEnabled);
  const lockedOnSet = new Set(options.lockedOn ?? []);
  const lockedOffSet = new Set(options.lockedOff ?? []);

  const result = {} as Record<TerminalFeatureId, TenantTerminalFeatureState>;
  for (const id of TERMINAL_FEATURE_IDS) {
    const isLockedOff = lockedOffSet.has(id);
    const isLockedOn = !isLockedOff && lockedOnSet.has(id);
    const platformProvisioned = isLockedOff ? false : provisionedSet.has(id) || isLockedOn;
    const platformLocked = isLockedOn || isLockedOff;
    const firmEnabledForTraders = platformProvisioned
      ? isLockedOn
        ? true
        : firmEnabledSet.has(id)
      : false;

    result[id] = {
      featureId: id,
      platformProvisioned,
      platformLocked,
      lockReason:
        options.lockReasons?.[id] ??
        (isLockedOn
          ? "Locked active by Platform compliance & audit policy."
          : isLockedOff
            ? "Disabled and locked by Platform risk policy."
            : undefined),
      firmEnabledForTraders,
    };
  }
  return result;
}

const TENANT_TERMINAL_SEEDS: Record<string, TenantTerminalGovernanceConfig> = {
  "tenant-alpha": {
    tenantId: "tenant-alpha",
    platformTerminalEnabled: true,
    platformTier: "pro",
    platformCloseOnlyLock: false,
    platformMaxOrderLots: 50,
    platformMaxOpenPositions: 25,
    platformNotes:
      "Pro Web Terminal entitlement active. Own-Account Trade Copier requires Institutional upgrade.",
    features: buildFeatureMap({
      provisioned: [
        "one_click_trading",
        "pending_orders",
        "dom_ladder",
        "partial_close_and_reverse",
        "bulk_flatten",
        "chart_trading",
        "technical_indicators",
        "drawing_tools",
        "risk_sizing_calculator",
        "trailing_stops",
        "price_alerts",
        "execution_journal_export",
        "keyboard_hotkeys",
      ],
      firmEnabled: [
        "one_click_trading",
        "pending_orders",
        "dom_ladder",
        "partial_close_and_reverse",
        "bulk_flatten",
        "chart_trading",
        "technical_indicators",
        "drawing_tools",
        "risk_sizing_calculator",
        "price_alerts",
        "execution_journal_export",
        "keyboard_hotkeys",
      ],
      lockedOn: ["execution_journal_export"],
      lockReasons: {
        execution_journal_export:
          "Required active by Platform dispute & execution-audit SLA.",
      },
    }),
    firmTerminalEnabled: true,
    firmCloseOnlyMode: false,
    firmRequireStopLoss: false,
    firmMaxOrderLots: 25,
    firmDefaultTimeframe: "15m",
    firmAnnouncementBanner: "",
    updatedAt: "2026-04-12T09:15:00.000Z",
    updatedBy: "Platform Ops",
  },
  "tenant-beta": {
    tenantId: "tenant-beta",
    platformTerminalEnabled: true,
    platformTier: "starter",
    platformCloseOnlyLock: false,
    platformMaxOrderLots: 20,
    platformMaxOpenPositions: 12,
    platformNotes:
      "Starter Desk provisioned for EU/UK regulated evaluations; 1-Click execution locked off under suitability policy.",
    features: buildFeatureMap({
      provisioned: [
        "pending_orders",
        "chart_trading",
        "technical_indicators",
        "drawing_tools",
        "risk_sizing_calculator",
        "price_alerts",
        "execution_journal_export",
      ],
      firmEnabled: [
        "pending_orders",
        "chart_trading",
        "technical_indicators",
        "risk_sizing_calculator",
        "price_alerts",
        "execution_journal_export",
      ],
      lockedOn: ["execution_journal_export"],
      lockedOff: ["one_click_trading"],
      lockReasons: {
        execution_journal_export:
          "Locked active for regulatory trade-execution evidence retention.",
        one_click_trading:
          "Disabled by Platform suitability guardrail for Starter EU/UK tier.",
      },
    }),
    firmTerminalEnabled: true,
    firmCloseOnlyMode: false,
    firmRequireStopLoss: true,
    firmMaxOrderLots: 10,
    firmDefaultTimeframe: "15m",
    firmAnnouncementBanner: "Stop-Loss is mandatory on all evaluation orders.",
    updatedAt: "2026-04-11T14:20:00.000Z",
    updatedBy: "Platform Compliance",
  },
  "tenant-gamma": {
    tenantId: "tenant-gamma",
    platformTerminalEnabled: false,
    platformTier: "starter",
    platformCloseOnlyLock: false,
    platformMaxOrderLots: 15,
    platformMaxOpenPositions: 10,
    platformNotes:
      "Web Terminal add-on not yet activated; firm currently routes traders to external MT5/cTrader terminals.",
    features: buildFeatureMap({
      provisioned: [],
      firmEnabled: [],
    }),
    firmTerminalEnabled: false,
    firmCloseOnlyMode: false,
    firmRequireStopLoss: false,
    firmMaxOrderLots: 10,
    firmDefaultTimeframe: "15m",
    firmAnnouncementBanner: "",
    updatedAt: "2026-04-10T11:00:00.000Z",
    updatedBy: "Platform Ops",
  },
};

const DEFAULT_TERMINAL_ACCESS_REQUESTS: TerminalFeatureAccessRequest[] = [
  {
    id: "treq-201",
    tenantId: "tenant-beta",
    tenantName: "Beta Trading",
    target: "dom_ladder",
    requestedBy: "Elena Rostova (Head of Risk)",
    justification:
      "Futures and index scalpers on our 100k Pro plan requested L2 Depth of Market ladder execution inside the web terminal.",
    status: "pending",
    createdAt: "2026-04-12T08:40:00.000Z",
  },
  {
    id: "treq-202",
    tenantId: "tenant-gamma",
    tenantName: "Gamma Markets",
    target: "__terminal_activation__",
    requestedBy: "Marcus Vance (COO)",
    justification:
      "Launching zero-install browser execution for Q2 onboarding campaign; requesting Pro Trader Desk activation.",
    status: "pending",
    createdAt: "2026-04-12T10:05:00.000Z",
  },
];

export function getTerminalFeatureCatalogItem(
  featureId: TerminalFeatureId,
): TerminalFeatureCatalogItem {
  const found = TERMINAL_FEATURE_CATALOG.find((c) => c.id === featureId);
  if (!found) {
    throw new Error(`Unknown terminal feature id: ${featureId}`);
  }
  return found;
}

export function buildDefaultTenantTerminalConfig(
  tenantId: string,
): TenantTerminalGovernanceConfig {
  const seed = TENANT_TERMINAL_SEEDS[tenantId];
  if (seed) {
    return cloneConfig(seed);
  }
  return {
    tenantId,
    platformTerminalEnabled: true,
    platformTier: "starter",
    platformCloseOnlyLock: false,
    platformMaxOrderLots: 20,
    platformMaxOpenPositions: 12,
    platformNotes: "Default Starter Web Terminal entitlement.",
    features: buildFeatureMap({
      provisioned: [
        "pending_orders",
        "chart_trading",
        "technical_indicators",
        "risk_sizing_calculator",
        "price_alerts",
        "execution_journal_export",
      ],
      firmEnabled: [
        "pending_orders",
        "chart_trading",
        "technical_indicators",
        "risk_sizing_calculator",
        "price_alerts",
        "execution_journal_export",
      ],
      lockedOn: ["execution_journal_export"],
    }),
    firmTerminalEnabled: true,
    firmCloseOnlyMode: false,
    firmRequireStopLoss: false,
    firmMaxOrderLots: 20,
    firmDefaultTimeframe: "15m",
    firmAnnouncementBanner: "",
    updatedAt: "2026-04-12T09:00:00.000Z",
  };
}

function cloneConfig(
  cfg: TenantTerminalGovernanceConfig,
): TenantTerminalGovernanceConfig {
  const features = {} as Record<TerminalFeatureId, TenantTerminalFeatureState>;
  for (const id of TERMINAL_FEATURE_IDS) {
    features[id] = { ...cfg.features[id] };
  }
  return {
    ...cfg,
    features,
  };
}

export function normalizeTenantTerminalConfig(
  tenantId: string,
  raw?: Partial<TenantTerminalGovernanceConfig> | null,
): TenantTerminalGovernanceConfig {
  const base = buildDefaultTenantTerminalConfig(tenantId);
  if (!raw) return base;

  const platformTerminalEnabled =
    typeof raw.platformTerminalEnabled === "boolean"
      ? raw.platformTerminalEnabled
      : base.platformTerminalEnabled;

  const platformMaxOrderLots = clampPositiveNumber(
    raw.platformMaxOrderLots,
    base.platformMaxOrderLots,
    0.01,
    500,
  );
  const platformMaxOpenPositions = Math.round(
    clampPositiveNumber(raw.platformMaxOpenPositions, base.platformMaxOpenPositions, 1, 200),
  );

  const rawFirmMaxLots = clampPositiveNumber(
    raw.firmMaxOrderLots,
    base.firmMaxOrderLots,
    0.01,
    500,
  );
  const firmMaxOrderLots = Math.min(platformMaxOrderLots, rawFirmMaxLots);

  const firmTerminalEnabled = platformTerminalEnabled
    ? typeof raw.firmTerminalEnabled === "boolean"
      ? raw.firmTerminalEnabled
      : base.firmTerminalEnabled
    : false;

  const platformCloseOnlyLock =
    typeof raw.platformCloseOnlyLock === "boolean"
      ? raw.platformCloseOnlyLock
      : base.platformCloseOnlyLock;

  const firmCloseOnlyMode =
    typeof raw.firmCloseOnlyMode === "boolean"
      ? raw.firmCloseOnlyMode
      : base.firmCloseOnlyMode;

  const firmRequireStopLoss =
    typeof raw.firmRequireStopLoss === "boolean"
      ? raw.firmRequireStopLoss
      : base.firmRequireStopLoss;

  const firmDefaultTimeframe = TERMINAL_TIMEFRAME_OPTIONS.includes(
    raw.firmDefaultTimeframe as TerminalTimeframeOption,
  )
    ? (raw.firmDefaultTimeframe as TerminalTimeframeOption)
    : base.firmDefaultTimeframe;

  const features = {} as Record<TerminalFeatureId, TenantTerminalFeatureState>;
  for (const id of TERMINAL_FEATURE_IDS) {
    const baseFeature = base.features[id];
    const incoming = raw.features?.[id];
    const platformProvisioned =
      typeof incoming?.platformProvisioned === "boolean"
        ? incoming.platformProvisioned
        : baseFeature.platformProvisioned;
    const platformLocked =
      typeof incoming?.platformLocked === "boolean"
        ? incoming.platformLocked
        : baseFeature.platformLocked;

    let firmEnabledForTraders =
      typeof incoming?.firmEnabledForTraders === "boolean"
        ? incoming.firmEnabledForTraders
        : baseFeature.firmEnabledForTraders;

    if (!platformProvisioned) {
      firmEnabledForTraders = false;
    } else if (platformLocked) {
      firmEnabledForTraders = true;
    }

    features[id] = {
      featureId: id,
      platformProvisioned,
      platformLocked,
      lockReason: platformLocked
        ? incoming?.lockReason?.trim() ||
          baseFeature.lockReason ||
          (platformProvisioned
            ? "Locked active by Platform Admin policy."
            : "Disabled and locked by Platform Admin policy.")
        : undefined,
      firmEnabledForTraders,
    };
  }

  return {
    tenantId,
    platformTerminalEnabled,
    platformTier: raw.platformTier ?? base.platformTier,
    platformCloseOnlyLock,
    platformMaxOrderLots,
    platformMaxOpenPositions,
    platformNotes:
      typeof raw.platformNotes === "string" ? raw.platformNotes : base.platformNotes,
    features,
    firmTerminalEnabled,
    firmCloseOnlyMode,
    firmRequireStopLoss,
    firmMaxOrderLots,
    firmDefaultTimeframe,
    firmAnnouncementBanner:
      typeof raw.firmAnnouncementBanner === "string"
        ? raw.firmAnnouncementBanner
        : base.firmAnnouncementBanner,
    updatedAt: raw.updatedAt ?? base.updatedAt,
    updatedBy: raw.updatedBy ?? base.updatedBy,
  };
}

function clampPositiveNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Pure deterministic policy resolver enforced by Trader Portal and previewed by
 * Prop Firm Admin & Platform Super Admin.
 */
export function resolveEffectiveTerminalPolicy(
  config: TenantTerminalGovernanceConfig,
): EffectiveTerminalPolicy {
  const normalized = normalizeTenantTerminalConfig(config.tenantId, config);
  const terminalEnabled =
    normalized.platformTerminalEnabled && normalized.firmTerminalEnabled;

  const disabledReason: EffectiveTerminalPolicy["disabledReason"] = !normalized.platformTerminalEnabled
    ? "disabled_by_platform"
    : !normalized.firmTerminalEnabled
      ? "disabled_by_firm"
      : null;

  const closeOnlyMode =
    normalized.platformCloseOnlyLock || normalized.firmCloseOnlyMode;
  const closeOnlySource: EffectiveTerminalPolicy["closeOnlySource"] =
    normalized.platformCloseOnlyLock
      ? "platform"
      : normalized.firmCloseOnlyMode
        ? "firm"
        : null;

  const features = {} as Record<TerminalFeatureId, boolean>;
  let provisionedCount = 0;
  let firmEnabledCount = 0;
  let effectiveEnabledCount = 0;
  let lockedCount = 0;

  for (const id of TERMINAL_FEATURE_IDS) {
    const f = normalized.features[id];
    if (f.platformProvisioned) provisionedCount += 1;
    if (f.platformLocked) lockedCount += 1;

    const firmActive =
      f.platformProvisioned && (f.platformLocked ? true : f.firmEnabledForTraders);
    if (firmActive) firmEnabledCount += 1;

    const effective = terminalEnabled && firmActive;
    features[id] = effective;
    if (effective) effectiveEnabledCount += 1;
  }

  return {
    tenantId: normalized.tenantId,
    terminalEnabled,
    disabledReason,
    closeOnlyMode,
    closeOnlySource,
    requireStopLoss: normalized.firmRequireStopLoss,
    maxOrderLots: Math.min(normalized.platformMaxOrderLots, normalized.firmMaxOrderLots),
    maxOpenPositions: normalized.platformMaxOpenPositions,
    defaultTimeframe: normalized.firmDefaultTimeframe,
    announcementBanner: normalized.firmAnnouncementBanner?.trim() || null,
    platformTier: normalized.platformTier,
    features,
    provisionedCount,
    firmEnabledCount,
    effectiveEnabledCount,
    lockedCount,
  };
}

/* -------------------------------------------------------------------------- */
/* Reactive Storage & Cross-Tab / Cross-App Synchronization                    */
/* -------------------------------------------------------------------------- */

let memoryConfigs: Record<string, TenantTerminalGovernanceConfig> = {};
let memoryRequests: TerminalFeatureAccessRequest[] | null = null;
let governanceVersion = 0;
const listeners = new Set<() => void>();
let storageListenerAttached = false;

function hasWindow(): boolean {
  return typeof window !== "undefined";
}

function hasLocalStorage(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}

let isEmittingLocal = false;

function notifyListeners(): void {
  governanceVersion += 1;
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}

function emitChange(): void {
  notifyListeners();
  if (hasWindow()) {
    try {
      isEmittingLocal = true;
      window.dispatchEvent(new CustomEvent(TERMINAL_GOVERNANCE_EVENT));
    } catch {
      // ignore
    } finally {
      isEmittingLocal = false;
    }
  }
}

function ensureStorageListener(): void {
  if (!hasWindow() || storageListenerAttached) return;
  storageListenerAttached = true;
  window.addEventListener("storage", (ev: StorageEvent) => {
    if (
      ev.key === TERMINAL_GOVERNANCE_STORAGE_KEY ||
      ev.key === TERMINAL_REQUESTS_STORAGE_KEY ||
      ev.key === null
    ) {
      notifyListeners();
    }
  });
  window.addEventListener(TERMINAL_GOVERNANCE_EVENT, () => {
    if (isEmittingLocal) return;
    notifyListeners();
  });
}

function readStoredConfigsMap(): Record<string, TenantTerminalGovernanceConfig> {
  if (!hasLocalStorage()) {
    return memoryConfigs;
  }
  try {
    const raw = window.localStorage.getItem(TERMINAL_GOVERNANCE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<
      string,
      Partial<TenantTerminalGovernanceConfig>
    >;
    const normalized: Record<string, TenantTerminalGovernanceConfig> = {};
    for (const [tid, cfg] of Object.entries(parsed)) {
      normalized[tid] = normalizeTenantTerminalConfig(tid, cfg);
    }
    return normalized;
  } catch {
    return {};
  }
}

function writeStoredConfigsMap(
  map: Record<string, TenantTerminalGovernanceConfig>,
): void {
  memoryConfigs = map;
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(
        TERMINAL_GOVERNANCE_STORAGE_KEY,
        JSON.stringify(map),
      );
    } catch {
      // ignore quota errors
    }
  }
  emitChange();
}

export function subscribeTerminalGovernance(callback: () => void): () => void {
  ensureStorageListener();
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function getTerminalGovernanceVersion(): number {
  return governanceVersion;
}

export function readTenantTerminalConfig(
  tenantId: string,
): TenantTerminalGovernanceConfig {
  const stored = readStoredConfigsMap();
  if (stored[tenantId]) {
    return normalizeTenantTerminalConfig(tenantId, stored[tenantId]);
  }
  return buildDefaultTenantTerminalConfig(tenantId);
}

export function getAllTenantTerminalConfigs(
  tenantIds?: string[],
): TenantTerminalGovernanceConfig[] {
  const stored = readStoredConfigsMap();
  const ids = new Set<string>([
    ...Object.keys(TENANT_TERMINAL_SEEDS),
    ...Object.keys(stored),
    ...(tenantIds ?? []),
  ]);
  return Array.from(ids).map((tid) => readTenantTerminalConfig(tid));
}

export interface PlatformTerminalTenantPatch {
  platformTerminalEnabled?: boolean;
  platformTier?: TerminalTierId;
  platformCloseOnlyLock?: boolean;
  platformMaxOrderLots?: number;
  platformMaxOpenPositions?: number;
  platformNotes?: string;
  /** Optional partial updates to specific features */
  featureUpdates?: Partial<
    Record<
      TerminalFeatureId,
      Partial<
        Pick<
          TenantTerminalFeatureState,
          "platformProvisioned" | "platformLocked" | "lockReason" | "firmEnabledForTraders"
        >
      >
    >
  >;
}

/**
 * Tier 1 — Platform Super Admin updates a tenant's Web Terminal entitlement,
 * feature provisioning, locks, or risk ceilings.
 */
export function updatePlatformTerminalTenantConfig(
  tenantId: string,
  patch: PlatformTerminalTenantPatch,
  actor = "Platform Super Admin",
): TenantTerminalGovernanceConfig {
  const current = readTenantTerminalConfig(tenantId);
  const nextFeatures = { ...current.features };

  if (patch.featureUpdates) {
    for (const [key, fPatch] of Object.entries(patch.featureUpdates)) {
      const fid = key as TerminalFeatureId;
      if (!nextFeatures[fid] || !fPatch) continue;
      const prev = nextFeatures[fid];
      const nextProvisioned =
        typeof fPatch.platformProvisioned === "boolean"
          ? fPatch.platformProvisioned
          : prev.platformProvisioned;
      const nextLocked =
        typeof fPatch.platformLocked === "boolean"
          ? fPatch.platformLocked
          : prev.platformLocked;

      let nextFirmEnabled =
        typeof fPatch.firmEnabledForTraders === "boolean"
          ? fPatch.firmEnabledForTraders
          : prev.firmEnabledForTraders;

      // Invariant: de-provisioning clears firm toggle; newly provisioning defaults to ON
      if (!nextProvisioned) {
        nextFirmEnabled = false;
      } else if (!prev.platformProvisioned && typeof fPatch.firmEnabledForTraders !== "boolean") {
        nextFirmEnabled = true;
      }
      if (nextProvisioned && nextLocked) {
        nextFirmEnabled = true;
      }

      nextFeatures[fid] = {
        featureId: fid,
        platformProvisioned: nextProvisioned,
        platformLocked: nextLocked,
        lockReason: nextLocked
          ? fPatch.lockReason?.trim() ||
            prev.lockReason ||
            (nextProvisioned
              ? "Locked active by Platform Admin policy."
              : "Disabled and locked by Platform Compliance.")
          : undefined,
        firmEnabledForTraders: nextFirmEnabled,
      };
    }
  }

  const nextPlatformEnabled =
    typeof patch.platformTerminalEnabled === "boolean"
      ? patch.platformTerminalEnabled
      : current.platformTerminalEnabled;

  // When Platform turns terminal ON for a firm that was previously OFF, turn firm toggle ON by default
  // unless they were already enabled; when Platform turns it OFF, firm cannot stay active.
  let nextFirmTerminalEnabled = current.firmTerminalEnabled;
  if (!nextPlatformEnabled) {
    nextFirmTerminalEnabled = false;
  } else if (!current.platformTerminalEnabled && nextPlatformEnabled) {
    nextFirmTerminalEnabled = true;
  }

  const nextPlatformMaxLots =
    typeof patch.platformMaxOrderLots === "number"
      ? clampPositiveNumber(patch.platformMaxOrderLots, current.platformMaxOrderLots, 0.01, 500)
      : current.platformMaxOrderLots;

  const updated = normalizeTenantTerminalConfig(tenantId, {
    ...current,
    platformTerminalEnabled: nextPlatformEnabled,
    platformTier: patch.platformTier ?? current.platformTier,
    platformCloseOnlyLock:
      typeof patch.platformCloseOnlyLock === "boolean"
        ? patch.platformCloseOnlyLock
        : current.platformCloseOnlyLock,
    platformMaxOrderLots: nextPlatformMaxLots,
    platformMaxOpenPositions:
      typeof patch.platformMaxOpenPositions === "number"
        ? Math.round(
            clampPositiveNumber(
              patch.platformMaxOpenPositions,
              current.platformMaxOpenPositions,
              1,
              200,
            ),
          )
        : current.platformMaxOpenPositions,
    platformNotes:
      typeof patch.platformNotes === "string"
        ? patch.platformNotes
        : current.platformNotes,
    firmTerminalEnabled: nextFirmTerminalEnabled,
    firmMaxOrderLots: Math.min(nextPlatformMaxLots, current.firmMaxOrderLots),
    features: nextFeatures,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  });

  const stored = readStoredConfigsMap();
  writeStoredConfigsMap({ ...stored, [tenantId]: updated });
  return updated;
}

/**
 * Tier 1 — Platform Super Admin applies a curated terminal tier preset to a firm.
 */
export function applyPlatformTerminalPreset(
  tenantId: string,
  presetId: string,
  actor = "Platform Super Admin",
): TenantTerminalGovernanceConfig {
  const preset = TERMINAL_PRESETS.find((p) => p.id === presetId);
  if (!preset) {
    return readTenantTerminalConfig(tenantId);
  }
  const current = readTenantTerminalConfig(tenantId);
  const features = buildFeatureMap({
    provisioned: preset.provisioned,
    firmEnabled: preset.firmDefaults,
    lockedOn: preset.lockedOn,
    lockedOff: preset.lockedOff,
  });

  const updated = normalizeTenantTerminalConfig(tenantId, {
    ...current,
    platformTerminalEnabled: true,
    platformTier: preset.tier,
    platformMaxOrderLots: preset.maxOrderLots,
    platformMaxOpenPositions: preset.maxOpenPositions,
    firmTerminalEnabled: true,
    firmMaxOrderLots: Math.min(preset.maxOrderLots, current.firmMaxOrderLots || preset.maxOrderLots),
    features,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  });

  const stored = readStoredConfigsMap();
  writeStoredConfigsMap({ ...stored, [tenantId]: updated });
  return updated;
}

/**
 * Tier 2 — Prop Firm Admin toggles a single terminal feature ON/OFF for traders.
 * Strictly blocked if the terminal is disabled at Platform level, if the feature
 * is not provisioned by Platform, or if the feature is locked by Platform policy.
 */
export function toggleFirmTerminalFeature(
  tenantId: string,
  featureId: TerminalFeatureId,
  enabled: boolean,
  actor = "Prop Firm Admin",
): FirmTerminalMutationResult {
  const current = readTenantTerminalConfig(tenantId);
  if (!current.platformTerminalEnabled) {
    return {
      ok: false,
      reason:
        "Web Trading Terminal is not enabled for your firm by Platform Super Admin.",
      config: current,
    };
  }

  const feature = current.features[featureId];
  if (!feature.platformProvisioned) {
    return {
      ok: false,
      reason:
        "This feature has not been provisioned by Platform Super Admin. Submit an access request to unlock it.",
      config: current,
    };
  }

  if (feature.platformLocked) {
    return {
      ok: false,
      reason:
        feature.lockReason ||
        "This feature is locked by Platform Super Admin policy and cannot be toggled.",
      config: current,
    };
  }

  const updated = normalizeTenantTerminalConfig(tenantId, {
    ...current,
    features: {
      ...current.features,
      [featureId]: {
        ...feature,
        firmEnabledForTraders: enabled,
      },
    },
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  });

  const stored = readStoredConfigsMap();
  writeStoredConfigsMap({ ...stored, [tenantId]: updated });
  return { ok: true, config: updated };
}

export interface FirmTerminalSettingsPatch {
  firmTerminalEnabled?: boolean;
  firmCloseOnlyMode?: boolean;
  firmRequireStopLoss?: boolean;
  firmMaxOrderLots?: number;
  firmDefaultTimeframe?: TerminalTimeframeOption;
  firmAnnouncementBanner?: string;
}

/**
 * Tier 2 — Prop Firm Admin updates firm-level Web Terminal controls & guardrails.
 */
export function updateFirmTerminalSettings(
  tenantId: string,
  patch: FirmTerminalSettingsPatch,
  actor = "Prop Firm Admin",
): FirmTerminalMutationResult {
  const current = readTenantTerminalConfig(tenantId);

  if (patch.firmTerminalEnabled === true && !current.platformTerminalEnabled) {
    return {
      ok: false,
      reason:
        "Platform Super Admin has disabled the Web Trading Terminal for this firm.",
      config: current,
    };
  }

  const nextFirmLots =
    typeof patch.firmMaxOrderLots === "number"
      ? clampPositiveNumber(
          patch.firmMaxOrderLots,
          current.firmMaxOrderLots,
          0.01,
          current.platformMaxOrderLots,
        )
      : current.firmMaxOrderLots;

  const updated = normalizeTenantTerminalConfig(tenantId, {
    ...current,
    firmTerminalEnabled:
      typeof patch.firmTerminalEnabled === "boolean"
        ? patch.firmTerminalEnabled
        : current.firmTerminalEnabled,
    firmCloseOnlyMode:
      typeof patch.firmCloseOnlyMode === "boolean"
        ? patch.firmCloseOnlyMode
        : current.firmCloseOnlyMode,
    firmRequireStopLoss:
      typeof patch.firmRequireStopLoss === "boolean"
        ? patch.firmRequireStopLoss
        : current.firmRequireStopLoss,
    firmMaxOrderLots: nextFirmLots,
    firmDefaultTimeframe:
      patch.firmDefaultTimeframe ?? current.firmDefaultTimeframe,
    firmAnnouncementBanner:
      typeof patch.firmAnnouncementBanner === "string"
        ? patch.firmAnnouncementBanner
        : current.firmAnnouncementBanner,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  });

  const stored = readStoredConfigsMap();
  writeStoredConfigsMap({ ...stored, [tenantId]: updated });
  return { ok: true, config: updated };
}

/**
 * Tier 2 — Bulk toggle all unlocked platform-provisioned features for a firm.
 */
export function setAllFirmUnlockedTerminalFeatures(
  tenantId: string,
  enabled: boolean,
  actor = "Prop Firm Admin",
): FirmTerminalMutationResult {
  const current = readTenantTerminalConfig(tenantId);
  if (!current.platformTerminalEnabled) {
    return {
      ok: false,
      reason:
        "Web Trading Terminal is not enabled for your firm by Platform Super Admin.",
      config: current,
    };
  }
  const nextFeatures = { ...current.features };
  for (const id of TERMINAL_FEATURE_IDS) {
    const f = nextFeatures[id];
    if (f.platformProvisioned && !f.platformLocked) {
      nextFeatures[id] = { ...f, firmEnabledForTraders: enabled };
    }
  }
  const updated = normalizeTenantTerminalConfig(tenantId, {
    ...current,
    features: nextFeatures,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  });
  const stored = readStoredConfigsMap();
  writeStoredConfigsMap({ ...stored, [tenantId]: updated });
  return { ok: true, config: updated };
}

/* -------------------------------------------------------------------------- */
/* Feature & Activation Access Requests (Prop Firm -> Platform Super Admin)    */
/* -------------------------------------------------------------------------- */

function readStoredRequests(): TerminalFeatureAccessRequest[] {
  if (!hasLocalStorage()) {
    return memoryRequests ?? DEFAULT_TERMINAL_ACCESS_REQUESTS.map((r) => ({ ...r }));
  }
  try {
    const raw = window.localStorage.getItem(TERMINAL_REQUESTS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_TERMINAL_ACCESS_REQUESTS.map((r) => ({ ...r }));
    }
    const parsed = JSON.parse(raw) as TerminalFeatureAccessRequest[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return DEFAULT_TERMINAL_ACCESS_REQUESTS.map((r) => ({ ...r }));
  }
}

function writeStoredRequests(items: TerminalFeatureAccessRequest[]): void {
  memoryRequests = items;
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(
        TERMINAL_REQUESTS_STORAGE_KEY,
        JSON.stringify(items),
      );
    } catch {
      // ignore
    }
  }
  emitChange();
}

export function readTerminalFeatureRequests(
  tenantId?: string,
): TerminalFeatureAccessRequest[] {
  const all = readStoredRequests();
  return tenantId ? all.filter((r) => r.tenantId === tenantId) : all;
}

export function submitTerminalFeatureRequest(input: {
  tenantId: string;
  tenantName: string;
  target: TerminalRequestTarget;
  requestedBy: string;
  justification: string;
}): TerminalFeatureAccessRequest {
  const existing = readStoredRequests();
  const created: TerminalFeatureAccessRequest = {
    id: `treq-${Date.now().toString(36)}`,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    target: input.target,
    requestedBy: input.requestedBy,
    justification: input.justification.trim() || "Requested by Prop Firm Admin.",
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  writeStoredRequests([created, ...existing]);
  return created;
}

/**
 * Tier 1 — Platform Super Admin approves or declines a firm's request.
 * Approving automatically enables the terminal (for activation requests) or
 * provisions & enables the requested feature for that firm.
 */
export function decideTerminalFeatureRequest(
  requestId: string,
  decision: "approved" | "declined",
  decidedBy: string,
  decisionNote?: string,
): TerminalFeatureAccessRequest | null {
  const existing = readStoredRequests();
  const target = existing.find((r) => r.id === requestId);
  if (!target) return null;

  const updatedReq: TerminalFeatureAccessRequest = {
    ...target,
    status: decision,
    decidedAt: new Date().toISOString(),
    decidedBy,
    decisionNote: decisionNote?.trim() || undefined,
  };

  const nextList = existing.map((r) => (r.id === requestId ? updatedReq : r));
  writeStoredRequests(nextList);

  if (decision === "approved") {
    if (target.target === "__terminal_activation__") {
      applyPlatformTerminalPreset(target.tenantId, "pro", decidedBy);
    } else {
      updatePlatformTerminalTenantConfig(
        target.tenantId,
        {
          platformTerminalEnabled: true,
          featureUpdates: {
            [target.target]: {
              platformProvisioned: true,
              platformLocked: false,
              firmEnabledForTraders: true,
            },
          },
        },
        decidedBy,
      );
    }
  }

  return updatedReq;
}

export function resetTerminalGovernanceStore(): void {
  memoryConfigs = {};
  memoryRequests = null;
  if (hasLocalStorage()) {
    try {
      window.localStorage.removeItem(TERMINAL_GOVERNANCE_STORAGE_KEY);
      window.localStorage.removeItem(TERMINAL_REQUESTS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  emitChange();
}
