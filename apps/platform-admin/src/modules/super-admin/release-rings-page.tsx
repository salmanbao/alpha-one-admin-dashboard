"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Download,
  GitBranch,
  Lock,
  Pin,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  RING_VERSIONS,
  ensureTenantReleaseRing,
  moveTenantReleaseRing,
  setReleaseRingPin,
  toggleGlobalRolloutFreeze,
  useEnterpriseFleet,
  type ReleaseRingName,
  type TenantReleaseRing,
} from "@/lib/platform/enterprise-fleet-store";
import { evaluateReleaseRingGate } from "@/lib/platform/enterprise-fleet-logic";

const RING_LABELS: Record<ReleaseRingName, string> = {
  canary_5: "Canary (5%)",
  early_20: "Early Adopter (20%)",
  ga_standard: "GA Standard",
  enterprise_lts: "Enterprise LTS Pinned",
};

const RING_ORDER: readonly ReleaseRingName[] = [
  "canary_5",
  "early_20",
  "ga_standard",
  "enterprise_lts",
];

const NEXT_RING: Partial<Record<ReleaseRingName, ReleaseRingName>> = {
  canary_5: "early_20",
  early_20: "ga_standard",
};

type RingFilter = "all" | ReleaseRingName | "blocked";

interface EvaluatedRingRow {
  rec: TenantReleaseRing;
  gate: ReturnType<typeof evaluateReleaseRingGate>;
}

interface PendingSensitiveState {
  actionKey: string;
  title: string;
  consequence: string;
  blastRadius: string[];
  twoOperator?: boolean;
  approvalPayload?: unknown;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  tenantId?: string;
  execute: (reason: string) => void;
}

export function ReleaseRingsPage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Platform Operator";
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const allTenants = useTenants();
  const firmTenants = useMemo(
    () => allTenants.filter((t) => t.id !== "platform"),
    [allTenants],
  );
  const { releaseRings, releaseRolloutFrozen } = useEnterpriseFleet();
  const isFrozen = Boolean(releaseRolloutFrozen);

  const [ringFilter, setRingFilter] = useState<RingFilter>("all");
  const [inspectRecordId, setInspectRecordId] = useState<string | null>(null);
  const [pinDateDraft, setPinDateDraft] = useState("");
  const [pinReasonDraft, setPinReasonDraft] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingSensitiveState | null>(null);

  const unenrolledTenants = useMemo(() => {
    const enrolled = new Set(releaseRings.map((r) => r.tenantId));
    return firmTenants.filter((t) => !enrolled.has(t.id));
  }, [firmTenants, releaseRings]);

  const evaluated = useMemo<EvaluatedRingRow[]>(
    () =>
      releaseRings.map((rec) => ({
        rec,
        gate: evaluateReleaseRingGate({
          errorRatePct: rec.errorRatePct,
          p95LatencyMs: rec.p95LatencyMs,
        }),
      })),
    [releaseRings],
  );

  const filteredRows = useMemo(() => {
    if (ringFilter === "all") return evaluated;
    if (ringFilter === "blocked") return evaluated.filter((x) => !x.gate.canPromote);
    return evaluated.filter((x) => x.rec.ring === ringFilter);
  }, [evaluated, ringFilter]);

  const summary = useMemo(() => {
    const ltsCount = releaseRings.filter((r) => r.ring === "enterprise_lts").length;
    const canaryCount = releaseRings.filter(
      (r) => r.ring === "canary_5" || r.ring === "early_20",
    ).length;
    const blockedCount = evaluated.filter((x) => !x.gate.canPromote).length;
    return { ltsCount, canaryCount, blockedCount };
  }, [releaseRings, evaluated]);

  const inspectedRow = evaluated.find((x) => x.rec.id === inspectRecordId) ?? null;

  const openInspector = (rec: TenantReleaseRing) => {
    setInspectRecordId(rec.id);
    setPinDateDraft(rec.pinnedUntil ?? "");
    setPinReasonDraft("");
  };

  const handleEnrollTenant = (tenantId: string, tenantName: string, plan?: string) => {
    if (!canManage) return;
    const created = ensureTenantReleaseRing(tenantId, tenantName, plan);
    toast({
      title: `Enrolled ${tenantName}`,
      description: `Assigned to ${RING_LABELS[created.ring]} (${RING_VERSIONS[created.ring].trader}).`,
    });
  };

  const handleToggleGlobalFreeze = () => {
    if (!canManage) return;
    const nextFrozen = !isFrozen;
    setPendingAction({
      actionKey: "release_ring.global_freeze",
      title: nextFrozen
        ? "Engage Global Canary Rollout Freeze"
        : "Lift Global Canary Rollout Freeze",
      consequence: nextFrozen
        ? "Submits a two-operator approval request to halt all forward canary and early-adopter promotions across the fleet."
        : "Submits a two-operator approval request to resume canary and early-adopter promotions across the fleet.",
      blastRadius: [
        `${releaseRings.length} enrolled tenant(s) impacted`,
        `${summary.canaryCount} tenant(s) currently in canary / early adopter cohorts`,
        "Emergency rollbacks to Enterprise LTS remain permitted",
      ],
      twoOperator: true,
      approvalPayload: { frozen: nextFrozen },
      beforeState: {
        releaseRolloutFrozen: isFrozen,
        canaryCohortCount: summary.canaryCount,
      },
      afterState: {
        releaseRolloutFrozen: nextFrozen,
        canaryCohortCount: summary.canaryCount,
      },
      execute: (reason) => {
        toggleGlobalRolloutFreeze(nextFrozen, actor, reason);
      },
    });
  };

  const routeRingChange = (
    row: EvaluatedRingRow,
    targetRing: ReleaseRingName,
    sourceLabel: string,
  ) => {
    if (!canManage || row.rec.ring === targetRing) return;
    const { rec, gate } = row;
    const targetVersions = RING_VERSIONS[targetRing];
    const isForwardCanary = targetRing === "canary_5" || targetRing === "early_20";
    const isLtsOverride = rec.ring === "enterprise_lts" && targetRing !== "enterprise_lts";
    const isEmergencyRollback = targetRing === "enterprise_lts";

    if (isFrozen && isForwardCanary) {
      toast({
        title: "Global rollout freeze active",
        description: `Cannot promote ${rec.tenantName} to ${RING_LABELS[targetRing]} while the canary freeze is engaged.`,
        variant: "destructive",
      });
      return;
    }

    // Close inspector sheet before opening SensitiveActionDialog if open
    if (inspectRecordId) setInspectRecordId(null);

    if (!gate.canPromote && targetRing !== "enterprise_lts") {
      setPendingAction({
        actionKey: "release_ring.gate_override",
        title: `SLO Gate Override — ${rec.tenantName} to ${RING_LABELS[targetRing]}`,
        consequence: `Submits a two-operator approval request to bypass the failing canary SLO gate (${gate.blockedReason ?? "SLO threshold breached"}).`,
        blastRadius: [
          `Current error rate: ${rec.errorRatePct.toFixed(2)}% (limit 0.50%)`,
          `Current P95 latency: ${rec.p95LatencyMs}ms (limit 350ms)`,
          `Target version: ${targetVersions.trader} (API ${targetVersions.api})`,
        ],
        twoOperator: true,
        approvalPayload: { ringRecordId: rec.id, nextRing: targetRing },
        tenantId: rec.tenantId,
        beforeState: {
          ring: rec.ring,
          portalVersion: rec.traderPortalVersion,
          errorRatePct: rec.errorRatePct,
          p95LatencyMs: rec.p95LatencyMs,
        },
        afterState: {
          ring: targetRing,
          portalVersion: targetVersions.trader,
          gateOverride: true,
        },
        execute: (reason) => {
          moveTenantReleaseRing(rec.id, targetRing, actor, reason, { gateOverride: true });
        },
      });
      return;
    }

    if (isLtsOverride || isEmergencyRollback) {
      setPendingAction({
        actionKey: "release_ring.move",
        title: isEmergencyRollback
          ? `Rollback ${rec.tenantName} to Enterprise LTS`
          : `Unpin ${rec.tenantName} from Enterprise LTS`,
        consequence: isEmergencyRollback
          ? `Submits a two-operator request to pin ${rec.tenantName} to ${targetVersions.trader} (API ${targetVersions.api}).`
          : `Submits a two-operator request to lift the Enterprise LTS freeze on ${rec.tenantName} and move to ${RING_LABELS[targetRing]}.`,
        blastRadius: [
          isEmergencyRollback
            ? "Emergency rollback restores verified LTS stability"
            : `Removes LTS freeze${rec.pinnedUntil ? ` (currently pinned until ${rec.pinnedUntil})` : ""}`,
          `Portal bundle shifts from ${rec.traderPortalVersion} to ${targetVersions.trader}`,
        ],
        twoOperator: true,
        approvalPayload: { ringRecordId: rec.id, nextRing: targetRing },
        tenantId: rec.tenantId,
        beforeState: {
          ring: rec.ring,
          portalVersion: rec.traderPortalVersion,
          pinnedUntil: rec.pinnedUntil ?? "none",
        },
        afterState: {
          ring: targetRing,
          portalVersion: targetVersions.trader,
        },
        execute: (reason) => {
          moveTenantReleaseRing(rec.id, targetRing, actor, reason);
        },
      });
      return;
    }

    moveTenantReleaseRing(rec.id, targetRing, actor, sourceLabel);
    toast({
      title: `Moved ${rec.tenantName} to ${RING_LABELS[targetRing]}`,
      description: `Portal ${targetVersions.trader} · API ${targetVersions.api}.`,
    });
  };

  const handleSavePinDate = () => {
    if (!canManage || !inspectedRow) return;
    const trimmedDate = pinDateDraft.trim();
    const reason = pinReasonDraft.trim() || "Updated LTS freeze window from Release Rings console";
    setReleaseRingPin(inspectedRow.rec.id, trimmedDate || undefined, actor, reason);
    toast({
      title: trimmedDate ? "LTS freeze date updated" : "LTS freeze cleared",
      description: trimmedDate
        ? `${inspectedRow.rec.tenantName} pinned until ${trimmedDate}.`
        : `${inspectedRow.rec.tenantName} pin cleared.`,
    });
    setInspectRecordId(null);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "tenantId", header: "Tenant ID", value: (x) => x.rec.tenantId },
        { key: "tenantName", header: "Tenant", value: (x) => x.rec.tenantName },
        { key: "ring", header: "Cohort", value: (x) => RING_LABELS[x.rec.ring] },
        { key: "portalVersion", header: "Portal Version", value: (x) => x.rec.traderPortalVersion },
        { key: "apiSchemaVersion", header: "API Schema", value: (x) => x.rec.apiSchemaVersion },
        { key: "errorRatePct", header: "Error Rate %", value: (x) => x.rec.errorRatePct.toFixed(2) },
        { key: "p95LatencyMs", header: "P95 Latency ms", value: (x) => x.rec.p95LatencyMs },
        { key: "gate", header: "SLO Gate", value: (x) => (x.gate.canPromote ? "passing" : "blocked") },
        { key: "pinnedUntil", header: "LTS Pinned Until", value: (x) => x.rec.pinnedUntil ?? "" },
      ],
      `release-rings-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<EvaluatedRingRow>[] = [
    {
      key: "tenantName",
      header: "Tenant",
      sortValue: (x) => x.rec.tenantName,
      cell: (x) => (
        <div>
          <div className="font-medium text-foreground">{x.rec.tenantName}</div>
          <div className="text-[11px] text-muted-foreground">
            {x.rec.pinnedUntil
              ? `LTS Freeze until ${x.rec.pinnedUntil}`
              : `Updated ${x.rec.lastUpdatedAt}`}
          </div>
        </div>
      ),
    },
    {
      key: "ring",
      header: "Rollout Cohort",
      sortValue: (x) => RING_ORDER.indexOf(x.rec.ring),
      cell: (x) => (
        <div
          className="w-48"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Select
            value={x.rec.ring}
            disabled={!canManage}
            onValueChange={(val) =>
              routeRingChange(
                x,
                val as ReleaseRingName,
                "Cohort assignment from Release Rings console",
              )
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RING_ORDER.map((ringKey) => (
                <SelectItem key={ringKey} value={ringKey}>
                  {RING_LABELS[ringKey]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ),
    },
    {
      key: "versions",
      header: "Pinned Versions",
      sortValue: (x) => x.rec.traderPortalVersion,
      cell: (x) => (
        <div className="font-mono text-xs tabular-nums">
          <div className="text-foreground">Portal: {x.rec.traderPortalVersion}</div>
          <div className="text-[11px] text-muted-foreground">
            API: {x.rec.apiSchemaVersion}
          </div>
        </div>
      ),
    },
    {
      key: "telemetry",
      header: "Live Telemetry",
      numeric: true,
      sortValue: (x) => x.rec.errorRatePct,
      cell: (x) => (
        <div className="font-mono text-xs tabular-nums">
          <div
            className={
              x.rec.errorRatePct > 0.5
                ? "font-semibold text-rose-700 dark:text-rose-400"
                : "text-emerald-700 dark:text-emerald-400"
            }
          >
            Err: {x.rec.errorRatePct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-muted-foreground">
            P95: {x.rec.p95LatencyMs}ms
          </div>
        </div>
      ),
    },
    {
      key: "gate",
      header: "SLO Gate",
      sortValue: (x) => (x.gate.canPromote ? 1 : 0),
      cell: (x) =>
        x.gate.canPromote ? (
          <StatusBadge tone="success">
            <CheckCircle2 className="me-1 h-3 w-3" />
            Gate Passing
          </StatusBadge>
        ) : (
          <div>
            <StatusBadge tone="danger">Gate Blocked</StatusBadge>
            <div className="mt-1 max-w-[175px] whitespace-normal text-[11px] leading-snug text-rose-700 dark:text-rose-400">
              {x.gate.blockedReason}
            </div>
          </div>
        ),
    },
    {
      key: "actions",
      header: "Release Controls",
      cell: (x) => {
        const nextRing = NEXT_RING[x.rec.ring];
        return (
          <div
            className="flex flex-wrap items-center gap-1.5"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {nextRing ? (
              <Button
                size="sm"
                className="h-7 text-[11px]"
                variant={x.gate.canPromote ? "default" : "outline"}
                disabled={!canManage || (isFrozen && (nextRing === "canary_5" || nextRing === "early_20"))}
                onClick={() =>
                  routeRingChange(
                    x,
                    nextRing,
                    "Passed automated canary error-rate & P95 SLO gate",
                  )
                }
              >
                {x.gate.canPromote ? "Promote" : "Override Gate"}
              </Button>
            ) : null}
            {x.rec.ring !== "enterprise_lts" ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-[11px]"
                disabled={!canManage}
                onClick={() =>
                  routeRingChange(
                    x,
                    "enterprise_lts",
                    "Emergency rollback to verified LTS version",
                  )
                }
              >
                <RotateCcw className="me-1 h-3 w-3" />
                Rollback LTS
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-[11px]"
                onClick={() => openInspector(x.rec)}
              >
                <Pin className="me-1 h-3 w-3" />
                Pin Window
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  isFrozen
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : summary.blockedCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isFrozen
                      ? "bg-rose-600 dark:bg-rose-400"
                      : summary.blockedCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {isFrozen
                  ? "Global canary rollout freeze active"
                  : summary.blockedCount > 0
                    ? `${summary.blockedCount} tenant${summary.blockedCount === 1 ? "" : "s"} halted by SLO gate`
                    : "All release rings passing SLO gates"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant UI/API Version Pinning &amp; Canary Rollout Rings
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                <span>Staged rollout pipeline:</span>
                <span className="font-mono text-xs text-foreground">{RING_VERSIONS.canary_5.trader}</span>
                <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                <span className="font-mono text-xs text-foreground">{RING_VERSIONS.early_20.trader}</span>
                <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                <span className="font-mono text-xs text-foreground">{RING_VERSIONS.ga_standard.trader}</span>
                <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                <span className="font-mono text-xs text-foreground">{RING_VERSIONS.enterprise_lts.trader}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant={isFrozen ? "outline" : "destructive"}
              size="sm"
              disabled={!canManage}
              onClick={handleToggleGlobalFreeze}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {isFrozen ? "Lift Canary Freeze" : "Freeze Canary Rollouts"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Release ring metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Managed Tenant Fleet
              </span>
              <GitBranch className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {releaseRings.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {unenrolledTenants.length > 0
                ? `${unenrolledTenants.length} tenant(s) awaiting enrollment`
                : "100% of active firms enrolled"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Enterprise LTS Pinned
              </span>
              <Pin className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.ltsCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pinned to {RING_VERSIONS.enterprise_lts.trader}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Canary / Early Cohorts
              </span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.canaryCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Validating {RING_VERSIONS.canary_5.trader}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Promotion Gate Halts
              </span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.blockedCount > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.blockedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Error rate &gt;0.50% or P95 &gt;350ms
            </p>
          </div>
        </section>

        {/* Unenrolled Tenants Banner */}
        {unenrolledTenants.length > 0 ? (
          <Card className="border-amber-500/35 bg-amber-500/5">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
              <div>
                <p className="font-semibold text-foreground">
                  {unenrolledTenants.length} tenant{unenrolledTenants.length === 1 ? "" : "s"} not yet enrolled in a release ring
                </p>
                <p className="text-muted-foreground">
                  Enroll directly to bind UI bundle and API schema versions.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {unenrolledTenants.map((t) => (
                  <Button
                    key={t.id}
                    size="sm"
                    variant="outline"
                    disabled={!canManage}
                    onClick={() => handleEnrollTenant(t.id, t.name, t.plan)}
                  >
                    <Plus className="me-1 h-3.5 w-3.5" /> Enroll {t.name}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Ring Matrix DataTable */}
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="font-serif text-sm font-semibold">
                  Tenant Rollout Ring Matrix &amp; Live Canary Gate
                </CardTitle>
                <CardDescription className="text-xs">
                  SLO gate overrides, LTS unpins, and emergency rollbacks all route through two-operator approval. Click any row to inspect or edit its LTS freeze window.
                </CardDescription>
              </div>
            </div>
            <div
              className="inline-flex flex-wrap gap-0.5 self-start rounded-md border bg-muted/40 p-0.5"
              role="group"
              aria-label="Filter release rings"
            >
              <Button
                type="button"
                size="sm"
                variant={ringFilter === "all" ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setRingFilter("all")}
              >
                All ({evaluated.length})
              </Button>
              {RING_ORDER.map((r) => (
                <Button
                  key={r}
                  type="button"
                  size="sm"
                  variant={ringFilter === r ? "default" : "ghost"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setRingFilter(r)}
                >
                  {RING_LABELS[r]} ({evaluated.filter((x) => x.rec.ring === r).length})
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                variant={ringFilter === "blocked" ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setRingFilter("blocked")}
              >
                Gate Blocked ({summary.blockedCount})
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(x) => x.rec.id}
              searchableText={(x) =>
                `${x.rec.tenantName} ${x.rec.tenantId} ${RING_LABELS[x.rec.ring]} ${x.rec.traderPortalVersion} ${x.rec.apiSchemaVersion}`
              }
              searchPlaceholder="Search tenant, ring, or version…"
              onRowClick={(x) => openInspector(x.rec)}
              pageSize={10}
              emptyTitle="No tenants match filter"
              emptyDescription="Select a different cohort filter or clear the search query."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Tenant Release Ring Inspector Sheet */}
      <Sheet open={Boolean(inspectedRow)} onOpenChange={(o) => !o && setInspectRecordId(null)}>
        <SheetContent size="lg">
          {inspectedRow ? (
            <>
              <SheetHeader>
                <SheetTitle className="font-serif">{inspectedRow.rec.tenantName}</SheetTitle>
                <SheetDescription>
                  {RING_LABELS[inspectedRow.rec.ring]} · {inspectedRow.rec.traderPortalVersion}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-5 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Portal Bundle</p>
                    <p className="mt-1 font-mono font-semibold text-foreground">
                      {inspectedRow.rec.traderPortalVersion}
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">API Schema</p>
                    <p className="mt-1 font-mono font-semibold text-foreground">
                      {inspectedRow.rec.apiSchemaVersion}
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Error Rate</p>
                    <p
                      className={cn(
                        "mt-1 font-mono font-semibold tabular-nums",
                        inspectedRow.rec.errorRatePct > 0.5
                          ? "text-rose-700 dark:text-rose-400"
                          : "text-emerald-700 dark:text-emerald-400",
                      )}
                    >
                      {inspectedRow.rec.errorRatePct.toFixed(2)}%
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">P95 Latency</p>
                    <p className="mt-1 font-mono font-semibold tabular-nums text-foreground">
                      {inspectedRow.rec.p95LatencyMs}ms
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3.5">
                  <Label htmlFor="lts-pin-date" className="text-xs font-semibold">
                    LTS Freeze Until (optional date)
                  </Label>
                  <Input
                    id="lts-pin-date"
                    type="date"
                    disabled={!canManage}
                    value={pinDateDraft}
                    onChange={(e) => setPinDateDraft(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                  <Label htmlFor="lts-pin-reason" className="text-xs">
                    Audit Note
                  </Label>
                  <Input
                    id="lts-pin-reason"
                    disabled={!canManage}
                    value={pinReasonDraft}
                    onChange={(e) => setPinReasonDraft(e.target.value)}
                    placeholder="e.g. Holiday promo freeze window"
                    className="h-9 text-xs"
                  />
                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      size="sm"
                      disabled={!canManage}
                      onClick={handleSavePinDate}
                    >
                      Save Pin Date
                    </Button>
                    {inspectedRow.rec.pinnedUntil ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canManage}
                        onClick={() => {
                          setReleaseRingPin(
                            inspectedRow.rec.id,
                            undefined,
                            actor,
                            "Cleared LTS freeze pin from inspector",
                          );
                          toast({ title: `Cleared LTS pin for ${inspectedRow.rec.tenantName}` });
                          setInspectRecordId(null);
                        }}
                      >
                        Clear Pin
                      </Button>
                    ) : null}
                  </div>
                </div>
              </SheetBody>
              <SheetFooter className="sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() =>
                    navigate("tenant-detail", { tenantId: inspectedRow.rec.tenantId })
                  }
                >
                  Open Tenant Detail
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() => setInspectRecordId(null)}
                >
                  Done
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <SensitiveActionDialog
        open={Boolean(pendingAction)}
        onOpenChange={(o) => !o && setPendingAction(null)}
        actionKey={pendingAction?.actionKey ?? "release_ring.move"}
        title={pendingAction?.title ?? ""}
        consequence={pendingAction?.consequence ?? ""}
        blastRadius={pendingAction?.blastRadius}
        twoOperator={pendingAction?.twoOperator}
        approvalPayload={pendingAction?.approvalPayload}
        beforeState={pendingAction?.beforeState}
        afterState={pendingAction?.afterState}
        tenantId={pendingAction?.tenantId}
        requireReason
        onExecute={(reason) => {
          pendingAction?.execute(reason);
        }}
      />
    </Page>
  );
}
