export type MarketAssetClass =
  | "FX"
  | "Metals"
  | "Indices"
  | "Energies"
  | "Futures"
  | "Equities"
  | "Options"
  | "Crypto";

export interface TerminalQueryPrefill {
  symbol: string;
  side: "BUY" | "SELL";
  lots: string | null;
  slPips: number | null;
}

export function parseTerminalQueryParams(
  params: { get(key: string): string | null },
  availableSymbols: string[],
  fallbackSymbol = "EURUSD",
): TerminalQueryPrefill {
  const rawSymbol = (params.get("symbol") ?? "").trim().toUpperCase();
  const symbol = availableSymbols.includes(rawSymbol)
    ? rawSymbol
    : availableSymbols[0] ?? fallbackSymbol;

  const rawSide = (params.get("side") ?? "").trim().toUpperCase();
  const side: "BUY" | "SELL" = rawSide === "SELL" ? "SELL" : "BUY";

  const rawLots = params.get("lots");
  let lots: string | null = null;
  if (rawLots !== null && rawLots.trim() !== "") {
    const parsedLots = Number(rawLots);
    if (Number.isFinite(parsedLots) && parsedLots > 0) {
      const clamped = Math.max(0.01, Math.min(50, parsedLots));
      lots = clamped.toFixed(2);
    }
  }

  const rawSlPips = params.get("slPips");
  let slPips: number | null = null;
  if (rawSlPips !== null && rawSlPips.trim() !== "") {
    const parsedPips = Number(rawSlPips);
    if (Number.isFinite(parsedPips) && parsedPips >= 1) {
      slPips = Math.min(500, Math.round(parsedPips));
    }
  }

  return { symbol, side, lots, slPips };
}

const FUTURES_ROOT_SET = new Set([
  "ES",
  "NQ",
  "MES",
  "MNQ",
  "YM",
  "MYM",
  "RTY",
  "ZB",
  "ZN",
  "ZF",
  "CL",
  "MCL",
  "GC",
  "MGC",
  "SI",
]);

const EQUITY_TICKER_SET = new Set([
  "AAPL",
  "NVDA",
  "MSFT",
  "TSLA",
  "SPY",
  "QQQ",
  "AMD",
  "META",
  "AMZN",
  "GOOGL",
  "IWM",
]);

export function classifyMarketAsset(symbol: string): MarketAssetClass {
  const upper = symbol.trim().toUpperCase();
  if (
    /\s+\d+(?:\.\d+)?[CP]$/.test(upper) ||
    /^[A-Z]{1,6}\d{6}[CP]\d{8}$/.test(upper)
  ) {
    return "Options";
  }
  if (upper.startsWith("XAU") || upper.startsWith("XAG")) return "Metals";
  if (
    upper.includes("USOIL") ||
    upper.includes("UKOIL") ||
    upper.includes("WTI") ||
    upper.includes("BRENT") ||
    upper === "XTIUSD" ||
    upper === "XBRUSD" ||
    upper === "NGAS" ||
    upper === "NG"
  ) {
    return "Energies";
  }
  if (
    upper.includes("NAS") ||
    upper.includes("US30") ||
    upper.includes("SPX") ||
    upper.includes("DAX")
  ) {
    return "Indices";
  }
  if (upper.includes("BTC") || upper.includes("ETH") || upper.includes("SOL")) {
    return "Crypto";
  }
  const futuresRoot = upper.replace(/[FGHJKMNQUVXZ]\d{1,2}$/, "");
  if (FUTURES_ROOT_SET.has(upper) || (futuresRoot !== upper && FUTURES_ROOT_SET.has(futuresRoot))) {
    return "Futures";
  }
  if (EQUITY_TICKER_SET.has(upper)) {
    return "Equities";
  }
  return "FX";
}

export function filterMarketQuotes<
  T extends { symbol: string; session: string },
>(
  quotes: readonly T[],
  assetClass: "ALL" | MarketAssetClass,
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  return quotes.filter((item) => {
    if (assetClass !== "ALL" && classifyMarketAsset(item.symbol) !== assetClass) {
      return false;
    }
    if (q) {
      const hay = `${item.symbol} ${item.session} ${classifyMarketAsset(item.symbol)}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export type AccountStatusFilter = "all" | "funded" | "evaluation" | "breached";

export function filterAccountsByStatus<
  T extends {
    id: string;
    label: string;
    programName: string;
    platform: string;
    phase: string;
    status: string;
  },
>(accounts: readonly T[], filter: AccountStatusFilter, query: string): T[] {
  const q = query.trim().toLowerCase();
  return accounts.filter((acc) => {
    if (filter === "funded" && acc.phase !== "funded") return false;
    if (
      filter === "evaluation" &&
      acc.phase !== "phase_1" &&
      acc.phase !== "phase_2"
    ) {
      return false;
    }
    if (filter === "breached" && acc.status !== "breached" && acc.phase !== "breached") {
      return false;
    }
    if (q) {
      const hay = `${acc.id} ${acc.label} ${acc.programName} ${acc.platform}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export interface FilteredTradeSummary {
  count: number;
  wins: number;
  losses: number;
  winRatePct: number;
  netPnlUsd: number;
  avgR: number;
}

export function summarizeFilteredTrades<
  T extends { netPnl: number; rMultiple?: number },
>(trades: readonly T[]): FilteredTradeSummary {
  if (trades.length === 0) {
    return {
      count: 0,
      wins: 0,
      losses: 0,
      winRatePct: 0,
      netPnlUsd: 0,
      avgR: 0,
    };
  }
  let wins = 0;
  let losses = 0;
  let netPnlUsd = 0;
  let rSum = 0;
  let rCount = 0;
  for (const t of trades) {
    if (t.netPnl >= 0) wins += 1;
    else losses += 1;
    netPnlUsd += t.netPnl;
    if (typeof t.rMultiple === "number" && Number.isFinite(t.rMultiple)) {
      rSum += t.rMultiple;
      rCount += 1;
    }
  }
  return {
    count: trades.length,
    wins,
    losses,
    winRatePct: Math.round((wins / trades.length) * 100),
    netPnlUsd: Number(netPnlUsd.toFixed(2)),
    avgR: rCount > 0 ? Number((rSum / rCount).toFixed(2)) : 0,
  };
}

export type NotificationFilter = "all" | "unread" | "risk" | "payout" | "account" | "news";

export function filterNotifications<
  T extends { category: string; read: boolean; title: string; body: string },
>(items: readonly T[], filter: NotificationFilter, query = ""): T[] {
  const q = query.trim().toLowerCase();
  return items.filter((n) => {
    if (filter === "unread" && n.read) return false;
    if (
      filter !== "all" &&
      filter !== "unread" &&
      n.category !== filter
    ) {
      return false;
    }
    if (q && !`${n.title} ${n.body} ${n.category}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
}

export function filterDocuments<
  T extends { kind: string; title: string; subtitle: string; refCode: string },
>(docs: readonly T[], kindFilter: string, query: string): T[] {
  const q = query.trim().toLowerCase();
  return docs.filter((d) => {
    if (kindFilter !== "all" && d.kind !== kindFilter) return false;
    if (
      q &&
      !`${d.title} ${d.subtitle} ${d.refCode} ${d.kind}`.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
}

export function resolveLatestTradeMonth(
  trades: readonly { closedAt: string }[],
  fallbackYear = 2026,
  fallbackMonthZeroIndexed = 10,
): { year: number; month: number; latestDayKey: string | null } {
  let latestIso: string | null = null;
  for (const t of trades) {
    if (!t.closedAt || t.closedAt.length < 10) continue;
    const dayKey = t.closedAt.slice(0, 10);
    if (!latestIso || dayKey > latestIso) {
      latestIso = dayKey;
    }
  }
  if (!latestIso) {
    return {
      year: fallbackYear,
      month: fallbackMonthZeroIndexed,
      latestDayKey: null,
    };
  }
  const [yStr, mStr] = latestIso.split("-");
  const year = Number(yStr);
  const month = Number(mStr) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 0 || month > 11) {
    return {
      year: fallbackYear,
      month: fallbackMonthZeroIndexed,
      latestDayKey: null,
    };
  }
  return { year, month, latestDayKey: latestIso };
}

export interface DashboardNextStepInput {
  accountId: string;
  phase: "phase_1" | "phase_2" | "funded" | "competition" | "provisioning" | "breached" | "locked";
  status: string;
  profitTargetUsd: number;
  remainingProfitUsd: number;
  tradingDaysRemaining: number;
  promotionEligible: boolean;
  withdrawableNetUsd: number;
  payoutBlockers: readonly string[];
  competitionRank?: number | null;
  prizeSpotsPaid?: number | null;
}

export interface DashboardNextStepSummary {
  tone: "positive" | "info" | "warning" | "danger";
  label: string;
  detail: string;
  actionLabel: string;
  actionHref: string;
}

function fmtCurrency(amount: number): string {
  return `$${Math.max(0, amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function buildDashboardNextStepSummary(
  input: DashboardNextStepInput,
): DashboardNextStepSummary {
  if (input.status === "breached" || input.phase === "breached") {
    return {
      tone: "danger",
      label: "Trading paused",
      detail: `Review what triggered the breach on ${input.accountId} or start a new challenge.`,
      actionLabel: "Review incident",
      actionHref: "/account-breach",
    };
  }

  if (input.phase === "provisioning") {
    return {
      tone: "info",
      label: "Account setup in progress",
      detail: "Your trading credentials are being prepared. Check back shortly.",
      actionLabel: "View credentials",
      actionHref: "/trading-credentials",
    };
  }

  if (input.phase === "locked") {
    return {
      tone: "warning",
      label: "Account locked",
      detail: "Trading is currently restricted on this account. Contact support if you need help.",
      actionLabel: "Contact support",
      actionHref: "/support",
    };
  }

  if (input.phase === "competition") {
    const rank = input.competitionRank ?? null;
    const spots = input.prizeSpotsPaid ?? 25;
    const detail =
      rank !== null
        ? rank <= spots
          ? `You are ranked #${rank} — inside the top ${spots} paid spots.`
          : `You are ranked #${rank}. Reach the top ${spots} to qualify for a prize.`
        : "Check live tournament standings and rules.";
    return {
      tone: rank !== null && rank <= spots ? "positive" : "info",
      label: "Tournament active",
      detail,
      actionLabel: "View standings",
      actionHref: "/competitions",
    };
  }

  if (input.phase === "funded") {
    if (input.payoutBlockers.length === 0 && input.withdrawableNetUsd > 0) {
      return {
        tone: "positive",
        label: "Ready for payout",
        detail: `${fmtCurrency(input.withdrawableNetUsd)} estimated take-home is unlocked and all checks pass.`,
        actionLabel: "Request payout",
        actionHref: `/payout-request?account=${encodeURIComponent(input.accountId)}`,
      };
    }
    const count = input.payoutBlockers.length;
    const topBlocker = input.payoutBlockers[0];
    return {
      tone: "info",
      label: count === 1 ? "1 step before payout" : `${count} steps before payout`,
      detail: topBlocker
        ? `Next requirement: ${topBlocker}.`
        : "Build positive realized profit above your starting balance to withdraw.",
      actionLabel: "Check eligibility",
      actionHref: "/payout-eligibility",
    };
  }

  if (input.promotionEligible) {
    return {
      tone: "positive",
      label: "Goal reached",
      detail: `You met all objectives on ${input.accountId}. Upgrade to the next stage now.`,
      actionLabel: "View upgrade",
      actionHref: "/objectives",
    };
  }

  const remainingParts: string[] = [];
  if (input.remainingProfitUsd > 0) {
    remainingParts.push(`${fmtCurrency(input.remainingProfitUsd)} more profit`);
  }
  if (input.tradingDaysRemaining > 0) {
    remainingParts.push(
      `${input.tradingDaysRemaining} more trading ${input.tradingDaysRemaining === 1 ? "day" : "days"}`,
    );
  }
  return {
    tone: "info",
    label: input.phase === "phase_2" ? "Phase 2 in progress" : "Phase 1 in progress",
    detail:
      remainingParts.length > 0
        ? `Need ${remainingParts.join(" and ")} to pass (target ${fmtCurrency(input.profitTargetUsd)}).`
        : "All targets are nearly met. Review objectives for any remaining rule checks.",
    actionLabel: "View objectives",
    actionHref: "/objectives",
  };
}

