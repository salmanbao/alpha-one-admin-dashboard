"use client";

/**
 * Battle Arena Governance — Platform Admin Console
 *
 * Super Admin control plane for the cross-firm PvP Battle Arena module:
 *   1. Global Safety Guardrails (global kill-switch, cross-challenge clearance,
 *      entry fee & rake ceilings, min trades/hold thresholds, normalized scoring weights)
 *   2. Per-Tenant Provisioning & Caps (provision module, allow Cross-Challenge Open Duels,
 *      lock/unlock overrides, entry fee cap, allowed stake modes, platform rev-share %)
 *   3. Access Request Queue (approve/decline Prop Firm requests to unlock Cross-Challenge
 *      or raise entry caps)
 *   4. Cross-Tenant Integrity & Escalated Disputes (override settlements, void & refund escrow)
 */

import { useMemo, useState } from "react";
import {
  computeNormalizedBattleScore,
  decideArenaAccessRequest,
  ensureTenantArenaConfig,
  resolveBattleDispute,
  updatePlatformArenaGlobalPolicy,
  updatePlatformTenantArenaConfig,
  type ArenaAccessRequest,
  type BattleMatch,
  type BattleStakeMode,
  type TenantBattleArenaConfig,
} from "@pfaas/platform-core";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { useBattleArenaState } from "@/lib/platform/battle-arena-hook";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ExternalLink,
  Lock,
  LockOpen,
  Scale,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Swords,
  XCircle,
} from "lucide-react";

const STAKE_MODE_OPTIONS: Array<{ id: BattleStakeMode; label: string }> = [
  { id: "cash_escrow", label: "Cash Escrow" },
  { id: "free_reset_bounty", label: "Reset / Bounty" },
  { id: "bragging_elo", label: "Ranked ELO" },
];

export function BattleArenaModulePage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Platform Operator";
  const tenants = useTenants();
  const arenaState = useBattleArenaState();

  const { globalPolicy, matches, escrowLedger, accessRequests } = arenaState;

  const [editingTenant, setEditingTenant] = useState<TenantBattleArenaConfig | null>(null);
  const [decisionModal, setDecisionModal] = useState<{
    req: ArenaAccessRequest;
    decision: "approved" | "declined";
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [disputeModal, setDisputeModal] = useState<BattleMatch | null>(null);
  const [disputeNote, setDisputeNote] = useState("");

  // Local controlled draft for global guardrails & scoring weights
  const [weightsDraft, setWeightsDraft] = useState(() => ({
    defaultMaxEntryFeeUsd: globalPolicy.defaultMaxEntryFeeUsd,
    maxPlatformRakePct: globalPolicy.maxPlatformRakePct,
    minTradesRequired: globalPolicy.minTradesRequired,
    minHoldSeconds: globalPolicy.minHoldSeconds,
    returnWeight: globalPolicy.normalizationWeights.returnWeight,
    drawdownPenalty: globalPolicy.normalizationWeights.drawdownPenalty,
    winRateBonus: globalPolicy.normalizationWeights.winRateBonus,
  }));

  const tenantRows = useMemo(
    () =>
      tenants.map((t) => ({
        tenant: t,
        config: ensureTenantArenaConfig(arenaState, t.id, t.name),
        liveCount: matches.filter((m) => m.tenantId === t.id && m.status === "live").length,
        openCount: matches.filter((m) => m.tenantId === t.id && m.status === "open").length,
      })),
    [tenants, arenaState, matches],
  );

  const metrics = useMemo(() => {
    const provisionedCount = tenantRows.filter((r) => r.config.platformProvisioned).length;
    const liveMatches = matches.filter((m) => m.status === "live").length;
    const heldEscrow = escrowLedger
      .filter((e) => e.status === "held")
      .reduce((acc, e) => acc + e.amountUsd, 0);
    const pendingReqs = accessRequests.filter((r) => r.status === "pending").length;
    const flaggedCount = matches.filter((m) => m.status === "flagged").length;
    return { provisionedCount, liveMatches, heldEscrow, pendingReqs, flaggedCount };
  }, [tenantRows, matches, escrowLedger, accessRequests]);

  const pendingRequests = accessRequests.filter((r) => r.status === "pending");
  const integrityMatches = matches.filter((m) => m.status === "flagged" || m.status === "live");

  const sampleScore200k = computeNormalizedBattleScore(
    { returnPct: 3.4, maxDrawdownUsedPct: 1.1, winRatePct: 68 },
    {
      returnWeight: weightsDraft.returnWeight,
      drawdownPenalty: weightsDraft.drawdownPenalty,
      winRateBonus: weightsDraft.winRateBonus,
    },
  );
  const sampleScore25k = computeNormalizedBattleScore(
    { returnPct: 3.6, maxDrawdownUsedPct: 1.4, winRatePct: 62 },
    {
      returnWeight: weightsDraft.returnWeight,
      drawdownPenalty: weightsDraft.drawdownPenalty,
      winRateBonus: weightsDraft.winRateBonus,
    },
  );

  const handleGlobalKillSwitch = (nextValue: boolean) => {
    updatePlatformArenaGlobalPolicy({ globalKillSwitch: nextValue });
    recordAudit({
      actor,
      action: nextValue ? "battle_arena.global_kill_switch_on" : "battle_arena.global_kill_switch_off",
      target: "platform:battle-arena",
      severity: nextValue ? "warning" : "info",
      detail: nextValue
        ? "Enabled global Battle Arena kill-switch across all prop firms."
        : "Cleared global Battle Arena kill-switch; provisioned firms restored.",
    });
    toast({
      title: nextValue ? "Global Arena paused" : "Global Arena resumed",
      description: nextValue
        ? "All trader PvP matchmaking and active challenge creation are paused."
        : "Provisioned prop firms can accept Battle Arena duels again.",
    });
  };

  const handleGlobalCrossChallenge = (nextValue: boolean) => {
    updatePlatformArenaGlobalPolicy({ allowCrossChallengeGlobally: nextValue });
    recordAudit({
      actor,
      action: "battle_arena.global_cross_challenge_toggle",
      target: "platform:battle-arena",
      severity: nextValue ? "info" : "warning",
      detail: `${nextValue ? "Enabled" : "Disabled"} Cross-Challenge Open Battles globally.`,
    });
    toast({
      title: nextValue ? "Cross-Challenge unlocked globally" : "Cross-Challenge paused globally",
      description: nextValue
        ? "Cleared prop firms may allow traders to duel across different challenge tiers."
        : "All firms restricted to Same-Challenge mirror duels only.",
    });
  };

  const handleSaveGlobalGuardrails = () => {
    updatePlatformArenaGlobalPolicy({
      defaultMaxEntryFeeUsd: Math.max(0, Number(weightsDraft.defaultMaxEntryFeeUsd)),
      maxPlatformRakePct: Math.max(0, Math.min(25, Number(weightsDraft.maxPlatformRakePct))),
      minTradesRequired: Math.max(1, Number(weightsDraft.minTradesRequired)),
      minHoldSeconds: Math.max(0, Number(weightsDraft.minHoldSeconds)),
      normalizationWeights: {
        returnWeight: Number(weightsDraft.returnWeight),
        drawdownPenalty: Number(weightsDraft.drawdownPenalty),
        winRateBonus: Number(weightsDraft.winRateBonus),
      },
    });
    recordAudit({
      actor,
      action: "battle_arena.global_policy_updated",
      target: "platform:battle-arena",
      severity: "info",
      detail: `Updated Battle Arena ceiling ($${weightsDraft.defaultMaxEntryFeeUsd} max entry, ${weightsDraft.maxPlatformRakePct}% max rake) and normalization weights.`,
    });
    toast({
      title: "Global guardrails saved",
      description: "Entry ceilings, rake limits, and cross-challenge scoring weights updated.",
    });
  };

  const handleQuickProvision = (cfg: TenantBattleArenaConfig, nextProvisioned: boolean) => {
    updatePlatformTenantArenaConfig(
      cfg.tenantId,
      { platformProvisioned: nextProvisioned },
      cfg.tenantName,
    );
    recordAudit({
      actor,
      action: nextProvisioned ? "battle_arena.tenant_provisioned" : "battle_arena.tenant_deprovisioned",
      target: cfg.tenantId,
      tenantId: cfg.tenantId,
      severity: nextProvisioned ? "info" : "warning",
      detail: `${nextProvisioned ? "Provisioned" : "Revoked"} Battle Arena module for ${cfg.tenantName}.`,
    });
    toast({
      title: nextProvisioned ? `${cfg.tenantName} provisioned` : `${cfg.tenantName} revoked`,
      description: nextProvisioned
        ? "Prop Firm Admin can now open Battle Arena for their traders."
        : "Trader Battle Arena access immediately closed for this firm.",
    });
  };

  const handleQuickCrossToggle = (cfg: TenantBattleArenaConfig, nextCross: boolean) => {
    updatePlatformTenantArenaConfig(
      cfg.tenantId,
      {
        allowCrossChallengeByPlatform: nextCross,
        allowCrossChallenge: nextCross ? cfg.allowCrossChallenge : false,
      },
      cfg.tenantName,
    );
    recordAudit({
      actor,
      action: "battle_arena.tenant_cross_clearance",
      target: cfg.tenantId,
      tenantId: cfg.tenantId,
      severity: nextCross ? "info" : "warning",
      detail: `${nextCross ? "Granted" : "Restricted"} Cross-Challenge Open Battle clearance for ${cfg.tenantName}.`,
    });
    toast({
      title: nextCross ? "Cross-Challenge cleared" : "Restricted to Same-Challenge",
      description: `${cfg.tenantName} ${nextCross ? "can enable cross-tier duels" : "is restricted to same-tier duels only"}.`,
    });
  };

  const handleSaveTenantEdit = () => {
    if (!editingTenant) return;
    updatePlatformTenantArenaConfig(
      editingTenant.tenantId,
      {
        platformProvisioned: editingTenant.platformProvisioned,
        platformLocked: editingTenant.platformLocked,
        lockReason: editingTenant.platformLocked
          ? editingTenant.lockReason?.trim() || "Policy lock enforced by Platform Admin."
          : undefined,
        allowCrossChallengeByPlatform: editingTenant.allowCrossChallengeByPlatform,
        maxEntryFeeUsdCap: Math.max(0, editingTenant.maxEntryFeeUsdCap),
        allowedStakeModes: editingTenant.allowedStakeModes,
        platformRevSharePct: Math.max(0, Math.min(80, editingTenant.platformRevSharePct)),
      },
      editingTenant.tenantName,
    );
    recordAudit({
      actor,
      action: "battle_arena.tenant_configured",
      target: editingTenant.tenantId,
      tenantId: editingTenant.tenantId,
      severity: "info",
      detail: `Configured Battle Arena caps ($${editingTenant.maxEntryFeeUsdCap} cap, ${editingTenant.platformRevSharePct}% rev-share) for ${editingTenant.tenantName}.`,
    });
    toast({
      title: "Tenant Arena policy saved",
      description: `${editingTenant.tenantName} entitlements synced across Prop Admin & Trader Arena.`,
    });
    setEditingTenant(null);
  };

  const handleConfirmRequestDecision = () => {
    if (!decisionModal) return;
    const { req, decision } = decisionModal;
    decideArenaAccessRequest(req.id, decision, actor, decisionNote);
    recordAudit({
      actor,
      action:
        decision === "approved"
          ? "battle_arena.request_approved"
          : "battle_arena.request_declined",
      target: `${req.tenantId}:${req.id}`,
      tenantId: req.tenantId,
      severity: decision === "approved" ? "info" : "warning",
      detail: `${decision === "approved" ? "Approved" : "Declined"} ${req.requestedCapability} for ${req.tenantName}.`,
    });
    toast({
      title: decision === "approved" ? "Request approved" : "Request declined",
      description:
        decision === "approved"
          ? `${req.tenantName} capability unlocked immediately.`
          : `${req.tenantName} has been notified.`,
    });
    setDecisionModal(null);
    setDecisionNote("");
  };

  const handleResolveDispute = (
    action: "void_refund" | "clear_resume" | "award_challenger" | "award_opponent",
  ) => {
    if (!disputeModal) return;
    const resolved = resolveBattleDispute(disputeModal.id, action, disputeNote);
    if (resolved) {
      recordAudit({
        actor,
        action: `battle_arena.dispute_${action}`,
        target: disputeModal.id,
        tenantId: disputeModal.tenantId,
        severity: action === "void_refund" ? "warning" : "info",
        detail: `Platform Admin executed "${action}" on ${disputeModal.id} (${disputeModal.title}).`,
      });
      toast({
        title: `Dispute resolved (${disputeModal.id})`,
        description: resolved.resolutionNote ?? "Escrow ledger updated.",
      });
    }
    setDisputeModal(null);
    setDisputeNote("");
  };

  return (
    <Page>
      <PageHeader
        title="Battle Arena Governance"
        description="Provision head-to-head PvP trading duels per prop firm, govern Cross-Challenge normalization, enforce stake caps, and adjudicate cross-tenant disputes."
        icon={Swords}
        actions={
          <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2">
            <div className="flex items-center gap-2">
              <Switch
                aria-label="Global Battle Arena Kill Switch"
                checked={globalPolicy.globalKillSwitch}
                onCheckedChange={handleGlobalKillSwitch}
              />
              <span className="text-xs font-medium text-foreground">
                {globalPolicy.globalKillSwitch ? "Global Kill-Switch Active" : "Kill-Switch Off · Live"}
              </span>
            </div>
          </div>
        }
      />

      <PageContent>
        {globalPolicy.globalKillSwitch && (
          <Card className="border-destructive/40 bg-destructive/5">
            <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Emergency Kill-Switch Engaged
                  </p>
                  <p className="text-xs text-muted-foreground">
                    All Prop Firm Admins and Traders see Battle Arena as paused for maintenance until you release the kill-switch.
                  </p>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => handleGlobalKillSwitch(false)}>
                Resume Platform Arena
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Top KPI Row */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Provisioned Firms"
            value={`${metrics.provisionedCount} / ${tenantRows.length}`}
            icon={Building2}
            deltaLabel="Firms with Battle Arena entitlement"
          />
          <MetricCard
            label="Active PvP Duels"
            value={String(metrics.liveMatches)}
            tone="positive"
            icon={Swords}
            deltaLabel={`${matches.filter((m) => m.status === "open").length} open in lobby`}
          />
          <MetricCard
            label="Held Escrow Pool"
            value={`$${metrics.heldEscrow.toLocaleString()}`}
            icon={Scale}
            deltaLabel="Locked across active & flagged duels"
          />
          <MetricCard
            label="Pending Requests / Flags"
            value={`${metrics.pendingReqs} req · ${metrics.flaggedCount} flag`}
            tone={metrics.pendingReqs + metrics.flaggedCount > 0 ? "warning" : "default"}
            icon={ShieldCheck}
            deltaLabel="Firm unlock requests & integrity alerts"
          />
        </div>

        <Tabs defaultValue="tenants" className="space-y-4">
          <TabsList className="flex flex-wrap">
            <TabsTrigger value="tenants">Tenant Provisioning &amp; Caps</TabsTrigger>
            <TabsTrigger value="guardrails">Global Guardrails &amp; Scoring</TabsTrigger>
            <TabsTrigger value="requests">
              Access Requests ({pendingRequests.length})
            </TabsTrigger>
            <TabsTrigger value="integrity">
              Cross-Tenant Integrity ({metrics.flaggedCount} flagged)
            </TabsTrigger>
          </TabsList>

          {/* ───────── Tab 1: Per-Tenant Provisioning & Caps ───────── */}
          <TabsContent value="tenants" className="space-y-4">
            <Card className="overflow-hidden">
              <CardHeader className="border-b bg-muted/30 px-4 py-3">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Prop Firm Battle Arena Matrix
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Control module provisioning, Cross-Challenge Open Battle clearance, escrow caps, and compliance locks per tenant.
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Changes sync live with Prop Firm Admin &amp; Trader Arena
                  </span>
                </div>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-muted/20 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Prop Firm</th>
                      <th className="px-4 py-3">Module Provisioned</th>
                      <th className="px-4 py-3">Cross-Challenge Clearance</th>
                      <th className="px-4 py-3">Entry Cap &amp; Rev-Share</th>
                      <th className="px-4 py-3">Firm Status</th>
                      <th className="px-4 py-3">Duels</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {tenantRows.map(({ tenant, config, liveCount, openCount }) => (
                      <tr key={tenant.id} className="transition-colors hover:bg-muted/20">
                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">{tenant.name}</span>
                            {config.platformLocked && (
                              <StatusBadge tone="warning">
                                <Lock className="mr-1 h-3 w-3" />
                                Locked
                              </StatusBadge>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {tenant.id} · {tenant.plan}
                          </div>
                          {config.platformLocked && config.lockReason && (
                            <p className="mt-1 max-w-[230px] text-[11px] text-amber-700 dark:text-amber-400">
                              {config.lockReason}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center gap-2">
                            <Switch
                              aria-label={`Provision Battle Arena for ${tenant.name}`}
                              checked={config.platformProvisioned}
                              onCheckedChange={(v) => handleQuickProvision(config, v)}
                            />
                            <span className="text-muted-foreground">
                              {config.platformProvisioned ? "Provisioned" : "Blocked"}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center gap-2">
                            <Switch
                              aria-label={`Allow Cross-Challenge for ${tenant.name}`}
                              checked={config.allowCrossChallengeByPlatform}
                              disabled={!config.platformProvisioned}
                              onCheckedChange={(v) => handleQuickCrossToggle(config, v)}
                            />
                            <span className="text-muted-foreground">
                              {config.allowCrossChallengeByPlatform
                                ? "Same + Cross Tiers"
                                : "Same-Tier Only"}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top tabular-nums">
                          <div className="font-medium text-foreground">
                            Max ${config.maxEntryFeeUsdCap} entry
                          </div>
                          <div className="text-muted-foreground">
                            {config.platformRevSharePct}% platform cut of rake
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top">
                          {!config.platformProvisioned ? (
                            <StatusBadge tone="muted">Not Provisioned</StatusBadge>
                          ) : config.firmEnabledForTraders ? (
                            <StatusBadge tone="success">Live for Traders</StatusBadge>
                          ) : (
                            <StatusBadge tone="warning">Firm Paused</StatusBadge>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top tabular-nums">
                          <div className="font-medium text-foreground">{liveCount} live</div>
                          <div className="text-muted-foreground">{openCount} open</div>
                        </td>

                        <td className="px-4 py-3 text-right align-top">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() =>
                                setEditingTenant({
                                  ...config,
                                  allowedStakeModes: [...config.allowedStakeModes],
                                })
                              }
                            >
                              <Settings2 className="mr-1 h-3 w-3" />
                              Configure
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs"
                              onClick={() => navigate("tenant-detail", { id: tenant.id })}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          {/* ───────── Tab 2: Global Guardrails & Scoring Formula ───────── */}
          <TabsContent value="guardrails" className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader className="border-b bg-muted/30 px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Platform Ceilings &amp; Anti-Wash Rules
                </h2>
                <p className="text-xs text-muted-foreground">
                  Global caps cannot be exceeded by any Prop Firm Admin configuration.
                </p>
              </CardHeader>
              <CardContent className="space-y-4 p-4">
                <div className="flex items-center justify-between gap-4 rounded-md border p-3">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      Allow Cross-Challenge Open Battles Globally
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Permits $25K/$50K challenges to battle $200K funded accounts via risk-normalized scoring.
                    </p>
                  </div>
                  <Switch
                    checked={globalPolicy.allowCrossChallengeGlobally}
                    onCheckedChange={handleGlobalCrossChallenge}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Global Max Entry Fee (USD)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={weightsDraft.defaultMaxEntryFeeUsd}
                      onChange={(e) =>
                        setWeightsDraft({
                          ...weightsDraft,
                          defaultMaxEntryFeeUsd: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Max Firm Rake (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={25}
                      value={weightsDraft.maxPlatformRakePct}
                      onChange={(e) =>
                        setWeightsDraft({
                          ...weightsDraft,
                          maxPlatformRakePct: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Min Executed Trades per Side</Label>
                    <Input
                      type="number"
                      min={1}
                      value={weightsDraft.minTradesRequired}
                      onChange={(e) =>
                        setWeightsDraft({
                          ...weightsDraft,
                          minTradesRequired: Number(e.target.value || 1),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Anti-Scalp Min Hold Time (sec)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={weightsDraft.minHoldSeconds}
                      onChange={(e) =>
                        setWeightsDraft({
                          ...weightsDraft,
                          minHoldSeconds: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="space-y-2 border-t pt-3">
                  <p className="text-xs font-semibold text-foreground">
                    Cross-Challenge Normalization Weights
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Return % Weight</Label>
                      <Input
                        type="number"
                        step="0.5"
                        value={weightsDraft.returnWeight}
                        onChange={(e) =>
                          setWeightsDraft({
                            ...weightsDraft,
                            returnWeight: Number(e.target.value || 0),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Drawdown Penalty</Label>
                      <Input
                        type="number"
                        step="0.5"
                        value={weightsDraft.drawdownPenalty}
                        onChange={(e) =>
                          setWeightsDraft({
                            ...weightsDraft,
                            drawdownPenalty: Number(e.target.value || 0),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Win-Rate Bonus</Label>
                      <Input
                        type="number"
                        step="0.05"
                        value={weightsDraft.winRateBonus}
                        onChange={(e) =>
                          setWeightsDraft({
                            ...weightsDraft,
                            winRateBonus: Number(e.target.value || 0),
                          })
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button size="sm" onClick={handleSaveGlobalGuardrails}>
                    Save Global Guardrails
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader className="border-b bg-muted/30 px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Cross-Tier Parity Simulator
                </h2>
                <p className="text-xs text-muted-foreground">
                  Verifies that capital size gives zero unfair advantage in Cross-Challenge duels.
                </p>
              </CardHeader>
              <CardContent className="space-y-4 p-4 text-xs">
                <div className="rounded-md border bg-muted/20 p-3 font-mono text-[11px] leading-relaxed">
                  Score = (Return% &times; {weightsDraft.returnWeight}) &minus; (MaxDD% &times;{" "}
                  {weightsDraft.drawdownPenalty}) + (WinRate% &times; {weightsDraft.winRateBonus})
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-md border p-3">
                    <div className="font-semibold text-foreground">$200K Funded Trader</div>
                    <div className="mt-1 text-muted-foreground">
                      +3.4% ROI · 1.1% Max DD · 68% Win
                    </div>
                    <div className="mt-2 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {sampleScore200k.toFixed(1)} pts
                    </div>
                  </div>
                  <div className="rounded-md border p-3">
                    <div className="font-semibold text-foreground">$25K Eval Challenger</div>
                    <div className="mt-1 text-muted-foreground">
                      +3.6% ROI · 1.4% Max DD · 62% Win
                    </div>
                    <div className="mt-2 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {sampleScore25k.toFixed(1)} pts
                    </div>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Notice how $25K and $200K accounts are scored purely on percentage return, drawdown discipline, and execution quality—allowing any trader on any active challenge to duel fairly.
                </p>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ───────── Tab 3: Prop Firm Access Requests ───────── */}
          <TabsContent value="requests" className="space-y-4">
            <Card>
              <CardHeader className="border-b bg-muted/30 px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Prop Firm Battle Arena Access &amp; Cap Requests
                </h2>
                <p className="text-xs text-muted-foreground">
                  Review firm requests to enable Battle Arena, unlock Cross-Challenge battles, or raise escrow caps.
                </p>
              </CardHeader>
              <CardContent className="divide-y p-0">
                {accessRequests.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">
                    No Battle Arena access requests have been submitted yet.
                  </div>
                ) : (
                  accessRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {req.tenantName}
                          </span>
                          <StatusBadge
                            tone={
                              req.status === "approved"
                                ? "success"
                                : req.status === "declined"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {req.status}
                          </StatusBadge>
                          <span className="text-xs font-medium text-foreground">
                            {req.requestedCapability.replace(/_/g, " ")}
                            {req.requestedCapUsd ? ` · $${req.requestedCapUsd} cap` : ""}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{req.justification}</p>
                        <div className="text-[11px] text-muted-foreground">
                          Requested by {req.requestedBy} ·{" "}
                          {new Date(req.requestedAt).toLocaleDateString()}
                          {req.decidedBy ? ` · Decided by ${req.decidedBy}` : ""}
                        </div>
                      </div>

                      {req.status === "pending" && (
                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setDecisionNote("");
                              setDecisionModal({ req, decision: "declined" });
                            }}
                          >
                            <XCircle className="mr-1.5 h-3.5 w-3.5" />
                            Decline
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => {
                              setDecisionNote("");
                              setDecisionModal({ req, decision: "approved" });
                            }}
                          >
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                            Approve &amp; Unlock
                          </Button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ───────── Tab 4: Cross-Tenant Integrity & Escalated Disputes ───────── */}
          <TabsContent value="integrity" className="space-y-4">
            <Card className="overflow-hidden">
              <CardHeader className="border-b bg-muted/30 px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Cross-Tenant Live &amp; Flagged Match Monitor
                </h2>
                <p className="text-xs text-muted-foreground">
                  Inspect wash-trading flags or opposite-side hedging alerts across firms and execute platform escrow overrides.
                </p>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-muted/20 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Match</th>
                      <th className="px-4 py-3">Firm &amp; Mode</th>
                      <th className="px-4 py-3">Participants</th>
                      <th className="px-4 py-3">Escrow Pool</th>
                      <th className="px-4 py-3">Status &amp; Signal</th>
                      <th className="px-4 py-3 text-right">Override</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {integrityMatches.map((m) => (
                      <tr key={m.id} className="hover:bg-muted/20">
                        <td className="px-4 py-3 align-top">
                          <div className="font-semibold text-foreground">{m.title}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {m.id} · {m.durationLabel}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="font-medium text-foreground">{m.tenantName}</div>
                          <div className="text-muted-foreground">
                            {m.compatibilityMode === "same_challenge"
                              ? "Same-Challenge Mirror"
                              : "Cross-Challenge Open"}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="text-foreground">
                            {m.challenger.traderName} ({m.challenger.challengeTierLabel})
                          </div>
                          {m.opponent && (
                            <div className="text-muted-foreground">
                              vs {m.opponent.traderName} ({m.opponent.challengeTierLabel})
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top font-mono font-medium tabular-nums">
                          ${m.prizePoolUsd}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <StatusBadge tone={m.status === "flagged" ? "danger" : "success"}>
                            {m.status === "flagged" ? "Escrow Frozen" : "Live"}
                          </StatusBadge>
                          {m.flagReason && (
                            <p className="mt-1 max-w-[260px] text-[11px] text-destructive">
                              {m.flagReason}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          <Button
                            size="sm"
                            variant={m.status === "flagged" ? "default" : "outline"}
                            className="h-7 text-xs"
                            onClick={() => {
                              setDisputeNote("");
                              setDisputeModal(m);
                            }}
                          >
                            <AlertTriangle className="mr-1 h-3 w-3" />
                            Adjudicate
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Tenant Config Dialog */}
      <Dialog open={!!editingTenant} onOpenChange={(o) => !o && setEditingTenant(null)}>
        <DialogContent className="sm:max-w-lg">
          {editingTenant && (
            <>
              <DialogHeader>
                <DialogTitle>Configure Battle Arena — {editingTenant.tenantName}</DialogTitle>
                <DialogDescription>
                  Set Platform Admin caps, Cross-Challenge clearance, stake modes, and revenue split.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Max Entry Fee Cap (USD)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={editingTenant.maxEntryFeeUsdCap}
                      onChange={(e) =>
                        setEditingTenant({
                          ...editingTenant,
                          maxEntryFeeUsdCap: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Platform Rev-Share of Rake (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={80}
                      value={editingTenant.platformRevSharePct}
                      onChange={(e) =>
                        setEditingTenant({
                          ...editingTenant,
                          platformRevSharePct: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">Allowed Stake Modes</Label>
                  <div className="flex flex-wrap gap-3 rounded-md border p-2.5">
                    {STAKE_MODE_OPTIONS.map((opt) => {
                      const checked = editingTenant.allowedStakeModes.includes(opt.id);
                      return (
                        <label
                          key={opt.id}
                          className="flex cursor-pointer items-center gap-2 text-xs font-medium"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(v) => {
                              const next = v
                                ? [...editingTenant.allowedStakeModes, opt.id]
                                : editingTenant.allowedStakeModes.filter((id) => id !== opt.id);
                              setEditingTenant({
                                ...editingTenant,
                                allowedStakeModes: next.length > 0 ? next : [opt.id],
                              });
                            }}
                          />
                          {opt.label}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium">Module Provisioned</p>
                      <p className="text-[11px] text-muted-foreground">
                        Allows Prop Firm Admin to turn Battle Arena ON for traders.
                      </p>
                    </div>
                    <Switch
                      checked={editingTenant.platformProvisioned}
                      onCheckedChange={(v) =>
                        setEditingTenant({ ...editingTenant, platformProvisioned: v })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t pt-2">
                    <div>
                      <p className="text-xs font-medium">Cross-Challenge Open Duel Clearance</p>
                      <p className="text-[11px] text-muted-foreground">
                        Allows $25K/$50K accounts to challenge $100K/$200K tiers.
                      </p>
                    </div>
                    <Switch
                      checked={editingTenant.allowCrossChallengeByPlatform}
                      onCheckedChange={(v) =>
                        setEditingTenant({ ...editingTenant, allowCrossChallengeByPlatform: v })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t pt-2">
                    <div>
                      <p className="text-xs font-medium">Compliance Policy Lock</p>
                      <p className="text-[11px] text-muted-foreground">
                        Locks Cross-Challenge clearance so Firm Admin cannot change it without approval.
                      </p>
                    </div>
                    <Switch
                      checked={editingTenant.platformLocked}
                      onCheckedChange={(v) =>
                        setEditingTenant({ ...editingTenant, platformLocked: v })
                      }
                    />
                  </div>
                </div>

                {editingTenant.platformLocked && (
                  <div className="space-y-1.5">
                    <Label className="text-xs">Lock Reason</Label>
                    <Input
                      value={editingTenant.lockReason ?? ""}
                      placeholder="Compliance review or liquidity cap reason..."
                      onChange={(e) =>
                        setEditingTenant({ ...editingTenant, lockReason: e.target.value })
                      }
                    />
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setEditingTenant(null)}>
                  Cancel
                </Button>
                <Button onClick={handleSaveTenantEdit}>Save Policy</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Access Request Decision Dialog */}
      <Dialog open={!!decisionModal} onOpenChange={(o) => !o && setDecisionModal(null)}>
        <DialogContent className="sm:max-w-md">
          {decisionModal && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {decisionModal.decision === "approved"
                    ? `Approve ${decisionModal.req.tenantName}`
                    : `Decline ${decisionModal.req.tenantName}`}
                </DialogTitle>
                <DialogDescription>
                  Request: {decisionModal.req.requestedCapability.replace(/_/g, " ")}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2 py-2">
                <Label className="text-xs">Decision Note (Audited)</Label>
                <Textarea
                  rows={3}
                  placeholder="Optional note recorded to platform audit trail..."
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDecisionModal(null)}>
                  Cancel
                </Button>
                <Button
                  variant={decisionModal.decision === "declined" ? "destructive" : "default"}
                  onClick={handleConfirmRequestDecision}
                >
                  Confirm {decisionModal.decision === "approved" ? "Approval" : "Decline"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Escalated Dispute Adjudication Dialog */}
      <Dialog open={!!disputeModal} onOpenChange={(o) => !o && setDisputeModal(null)}>
        <DialogContent className="sm:max-w-md">
          {disputeModal && (
            <>
              <DialogHeader>
                <DialogTitle>Adjudicate {disputeModal.id}</DialogTitle>
                <DialogDescription>
                  {disputeModal.title} · ${disputeModal.prizePoolUsd} Escrow Pool
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2 text-xs">
                {disputeModal.flagReason && (
                  <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-destructive">
                    {disputeModal.flagReason}
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label className="text-xs">Adjudication Note</Label>
                  <Textarea
                    rows={2}
                    placeholder="Reason for void/refund or winner ruling..."
                    value={disputeNote}
                    onChange={(e) => setDisputeNote(e.target.value)}
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleResolveDispute("void_refund")}
                  >
                    Void &amp; Refund Escrow
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleResolveDispute("clear_resume")}
                  >
                    <LockOpen className="mr-1.5 h-3.5 w-3.5" />
                    Clear &amp; Resume
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleResolveDispute("award_challenger")}
                  >
                    Award {disputeModal.challenger.traderName.split(" ")[0]}
                  </Button>
                  {disputeModal.opponent && (
                    <Button
                      size="sm"
                      onClick={() => handleResolveDispute("award_opponent")}
                    >
                      Award {disputeModal.opponent.traderName.split(" ")[0]}
                    </Button>
                  )}
                </div>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setDisputeModal(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
