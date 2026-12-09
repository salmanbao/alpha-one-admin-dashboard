"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  ARENA_CHALLENGERS_DIRECTORY,
  calculatePositionRisk,
  computeDrawdownHeadroom,
  createBattleChallenge,
  evaluateNewsBlackout,
  evaluatePhasePromotion,
  getSymbolDecimals,
  getSymbolPipStep,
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
} from "@pfaas/ui";
import {
  addJournalEntry,
  createSupportTicket,
  ECONOMIC_CALENDAR_EVENTS,
  getActiveAccount,
  placeSimulatedOrder,
  requestTraderPayout,
  setActiveAccountId,
  useTraderStore,
  type JournalEntry,
} from "./trader-store";
import {
  TRADER_ARENA_TENANT_ID,
  TRADER_ARENA_TENANT_NAME,
  useTraderBattleArena,
} from "./battle-arena-hook";
import { useToast } from "@/hooks/use-toast";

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
          const quote = store.quotes.find((q) => q.symbol === symbol) ?? store.quotes[0];
          const news = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
          const risk = calculatePositionRisk({
            accountBalance: activeAccount.balance,
            riskPct,
            stopLossPips: 30,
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
            detail: `${quote?.session ?? "London/NY"} session · Spread ${quote?.spreadPips ?? 1.8} pips. ${news.restrictedActive && news.activeEvent ? `Blackout warning: ${news.activeEvent.currency} ${news.activeEvent.title} in ${news.activeEvent.minutesUntil}m.` : "No immediate blackout restriction."} At ${riskPct}% risk (30-pip SL), normalized size = ${risk.recommendedLots} lots.`,
            metrics: [
              { label: "Bid / Ask", value: `${quote?.bid ?? "—"} / ${quote?.ask ?? "—"}` },
              { label: "Spread", value: `${quote?.spreadPips ?? 0} pips` },
              { label: `${riskPct}% Size (30p)`, value: `${risk.recommendedLots} lots` },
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
              ? `${matching.length} scheduled release(s) · Next: ${nextEv.currency} ${nextEv.title}`
              : `No matching ${currency} macro releases found`,
            detail: blackout.restrictedActive && blackout.activeEvent
              ? `Active blackout alert: ${blackout.activeEvent.currency} ${blackout.activeEvent.title} releases in ${blackout.activeEvent.minutesUntil} min (no new executions allowed within ±5m).`
              : nextEv
                ? `${nextEv.timeLabel} · Forecast ${nextEv.forecast ?? "N/A"} vs Prev ${nextEv.previous ?? "N/A"}. ${nextEv.propFirmRuleNote}`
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
                { label: "KYC Status", value: store.kyc.status.toUpperCase() },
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
            headline: `${activeAccount.id} Health: ${dd.overallStatus.toUpperCase()} ($${dd.dailyBufferUsd.toLocaleString()} daily cushion)`,
            detail:
              activeAccount.phase === "funded"
                ? `Funded account · max drawdown buffer $${dd.maxBufferUsd.toLocaleString()}. Payout schedule: ${activeAccount.nextPayoutEligibleDate}.`
                : promo.eligible
                  ? `Eligible for phase promotion now! Daily buffer $${dd.dailyBufferUsd.toLocaleString()}, max buffer $${dd.maxBufferUsd.toLocaleString()}.`
                  : `${promo.reason} Remaining days: ${promo.daysRemaining}.`,
            metrics: [
              { label: "Daily Buffer", value: `$${dd.dailyBufferUsd.toLocaleString()}` },
              { label: "Max DD Cushion", value: `$${dd.maxBufferUsd.toLocaleString()}` },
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
          const stopLossPips = Math.max(5, Number(vals.stopLossPips) || 30);
          const placeOrder = Boolean(vals.placeOrder);

          const newsStatus = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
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

          if (!placeOrder) {
            return {
              ok: true,
              headline: `Staged ${side} ${lots} ${symbol} ticket (${stopLossPips} pip SL)`,
              detail: `${newsStatus.restrictedActive && newsStatus.activeEvent ? `Caution: ${newsStatus.activeEvent.currency} high-impact news window in ${newsStatus.activeEvent.minutesUntil}m. ` : "News window clear. "}Suggested SL ${stopLoss} / 2R TP ${takeProfit}.`,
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
              { label: "Phase", value: match.phase.replace("_", " ").toUpperCase() },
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
            description: `${ticket.category} · ${ticket.priority.toUpperCase()} priority`,
          });

          return {
            ok: true,
            headline: `Submitted Support Ticket ${ticket.id}`,
            detail: `Attached account ${activeAccount.id} to ${ticket.category} queue (${ticket.priority} priority).`,
            metrics: [
              { label: "Ticket ID", value: ticket.id },
              { label: "Department", value: ticket.category },
              { label: "Priority", value: ticket.priority.toUpperCase() },
            ],
            destinationLabel: "Open Support Tickets",
            destinationTarget: "/support",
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
      store.kyc.status,
      store.positions,
      store.profile.fullName,
      store.profile.traderId,
      store.quotes,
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
          label: `${a.id} · ${a.label} · Connected`,
        })),
        onChange: (val) => setActiveAccountId(val),
        modes: ["chat", "analyze", "review"],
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
        subtitle: `${activeAccount.platform} · Connected`,
        freshnessLabel: "Fresh snapshot checked",
        metrics: [
          { label: "Live Equity", value: `$${activeAccount.equity.toLocaleString()}` },
          { label: "Daily Cushion", value: `$${activeDrawdown.dailyBufferUsd.toLocaleString()}`, tone: "positive" },
          { label: "Max DD Cushion", value: `$${activeDrawdown.maxBufferUsd.toLocaleString()}` },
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
      categories: ["All", "USD", "CAD", "EUR", "High Impact"],
      externalLabel: "Full Calendar Page",
      externalTarget: "/economic-calendar",
      items: ECONOMIC_CALENDAR_EVENTS.map((ev) => ({
        id: ev.id,
        timeLabel: ev.timeLabel.replace("Today · ", ""),
        dateLabel: ev.minutesUntil <= 1440 ? "Today" : "Upcoming",
        category: ev.impact === "high" ? ev.currency : ev.currency,
        badgeText: `${ev.currency} · ${ev.impact === "high" ? "High impact" : "Medium"}`,
        badgeTone: ev.impact === "high" ? "high" : "medium",
        title: ev.title,
        meta: `Forecast ${ev.forecast ?? "Not supplied"} · Previous ${ev.previous ?? "Not supplied"} · ${ev.propFirmRuleNote}`,
        actionLabel: "Analyze impact",
        actionPrompt: `Check ${ev.currency} ${ev.title} high-impact news window on my account`,
      })),
    }),
    [],
  );

  return {
    role: "trader",
    roleLabel: "Trader Workspace",
    headline: "Trader AI Task Assistant",
    description:
      "Calculate lot sizes, check drawdown room, review news windows, launch Battle Arena duels, stage orders, and request payouts from one screen.",
    contextChips: [
      { label: "Active", value: activeAccount.id },
      { label: "Equity", value: `$${activeAccount.equity.toLocaleString()}` },
      { label: "Open Pos", value: String(openPositionsOnActive) },
      { label: "Arena Duels", value: String(arena.matches.length) },
    ],
    planningContext,
    contextSelectors,
    liveSnapshots,
    briefingView,
    onExecutePlan,
    onNavigateDestination,
  };
}
