"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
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
import { hasPermission } from "./permission-engine";
import {
  getCopilotDeskFocusForRole,
  getPropRoleWorkspaceProfile,
} from "./prop-role-workspace";
import { usePropArenaPolicy, useTenantBattleMatches } from "./battle-arena-hook";
import {
  getChallengePhaseConfigs,
  getFirmStatistics,
  getTenantAccounts,
  getTenantAffiliates,
  getTenantAudit,
  getTenantBreaches,
  getTenantCampaigns,
  getTenantChallenges,
  getTenantContacts,
  getTenantKyc,
  getTenantPayouts,
  getTenantPositions,
  getTenantTickets,
  getTenantTraders,
  getTenantTransactions,
} from "./mock-data";
import {
  applyPayoutDecision,
  effectivePayoutStatus,
  usePayoutVersion,
} from "@/modules/payouts/payout-store";
import { decideAppeal, getAppeals } from "@/lib/appeals-store";
import {
  getPayoutFraudFlags,
  setPayoutFraudVerdict,
  useFraudVersion,
} from "@/lib/payout-fraud-store";
import {
  dismissCluster,
  escalateCluster,
  getClusterCases,
  useClustersVersion,
} from "@/lib/clusters-store";
import { createFirmExposureStore } from "@/lib/exposure-store";
import {
  acknowledgeExpiryAlert,
  getExpiryAlerts,
  getScreeningStats,
  triggerRescreening,
} from "@/lib/portfolio-screening-store";
import {
  getSecurityState,
  getSecurityStats,
  updatePolicy,
} from "@/lib/operator-security-store";
import {
  getTeamRolesStoreSnapshot,
  createCustomRole,
  inviteStaffMember,
  buildPropPermissionsPreset,
  computePropRoleCoverage,
  computePropEntitlementGaps,
  validatePropRoleInput,
  validateStaffInviteInput,
  PROP_ROLE_TYPE_META,
  isValidPropRoleType,
  type PropPermissionPresetId,
} from "@/lib/team-roles-store";
import {
  addNewsWindow,
  addSymbolRestriction,
  getPreTradeStats,
} from "@/lib/pre-trade-restriction-store";
import {
  getScalingMilestones,
  getScalingStats,
  updateMilestone,
} from "@/lib/scaling-plan-store";
import {
  getAllTierProgress,
  getProfitSplitStats,
  releaseFirstPayoutHold,
} from "@/lib/profit-split-tiers-store";
import {
  addCoupon,
  getCommercialStats,
  getCoupons,
} from "@/lib/challenge-commercial-policy-store";
import {
  getDrawdownConfigs,
  getDrawdownStats,
  recalculateWatermarks,
} from "@/lib/drawdown-model-store";
import {
  getRiskAlerts,
  getRiskRules,
  setRiskRuleEnabled,
} from "@/lib/risk-rules-store";
import {
  closeCompetitionRegistration,
  getOperatorCompetitions,
  startCompetition,
  toggleCompetitionPause,
} from "@/lib/competitions-operator-store";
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
  const payoutVersion = usePayoutVersion();
  const fraudVersion = useFraudVersion();
  const clustersVersion = useClustersVersion();

  const roleSlug = user?.roles?.[0] ?? "prop-admin";
  const roleProfile = getPropRoleWorkspaceProfile(roleSlug);
  const [focusDesk, setFocusDesk] = useState<string>(() => getCopilotDeskFocusForRole(roleSlug));

  useEffect(() => {
    setFocusDesk(getCopilotDeskFocusForRole(roleSlug));
  }, [roleSlug]);

  const firmStats = useMemo(() => getFirmStatistics(tenantId), [tenantId]);
  const pendingPayouts = useMemo(
    () =>
      getTenantPayouts(tenantId).filter(
        (p) => effectivePayoutStatus(p) === "pending",
      ),
    [tenantId, payoutVersion],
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
  const openFraudFlags = useMemo(
    () => getPayoutFraudFlags().filter((f) => f.status === "open" || f.status === "escalated"),
    [fraudVersion],
  );
  const openAppeals = useMemo(
    () => getAppeals().filter((a) => a.status === "open" || a.status === "under-review"),
    [fraudVersion],
  );
  const openClusterCount = useMemo(
    () => getClusterCases(tenantId).filter((c) => c.status === "candidate").length,
    [tenantId, clustersVersion],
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
            (p) => effectivePayoutStatus(p) === "pending" && p.amount >= minAmountUsd,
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
              ? `Lead item: ${lead.traderName} ($${lead.amount.toLocaleString()} · ref ${lead.reference} via ${lead.method})${unverifiedCount > 0 ? `. ${unverifiedCount} pending trader(s) lack approved KYC.` : ". All queued traders pass KYC status."}`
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

        case "prop_process_payout_decision": {
          const rawRef = String(vals.reference ?? "OLDEST_PENDING").trim();
          const decision = String(vals.decision ?? "approved") as
            | "approved"
            | "rejected"
            | "escalated";
          const txRef =
            String(vals.providerTransactionId ?? "").trim() ||
            `TX-COPILOT-${Date.now().toString().slice(-5)}`;

          const livePending = getTenantPayouts(tenantId).filter(
            (p) => effectivePayoutStatus(p) === "pending",
          );
          const target =
            rawRef && rawRef !== "OLDEST_PENDING"
              ? getTenantPayouts(tenantId).find(
                  (p) => p.reference.toLowerCase() === rawRef.toLowerCase(),
                )
              : livePending[livePending.length - 1] ?? livePending[0];

          if (!target) {
            return {
              ok: false,
              headline: "No matching pending payout found",
              detail:
                rawRef !== "OLDEST_PENDING"
                  ? `Reference ${rawRef} was not found in ${tenantName}.`
                  : `All queued withdrawals for ${tenantName} are already processed.`,
              destinationLabel: "Open Pending Payouts",
              destinationTarget: "payouts-pending",
            };
          }

          const res = applyPayoutDecision(target.reference, decision, {
            operatorName: actor,
            providerTransactionId: decision === "approved" ? txRef : undefined,
            automated: false,
            reason: `Copilot ${decision} by ${actor}`,
          });

          if (!res.ok) {
            return {
              ok: false,
              headline: `Payout ${target.reference} blocked by compliance chokepoint`,
              detail: res.reason,
              metrics: [
                { label: "Trader", value: target.traderName },
                { label: "Amount", value: `$${target.amount.toLocaleString()}` },
                { label: "Blocking Case", value: res.caseId },
              ],
              destinationLabel: "Open Pending Payouts",
              destinationTarget: "payouts-pending",
            };
          }

          toast({
            title: `Payout ${decision}`,
            description: `${target.traderName} ($${target.amount.toLocaleString()}) · ${target.reference}`,
          });

          return {
            ok: true,
            headline: `${decision.toUpperCase()} payout ${target.reference} (${target.traderName})`,
            detail:
              decision === "approved"
                ? `Approved $${target.amount.toLocaleString()} (${target.method}) with provider TX ${txRef}.`
                : `Recorded ${decision} settlement status for $${target.amount.toLocaleString()}.`,
            metrics: [
              { label: "Reference", value: target.reference },
              { label: "Amount", value: `$${target.amount.toLocaleString()}` },
              { label: "Decision", value: decision.toUpperCase() },
            ],
            destinationLabel: "Open Pending Payouts",
            destinationTarget: "payouts-pending",
          };
        }

        case "prop_manage_profit_split_holds": {
          const accountId = String(vals.accountId ?? "ACC-10008").trim().toUpperCase();
          const releaseHold = Boolean(vals.releaseHold);
          const stats = getProfitSplitStats();
          const progressList = getAllTierProgress();
          const target = progressList.find(
            (p) => p.accountId.toUpperCase() === accountId,
          );

          if (releaseHold) {
            const released = releaseFirstPayoutHold(accountId, actor);
            if (!released) {
              return {
                ok: false,
                headline: `No active releasable first-payout hold on ${accountId}`,
                detail: target
                  ? `Account ${target.accountId} (${target.traderName}) hold=${target.firstPayoutHold.isOnHold ? "active" : "already released"}.`
                  : `Account ${accountId} not found in tier ledger.`,
                metrics: [
                  { label: "Tracked Accounts", value: String(stats.totalAccounts) },
                  { label: "Active Holds", value: String(stats.firstPayoutHoldsActive) },
                  { label: "Avg Split", value: `${stats.averageSplitPct.toFixed(0)}%` },
                ],
                destinationLabel: "Open Profit Split Tiers",
                destinationTarget: "profit-split-tiers",
              };
            }

            toast({
              title: "First-payout hold released",
              description: `${accountId} cleared for first withdrawal.`,
            });

            const after = getProfitSplitStats();
            return {
              ok: true,
              headline: `Released first-payout hold on ${accountId}`,
              detail: `${target?.traderName ?? accountId} passed release verification. ${after.firstPayoutHoldsActive} active hold(s) remain across ${after.totalAccounts} accounts.`,
              metrics: [
                { label: "Account", value: accountId },
                { label: "Active Holds Left", value: String(after.firstPayoutHoldsActive) },
                { label: "Released Holds", value: String(after.firstPayoutHoldsReleased) },
              ],
              destinationLabel: "Open Profit Split Tiers",
              destinationTarget: "profit-split-tiers",
            };
          }

          return {
            ok: true,
            headline: `${stats.firstPayoutHoldsActive} active first-payout hold(s) across ${stats.totalAccounts} accounts`,
            detail: target
              ? `${target.accountId} (${target.traderName}): ${target.tradingDays} trading days · ${target.cumulativeProfitPct.toFixed(1)}% profit · hold ${target.firstPayoutHold.isOnHold ? "ACTIVE" : "RELEASED"}.`
              : `Average funded split is ${stats.averageSplitPct.toFixed(1)}% with ${stats.firstPayoutHoldsReleased} released holds.`,
            metrics: [
              { label: "Active Holds", value: String(stats.firstPayoutHoldsActive) },
              { label: "Released Holds", value: String(stats.firstPayoutHoldsReleased) },
              { label: "Avg Split", value: `${stats.averageSplitPct.toFixed(1)}%` },
            ],
            destinationLabel: "Open Profit Split Tiers",
            destinationTarget: "profit-split-tiers",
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

        case "prop_review_payout_fraud_queue": {
          const action = String(vals.action ?? "inspect");
          const reason = String(vals.reason ?? "Reviewed via Copilot").trim();
          const allFlags = getPayoutFraudFlags();
          const openFlags = allFlags.filter((f) => f.status === "open" || f.status === "escalated");

          if (action !== "inspect") {
            const target = openFlags[openFlags.length - 1] ?? allFlags[0];
            if (!target) {
              return {
                ok: true,
                headline: "Payout Fraud Queue is clean",
                detail: "No structuring, rapid-cycle, or method-reuse flags require a verdict right now.",
                metrics: [
                  { label: "Total Flags", value: String(allFlags.length) },
                  { label: "Open Flags", value: "0" },
                ],
                destinationLabel: "Open Payout Fraud Queue",
                destinationTarget: "payout-fraud-queue",
              };
            }
            const verdict = action as "cleared" | "blocked" | "escalated";
            setPayoutFraudVerdict(target.reference, verdict, reason);
            toast({
              title: `Fraud flag ${verdict}`,
              description: `${target.traderName} (${target.signals.join(", ")})`,
            });
            return {
              ok: true,
              headline: `Marked fraud flag ${target.id} as ${verdict.toUpperCase()}`,
              detail: `${target.traderName} ($${target.amount.toLocaleString()}) · signals: ${target.signals.join(", ")}.`,
              metrics: [
                { label: "Flag ID", value: target.id },
                { label: "Verdict", value: verdict.toUpperCase() },
                { label: "Signals", value: String(target.signals.length) },
              ],
              destinationLabel: "Open Payout Fraud Queue",
              destinationTarget: "payout-fraud-queue",
            };
          }

          const blockedCount = allFlags.filter((f) => f.status === "blocked").length;
          return {
            ok: true,
            headline: `${openFlags.length} open fraud flag(s) across ${allFlags.length} total cases`,
            detail:
              openFlags.length > 0
                ? `Lead case: ${openFlags[0]?.traderName} ($${openFlags[0]?.amount.toLocaleString()}) — ${openFlags[0]?.signals.join(", ")}.`
                : `All detected structuring, rapid-cycle, and method-reuse signals are resolved (${blockedCount} currently blocked).`,
            metrics: [
              { label: "Open / Escalated", value: String(openFlags.length) },
              { label: "Active Blocked Holds", value: String(blockedCount) },
              { label: "Total Signals Logged", value: String(allFlags.length) },
            ],
            destinationLabel: "Open Payout Fraud Queue",
            destinationTarget: "payout-fraud-queue",
          };
        }

        case "prop_triage_collusion_clusters": {
          const action = String(vals.action ?? "inspect");
          const reason = String(vals.reason ?? "Operator review").trim();
          const clusters = getClusterCases(tenantId);
          const candidates = clusters.filter((c) => c.status === "candidate");

          if (action === "escalate") {
            const strong = candidates.find((c) => c.signals.length >= 2);
            if (!strong) {
              return {
                ok: false,
                headline: "No multi-signal candidate cluster eligible for escalation",
                detail: `${candidates.length} candidate cluster(s) found; escalation requires >= 2 distinct correlation signals.`,
                destinationLabel: "Open Correlation Clusters",
                destinationTarget: "correlation-clusters",
              };
            }
            const ok = escalateCluster(strong.id, actor);
            toast({
              title: ok ? "Cluster escalated to fraud queue" : "Escalation skipped",
              description: `${strong.id} · ${strong.signals.join(", ")}`,
            });
            return {
              ok,
              headline: ok
                ? `Escalated collusion cluster ${strong.id} to Payout Fraud Queue`
                : `Could not escalate cluster ${strong.id}`,
              detail: `Accounts #${strong.accountLogins.join(", #")} · signals: ${strong.signals.join(", ")}.`,
              metrics: [
                { label: "Cluster", value: strong.id },
                { label: "Linked Accounts", value: String(strong.accountIds.length) },
                { label: "Signals", value: strong.signals.join(", ") },
              ],
              destinationLabel: "Open Correlation Clusters",
              destinationTarget: "correlation-clusters",
            };
          }

          if (action === "dismiss" && candidates[0]) {
            dismissCluster(candidates[0].id, reason, actor);
            return {
              ok: true,
              headline: `Dismissed candidate cluster ${candidates[0].id}`,
              detail: `Recorded dismissal note across ${candidates[0].accountLogins.length} linked account(s).`,
              destinationLabel: "Open Correlation Clusters",
              destinationTarget: "correlation-clusters",
            };
          }

          const escalated = clusters.filter((c) => c.status === "escalated").length;
          return {
            ok: true,
            headline: `Detected ${clusters.length} correlation cluster(s) (${candidates.length} candidate)`,
            detail:
              candidates[0]
                ? `Top candidate ${candidates[0].id}: ${candidates[0].signals.join(" + ")} across ${candidates[0].accountLogins.length} account(s).`
                : `${escalated} cluster(s) already escalated into fraud enforcement.`,
            metrics: [
              { label: "Candidate Rings", value: String(candidates.length) },
              { label: "Escalated", value: String(escalated) },
              { label: "Total Clusters", value: String(clusters.length) },
            ],
            destinationLabel: "Open Correlation Clusters",
            destinationTarget: "correlation-clusters",
          };
        }

        case "prop_manage_pre_trade_guardrails": {
          const mode = String(vals.mode ?? "audit");
          const symbol = String(vals.symbol ?? "XAUUSD").trim().toUpperCase() || "XAUUSD";
          const label = String(vals.label ?? "High-Impact Guardrail").trim();

          if (mode === "add_news") {
            const start = new Date(Date.now() + 15 * 60 * 1000).toISOString();
            const end = new Date(Date.now() + 135 * 60 * 1000).toISOString();
            const win = addNewsWindow(
              {
                name: label,
                symbol,
                startTime: start,
                endTime: end,
                severity: "high",
                description: `Copilot scheduled 2h volatility blackout on ${symbol}`,
                enabled: true,
              },
              actor,
            );
            toast({ title: "News blackout scheduled", description: `${win.name} (${symbol})` });
            return {
              ok: true,
              headline: `Added high-impact news window "${win.name}" on ${symbol}`,
              detail: `Trade execution engine blocks ${symbol} entries for the next 2-hour window.`,
              metrics: [
                { label: "Rule ID", value: win.id },
                { label: "Instrument", value: symbol },
                { label: "Severity", value: "HIGH" },
              ],
              destinationLabel: "Open Pre-Trade Restrictions",
              destinationTarget: "pre-trade-restrictions",
            };
          }

          if (mode === "add_symbol_deny") {
            const rule = addSymbolRestriction(
              {
                name: label,
                symbols: symbol,
                action: "deny",
                appliesToPrograms: [],
                reason: `Blocked by ${actor} via Copilot guardrail`,
                enabled: true,
              },
              actor,
            );
            toast({ title: "Symbol deny rule published", description: `${symbol} added to deny list` });
            return {
              ok: true,
              headline: `Blocked new orders on ${symbol} via Pre-Trade Guardrails`,
              detail: `Rule "${rule.name}" active across all challenge and funded programs.`,
              metrics: [
                { label: "Rule ID", value: rule.id },
                { label: "Action", value: "DENY" },
                { label: "Symbols", value: symbol },
              ],
              destinationLabel: "Open Pre-Trade Restrictions",
              destinationTarget: "pre-trade-restrictions",
            };
          }

          const stats = getPreTradeStats();
          return {
            ok: true,
            headline: `Pre-Trade Engine enforcing ${stats.activeNewsWindows} news windows & ${stats.activeSymbolRestrictions} symbol rules`,
            detail: `${stats.activeLeverageTiers} leverage tiers active · ${stats.totalBlockedTrades} trade attempt(s) blocked to date.`,
            metrics: [
              { label: "News Windows", value: String(stats.activeNewsWindows) },
              { label: "Symbol Rules", value: String(stats.activeSymbolRestrictions) },
              { label: "Leverage Tiers", value: String(stats.activeLeverageTiers) },
              { label: "Blocked Trades", value: String(stats.totalBlockedTrades) },
            ],
            destinationLabel: "Open Pre-Trade Restrictions",
            destinationTarget: "pre-trade-restrictions",
          };
        }

        case "prop_audit_drawdown_risk_rules": {
          const action = String(vals.action ?? "audit");
          const configs = getDrawdownConfigs();
          const rules = getRiskRules();
          const alerts = getRiskAlerts();

          if (action === "recalculate") {
            recalculateWatermarks();
            toast({ title: "Watermarks recalculated", description: "Synced trailing equity floors across active accounts." });
            const ddStats = getDrawdownStats();
            return {
              ok: true,
              headline: `Recalculated ${ddStats.totalWatermarks} active drawdown watermark(s)`,
              detail: `${ddStats.trailingConfigs} trailing & ${ddStats.staticConfigs} static configurations active · average DD ${ddStats.averageDrawdownPct.toFixed(2)}%.`,
              metrics: [
                { label: "Watermarks", value: String(ddStats.totalWatermarks) },
                { label: "Trailing Configs", value: String(ddStats.trailingConfigs) },
                { label: "Static Configs", value: String(ddStats.staticConfigs) },
              ],
              destinationLabel: "Open Drawdown Model",
              destinationTarget: "drawdown-model",
            };
          }

          if (action === "toggle_consistency") {
            const consistency = rules.find((r) => r.id === "rule-consistency") ?? rules[0];
            if (consistency) {
              const nextEnabled = !consistency.enabled;
              setRiskRuleEnabled(consistency.id, nextEnabled);
              toast({
                title: nextEnabled ? "Risk rule enabled" : "Risk rule paused",
                description: consistency.name,
              });
              return {
                ok: true,
                headline: `${nextEnabled ? "Enabled" : "Disabled"} risk rule "${consistency.name}"`,
                detail: `Threshold ${consistency.operator} ${consistency.threshold} · severity ${consistency.severity}.`,
                metrics: [
                  { label: "Rule", value: consistency.name },
                  { label: "Status", value: nextEnabled ? "ENABLED" : "DISABLED" },
                  { label: "Enabled Rules", value: `${rules.filter((r) => (r.id === consistency.id ? nextEnabled : r.enabled)).length}/${rules.length}` },
                ],
                destinationLabel: "Open Risk Rule Engine",
                destinationTarget: "risk-rule-engine",
              };
            }
          }

          const ddStats = getDrawdownStats();
          const enabledRules = rules.filter((r) => r.enabled).length;
          const openAlertCount = alerts.filter((a) => a.status === "open").length;
          return {
            ok: true,
            headline: `${enabledRules}/${rules.length} automated risk rules active · ${ddStats.enabledConfigs}/${configs.length} drawdown models enabled`,
            detail: `${ddStats.trailingConfigs} trailing & ${ddStats.staticConfigs} static configs · ${openAlertCount} open automated alert(s).`,
            metrics: [
              { label: "Active Risk Rules", value: `${enabledRules}/${rules.length}` },
              { label: "Open Engine Alerts", value: String(openAlertCount) },
              { label: "Trailing Models", value: String(ddStats.trailingConfigs) },
              { label: "Static Models", value: String(ddStats.staticConfigs) },
            ],
            destinationLabel: "Open Risk Rule Engine",
            destinationTarget: "risk-rule-engine",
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

        case "prop_audit_portfolio_aml_screening": {
          const triggerSweep = Boolean(vals.triggerSweep);
          const acknowledge = Boolean(vals.acknowledgeAlerts);
          let jobId: string | undefined;

          if (triggerSweep) {
            const job = triggerRescreening("portfolio", "manual");
            jobId = job.id;
            recordAudit({
              actor,
              action: "screening.copilot_rescreen",
              entity: "portfolio-screening",
              entityId: job.id,
              summary: `Triggered manual portfolio AML rescreening sweep (${job.id}).`,
              severity: "info",
            });
          }

          let ackCount = 0;
          if (acknowledge) {
            for (const alert of getExpiryAlerts().filter((a) => !a.acknowledgedAt)) {
              acknowledgeExpiryAlert(alert.id, actor);
              ackCount += 1;
            }
          }

          const stats = getScreeningStats();
          if (triggerSweep || ackCount > 0) {
            toast({
              title: triggerSweep ? "Portfolio AML sweep started" : "KYC expiry alerts acknowledged",
              description: jobId ? `Job ${jobId} running across ${stats.totalTraders} screened traders.` : `${ackCount} alert(s) acknowledged.`,
            });
          }

          return {
            ok: true,
            headline: jobId
              ? `Launched Portfolio AML Rescreening Job ${jobId}`
              : `${stats.screenedTraders}/${stats.totalTraders} traders screened · ${stats.openAlerts} expiry alert(s)`,
            detail: `${stats.potentialMatches} potential & ${stats.confirmedMatches} confirmed PEP/sanctions match(es); ${stats.kycExpiringSoon} KYC doc(s) expiring soon.`,
            metrics: [
              { label: "Screened Traders", value: `${stats.screenedTraders}/${stats.totalTraders}` },
              { label: "Match Flags", value: String(stats.potentialMatches + stats.confirmedMatches) },
              { label: "Expiring KYC Alerts", value: String(stats.openAlerts) },
              { label: "Sweep Job", value: jobId ?? `${stats.completedJobs} completed` },
            ],
            destinationLabel: "Open Portfolio Screening",
            destinationTarget: "portfolio-screening",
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

        case "prop_monitor_firm_exposure": {
          const focusSymbol = String(vals.focusSymbol ?? "ALL").toUpperCase();
          const store = createFirmExposureStore({
            includeSimulatedAccounts: Boolean(vals.includeSimulated),
          });
          const topSymbol =
            focusSymbol !== "ALL"
              ? store.symbolExposures.find((s) => s.symbol === focusSymbol) ?? store.symbolExposures[0]
              : [...store.symbolExposures].sort((a, b) => b.grossNotional - a.grossNotional)[0];

          return {
            ok: true,
            headline: `Gross Notional $${store.totalGrossNotional.toLocaleString()} · Net Bias $${store.totalNetNotional.toLocaleString()}`,
            detail: topSymbol
              ? `Top concentration: ${topSymbol.symbol} ($${topSymbol.grossNotional.toLocaleString()} gross · ${topSymbol.direction}) · ${store.hedgedPairs.length} opposing hedged pair(s) flagged across ${store.programLiabilities.length} programs.`
              : `${store.positions.length} open positions monitored.`,
            metrics: [
              { label: "Gross Notional", value: `$${store.totalGrossNotional.toLocaleString()}` },
              { label: "Net Notional", value: `$${store.totalNetNotional.toLocaleString()}` },
              { label: "Hedged Pairs", value: String(store.hedgedPairs.length) },
              { label: "Top Symbol", value: topSymbol?.symbol ?? "N/A" },
            ],
            destinationLabel: "Open Firm Exposure",
            destinationTarget: "firm-exposure",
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

        case "prop_manage_scaling_milestones": {
          const updateFirst = Boolean(vals.updateMilestone1);
          const profitTargetPct = Math.max(5, Math.min(35, Number(vals.profitTargetPct) || 10));
          const milestones = getScalingMilestones();

          if (updateFirst && milestones[0]) {
            updateMilestone(milestones[0].id, { profitTargetPct }, actor);
            toast({
              title: "Scaling milestone updated",
              description: `${milestones[0].name} profit target set to ${profitTargetPct}%.`,
            });
          }

          const stats = getScalingStats();
          return {
            ok: true,
            headline: updateFirst && milestones[0]
              ? `Updated "${milestones[0].name}" target to ${profitTargetPct}%`
              : `${milestones.length} Scaling Milestones configured · Avg split ${stats.averageSplitPct.toFixed(0)}%`,
            detail: `${stats.activeAccounts} account(s) actively progressing toward capital upgrades (${stats.milestonesReached} milestones unlocked).`,
            metrics: [
              { label: "Milestones", value: String(milestones.length) },
              { label: "Scaling Accounts", value: String(stats.activeAccounts) },
              { label: "Milestones Reached", value: String(stats.milestonesReached) },
            ],
            destinationLabel: "Open Scaling Plan",
            destinationTarget: "scaling-plan",
          };
        }

        case "prop_manage_commercial_coupons": {
          const createCoupon = Boolean(vals.createCoupon);
          const code = String(vals.code ?? "LAUNCH20").trim().toUpperCase() || "LAUNCH20";
          const discountPct = Math.max(5, Math.min(80, Number(vals.discountPct) || 20));
          const maxUses = Math.max(10, Number(vals.maxUses) || 250);

          if (createCoupon) {
            const existing = getCoupons().find((c) => c.code.toUpperCase() === code);
            if (!existing) {
              addCoupon(
                {
                  code,
                  description: `${discountPct}% Challenge Promo launched by ${actor}`,
                  discountType: "percentage",
                  discountValue: discountPct,
                  maxUses,
                  applicablePrograms: [],
                  enabled: true,
                },
                actor,
              );
              toast({
                title: `Promo coupon ${code} created`,
                description: `${discountPct}% off · max ${maxUses} redemptions.`,
              });
            }
          }

          const stats = getCommercialStats();
          return {
            ok: true,
            headline: createCoupon
              ? `Coupon ${code} (${discountPct}% off) active in Challenge Checkout`
              : `${stats.activeCoupons} active coupon(s) · ${stats.freeRetriesIssued} free retries issued`,
            detail: `${stats.totalCouponUses} total redemptions, ${stats.feeCreditsApplied} fee credits, and ${stats.refundsApplied} refunds logged.`,
            metrics: [
              { label: "Active Coupons", value: String(stats.activeCoupons) },
              { label: "Coupon Uses", value: String(stats.totalCouponUses) },
              { label: "Free Retries", value: String(stats.freeRetriesIssued) },
            ],
            destinationLabel: "Open Commercial Policy",
            destinationTarget: "challenge-commercial-policy",
          };
        }

        case "prop_operate_competitions": {
          const action = String(vals.action ?? "status");
          const comps = getOperatorCompetitions();

          if (action === "start_upcoming") {
            const upcoming = comps.find((c) => c.status === "upcoming");
            if (upcoming) {
              startCompetition(upcoming.id);
              toast({ title: "Competition started", description: `${upcoming.name} is now active.` });
              return {
                ok: true,
                headline: `Started competition "${upcoming.name}"`,
                detail: `Leaderboard tracking live for ${upcoming.participants} entrants ($${upcoming.prizePool.toLocaleString()} prize pool).`,
                metrics: [
                  { label: "Competition", value: upcoming.name },
                  { label: "Entrants", value: String(upcoming.participants) },
                  { label: "Prize Pool", value: `$${upcoming.prizePool.toLocaleString()}` },
                ],
                destinationLabel: "Open Competitions",
                destinationTarget: "competitions",
              };
            }
          } else if (action === "toggle_pause") {
            const active = comps.find((c) => c.status === "active");
            if (active) {
              toggleCompetitionPause(active.id);
              toast({
                title: active.paused ? "Competition resumed" : "Competition paused",
                description: active.name,
              });
              return {
                ok: true,
                headline: `${active.paused ? "Resumed" : "Paused"} "${active.name}"`,
                detail: `Leaderboard scoring state toggled by ${actor}.`,
                destinationLabel: "Open Competitions",
                destinationTarget: "competitions",
              };
            }
          } else if (action === "close_registration") {
            const openReg = comps.find((c) => c.registrationOpen);
            if (openReg) {
              closeCompetitionRegistration(openReg.id);
              toast({ title: "Registration closed", description: openReg.name });
              return {
                ok: true,
                headline: `Closed registration for "${openReg.name}"`,
                detail: `Locked roster at ${openReg.participants} entrants.`,
                destinationLabel: "Open Competitions",
                destinationTarget: "competitions",
              };
            }
          }

          const activeCount = comps.filter((c) => c.status === "active").length;
          const totalPool = comps.reduce((s, c) => s + c.prizePool, 0);
          const totalEntrants = comps.reduce((s, c) => s + c.participants, 0);
          return {
            ok: true,
            headline: `${comps.length} competitions managed (${activeCount} live · $${totalPool.toLocaleString()} prize pool)`,
            detail: `${totalEntrants.toLocaleString()} total entrants across active, upcoming, and completed firm brackets.`,
            metrics: [
              { label: "Active", value: String(activeCount) },
              { label: "Total Entrants", value: totalEntrants.toLocaleString() },
              { label: "Combined Pool", value: `$${totalPool.toLocaleString()}` },
            ],
            destinationLabel: "Open Competitions",
            destinationTarget: "competitions",
          };
        }

        case "prop_review_accounts_traders": {
          const phaseFilter = String(vals.phaseFilter ?? "all");
          const traders = getTenantTraders(tenantId);
          const accounts = getTenantAccounts(tenantId).filter(
            (a) => phaseFilter === "all" || a.phase === phaseFilter,
          );
          const challenges = getTenantChallenges(tenantId);
          const positions = getTenantPositions(tenantId);
          const floatingPnl = positions.reduce((s, p) => s + p.pnl, 0);
          const breached = accounts.filter((a) => a.status === "breached").length;

          return {
            ok: true,
            headline: `${accounts.length} ${phaseFilter === "all" ? "" : `${phaseFilter} `}account(s) across ${traders.length} traders`,
            detail: `${positions.length} open position(s) (floating P&L ${floatingPnl >= 0 ? "+" : "-"}$${Math.abs(floatingPnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}) · ${challenges.filter((c) => c.status === "in-progress").length} evaluations in progress · ${breached} breached.`,
            metrics: [
              { label: "Accounts", value: String(accounts.length) },
              { label: "Active Traders", value: String(traders.filter((t) => t.status === "active").length) },
              { label: "Open Positions", value: String(positions.length) },
              { label: "Floating P&L", value: `${floatingPnl >= 0 ? "+" : "-"}$${Math.abs(floatingPnl).toFixed(0)}` },
            ],
            destinationLabel: "Open Trading Accounts",
            destinationTarget: "trading-accounts",
          };
        }

        case "prop_resolve_trader_appeals": {
          const action = String(vals.action ?? "inspect");
          const reason = String(vals.reason ?? "Verified feed logs during dispute window").trim();
          const allAppeals = getAppeals();
          const open = allAppeals.filter((a) => a.status === "open" || a.status === "under-review");

          if (action === "accepted" || action === "rejected") {
            const target = open[open.length - 1] ?? open[0];
            if (!target) {
              return {
                ok: true,
                headline: "Appeals queue is empty",
                detail: `No open outage claims or breach-dispute appeals remain in ${tenantName}.`,
                metrics: [
                  { label: "Total Appeals", value: String(allAppeals.length) },
                  { label: "Open Queue", value: "0" },
                ],
                destinationLabel: "Open Appeals Queue",
                destinationTarget: "appeals-queue",
              };
            }
            const decided = decideAppeal(tenantId, target.id, action, reason);
            toast({
              title: `Appeal ${action}`,
              description: `${target.id} (${target.kind}) ${action}.`,
            });
            return {
              ok: Boolean(decided),
              headline: `${action === "accepted" ? "Accepted" : "Rejected"} appeal ${target.id} (${target.accountId})`,
              detail:
                action === "accepted"
                  ? "Verdict published to trader inbox and any linked open hard-breach alert was reversed."
                  : `Rejection recorded with reason: "${reason}".`,
              metrics: [
                { label: "Appeal ID", value: target.id },
                { label: "Kind", value: target.kind },
                { label: "Verdict", value: action.toUpperCase() },
              ],
              destinationLabel: "Open Appeals Queue",
              destinationTarget: "appeals-queue",
            };
          }

          return {
            ok: true,
            headline: `${open.length} open appeal(s) waiting for operator verdict`,
            detail:
              open[0]
                ? `Next in queue: ${open[0].id} (${open[0].kind} · account ${open[0].accountId}).`
                : `No pending trader appeals; ${allAppeals.length} historical appeal(s) logged.`,
            metrics: [
              { label: "Open Queue", value: String(open.length) },
              { label: "Total Logged", value: String(allAppeals.length) },
            ],
            destinationLabel: "Open Appeals Queue",
            destinationTarget: "appeals-queue",
          };
        }

        case "prop_triage_support_crm_growth": {
          const focus = String(vals.focus ?? "all");
          const tickets = getTenantTickets(tenantId);
          const openTickets = tickets.filter((t) => t.status === "open" || t.status === "in-progress");
          const urgentTickets = openTickets.filter((t) => t.priority === "urgent" || t.priority === "high").length;
          const contacts = getTenantContacts(tenantId);
          const pipelineValue = contacts.reduce((s, c) => s + c.value, 0);
          const campaigns = getTenantCampaigns(tenantId);
          const campaignRevenue = campaigns.reduce((s, c) => s + c.revenue, 0);
          const affiliates = getTenantAffiliates(tenantId);
          const pendingComm = affiliates.reduce((s, a) => s + a.commissionPending, 0);

          const destinationTarget =
            focus === "crm"
              ? "crm"
              : focus === "marketing"
                ? "marketing-campaigns"
                : focus === "affiliates"
                  ? "affiliates"
                  : "support-tickets";

          return {
            ok: true,
            headline: `${openTickets.length} open tickets (${urgentTickets} urgent/high) · $${pipelineValue.toLocaleString()} CRM pipeline`,
            detail: `Campaign revenue $${campaignRevenue.toLocaleString()} across ${campaigns.length} campaigns · ${affiliates.length} affiliates ($${pendingComm.toLocaleString()} pending payout).`,
            metrics: [
              { label: "Open Tickets", value: `${openTickets.length} (${urgentTickets} prio)` },
              { label: "CRM Contacts", value: String(contacts.length) },
              { label: "Campaign Rev", value: `$${campaignRevenue.toLocaleString()}` },
              { label: "Affiliate Due", value: `$${pendingComm.toLocaleString()}` },
            ],
            destinationLabel:
              focus === "crm"
                ? "Open CRM Overview"
                : focus === "marketing"
                  ? "Open Campaigns"
                  : focus === "affiliates"
                    ? "Open Affiliates"
                    : "Open Support Tickets",
            destinationTarget,
          };
        }

        case "prop_audit_accounting_security": {
          const enforceStrict2fa = Boolean(vals.enforceStrict2fa);
          if (enforceStrict2fa) {
            updatePolicy(
              "twoFactorPolicy",
              { enabled: true, enforceForAllRoles: true },
              actor,
            );
            toast({
              title: "Mandatory 2FA enforced",
              description: "Required 2FA enabled across all operator roles.",
            });
          }

          const txs = getTenantTransactions(tenantId);
          const pendingTxs = txs.filter((t) => t.status === "pending").length;
          const totalAmount = txs.reduce((s, t) => s + Math.abs(t.amount), 0);
          const auditCount = getTenantAudit(tenantId).length;
          const secState = getSecurityState();
          const secStats = getSecurityStats();

          return {
            ok: true,
            headline: enforceStrict2fa
              ? `Enforced mandatory 2FA · ${txs.length} ledger items (${pendingTxs} pending)`
              : `${txs.length} ledger transactions ($${totalAmount.toLocaleString()}) · ${auditCount} audit entries`,
            detail: `2FA ${secState.twoFactorPolicy.enforceForAllRoles ? "enforced for all roles" : "enforced for admin/super-admin"} · IP allowlist ${secState.ipPolicy.enabled ? "ON" : "OFF"} · ${secStats.criticalEvents} critical security event(s).`,
            metrics: [
              { label: "Pending Reconcile", value: String(pendingTxs) },
              { label: "Audit Entries", value: String(auditCount) },
              {
                label: "2FA Coverage",
                value: secState.twoFactorPolicy.enforceForAllRoles ? "All Roles" : "Admins",
              },
              { label: "Security Alerts", value: String(secStats.criticalEvents + secStats.warningEvents) },
            ],
            destinationLabel: "Open Operator Security",
            destinationTarget: "operator-security",
          };
        }

        case "prop_manage_team_roles": {
          const action = String(vals.action ?? "view_roster");
          const store = getTeamRolesStoreSnapshot();

          if (action === "create_role") {
            const roleName = String(vals.roleName ?? "Operations Sub-Admin").trim() || "Operations Sub-Admin";
            const roleType = isValidPropRoleType(vals.roleType) ? vals.roleType : "sub-admin";
            const presetRaw = String(vals.preset ?? "sub-admin");
            const validPresets: PropPermissionPresetId[] = [
              "full-rw",
              "sub-admin",
              "risk-ops",
              "finance-ops",
              "support-ops",
              "read-only",
              "none",
            ];
            const preset: PropPermissionPresetId = validPresets.includes(
              presetRaw as PropPermissionPresetId,
            )
              ? (presetRaw as PropPermissionPresetId)
              : "sub-admin";
            const permissions = buildPropPermissionsPreset(preset);
            const input = {
              name: roleName,
              description: `${PROP_ROLE_TYPE_META[roleType].label} created via Copilot by ${actor}.`,
              roleType,
              color: PROP_ROLE_TYPE_META[roleType].defaultColor,
              permissions,
            };
            const check = validatePropRoleInput(input, store.roles);
            if (!check.valid) {
              return {
                ok: false,
                headline: `Could not create role "${roleName}"`,
                detail: check.errors.join(" "),
                destinationLabel: "Open Roles & Access",
                destinationTarget: "team-roles?tab=roles",
              };
            }
            const created = createCustomRole(input);
            const cov = computePropRoleCoverage(created);
            recordAudit({
              action: "Created prop firm role",
              entity: "role",
              entityId: created.id,
              module: "settings",
              summary: `${created.name} (${PROP_ROLE_TYPE_META[created.roleType].label}) — ${cov.readCount}R / ${cov.writeCount}W via Copilot`,
              severity: created.roleType === "super-admin" ? "warning" : "info",
            });
            toast({
              title: `Role "${created.name}" created`,
              description: `${cov.readCount}/${cov.totalModules} Read · ${cov.writeCount}/${cov.totalModules} Write access configured.`,
            });
            return {
              ok: true,
              headline: `Created "${created.name}" (${PROP_ROLE_TYPE_META[created.roleType].label})`,
              detail: `Configured with ${cov.readCount}/${cov.totalModules} Read and ${cov.writeCount}/${cov.totalModules} Write permissions across ${tenantName}.`,
              metrics: [
                { label: "Role Type", value: PROP_ROLE_TYPE_META[created.roleType].shortLabel },
                { label: "Read Modules", value: `${cov.readCount}/${cov.totalModules}` },
                { label: "Write Modules", value: `${cov.writeCount}/${cov.totalModules}` },
              ],
              destinationLabel: "Open Roles & Access",
              destinationTarget: "team-roles?tab=roles",
            };
          }

          if (action === "invite_staff") {
            const staffName = String(vals.staffName ?? "Jordan Blake").trim() || "Jordan Blake";
            const staffEmail = String(vals.staffEmail ?? "").trim().toLowerCase();
            const roleType = isValidPropRoleType(vals.roleType) ? vals.roleType : "sub-admin";
            const matchedRole =
              store.roles.find((r) => r.roleType === roleType) ?? store.roles[0]!;
            const check = validateStaffInviteInput(
              {
                name: staffName,
                email: staffEmail,
                roleId: matchedRole.id,
                tenantAccess: `${tenantName} Operations Desk`,
                tenantId,
              },
              store.staff,
              store.roles,
            );
            if (!check.valid) {
              return {
                ok: false,
                headline: "Staff invitation blocked",
                detail: check.errors.join(" "),
                destinationLabel: "Open Team & Access",
                destinationTarget: "team-roles",
              };
            }
            const invited = inviteStaffMember({
              name: staffName,
              email: staffEmail,
              roleId: matchedRole.id,
              tenantAccess: `${tenantName} Operations Desk`,
              tenantId,
            });
            recordAudit({
              action: "Invited prop firm operator",
              entity: "staff",
              entityId: invited.id,
              module: "settings",
              summary: `${invited.name} (${invited.email}) assigned ${invited.roleName} via Copilot`,
              severity: "info",
            });
            toast({
              title: "Staff invitation sent",
              description: `${invited.name} invited as ${invited.roleName}.`,
            });
            return {
              ok: true,
              headline: `Invited ${invited.name} as ${invited.roleName}`,
              detail: `2FA onboarding invite dispatched to ${invited.email} scoped to ${invited.tenantAccess}.`,
              metrics: [
                { label: "Operator", value: invited.name },
                { label: "Assigned Role", value: invited.roleName },
                { label: "Status", value: "INVITED" },
              ],
              destinationLabel: "Open Staff Roster",
              destinationTarget: "team-roles",
            };
          }

          if (action === "audit_matrix") {
            const totalGaps = store.roles.reduce(
              (sum, r) => sum + computePropEntitlementGaps(r, runtime.enabledModules).length,
              0,
            );
            const privilegedRoles = store.roles.filter((r) =>
              r.permissions.some(
                (p) => p.canWrite && ["settings", "payouts", "risk"].includes(p.moduleId),
              ),
            ).length;
            return {
              ok: true,
              headline: `Audited ${store.roles.length} RBAC roles across 12 modules (${privilegedRoles} privileged write roles)`,
              detail: `${totalGaps} entitlement gap(s) detected against ${tenantName}'s ${runtime.enabledModules.length} enabled modules.`,
              metrics: [
                { label: "Defined Roles", value: String(store.roles.length) },
                { label: "Privileged Write", value: String(privilegedRoles) },
                { label: "Entitlement Gaps", value: String(totalGaps) },
              ],
              destinationLabel: "Open Permission Matrix",
              destinationTarget: "team-roles?tab=matrix",
            };
          }

          const activeCount = store.staff.filter((s) => s.status === "active").length;
          const invitedCount = store.staff.filter((s) => s.status === "invited").length;
          const platformCount = store.roles.filter((r) => r.source === "platform").length;
          return {
            ok: true,
            headline: `${store.staff.length} staff operators · ${store.roles.length} granular RBAC roles`,
            detail: `${activeCount} active, ${invitedCount} pending invite(s), and ${platformCount} Platform-synced role template(s) configured for ${tenantName}.`,
            metrics: [
              { label: "Active Staff", value: String(activeCount) },
              { label: "Pending Invites", value: String(invitedCount) },
              { label: "Defined Roles", value: String(store.roles.length) },
            ],
            destinationLabel: "Open Team & Access",
            destinationTarget: "team-roles",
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
    [actor, effectivePolicy, runtime.enabledModules, tenantConfig.defaultScoringMetric, tenantId, tenantName],
  );

  const onNavigateDestination = useCallback(
    (target: string) => {
      if (!target) return;
      const [viewId, qs] = target.split("?");
      if (qs) {
        const params = Object.fromEntries(new URLSearchParams(qs));
        navigate(viewId, params);
      } else {
        navigate(viewId);
      }
    },
    [navigate],
  );

  const canRisk = hasPermission(user, "risk.read") || hasPermission(user, "breach.read");
  const canPayouts = hasPermission(user, "payout.read");
  const canKyc = hasPermission(user, "kyc.read");
  const canSupport = hasPermission(user, "support.read");
  const canMarketing = hasPermission(user, "marketing.read") || hasPermission(user, "affiliate.read");
  const canManageSettings = hasPermission(user, "settings.manage");

  const contextSelectors: CopilotContextSelector[] = useMemo(() => {
    const options: Array<{ value: string; label: string }> = [];
    if (canManageSettings) {
      options.push({ value: "all", label: `${tenantName} · Full Prop Desk` });
      options.push({ value: "arena", label: "Battle Arena & Competitions" });
    }
    if (canRisk) {
      options.push({ value: "risk", label: "Risk, Fraud & Collusion" });
    }
    if (canPayouts || canKyc) {
      options.push({ value: "payouts", label: "Withdrawals, Split Holds & KYC" });
    }
    if (canSupport || canMarketing || canManageSettings) {
      options.push({ value: "growth", label: "Challenges, CRM & Support" });
    }
    if (options.length === 0) {
      options.push({ value: "all", label: `${tenantName} · ${roleProfile.label}` });
    }
    const activeVal = options.some((o) => o.value === focusDesk) ? focusDesk : options[0].value;
    return [
      {
        id: "prop-desk-lens",
        label: "Desk focus",
        value: activeVal,
        options,
        onChange: (val) => setFocusDesk(val),
        modes: ["chat", "analyze", "review"],
      },
    ];
  }, [focusDesk, tenantName, canManageSettings, canRisk, canPayouts, canKyc, canSupport, canMarketing, roleProfile.label]);

  const deskLabelMap: Record<string, string> = {
    all: "Full Prop Desk",
    arena: "Battle Arena & Competitions",
    risk: "Risk, Fraud & Collusion",
    payouts: "Withdrawals, Split Holds & KYC",
    growth: "Challenges, CRM & Support",
  };
  const focusDeskLabel = deskLabelMap[focusDesk] ?? roleProfile.label;

  const liveSnapshots: Partial<Record<CopilotModeId, CopilotLiveSnapshot>> = useMemo(() => {
    const totalPendingUsd = pendingPayouts.reduce((s, p) => s + p.amount, 0);
    const comps = getOperatorCompetitions();
    const tickets = getTenantTickets(tenantId).filter(
      (t) => t.status === "open" || t.status === "in-progress",
    );
    const analyzeSnapshot: CopilotLiveSnapshot =
      focusDesk === "arena" && canManageSettings
        ? {
            title: `${tenantName} · Battle Arena & Competitions`,
            subtitle: effectivePolicy.crossChallengeEnabled
              ? "Cross-Challenge Open + Same-Challenge"
              : "Same-Challenge Mirror only",
            freshnessLabel: "Live · Arena & tournament state",
            metrics: [
              { label: "Live Duels", value: String(liveDuelsCount), tone: "positive" },
              { label: "Max Entry Cap", value: `$${effectivePolicy.effectiveMaxEntryFeeUsd}` },
              { label: "House Rake", value: `${tenantConfig.defaultRakePct}%` },
              { label: "Competitions", value: String(comps.length) },
            ],
          }
        : focusDesk === "risk" && canRisk
          ? {
              title: `${tenantName} · Risk, Fraud & Collusion Desk`,
              subtitle: `${openBreaches.length} open breaches · ${openFraudFlags.length} fraud flags · ${openClusterCount} clusters`,
              freshnessLabel:
                openBreaches.length + openFraudFlags.length > 0 ? "Needs triage" : "All clear",
              metrics: [
                {
                  label: "Open Breaches",
                  value: String(openBreaches.length),
                  tone: openBreaches.length > 0 ? "danger" : "positive",
                },
                {
                  label: "Fraud Flags",
                  value: String(openFraudFlags.length),
                  tone: openFraudFlags.length > 0 ? "warning" : "positive",
                },
                { label: "Collusion Rings", value: String(openClusterCount) },
                { label: "Open Appeals", value: String(openAppeals.length) },
              ],
            }
          : focusDesk === "payouts" && (canPayouts || canKyc)
            ? {
                title: `${tenantName} · Withdrawals, Holds & KYC`,
                subtitle: `${pendingPayouts.length} payout(s) & ${pendingKyc.length} KYC check(s) queued`,
                freshnessLabel: "Live · Settlement & AML synced",
                metrics: [
                  {
                    label: "Pending Payouts",
                    value: String(pendingPayouts.length),
                    tone: pendingPayouts.length > 0 ? "warning" : "positive",
                  },
                  { label: "Pending Value", value: `$${totalPendingUsd.toLocaleString()}` },
                  { label: "Split Holds", value: String(getProfitSplitStats().firstPayoutHoldsActive) },
                  { label: "KYC Waiting", value: String(pendingKyc.length) },
                ],
              }
            : focusDesk === "growth"
              ? {
                  title: `${tenantName} · ${canSupport && !canMarketing ? "Support & Trader Desk" : "Challenges, CRM & Support"}`,
                  subtitle: canSupport
                    ? `${tickets.length} open tickets · ${firmStats.fundedAccounts} funded accounts`
                    : `${getCommercialStats().activeCoupons} active coupons · ${firmStats.fundedAccounts} funded accounts`,
                  freshnessLabel: "Live · Operational snapshot",
                  metrics: [
                    { label: "Funded Accounts", value: String(firmStats.fundedAccounts), tone: "positive" },
                    ...(canMarketing || canManageSettings
                      ? [{ label: "Active Coupons", value: String(getCommercialStats().activeCoupons) }]
                      : []),
                    ...(canSupport || canManageSettings
                      ? [{ label: "Open Tickets", value: String(tickets.length) }]
                      : []),
                    ...(canManageSettings || canMarketing
                      ? [{ label: "Profit Margin", value: `${firmStats.profitMargin.toFixed(1)}%` }]
                      : []),
                  ],
                }
              : {
                  title: `${tenantName} · ${focusDeskLabel}`,
                  subtitle: effectivePolicy.crossChallengeEnabled
                    ? "Cross-Challenge Enabled"
                    : "Same-Challenge Only",
                  freshnessLabel: "Live · All firm stores synced",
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

    const briefingMetrics: CopilotLiveSnapshot["metrics"] = [];
    if (canRisk) {
      briefingMetrics.push({
        label: "Open Breaches",
        value: String(openBreaches.length),
        tone: openBreaches.length > 0 ? "danger" : "positive",
      });
    }
    if (canPayouts) {
      briefingMetrics.push({
        label: "Pending Payouts",
        value: String(pendingPayouts.length),
        tone: pendingPayouts.length > 0 ? "warning" : "default",
      });
    }
    if (canRisk || canPayouts) {
      briefingMetrics.push({
        label: "Fraud + Clusters",
        value: String(openFraudFlags.length + openClusterCount),
      });
    }
    if (canKyc || canRisk) {
      briefingMetrics.push({
        label: "Appeals + KYC",
        value: String(openAppeals.length + pendingKyc.length),
      });
    }
    if (canSupport) {
      briefingMetrics.push({
        label: "Open Tickets",
        value: String(tickets.length),
        tone: tickets.length > 0 ? "warning" : "positive",
      });
    }

    return {
      analyze: analyzeSnapshot,
      briefing: {
        title: `${tenantName} · ${roleProfile.label} Queues`,
        subtitle: "Open items matching your role permissions",
        freshnessLabel:
          briefingMetrics.length > 0 ? "Role-scoped queues" : "Queues clear",
        metrics: briefingMetrics.slice(0, 4),
      },
      review: {
        title: `${tenantName} · ${focusDeskLabel}`,
        subtitle: `${firmStats.totalAccounts} active & evaluation accounts`,
        freshnessLabel: "Fresh snapshot checked",
        metrics: [
          ...(canPayouts || canManageSettings
            ? [
                {
                  label: "Pending Payout $",
                  value: `$${totalPendingUsd.toLocaleString()}`,
                },
                { label: "Payout Ratio", value: `${firmStats.payoutRatio.toFixed(1)}%` },
              ]
            : []),
          ...(canRisk || canManageSettings
            ? [{ label: "Open Breaches", value: String(openBreaches.length) }]
            : []),
          ...(canSupport
            ? [{ label: "Open Tickets", value: String(tickets.length) }]
            : []),
          { label: "Funded Accounts", value: String(firmStats.fundedAccounts) },
        ].slice(0, 4),
      },
    };
  }, [
    focusDesk,
    focusDeskLabel,
    tenantId,
    tenantName,
    effectivePolicy,
    tenantConfig.defaultRakePct,
    firmStats,
    liveDuelsCount,
    openBreaches,
    pendingPayouts,
    pendingKyc,
    openFraudFlags,
    openAppeals,
    openClusterCount,
    canManageSettings,
    canRisk,
    canPayouts,
    canKyc,
    canSupport,
    canMarketing,
    roleProfile.label,
  ]);

  const briefingView: CopilotBriefingView = useMemo(() => {
    const categories = ["All"];
    const items: CopilotBriefingView["items"] = [];

    if (canRisk) {
      categories.push("Breaches");
      for (const b of openBreaches.slice(0, 5)) {
        items.push({
          id: b.id,
          timeLabel: b.severity,
          dateLabel: b.accountId,
          category: "Breaches",
          badgeText: `Breach · ${b.type}`,
          badgeTone: b.severity === "critical" ? "high" : "medium",
          title: `${b.traderName} — ${b.rule}`,
          meta: `Account ${b.accountId} · Triggered ${b.triggeredAt}`,
          actionLabel: "Scan breach",
          actionPrompt: `Scan open ${b.type.includes("daily") ? "daily drawdown" : "max drawdown"} breaches and inspect risk rules`,
        });
      }
    }

    if (canPayouts) {
      categories.push("Payouts");
      for (const p of pendingPayouts.slice(0, 5)) {
        items.push({
          id: p.id,
          timeLabel: `$${p.amount.toLocaleString()}`,
          dateLabel: p.method,
          category: "Payouts",
          badgeText: `Payout · ${p.status}`,
          badgeTone: p.amount >= 3000 ? "high" : "medium",
          title: `${p.traderName} requested $${p.amount.toLocaleString()} (${p.profitSplit}% split)`,
          meta: `${p.accountName ?? "Funded account"} · Ref ${p.reference} · Rail ${p.method}`,
          actionLabel: "Inspect payout",
          actionPrompt: `Triage pending payout ${p.reference} for ${p.traderName}`,
        });
      }
    }

    if (canRisk || canPayouts) {
      categories.push("Fraud & Clusters");
      for (const f of openFraudFlags.slice(0, 4)) {
        items.push({
          id: f.id,
          timeLabel: f.status,
          dateLabel: `$${f.amount.toLocaleString()}`,
          category: "Fraud & Clusters",
          badgeText: `Fraud · ${f.signals[0] ?? "flag"}`,
          badgeTone: "high",
          title: `${f.traderName} flagged (${f.signals.join(", ")})`,
          meta: `${f.reference} · Account ${f.accountLogin}`,
          actionLabel: "Review fraud",
          actionPrompt: "Review payout fraud queue for structuring and rapid-cycle abuse flags",
        });
      }
    }

    if (canRisk || canSupport) {
      categories.push("Appeals");
      for (const a of openAppeals.slice(0, 4)) {
        items.push({
          id: a.id,
          timeLabel: a.kind,
          dateLabel: a.accountId,
          category: "Appeals",
          badgeText: `Appeal · ${a.status}`,
          badgeTone: "medium",
          title: `${a.id} · Account ${a.accountId}`,
          meta: a.notes ?? "Outage / breach dispute appeal waiting for verdict",
          actionLabel: "Review appeal",
          actionPrompt: "Review open outage claims and breach-dispute appeals in queue",
        });
      }
    }

    if (canKyc) {
      categories.push("KYC");
      for (const k of pendingKyc.slice(0, 4)) {
        items.push({
          id: k.id,
          timeLabel: k.riskLevel,
          dateLabel: k.country,
          category: "KYC",
          badgeText: `KYC · ${k.status}`,
          badgeTone: k.riskLevel === "high" ? "high" : "low",
          title: `${k.traderName} (${k.documentType})`,
          meta: `Submitted ${k.submittedAt} · ${k.country} · Risk tier ${k.riskLevel}`,
          actionLabel: "Inspect KYC",
          actionPrompt: `Check pending ${k.riskLevel === "high" ? "high risk " : ""}KYC verifications holding funded payouts`,
        });
      }
    }

    if (canSupport) {
      const openTickets = getTenantTickets(tenantId).filter(
        (t) => t.status === "open" || t.status === "in-progress",
      );
      categories.push("Support");
      for (const t of openTickets.slice(0, 5)) {
        items.push({
          id: t.id,
          timeLabel: t.priority,
          dateLabel: t.category,
          category: "Support",
          badgeText: `Ticket · ${t.status}`,
          badgeTone: t.priority === "urgent" || t.priority === "high" ? "high" : "medium",
          title: `${t.subject}`,
          meta: `${t.traderName} · ${t.category}`,
          actionLabel: "Summarize ticket",
          actionPrompt: `Summarize support ticket "${t.subject}" for ${t.traderName}`,
        });
      }
    }

    const externalTarget = canRisk
      ? "breaches"
      : canPayouts
        ? "payouts-pending"
        : canSupport
          ? "support-tickets"
          : "overview";
    const externalLabel = canRisk
      ? "Open Breaches Queue"
      : canPayouts
        ? "Open Pending Payouts"
        : canSupport
          ? "Open Support Tickets"
          : "Open Overview";

    return {
      title: `${roleProfile.label} operational queues`,
      subtitle: `Live items scoped to your ${roleProfile.accessScope.toLowerCase()}.`,
      searchPlaceholder: "Filter open items…",
      sourceLabel: `${tenantName} · ${roleProfile.label}`,
      categories,
      externalLabel,
      externalTarget,
      items,
    };
  }, [
    tenantId,
    tenantName,
    openBreaches,
    pendingPayouts,
    openFraudFlags,
    openAppeals,
    pendingKyc,
    canRisk,
    canPayouts,
    canKyc,
    canSupport,
    roleProfile.label,
    roleProfile.accessScope,
  ]);

  const contextChips = useMemo(() => {
    const chips: Array<{ label: string; value: string }> = [];
    if (canPayouts) chips.push({ label: "Pending Payouts", value: String(pendingPayouts.length) });
    if (canRisk) chips.push({ label: "Open Breaches", value: String(openBreaches.length) });
    if (canRisk || canPayouts) {
      chips.push({ label: "Fraud & Appeals", value: String(openFraudFlags.length + openAppeals.length) });
    }
    if (canKyc) chips.push({ label: "KYC Backlog", value: String(pendingKyc.length) });
    if (canSupport && chips.length < 4) {
      const openTickets = getTenantTickets(tenantId).filter(
        (t) => t.status === "open" || t.status === "in-progress",
      ).length;
      chips.push({ label: "Open Tickets", value: String(openTickets) });
    }
    if (chips.length === 0) {
      chips.push({ label: "Funded Accounts", value: String(firmStats.fundedAccounts) });
    }
    return chips.slice(0, 4);
  }, [
    canPayouts,
    canRisk,
    canKyc,
    canSupport,
    pendingPayouts.length,
    openBreaches.length,
    openFraudFlags.length,
    openAppeals.length,
    pendingKyc.length,
    tenantId,
    firmStats.fundedAccounts,
  ]);

  return {
    role: "prop_admin",
    roleLabel: roleProfile.label,
    headline: `${tenantName} · ${roleProfile.label} Copilot`,
    description: roleProfile.summary,
    contextChips,
    planningContext,
    contextSelectors,
    liveSnapshots,
    briefingView,
    onExecutePlan,
    onNavigateDestination,
  };
}
