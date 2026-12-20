"use client";

/**
 * Live Tenant- and Role-Scoped Sidebar Badge Synchronizer
 *
 * Mounted once inside `AppShell`. Subscribes to every operational queue store
 * and atomically updates `nav-badges` whenever:
 * - the app boots (so Pendings, Payouts, KYC, Risk, Support, and Evaluations
 *   show accurate live counts on first paint — never waiting for a page visit),
 * - the active firm/tenant or signed-in operator role changes, or
 * - any payout, KYC, risk case, breach, ticket, evaluation, challenge override,
 *   or cross-app trader submission mutates.
 */

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useLifecycleLog } from "@pfaas/lifecycle";
import {
  getSharedSupportTicketsVersion,
  listSharedSupportTickets,
  subscribeSharedSupportTickets,
} from "@pfaas/platform-core";
import { usePlatform } from "./platform-context";
import {
  getTenantAffiliates,
  getTenantBreaches,
  getTenantChallenges,
  getTenantKyc,
  getTenantPayouts,
  getTenantTickets,
} from "./mock-data";
import { moduleRegistry } from "./module-registry";
import { hasPermission } from "./permission-engine";
import { resolveDomainRouteMeta } from "./prop-role-workspace";
import { useCrossAppIntake } from "./cross-app-intake";
import { setNavBadges } from "./nav-badges";
import { computeSidebarBadgeMap } from "./pending-counts";
import { isModuleEnabledSafe } from "@/components/platform/guard-utils";
import { effectivePayoutStatus, usePayoutVersion } from "@/modules/payouts/payout-store";
import { effectiveKycStatus, useKycVersion } from "@/modules/kyc/kyc-store";
import { effectiveBreachStatus, useBreachVersion } from "@/modules/risk/breach-store";
import { getRiskCases, useRiskCaseVersion } from "@/modules/risk/risk-case-store";
import {
  effectiveTicketStatus,
  getCreatedTickets,
  useTicketVersion,
} from "@/modules/support/support-store";
import { getEvaluations, useEvaluationVersion } from "@/modules/trading/evaluation-store";
import {
  effectiveChallenge,
  useChallengeOverrideVersion,
} from "@/modules/challenges/challenge-override-store";

export function useSyncSidebarBadges(): void {
  const { runtime, tenant, user } = usePlatform();
  const tid = runtime.tenant?.id ?? tenant.id ?? "platform";

  const payoutVersion = usePayoutVersion();
  const kycVersion = useKycVersion();
  const breachVersion = useBreachVersion();
  const riskCaseVersion = useRiskCaseVersion();
  const ticketVersion = useTicketVersion();
  const evaluationVersion = useEvaluationVersion();
  const challengeOverrideVersion = useChallengeOverrideVersion();
  const lifecycleVersion = useLifecycleLog().length;
  const sharedTicketsVersion = useSyncExternalStore(
    subscribeSharedSupportTickets,
    getSharedSupportTicketsVersion,
    () => 0,
  );
  const { purchases, provisioning, escalations, methodChanges, pauses } =
    useCrossAppIntake(tid);

  const badgeMap = useMemo(() => {
    void payoutVersion;
    void kycVersion;
    void breachVersion;
    void riskCaseVersion;
    void ticketVersion;
    void evaluationVersion;
    void challengeOverrideVersion;
    void lifecycleVersion;
    void sharedTicketsVersion;

    const allModules = moduleRegistry.getAll();
    const canManageSettings = hasPermission(user, "settings.manage");
    const canAccessView = (viewId: string): boolean => {
      const info = resolveDomainRouteMeta(allModules, viewId);
      if (info?.permission && !hasPermission(user, info.permission)) return false;
      if (
        info?.moduleId &&
        !isModuleEnabledSafe(runtime, info.moduleId) &&
        !canManageSettings
      ) {
        return false;
      }
      return true;
    };

    const challenges = getTenantChallenges(tid).map((c) => effectiveChallenge(c));
    const phase1Passed = challenges.filter(
      (c) => c.status === "passed" && c.phase === "phase-1",
    ).length;
    const phase2Passed = challenges.filter(
      (c) => c.status === "passed" && c.phase === "phase-2",
    ).length;

    const pendingEvaluations = getEvaluations().filter(
      (e) => e.status === "pending",
    ).length;

    const openBreaches = getTenantBreaches(tid).filter(
      (b) => effectiveBreachStatus(b) === "open",
    ).length;

    const kycReviews = getTenantKyc(tid).filter((r) => {
      const s = effectiveKycStatus(r);
      return s === "pending" || s === "review";
    }).length;

    const pendingWithdrawals = getTenantPayouts(tid).filter(
      (p) => effectivePayoutStatus(p) === "pending",
    ).length;

    const affiliatePayouts = getTenantAffiliates(tid).filter(
      (a) => a.commissionPending > 0,
    ).length;

    const purchaseCount = purchases.filter((p) => p.status === "pending").length;
    const provisioningCount = provisioning.filter(
      (p) => p.status !== "active",
    ).length;
    const escalationCount = escalations.filter((e) => e.status === "open").length;
    const methodCount = methodChanges.length;
    const pauseCount = pauses.filter((p) => p.status === "pending").length;

    const criticalRiskCases = getRiskCases(tid).filter(
      (c) =>
        c.severity === "critical" &&
        c.status !== "resolved" &&
        c.status !== "dismissed",
    ).length;

    const localTickets = [...getCreatedTickets(tid), ...getTenantTickets(tid)];
    const localTicketIds = new Set(localTickets.map((t) => t.id));
    const openLocalTickets = localTickets.filter((t) => {
      const s = effectiveTicketStatus(t);
      return s !== "resolved" && s !== "closed";
    }).length;
    const openSharedTickets = listSharedSupportTickets().filter((st) => {
      if (localTicketIds.has(st.id)) return false;
      return st.status !== "closed";
    }).length;

    return computeSidebarBadgeMap(
      {
        pendingEvaluations,
        openBreaches,
        phase1Passed,
        phase2Passed,
        kycReviews,
        pendingWithdrawals,
        affiliatePayouts,
        purchaseCount,
        provisioningCount,
        escalationCount,
        methodCount,
        pauseCount,
        criticalRiskCases,
        openSupportTickets: openLocalTickets + openSharedTickets,
      },
      canAccessView,
    );
  }, [
    tid,
    runtime,
    user,
    payoutVersion,
    kycVersion,
    breachVersion,
    riskCaseVersion,
    ticketVersion,
    evaluationVersion,
    challengeOverrideVersion,
    lifecycleVersion,
    sharedTicketsVersion,
    purchases,
    provisioning,
    escalations,
    methodChanges,
    pauses,
  ]);

  useEffect(() => {
    setNavBadges(badgeMap);
  }, [badgeMap]);
}
