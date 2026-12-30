/**
 * Pure domain logic for the Manual Trading Account Provisioning Studio
 * (`?view=trading-add-account`).
 *
 * Zero React, DOM, or runtime store imports so it stays directly testable
 * via `bun test`.
 *
 * Encodes real-world prop-firm manual account creation workflows:
 * - Existing trader lookup vs inline new-trader onboarding
 * - Account origin / business rationale taxonomy (OTC Paid, VIP Comp,
 *   Giveaway/Contest, Free Retry, Broker Migration, Influencer, Staff Test)
 * - Archetype-aware broker servers, manager groups, and challenge presets
 * - Compliance & risk guardrails (tenant blacklist + global sanctions,
 *   suspended trader, duplicate login, $400K capital allocation cap,
 *   direct-to-funded without KYC, degraded server capacity)
 * - Deterministic credential generation & plain-text handoff receipt builder
 */

export type TraderSelectionMode = "existing" | "new";

export type AccountOrigin =
  | "paid-otc"
  | "comp-vip"
  | "giveaway-contest"
  | "free-retry"
  | "broker-migration"
  | "influencer-partner"
  | "staff-test";

export type ChallengeModelType = "1-step" | "2-step" | "3-step" | "instant";

export type AccountPhaseOption = "phase-1" | "phase-2" | "funded";

export type DrawdownModelOption = "static" | "eod_trailing" | "intraday_trailing";

export type ExecutionBookMode =
  | "B-Book (Simulated)"
  | "A-Book (STP Live)"
  | "Hybrid Threshold";

export type ProvisioningMode = "auto-provision" | "link-existing";

export type BillingReconciliationMode =
  | "create-manual-order"
  | "link-existing-order"
  | "no-billing-comp";

export type KycGateOption =
  | "pre-verified"
  | "pending-verification"
  | "kyc-before-payout"
  | "exempt-internal";

export const MAX_CAPITAL_ALLOCATION_USD = 400_000;

export const ACCOUNT_ORIGIN_META: Record<
  AccountOrigin,
  {
    label: string;
    description: string;
    defaultBillingMode: BillingReconciliationMode;
    accountLabel: string;
  }
> = {
  "paid-otc": {
    label: "Paid — Wire / OTC",
    description: "Settled outside automated checkout via bank wire, crypto OTC, or invoice.",
    defaultBillingMode: "create-manual-order",
    accountLabel: "Paid",
  },
  "comp-vip": {
    label: "VIP / Executive Comp",
    description: "Complimentary evaluation or funded account approved by leadership.",
    defaultBillingMode: "no-billing-comp",
    accountLabel: "VIP Comp",
  },
  "giveaway-contest": {
    label: "Giveaway / Contest Prize",
    description: "Promotional prize issued to a competition or social giveaway winner.",
    defaultBillingMode: "no-billing-comp",
    accountLabel: "Giveaway",
  },
  "free-retry": {
    label: "Free Retry / Courtesy Reset",
    description: "Policy retry or support goodwill reset tied to a prior purchase.",
    defaultBillingMode: "link-existing-order",
    accountLabel: "Retry",
  },
  "broker-migration": {
    label: "Broker Migration",
    description: "Account transferred from legacy MT4/MT5/DXTrade server or bridge.",
    defaultBillingMode: "no-billing-comp",
    accountLabel: "Migrated",
  },
  "influencer-partner": {
    label: "Influencer / Affiliate Partner",
    description: "Evaluation issued to a marketing partner or media desk for review.",
    defaultBillingMode: "no-billing-comp",
    accountLabel: "Partner",
  },
  "staff-test": {
    label: "Internal QA / Test",
    description: "Non-billable sandbox/smoke-test login for ops or risk verification.",
    defaultBillingMode: "no-billing-comp",
    accountLabel: "Internal QA",
  },
};

export interface BrokerServerOption {
  id: string;
  name: string;
  platform: string;
  region: string;
  status: "online" | "degraded";
  latencyMs: number;
  accountsUsed: number;
  maxAccounts: number;
  defaultGroup: string;
}

export interface ProgramPreset {
  id: string;
  name: string;
  description: string;
  source: "builtin" | "published-template";
  modelType: ChallengeModelType;
  defaultPhase: AccountPhaseOption;
  initialBalance: number;
  profitTargetPct: number;
  dailyDrawdownPct: number;
  maxDrawdownPct: number;
  drawdownModel: DrawdownModelOption;
  minTradingDays: number;
  leverage: string;
  traderSplitPct: number;
  payoutFrequency: string;
  allowWeekendHolding: boolean;
  allowNewsTrading: boolean;
  allowEaCopy: boolean;
  swapFree: boolean;
  defaultFeeUsd: number;
}

/** Structural subset of ChallengeTemplateRecord so this module stays pure. */
export interface PublishedTemplateLike {
  id: string;
  name: string;
  description: string;
  type: ChallengeModelType;
  drawdownModel: DrawdownModelOption;
  sizes: Array<{ id: string; size: number; price: number; split: number }>;
  phases: Array<{
    id: string;
    label: string;
    target: number;
    daily: number;
    overall: number;
    minDays: number;
    timeLimited: boolean;
  }>;
  fundedStage: {
    profitSplitPct: number;
    payoutFrequency: string;
    leverage: string;
    allowWeekendHolding: boolean;
    allowNewsTrading: boolean;
    allowEaCopy: boolean;
  };
}

export interface ManualAccountDraft {
  traderMode: TraderSelectionMode;
  selectedTraderId: string;
  newTraderName: string;
  newTraderEmail: string;
  newTraderCountry: string;

  origin: AccountOrigin;
  ticketRef: string;
  rationale: string;

  selectedPresetId: string;
  challengeName: string;
  modelType: ChallengeModelType;
  phase: AccountPhaseOption;
  initialBalance: number;
  profitTargetPct: number;
  dailyDrawdownPct: number;
  maxDrawdownPct: number;
  drawdownModel: DrawdownModelOption;
  minTradingDays: number;
  consistencyRulePct: number;
  maxLotSize: number;
  leverage: string;

  allowWeekendHolding: boolean;
  allowNewsTrading: boolean;
  allowEaCopy: boolean;
  swapFree: boolean;
  selectedAddOnIds: string[];

  provisioningMode: ProvisioningMode;
  existingLogin: string;
  brokerPlatform: string;
  brokerServer: string;
  managerGroup: string;
  executionBook: ExecutionBookMode;
  accountCurrency: string;

  traderSplitPct: number;
  payoutFrequency: string;
  firstPayoutDelayDays: number;
  startDate: string;
  expiryDate: string;

  billingMode: BillingReconciliationMode;
  feeUsd: number;
  billingMethod: "Bank Wire" | "Crypto" | "Card" | "Apple Pay";
  paymentReference: string;
  linkedOrderId: string;

  kycGate: KycGateOption;
  docType: string;
  docFileName: string | null;

  sendWelcomeEmail: boolean;
  forcePasswordChange: boolean;
  generateInvestorPassword: boolean;

  acknowledgeAllocationOverride: boolean;
  acknowledgeFundedKycOverride: boolean;
}

export interface ProvisioningGuardrail {
  code:
    | "blacklist-match"
    | "trader-suspended"
    | "duplicate-login"
    | "allocation-cap"
    | "funded-without-kyc"
    | "server-degraded-or-near-cap"
    | "zero-fee-paid-origin";
  severity: "blocker" | "warning" | "info";
  title: string;
  detail: string;
  requiresAck?: "allocation" | "funded-kyc";
}

export interface ProvisionedCredentials {
  login: string;
  server: string;
  managerGroup: string;
  masterPassword: string;
  investorPassword: string | null;
  bridgeDispatchId: string;
  generatedAt: string;
}

export interface GuardrailContext {
  blacklistResult: {
    matched: boolean;
    source?: "tenant-blacklist" | "global-sanctions";
    matchType?: string;
    reason?: string;
  };
  existingTraderStatus?: string;
  existingTraderKycVerified?: boolean;
  existingActiveAllocationUsd: number;
  existingLogins: readonly string[];
  selectedServer?: BrokerServerOption;
  maxAllocationCapUsd?: number;
}

export interface StepValidationContext extends GuardrailContext {
  existingEmails: readonly string[];
}

export interface HandoffRecordLike {
  account: {
    id: string;
    traderName: string;
    login: string;
    balance: number;
    currency: string;
    phase: string;
    leverage: string;
  };
  traderEmail: string;
  brokerPlatform: string;
  brokerServer: string;
  managerGroup: string;
  executionBook: string;
  origin: AccountOrigin;
  challengeName: string;
  profitTargetPct: number;
  dailyDrawdownPct: number;
  maxDrawdownPct: number;
  traderSplitPct: number;
  payoutFrequency: string;
  linkedOrderId: string | null;
  credentials: ProvisionedCredentials;
  createdBy: string;
  createdAt: string;
}

const ARCHETYPE_SERVERS: Record<string, BrokerServerOption[]> = {
  fx_cfd: [
    {
      id: "srv-mt5-ld4",
      name: "Terra-LD4-01",
      platform: "MT5",
      region: "London LD4",
      status: "online",
      latencyMs: 4,
      accountsUsed: 1842,
      maxAccounts: 2500,
      defaultGroup: "demo\\eval-2step-100k-raw",
    },
    {
      id: "srv-ct-ash",
      name: "cTrader-Ashburn-01",
      platform: "cTrader",
      region: "US-East (NY/Ashburn)",
      status: "online",
      latencyMs: 7,
      accountsUsed: 910,
      maxAccounts: 2000,
      defaultGroup: "ct-express-eval-50k",
    },
    {
      id: "srv-dx-eu",
      name: "DX-Cloud-EU",
      platform: "DXTrade",
      region: "Frankfurt FR2",
      status: "online",
      latencyMs: 11,
      accountsUsed: 1120,
      maxAccounts: 1500,
      defaultGroup: "dx-eval-standard-usd",
    },
    {
      id: "srv-mt4-ny4",
      name: "MT4-NY4-02",
      platform: "MT4",
      region: "New York NY4",
      status: "degraded",
      latencyMs: 38,
      accountsUsed: 1410,
      maxAccounts: 1500,
      defaultGroup: "demo\\mt4-eval-raw",
    },
    {
      id: "srv-tl-ld4",
      name: "TL-Prime-LD4",
      platform: "TradeLocker",
      region: "London LD4",
      status: "online",
      latencyMs: 6,
      accountsUsed: 420,
      maxAccounts: 1500,
      defaultGroup: "tl-standard-eval",
    },
  ],
  futures: [
    {
      id: "srv-rith-cme",
      name: "Rithmic-CME-01",
      platform: "Rithmic",
      region: "Chicago Aurora",
      status: "online",
      latencyMs: 3,
      accountsUsed: 680,
      maxAccounts: 1500,
      defaultGroup: "rithmic-eval-combine-50k",
    },
    {
      id: "srv-tv-chi",
      name: "Tradovate-CHI-02",
      platform: "Tradovate",
      region: "Chicago CME",
      status: "online",
      latencyMs: 5,
      accountsUsed: 540,
      maxAccounts: 1200,
      defaultGroup: "tv-express-funded-100k",
    },
  ],
  crypto: [
    {
      id: "srv-bybit-sg1",
      name: "Bybit-Inst-SG1",
      platform: "Bybit Institutional",
      region: "Singapore SG1",
      status: "online",
      latencyMs: 9,
      accountsUsed: 390,
      maxAccounts: 1000,
      defaultGroup: "crypto-perps-eval-usdt",
    },
    {
      id: "srv-dx-crypto",
      name: "DX-Crypto-EU",
      platform: "DXTrade",
      region: "Frankfurt FR2",
      status: "online",
      latencyMs: 14,
      accountsUsed: 275,
      maxAccounts: 1000,
      defaultGroup: "dx-crypto-funded-stp",
    },
  ],
  equities_options: [
    {
      id: "srv-das-ny4",
      name: "DAS-NY4-01",
      platform: "DAS Trader",
      region: "New York NY4",
      status: "online",
      latencyMs: 2,
      accountsUsed: 310,
      maxAccounts: 1000,
      defaultGroup: "das-equities-eval-regt",
    },
    {
      id: "srv-st-nj2",
      name: "Sterling-NJ2-01",
      platform: "Sterling Trader",
      region: "Secaucus NJ2",
      status: "online",
      latencyMs: 4,
      accountsUsed: 185,
      maxAccounts: 800,
      defaultGroup: "sterling-options-funded",
    },
  ],
};

export function getBrokerServersForArchetype(firmType?: string): BrokerServerOption[] {
  const key = firmType && ARCHETYPE_SERVERS[firmType] ? firmType : "fx_cfd";
  return ARCHETYPE_SERVERS[key]!;
}

export function getManagerGroupsForServer(
  platform: string,
  phase: AccountPhaseOption,
  swapFree: boolean,
): string[] {
  const prefix = phase === "funded" ? "real\\funded" : `demo\\eval-${phase}`;
  const slug = platform.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const groups = [
    phase === "funded"
      ? `${prefix}-${slug}-stp-lmax`
      : `${prefix}-${slug}-raw`,
    phase === "funded"
      ? `${prefix}-${slug}-bbook-std`
      : `${prefix}-${slug}-std`,
    `${prefix}-${slug}-swing`,
  ];
  if (swapFree) {
    groups.unshift(`${prefix}-${slug}-swapfree-islamic`);
  }
  return groups;
}

export function buildProgramPresets(
  publishedTemplates: readonly PublishedTemplateLike[],
  firmType?: string,
): ProgramPreset[] {
  const fromPublished: ProgramPreset[] = publishedTemplates.map((tpl) => {
    const primarySize = tpl.sizes[0] ?? { id: "s0", size: 100000, price: 549, split: tpl.fundedStage.profitSplitPct };
    const primaryPhase = tpl.phases[0] ?? {
      id: "p0",
      label: "Phase 1",
      target: tpl.type === "instant" ? 0 : 8,
      daily: 5,
      overall: 10,
      minDays: 4,
      timeLimited: false,
    };
    return {
      id: `tpl-${tpl.id}`,
      name: tpl.name,
      description: tpl.description || "Published firm challenge template",
      source: "published-template",
      modelType: tpl.type,
      defaultPhase: tpl.type === "instant" ? "funded" : "phase-1",
      initialBalance: primarySize.size,
      profitTargetPct: primaryPhase.target,
      dailyDrawdownPct: primaryPhase.daily,
      maxDrawdownPct: primaryPhase.overall,
      drawdownModel: tpl.drawdownModel,
      minTradingDays: primaryPhase.minDays,
      leverage: tpl.fundedStage.leverage || "1:100",
      traderSplitPct: primarySize.split || tpl.fundedStage.profitSplitPct || 80,
      payoutFrequency: tpl.fundedStage.payoutFrequency || "Bi-Weekly",
      allowWeekendHolding: tpl.fundedStage.allowWeekendHolding,
      allowNewsTrading: tpl.fundedStage.allowNewsTrading,
      allowEaCopy: tpl.fundedStage.allowEaCopy,
      swapFree: false,
      defaultFeeUsd: primarySize.price,
    };
  });

  const builtins: ProgramPreset[] =
    firmType === "futures"
      ? [
          {
            id: "bi-fut-50k",
            name: "50K Futures Combine",
            description: "CME intraday trailing evaluation for micro & mini contracts",
            source: "builtin",
            modelType: "1-step",
            defaultPhase: "phase-1",
            initialBalance: 50000,
            profitTargetPct: 6,
            dailyDrawdownPct: 2,
            maxDrawdownPct: 4,
            drawdownModel: "eod_trailing",
            minTradingDays: 5,
            leverage: "1:10",
            traderSplitPct: 90,
            payoutFrequency: "Bi-Weekly",
            allowWeekendHolding: false,
            allowNewsTrading: true,
            allowEaCopy: false,
            swapFree: false,
            defaultFeeUsd: 165,
          },
          {
            id: "bi-fut-100k",
            name: "100K Pro Funded Futures",
            description: "Direct funded futures account with EOD trailing floor",
            source: "builtin",
            modelType: "instant",
            defaultPhase: "funded",
            initialBalance: 100000,
            profitTargetPct: 0,
            dailyDrawdownPct: 2.5,
            maxDrawdownPct: 3,
            drawdownModel: "eod_trailing",
            minTradingDays: 5,
            leverage: "1:10",
            traderSplitPct: 80,
            payoutFrequency: "Weekly",
            allowWeekendHolding: false,
            allowNewsTrading: true,
            allowEaCopy: false,
            swapFree: false,
            defaultFeeUsd: 399,
          },
        ]
      : [
          {
            id: "bi-2step-100k",
            name: "2-Phase $100K Standard",
            description: "Industry-standard 8%/5% evaluation with static drawdown",
            source: "builtin",
            modelType: "2-step",
            defaultPhase: "phase-1",
            initialBalance: 100000,
            profitTargetPct: 8,
            dailyDrawdownPct: 5,
            maxDrawdownPct: 10,
            drawdownModel: "static",
            minTradingDays: 4,
            leverage: "1:100",
            traderSplitPct: 80,
            payoutFrequency: "Bi-Weekly",
            allowWeekendHolding: true,
            allowNewsTrading: true,
            allowEaCopy: true,
            swapFree: false,
            defaultFeeUsd: 549,
          },
          {
            id: "bi-1step-50k",
            name: "1-Phase $50K Express",
            description: "Fast-track single evaluation with EOD trailing drawdown",
            source: "builtin",
            modelType: "1-step",
            defaultPhase: "phase-1",
            initialBalance: 50000,
            profitTargetPct: 10,
            dailyDrawdownPct: 4,
            maxDrawdownPct: 6,
            drawdownModel: "eod_trailing",
            minTradingDays: 3,
            leverage: "1:50",
            traderSplitPct: 85,
            payoutFrequency: "Weekly",
            allowWeekendHolding: false,
            allowNewsTrading: false,
            allowEaCopy: true,
            swapFree: true,
            defaultFeeUsd: 349,
          },
          {
            id: "bi-instant-25k",
            name: "Instant $25K Funded",
            description: "Skip evaluation and start directly on a live funded account",
            source: "builtin",
            modelType: "instant",
            defaultPhase: "funded",
            initialBalance: 25000,
            profitTargetPct: 0,
            dailyDrawdownPct: 3,
            maxDrawdownPct: 6,
            drawdownModel: "intraday_trailing",
            minTradingDays: 0,
            leverage: "1:30",
            traderSplitPct: 75,
            payoutFrequency: "Bi-Weekly",
            allowWeekendHolding: true,
            allowNewsTrading: true,
            allowEaCopy: false,
            swapFree: false,
            defaultFeeUsd: 449,
          },
        ];

  return [...fromPublished, ...builtins];
}

export function mapToCoreTradingPlatform(platform: string): "MT5" | "MT4" | "DXTrade" {
  const p = platform.toLowerCase();
  if (p.includes("mt4")) return "MT4";
  if (p.includes("dx") || p.includes("bybit") || p.includes("crypto")) return "DXTrade";
  return "MT5";
}

export function computeTraderActiveAllocation(
  traderId: string,
  accounts: readonly { traderId: string; status: string; balance: number }[],
): number {
  return accounts
    .filter(
      (a) =>
        a.traderId === traderId &&
        a.status !== "breached" &&
        a.status !== "blocked" &&
        a.status !== "failed",
    )
    .reduce((sum, a) => sum + a.balance, 0);
}

export function evaluateProvisioningGuardrails(
  draft: ManualAccountDraft,
  ctx: GuardrailContext,
): ProvisioningGuardrail[] {
  const guardrails: ProvisioningGuardrail[] = [];
  const cap = ctx.maxAllocationCapUsd ?? MAX_CAPITAL_ALLOCATION_USD;

  if (ctx.blacklistResult.matched) {
    guardrails.push({
      code: "blacklist-match",
      severity: "blocker",
      title:
        ctx.blacklistResult.source === "global-sanctions"
          ? "Global Sanctions / Restricted Jurisdiction"
          : "Tenant KYC Blacklist Match",
      detail:
        ctx.blacklistResult.reason ??
        `Blocked via ${ctx.blacklistResult.matchType ?? "compliance rule"}. Account provisioning is prohibited.`,
    });
  }

  if (draft.traderMode === "existing" && ctx.existingTraderStatus === "suspended") {
    guardrails.push({
      code: "trader-suspended",
      severity: "blocker",
      title: "Trader Profile Suspended",
      detail: "Reactivate this trader profile before provisioning a new trading account.",
    });
  }

  if (draft.provisioningMode === "link-existing" && draft.existingLogin.trim()) {
    const normalized = draft.existingLogin.trim().toLowerCase();
    if (ctx.existingLogins.some((l) => l.toLowerCase() === normalized)) {
      guardrails.push({
        code: "duplicate-login",
        severity: "blocker",
        title: "Duplicate Broker Login",
        detail: `Login "${draft.existingLogin.trim()}" is already linked to an active account in this tenant.`,
      });
    }
  }

  const projected = ctx.existingActiveAllocationUsd + draft.initialBalance;
  if (projected > cap) {
    guardrails.push({
      code: "allocation-cap",
      severity: "warning",
      title: "Max Capital Allocation Cap Exceeded",
      detail: `Projected active allocation ($${projected.toLocaleString()}) exceeds the $${cap.toLocaleString()} firm limit.`,
      requiresAck: "allocation",
    });
  }

  const isKycVerified =
    draft.kycGate === "pre-verified" ||
    (draft.traderMode === "existing" && Boolean(ctx.existingTraderKycVerified));
  if (draft.phase === "funded" && !isKycVerified && draft.kycGate !== "exempt-internal") {
    guardrails.push({
      code: "funded-without-kyc",
      severity: "warning",
      title: "Direct-to-Funded Without Verified KYC",
      detail: "Funded accounts typically require completed KYC verification prior to live credential release.",
      requiresAck: "funded-kyc",
    });
  }

  if (ctx.selectedServer) {
    const utilPct =
      ctx.selectedServer.maxAccounts > 0
        ? (ctx.selectedServer.accountsUsed / ctx.selectedServer.maxAccounts) * 100
        : 0;
    if (ctx.selectedServer.status === "degraded" || utilPct >= 90) {
      guardrails.push({
        code: "server-degraded-or-near-cap",
        severity: "warning",
        title:
          ctx.selectedServer.status === "degraded"
            ? `Server Degraded (${ctx.selectedServer.latencyMs}ms)`
            : `Server Near Capacity (${Math.round(utilPct)}%)`,
        detail: `${ctx.selectedServer.name} reports elevated latency or low free manager slots (${ctx.selectedServer.accountsUsed}/${ctx.selectedServer.maxAccounts}).`,
      });
    }
  }

  if (
    draft.origin === "paid-otc" &&
    draft.billingMode === "create-manual-order" &&
    draft.feeUsd <= 0
  ) {
    guardrails.push({
      code: "zero-fee-paid-origin",
      severity: "warning",
      title: "Zero Fee on Paid OTC Order",
      detail: "Origin is set to Paid (Wire / OTC), but the fee amount is $0.00.",
    });
  }

  return guardrails;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateManualAccountStep(
  step: number,
  draft: ManualAccountDraft,
  ctx: StepValidationContext,
): string[] {
  const errors: string[] = [];

  if (step === 0 || step === 4) {
    if (draft.traderMode === "existing") {
      if (!draft.selectedTraderId.trim()) {
        errors.push("Select an existing trader or switch to Onboard New Trader.");
      }
    } else {
      if (draft.newTraderName.trim().length < 2) {
        errors.push("Enter the new trader's full name (at least 2 characters).");
      }
      if (!EMAIL_RE.test(draft.newTraderEmail.trim())) {
        errors.push("Enter a valid email address for the new trader.");
      } else if (
        ctx.existingEmails.some(
          (e) => e.toLowerCase() === draft.newTraderEmail.trim().toLowerCase(),
        )
      ) {
        errors.push("A trader with this email already exists. Select them under Existing Trader.");
      }
      if (draft.newTraderCountry.trim().length < 2) {
        errors.push("Select the trader's country of residence.");
      }
    }
    if (draft.rationale.trim().length < 5) {
      errors.push("Provide an internal audit rationale (at least 5 characters).");
    }
  }

  if (step === 1 || step === 4) {
    if (!Number.isFinite(draft.initialBalance) || draft.initialBalance < 5000 || draft.initialBalance > 1_000_000) {
      errors.push("Initial balance must be between $5,000 and $1,000,000.");
    }
    if (draft.dailyDrawdownPct <= 0 || draft.dailyDrawdownPct > 25) {
      errors.push("Daily drawdown must be between 0.5% and 25%.");
    }
    if (draft.maxDrawdownPct <= 0 || draft.maxDrawdownPct > 50) {
      errors.push("Max drawdown must be between 1% and 50%.");
    }
    if (draft.maxDrawdownPct < draft.dailyDrawdownPct) {
      errors.push("Max drawdown cannot be lower than daily drawdown.");
    }
    if (draft.phase !== "funded" && (draft.profitTargetPct < 0 || draft.profitTargetPct > 50)) {
      errors.push("Profit target must be between 0% and 50%.");
    }
  }

  if (step === 2 || step === 4) {
    if (draft.provisioningMode === "link-existing" && draft.existingLogin.trim().length < 4) {
      errors.push("Enter the existing broker login to link (min 4 characters).");
    }
    if (!draft.brokerServer.trim() || !draft.managerGroup.trim()) {
      errors.push("Select both a broker server and a manager group.");
    }
    if (draft.traderSplitPct < 50 || draft.traderSplitPct > 95) {
      errors.push("Trader profit split must be between 50% and 95%.");
    }
    if (draft.billingMode === "create-manual-order" && draft.paymentReference.trim().length < 4) {
      errors.push("Enter a wire/crypto/payment reference ID to create a linked order (min 4 chars).");
    }
    if (draft.billingMode === "link-existing-order" && !draft.linkedOrderId.trim()) {
      errors.push("Select an existing order ID or switch billing reconciliation mode.");
    }
  }

  if (step === 3 || step === 4) {
    const guardrails = evaluateProvisioningGuardrails(draft, ctx);
    for (const g of guardrails) {
      if (g.requiresAck === "allocation" && !draft.acknowledgeAllocationOverride) {
        errors.push("Confirm the capital allocation cap override acknowledgement before proceeding.");
      }
      if (g.requiresAck === "funded-kyc" && !draft.acknowledgeFundedKycOverride) {
        errors.push("Confirm the direct-to-funded without verified KYC override before proceeding.");
      }
    }
  }

  if (step === 4) {
    const guardrails = evaluateProvisioningGuardrails(draft, ctx);
    for (const g of guardrails) {
      if (g.severity === "blocker") {
        errors.push(`${g.title}: ${g.detail}`);
      }
    }
  }

  return errors;
}

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function buildDeterministicPassword(seed: string, prefix: string): string {
  const h = deterministicHash(seed).toString(36).toUpperCase().padStart(6, "X").slice(0, 6);
  const digits = String(deterministicHash(`${seed}:n`) % 89 + 10);
  return `${prefix}!${h}${digits}`;
}

export function generateProvisionedCredentials(input: {
  accountId: string;
  platform: string;
  server: string;
  managerGroup: string;
  existingLogin?: string;
  generateInvestorPassword: boolean;
  nowIso?: string;
}): ProvisionedCredentials {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const numericSuffix = 810000 + (deterministicHash(`${input.accountId}:${input.server}`) % 180000);
  const login = input.existingLogin?.trim()
    ? input.existingLogin.trim()
    : `${input.platform.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 4)}-${numericSuffix}`;

  return {
    login,
    server: input.server,
    managerGroup: input.managerGroup,
    masterPassword: buildDeterministicPassword(`${input.accountId}:master`, "Trd"),
    investorPassword: input.generateInvestorPassword
      ? buildDeterministicPassword(`${input.accountId}:inv`, "Inv")
      : null,
    bridgeDispatchId: `BRG-${deterministicHash(`${input.accountId}:brg`).toString(16).toUpperCase().slice(0, 8)}`,
    generatedAt: nowIso,
  };
}

export function buildCredentialsHandoffText(record: HandoffRecordLike): string {
  const lines = [
    "================================================================",
    "TRADING ACCOUNT CREDENTIALS & RISK PARAMETERS",
    "================================================================",
    `Trader:                 ${record.account.traderName} (${record.traderEmail})`,
    `Account ID:             ${record.account.id}`,
    `Origin:                 ${ACCOUNT_ORIGIN_META[record.origin].label}`,
    `Program:                ${record.challengeName} (${record.account.phase})`,
    `Linked Order:           ${record.linkedOrderId ?? "N/A (Non-billable / Comp)"}`,
    `Issued At:              ${record.createdAt}`,
    `Issued By:              ${record.createdBy}`,
    "",
    "1. BROKER ACCESS CREDENTIALS",
    `   Platform:            ${record.brokerPlatform}`,
    `   Server:              ${record.brokerServer}`,
    `   Manager Group:       ${record.managerGroup}`,
    `   Execution Book:      ${record.executionBook}`,
    `   Login ID:            ${record.credentials.login}`,
    `   Master Password:     ${record.credentials.masterPassword}`,
    `   Investor Password:   ${record.credentials.investorPassword ?? "Disabled"}`,
    `   Bridge Dispatch ID:  ${record.credentials.bridgeDispatchId}`,
    "",
    "2. ACCOUNT ECONOMICS & RISK GUARDRAILS",
    `   Initial Balance:     $${record.account.balance.toLocaleString()} ${record.account.currency}`,
    `   Leverage:            ${record.account.leverage}`,
    `   Profit Target:       ${record.profitTargetPct > 0 ? `${record.profitTargetPct}%` : "None (Funded)"}`,
    `   Daily Drawdown:      ${record.dailyDrawdownPct}%`,
    `   Max Drawdown:        ${record.maxDrawdownPct}%`,
    `   Profit Split:        ${record.traderSplitPct}% Trader / ${100 - record.traderSplitPct}% Firm`,
    `   Payout Frequency:    ${record.payoutFrequency}`,
    "",
    "Please change your master password upon first terminal sign-in.",
    "================================================================",
  ];
  return lines.join("\n");
}
