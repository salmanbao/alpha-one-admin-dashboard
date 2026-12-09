"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import {
  ARENA_CHALLENGERS_DIRECTORY,
  createBattleChallenge,
  submitArenaAccessRequest,
  toggleFirmMethodEnabled,
  updateFirmArenaSettings,
  type BattleCompatibilityMode,
  type BattleDurationId,
  type CheckoutMethodId,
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
import { usePlatform } from "./platform-context";
import { usePropArenaPolicy, useTenantBattleMatches } from "./battle-arena-hook";
import {
  getChallengePhaseConfigs,
  getFirmStatistics,
  getTenantAccounts,
  getTenantBreaches,
  getTenantKyc,
  getTenantPayouts,
} from "./mock-data";
import { recordAudit } from "@/lib/audit";
import { toast } from "@/hooks/use-toast";

let propDrawerOpen = false;
const propDrawerListeners = new Set<() => void>();

export function setPropCopilotOpen(next: boolean): void {
  propDrawerOpen = next;
  for (const listener of propDrawerListeners) listener();
}

export function usePropCopilotOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(
    (cb) => {
      propDrawerListeners.add(cb);
      return () => propDrawerListeners.delete(cb);
    },
    () => propDrawerOpen,
    () => false,
  );
  return [open, setPropCopilotOpen];
}

export function usePropCopilotSurfaceProps(): Omit<
  AiCopilotSurfaceProps,
  "compact" | "onCloseAfterNavigate"
> {
  const { runtime, user, navigate } = usePlatform();
  const tenantId =
    runtime.tenant?.id && runtime.tenant.id !== "platform"
      ? runtime.tenant.id
      : "tenant-alpha";
  const tenantName =
    runtime.tenant?.id && runtime.tenant.id !== "platform"
      ? runtime.tenant.name
      : "Alpha Capital";
  const actor = user?.name ?? "Prop Firm Admin";

  const { effectivePolicy, tenantConfig } = usePropArenaPolicy(tenantId, tenantName);
  const matches = useTenantBattleMatches(tenantId);

  const [focusDesk, setFocusDesk] = useState<string>("all");

  const firmStats = useMemo(() => getFirmStatistics(tenantId), [tenantId]);
  const pendingPayouts = useMemo(
    () => getTenantPayouts(tenantId).filter((p) => p.status === "pending"),
    [tenantId],
  );
  const openBreaches = useMemo(
    () => getTenantBreaches(tenantId).filter((b) => b.status === "open"),
    [tenantId],
  );
  const pendingKyc = useMemo(
    () =>
      getTenantKyc(tenantId).filter(
        (k) => k.status === "pending" || k.status === "review",
      ),
    [tenantId],
  );
  const liveDuelsCount = useMemo(
    () => matches.filter((m) => m.status === "live" || m.status === "open").length,
    [matches],
  );

  const planningContext: CopilotPlanningContext = useMemo(
    () => ({
      tenantId,
      tenantName,
    }),
    [tenantId, tenantName],
  );

  const onExecutePlan = useCallback(
    (
      plan: CopilotPlan,
      vals: Record<string, string | number | boolean>,
    ): CopilotExecutionOutcome => {
      switch (plan.intentId) {
        case "prop_launch_sponsored_duel": {
          const requestedMode = String(
            vals.compatibilityMode ?? "cross_challenge",
          ) as BattleCompatibilityMode;
          const modeToUse: BattleCompatibilityMode =
            requestedMode === "cross_challenge" && !effectivePolicy.crossChallengeEnabled
              ? "same_challenge"
              : requestedMode;
          const stakeUsd = Math.max(0, Number(vals.stakeUsd) || 100);
          const rawDuration = String(vals.durationId ?? "72h");
          const durationId: BattleDurationId =
            rawDuration === "1h" || rawDuration === "24h"
              ? "24h_blitz"
              : rawDuration === "7d"
                ? "7d_championship"
                : "3d_sprint";
          const title =
            String(vals.title ?? "").trim() || `${tenantName} Sponsored Showdown`;
          const seed = ARENA_CHALLENGERS_DIRECTORY[0];
          const cappedEntryUsd = Math.min(stakeUsd, effectivePolicy.effectiveMaxEntryFeeUsd);

          const res = createBattleChallenge({
            tenantId,
            tenantName,
            title,
            compatibilityMode: modeToUse,
            durationId,
            stakeMode: stakeUsd > 0 ? "cash_escrow" : "free_reset_bounty",
            scoringMetric: tenantConfig.defaultScoringMetric,
            entryFeeUsd: cappedEntryUsd,
            firmBonusUsd: 250,
            sponsored: true,
            bountyLabel:
              stakeUsd > 0
                ? `$${cappedEntryUsd} Duel + $250 Firm Bonus`
                : "$250 Firm Bounty",
            challenger: {
              traderId: seed.traderId,
              traderName: seed.name,
              handle: seed.handle,
              eloRating: seed.eloRating,
              accountId: `ACC-${seed.traderId.slice(-4)}`,
              challengeTierLabel: seed.preferredTierLabel,
              accountSizeUsd: seed.accountSizeUsd,
              accountPhase: seed.accountPhase,
            },
          });

          if (!res.ok || !res.match) {
            return {
              ok: false,
              headline: "Could not publish sponsored Battle Arena duel",
              detail: res.message ?? "Verify Battle Arena is enabled for your firm.",
              destinationLabel: "Open Battle Arena",
              destinationTarget: "battle-arena",
            };
          }

          recordAudit({
            actor,
            action: "battle_arena.copilot_sponsored_duel",
            entity: "battle_match",
            entityId: res.match.id,
            summary: `Published "${res.match.title}" (${res.match.compatibilityMode}) into ${tenantName} Arena lobby.`,
            severity: "info",
          });
          toast({
            title: "Sponsored duel live",
            description: `${res.match.title} added to ${tenantName} Battle Arena.`,
          });

          return {
            ok: true,
            headline: `Published "${res.match.title}" into ${tenantName} Lobby`,
            detail:
              requestedMode === "cross_challenge" && modeToUse === "same_challenge"
                ? `Published as Same-Challenge Mirror because Cross-Challenge requires Platform Admin unlock. Includes $250 firm bonus.`
                : `${modeToUse === "cross_challenge" ? "Cross-Challenge Open" : "Same-Challenge Mirror"} · $${res.match.entryFeeUsd} entry + $${res.match.firmBonusUsd} bonus.`,
            metrics: [
              { label: "Match ID", value: res.match.id },
              {
                label: "Mode",
                value:
                  modeToUse === "cross_challenge" ? "Cross-Challenge" : "Same-Challenge",
              },
              { label: "Entry + Bonus", value: `$${res.match.entryFeeUsd} + $${res.match.firmBonusUsd}` },
            ],
            destinationLabel: "Open Battle Arena",
            destinationTarget: "battle-arena",
          };
        }

        case "prop_update_arena_mode": {
          const maxEntryFeeUsd = Math.max(25, Number(vals.maxStakeUsd) || 300);
          const defaultRakePct = Math.max(5, Math.min(20, Number(vals.rakePct) || 10));
          const submitReq = Boolean(vals.submitCrossRequest);

          const res = updateFirmArenaSettings(
            tenantId,
            { maxEntryFeeUsd, defaultRakePct },
            tenantName,
          );
          if (!res.ok) {
            return {
              ok: false,
              headline: "Battle Arena settings update blocked",
              detail: res.message ?? "Restricted by platform policy ceiling.",
              destinationLabel: "Open Battle Arena",
              destinationTarget: "battle-arena",
            };
          }

          let reqId: string | undefined;
          if (submitReq) {
            const req = submitArenaAccessRequest({
              tenantId,
              tenantName,
              requestedCapability: "unlock_cross_challenge",
              requestedCapUsd: maxEntryFeeUsd,
              justification: `Requested by ${actor} for ${tenantName}`,
              requestedBy: actor,
            });
            reqId = req.id;
          }

          recordAudit({
            actor,
            action: "battle_arena.copilot_policy_update",
            entity: "battle_arena_config",
            entityId: tenantId,
            summary: `Updated max stake to $${res.config.maxEntryFeeUsd} and rake to ${res.config.defaultRakePct}%${reqId ? ` (request ${reqId} sent)` : ""}.`,
            severity: "info",
          });
          toast({
            title: "Battle Arena rules updated",
            description: reqId
              ? `Max entry $${res.config.maxEntryFeeUsd} saved and unlock request ${reqId} queued.`
              : `Max entry $${res.config.maxEntryFeeUsd} and ${res.config.defaultRakePct}% rake saved.`,
          });

          return {
            ok: true,
            headline: reqId
              ? `Saved firm caps & dispatched Platform request ${reqId}`
              : `Updated ${tenantName} Battle Arena rules`,
            detail: `Effective entry cap is $${res.config.maxEntryFeeUsd} with ${res.config.defaultRakePct}% house rake.`,
            metrics: [
              { label: "Max Entry Cap", value: `$${res.config.maxEntryFeeUsd}` },
              { label: "House Rake", value: `${res.config.defaultRakePct}%` },
              { label: "Unlock Request", value: reqId ?? "Not Requested" },
            ],
            destinationLabel: "Open Battle Arena",
            destinationTarget: "battle-arena",
          };
        }

        case "prop_triage_pending_payouts": {
          const minAmountUsd = Math.max(0, Number(vals.minAmountUsd) || 0);
          const checkKyc = Boolean(vals.checkKyc);
          const allPending = getTenantPayouts(tenantId).filter(
            (p) => p.status === "pending" && p.amount >= minAmountUsd,
          );
          const totalUsd = allPending.reduce((sum, p) => sum + p.amount, 0);
          const kycMap = new Map(getTenantKyc(tenantId).map((k) => [k.traderId, k.status]));
          const unverifiedCount = checkKyc
            ? allPending.filter((p) => kycMap.get(p.traderId) !== "approved").length
            : 0;
          const lead = allPending[0];

          return {
            ok: true,
            headline: `Found ${allPending.length} pending payout(s) totaling $${totalUsd.toLocaleString()}`,
            detail: lead
              ? `Largest/latest queue item: ${lead.traderName} ($${lead.amount.toLocaleString()} via ${lead.method})${unverifiedCount > 0 ? `. ${unverifiedCount} pending trader(s) do not have approved KYC.` : ". All queued traders pass KYC status."}`
              : `No pending withdrawals exceed $${minAmountUsd.toLocaleString()} for ${tenantName}.`,
            metrics: [
              { label: "Pending Requests", value: String(allPending.length) },
              { label: "Pending Liability", value: `$${totalUsd.toLocaleString()}` },
              { label: "KYC Hold Flags", value: String(unverifiedCount) },
            ],
            destinationLabel: "Open Pending Payouts",
            destinationTarget: "payouts-pending",
          };
        }

        case "prop_toggle_checkout_method": {
          const rawMethod = String(vals.methodId ?? "crypto");
          const methodId = (
            rawMethod === "bank_wire"
              ? "bank_transfer"
              : rawMethod === "cards"
                ? "card"
                : rawMethod === "skrill_neteller"
                  ? "skrill"
                  : rawMethod
          ) as CheckoutMethodId;
          const enabled = Boolean(vals.enabled);
          const res = toggleFirmMethodEnabled(tenantId, methodId, enabled);

          if (!res.ok) {
            return {
              ok: false,
              headline: `${methodId.replace("_", " ")} cannot be changed`,
              detail: res.reason ?? "Platform provisioning is required before toggling this checkout rail.",
              destinationLabel: "Open Checkout Methods",
              destinationTarget: "checkout-payment-methods",
            };
          }

          recordAudit({
            actor,
            action: "checkout_method.copilot_toggle",
            entity: "checkout_method",
            entityId: `${tenantId}:${methodId}`,
            summary: `${enabled ? "Enabled" : "Disabled"} checkout method ${methodId} for ${tenantName}.`,
            severity: "info",
          });
          toast({
            title: enabled ? "Checkout method enabled" : "Checkout method disabled",
            description: `${methodId.replace("_", " ")} updated for ${tenantName} challenge checkout.`,
          });

          return {
            ok: true,
            headline: `${enabled ? "Activated" : "Paused"} ${methodId.replace("_", " ")} checkout`,
            detail: `Live trader checkout options updated immediately for ${tenantName}.`,
            metrics: [
              { label: "Payment Method", value: methodId.replace("_", " ") },
              { label: "Trader Checkout", value: enabled ? "Visible" : "Hidden" },
            ],
            destinationLabel: "Open Checkout Methods",
            destinationTarget: "checkout-payment-methods",
          };
        }

        case "prop_scan_breaches_risk": {
          const breachType = String(vals.breachType ?? "all");
          const openOnly = Boolean(vals.openOnly);
          const list = getTenantBreaches(tenantId).filter((b) => {
            if (openOnly && b.status !== "open") return false;
            if (breachType !== "all" && b.type !== breachType) return false;
            return true;
          });
          const critical = list.filter((b) => b.severity === "critical").length;
          const accounts = getTenantAccounts(tenantId);
          const breachedAccounts = accounts.filter((a) => a.status === "breached").length;

          return {
            ok: true,
            headline: `Scanned ${list.length} ${openOnly ? "open " : ""}breach event(s) in ${tenantName}`,
            detail:
              list.length > 0
                ? `${critical} critical violation(s) flagged; ${breachedAccounts} account(s) currently marked breached across ${accounts.length} total accounts.`
                : `No matching ${breachType} breaches detected for ${tenantName}.`,
            metrics: [
              { label: "Matching Breaches", value: String(list.length) },
              { label: "Critical Severity", value: String(critical) },
              { label: "Breached Accounts", value: String(breachedAccounts) },
            ],
            destinationLabel: "Open Breaches Queue",
            destinationTarget: "breaches",
          };
        }

        case "prop_inspect_kyc_backlog": {
          const riskFilter = String(vals.riskFilter ?? "all");
          const queue = getTenantKyc(tenantId).filter((k) => {
            if (k.status !== "pending" && k.status !== "review") return false;
            if (riskFilter !== "all" && k.riskLevel !== riskFilter) return false;
            return true;
          });
          const highRisk = queue.filter((k) => k.riskLevel === "high").length;

          return {
            ok: true,
            headline: `${queue.length} KYC record(s) awaiting review`,
            detail:
              queue.length > 0
                ? `${highRisk} flagged High Risk · oldest pending from ${queue[0]?.traderName ?? "trader"} (${queue[0]?.country ?? "N/A"}).`
                : `KYC verification backlog is clear for ${tenantName}.`,
            metrics: [
              { label: "Backlog Queue", value: String(queue.length) },
              { label: "High-Risk Tier", value: String(highRisk) },
              { label: "Risk Filter", value: riskFilter.toUpperCase() },
            ],
            destinationLabel: "Open KYC Reviews",
            destinationTarget: "kyc-reviews",
          };
        }

        case "prop_firm_economics_digest": {
          const stats = getFirmStatistics(tenantId);
          return {
            ok: true,
            headline: `${tenantName} Economics & Funded Exposure Digest`,
            detail: `Net profit $${stats.netProfit.toLocaleString(undefined, { maximumFractionDigits: 0 })} across ${stats.totalAccounts} accounts (${stats.fundedAccounts} funded live).`,
            metrics: [
              {
                label: "Challenge Revenue",
                value: `$${stats.totalRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
              },
              { label: "Profit Margin", value: `${stats.profitMargin.toFixed(1)}%` },
              { label: "Payout Ratio", value: `${stats.payoutRatio.toFixed(1)}%` },
              { label: "Funded Accounts", value: String(stats.fundedAccounts) },
            ],
            destinationLabel: "Open Economics Cockpit",
            destinationTarget: "economics-cockpit",
          };
        }

        case "prop_configure_challenge_plan": {
          const challengeType = String(vals.challengeType ?? "2-step");
          const profitSplitPct = Math.max(70, Math.min(95, Number(vals.profitSplitPct) || 85));
          const phases = getChallengePhaseConfigs();

          recordAudit({
            actor,
            action: "challenge.copilot_review",
            entity: "challenge_config",
            entityId: tenantId,
            summary: `Reviewed ${challengeType} challenge configuration (${profitSplitPct}% funded split target).`,
            severity: "info",
          });

          return {
            ok: true,
            headline: `${challengeType.toUpperCase()} Challenge & Split Configuration Ready`,
            detail: `${phases.length} configured phase rules loaded for ${tenantName} with ${profitSplitPct}% funded trader profit split target.`,
            metrics: [
              { label: "Program", value: challengeType.toUpperCase() },
              { label: "Funded Split Target", value: `${profitSplitPct}%` },
              { label: "Phase Rules", value: String(phases.length) },
            ],
            destinationLabel: "Open Profit Split Tiers",
            destinationTarget: "profit-split-tiers",
          };
        }

        default:
          return {
            ok: false,
            headline: "Unhandled Prop Firm workflow",
            detail: "Choose one of the Prop Firm prompt recipes or refine your command.",
          };
      }
    },
    [actor, effectivePolicy, tenantConfig.defaultScoringMetric, tenantId, tenantName],
  );

  const onNavigateDestination = useCallback(
    (target: string) => {
      if (!target) return;
      navigate(target);
    },
    [navigate],
  );

  const contextSelectors: CopilotContextSelector[] = useMemo(
    () => [
      {
        id: "prop-desk-lens",
        label: "Desk focus",
        value: focusDesk,
        options: [
          { value: "all", label: `${tenantName} · Full Prop Desk` },
          { value: "arena", label: "Battle Arena & Duels" },
          { value: "risk", label: "Risk & Drawdown Breaches" },
          { value: "payouts", label: "Withdrawals & KYC" },
        ],
        onChange: (val) => setFocusDesk(val),
        modes: ["chat", "analyze", "review"],
      },
    ],
    [focusDesk, tenantName],
  );

  const deskLabelMap: Record<string, string> = {
    all: "Full Prop Desk",
    arena: "Battle Arena & Duels",
    risk: "Risk & Drawdown Breaches",
    payouts: "Withdrawals & KYC",
  };
  const focusDeskLabel = deskLabelMap[focusDesk] ?? "Full Prop Desk";

  const liveSnapshots: Partial<Record<CopilotModeId, CopilotLiveSnapshot>> = useMemo(() => {
    const totalPendingUsd = pendingPayouts.reduce((s, p) => s + p.amount, 0);
    const analyzeSnapshot: CopilotLiveSnapshot =
      focusDesk === "arena"
        ? {
            title: `${tenantName} · Battle Arena & Duels`,
            subtitle: effectivePolicy.crossChallengeEnabled
              ? "Cross-Challenge Open + Same-Challenge"
              : "Same-Challenge Mirror only",
            freshnessLabel: "Live · Arena lobby synced",
            metrics: [
              { label: "Live Duels", value: String(liveDuelsCount), tone: "positive" },
              { label: "Max Entry Cap", value: `$${effectivePolicy.effectiveMaxEntryFeeUsd}` },
              { label: "House Rake", value: `${tenantConfig.defaultRakePct}%` },
              { label: "Pending Breaches", value: String(openBreaches.length) },
            ],
          }
        : focusDesk === "risk"
          ? {
              title: `${tenantName} · Risk & Breaches Desk`,
              subtitle: `${openBreaches.length} open breach alert(s)`,
              freshnessLabel: openBreaches.length > 0 ? "Needs review" : "All clear",
              metrics: [
                {
                  label: "Open Breaches",
                  value: String(openBreaches.length),
                  tone: openBreaches.length > 0 ? "danger" : "positive",
                },
                { label: "Active Accounts", value: String(firmStats.totalAccounts) },
                { label: "Funded Accounts", value: String(firmStats.fundedAccounts) },
                { label: "Payout Ratio", value: `${firmStats.payoutRatio.toFixed(1)}%` },
              ],
            }
          : focusDesk === "payouts"
            ? {
                title: `${tenantName} · Withdrawals & KYC Desk`,
                subtitle: `${pendingPayouts.length} payout(s) & ${pendingKyc.length} KYC check(s) queued`,
                freshnessLabel: "Live · Settlement queue synced",
                metrics: [
                  {
                    label: "Pending Payouts",
                    value: String(pendingPayouts.length),
                    tone: pendingPayouts.length > 0 ? "warning" : "positive",
                  },
                  { label: "Pending Value", value: `$${totalPendingUsd.toLocaleString()}` },
                  { label: "KYC Waiting", value: String(pendingKyc.length) },
                  { label: "Profit Margin", value: `${firmStats.profitMargin.toFixed(1)}%` },
                ],
              }
            : {
                title: `${tenantName} · ${focusDeskLabel}`,
                subtitle: effectivePolicy.crossChallengeEnabled
                  ? "Cross-Challenge Enabled"
                  : "Same-Challenge Only",
                freshnessLabel: "Live · Firm data synced",
                metrics: [
                  {
                    label: "Challenge Revenue",
                    value: `$${firmStats.totalRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
                  },
                  { label: "Profit Margin", value: `${firmStats.profitMargin.toFixed(1)}%`, tone: "positive" },
                  { label: "Max Arena Stake", value: `$${effectivePolicy.effectiveMaxEntryFeeUsd}` },
                  { label: "Live Duels", value: String(liveDuelsCount) },
                ],
              };

    return {
      analyze: analyzeSnapshot,
      briefing: {
        title: `${tenantName} Risk & Payout Queues`,
        subtitle: "Open items waiting for operator review",
        freshnessLabel: openBreaches.length > 0 ? "Open Items" : "Queues Clear",
        metrics: [
          {
            label: "Open Breaches",
            value: String(openBreaches.length),
            tone: openBreaches.length > 0 ? "danger" : "positive",
          },
          {
            label: "Pending Payouts",
            value: String(pendingPayouts.length),
            tone: pendingPayouts.length > 0 ? "warning" : "default",
          },
          { label: "KYC Backlog", value: String(pendingKyc.length) },
          { label: "Funded Accounts", value: String(firmStats.fundedAccounts) },
        ],
      },
      review: {
        title: `${tenantName} · ${focusDeskLabel}`,
        subtitle: `${firmStats.totalAccounts} active & evaluation accounts`,
        freshnessLabel: "Fresh snapshot checked",
        metrics: [
          {
            label: "Net Margin",
            value: `$${firmStats.netProfit.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
          },
          { label: "Payout Ratio", value: `${firmStats.payoutRatio.toFixed(1)}%` },
          { label: "Pending Payout $", value: `$${totalPendingUsd.toLocaleString()}` },
          { label: "Open Breaches", value: String(openBreaches.length) },
        ],
      },
    };
  }, [
    focusDesk,
    focusDeskLabel,
    tenantName,
    effectivePolicy,
    tenantConfig.defaultRakePct,
    firmStats,
    liveDuelsCount,
    openBreaches,
    pendingPayouts,
    pendingKyc,
  ]);

  const briefingView: CopilotBriefingView = useMemo(
    () => ({
      title: "Risk, withdrawals & KYC queue",
      subtitle: "Review live firm alerts and send any item straight into Copilot for resolution.",
      searchPlaceholder: "Search trader, breach type, payout amount or KYC...",
      sourceLabel: `${tenantName} operational queues`,
      categories: ["All", "Breaches", "Payouts", "KYC", "High Impact"],
      externalLabel: "Open Breaches Queue",
      externalTarget: "breaches",
      items: [
        ...openBreaches.slice(0, 6).map((b) => ({
          id: b.id,
          timeLabel: b.severity.toUpperCase(),
          dateLabel: b.accountId,
          category: "Breaches",
          badgeText: `Breach · ${b.type}`,
          badgeTone: (b.severity === "critical" ? "high" : "medium") as "high" | "medium",
          title: `${b.traderName} — ${b.rule}`,
          meta: `Account ${b.accountId} · Triggered ${b.triggeredAt}`,
          actionLabel: "Scan breach",
          actionPrompt: `Scan open ${b.type.includes("daily") ? "daily drawdown" : "max drawdown"} breaches and inspect risk rules`,
        })),
        ...pendingPayouts.slice(0, 5).map((p) => ({
          id: p.id,
          timeLabel: `$${p.amount.toLocaleString()}`,
          dateLabel: p.method,
          category: "Payouts",
          badgeText: `Payout · ${p.status}`,
          badgeTone: (p.amount >= 3000 ? "high" : "medium") as "high" | "medium",
          title: `${p.traderName} requested $${p.amount.toLocaleString()} (${p.profitSplit}% split)`,
          meta: `${p.accountName ?? "Funded account"} · Settlement rail ${p.method}`,
          actionLabel: "Review queue",
          actionPrompt: `Show pending trader payouts over $${Math.max(500, Math.floor(p.amount / 2))} and open payout review queue`,
        })),
        ...pendingKyc.slice(0, 4).map((k) => ({
          id: k.id,
          timeLabel: k.riskLevel.toUpperCase(),
          dateLabel: k.country,
          category: "KYC",
          badgeText: `KYC · ${k.status}`,
          badgeTone: (k.riskLevel === "high" ? "high" : "low") as "high" | "low",
          title: `${k.traderName} (${k.documentType})`,
          meta: `Submitted ${k.submittedAt} · ${k.country} · Risk tier ${k.riskLevel}`,
          actionLabel: "Inspect KYC",
          actionPrompt: `Check pending ${k.riskLevel === "high" ? "high risk " : ""}KYC verifications holding funded payouts`,
        })),
      ],
    }),
    [tenantName, openBreaches, pendingPayouts, pendingKyc],
  );

  return {
    role: "prop_admin",
    roleLabel: "Prop Firm Operator",
    headline: `${tenantName} AI Task Copilot`,
    description:
      "Run sponsored Battle Arena duels, check risk and payout queues, toggle checkout methods, and adjust challenge splits in plain English.",
    contextChips: [
      { label: "Pending Payouts", value: String(pendingPayouts.length) },
      { label: "Open Breaches", value: String(openBreaches.length) },
      { label: "KYC Backlog", value: String(pendingKyc.length) },
      { label: "Arena Duels", value: String(liveDuelsCount) },
    ],
    planningContext,
    contextSelectors,
    liveSnapshots,
    briefingView,
    onExecutePlan,
    onNavigateDestination,
  };
}
