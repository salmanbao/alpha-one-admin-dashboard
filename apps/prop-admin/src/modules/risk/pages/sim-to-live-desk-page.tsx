"use client";

/**
 * Sim-to-Live Graduation & A-Book Desk (`?view=sim-to-live-desk`).
 *
 * Upgraded institutional A-Book graduation desk:
 * - Persisted graduation trigger policy (`sim-to-live-desk-ops`)
 * - 5-Point A-Book Compliance Readiness Gate (payouts/profit, breach record,
 *   zero collusion cluster linkage, Risk Desk interview, LP agreement signed)
 * - Routing book modes (Shadow Copy 0%, Hybrid 50%, Full A-Book 100%, Demoted Sim)
 * - Dynamic LP Venue Margin Utilization cards (LMAX, PrimeXM, Finalto, Cboe)
 * - Live funded-trader nomination dialog, Demote-to-Sim workflow, RBAC gating
 *   (`risk.configure`), Connected Desks, unified filters/sorts, & CSV export
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  getLiveGraduationsVersion,
  listLiveGraduations,
  publishCrossAppEvent,
  subscribeLiveGraduations,
  upsertLiveGraduation,
  type LiveGraduationRecord,
} from "@pfaas/platform-core";
import {
  ArrowDownCircle,
  ArrowUpRight,
  Award,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  Landmark,
  Lock,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  XCircle,
} from "lucide-react";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { useClusterCases } from "@/lib/clusters-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantPayouts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import {
  DEFAULT_GRADUATION_TRIGGER_POLICY,
  LP_VENUE_CATALOG,
  buildGraduationsCsvRows,
  buildSimToLiveReport,
  filterAndSortGraduations,
  hedgeMultiplierForMode,
  routingModeLabel,
  validateAllocationInput,
  validateDemoteReason,
  validateTriggerPolicy,
  type EnrichedGraduationRecord,
  type GraduationTriggerPolicy,
  type NominationCandidate,
  type ReadinessGateStatus,
  type RoutingBookMode,
  type SimToLiveSortKey,
} from "../sim-to-live-logic";
import {
  resetGraduationTriggerPolicy,
  updateGraduationTriggerPolicy,
  upsertGraduationExtension,
  useSimToLiveOpsState,
} from "../sim-to-live-ops-store";

function readinessTone(
  r: ReadinessGateStatus,
): "success" | "danger" | "warning" | "info" | "muted" {
  if (r === "ready") return "success";
  if (r === "blocked") return "danger";
  return "warning";
}

function routingTone(
  m: RoutingBookMode,
): "success" | "danger" | "warning" | "info" | "muted" {
  if (m === "full_abook_100") return "success";
  if (m === "hybrid_50") return "info";
  if (m === "shadow_copy") return "warning";
  return "danger";
}

export function SimToLiveDeskPage() {
  const { tenant, runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? tenant.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const gradVersion = useSyncExternalStore(
    subscribeLiveGraduations,
    getLiveGraduationsVersion,
    () => 0,
  );
  const rawRecords = useMemo(() => {
    void gradVersion;
    return listLiveGraduations();
  }, [gradVersion]);

  const ops = useSimToLiveOpsState();
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const payouts = useMemo(() => getTenantPayouts(tid), [tid]);
  const breaches = useMemo(() => getTenantBreaches(tid), [tid]);
  const clusters = useClusterCases(tid);

  const clusterTraderIds = useMemo(() => {
    const s = new Set<string>();
    for (const c of clusters) {
      if (c.status !== "dismissed") {
        for (const id of c.traderIds) s.add(id);
      }
    }
    return s;
  }, [clusters]);

  const report = useMemo(
    () =>
      buildSimToLiveReport({
        records: rawRecords,
        extensionsById: ops.extensionsById,
        policy: ops.policy,
        accounts,
        traders,
        payouts,
        breaches,
        clusterTraderIds,
      }),
    [
      rawRecords,
      ops.extensionsById,
      ops.policy,
      accounts,
      traders,
      payouts,
      breaches,
      clusterTraderIds,
    ],
  );

  // Unified filters & sort
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | LiveGraduationRecord["status"]
  >("all");
  const [venueFilter, setVenueFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState<"all" | RoutingBookMode>("all");
  const [readinessFilter, setReadinessFilter] = useState<
    "all" | ReadinessGateStatus
  >("all");
  const [sortKey, setSortKey] = useState<SimToLiveSortKey>("capital_desc");

  const filtered = useMemo(
    () =>
      filterAndSortGraduations(report.records, {
        search,
        status: statusFilter,
        venue: venueFilter,
        routingMode: modeFilter,
        readiness: readinessFilter,
        sortKey,
      }),
    [
      report.records,
      search,
      statusFilter,
      venueFilter,
      modeFilter,
      readinessFilter,
      sortKey,
    ],
  );

  // Dialog states
  const [inspectId, setInspectId] = useState<string | null>(null);
  const inspected = useMemo(
    () => report.records.find((r) => r.record.id === inspectId) ?? null,
    [report.records, inspectId],
  );

  const [editing, setEditing] = useState<EnrichedGraduationRecord | null>(null);
  const [lpVenue, setLpVenue] = useState(LP_VENUE_CATALOG[0].venue);
  const [routingMode, setRoutingMode] = useState<RoutingBookMode>("hybrid_50");
  const [allocatedUsd, setAllocatedUsd] = useState("200000");
  const [interviewSlot, setInterviewSlot] = useState("Thu, 15:00 UTC · Risk Desk Call");
  const [allocError, setAllocError] = useState<string | null>(null);

  const [demoting, setDemoting] = useState<EnrichedGraduationRecord | null>(null);
  const [demoteReason, setDemoteReason] = useState("");
  const [demoteError, setDemoteError] = useState<string | null>(null);

  const [nominateOpen, setNominateOpen] = useState(false);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyDraft, setPolicyDraft] = useState<GraduationTriggerPolicy>(ops.policy);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const openEditor = (item: EnrichedGraduationRecord) => {
    setEditing(item);
    setLpVenue(item.record.lpVenue);
    setRoutingMode(item.routingMode === "demoted_sim" ? "hybrid_50" : item.routingMode);
    setAllocatedUsd(String(item.record.allocatedLiveCapitalUsd));
    setInterviewSlot(item.record.interviewSlot ?? "Thu, 15:00 UTC · Risk Desk Call");
    setAllocError(null);
  };

  const handleDispatchInvite = () => {
    if (!canConfigure || !editing) return;
    const cap = Number(allocatedUsd);
    const err = validateAllocationInput({
      allocatedUsd: cap,
      lpVenue,
      interviewSlot,
    });
    if (err) {
      setAllocError(err);
      return;
    }

    const updated: LiveGraduationRecord = {
      ...editing.record,
      lpVenue,
      allocatedLiveCapitalUsd: Math.round(cap),
      interviewSlot: interviewSlot.trim(),
      status: editing.record.status === "live_active" ? "live_active" : "invited",
      updatedAt: new Date().toISOString(),
    };
    upsertLiveGraduation(updated);
    upsertGraduationExtension(
      updated.id,
      updated.traderName,
      {
        routingMode,
        hedgeMultiplier: hedgeMultiplierForMode(routingMode),
      },
      actor,
    );
    emitLifecycle({
      entity: { kind: "graduation", id: updated.id },
      name: "graduation.invited",
      actor: "prop-admin",
      payload: {
        traderName: updated.traderName,
        simAccountId: updated.simAccountId,
        allocatedLiveCapitalUsd: updated.allocatedLiveCapitalUsd,
        lpVenue: updated.lpVenue,
        routingMode,
        tenantId: tenant.id,
        actorName: actor,
      },
      key: `invite:${updated.id}:${updated.allocatedLiveCapitalUsd}:${routingMode}`,
    });
    publishCrossAppEvent({
      type: "graduation.invited",
      source: "prop-admin",
      tenantId: tenant.id,
      actor,
      severity: "info",
      title: `Live Capital Invitation Sent · ${updated.traderName}`,
      detail: `${formatCurrency(updated.allocatedLiveCapitalUsd, currency)} (${routingModeLabel(routingMode)}) on ${updated.lpVenue}.`,
      targetView: "live-graduation",
    });
    recordAudit({
      action: "sim_to_live.invited",
      entity: "graduation",
      entityId: updated.id,
      summary: `Allocated ${formatCurrency(updated.allocatedLiveCapitalUsd, currency)} (${routingMode}) on ${updated.lpVenue} for ${updated.traderName}.`,
      severity: "info",
      module: "risk",
      actor,
    });
    toast({
      title: `Live Invitation Dispatched (${updated.traderName})`,
      description: `Configured ${routingModeLabel(routingMode)} on ${updated.lpVenue}.`,
    });
    setEditing(null);
  };

  const handleActivateLive = (item: EnrichedGraduationRecord) => {
    if (!canConfigure) return;
    if (item.hasBreachOrClusterBlock) {
      toast({
        title: "Blocked by Risk Gate",
        description: "Resolve open critical breach or collusion cluster linkage before activating A-Book.",
        variant: "destructive",
      });
      return;
    }
    const modeToSet: RoutingBookMode =
      item.routingMode === "demoted_sim" ? "hybrid_50" : item.routingMode;
    upsertLiveGraduation({
      ...item.record,
      status: "live_active",
      updatedAt: new Date().toISOString(),
    });
    upsertGraduationExtension(
      item.record.id,
      item.record.traderName,
      {
        routingMode: modeToSet,
        hedgeMultiplier: hedgeMultiplierForMode(modeToSet),
        interviewCompleted: true,
        agreementSigned: true,
      },
      actor,
    );
    emitLifecycle({
      entity: { kind: "graduation", id: item.record.id },
      name: "graduation.activated",
      actor: "prop-admin",
      payload: {
        liveSubAccountLogin: item.record.liveSubAccountLogin,
        traderName: item.record.traderName,
        routingMode: modeToSet,
        tenantId: tenant.id,
        actorName: actor,
      },
      key: `activate:${item.record.id}:${Date.now()}`,
    });
    toast({
      title: `A-Book Activated (${item.record.liveSubAccountLogin})`,
      description: `${item.record.traderName} routing via ${routingModeLabel(modeToSet)}.`,
    });
  };

  const handleConfirmDemote = () => {
    if (!canConfigure || !demoting) return;
    const err = validateDemoteReason(demoteReason);
    if (err) {
      setDemoteError(err);
      return;
    }
    upsertLiveGraduation({
      ...demoting.record,
      status: "eligible",
      updatedAt: new Date().toISOString(),
    });
    upsertGraduationExtension(
      demoting.record.id,
      demoting.record.traderName,
      {
        routingMode: "demoted_sim",
        hedgeMultiplier: 0,
        demotedReason: demoteReason.trim(),
      },
      actor,
    );
    toast({
      title: `Demoted to Sim (${demoting.record.traderName})`,
      description: "Live STP routing halted; trader returned to internal book.",
      variant: "destructive",
    });
    setDemoting(null);
    setDemoteReason("");
    setDemoteError(null);
  };

  const handleNominate = (cand: NominationCandidate) => {
    if (!canConfigure || cand.alreadyInPipeline) return;
    const id = `GRAD-${cand.accountLogin}`;
    const newRec: LiveGraduationRecord = {
      id,
      tenantId: tid,
      traderId: cand.traderId,
      traderName: cand.traderName,
      traderEmail: cand.traderEmail,
      simAccountId: cand.accountLogin,
      completedPayouts: cand.paidPayoutsCount,
      netProfitPct: cand.netProfitPct,
      profitBufferCarryoverUsd: Math.round(cand.accountBalance * 0.05),
      allocatedLiveCapitalUsd: ops.policy.defaultMaxLiveAllocationUsd,
      lpVenue: LP_VENUE_CATALOG[0].venue,
      liveSubAccountLogin: `LP-${cand.accountLogin}`,
      status: "eligible",
      updatedAt: new Date().toISOString(),
    };
    upsertLiveGraduation(newRec);
    upsertGraduationExtension(
      id,
      cand.traderName,
      {
        routingMode: "shadow_copy",
        hedgeMultiplier: 0,
        interviewCompleted: false,
        agreementSigned: false,
      },
      actor,
    );
    toast({
      title: `Nominated ${cand.traderName}`,
      description: `Added to A-Book graduation pipeline in Shadow Copy (0%) mode.`,
    });
  };

  const handleSavePolicy = () => {
    if (!canConfigure) return;
    const err = validateTriggerPolicy(policyDraft);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateGraduationTriggerPolicy(policyDraft, actor);
    setPolicyOpen(false);
    setPolicyError(null);
    toast({
      title: "Graduation policy saved",
      description: `Trigger: ≥${policyDraft.minPayouts} payouts & ≥+${policyDraft.minNetProfitPct}% net return.`,
    });
  };

  const handleExportCsv = () => {
    const rows = buildGraduationsCsvRows(filtered);
    exportToCsv(`sim-to-live-desk-${tid}.csv`, rows);
    toast({
      title: "Exported CSV",
      description: `${rows.length} graduation record(s) exported.`,
    });
  };

  const availableCandidates = report.nominationCandidates.filter(
    (c) => !c.alreadyInPipeline,
  );

  const columns: Column<EnrichedGraduationRecord>[] = [
    {
      key: "trader",
      header: "Trader & Sim Account",
      cell: (item) => (
        <div className="space-y-0.5">
          <button
            type="button"
            className="block text-left text-xs font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline"
            onClick={(e) => {
              e.stopPropagation();
              navigate("trader-detail", { id: item.record.traderId });
            }}
          >
            {item.record.traderName}
          </button>
          <div className="font-mono text-[10px] text-muted-foreground">
            {item.record.simAccountId} · {item.record.traderEmail}
          </div>
        </div>
      ),
      sortValue: (item) => item.record.traderName,
    },
    {
      key: "track",
      header: "Track Record / Buffer",
      numeric: true,
      cell: (item) => (
        <div className="text-right font-mono text-xs tabular-nums">
          <div>
            {item.record.completedPayouts} payouts ·{" "}
            <span className="text-emerald-600 dark:text-emerald-400">
              +{item.record.netProfitPct}%
            </span>
          </div>
          <div className="text-[10px] text-muted-foreground">
            Buffer: {formatCurrency(item.record.profitBufferCarryoverUsd, currency)}
          </div>
        </div>
      ),
      sortValue: (item) => item.record.netProfitPct,
    },
    {
      key: "venue",
      header: "LP Venue & Routing",
      cell: (item) => (
        <div className="space-y-1">
          <div className="text-xs font-medium">{item.record.lpVenue}</div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] text-muted-foreground">
              {item.record.liveSubAccountLogin} ·{" "}
              {formatCurrency(item.record.allocatedLiveCapitalUsd, currency)}
            </span>
            <StatusBadge tone={routingTone(item.routingMode)}>
              {routingModeLabel(item.routingMode)}
            </StatusBadge>
          </div>
        </div>
      ),
      sortValue: (item) => item.record.allocatedLiveCapitalUsd,
    },
    {
      key: "readiness",
      header: "5-Point Gate",
      cell: (item) => {
        const passed = item.readinessChecks.filter((c) => c.passed).length;
        return (
          <div className="space-y-0.5">
            <StatusBadge tone={readinessTone(item.readinessStatus)}>
              {item.readinessStatus === "ready"
                ? "READY"
                : item.readinessStatus === "blocked"
                  ? "BLOCKED"
                  : "NEEDS REVIEW"}
            </StatusBadge>
            <div className="text-[10px] text-muted-foreground tabular-nums">
              {passed}/5 checks passed
            </div>
          </div>
        );
      },
      sortValue: (item) => item.readinessChecks.filter((c) => c.passed).length,
    },
    {
      key: "status",
      header: "Status",
      cell: (item) => (
        <div className="space-y-0.5">
          <Badge
            variant={item.record.status === "live_active" ? "default" : "secondary"}
            className="font-mono text-[10px]"
          >
            {item.record.status.replace("_", " ").toUpperCase()}
          </Badge>
          {item.record.interviewSlot ? (
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <CalendarClock className="h-3 w-3 shrink-0" />
              <span className="truncate max-w-[140px]">
                {item.record.interviewSlot}
              </span>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      numeric: true,
      cell: (item) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setInspectId(item.record.id);
            }}
          >
            <Eye className="h-3.5 w-3.5" /> Inspect
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            disabled={!canConfigure}
            onClick={(e) => {
              e.stopPropagation();
              openEditor(item);
            }}
          >
            <Send className="h-3 w-3" />
            LP
          </Button>
          {item.record.status === "live_active" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-xs text-rose-600 dark:text-rose-400"
              disabled={!canConfigure}
              onClick={(e) => {
                e.stopPropagation();
                setDemoting(item);
                setDemoteReason("");
                setDemoteError(null);
              }}
            >
              <ArrowDownCircle className="h-3.5 w-3.5" /> Demote
            </Button>
          ) : (
            <Button
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              disabled={!canConfigure || item.hasBreachOrClusterBlock}
              onClick={(e) => {
                e.stopPropagation();
                handleActivateLive(item);
              }}
            >
              <CheckCircle2 className="h-3 w-3" /> Activate
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Sim-to-Live Graduation & A-Book Desk"
        description="Transition profitable simulated traders onto real STP liquidity with 5-point compliance gates, hybrid hedge routing, and LP margin tracking."
        icon={Landmark}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={!canConfigure}
              onClick={() => setNominateOpen(true)}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Nominate ({availableCandidates.length})
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => {
                setPolicyDraft(ops.policy);
                setPolicyError(null);
                setPolicyOpen(true);
              }}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Trigger Policy
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={() => navigate("risk-hub")}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Risk Hub
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canConfigure ? (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Read-only access — <strong>risk.configure</strong> permission is required
              to nominate traders, configure LP routing, activate A-Book, demote accounts,
              or edit trigger policy.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Active A-Book Capital"
            value={formatCurrency(report.totalAllocatedCapitalUsd, currency)}
            deltaLabel={`${report.activeLiveTradersCount} live · ${formatCurrency(report.totalEffectiveLpExposureUsd, currency)} hedged`}
            tone="positive"
            icon={Landmark}
          />
          <MetricCard
            label="Pipeline / Ready"
            value={report.eligibleOrInvitedCount}
            deltaLabel={`${report.readyToActivateCount} pass 5/5 · ${report.blockedByRiskCount} blocked`}
            tone={report.blockedByRiskCount > 0 ? "warning" : "info"}
            icon={Award}
          />
          <MetricCard
            label="Est. Live / Sim Offset"
            value={`+${formatCurrency(report.totalEstimatedLivePnlUsd, currency)}`}
            deltaLabel={`Sim offset ${formatCurrency(report.totalEstimatedSimOffsetUsd, currency)}`}
            tone="positive"
            icon={TrendingUp}
          />
          <MetricCard
            label="Primary LP Venue"
            value={report.topVenueName}
            deltaLabel="Multi-venue FIX 4.4 STP routing"
            icon={Building2}
          />
          <MetricCard
            label="Nomination Pool"
            value={availableCandidates.length}
            deltaLabel={`Trigger: ≥${ops.policy.minPayouts} payouts & ≥+${ops.policy.minNetProfitPct}%`}
            icon={UserPlus}
          />
        </div>

        {/* Connected Desks Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Separator orientation="vertical" className="h-4" />
          {[
            { id: "risk-highest-earners", label: "Highest Earners" },
            { id: "trader-risk-scoring", label: "Trader Risk Scoring" },
            { id: "pre-payout-audit", label: "Pre-Payout Audit" },
            { id: "correlation-clusters", label: "Correlation Clusters" },
            { id: "risk-group-vs-payouts", label: "Group vs Payouts" },
          ].map((desk) => (
            <Button
              key={desk.id}
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate(desk.id)}
            >
              {desk.label}
              <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
            </Button>
          ))}
        </div>

        {/* LP Venue Margin Utilization Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {report.venueSummaries.map((v) => (
            <div key={v.venue} className="space-y-1.5 rounded-lg border bg-card p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">{v.shortName}</span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {v.avgRttMs}ms RTT
                </span>
              </div>
              <div className="font-mono text-sm font-bold tabular-nums">
                {formatCurrency(v.allocatedCapitalUsd, currency)}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full rounded-full",
                    v.utilizationPct >= 80
                      ? "bg-rose-500"
                      : v.utilizationPct >= 50
                        ? "bg-amber-500"
                        : "bg-emerald-600",
                  )}
                  style={{ width: `${Math.min(100, v.utilizationPct)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground">
                <span>{v.activeTraders} active trader(s)</span>
                <span>{v.utilizationPct}% of {formatCurrency(v.creditLineUsd, currency)}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Unified Filter & Sort Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2.5">
          <Filter className="h-3.5 w-3.5 text-muted-foreground" />
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trader, email, sim account, live login…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | LiveGraduationRecord["status"])
            }
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="all">All Status</option>
            <option value="eligible">Eligible</option>
            <option value="invited">Invited</option>
            <option value="interview_scheduled">Interview Scheduled</option>
            <option value="accepted">Accepted</option>
            <option value="live_active">Live Active</option>
          </select>
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as "all" | RoutingBookMode)}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="all">All Routing</option>
            <option value="shadow_copy">Shadow Copy (0%)</option>
            <option value="hybrid_50">Hybrid (50%)</option>
            <option value="full_abook_100">Full A-Book (100%)</option>
            <option value="demoted_sim">Demoted (Sim)</option>
          </select>
          <select
            value={readinessFilter}
            onChange={(e) =>
              setReadinessFilter(e.target.value as "all" | ReadinessGateStatus)
            }
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="all">All Readiness</option>
            <option value="ready">Ready (5/5)</option>
            <option value="needs_review">Needs Review</option>
            <option value="blocked">Risk Blocked</option>
          </select>
          <select
            value={venueFilter}
            onChange={(e) => setVenueFilter(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="all">All Venues</option>
            {LP_VENUE_CATALOG.map((v) => (
              <option key={v.venue} value={v.venue}>
                {v.shortName}
              </option>
            ))}
          </select>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SimToLiveSortKey)}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="capital_desc">Highest Capital</option>
            <option value="profit_desc">Highest Profit %</option>
            <option value="payouts_desc">Most Payouts</option>
            <option value="readiness">Readiness First</option>
          </select>
        </div>

        {/* Pipeline DataTable — NO duplicate searchableText */}
        <div className="rounded-lg border bg-card">
          <DataTable<EnrichedGraduationRecord>
            columns={columns}
            data={filtered}
            rowKey={(r) => r.record.id}
            onRowClick={(r) => setInspectId(r.record.id)}
            pageSize={10}
            emptyTitle="No traders match your filters"
            emptyDescription="Nominate qualifying funded traders or adjust active filters."
          />
        </div>
      </PageContent>

      {/* Dialog 1: 5-Point Readiness Inspector */}
      <Dialog
        open={Boolean(inspected)}
        onOpenChange={(o) => !o && setInspectId(null)}
      >
        <DialogContent className="sm:max-w-lg">
          {inspected ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span>{inspected.record.traderName}</span>
                  <StatusBadge tone={readinessTone(inspected.readinessStatus)}>
                    {inspected.readinessStatus.replace("_", " ").toUpperCase()}
                  </StatusBadge>
                </DialogTitle>
                <DialogDescription>
                  {inspected.record.simAccountId} → {inspected.record.liveSubAccountLogin}{" "}
                  · {inspected.record.lpVenue}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                <div className="space-y-1.5 rounded-md border p-3">
                  <Label className="text-xs font-semibold">
                    5-Point Pre-Graduation Readiness Gate
                  </Label>
                  {inspected.readinessChecks.map((chk) => (
                    <div
                      key={chk.label}
                      className="flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5">
                        {chk.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-rose-600" />
                        )}
                        <span className="font-medium">{chk.label}</span>
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        {chk.detail}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 rounded-md border bg-muted/20 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <Label className="font-medium">Risk Desk Interview Completed</Label>
                    <Switch
                      disabled={!canConfigure}
                      checked={inspected.interviewCompleted}
                      onCheckedChange={(v) =>
                        upsertGraduationExtension(
                          inspected.record.id,
                          inspected.record.traderName,
                          { interviewCompleted: v === true },
                          actor,
                        )
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <Label className="font-medium">Live LP Agreement Signed</Label>
                    <Switch
                      disabled={!canConfigure}
                      checked={inspected.agreementSigned}
                      onCheckedChange={(v) =>
                        upsertGraduationExtension(
                          inspected.record.id,
                          inspected.record.traderName,
                          { agreementSigned: v === true },
                          actor,
                        )
                      }
                    />
                  </div>
                </div>

                {inspected.demotedReason ? (
                  <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs">
                    <strong>Last Demotion:</strong> {inspected.demotedReason}
                  </div>
                ) : null}
              </div>

              <DialogFooter className="flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canConfigure}
                  onClick={() => {
                    const target = inspected;
                    setInspectId(null);
                    openEditor(target);
                  }}
                >
                  Configure LP / Routing
                </Button>
                {inspected.record.status === "live_active" ? (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={!canConfigure}
                    onClick={() => {
                      setDemoting(inspected);
                      setInspectId(null);
                      setDemoteReason("");
                    }}
                  >
                    Demote to Sim
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={!canConfigure || inspected.hasBreachOrClusterBlock}
                    onClick={() => {
                      handleActivateLive(inspected);
                      setInspectId(null);
                    }}
                  >
                    Activate Live A-Book
                  </Button>
                )}
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 2: LP Allocation, Routing & Invite */}
      <Dialog
        open={Boolean(editing)}
        onOpenChange={(o) => {
          if (!o) {
            setEditing(null);
            setAllocError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Configure LP &amp; Routing · {editing?.record.traderName}</DialogTitle>
            <DialogDescription>
              Assign external LP venue, hedge routing mode, margin allocation, and
              briefing slot.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs">Liquidity Provider Venue</Label>
              <Select value={lpVenue} onValueChange={setLpVenue}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LP_VENUE_CATALOG.map((v) => (
                    <SelectItem key={v.venue} value={v.venue}>
                      {v.venue}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">A-Book Routing Mode</Label>
              <Select
                value={routingMode}
                onValueChange={(v) => setRoutingMode(v as RoutingBookMode)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="shadow_copy">Shadow Copy (0% LP Hedge)</SelectItem>
                  <SelectItem value="hybrid_50">Hybrid (50% STP Hedge)</SelectItem>
                  <SelectItem value="full_abook_100">Full A-Book (100% STP)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="live-cap-usd" className="text-xs">
                Live Margin Allocation (USD)
              </Label>
              <Input
                id="live-cap-usd"
                type="number"
                step="25000"
                value={allocatedUsd}
                onChange={(e) => {
                  setAllocatedUsd(e.target.value);
                  if (allocError) setAllocError(null);
                }}
                className="h-9 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="interview-slot" className="text-xs">
                Risk Desk Interview Slot
              </Label>
              <Input
                id="interview-slot"
                value={interviewSlot}
                onChange={(e) => setInterviewSlot(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            {allocError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{allocError}</p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleDispatchInvite}>
              Dispatch Live Invite
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Demote to Sim (B-Book) */}
      <Dialog
        open={Boolean(demoting)}
        onOpenChange={(o) => {
          if (!o) {
            setDemoting(null);
            setDemoteError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Demote {demoting?.record.traderName} to Sim?</DialogTitle>
            <DialogDescription>
              Halts live LP STP routing immediately (0% hedge) and returns the account to
              the eligible B-Book pool.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            value={demoteReason}
            onChange={(e) => {
              setDemoteReason(e.target.value);
              if (demoteError) setDemoteError(null);
            }}
            placeholder="e.g. Style drift / excessive news exposure on live LP sub-account…"
          />
          {demoteError ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">{demoteError}</p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDemoting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleConfirmDemote}>
              Confirm Demotion
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 4: Nominate Qualifying Funded Trader */}
      <Dialog open={nominateOpen} onOpenChange={setNominateOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Nominate Funded Trader for A-Book</DialogTitle>
            <DialogDescription>
              Top active funded tenant accounts not yet enrolled in the Sim-to-Live
              pipeline.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-72 divide-y overflow-y-auto rounded-md border">
            {report.nominationCandidates.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">
                No active funded accounts available for nomination.
              </p>
            ) : (
              report.nominationCandidates.map((cand) => (
                <div
                  key={cand.accountId}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold">{cand.traderName}</div>
                    <div className="font-mono text-[10px] text-muted-foreground">
                      {cand.accountLogin} · {formatCurrency(cand.accountBalance, currency)}{" "}
                      · {cand.paidPayoutsCount} payout(s) · +{cand.netProfitPct}%
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={cand.alreadyInPipeline ? "secondary" : "default"}
                    className="h-7 px-2.5 text-xs"
                    disabled={!canConfigure || cand.alreadyInPipeline}
                    onClick={() => handleNominate(cand)}
                  >
                    {cand.alreadyInPipeline ? "In Pipeline" : "Nominate"}
                  </Button>
                </div>
              ))
            )}
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setNominateOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 5: Graduation Trigger Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(o) => {
          setPolicyOpen(o);
          if (!o) setPolicyError(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Graduation Trigger Policy</DialogTitle>
            <DialogDescription>
              Persisted eligibility rules controlling the 5-point A-Book readiness gate.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Min Verified Payouts</Label>
                <Input
                  type="number"
                  min={1}
                  max={24}
                  disabled={!canConfigure}
                  value={policyDraft.minPayouts}
                  onChange={(e) =>
                    setPolicyDraft((p) => ({
                      ...p,
                      minPayouts: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Min Net Profit %</Label>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  disabled={!canConfigure}
                  value={policyDraft.minNetProfitPct}
                  onChange={(e) =>
                    setPolicyDraft((p) => ({
                      ...p,
                      minNetProfitPct: Number(e.target.value),
                    }))
                  }
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Max Open Critical Breaches</Label>
              <Input
                type="number"
                min={0}
                max={5}
                disabled={!canConfigure}
                value={policyDraft.maxOpenBreachesAllowed}
                onChange={(e) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    maxOpenBreachesAllowed: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <Label className="font-medium">Require Risk Desk Interview</Label>
              <Switch
                disabled={!canConfigure}
                checked={policyDraft.requireInterviewComplete}
                onCheckedChange={(v) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    requireInterviewComplete: v === true,
                  }))
                }
              />
            </div>
            {policyError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{policyError}</p>
            ) : null}
          </div>
          <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canConfigure}
              onClick={() => {
                resetGraduationTriggerPolicy(actor);
                setPolicyDraft(DEFAULT_GRADUATION_TRIGGER_POLICY);
              }}
            >
              Defaults
            </Button>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setPolicyOpen(false)}>
                Close
              </Button>
              <Button size="sm" disabled={!canConfigure} onClick={handleSavePolicy}>
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
