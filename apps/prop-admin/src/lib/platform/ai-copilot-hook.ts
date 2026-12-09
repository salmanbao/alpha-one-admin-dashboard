"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  ARENA_CHALLENGERS_DIRECTORY,
  createBattleChallenge,
  submitArenaAccessRequest,
  toggleFirmMethodEnabled,
  updateFirmArenaSettings,
  type BattleCompatibilityMode,
  type BattleDurationId,
  type CheckoutMethodId,
  type CopilotPlan,
  type CopilotPlanningContext,
} from "@pfaas/platform-core";
import type { AiCopilotSurfaceProps, CopilotExecutionOutcome } from "@pfaas/ui";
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
              justification: "Requested via Prop Firm Admin AI Copilot",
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

  return {
    role: "prop_admin",
    roleLabel: "Prop Firm Operator",
    headline: `${tenantName} AI Task Copilot`,
    description:
      "Trigger sponsored Battle Arena duels, payout reviews, KYC checks, checkout rails, and risk scans using natural language.",
    contextChips: [
      { label: "Pending Payouts", value: String(pendingPayouts.length) },
      { label: "Open Breaches", value: String(openBreaches.length) },
      { label: "KYC Backlog", value: String(pendingKyc.length) },
      { label: "Arena Duels", value: String(liveDuelsCount) },
    ],
    planningContext,
    onExecutePlan,
    onNavigateDestination,
  };
}
