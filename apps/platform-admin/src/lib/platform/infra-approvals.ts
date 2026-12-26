"use client";

/**
 * Approval-bridge appliers for all Pillar 5 two-operator maker-checker flows:
 * `infra.`, `sandbox.`, `release_ring.`, `mobile_release.`, `bridge.`,
 * `queue.`, `clearing.`, `corp_action.`, `trading_terminal.`
 */

import {
  readArchetypeOpsState,
  updatePlatformTerminalTenantConfig,
  writeArchetypeOpsState,
} from "@pfaas/platform-core";
import { recordAudit, type ApprovalRequest } from "@/lib/platform/console-store";
import {
  executeClusterFailover,
  promoteSandboxToProd,
  rollbackSandboxPromotion,
  rotateManagerKey,
  updateClusterStatus,
} from "@/lib/platform/broker-infra-store";
import {
  moveTenantReleaseRing,
  toggleGlobalRolloutFreeze,
  type ReleaseRingName,
} from "@/lib/platform/enterprise-fleet-store";
import { advanceMobileStage, setMobileForceUpdate } from "@/lib/platform/mobile-releases-store";
import { quarantineBridge, setBridgeClusterStatus } from "@/lib/platform/bridge-infra-store";
import { toggleTenantQueuePause } from "@/lib/platform/cross-tenant-queue-store";
import { setClearingGatewayStatus, toggleZeroDteGuard } from "@/lib/platform/clearing-opra-store";

export function applyInfraApproval(
  request: ApprovalRequest,
): { title: string; description: string } | void {
  const actor = request.approver?.name ?? "Two-operator approval";
  const reason = (request.detail || "Approved via Approval Center").trim();
  const p = (request.payload ?? {}) as Record<string, unknown>;

  switch (request.actionKey) {
    case "infra.cluster_failover": {
      if (typeof p.clusterId !== "string") return;
      const ev = executeClusterFailover(p.clusterId, actor, reason);
      if (!ev) return;
      return {
        title: "Cluster failover executed",
        description: `${ev.clusterName} switched to ${ev.toBridge}.`,
      };
    }
    case "infra.cluster_status": {
      if (typeof p.clusterId !== "string" || typeof p.status !== "string") return;
      updateClusterStatus(p.clusterId, p.status as "operational" | "degraded" | "draining" | "offline", actor, reason);
      return { title: "Cluster status updated", description: `Cluster moved to ${p.status}.` };
    }
    case "infra.manager_key_rotate": {
      if (typeof p.serverId !== "string") return;
      rotateManagerKey(p.serverId, actor, reason);
      return { title: "Manager API key rotated", description: `Key rotated on ${p.serverId}.` };
    }
    case "sandbox.promote": {
      if (typeof p.sandboxId !== "string") return;
      const res = promoteSandboxToProd(p.sandboxId, actor, reason);
      if (!res) return;
      return { title: "Sandbox promoted to production", description: `${res.tenantName} diffs applied cleanly.` };
    }
    case "sandbox.rollback": {
      if (typeof p.sandboxId !== "string") return;
      rollbackSandboxPromotion(p.sandboxId, actor, reason);
      return { title: "Sandbox promotion rolled back", description: "Restored pre-promotion snapshot." };
    }
    case "release_ring.gate_override":
    case "release_ring.move": {
      if (typeof p.ringRecordId !== "string" || typeof p.nextRing !== "string") return;
      moveTenantReleaseRing(p.ringRecordId, p.nextRing as ReleaseRingName, actor, reason, {
        gateOverride: request.actionKey === "release_ring.gate_override",
        pinnedUntil: typeof p.pinnedUntil === "string" ? p.pinnedUntil : undefined,
      });
      return { title: "Release ring updated", description: `Tenant assigned to ${p.nextRing}.` };
    }
    case "release_ring.global_freeze": {
      toggleGlobalRolloutFreeze(Boolean(p.frozen), actor, reason);
      return {
        title: p.frozen ? "Global rollout freeze enabled" : "Global rollout freeze lifted",
        description: `Approved by ${actor}.`,
      };
    }
    case "mobile_release.stage": {
      if (typeof p.id !== "string" || typeof p.nextStage !== "string") return;
      advanceMobileStage(p.id, p.nextStage as "live" | "in_review" | "testflight" | "building" | "halted", actor, reason);
      return { title: "Mobile release updated", description: `Moved release to ${p.nextStage}.` };
    }
    case "mobile_release.force_update": {
      if (typeof p.id !== "string" || typeof p.minSupportedVersion !== "string") return;
      setMobileForceUpdate(p.id, p.minSupportedVersion, Boolean(p.enabled), actor, reason);
      return { title: "Force-update policy applied", description: `Minimum version set to v${p.minSupportedVersion}.` };
    }
    case "bridge.quarantine": {
      if (typeof p.bridge !== "string") return;
      quarantineBridge(p.bridge, actor, reason);
      return { title: "Bridge quarantined", description: `${p.bridge} isolated and routed to failover.` };
    }
    case "bridge.cluster_status": {
      if (typeof p.clusterId !== "string" || typeof p.status !== "string") return;
      setBridgeClusterStatus(p.clusterId, p.status as "healthy" | "degraded" | "draining", actor, reason);
      return { title: "Bridge cluster updated", description: `Cluster set to ${p.status}.` };
    }
    case "queue.pause_toggle": {
      if (typeof p.tenantId !== "string" || typeof p.tenantName !== "string") return;
      toggleTenantQueuePause(p.tenantId, p.tenantName, Boolean(p.paused), actor, reason);
      return { title: p.paused ? "Tenant queues paused" : "Tenant queues resumed", description: `${p.tenantName} updated.` };
    }
    case "clearing.gateway_status": {
      if (typeof p.id !== "string" || typeof p.status !== "string") return;
      setClearingGatewayStatus(p.id, p.status as "active" | "throttled" | "maintenance", actor, reason);
      return { title: "Clearing gateway updated", description: `Gateway set to ${p.status}.` };
    }
    case "clearing.0dte_toggle": {
      if (typeof p.id !== "string") return;
      toggleZeroDteGuard(p.id, actor, reason);
      return { title: "0DTE guard updated", description: `Auto-liquidation toggled by ${actor}.` };
    }
    case "corp_action.apply": {
      if (typeof p.id !== "string") return;
      const state = readArchetypeOpsState();
      const target = state.corporateActions.find((c) => c.id === p.id);
      if (!target) return;
      const nowIso = new Date().toISOString();
      writeArchetypeOpsState(
        (prev) => ({
          ...prev,
          corporateActions: prev.corporateActions.map((c) =>
            c.id === p.id ? { ...c, status: "applied", appliedAtIso: nowIso, appliedBy: actor } : c,
          ),
        }),
        `Corporate Action Applied: ${target.symbol}`,
        `${target.actionType} (${target.ratioOrAmount}) applied by ${actor}.`,
        actor,
        { source: "platform-admin" },
      );
      recordAudit({
        actor,
        action: "corporate_action.applied",
        target: target.symbol,
        severity: "warning",
        detail: `Applied ${target.actionType} on ${target.symbol} (${target.ratioOrAmount}). Reason: ${reason}`,
      });
      return { title: `Corporate action applied: ${target.symbol}`, description: `Approved by ${actor}.` };
    }
    case "trading_terminal.fleet_close_only": {
      const tenantIds = Array.isArray(p.tenantIds) ? (p.tenantIds as string[]) : [];
      const locked = Boolean(p.locked);
      for (const tid of tenantIds) {
        updatePlatformTerminalTenantConfig(
          tid,
          { platformTerminalEnabled: !locked, platformNotes: reason },
          actor,
        );
      }
      recordAudit({
        actor,
        action: locked ? "trading_terminal.fleet_locked" : "trading_terminal.fleet_unlocked",
        target: "trading-terminal-governance",
        severity: "critical",
        detail: `${locked ? "Locked" : "Unlocked"} ${tenantIds.length} tenant terminal(s). Reason: ${reason}`,
      });
      return {
        title: locked ? "Fleet terminal lock applied" : "Fleet terminal lock lifted",
        description: `${tenantIds.length} tenant(s) updated by ${actor}.`,
      };
    }
    default:
      return;
  }
}
