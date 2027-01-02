"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Download,
  Gauge,
  Lock,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  TrendingDown,
  Users,
} from "lucide-react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { useClusterCases } from "@/lib/clusters-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantBreaches,
  getTenantPayouts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { listAmlAlerts, useAmlVersion } from "../aml-store";
import { effectiveBreachStatus, useBreachVersion } from "../breach-store";
import {
  createRiskCase,
  getRiskCases,
  useRiskCaseVersion,
} from "../risk-case-store";
import {
  DEFAULT_SCORING_MODEL,
  OVERRIDE_LABEL,
  buildTraderRiskCsvRows,
  computeFleetBandDistribution,
  scoreTraderWithContext,
  validateOverrideRationale,
  validateScoringModelConfig,
  type ManualOverrideKind,
  type RiskBand,
  type RoutingRecommendation,
  type ScoredTraderRecord,
  type ScoringModelConfig,
} from "../trader-risk-scoring-logic";
import {
  clearTraderRiskOverride,
  recordTraderEscalatedCase,
  resetScoringModelConfig,
  saveScoringModelConfig,
  setTraderRiskOverride,
  useTraderRiskScoringOpsState,
} from "../trader-risk-scoring-ops-store";

const ACTIVE_RISK_CASE_STATUSES = new Set([
  "open",
  "investigating",
  "escalated",
  "action-required",
]);

function bandTone(band: RiskBand): "danger" | "warning" | "info" | "success" {
  switch (band) {
    case "critical":
      return "danger";
    case "high":
      return "warning";
    case "watch":
      return "info";
    case "healthy":
    default:
      return "success";
  }
}

function bandBarColor(band: RiskBand): string {
  switch (band) {
    case "critical":
      return "bg-rose-500";
    case "high":
      return "bg-amber-500";
    case "watch":
      return "bg-sky-500";
    case "healthy":
    default:
      return "bg-emerald-500";
  }
}

function routingTone(
  rec: RoutingRecommendation,
): "success" | "muted" | "warning" | "danger" {
  switch (rec) {
    case "a_book_stp":
      return "success";
    case "restrict_review":
      return "danger";
    case "watch_cap_1pct":
      return "warning";
    case "b_book_standard":
    default:
      return "muted";
  }
}

function MiniTrend({ series }: { series: number[] }) {
  const max = 100;
  const w = 48;
  const h = 16;
  const step = w / Math.max(1, series.length - 1);
  const points = series.map(
    (v, i) => `${(i * step).toFixed(1)},${(h - (v / max) * (h - 2) - 1).toFixed(1)}`,
  );
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="7-day score trend" role="img">
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function DimBar({ label, value }: { label: string; value: number }) {
  return (
    <span className="flex items-center gap-1" title={`${label}: ${value}/100`}>
      <span className="w-3.5 text-[9px] font-bold uppercase text-muted-foreground">{label}</span>
      <span className="h-1.5 w-8 overflow-hidden rounded-full bg-muted">
        <span
          className={`block h-full rounded-full ${
            value >= 70 ? "bg-emerald-500" : value >= 45 ? "bg-amber-500" : "bg-rose-500"
          }`}
          style={{ width: `${value}%` }}
        />
      </span>
      <span className="w-5 font-mono text-[10px] font-bold tabular-nums">{value}</span>
    </span>
  );
}

export function TraderRiskScoringPage() {
  const { runtime, tenant, navigate, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = tenant.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  const ops = useTraderRiskScoringOpsState();
  const breachVersion = useBreachVersion();
  const riskCaseVersion = useRiskCaseVersion();
  const amlVersion = useAmlVersion();
  const clusters = useClusterCases(tid);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [band, setBand] = useState<"all" | RiskBand>("all");
  const [phaseFilter, setPhaseFilter] = useState("all");
  const [routingFilter, setRoutingFilter] = useState("all");
  const [deterioratingOnly, setDeterioratingOnly] = useState(false);

  // Inline quick threshold edits
  const [inlineReview, setInlineReview] = useState(String(ops.model.reviewThreshold));
  const [inlineSuspend, setInlineSuspend] = useState(String(ops.model.suspendThreshold));
  const [inlineDrop, setInlineDrop] = useState(String(ops.model.deteriorationDropThreshold));

  // Dialogs
  const [modelOpen, setModelOpen] = useState(false);
  const [draftModel, setDraftModel] = useState<ScoringModelConfig>(ops.model);
  const [modelError, setModelError] = useState<string | null>(null);

  const [inspectRecord, setInspectRecord] = useState<ScoredTraderRecord | null>(null);

  const [overrideTarget, setOverrideTarget] = useState<ScoredTraderRecord | null>(null);
  const [overrideKind, setOverrideKind] = useState<ManualOverrideKind>("watchlist");
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideError, setOverrideError] = useState<string | null>(null);

  const scoredAll = useMemo(() => {
    void breachVersion;
    void riskCaseVersion;
    void amlVersion;

    const traders = getTenantTraders(tid);
    const breaches = getTenantBreaches(tid).map((b) => ({
      ...b,
      status: effectiveBreachStatus(b),
    }));
    const riskCases = getRiskCases(tid);
    const amlAlerts = listAmlAlerts();
    const payouts = getTenantPayouts(tid);
    const activeClusters = clusters.filter((c) => c.status !== "dismissed");

    return traders
      .map((t) => {
        const myBreaches = breaches.filter((b) => b.traderId === t.id);
        const openBreaches = myBreaches.filter((b) => b.status === "open");
        const openCritical = openBreaches.filter((b) => b.severity === "critical");
        const amlHoldActive = amlAlerts.some(
          (a) =>
            a.traderId === t.id &&
            a.payoutHold &&
            (a.status === "open" || a.status === "investigating" || a.status === "escalated"),
        );
        const activeRiskCaseCount = riskCases.filter(
          (rc) => rc.traderId === t.id && ACTIVE_RISK_CASE_STATUSES.has(rc.status),
        ).length;
        const clusterHitCount = activeClusters.filter((c) =>
          c.traderIds.includes(t.id),
        ).length;
        const pendingPayoutUsd = payouts
          .filter((p) => p.traderId === t.id && p.status === "pending")
          .reduce((sum, p) => sum + p.amount, 0);

        return scoreTraderWithContext(
          t,
          {
            openBreachCount: openBreaches.length,
            openCriticalBreachCount: openCritical.length,
            totalBreachCount: myBreaches.length,
            amlHoldActive,
            activeRiskCaseCount,
            clusterHitCount,
            pendingPayoutUsd,
            override: ops.overridesByTraderId[t.id] ?? null,
          },
          ops.model,
        );
      })
      .sort((a, b) => a.composite - b.composite);
  }, [tid, breachVersion, riskCaseVersion, amlVersion, clusters, ops.model, ops.overridesByTraderId]);

  const distribution = useMemo(
    () => computeFleetBandDistribution(scoredAll),
    [scoredAll],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scoredAll.filter((s) => {
      if (band !== "all" && s.band !== band) return false;
      if (phaseFilter !== "all" && (s.trader.challengePhase ?? "none") !== phaseFilter) {
        return false;
      }
      if (routingFilter !== "all" && s.routingRecommendation !== routingFilter) {
        return false;
      }
      if (deterioratingOnly && !s.isDeteriorating) return false;
      if (!q) return true;
      return (
        s.trader.name.toLowerCase().includes(q) ||
        s.trader.country.toLowerCase().includes(q) ||
        s.trader.id.toLowerCase().includes(q) ||
        s.drivers.some((d) => d.toLowerCase().includes(q))
      );
    });
  }, [scoredAll, searchQuery, band, phaseFilter, routingFilter, deterioratingOnly]);

  const filteredIds = useMemo(() => filtered.map((s) => s.trader.id), [filtered]);
  const selection = useRowSelection("trader-risk-scoring", filteredIds);
  const allVisibleSelected = selection.isAllSelected(filteredIds);

  const avgScore = scoredAll.length
    ? Math.round(scoredAll.reduce((sum, s) => sum + s.composite, 0) / scoredAll.length)
    : 0;
  const highRiskCount = scoredAll.filter((s) => s.composite < ops.model.reviewThreshold).length;
  const criticalCount = scoredAll.filter((s) => s.composite < ops.model.suspendThreshold).length;
  const deterioratingCount = scoredAll.filter((s) => s.isDeteriorating).length;
  const restrictCount = scoredAll.filter(
    (s) => s.routingRecommendation === "restrict_review",
  ).length;
  const aBookCandidateCount = scoredAll.filter(
    (s) => s.routingRecommendation === "a_book_stp",
  ).length;
  const highRiskFundedCapital = distribution
    .filter((d) => d.band === "critical" || d.band === "high")
    .reduce((sum, d) => sum + d.fundedCapitalUsd, 0);

  const handleSaveInlineThresholds = () => {
    if (!canConfigure) return;
    const nextConfig: ScoringModelConfig = {
      ...ops.model,
      reviewThreshold: Number(inlineReview),
      suspendThreshold: Number(inlineSuspend),
      deteriorationDropThreshold: Number(inlineDrop),
    };
    const err = validateScoringModelConfig(nextConfig);
    if (err) {
      toast({
        title: "Invalid thresholds",
        description: err,
        variant: "destructive",
      });
      return;
    }
    saveScoringModelConfig(nextConfig, actorLabel);
    toast({
      title: "Risk model thresholds saved",
      description: `Review <${nextConfig.reviewThreshold}, Suspend <${nextConfig.suspendThreshold}, Drop >=${nextConfig.deteriorationDropThreshold}.`,
    });
  };

  const openModelDialog = () => {
    setDraftModel({ ...ops.model });
    setModelError(null);
    setModelOpen(true);
  };

  const handleSaveModelDialog = () => {
    if (!canConfigure) return;
    const err = validateScoringModelConfig(draftModel);
    if (err) {
      setModelError(err);
      return;
    }
    saveScoringModelConfig(draftModel, actorLabel);
    setInlineReview(String(draftModel.reviewThreshold));
    setInlineSuspend(String(draftModel.suspendThreshold));
    setInlineDrop(String(draftModel.deteriorationDropThreshold));
    setModelOpen(false);
    toast({
      title: "Scoring model updated",
      description: "Fleet scores, bands, and routing recommendations recalculated.",
    });
  };

  const handleResetModel = () => {
    if (!canConfigure) return;
    resetScoringModelConfig(actorLabel);
    setDraftModel({ ...DEFAULT_SCORING_MODEL });
    setInlineReview(String(DEFAULT_SCORING_MODEL.reviewThreshold));
    setInlineSuspend(String(DEFAULT_SCORING_MODEL.suspendThreshold));
    setInlineDrop(String(DEFAULT_SCORING_MODEL.deteriorationDropThreshold));
    setModelError(null);
    toast({
      title: "Model reset to defaults",
      description: "Restored 30/25/25/20 weights and 55/35/8 thresholds.",
    });
  };

  const openOverrideDialog = (record: ScoredTraderRecord) => {
    setOverrideTarget(record);
    setOverrideKind(record.override?.kind ?? "watchlist");
    setOverrideReason(record.override?.reason ?? "");
    setOverrideError(null);
  };

  const handleApplyOverride = () => {
    if (!canConfigure || !overrideTarget) return;
    const err = validateOverrideRationale(overrideReason);
    if (err) {
      setOverrideError(err);
      return;
    }
    setTraderRiskOverride(
      overrideTarget.trader.id,
      overrideTarget.trader.name,
      overrideKind,
      overrideReason,
      actorLabel,
    );
    toast({
      title: `Override applied · ${overrideTarget.trader.name}`,
      description: `${OVERRIDE_LABEL[overrideKind]} saved and audited.`,
    });
    setOverrideTarget(null);
  };

  const handleClearOverride = (record: ScoredTraderRecord) => {
    if (!canConfigure) return;
    clearTraderRiskOverride(record.trader.id, record.trader.name, actorLabel);
    toast({
      title: "Override cleared",
      description: `${record.trader.name} returned to model-driven routing.`,
    });
    if (overrideTarget?.trader.id === record.trader.id) {
      setOverrideTarget(null);
    }
    if (inspectRecord?.trader.id === record.trader.id) {
      setInspectRecord(null);
    }
  };

  const handleEscalateSingle = (record: ScoredTraderRecord) => {
    const existingCase = ops.escalatedCaseIdsByTraderId[record.trader.id];
    if (existingCase) {
      navigate("risk-cases");
      return;
    }
    if (!canConfigure) return;
    const created = createRiskCase(tid, {
      severity: record.band === "critical" ? "critical" : "high",
      traderId: record.trader.id,
      traderName: record.trader.name,
      signal: `Trader Risk Score ${record.composite}/100 (${record.band})`,
      signalDetail:
        record.drivers.length > 0
          ? record.drivers.join("; ")
          : `Escalated from Trader Risk Scoring with routing recommendation ${record.routingLabel}.`,
    });
    recordTraderEscalatedCase(record.trader.id, created.id);
    toast({
      title: `Escalated to ${created.id}`,
      description: `Opened risk investigation case for ${record.trader.name}.`,
    });
  };

  const handleBulkAction = (kind: "watchlist" | "escalate") => {
    if (!canConfigure || selection.count === 0) return;
    const ids = [...selection.selectedIds];
    let count = 0;
    for (const id of ids) {
      const rec = scoredAll.find((s) => s.trader.id === id);
      if (!rec) continue;
      if (kind === "watchlist") {
        setTraderRiskOverride(
          id,
          rec.trader.name,
          "watchlist",
          "Bulk flagged from Trader Risk Scoring queue for enhanced review.",
          actorLabel,
        );
        count += 1;
      } else if (!ops.escalatedCaseIdsByTraderId[id]) {
        const created = createRiskCase(tid, {
          severity: rec.band === "critical" ? "critical" : "high",
          traderId: id,
          traderName: rec.trader.name,
          signal: `Trader Risk Score ${rec.composite}/100 (${rec.band})`,
          signalDetail: rec.drivers.join("; ") || "Bulk escalated from Trader Risk Scoring.",
        });
        recordTraderEscalatedCase(id, created.id);
        count += 1;
      }
    }
    selection.clear();
    toast({
      title: kind === "watchlist" ? `Tagged ${count} trader(s)` : `Escalated ${count} trader(s)`,
      description:
        kind === "watchlist"
          ? "Manual watchlist override recorded in audit trail."
          : "Risk Cases created for selected traders.",
    });
  };

  const handleExportCsv = () => {
    const rows = buildTraderRiskCsvRows(filtered, ops.model);
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`trader-risk-scoring-${tenant.slug}-${stamp}.csv`, rows);
    toast({
      title: "Risk scores exported",
      description: `Downloaded ${rows.length} scored trader rows.`,
    });
  };

  const weightTotal =
    Math.max(0, draftModel.weightAdherence) +
    Math.max(0, draftModel.weightDrawdown) +
    Math.max(0, draftModel.weightConsistency) +
    Math.max(0, draftModel.weightPatterns);
  const normPct = (w: number) =>
    weightTotal > 0 ? Math.round((Math.max(0, w) / weightTotal) * 100) : 0;

  return (
    <Page>
      <PageHeader
        title="Trader Risk Scoring"
        description="Explainable composite scoring fused with live breaches, AML holds, risk cases, and collusion clusters — with book-routing recommendations and audited overrides."
        icon={Gauge}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={openModelDialog}
              className="h-8 gap-1.5 text-xs"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Model Weights
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => navigate("risk-hub")}
              className="h-8 gap-1 text-xs"
            >
              Risk Hub
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canConfigure ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Read-only mode: <span className="font-mono">risk.configure</span> permission is
              required to persist threshold/weight changes, apply manual overrides, or escalate
              traders.
            </span>
          </div>
        ) : null}

        {/* 4-Card Live KPI Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Average Fleet Score"
            value={`${avgScore}/100`}
            icon={Gauge}
            tone={avgScore >= 70 ? "positive" : avgScore >= 50 ? "warning" : "negative"}
            deltaLabel={`${formatCurrency(highRiskFundedCapital, currency)} funded in High/Crit`}
          />
          <MetricCard
            label="High Risk & Restrict"
            value={`${highRiskCount} / ${restrictCount}`}
            icon={AlertTriangle}
            tone={highRiskCount > 0 ? "warning" : "positive"}
            deltaLabel={`Review cutoff < ${ops.model.reviewThreshold} · ${criticalCount} suspend recs`}
          />
          <MetricCard
            label="Deteriorating (7d)"
            value={deterioratingCount}
            icon={TrendingDown}
            tone={deterioratingCount > 0 ? "negative" : "positive"}
            deltaLabel={`Score dropped >= ${ops.model.deteriorationDropThreshold} pts`}
          />
          <MetricCard
            label="A-Book STP Candidates"
            value={aBookCandidateCount}
            icon={Users}
            tone="positive"
            deltaLabel="Healthy profitable funded traders"
          />
        </div>

        {/* Fleet Band Distribution & Capital Concentration Bar */}
        <Card>
          <CardContent className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Fleet Risk Band Distribution &amp; Capital Exposure
                </p>
                <p className="text-xs text-muted-foreground">
                  Click any band segment to filter the scored roster below.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("sim-to-live-desk")}>
                  Sim-to-Live Desk <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-cases")}>
                  Risk Cases <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("correlation-clusters")}>
                  Clusters <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("aml-alerts")}>
                  AML Alerts <ArrowUpRight className="h-3 w-3" />
                </Button>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {distribution.map((row) => {
                const selected = band === row.band;
                return (
                  <button
                    key={row.band}
                    type="button"
                    onClick={() => setBand(selected ? "all" : row.band)}
                    className={`space-y-1.5 rounded-lg border p-3 text-start transition-colors ${
                      selected
                        ? "border-primary bg-primary/5"
                        : "bg-muted/20 hover:border-primary/40"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <StatusBadge tone={bandTone(row.band)}>{row.label}</StatusBadge>
                      <span className="font-mono text-xs font-bold tabular-nums">
                        {row.traderCount} ({row.sharePct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full ${bandBarColor(row.band)}`}
                        style={{ width: `${Math.max(row.traderCount > 0 ? 4 : 0, row.sharePct)}%` }}
                      />
                    </div>
                    <p className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                      Alloc {formatCurrency(row.allocatedCapitalUsd, currency)} · Funded{" "}
                      {formatCurrency(row.fundedCapitalUsd, currency)}
                    </p>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Thresholds & Multi-Filter Controls */}
        <Card>
          <CardContent className="space-y-3 p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="trs-rev" className="text-[11px] text-muted-foreground">
                    Review below
                  </Label>
                  <Input
                    id="trs-rev"
                    type="number"
                    value={inlineReview}
                    disabled={!canConfigure}
                    onChange={(e) => setInlineReview(e.target.value)}
                    className="h-8 w-20 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="trs-sus" className="text-[11px] text-muted-foreground">
                    Suspend below
                  </Label>
                  <Input
                    id="trs-sus"
                    type="number"
                    value={inlineSuspend}
                    disabled={!canConfigure}
                    onChange={(e) => setInlineSuspend(e.target.value)}
                    className="h-8 w-20 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="trs-drop" className="text-[11px] text-muted-foreground">
                    7d Drop Alert
                  </Label>
                  <Input
                    id="trs-drop"
                    type="number"
                    value={inlineDrop}
                    disabled={!canConfigure}
                    onChange={(e) => setInlineDrop(e.target.value)}
                    className="h-8 w-20 font-mono text-xs"
                  />
                </div>
                <Button
                  size="sm"
                  onClick={handleSaveInlineThresholds}
                  disabled={!canConfigure}
                  className="h-8 gap-1.5 text-xs"
                >
                  {canConfigure ? <Save className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  Save Model
                </Button>
                <Button size="sm" variant="outline" onClick={openModelDialog} className="h-8 text-xs">
                  Weights ({ops.model.weightAdherence}/{ops.model.weightDrawdown}/{ops.model.weightConsistency}/{ops.model.weightPatterns})
                </Button>
              </div>
              <span className="text-[11px] text-muted-foreground">
                Showing {filtered.length} of {scoredAll.length} traders
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t pt-3">
              <div className="relative w-52">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search trader, country, driver…"
                  className="h-8 ps-8 text-xs"
                  aria-label="Search scored traders"
                />
              </div>
              <Select value={phaseFilter} onValueChange={setPhaseFilter}>
                <SelectTrigger className="h-8 w-32 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Phases</SelectItem>
                  <SelectItem value="funded">Funded</SelectItem>
                  <SelectItem value="phase-2">Phase 2</SelectItem>
                  <SelectItem value="phase-1">Phase 1</SelectItem>
                  <SelectItem value="none">None</SelectItem>
                </SelectContent>
              </Select>
              <Select value={routingFilter} onValueChange={setRoutingFilter}>
                <SelectTrigger className="h-8 w-40 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Routing</SelectItem>
                  <SelectItem value="a_book_stp">A-Book STP</SelectItem>
                  <SelectItem value="b_book_standard">B-Book Standard</SelectItem>
                  <SelectItem value="watch_cap_1pct">Watch / 1% Cap</SelectItem>
                  <SelectItem value="restrict_review">Restrict / Review</SelectItem>
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant={deterioratingOnly ? "destructive" : "outline"}
                onClick={() => setDeterioratingOnly((v) => !v)}
                className="h-8 text-xs"
              >
                Deteriorating Only ({deterioratingCount})
              </Button>
              {(["all", "critical", "high", "watch", "healthy"] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBand(b)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                    band === b
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>

            {selection.count > 0 ? (
              <BulkActionsBar
                count={selection.count}
                total={filtered.length}
                onClear={selection.clear}
              >
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canConfigure}
                  onClick={() => handleBulkAction("watchlist")}
                  className="h-7 text-xs"
                >
                  Tag Manual Watchlist
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={!canConfigure}
                  onClick={() => handleBulkAction("escalate")}
                  className="h-7 text-xs"
                >
                  Escalate to Risk Cases
                </Button>
              </BulkActionsBar>
            ) : null}
          </CardContent>
        </Card>

        <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
          <Activity className="mt-0.5 h-3 w-3 shrink-0" />
          R = Rule Adherence (live breaches, AML hold, risk cases, status), D = Drawdown Behavior,
          C = Consistency (win rate), P = Patterns (churn &amp; collusion clusters). Weights are
          normalized automatically to 100%.
        </p>

        {/* Scored Traders Table */}
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-b bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-2.5">
                      <Checkbox
                        checked={allVisibleSelected}
                        onCheckedChange={() => selection.toggleAll(filteredIds)}
                        aria-label="Select all visible traders"
                      />
                    </th>
                    <th className="px-3 py-2.5">Trader</th>
                    <th className="px-3 py-2.5">Score &amp; Band</th>
                    <th className="px-3 py-2.5">Dimensions</th>
                    <th className="px-3 py-2.5">7d Trend</th>
                    <th className="px-3 py-2.5">Live Signals</th>
                    <th className="px-3 py-2.5">Routing Rec.</th>
                    <th className="px-3 py-2.5 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No traders match the active filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((s) => {
                      const escalatedId = ops.escalatedCaseIdsByTraderId[s.trader.id];
                      return (
                        <tr key={s.trader.id} className="hover:bg-muted/20">
                          <td className="px-3 py-3">
                            <Checkbox
                              checked={selection.isSelected(s.trader.id)}
                              onCheckedChange={() => selection.toggle(s.trader.id)}
                              aria-label={`Select ${s.trader.name}`}
                            />
                          </td>
                          <td className="px-3 py-3">
                            <button
                              type="button"
                              onClick={() => navigate("trader-detail", { id: s.trader.id })}
                              className="text-start font-semibold text-foreground underline-offset-2 hover:underline"
                            >
                              {s.trader.name}
                            </button>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10.5px] text-muted-foreground">
                              <span>
                                {s.trader.country} · {s.trader.challengePhase ?? "none"}
                              </span>
                              {s.override ? (
                                <Badge variant="outline" className="px-1 py-0 text-[9.5px]">
                                  {OVERRIDE_LABEL[s.override.kind]}
                                </Badge>
                              ) : null}
                              {escalatedId ? (
                                <Badge variant="secondary" className="px-1 py-0 font-mono text-[9.5px]">
                                  {escalatedId}
                                </Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-bold tabular-nums">
                                {s.composite}
                              </span>
                              <StatusBadge tone={bandTone(s.band)}>{s.band}</StatusBadge>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
                              <DimBar label="R" value={s.adherence} />
                              <DimBar label="D" value={s.drawdown} />
                              <DimBar label="C" value={s.consistency} />
                              <DimBar label="P" value={s.patterns} />
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex items-center gap-1 ${
                                s.isDeteriorating
                                  ? "text-rose-600 dark:text-rose-400"
                                  : s.drop7d <= -8
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-muted-foreground"
                              }`}
                            >
                              <MiniTrend series={s.trend} />
                              {s.drop7d > 0 ? (
                                <ArrowDown className="h-3 w-3" />
                              ) : s.drop7d < 0 ? (
                                <ArrowUp className="h-3 w-3" />
                              ) : null}
                              <span className="font-mono text-[10.5px] font-bold tabular-nums">
                                {Math.abs(s.drop7d)}
                              </span>
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap gap-1">
                              {s.openBreachCount > 0 ? (
                                <StatusBadge tone="danger">
                                  {s.openBreachCount} breach{s.openBreachCount === 1 ? "" : "es"}
                                </StatusBadge>
                              ) : null}
                              {s.amlHoldActive ? (
                                <StatusBadge tone="danger">AML Hold</StatusBadge>
                              ) : null}
                              {s.clusterHitCount > 0 ? (
                                <StatusBadge tone="warning">
                                  Cluster ({s.clusterHitCount})
                                </StatusBadge>
                              ) : null}
                              {s.pendingPayoutUsd > 0 ? (
                                <Badge variant="outline" className="font-mono text-[10px]">
                                  Payout {formatCurrency(s.pendingPayoutUsd, currency)}
                                </Badge>
                              ) : null}
                              {s.openBreachCount === 0 &&
                              !s.amlHoldActive &&
                              s.clusterHitCount === 0 &&
                              s.pendingPayoutUsd === 0 ? (
                                <span className="text-[11px] text-muted-foreground">Clear</span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <StatusBadge tone={routingTone(s.routingRecommendation)}>
                              {s.routingLabel}
                            </StatusBadge>
                          </td>
                          <td className="px-3 py-3 text-end">
                            <div className="flex flex-wrap justify-end gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => setInspectRecord(s)}
                              >
                                Inspect
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!canConfigure}
                                className="h-7 px-2 text-[11px]"
                                onClick={() => openOverrideDialog(s)}
                              >
                                Override
                              </Button>
                              <Button
                                size="sm"
                                variant={escalatedId ? "secondary" : "ghost"}
                                disabled={!escalatedId && !canConfigure}
                                className="h-7 px-2 text-[11px]"
                                onClick={() => handleEscalateSingle(s)}
                              >
                                {escalatedId ? "View Case" : "Escalate"}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-[11px]"
                                onClick={() =>
                                  navigate("trader-detail", { id: s.trader.id, tab: "Coaching" })
                                }
                              >
                                Coach
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>

      {/* Scoring Model & Weights Dialog */}
      <Dialog open={modelOpen} onOpenChange={setModelOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Risk Scoring Model &amp; Dimension Weights</DialogTitle>
            <DialogDescription>
              Tune action cutoffs and relative dimension weights. Weights are automatically
              normalized to 100%.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="m-rev" className="text-xs">Review Cutoff</Label>
                <Input
                  id="m-rev"
                  type="number"
                  value={draftModel.reviewThreshold}
                  disabled={!canConfigure}
                  onChange={(e) => setDraftModel({ ...draftModel, reviewThreshold: Number(e.target.value) })}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="m-sus" className="text-xs">Suspend Cutoff</Label>
                <Input
                  id="m-sus"
                  type="number"
                  value={draftModel.suspendThreshold}
                  disabled={!canConfigure}
                  onChange={(e) => setDraftModel({ ...draftModel, suspendThreshold: Number(e.target.value) })}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="m-drop" className="text-xs">7d Drop Alert</Label>
                <Input
                  id="m-drop"
                  type="number"
                  value={draftModel.deteriorationDropThreshold}
                  disabled={!canConfigure}
                  onChange={(e) =>
                    setDraftModel({ ...draftModel, deteriorationDropThreshold: Number(e.target.value) })
                  }
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <p className="text-xs font-semibold text-foreground">
                Dimension Weights (Sum = {weightTotal} → Normalized 100%)
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="w-adh" className="text-[11px]">
                    Rule Adherence ({normPct(draftModel.weightAdherence)}%)
                  </Label>
                  <Input
                    id="w-adh"
                    type="number"
                    min="0"
                    value={draftModel.weightAdherence}
                    disabled={!canConfigure}
                    onChange={(e) => setDraftModel({ ...draftModel, weightAdherence: Number(e.target.value) })}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="w-dd" className="text-[11px]">
                    Drawdown Behavior ({normPct(draftModel.weightDrawdown)}%)
                  </Label>
                  <Input
                    id="w-dd"
                    type="number"
                    min="0"
                    value={draftModel.weightDrawdown}
                    disabled={!canConfigure}
                    onChange={(e) => setDraftModel({ ...draftModel, weightDrawdown: Number(e.target.value) })}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="w-con" className="text-[11px]">
                    Consistency ({normPct(draftModel.weightConsistency)}%)
                  </Label>
                  <Input
                    id="w-con"
                    type="number"
                    min="0"
                    value={draftModel.weightConsistency}
                    disabled={!canConfigure}
                    onChange={(e) => setDraftModel({ ...draftModel, weightConsistency: Number(e.target.value) })}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="w-pat" className="text-[11px]">
                    Trading Patterns ({normPct(draftModel.weightPatterns)}%)
                  </Label>
                  <Input
                    id="w-pat"
                    type="number"
                    min="0"
                    value={draftModel.weightPatterns}
                    disabled={!canConfigure}
                    onChange={(e) => setDraftModel({ ...draftModel, weightPatterns: Number(e.target.value) })}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            </div>
            {modelError ? (
              <p className="text-xs text-destructive">{modelError}</p>
            ) : null}
          </div>
          <DialogFooter className="flex flex-wrap justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={handleResetModel} disabled={!canConfigure}>
              Reset to Defaults
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setModelOpen(false)}>
                Close
              </Button>
              <Button onClick={handleSaveModelDialog} disabled={!canConfigure}>
                Save Model
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Explainable Score Inspector Dialog */}
      <Dialog
        open={Boolean(inspectRecord)}
        onOpenChange={(open) => {
          if (!open) setInspectRecord(null);
        }}
      >
        <DialogContent className="max-w-lg">
          {inspectRecord ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {inspectRecord.trader.name} — Score {inspectRecord.composite}/100
                </DialogTitle>
                <DialogDescription className="font-mono text-xs">
                  {inspectRecord.trader.id} · {inspectRecord.trader.country} ·{" "}
                  {inspectRecord.trader.challengePhase ?? "none"} · {inspectRecord.routingLabel}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <span className="text-[10.5px] text-muted-foreground">Account Balance / Equity</span>
                    <p className="font-mono font-semibold">
                      {formatCurrency(inspectRecord.trader.accountBalance, currency)} /{" "}
                      {formatCurrency(inspectRecord.trader.equity, currency)}
                    </p>
                  </div>
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <span className="text-[10.5px] text-muted-foreground">Total P&amp;L / Pending Payout</span>
                    <p className="font-mono font-semibold">
                      {formatCurrency(inspectRecord.trader.totalPnl, currency)} /{" "}
                      {formatCurrency(inspectRecord.pendingPayoutUsd, currency)}
                    </p>
                  </div>
                </div>
                <div className="space-y-1.5 rounded-md border p-3">
                  <p className="font-semibold text-foreground">Dimension Breakdown</p>
                  <div className="grid grid-cols-2 gap-2">
                    <DimBar label="R" value={inspectRecord.adherence} />
                    <DimBar label="D" value={inspectRecord.drawdown} />
                    <DimBar label="C" value={inspectRecord.consistency} />
                    <DimBar label="P" value={inspectRecord.patterns} />
                  </div>
                </div>
                <div className="space-y-1.5 rounded-md border p-3">
                  <p className="font-semibold text-foreground">Active Penalty Drivers</p>
                  {inspectRecord.drivers.length === 0 ? (
                    <p className="text-muted-foreground">No active penalties — clean standing.</p>
                  ) : (
                    <ul className="list-disc space-y-0.5 ps-4 text-muted-foreground">
                      {inspectRecord.drivers.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  )}
                </div>
                {inspectRecord.override ? (
                  <div className="flex items-start justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
                    <div>
                      <p className="font-semibold text-foreground">
                        Override: {OVERRIDE_LABEL[inspectRecord.override.kind]}
                      </p>
                      <p className="text-muted-foreground">{inspectRecord.override.reason}</p>
                      <p className="text-[10.5px] text-muted-foreground">
                        By {inspectRecord.override.actor} ·{" "}
                        {new Date(inspectRecord.override.atIso).toLocaleString()}
                      </p>
                    </div>
                    {canConfigure ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => handleClearOverride(inspectRecord)}
                      >
                        Clear
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <DialogFooter className="flex flex-wrap justify-between gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    navigate("trader-detail", { id: inspectRecord.trader.id, tab: "Coaching" });
                  }}
                >
                  Open Coaching
                </Button>
                <Button
                  onClick={() => navigate("trader-detail", { id: inspectRecord.trader.id })}
                >
                  Investigate Profile <ArrowRight className="ms-1 h-3.5 w-3.5" />
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Manual Risk Override Dialog */}
      <Dialog
        open={Boolean(overrideTarget)}
        onOpenChange={(open) => {
          if (!open) setOverrideTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manual Risk Override</DialogTitle>
            <DialogDescription>
              Apply an audited routing or watchlist override for{" "}
              <span className="font-semibold text-foreground">
                {overrideTarget?.trader.name}
              </span>
              .
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Override Action</Label>
              <Select
                value={overrideKind}
                onValueChange={(v) => setOverrideKind(v as ManualOverrideKind)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="watchlist">Manual Watchlist</SelectItem>
                  <SelectItem value="force_a_book">Force A-Book STP</SelectItem>
                  <SelectItem value="risk_cap_1pct">1% Per-Trade Risk Cap</SelectItem>
                  <SelectItem value="cleared_exception">Cleared Exception (B-Book)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ovr-reason" className="text-xs font-semibold">
                Mandatory Audit Rationale (min 8 chars)
              </Label>
              <Textarea
                id="ovr-reason"
                value={overrideReason}
                onChange={(e) => {
                  setOverrideReason(e.target.value);
                  if (overrideError) setOverrideError(null);
                }}
                placeholder="Document behavioral evidence, risk committee note, or exception approval…"
                rows={3}
                className="text-xs"
              />
              {overrideError ? (
                <p className="text-xs text-destructive">{overrideError}</p>
              ) : null}
            </div>
          </div>
          <DialogFooter className="flex flex-wrap justify-between gap-2">
            {overrideTarget?.override ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleClearOverride(overrideTarget)}
              >
                Clear Override
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setOverrideTarget(null)}>
                Cancel
              </Button>
              <Button onClick={handleApplyOverride}>Apply Override</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
