"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  ARENA_CHALLENGERS_DIRECTORY,
  calculatePositionRisk,
  computeCompetitionPercentile,
  computeDrawdownHeadroom,
  computePrizeCutoffGap,
  createBattleChallenge,
  evaluateConsistencyRule,
  evaluateNewsBlackout,
  evaluatePhasePromotion,
  getSymbolDecimals,
  getSymbolPipStep,
  resolvePartnerTier,
  resolveScalingMilestone,
  simulateChallengeTrajectory,
  summarizeTradePerformance,
  summarizeTradingPatterns,
  type BattleCompatibilityMode,
  type BattleDurationId,
  type CopilotModeId,
  type CopilotPlan,
  type CopilotPlanningContext,
} from "@pfaas/platform-core";
import type {
  AiCopilotSurfaceProps,
  CopilotBriefingView,
  CopilotContextSelector,
  CopilotExecutionOutcome,
  CopilotLiveSnapshot,
} from "@pfaas/ui/ai-copilot-surface";
import {
  CHALLENGE_CATALOG,
  ECONOMIC_CALENDAR_EVENTS,
  addJournalEntry,
  addTradingPlanRule,
  claimReferralCommission,
  claimScalingUpgrade,
  closeAllAccountPositions,
  completeChallengePurchase,
  createApiToken,
  createSupportTicket,
  getActiveAccount,
  joinCompetition,
  markAllNotificationsRead,
  movePositionToBreakeven,
  placeSimulatedOrder,
  promoteEvaluationAccount,
  requestTraderPayout,
  setActiveAccountId,
  useTraderStore,
  type JournalEntry,
  type TradingPlatformType,
  type TradingPlanRule,
} from "./trader-store";
import {
  TRADER_ARENA_TENANT_ID,
  TRADER_ARENA_TENANT_NAME,
  useTraderBattleArena,
} from "./battle-arena-hook";
import { useToast } from "@/hooks/use-toast";
import { classifyMarketAsset } from "./trader-flow-helpers";
import { formatCopilotCount, formatCopilotStatus } from "./ai-copilot-helpers";

function defaultStopLossPipsForSymbol(symbol: string): number {
  const assetClass = classifyMarketAsset(symbol);
  switch (assetClass) {
    case "Metals":
      return 50;
    case "Indices":
      return 80;
    case "Crypto":
      return 500;
    case "FX":
    default:
      return 25;
  }
}

function accountStatusDisplay(acc: { status: string; phase: string }): string {
  if (acc.status === "breached" || acc.phase === "breached") return "Breached";
  if (acc.status === "locked" || acc.phase === "locked") return "Locked";
  if (acc.status === "provisioning" || acc.phase === "provisioning") return "Provisioning";
  if (acc.phase === "funded") return "Funded Live";
  if (acc.phase === "competition") return "Competition";
  if (acc.phase === "phase_2") return "Phase 2";
  return "Phase 1";
}

function symbolExposedToCurrency(symbol: string, currency: string): boolean {
  const s = symbol.toUpperCase();
  const c = currency.toUpperCase();
  if (s.includes(c)) return true;
  if (
    c === "USD" &&
    (s === "NAS100" ||
      s === "US30" ||
      s === "SPX500" ||
      s.startsWith("XAU") ||
      s.startsWith("XAG") ||
      s.startsWith("BTC") ||
      s.startsWith("ETH"))
  ) {
    return true;
  }
  return false;
}

let traderDrawerOpen = false;
const traderDrawerListeners = new Set<() => void>();

export function setTraderCopilotOpen(next: boolean): void {
  traderDrawerOpen = next;
  for (const listener of traderDrawerListeners) listener();
}

export function useTraderCopilotOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(
    (cb) => {
      traderDrawerListeners.add(cb);
      return () => traderDrawerListeners.delete(cb);
    },
    () => traderDrawerOpen,
    () => false,
  );
  return [open, setTraderCopilotOpen];
}

function accountTierLabel(acc: { startingBalance: number; phase: string }): string {
  const k = Math.round(acc.startingBalance / 1000);
  if (acc.phase === "funded") return `$${k}K Funded Live`;
  if (acc.phase === "phase_2") return `$${k}K Phase 2`;
  return `$${k}K Phase 1`;
}

export function useTraderCopilotSurfaceProps(): Omit<
  AiCopilotSurfaceProps,
  "compact" | "onCloseAfterNavigate"
> {
  const router = useRouter();
  const store = useTraderStore();
  const activeAccount = getActiveAccount(store);
  const arena = useTraderBattleArena(TRADER_ARENA_TENANT_ID);
  const { toast } = useToast();

  const [selectedSymbol, setSelectedSymbol] = useState<string>("XAUUSD");
  const [selectedTimeframe, setSelectedTimeframe] = useState<string>("15M");

  const selectedQuote = useMemo(
    () => store.quotes.find((q) => q.symbol === selectedSymbol) ?? store.quotes[0],
    [store.quotes, selectedSymbol],
  );

  const openPositionsOnActive = useMemo(
    () => store.positions.filter((p) => p.accountId === activeAccount.id).length,
    [store.positions, activeAccount.id],
  );

  const activeDrawdown = useMemo(
    () =>
      computeDrawdownHeadroom({
        startingBalance: activeAccount.startingBalance,
        balance: activeAccount.balance,
        equity: activeAccount.equity,
        dailyStartEquity: activeAccount.dailyStartEquity,
        maxDailyLossPct: activeAccount.maxDailyLossPct,
        maxDrawdownPct: activeAccount.maxDrawdownPct,
        profitTargetPct: activeAccount.profitTargetPct,
        trailingDrawdown: activeAccount.trailingDrawdown,
        highWaterMarkEquity: activeAccount.highWaterMarkEquity,
      }),
    [activeAccount],
  );

  const planningContext: CopilotPlanningContext = useMemo(
    () => ({
      activeAccountId: activeAccount.id,
      tenantId: TRADER_ARENA_TENANT_ID,
      tenantName: TRADER_ARENA_TENANT_NAME,
      defaultSymbol: selectedSymbol,
      selectedTimeframe,
    }),
    [activeAccount.id, selectedSymbol, selectedTimeframe],
  );

  const onExecutePlan = useCallback(
    (
      plan: CopilotPlan,
      vals: Record<string, string | number | boolean>,
    ): CopilotExecutionOutcome => {
      switch (plan.intentId) {
        case "trader_market_analysis": {
          const symbol = String(vals.symbol ?? selectedSymbol).toUpperCase();
          const tf = String(vals.timeframe ?? selectedTimeframe).toUpperCase();
          const riskPct = Math.max(0.25, Number(vals.riskPct) || 1);
          const defaultSlPips = defaultStopLossPipsForSymbol(symbol);
          const quote = store.quotes.find((q) => q.symbol === symbol) ?? store.quotes[0];
          const news = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
          const risk = calculatePositionRisk({
            accountBalance: activeAccount.balance,
            riskPct,
            stopLossPips: defaultSlPips,
            pipValuePerLot: quote?.pipValuePerLot ?? 10,
            contractSizeUsd: quote?.contractSizeUsd ?? 100_000,
            leverage: activeAccount.leverage,
            dailyRemainingUsd: activeDrawdown.dailyBufferUsd,
            maxDrawdownRemainingUsd: activeDrawdown.maxBufferUsd,
          });
          const bias =
            (quote?.changePct ?? 0) >= 0 ? "Constructive / Bullish Bid" : "Intraday Pullback / Defensive";
          return {
            ok: true,
            headline: `${symbol} · ${tf} Analysis (${bias})`,
            detail: `${quote?.session ?? "London/NY"} session · Spread ${quote?.spreadPips ?? 1.8} pips. ${news.restrictedActive && news.activeEvent ? `Blackout warning: ${news.activeEvent.currency} ${news.activeEvent.title} in ${news.activeEvent.minutesUntil}m.` : "No immediate blackout restriction."} At ${riskPct}% risk (${defaultSlPips}-pip ${classifyMarketAsset(symbol)} SL), normalized size = ${risk.recommendedLots} lots.`,
            metrics: [
              { label: "Bid / Ask", value: `${quote?.bid ?? "—"} / ${quote?.ask ?? "—"}` },
              { label: "Spread", value: `${quote?.spreadPips ?? 0} pips` },
              { label: `${riskPct}% Size (${defaultSlPips}p)`, value: `${risk.recommendedLots} lots` },
              { label: "2R Target", value: `+$${risk.tp2ProfitUsd.toLocaleString()}` },
            ],
            sourcesChecked: [
              `${symbol} Live Broker Feed`,
              `Account ${activeAccount.id} Risk Limits`,
              "Economic Calendar Blackout Rules",
            ],
            destinationLabel: "Open Web Terminal",
            destinationTarget: `/web-terminal?symbol=${encodeURIComponent(symbol)}`,
          };
        }

        case "trader_economic_calendar_brief": {
          const currency = String(vals.currency ?? "ALL").toUpperCase();
          const highOnly = Boolean(vals.highImpactOnly);
          const matching = ECONOMIC_CALENDAR_EVENTS.filter((ev) => {
            if (highOnly && ev.impact !== "high") return false;
            if (currency !== "ALL" && ev.currency !== currency) return false;
            return true;
          });
          const blackout = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
          const nextEv = matching[0];
          return {
            ok: true,
            headline: nextEv
              ? `${matching.length} scheduled ${matching.length === 1 ? "release" : "releases"} · Next: ${nextEv.currency} ${nextEv.title}`
              : `No matching ${currency} macro releases found`,
            detail: blackout.restrictedActive && blackout.activeEvent
              ? `Active blackout alert: ${blackout.activeEvent.currency} ${blackout.activeEvent.title} releases in ${blackout.activeEvent.minutesUntil} min (no new executions allowed within ±5m).`
              : nextEv
                ? `${nextEv.timeLabel} · Forecast ${nextEv.forecast ?? "Not listed"} vs Prev ${nextEv.previous ?? "Not listed"}. ${nextEv.propFirmRuleNote}`
                : "Schedule clear for the selected filters.",
            metrics: [
              { label: "Matching Events", value: String(matching.length) },
              { label: "Blackout Window", value: blackout.restrictedActive ? "ACTIVE (±5m)" : "Clear" },
              { label: "Next Release", value: nextEv ? `${nextEv.minutesUntil}m` : "None" },
              { label: "Currency Filter", value: currency },
            ],
            sourcesChecked: [
              "Published Global Economic Schedule",
              "Prop Firm Funded Blackout Policy",
            ],
            destinationLabel: "Open Economic Calendar",
            destinationTarget: "/economic-calendar",
          };
        }
        case "trader_calculate_lot_size": {
          const symbol = String(vals.symbol ?? selectedSymbol).toUpperCase();
          const riskPct = Math.max(0.1, Number(vals.riskPct) || 1);
          const stopLossPips = Math.max(2, Number(vals.stopLossPips) || 35);
          const quote =
            store.quotes.find((q) => q.symbol === symbol) ?? store.quotes[0];
          const dd = computeDrawdownHeadroom({
            startingBalance: activeAccount.startingBalance,
            balance: activeAccount.balance,
            equity: activeAccount.equity,
            dailyStartEquity: activeAccount.dailyStartEquity,
            maxDailyLossPct: activeAccount.maxDailyLossPct,
            maxDrawdownPct: activeAccount.maxDrawdownPct,
            profitTargetPct: activeAccount.profitTargetPct,
            trailingDrawdown: activeAccount.trailingDrawdown,
            highWaterMarkEquity: activeAccount.highWaterMarkEquity,
          });
          const risk = calculatePositionRisk({
            accountBalance: activeAccount.balance,
            riskPct,
            stopLossPips,
            pipValuePerLot: quote?.pipValuePerLot ?? 10,
            contractSizeUsd: quote?.contractSizeUsd ?? 100_000,
            leverage: activeAccount.leverage,
            dailyRemainingUsd: dd.dailyBufferUsd,
            maxDrawdownRemainingUsd: dd.maxBufferUsd,
          });

          return {
            ok: true,
            headline: `Recommended ${risk.recommendedLots} lots on ${symbol} ($${risk.riskAmountUsd.toLocaleString()} risk)`,
            detail: `${risk.warningText ?? `Safe relative to $${dd.dailyBufferUsd.toLocaleString()} daily headroom.`} 2R target = +$${risk.tp2ProfitUsd.toLocaleString()}.`,
            metrics: [
              { label: "Lot Size", value: `${risk.recommendedLots} lots` },
              { label: "Dollar Risk", value: `$${risk.riskAmountUsd.toLocaleString()}` },
              { label: "Est. Margin", value: `$${risk.estimatedMarginUsd.toLocaleString()}` },
              { label: "2R Target", value: `+$${risk.tp2ProfitUsd.toLocaleString()}` },
            ],
            destinationLabel: "Open Risk Calculator",
            destinationTarget: "/risk-calculator",
          };
        }

        case "trader_create_battle_duel": {
          const requestedMode = String(
            vals.compatibilityMode ?? "cross_challenge",
          ) as BattleCompatibilityMode;
          const compatibilityMode: BattleCompatibilityMode =
            requestedMode === "cross_challenge" && !arena.policy.crossChallengeEnabled
              ? "same_challenge"
              : requestedMode;
          const stakeUsd = Math.max(10, Number(vals.stakeUsd) || 100);
          const rawDuration = String(vals.durationId ?? "72h");
          const durationId: BattleDurationId =
            rawDuration === "1h" || rawDuration === "24h"
              ? "24h_blitz"
              : rawDuration === "7d"
                ? "7d_championship"
                : "3d_sprint";
          const opponentId = String(vals.opponentId ?? "open");
          const opponent =
            opponentId !== "open"
              ? ARENA_CHALLENGERS_DIRECTORY.find((c) => c.traderId === opponentId)
              : undefined;

          const title = opponent
            ? `${activeAccount.id} vs ${opponent.name} (${compatibilityMode === "cross_challenge" ? "Cross" : "Same"} Duel)`
            : `$${stakeUsd} ${compatibilityMode === "cross_challenge" ? "Cross-Challenge Open" : "Same-Challenge Mirror"} Duel`;

          const res = createBattleChallenge({
            tenantId: TRADER_ARENA_TENANT_ID,
            tenantName: TRADER_ARENA_TENANT_NAME,
            title,
            compatibilityMode,
            durationId,
            stakeMode: "cash_escrow",
            scoringMetric: arena.tenantConfig.defaultScoringMetric,
            entryFeeUsd: Math.min(stakeUsd, arena.policy.effectiveMaxEntryFeeUsd),
            directTargetTraderId: opponent?.traderId,
            challenger: {
              traderId: store.profile.traderId,
              traderName: store.profile.fullName,
              handle: `@${store.profile.fullName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12) || "trader"}`,
              eloRating: 1620,
              accountId: activeAccount.id,
              challengeTierLabel: accountTierLabel(activeAccount),
              accountSizeUsd: activeAccount.startingBalance,
              accountPhase:
                activeAccount.phase === "phase_2" || activeAccount.phase === "funded"
                  ? activeAccount.phase
                  : "phase_1",
            },
          });

          if (!res.ok || !res.match) {
            return {
              ok: false,
              headline: "Could not publish Battle Arena duel",
              detail: res.message ?? "Check Battle Arena status or max stake ceiling.",
              destinationLabel: "Open Battle Arena",
              destinationTarget: "/battle-arena",
            };
          }

          toast({
            title: "Battle duel published",
            description: `${res.match.title} ($${res.match.entryFeeUsd} entry) is live in Battle Arena.`,
          });

          return {
            ok: true,
            headline: `Published "${res.match.title}" in Battle Arena`,
            detail:
              requestedMode === "cross_challenge" && compatibilityMode === "same_challenge"
                ? `Published as Same-Challenge Mirror because Cross-Challenge is not enabled on this firm. Escrow of $${res.match.entryFeeUsd} locked.`
                : `${opponent ? `Direct invite sent to ${opponent.name}. ` : ""}Escrow $${res.match.entryFeeUsd} locked · ${durationId} battle window.`,
            metrics: [
              { label: "Match ID", value: res.match.id },
              {
                label: "Mode",
                value:
                  compatibilityMode === "cross_challenge"
                    ? "Cross-Challenge"
                    : "Same-Challenge",
              },
              { label: "Entry Escrow", value: `$${res.match.entryFeeUsd}` },
            ],
            destinationLabel: "Open Battle Arena",
            destinationTarget: "/battle-arena",
          };
        }

        case "trader_request_payout": {
          const amountUsd = Math.max(50, Number(vals.amountUsd) || 1500);
          const autoSwitchFunded = Boolean(vals.autoSwitchFunded);
          const targetAcc = autoSwitchFunded
            ? store.accounts.find((a) => a.phase === "funded") ?? activeAccount
            : activeAccount;
          const method =
            store.withdrawalMethods.find((m) => m.isDefault) ??
            store.withdrawalMethods[0];

          if (!method) {
            return {
              ok: false,
              headline: "No withdrawal method on file",
              detail: "Add or select a payout destination in Withdrawal Methods first.",
              destinationLabel: "Open Withdrawal Methods",
              destinationTarget: "/withdrawal-methods",
            };
          }

          const res = requestTraderPayout({
            accountId: targetAcc.id,
            grossAmountUsd: amountUsd,
            methodId: method.id,
          });

          if (!res.ok) {
            return {
              ok: false,
              headline: "Payout check blocked submission",
              detail: res.message,
              metrics: [
                { label: "Account", value: targetAcc.id },
                { label: "KYC Status", value: formatCopilotStatus(store.kyc.status) },
                {
                  label: "Open Positions",
                  value: String(
                    store.positions.filter((p) => p.accountId === targetAcc.id).length,
                  ),
                },
              ],
              destinationLabel: "Open Payout Request",
              destinationTarget: "/payout-request",
            };
          }

          toast({
            title: `Payout ${res.payout.id} submitted`,
            description: `$${res.payout.netPayoutUsd.toLocaleString()} net queued to ${res.payout.methodLabel}.`,
          });

          return {
            ok: true,
            headline: `Submitted Payout ${res.payout.id} ($${res.payout.netPayoutUsd.toLocaleString()} net)`,
            detail: `Withdrew $${amountUsd.toLocaleString()} gross at ${res.payout.traderSharePct}% split via ${res.payout.methodLabel} on ${targetAcc.id}.`,
            metrics: [
              { label: "Payout ID", value: res.payout.id },
              { label: "Net Payout", value: `$${res.payout.netPayoutUsd.toLocaleString()}` },
              { label: "Destination", value: res.payout.methodLabel },
            ],
            destinationLabel: "Open Payout Request",
            destinationTarget: "/payout-request",
          };
        }

        case "trader_diagnose_drawdown": {
          if (activeAccount.status === "breached" || activeAccount.phase === "breached") {
            const forensics = activeAccount.breachForensics;
            return {
              ok: false,
              headline: `${activeAccount.id} BREACHED — ${forensics?.ruleName ?? "Drawdown Limit Exceeded"}`,
              detail: forensics
                ? `Breached at ${forensics.occurredAtUtc}: ${forensics.thresholdLabel} crossed (actual ${forensics.actualValueLabel}). Triggering ticket ${forensics.causingTrade.ticketId} (${forensics.causingTrade.symbol} ${forensics.causingTrade.side}, ${forensics.causingTrade.lots}L). ${forensics.causingTrade.executionNote}`
                : activeAccount.breachReason ?? "Drawdown guardrail violated. Review forensics, submit an outage dispute, or reset the account.",
              metrics: [
                { label: "Rule Violated", value: forensics?.ruleCode ?? "DRAWDOWN" },
                { label: "Breach Equity", value: `$${(forensics?.equityAtBreachUsd ?? activeAccount.equity).toLocaleString()}` },
                { label: "Causing Ticket", value: forensics?.causingTrade.ticketId ?? "Auto Guard" },
                { label: "Breach Delta", value: forensics ? `-$${Math.abs(forensics.breachDeltaUsd).toLocaleString()}` : "Terminated" },
              ],
              sourcesChecked: [
                `Account ${activeAccount.id} Breach Report`,
                "Risk Rule Audit Timeline",
              ],
              destinationLabel: "Open Breach Report",
              destinationTarget: "/account-breach",
            };
          }

          const dd = computeDrawdownHeadroom({
            startingBalance: activeAccount.startingBalance,
            balance: activeAccount.balance,
            equity: activeAccount.equity,
            dailyStartEquity: activeAccount.dailyStartEquity,
            maxDailyLossPct: activeAccount.maxDailyLossPct,
            maxDrawdownPct: activeAccount.maxDrawdownPct,
            profitTargetPct: activeAccount.profitTargetPct,
            trailingDrawdown: activeAccount.trailingDrawdown,
            highWaterMarkEquity: activeAccount.highWaterMarkEquity,
          });
          const promo = evaluatePhasePromotion({
            phase: activeAccount.phase,
            status: activeAccount.status,
            startingBalance: activeAccount.startingBalance,
            balance: activeAccount.balance,
            equity: activeAccount.equity,
            profitTargetPct: activeAccount.profitTargetPct,
            tradingDaysCompleted: activeAccount.tradingDaysCompleted,
            minTradingDays: activeAccount.minTradingDays,
            openPositionsCount: openPositionsOnActive,
          });

          return {
            ok: true,
            headline: `${activeAccount.id} Health: ${formatCopilotStatus(dd.overallStatus)} ($${dd.dailyBufferUsd.toLocaleString()} daily cushion)`,
            detail:
              activeAccount.phase === "funded"
                ? `Funded account · max drawdown buffer $${dd.maxBufferUsd.toLocaleString()}. Payout schedule: ${activeAccount.nextPayoutEligibleDate}.`
                : promo.eligible
                  ? `Eligible for phase promotion now! Daily buffer $${dd.dailyBufferUsd.toLocaleString()}, max buffer $${dd.maxBufferUsd.toLocaleString()}.`
                  : `${promo.reason} Remaining days: ${promo.daysRemaining}.`,
            metrics: [
              { label: "Daily Buffer", value: `$${dd.dailyBufferUsd.toLocaleString()}` },
              { label: "Max Drawdown Cushion", value: `$${dd.maxBufferUsd.toLocaleString()}` },
              { label: "Daily Used", value: `${dd.dailyUsedPct}%` },
              {
                label: activeAccount.phase === "funded" ? "Completed Payouts" : "Target Progress",
                value:
                  activeAccount.phase === "funded"
                    ? String(activeAccount.completedPayouts)
                    : `${dd.profitProgressPct}%`,
              },
            ],
            destinationLabel: "Open Objectives",
            destinationTarget: "/objectives",
          };
        }

        case "trader_stage_terminal_order": {
          const symbol = String(vals.symbol ?? selectedSymbol).toUpperCase();
          const side = (String(vals.side ?? "BUY").toUpperCase() === "SELL"
            ? "SELL"
            : "BUY") as "BUY" | "SELL";
          const lots = Math.max(0.01, Number(vals.lots) || 0.5);
          const stopLossPips = Math.max(5, Number(vals.stopLossPips) || defaultStopLossPipsForSymbol(symbol));
          const placeOrder = Boolean(vals.placeOrder);

          if (activeAccount.status === "breached" || activeAccount.phase === "breached") {
            return {
              ok: false,
              headline: `Order blocked — ${activeAccount.id} is Breached`,
              detail:
                activeAccount.breachReason ??
                "Trading is disabled on breached accounts. Switch to an active account or reset this evaluation first.",
              metrics: [
                { label: "Account", value: activeAccount.id },
                { label: "Status", value: "Breached" },
              ],
              destinationLabel: "Open Breach Report",
              destinationTarget: "/account-breach",
            };
          }

          const newsStatus = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
          const isFundedBlackoutHit =
            activeAccount.phase === "funded" &&
            newsStatus.restrictedActive &&
            newsStatus.activeEvent &&
            symbolExposedToCurrency(symbol, newsStatus.activeEvent.currency);

          const quote =
            store.quotes.find((q) => q.symbol === symbol) ?? store.quotes[0];
          const decimals = getSymbolDecimals(symbol);
          const pipStep = getSymbolPipStep(symbol);
          const entry = side === "BUY" ? (quote?.ask ?? 2650) : (quote?.bid ?? 2650);
          const slDist = stopLossPips * pipStep;
          const stopLoss = Number(
            (side === "BUY" ? entry - slDist : entry + slDist).toFixed(decimals),
          );
          const takeProfit = Number(
            (side === "BUY" ? entry + slDist * 2 : entry - slDist * 2).toFixed(decimals),
          );

          const terminalUrl = `/web-terminal?symbol=${encodeURIComponent(symbol)}&side=${side}&lots=${lots}`;

          if (placeOrder && isFundedBlackoutHit && newsStatus.activeEvent) {
            return {
              ok: false,
              headline: `Blocked by Funded News Blackout (±5 min)`,
              detail: `${newsStatus.activeEvent.currency} ${newsStatus.activeEvent.title} releases in ${newsStatus.activeEvent.minutesUntil}m. Funded account ${activeAccount.id} cannot open new ${symbol} executions inside the ±5 min blackout window.`,
              metrics: [
                { label: "Restricted Symbol", value: symbol },
                { label: "Event", value: `${newsStatus.activeEvent.currency} (${newsStatus.activeEvent.minutesUntil}m)` },
                { label: "Account Phase", value: "Funded Live" },
              ],
              destinationLabel: "Open Economic Calendar",
              destinationTarget: "/economic-calendar",
            };
          }

          if (!placeOrder) {
            return {
              ok: true,
              headline: `Staged ${side} ${lots} ${symbol} ticket (${stopLossPips} pip SL)`,
              detail: `${isFundedBlackoutHit && newsStatus.activeEvent ? `FUNDED BLACKOUT ACTIVE: ${newsStatus.activeEvent.currency} ${newsStatus.activeEvent.title} in ${newsStatus.activeEvent.minutesUntil}m — wait until window clears before submitting. ` : newsStatus.restrictedActive && newsStatus.activeEvent ? `Caution: ${newsStatus.activeEvent.currency} high-impact news window in ${newsStatus.activeEvent.minutesUntil}m. ` : "News window clear. "}Suggested SL ${stopLoss} / 2R TP ${takeProfit}.`,
              metrics: [
                { label: "Instrument", value: `${side} ${symbol}` },
                { label: "Lots", value: String(lots) },
                { label: "SL / TP (2R)", value: `${stopLoss} / ${takeProfit}` },
              ],
              destinationLabel: "Open Web Terminal",
              destinationTarget: terminalUrl,
            };
          }

          const res = placeSimulatedOrder({
            accountId: activeAccount.id,
            symbol,
            side,
            lots,
            orderKind: "MARKET",
            stopLoss,
            takeProfit,
          });

          if (!res.ok) {
            return {
              ok: false,
              headline: "Simulated order rejected",
              detail: res.message,
              destinationLabel: "Open Web Terminal",
              destinationTarget: terminalUrl,
            };
          }

          toast({
            title: `Position ${res.id} opened`,
            description: `${side} ${lots} lots ${symbol} @ ${entry} on ${activeAccount.id}.`,
          });

          return {
            ok: true,
            headline: `Executed ${side} ${lots} lots ${symbol} (${res.id})`,
            detail: `${newsStatus.restrictedActive ? "Heads up: executed inside active news caution window. " : ""}Entry ${entry} · SL ${stopLoss} · 2R TP ${takeProfit}.`,
            metrics: [
              { label: "Position ID", value: res.id },
              { label: "Entry Price", value: String(entry) },
              { label: "SL / TP", value: `${stopLoss} / ${takeProfit}` },
            ],
            destinationLabel: "Open Web Terminal",
            destinationTarget: terminalUrl,
          };
        }

        case "trader_switch_account": {
          const pref = String(vals.accountPreference ?? "funded");
          const candidates = store.accounts.filter((a) => a.phase === pref);
          const sorted = [...candidates].sort(
            (a, b) => b.startingBalance - a.startingBalance,
          );
          const match = sorted[0] ?? store.accounts[0];
          setActiveAccountId(match.id);
          toast({
            title: `Workspace switched to ${match.id}`,
            description: `${match.label} · Equity $${match.equity.toLocaleString()}`,
          });
          return {
            ok: true,
            headline: `Switched active workspace to ${match.id} (${match.label})`,
            detail: `Balance $${match.balance.toLocaleString()} · Equity $${match.equity.toLocaleString()} · Status ${match.status}.`,
            metrics: [
              { label: "Active ID", value: match.id },
              { label: "Phase", value: formatCopilotStatus(match.phase) },
              { label: "Live Equity", value: `$${match.equity.toLocaleString()}` },
            ],
            destinationLabel: "Open My Accounts",
            destinationTarget: "/my-accounts",
          };
        }

        case "trader_log_journal": {
          const symbol = String(vals.symbol ?? selectedSymbol).toUpperCase();
          const setup = String(vals.setup ?? "London Breakout").trim() || "Structured Setup";
          const emotion = String(
            vals.emotion ?? "Calm & Disciplined",
          ) as JournalEntry["emotion"];
          const lesson =
            String(vals.lesson ?? "").trim() ||
            "Executed plan at key level with pre-defined risk cap.";

          const created = addJournalEntry({
            accountId: activeAccount.id,
            title: `${symbol} · ${setup}`,
            symbol,
            setup,
            emotion,
            followedPlan: emotion === "Calm & Disciplined",
            rResult: 0,
            pnlUsd: 0,
            notes: lesson,
            lesson,
          });

          toast({
            title: "Journal entry saved",
            description: `${created.id}: ${created.title} (${created.emotion})`,
          });

          return {
            ok: true,
            headline: `Saved Trading Journal entry ${created.id}`,
            detail: `${created.title} tagged under ${created.emotion} on ${activeAccount.id}.`,
            metrics: [
              { label: "Entry ID", value: created.id },
              { label: "Instrument", value: created.symbol },
              { label: "Mindset", value: created.emotion },
            ],
            destinationLabel: "Open Trading Journal",
            destinationTarget: "/trading-journal",
          };
        }

        case "trader_create_support_ticket": {
          const subject =
            String(vals.subject ?? "").trim() || "Account support inquiry via Copilot";
          const category = String(vals.category ?? "Payouts") as
            | "Payouts"
            | "Trading Rules"
            | "Platform / Bridge"
            | "KYC & Billing";
          const priority = String(vals.priority ?? "high") as
            | "normal"
            | "high"
            | "urgent";
          const body =
            String(vals.body ?? "").trim() ||
            `Requesting assistance on account ${activeAccount.id}.`;

          const ticket = createSupportTicket({
            subject,
            category,
            priority,
            accountId: activeAccount.id,
            body,
          });

          toast({
            title: `Support ticket ${ticket.id} opened`,
            description: `${ticket.category} · ${formatCopilotStatus(ticket.priority)} priority`,
          });

          return {
            ok: true,
            headline: `Submitted Support Ticket ${ticket.id}`,
            detail: `Attached account ${activeAccount.id} to ${ticket.category} queue (${formatCopilotStatus(ticket.priority)} priority).`,
            metrics: [
              { label: "Ticket ID", value: ticket.id },
              { label: "Department", value: ticket.category },
              { label: "Priority", value: formatCopilotStatus(ticket.priority) },
            ],
            destinationLabel: "Open Support Tickets",
            destinationTarget: "/support",
          };
        }

        case "trader_manage_open_positions": {
          const action = String(vals.action ?? "preview");
          const includeAllAccounts = Boolean(vals.includeAllAccounts);
          const activePos = store.positions.filter((p) => p.accountId === activeAccount.id);
          const activePending = store.pendingOrders.filter((o) => o.accountId === activeAccount.id);
          const scopePositions = includeAllAccounts ? store.positions : activePos;
          const totalFloating = scopePositions.reduce((s, p) => s + p.unrealizedPnl, 0);

          if (action === "breakeven") {
            let movedCount = 0;
            for (const pos of activePos) {
              if (pos.unrealizedPnl > 0) {
                const updated = movePositionToBreakeven(pos.id);
                if (updated) movedCount += 1;
              }
            }
            toast({
              title:
                movedCount > 0
                  ? `Moved ${movedCount} ${movedCount === 1 ? "position" : "positions"} to breakeven`
                  : "No eligible winning positions",
              description:
                movedCount > 0
                  ? `Stop-losses shifted to entry price on ${activeAccount.id}.`
                  : `No floating winners found on ${activeAccount.id}.`,
            });
            return {
              ok: true,
              headline:
                movedCount > 0
                  ? `Moved ${formatCopilotCount(movedCount, "winning position")} to entry on ${activeAccount.id}`
                  : `Checked ${formatCopilotCount(activePos.length, "position")} on ${activeAccount.id} — no stops moved`,
              detail: `Active account floating P&L: ${totalFloating >= 0 ? "+" : ""}$${Math.round(totalFloating).toLocaleString()} · Pending orders: ${activePending.length}.`,
              metrics: [
                { label: "Active Positions", value: String(activePos.length) },
                { label: "Moved to Entry", value: String(movedCount) },
                { label: "Floating P&L", value: `${totalFloating >= 0 ? "+" : ""}$${Math.round(totalFloating).toLocaleString()}` },
                { label: "Working Orders", value: String(activePending.length) },
              ],
              destinationLabel: "Open Positions",
              destinationTarget: "/trading-positions",
            };
          }

          if (action === "close_all") {
            const closedCount = closeAllAccountPositions(activeAccount.id);
            toast({
              title: `Closed ${formatCopilotCount(closedCount, "position")} on ${activeAccount.id}`,
              description: `${activeAccount.id} now has 0 open exposure and is ready for payouts or news.`,
            });
            return {
              ok: true,
              headline: `Closed ${formatCopilotCount(closedCount, "open position")} on ${activeAccount.id}`,
              detail: `${activeAccount.id} is now flat with ${formatCopilotCount(activePending.length, "working pending order")} untouched.`,
              metrics: [
                { label: "Closed Now", value: String(closedCount) },
                { label: "Open Exposure", value: "0 lots" },
                { label: "Working Orders", value: String(activePending.length) },
              ],
              destinationLabel: "Open Positions",
              destinationTarget: "/trading-positions",
            };
          }

          return {
            ok: true,
            headline: `${formatCopilotCount(activePos.length, "open position")} on ${activeAccount.id} (${store.positions.length} total)`,
            detail: `Floating P&L (${includeAllAccounts ? "all accounts" : activeAccount.id}): ${totalFloating >= 0 ? "+" : ""}$${Math.round(totalFloating).toLocaleString()}. Working limit/stop orders: ${activePending.length}.`,
            metrics: [
              { label: "Active Open", value: String(activePos.length) },
              { label: "Portfolio Open", value: String(store.positions.length) },
              { label: "Floating P&L", value: `${totalFloating >= 0 ? "+" : ""}$${Math.round(totalFloating).toLocaleString()}` },
              { label: "Pending Orders", value: String(activePending.length) },
            ],
            destinationLabel: "Open Positions",
            destinationTarget: "/trading-positions",
          };
        }

        case "trader_performance_digest": {
          const scope = String(vals.accountScope ?? "active");
          const maxConsistencyPct = Math.max(20, Math.min(80, Number(vals.maxConsistencyPct) || 45));
          const activeTrades = store.closedTrades.filter((t) => t.accountId === activeAccount.id);
          const trades = scope === "active" && activeTrades.length > 0 ? activeTrades : store.closedTrades;
          const perf = summarizeTradePerformance(trades);
          const consistency = evaluateConsistencyRule(trades, maxConsistencyPct);
          const patterns = summarizeTradingPatterns(trades, store.journal);
          const bestSym = perf.bySymbol[0];

          return {
            ok: true,
            headline: `${perf.winRatePct}% Win Rate · Profit Factor ${perf.profitFactor} (${formatCopilotCount(perf.totalTrades, "closed trade")})`,
            detail: `Net P&L ${perf.netPnlUsd >= 0 ? "+" : ""}$${perf.netPnlUsd.toLocaleString()} · Consistency best-day share ${consistency.bestDaySharePct}% (${consistency.passesRule ? `passes ≤${maxConsistencyPct}%` : `exceeds ${maxConsistencyPct}%`}). ${patterns.topSetup ? `Core edge: ${patterns.topSetup.setupTag} (${patterns.topSetup.winRatePct}% win).` : ""}`,
            metrics: [
              { label: "Win Rate", value: `${perf.winRatePct}%` },
              { label: "Profit Factor", value: String(perf.profitFactor) },
              { label: "Top Symbol", value: bestSym ? `${bestSym.symbol} ($${bestSym.netPnl})` : "—" },
              { label: "Best Day Share", value: `${consistency.bestDaySharePct}%` },
            ],
            sourcesChecked: [
              `${scope === "active" ? activeAccount.id : "Portfolio"} Closed Trades (${perf.totalTrades})`,
              "Trading Journal Discipline Tags",
              `Consistency Cap (${maxConsistencyPct}%)`,
            ],
            destinationLabel: "Open Performance Analytics",
            destinationTarget: "/performance-analytics",
          };
        }

        case "trader_simulate_pass_odds": {
          const winRatePct = Math.max(20, Math.min(90, Number(vals.winRatePct) || 55));
          const rewardToRisk = Math.max(0.5, Math.min(6, Number(vals.rewardToRisk) || 2));
          const riskPerTradePct = Math.max(0.25, Math.min(3, Number(vals.riskPerTradePct) || 0.75));
          const targetPct = activeAccount.profitTargetPct > 0 ? activeAccount.profitTargetPct : 8;
          const sim = simulateChallengeTrajectory({
            accountSizeUsd: activeAccount.startingBalance,
            winRatePct,
            rewardToRisk,
            riskPerTradePct,
            profitTargetPct: targetPct,
            maxDrawdownPct: activeAccount.maxDrawdownPct,
            maxDailyLossPct: activeAccount.maxDailyLossPct,
            tradesPerDay: 2,
            plannedTrades: 40,
          });

          return {
            ok: true,
            headline: `Estimated ${sim.passProbabilityPct}% Pass Odds · ${sim.expectedTradesToTarget ?? "∞"} trades to +${targetPct}%`,
            detail: `Expectancy +${sim.expectancyR}R per trade · Max losing streak before daily limit = ${formatCopilotCount(sim.maxLossStreakBeforeDailyStop, "trade")} (overall max drawdown = ${sim.maxLossStreakBeforeMaxDd}). Breach risk: ${formatCopilotStatus(sim.breachRiskRating)}.`,
            metrics: [
              { label: "Pass Odds", value: `${sim.passProbabilityPct}%` },
              { label: "Trades to Target", value: sim.expectedTradesToTarget ? String(sim.expectedTradesToTarget) : "Not reached" },
              { label: "Daily Streak Cap", value: `${sim.maxLossStreakBeforeDailyStop} losses` },
              { label: "Breach Risk", value: formatCopilotStatus(sim.breachRiskRating) },
            ],
            destinationLabel: "Open Challenge Simulator",
            destinationTarget: "/simulator",
          };
        }

        case "trader_check_scaling_promotion": {
          const action = String(vals.action ?? "check");
          if (action === "claim_scaling") {
            const res = claimScalingUpgrade(activeAccount.id);
            if (!res.ok) {
              return {
                ok: false,
                headline: `Scaling upgrade not yet unlocked on ${activeAccount.id}`,
                detail: res.message,
                destinationLabel: "Open Scaling Plan",
                destinationTarget: "/scaling-tracker",
              };
            }
            toast({
              title: `Scaling Upgrade Claimed on ${activeAccount.id}`,
              description: `Capital scaled to $${res.newCapitalUsd.toLocaleString()} at ${res.splitPct}% profit split.`,
            });
            return {
              ok: true,
              headline: `Scaled ${activeAccount.id} to $${res.newCapitalUsd.toLocaleString()} (${res.splitPct}% split)`,
              detail: "New funded capital ceiling and profit split are live immediately.",
              metrics: [
                { label: "New Capital", value: `$${res.newCapitalUsd.toLocaleString()}` },
                { label: "Profit Split", value: `${res.splitPct}%` },
              ],
              destinationLabel: "Open Scaling Plan",
              destinationTarget: "/scaling-tracker",
            };
          }

          if (action === "promote_phase") {
            const res = promoteEvaluationAccount(activeAccount.id);
            if (!res.ok) {
              return {
                ok: false,
                headline: `Phase promotion requirements pending on ${activeAccount.id}`,
                detail: res.message,
                destinationLabel: "Open Objectives",
                destinationTarget: "/objectives",
              };
            }
            toast({
              title: `${activeAccount.id} Promoted!`,
              description: `Advanced to ${formatCopilotStatus(res.nextPhase)} (${res.certificateId}).`,
            });
            return {
              ok: true,
              headline: `Promoted ${activeAccount.id} to ${formatCopilotStatus(res.nextPhase)}`,
              detail: `Issued completion certificate ${res.certificateId}. Open Evaluation Passed to review agreements.`,
              metrics: [
                { label: "New Phase", value: formatCopilotStatus(res.nextPhase) },
                { label: "Certificate", value: res.certificateId },
              ],
              destinationLabel: "Open Evaluation Passed",
              destinationTarget: "/evaluation-passed",
            };
          }

          if (activeAccount.phase === "funded") {
            const cumRetPct = Math.max(
              0,
              Number(
                (
                  ((activeAccount.equity - activeAccount.startingBalance + activeAccount.totalWithdrawnUsd) /
                    activeAccount.startingBalance) *
                  100
                ).toFixed(1),
              ),
            );
            const scaling = resolveScalingMilestone({
              baseCapitalUsd: activeAccount.startingBalance,
              cumulativeReturnPct: cumRetPct,
              completedPayouts: activeAccount.completedPayouts,
            });
            return {
              ok: true,
              headline: `${scaling.currentTier.name} (${scaling.progressPct}% to ${scaling.nextTier?.name ?? "Max"})`,
              detail: scaling.nextTier
                ? `Cumulative return +${cumRetPct}% · ${formatCopilotCount(activeAccount.completedPayouts, "payout")}. Need +${scaling.returnGapPct}% more profit and ${formatCopilotCount(scaling.payoutsGap, "more payout")} for $${scaling.nextCapitalUsd?.toLocaleString()} (${scaling.nextTier.profitSplitPct}% split).`
                : "Maximum Prime Elite 2.0x scaling tier active.",
              metrics: [
                { label: "Current Tier", value: scaling.currentTier.name },
                { label: "Next Capital", value: scaling.nextCapitalUsd ? `$${scaling.nextCapitalUsd.toLocaleString()}` : "Maxed" },
                { label: "Return Gap", value: `+${scaling.returnGapPct}%` },
                { label: "Payouts Gap", value: String(scaling.payoutsGap) },
              ],
              destinationLabel: "Open Scaling Plan",
              destinationTarget: "/scaling-tracker",
            };
          }

          const promo = evaluatePhasePromotion({
            phase: activeAccount.phase,
            status: activeAccount.status,
            startingBalance: activeAccount.startingBalance,
            balance: activeAccount.balance,
            equity: activeAccount.equity,
            profitTargetPct: activeAccount.profitTargetPct,
            tradingDaysCompleted: activeAccount.tradingDaysCompleted,
            minTradingDays: activeAccount.minTradingDays,
            openPositionsCount: openPositionsOnActive,
          });

          return {
            ok: true,
            headline: promo.eligible
              ? `${activeAccount.id} Ready for Phase Upgrade`
              : `${activeAccount.id} Phase Upgrade Progress ($${promo.profitRemainingUsd.toLocaleString()} to target)`,
            detail: promo.reason,
            metrics: [
              { label: "Eligible Now", value: promo.eligible ? "Yes" : "Pending" },
              { label: "Profit Left", value: `$${promo.profitRemainingUsd.toLocaleString()}` },
              { label: "Days Left", value: String(promo.daysRemaining) },
              { label: "Target Equity", value: `$${promo.targetEquityUsd.toLocaleString()}` },
            ],
            destinationLabel: "Open Objectives",
            destinationTarget: "/objectives",
          };
        }

        case "trader_trading_plan_rules": {
          const mode = String(vals.mode ?? "audit");
          const ruleCategory = String(vals.ruleCategory ?? "Risk Guardrail") as TradingPlanRule["category"];
          const ruleText = String(vals.ruleText ?? "").trim();

          if (mode === "add_rule" && ruleText.length >= 4) {
            addTradingPlanRule(ruleCategory, ruleText);
            toast({
              title: "Added rule to Trading Plan",
              description: `${ruleCategory}: ${ruleText}`,
            });
            return {
              ok: true,
              headline: `Added ${ruleCategory} guardrail to Trading Plan`,
              detail: `"${ruleText}" is now active alongside ${store.tradingPlan.length} existing rules.`,
              metrics: [
                { label: "Category", value: ruleCategory },
                { label: "Total Rules", value: String(store.tradingPlan.length + 1) },
                { label: "Firm Daily Cap", value: `${activeAccount.maxDailyLossPct}%` },
              ],
              destinationLabel: "Open Trading Plan",
              destinationTarget: "/trading-plan-builder",
            };
          }

          const activeRules = store.tradingPlan.filter((r) => r.active);
          const avgAdherence =
            activeRules.length > 0
              ? Math.round(
                  activeRules.reduce((sum, r) => sum + r.adherencePct, 0) / activeRules.length,
                )
              : 100;

          return {
            ok: true,
            headline: `${activeRules.length} Active Guardrails · ${avgAdherence}% Plan Adherence`,
            detail: `Account ${activeAccount.id} firm rules: ${activeAccount.maxDailyLossPct}% max daily loss, ${activeAccount.maxDrawdownPct}% max loss (${activeAccount.trailingDrawdown ? "trailing" : "static"}), ${activeAccount.minTradingDays} min trading days.`,
            metrics: [
              { label: "Active Rules", value: String(activeRules.length) },
              { label: "Avg Adherence", value: `${avgAdherence}%` },
              { label: "Max Daily Loss", value: `${activeAccount.maxDailyLossPct}%` },
              { label: "Max Loss Cap", value: `${activeAccount.maxDrawdownPct}%` },
            ],
            destinationLabel: "Open Trading Plan",
            destinationTarget: "/trading-plan-builder",
          };
        }

        case "trader_competitions_leaderboard": {
          const compId = String(vals.compId ?? "cmp-dec-2026");
          const action = String(vals.action ?? "status");
          const comp =
            store.competitions.find((c) => c.id === compId) ?? store.competitions[0];

          if (!comp) {
            return {
              ok: false,
              headline: "No competition found",
              detail: "Open Competitions to browse live monthly brackets.",
              destinationLabel: "Open Competitions",
              destinationTarget: "/competitions",
            };
          }

          if (action === "join") {
            const res = joinCompetition(comp.id);
            if (!res.ok) {
              return {
                ok: false,
                headline: `Already registered or unavailable: ${comp.title}`,
                detail: res.message,
                destinationLabel: "Open Competitions",
                destinationTarget: `/competitions/${comp.id}`,
              };
            }
            toast({
              title: `Joined ${comp.title}`,
              description: `Demo account ${res.competitionAccountId} provisioned.`,
            });
            return {
              ok: true,
              headline: `Registered for ${comp.title} (${res.competitionAccountId})`,
              detail: `$${comp.prizePoolUsd.toLocaleString()} prize pool · Top ${comp.prizeSpotsPaid ?? 10} finish spots paid · ${comp.rulesSummary}`,
              metrics: [
                { label: "Demo Account", value: res.competitionAccountId },
                { label: "Prize Pool", value: `$${comp.prizePoolUsd.toLocaleString()}` },
                { label: "Entrants", value: String(comp.entrants + 1) },
              ],
              destinationLabel: "Open Tournament",
              destinationTarget: `/competitions/${comp.id}`,
            };
          }

          const pct = comp.joined
            ? computeCompetitionPercentile(comp.myRank, comp.entrants)
            : null;
          const cutoff = computePrizeCutoffGap(
            comp.myRank,
            comp.myReturnPct,
            comp.standings ?? [],
            comp.prizeSpotsPaid ?? 10,
          );

          return {
            ok: true,
            headline: comp.joined
              ? `${comp.title}: Rank #${comp.myRank} (${pct?.tierLabel ?? "Entered"})`
              : `${comp.title}: $${comp.prizePoolUsd.toLocaleString()} Prize Pool (Not Entered)`,
            detail: comp.joined
              ? `Return +${comp.myReturnPct ?? 0}% across ${comp.myTradesCount ?? 0} trades · Top ${pct?.topPct}% of ${comp.entrants} entrants · ${cutoff.inPrizeZone ? "Inside cash prize zone!" : `+${cutoff.gapPct}% return needed for Rank #${cutoff.cutoffRank} cash cutoff.`}`
              : `${comp.entrants} entrants · ${comp.daysRemainingLabel ?? comp.monthLabel} · ${comp.rulesSummary}`,
            metrics: [
              { label: "Rank / Entrants", value: comp.joined ? `#${comp.myRank} / ${comp.entrants}` : `0 / ${comp.entrants}` },
              { label: "My Return", value: comp.joined ? `+${comp.myReturnPct ?? 0}%` : "—" },
              { label: "Cutoff Return", value: `+${cutoff.cutoffReturnPct}%` },
              { label: "Gap to Prize", value: cutoff.inPrizeZone ? "In Zone" : `+${cutoff.gapPct}%` },
            ],
            destinationLabel: "Open Competitions",
            destinationTarget: `/competitions/${comp.id}`,
          };
        }

        case "trader_marketplace_challenge": {
          const challengeId = String(vals.challengeId ?? "eval-2step-100k");
          const platform = String(vals.platform ?? "MetaTrader 5") as TradingPlatformType;
          const purchaseNow = Boolean(vals.purchaseNow);
          const item =
            CHALLENGE_CATALOG.find((c) => c.id === challengeId) ?? CHALLENGE_CATALOG[2];

          if (purchaseNow) {
            const { purchase, account } = completeChallengePurchase({
              challengeId: item.id,
              platform,
              paymentMethodLabel: "Credit / Debit Card (Instant Demo)",
              amountPaidUsd: item.priceUsd,
            });
            toast({
              title: `Provisioned ${account.id}`,
              description: `${item.name} on ${platform} (${purchase.orderNumber}) is now active.`,
            });
            return {
              ok: true,
              headline: `Purchased & Provisioned ${account.id} (${item.name})`,
              detail: `Order ${purchase.orderNumber} ($${purchase.amountPaidUsd}) · Active immediately on ${platform}.`,
              metrics: [
                { label: "New Account", value: account.id },
                { label: "Platform", value: platform },
                { label: "Fee Paid", value: `$${purchase.amountPaidUsd}` },
                { label: "Profit Split", value: `${account.profitSplitPct}%` },
              ],
              destinationLabel: "Open My Challenges",
              destinationTarget: "/my-challenges",
            };
          }

          return {
            ok: true,
            headline: `${item.name} · $${item.priceUsd} (${item.profitSplitPct}% Split)`,
            detail: `${item.model} · Step 1 Target ${item.profitTargetStep1Pct}% · Max Daily Loss ${item.maxDailyLossPct}% / Max Loss ${item.maxDrawdownPct}% (${item.trailingDrawdown ? "Trailing" : "Static"}) · ${item.payoutCadence}. Turn on 'Complete Instant Demo Checkout' to buy now.`,
            metrics: [
              { label: "Account Size", value: `$${item.accountSizeUsd.toLocaleString()}` },
              { label: "Challenge Fee", value: `$${item.priceUsd}` },
              { label: "Profit Split", value: `${item.profitSplitPct}%` },
              { label: "Drawdown", value: `${item.maxDailyLossPct}% / ${item.maxDrawdownPct}%` },
            ],
            destinationLabel: "Open Marketplace",
            destinationTarget: "/marketplace",
          };
        }

        case "trader_payout_eligibility_docs": {
          const availableProfit = Math.max(0, activeAccount.balance - activeAccount.startingBalance);
          const defaultMethod =
            store.withdrawalMethods.find((m) => m.isDefault) ?? store.withdrawalMethods[0];
          const kycReady = store.kyc.status === "verified";
          const flatNow = openPositionsOnActive === 0;
          const fundedReady = activeAccount.phase === "funded";
          const allReady = kycReady && flatNow && fundedReady && Boolean(defaultMethod);

          return {
            ok: true,
            headline: allReady
              ? `${activeAccount.id} Eligible Now ($${availableProfit.toLocaleString()} withdrawable)`
              : `${activeAccount.id} Payout Gates: ${[
                  !fundedReady ? "Eval Phase" : null,
                  !kycReady ? "KYC Pending" : null,
                  !flatNow ? `${openPositionsOnActive} Open Pos` : null,
                  !defaultMethod ? "No Payout Rail" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}`,
            detail: `Default rail: ${defaultMethod?.label ?? "None"} · Documents ready: ${store.documents.length} files (signed agreements: ${store.signedAgreementIds.length}, settled payouts: ${store.payouts.filter((p) => p.status === "paid").length}).`,
            metrics: [
              { label: "KYC Status", value: formatCopilotStatus(store.kyc.status) },
              { label: "Open Trades", value: String(openPositionsOnActive) },
              { label: "Withdrawable", value: fundedReady ? `$${availableProfit.toLocaleString()}` : "$0" },
              { label: "Vault Docs", value: String(store.documents.length) },
            ],
            destinationLabel: "Open Payout Eligibility",
            destinationTarget: "/payout-eligibility",
          };
        }

        case "trader_referral_rewards": {
          const claimNow = Boolean(vals.claimNow);
          const tier = resolvePartnerTier(store.referralStats.referredTraders);

          if (claimNow) {
            const res = claimReferralCommission();
            if (!res.ok) {
              return {
                ok: false,
                headline: "No claimable referral balance right now",
                detail: res.message,
                destinationLabel: "Open Referrals",
                destinationTarget: "/referrals",
              };
            }
            toast({
              title: `Claimed $${res.payout.netPayoutUsd.toLocaleString()} Referral Commission`,
              description: `Payout ${res.payout.id} routed to ${res.payout.methodLabel}.`,
            });
            return {
              ok: true,
              headline: `Submitted Affiliate Commission Claim ($${res.payout.netPayoutUsd.toLocaleString()})`,
              detail: `Payout ID ${res.payout.id} queued to ${res.payout.methodLabel} under ${tier.currentTier.label} (${tier.currentTier.ratePct}% rate).`,
              metrics: [
                { label: "Claimed", value: `$${res.payout.netPayoutUsd.toLocaleString()}` },
                { label: "Partner Tier", value: tier.currentTier.label },
                { label: "Payout ID", value: res.payout.id },
              ],
              destinationLabel: "Open Referrals",
              destinationTarget: "/referrals",
            };
          }

          return {
            ok: true,
            headline: `${tier.currentTier.label} (${tier.currentTier.ratePct}% Share) · $${store.referralStats.availableCommissionUsd} Claimable`,
            detail: `${store.referralStats.referredTraders} referred traders · $${store.referralStats.earnedCommissionUsd.toLocaleString()} lifetime earned · ${tier.nextTier ? `${tier.referralsToNextTier} more referrals to reach ${tier.nextTier.label} (${tier.nextTier.ratePct}%).` : "Top Partner tier unlocked."}`,
            metrics: [
              { label: "Partner Tier", value: tier.currentTier.label },
              { label: "Referred", value: String(store.referralStats.referredTraders) },
              { label: "Claimable", value: `$${store.referralStats.availableCommissionUsd}` },
              { label: "Lifetime Paid", value: `$${store.referralStats.earnedCommissionUsd.toLocaleString()}` },
            ],
            destinationLabel: "Open Referrals",
            destinationTarget: "/referrals",
          };
        }

        case "trader_account_security_kyc": {
          const action = String(vals.action ?? "audit");
          const unreadBefore = store.notifications.filter((n) => !n.read).length;
          const activeTokens = store.apiTokens.filter((t) => t.status === "active").length;

          if (action === "mark_notifications_read") {
            markAllNotificationsRead();
            toast({
              title: "Notifications cleared",
              description: `Marked ${formatCopilotCount(unreadBefore, "unread alert")} as read.`,
            });
            return {
              ok: true,
              headline: `Cleared ${formatCopilotCount(unreadBefore, "unread alert")}`,
              detail: `KYC status: ${formatCopilotStatus(store.kyc.status)} · 2FA ${store.profile.twoFactorEnabled ? "Enabled" : "Off"} · ${formatCopilotCount(store.sessions.length, "active session")}.`,
              metrics: [
                { label: "Unread Alerts", value: "0" },
                { label: "KYC Status", value: formatCopilotStatus(store.kyc.status) },
                { label: "Active Sessions", value: String(store.sessions.length) },
              ],
              destinationLabel: "Open Notifications",
              destinationTarget: "/notification-center",
            };
          }

          if (action === "create_read_token") {
            const tokenName = String(vals.tokenName ?? "Copilot Read-Only Key");
            const token = createApiToken(tokenName, ["accounts:read", "trades:read"]);
            toast({
              title: `API Token ${token.id} Created`,
              description: `${token.name} (${token.prefix}) with read-only scopes.`,
            });
            return {
              ok: true,
              headline: `Generated Read-Only API Token ${token.id}`,
              detail: `Prefix ${token.prefix} · Scopes: ${token.scopes.join(", ")}.`,
              metrics: [
                { label: "Token ID", value: token.id },
                { label: "Active Keys", value: String(activeTokens + 1) },
                { label: "2FA Guard", value: store.profile.twoFactorEnabled ? "On" : "Off" },
              ],
              destinationLabel: "Open Profile & Security",
              destinationTarget: "/profile-security",
            };
          }

          return {
            ok: true,
            headline: `KYC ${formatCopilotStatus(store.kyc.status)} · 2FA ${store.profile.twoFactorEnabled ? "Protected" : "Off"} (${formatCopilotCount(unreadBefore, "unread alert")})`,
            detail: `${formatCopilotCount(store.sessions.length, "active device session")} · ${formatCopilotCount(activeTokens, "active read-only API token")} · Last password update ${store.profile.passwordUpdatedAt ?? "Not recorded"}.`,
            metrics: [
              { label: "KYC", value: formatCopilotStatus(store.kyc.status) },
              { label: "2FA", value: store.profile.twoFactorEnabled ? "Enabled" : "Disabled" },
              { label: "Unread Alerts", value: String(unreadBefore) },
              { label: "Sessions / Keys", value: `${store.sessions.length} / ${activeTokens}` },
            ],
            destinationLabel: "Open Profile & Security",
            destinationTarget: "/profile-security",
          };
        }

        default:
          return {
            ok: false,
            headline: "Unhandled trader command",
            detail: "Pick a suggested Trader task recipe or enter a trading/account prompt.",
          };
      }
    },
    [
      activeAccount,
      activeDrawdown.dailyBufferUsd,
      activeDrawdown.maxBufferUsd,
      arena.policy,
      openPositionsOnActive,
      selectedSymbol,
      selectedTimeframe,
      store.accounts,
      store.apiTokens,
      store.closedTrades,
      store.competitions,
      store.documents.length,
      store.journal,
      store.kyc.status,
      store.notifications,
      store.payouts,
      store.pendingOrders,
      store.positions,
      store.profile.fullName,
      store.profile.passwordUpdatedAt,
      store.profile.traderId,
      store.profile.twoFactorEnabled,
      store.quotes,
      store.referralStats.availableCommissionUsd,
      store.referralStats.earnedCommissionUsd,
      store.referralStats.referredTraders,
      store.sessions.length,
      store.signedAgreementIds.length,
      store.tradingPlan,
      store.withdrawalMethods,
      toast,
    ],
  );

  const onNavigateDestination = useCallback(
    (target: string) => {
      if (!target) return;
      router.push(target);
    },
    [router],
  );

  const contextSelectors: CopilotContextSelector[] = useMemo(
    () => [
      {
        id: "review-account",
        label: "Review account",
        value: activeAccount.id,
        options: store.accounts.map((a) => ({
          value: a.id,
          label: `${a.id} · ${a.label} · ${accountStatusDisplay(a)}`,
        })),
        onChange: (val) => setActiveAccountId(val),
        modes: ["chat", "analyze", "review", "briefing"],
      },
      {
        id: "market-symbol",
        label: "Market",
        value: selectedSymbol,
        options: store.quotes.map((q) => ({
          value: q.symbol,
          label: `${q.symbol} · ${q.session}`,
        })),
        onChange: (val) => setSelectedSymbol(val),
        modes: ["analyze"],
      },
      {
        id: "market-timeframe",
        label: "Timeframe",
        value: selectedTimeframe,
        options: [
          { value: "5M", label: "5m" },
          { value: "15M", label: "15m" },
          { value: "1H", label: "1H" },
          { value: "4H", label: "4H" },
        ],
        onChange: (val) => setSelectedTimeframe(val),
        modes: ["analyze"],
      },
    ],
    [activeAccount.id, store.accounts, store.quotes, selectedSymbol, selectedTimeframe],
  );

  const newsStatus = useMemo(
    () => evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5),
    [],
  );

  const liveSnapshots: Partial<Record<CopilotModeId, CopilotLiveSnapshot>> = useMemo(
    () => ({
      analyze: {
        title: `${selectedQuote?.symbol ?? selectedSymbol} · ${selectedTimeframe.toLowerCase()}`,
        subtitle: selectedQuote?.session ?? "Broker feed",
        freshnessLabel: "Live · Broker quote feed",
        metrics: [
          { label: "Bid", value: String(selectedQuote?.bid ?? "—") },
          { label: "Ask", value: String(selectedQuote?.ask ?? "—") },
          { label: "Spread", value: `${selectedQuote?.spreadPips ?? 0} pips` },
          {
            label: "Session Delta",
            value: `${(selectedQuote?.changePct ?? 0) >= 0 ? "+" : ""}${selectedQuote?.changePct ?? 0}%`,
            tone: (selectedQuote?.changePct ?? 0) >= 0 ? "positive" : "warning",
          },
        ],
      },
      review: {
        title: `${activeAccount.id} · ${activeAccount.label}`,
        subtitle: `${activeAccount.platform} · ${accountStatusDisplay(activeAccount)}`,
        freshnessLabel:
          activeAccount.status === "breached" ? "Account Breached" : "Fresh snapshot checked",
        metrics: [
          { label: "Live Equity", value: `$${activeAccount.equity.toLocaleString()}` },
          {
            label: "Daily Cushion",
            value: `$${activeDrawdown.dailyBufferUsd.toLocaleString()}`,
            tone: activeAccount.status === "breached" ? "warning" : "positive",
          },
          { label: "Max Drawdown Cushion", value: `$${activeDrawdown.maxBufferUsd.toLocaleString()}` },
          { label: "Open Positions", value: String(openPositionsOnActive) },
        ],
      },
      briefing: {
        title: "Economic Calendar Blackout Monitor",
        subtitle: "Global published macro schedule",
        freshnessLabel: newsStatus.restrictedActive ? "Blackout Active (±5m)" : "No Active Blackout",
        metrics: [
          {
            label: "Next High-Impact",
            value: newsStatus.activeEvent
              ? `${newsStatus.activeEvent.currency} (${newsStatus.activeEvent.minutesUntil}m)`
              : "Check Schedule",
            tone: newsStatus.restrictedActive ? "warning" : "default",
          },
          { label: "Scheduled Releases", value: String(ECONOMIC_CALENDAR_EVENTS.length) },
          { label: "Active Account", value: activeAccount.id },
          { label: "Rule Posture", value: newsStatus.restrictedActive ? "Stay Flat ±5m" : "Normal Execution" },
        ],
      },
    }),
    [
      selectedQuote,
      selectedSymbol,
      selectedTimeframe,
      activeAccount,
      activeDrawdown.dailyBufferUsd,
      activeDrawdown.maxBufferUsd,
      openPositionsOnActive,
      newsStatus,
    ],
  );

  const briefingView: CopilotBriefingView = useMemo(
    () => ({
      title: "Economic calendar",
      subtitle: "Select an upcoming release, inspect rule impact, or jump straight back into discussion.",
      searchPlaceholder: "Search CPI, NFP, PMI, rates...",
      sourceLabel: "Published economic schedule · UTC",
      categories: ["All", "USD", "EUR", "GBP", "JPY", "CAD", "High Impact"],
      externalLabel: "Full Calendar Page",
      externalTarget: "/economic-calendar",
      items: ECONOMIC_CALENDAR_EVENTS.map((ev) => ({
        id: ev.id,
        timeLabel: ev.timeLabel.replace("Today · ", ""),
        dateLabel: ev.minutesUntil <= 1440 ? "Today" : "Upcoming",
        category: ev.currency,
        badgeText: `${ev.currency} · ${
          ev.impact === "high" ? "High impact" : ev.impact === "medium" ? "Medium" : "Low"
        }`,
        badgeTone: ev.impact,
        title: ev.title,
        meta: `Forecast ${ev.forecast ?? "Not supplied"} · Previous ${ev.previous ?? "Not supplied"}${ev.actual ? ` · Actual ${ev.actual}` : ""} · ${ev.propFirmRuleNote}`,
        actionLabel: "Analyze impact",
        actionPrompt: `Check ${ev.currency} ${ev.title} high-impact news window on my account`,
      })),
    }),
    [],
  );

  const newsPostureLabel =
    newsStatus.restrictedActive && newsStatus.activeEvent
      ? activeAccount.phase === "funded"
        ? `Blackout ±5m (${newsStatus.activeEvent.currency})`
        : `News ${newsStatus.activeEvent.minutesUntil}m (Eval)`
      : "Clear";

  return {
    role: "trader",
    roleLabel: "Trader Workspace",
    headline: "AI Task Assistant",
    description:
      "Ask in plain English to size positions, check risk limits, review performance, simulate challenge odds, or prepare payout requests.",
    contextChips: [
      { label: "Equity", value: `$${activeAccount.equity.toLocaleString()}` },
      { label: "Daily Loss Cushion", value: `$${activeDrawdown.dailyBufferUsd.toLocaleString()}` },
      { label: "News Rule", value: newsPostureLabel },
    ],
    planningContext,
    contextSelectors,
    liveSnapshots,
    briefingView,
    onExecutePlan,
    onNavigateDestination,
  };
}
