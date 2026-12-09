"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import {
  decideArenaAccessRequest,
  decideCheckoutMethodAccessRequest,
  getBattleArenaSnapshot,
  readCheckoutAccessRequests,
  updatePlatformMethodConfig,
  updatePlatformTenantArenaConfig,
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
import { useBattleArenaState } from "./battle-arena-hook";
import { recordAudit, useConsoleStore } from "./console-store";
import { readKillSwitches, toggleKillSwitch, useKillSwitches } from "./module-kill-switch-store";
import { createPendingTask, listOpenTasks, reviewAllTasks, usePendingTasksVersion } from "./pending-tasks-store";
import { readTenants, useTenants } from "./tenant-store";
import { toast } from "@/hooks/use-toast";

let drawerOpenState = false;
const drawerListeners = new Set<() => void>();

export function setPlatformCopilotOpen(next: boolean): void {
  drawerOpenState = next;
  for (const l of drawerListeners) l();
}

export function usePlatformCopilotOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(
    (cb) => {
      drawerListeners.add(cb);
      return () => drawerListeners.delete(cb);
    },
    () => drawerOpenState,
    () => false,
  );
  return [open, setPlatformCopilotOpen];
}

export function usePlatformCopilotSurfaceProps(): Omit<
  AiCopilotSurfaceProps,
  "compact" | "onCloseAfterNavigate"
> {
  const { tenant, user, navigate } = usePlatform();
  const tenantsList = useTenants();
  const arena = useBattleArenaState();
  const consoleState = useConsoleStore();
  const killSwitches = useKillSwitches();
  const pendingVersion = usePendingTasksVersion();

  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    tenant.id === "platform" ? "tenant-alpha" : tenant.id,
  );

  const selectedTenantObj = useMemo(
    () => tenantsList.find((t) => t.id === selectedTenantId) ?? tenantsList[0],
    [tenantsList, selectedTenantId],
  );

  const openTasks = useMemo(() => {
    void pendingVersion;
    return listOpenTasks();
  }, [pendingVersion]);

  const openPendingCount = openTasks.length;
  const activeKillSwitches = killSwitches.filter((k) => k.disabled).length;
  const openApprovals = consoleState.approvals.filter(
    (a) => a.status === "pending_approval",
  ).length;
  const pendingArenaRequests = arena.accessRequests.filter(
    (r) => r.status === "pending",
  ).length;

  const planningContext: CopilotPlanningContext = useMemo(
    () => ({
      tenantId: selectedTenantObj?.id ?? selectedTenantId,
      tenantName: selectedTenantObj?.name ?? "Alpha Capital",
    }),
    [selectedTenantObj, selectedTenantId],
  );

  const onExecutePlan = useCallback(
    (
      plan: CopilotPlan,
      vals: Record<string, string | number | boolean>,
    ): CopilotExecutionOutcome => {
      const targetTenantId = String(vals.tenantId ?? "tenant-alpha");
      const allTenants = readTenants();
      const targetTenant =
        allTenants.find((t) => t.id === targetTenantId) ??
        allTenants[0];
      const targetTenantName = targetTenant?.name ?? targetTenantId;

      switch (plan.intentId) {
        case "platform_configure_arena_tenant": {
          const allowCross = Boolean(vals.allowCrossChallenge);
          const maxStake = Math.max(25, Number(vals.maxStakeUsd) || 500);
          const approveReq = Boolean(vals.approvePendingRequest);
          const updated = updatePlatformTenantArenaConfig(
            targetTenantId,
            {
              platformProvisioned: true,
              allowSameChallenge: true,
              allowCrossChallenge: allowCross,
              maxEntryFeeUsd: maxStake,
            },
            targetTenantName,
          );
          let approvedCount = 0;
          if (approveReq) {
            const pendingReqs = getBattleArenaSnapshot().accessRequests.filter(
              (r) => r.tenantId === targetTenantId && r.status === "pending",
            );
            for (const req of pendingReqs) {
              decideArenaAccessRequest(
                req.id,
                "approved",
                user.name,
                `Approved by ${user.name}`,
              );
              approvedCount += 1;
            }
          }
          recordAudit({
            actor: user.name,
            action: "battle_arena.copilot_configure",
            target: targetTenantId,
            severity: "info",
            tenantId: targetTenantId,
            detail: `Configured Battle Arena via AI Copilot (crossChallenge=${allowCross}, maxStake=$${maxStake}, approvedRequests=${approvedCount}).`,
          });
          toast({
            title: "Battle Arena entitlement updated",
            description: `${targetTenantName} updated (${allowCross ? "Cross + Same-Challenge" : "Same-Challenge only"}, max $${maxStake}).`,
          });
          return {
            ok: true,
            headline: `Updated ${targetTenantName} Battle Arena policy`,
            detail: `${allowCross ? "Cross-Challenge Open + Same-Challenge" : "Same-Challenge Mirror only"} provisioned · ${approvedCount} pending access request(s) approved.`,
            metrics: [
              { label: "Max Stake Cap", value: `$${updated.maxEntryFeeUsd}` },
              { label: "Cross-Challenge", value: updated.allowCrossChallenge ? "Enabled" : "Restricted" },
              { label: "Requests Approved", value: String(approvedCount) },
            ],
            destinationLabel: "Open Battle Arena Governance",
            destinationTarget: "battle-arena",
          };
        }

        case "platform_toggle_kill_switch": {
          const moduleId = String(vals.moduleId ?? "battle-arena");
          const engage = String(vals.action ?? "engage") === "engage";
          const reason = String(vals.reason ?? "Emergency control via Copilot").trim();
          const moduleNames: Record<string, string> = {
            "battle-arena": "Battle Arena",
            payouts: "Payouts Engine",
            trading: "Trading Bridge",
            ai: "AI / Insights",
          };
          const modName = moduleNames[moduleId] ?? moduleId;
          const res = toggleKillSwitch(moduleId, modName, engage, {
            id: user.id,
            name: user.name,
          });
          recordAudit({
            actor: user.name,
            action: "emergency.copilot_kill_switch",
            target: moduleId,
            severity: "critical",
            detail: `${res.title}: ${reason}`,
          });
          toast({
            title: res.title,
            description: `${res.description} (${reason})`,
            variant: engage ? "destructive" : "default",
          });
          return {
            ok: true,
            headline: `${res.title}: ${modName}`,
            detail: `${res.description} Reason recorded: "${reason}".`,
            metrics: [
              { label: "Module", value: modName },
              { label: "Status", value: engage ? "Halted Fleet-Wide" : "Active" },
              { label: "Active Kill Switches", value: String(readKillSwitches().filter((k) => k.disabled).length) },
            ],
            destinationLabel: "Open Emergency Controls",
            destinationTarget: "emergency-controls",
          };
        }

        case "platform_checkout_rail_approval": {
          const methodId = String(vals.methodId ?? "cards") as CheckoutMethodId;
          const provisioned = Boolean(vals.provisioned);
          updatePlatformMethodConfig(targetTenantId, methodId, {
            platformProvisioned: provisioned,
            platformLocked: false,
            firmEnabledForTraders: provisioned,
          });
          let decidedCount = 0;
          const matchingRequests = readCheckoutAccessRequests().filter(
            (r) => r.tenantId === targetTenantId && r.methodId === methodId && r.status === "pending",
          );
          for (const req of matchingRequests) {
            decideCheckoutMethodAccessRequest(
              req.id,
              provisioned ? "approved" : "declined",
              user.name,
              "Processed via Platform AI Copilot",
              provisioned,
            );
            decidedCount += 1;
          }
          recordAudit({
            actor: user.name,
            action: "checkout.copilot_rail_update",
            target: `${targetTenantId}:${methodId}`,
            severity: "info",
            tenantId: targetTenantId,
            detail: `Checkout rail ${methodId} set provisioned=${provisioned} for ${targetTenantName}.`,
          });
          toast({
            title: provisioned ? "Checkout rail provisioned" : "Checkout rail disabled",
            description: `${methodId} for ${targetTenantName} updated (${decidedCount} request(s) resolved).`,
          });
          return {
            ok: true,
            headline: `${methodId} ${provisioned ? "provisioned" : "disabled"} for ${targetTenantName}`,
            detail: `Updated tenant checkout permissions and resolved ${decidedCount} pending access request(s).`,
            metrics: [
              { label: "Tenant", value: targetTenantName },
              { label: "Rail", value: methodId },
              { label: "Provisioned", value: provisioned ? "Yes" : "No" },
            ],
            destinationLabel: "Open Checkout Payment Methods",
            destinationTarget: "tenant-checkout-methods",
          };
        }

        case "platform_triage_pending_inbox": {
          const mode = String(vals.mode ?? "create_task");
          if (mode === "review_all") {
            const cleared = reviewAllTasks(user.name);
            toast({
              title: "Pending ops inbox cleared",
              description: `Marked ${cleared} open task(s) as reviewed.`,
            });
            return {
              ok: true,
              headline: `Reviewed ${cleared} pending task(s)`,
              detail: "Operations inbox cleared and audit rows persisted.",
              metrics: [
                { label: "Cleared", value: String(cleared) },
                { label: "Remaining Open", value: String(listOpenTasks().length) },
              ],
              destinationLabel: "Open Pending Tasks",
              destinationTarget: "pending-tasks",
            };
          }
          const priority = (vals.priority as "low" | "medium" | "high" | "urgent") ?? "high";
          const title = String(vals.title ?? "Audit payout exceptions before settlement").trim();
          const created = createPendingTask({
            title,
            description: `Queued from AI Copilot by ${user.name}.`,
            category: "operations",
            priority,
            route: "payout-exceptions",
            actor: user.name,
          });
          toast({
            title: created.created ? "Ops task created" : "Matching task already open",
            description: `${created.task.title} (${created.task.priority})`,
          });
          return {
            ok: true,
            headline: created.created
              ? `Created ${priority} ops task: ${created.task.title}`
              : `Open task already tracked: ${created.task.title}`,
            detail: `Routed to ${created.task.route} · Due ${created.task.dueDate}.`,
            metrics: [
              { label: "Priority", value: priority.toUpperCase() },
              { label: "Open Tasks", value: String(listOpenTasks().length) },
            ],
            destinationLabel: "Open Pending Tasks",
            destinationTarget: "pending-tasks",
          };
        }

        case "platform_inspect_tenant_health": {
          const modulesCount = targetTenant?.enabledModules.length ?? 0;
          const activeKs = readKillSwitches().filter((k) => k.disabled).length;
          const liveDuels = getBattleArenaSnapshot().matches.filter(
            (m) => m.tenantId === targetTenantId && (m.status === "live" || m.status === "open"),
          ).length;
          return {
            ok: true,
            headline: `${targetTenantName} (${targetTenant?.plan.toUpperCase() ?? "GROWTH"}) is ${targetTenant?.status ?? "active"}`,
            detail: `${modulesCount} modules entitled · ${liveDuels} active Battle Arena matches · ${activeKs} fleet kill-switch engagement(s).`,
            metrics: [
              { label: "Entitled Modules", value: String(modulesCount) },
              { label: "Currency / TZ", value: `${targetTenant?.currency ?? "USD"} · ${targetTenant?.timezone ?? "UTC"}` },
              { label: "Active Arena Duels", value: String(liveDuels) },
            ],
            destinationLabel: "Open Tenant Health",
            destinationTarget: "tenant-health",
          };
        }

        case "platform_payout_exception_audit": {
          const minUsd = Number(vals.minAmountUsd) || 1000;
          const railFilter = String(vals.railFilter ?? "all");
          return {
            ok: true,
            headline: `Cross-tenant payout exception triage ready (>= $${minUsd.toLocaleString()})`,
            detail: `Scoped settlement rail "${railFilter}" across ${allTenants.length} active prop firms. Open Payout Exceptions to retry stuck dispatches or inspect holds.`,
            metrics: [
              { label: "Min Threshold", value: `$${minUsd.toLocaleString()}` },
              { label: "Rail Scope", value: railFilter },
              { label: "Tenants Monitored", value: String(allTenants.length) },
            ],
            destinationLabel: "Open Payout Exceptions",
            destinationTarget: "payout-exceptions",
          };
        }

        case "platform_launch_tenant_wizard": {
          const firmName = String(vals.firmName ?? "Zenith Markets").trim();
          const plan = String(vals.plan ?? "scale").toUpperCase();
          const currency = String(vals.currency ?? "USD");
          recordAudit({
            actor: user.name,
            action: "tenant.copilot_provision_staged",
            target: firmName,
            severity: "info",
            detail: `Staged provisioning parameters for ${firmName} (${plan} plan, ${currency}).`,
          });
          return {
            ok: true,
            headline: `Provisioning pre-check ready for ${firmName}`,
            detail: `${plan} commercial tier · ${currency} settlement currency. Click "Open Create Tenant" to finalize domain, branding & module entitlements.`,
            metrics: [
              { label: "Firm Name", value: firmName },
              { label: "Plan Tier", value: plan },
              { label: "Currency", value: currency },
            ],
            destinationLabel: "Open Create Tenant",
            destinationTarget: "create-tenant",
          };
        }

        case "platform_auditor_evidence_digest": {
          const flaggedMatches = getBattleArenaSnapshot().matches.filter(
            (m) => m.status === "flagged",
          ).length;
          if (vals.logCheckpoint) {
            recordAudit({
              actor: user.name,
              action: "compliance.copilot_digest",
              target: "auditor-evidence",
              severity: "info",
              detail: `Compliance checkpoint logged (${openApprovals} approvals pending, ${flaggedMatches} arena disputes).`,
            });
          }
          return {
            ok: true,
            headline: "Compliance & Maker-Checker digest stamped",
            detail: `${openApprovals} two-operator approval(s) awaiting review · ${pendingArenaRequests} Arena unlock request(s) · ${flaggedMatches} Battle Arena dispute(s).`,
            metrics: [
              { label: "Open Approvals", value: String(openApprovals) },
              { label: "Arena Requests", value: String(pendingArenaRequests) },
              { label: "Flagged Duels", value: String(flaggedMatches) },
            ],
            destinationLabel: "Open Approval Center",
            destinationTarget: "approval-center",
          };
        }

        default:
          return {
            ok: false,
            headline: "Unhandled workflow",
            detail: "Pick a supported Platform Admin prompt workflow.",
          };
      }
    },
    [user.id, user.name, openApprovals, pendingArenaRequests],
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
        id: "platform-target-tenant",
        label: "Review tenant",
        value: selectedTenantObj?.id ?? selectedTenantId,
        options: tenantsList.map((t) => ({
          value: t.id,
          label: `${t.name} · ${t.plan.toUpperCase()}`,
        })),
        onChange: (val) => setSelectedTenantId(val),
        modes: ["chat", "analyze", "review"],
      },
    ],
    [selectedTenantObj, selectedTenantId, tenantsList],
  );

  const selectedArenaPolicy = useMemo(
    () => arena.tenantConfigs[selectedTenantId],
    [arena.tenantConfigs, selectedTenantId],
  );

  const liveSnapshots: Partial<Record<CopilotModeId, CopilotLiveSnapshot>> = useMemo(
    () => ({
      analyze: {
        title: `Fleet Health · Focus: ${selectedTenantObj?.name ?? "Alpha Capital"}`,
        subtitle: `${tenantsList.length} prop firms · ${(selectedTenantObj?.plan ?? "growth").toUpperCase()} tier`,
        freshnessLabel: "Live · Platform fleet synced",
        metrics: [
          { label: "Active Tenants", value: String(tenantsList.length) },
          { label: "Kill Switches", value: String(activeKillSwitches), tone: activeKillSwitches > 0 ? "danger" : "positive" },
          { label: "Open Approvals", value: String(openApprovals) },
          { label: "Arena Stake Cap", value: `$${selectedArenaPolicy?.maxEntryFeeUsd ?? 500}` },
        ],
      },
      briefing: {
        title: "Platform Incident & Ops Monitor",
        subtitle: "Kill-switches, pending approvals & ops queue",
        freshnessLabel: activeKillSwitches > 0 ? "Safeguard Active" : "Fleet Nominal",
        metrics: [
          { label: "Engaged Switches", value: String(activeKillSwitches), tone: activeKillSwitches > 0 ? "danger" : "positive" },
          { label: "Pending Ops Tasks", value: String(openPendingCount) },
          { label: "Maker-Checker", value: String(openApprovals) },
          { label: "Arena Requests", value: String(pendingArenaRequests) },
        ],
      },
      review: {
        title: `${selectedTenantObj?.name ?? "Alpha Capital"} · Entitlements`,
        subtitle: `${(selectedTenantObj?.plan ?? "growth").toUpperCase()} tier · ${selectedTenantObj?.currency ?? "USD"}`,
        freshnessLabel: "Fresh snapshot checked",
        metrics: [
          { label: "Enabled Modules", value: String(selectedTenantObj?.enabledModules.length ?? 0) },
          { label: "Cross-Challenge", value: selectedArenaPolicy?.allowCrossChallenge ? "Enabled" : "Restricted" },
          { label: "Max Arena Stake", value: `$${selectedArenaPolicy?.maxEntryFeeUsd ?? 500}` },
          { label: "Fleet Switch", value: activeKillSwitches > 0 ? "Alerts Active" : "Nominal", tone: activeKillSwitches > 0 ? "warning" : "positive" },
        ],
      },
    }),
    [
      tenantsList.length,
      activeKillSwitches,
      openApprovals,
      pendingArenaRequests,
      openPendingCount,
      selectedTenantObj,
      selectedArenaPolicy,
    ],
  );

  const briefingView: CopilotBriefingView = useMemo(
    () => ({
      title: "System alerts, approvals & ops queue",
      subtitle: "Inspect fleet kill switches, queued approvals, and ops tasks or return straight to discussion.",
      searchPlaceholder: "Search kill switches, firms, approvals or ops tasks...",
      sourceLabel: "Platform Super Admin audit & alert stores",
      categories: ["All", "Kill Switches", "Approvals", "Ops Tasks", "High Impact"],
      externalLabel: "Open Emergency Controls",
      externalTarget: "emergency-controls",
      items: [
        ...arena.accessRequests
          .filter((r) => r.status === "pending")
          .map((req) => ({
            id: `ar-${req.id}`,
            timeLabel: "ARENA REQ",
            dateLabel: req.tenantName,
            category: "Approvals",
            badgeText: "Cross-Challenge Request",
            badgeTone: "medium" as const,
            title: `${req.tenantName} requested Cross-Challenge Arena unlock ($${req.requestedCapUsd ?? 500} cap)`,
            meta: req.justification,
            actionLabel: "Approve in Copilot",
            actionPrompt: `Enable Cross-Challenge Battle Arena for ${req.tenantName} with $${req.requestedCapUsd ?? 500} max wager`,
          })),
        ...killSwitches.map((ks) => ({
          id: `ks-${ks.moduleId}`,
          timeLabel: ks.disabled ? "HALTED" : "NOMINAL",
          dateLabel: ks.moduleId,
          category: "Kill Switches",
          badgeText: ks.disabled ? "Kill-Switch Engaged" : "Healthy Module",
          badgeTone: (ks.disabled ? "high" : "low") as "high" | "low",
          title: `${ks.moduleName} (${ks.moduleId})`,
          meta: ks.disabled ? `Disabled by ${ks.disabledBy ?? "Operator"}` : "Operating normally across all tenants",
          actionLabel: ks.disabled ? "Release switch" : "Manage switch",
          actionPrompt: `${ks.disabled ? "Release" : "Engage"} fleet kill switch for ${ks.moduleId}`,
        })),
        ...openTasks.slice(0, 5).map((task) => ({
          id: `task-${task.id}`,
          timeLabel: task.priority.toUpperCase(),
          dateLabel: task.dueDate,
          category: "Ops Tasks",
          badgeText: `${task.category} · ${task.priority}`,
          badgeTone: (task.priority === "urgent" || task.priority === "high" ? "high" : "medium") as "high" | "medium",
          title: task.title,
          meta: task.description,
          actionLabel: "Triage task",
          actionPrompt: `Review pending ops task: ${task.title}`,
        })),
      ],
    }),
    [arena.accessRequests, killSwitches, openTasks],
  );

  return {
    role: "platform_admin",
    roleLabel: "Platform Super Admin",
    headline: "Platform AI Task Copilot",
    description:
      "Check tenant health, update Battle Arena policies, review payment rails, manage emergency switches, and handle approvals in plain English.",
    contextChips: [
      { label: "Tenants", value: String(tenantsList.length) },
      { label: "Pending Ops", value: String(openPendingCount) },
      { label: "Kill Switches", value: String(activeKillSwitches) },
      { label: "Open Approvals", value: String(openApprovals) },
    ],
    planningContext,
    contextSelectors,
    liveSnapshots,
    briefingView,
    onExecutePlan,
    onNavigateDestination,
  };
}
