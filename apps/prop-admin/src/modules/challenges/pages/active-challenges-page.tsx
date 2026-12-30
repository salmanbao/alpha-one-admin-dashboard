"use client";

import * as React from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CalendarPlus,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Flame,
  Gavel,
  LayoutGrid,
  List,
  Lock,
  MessageSquarePlus,
  MoreHorizontal,
  Search,
  ShieldAlert,
  Target,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantChallenges,
  getTenantPositions,
} from "@/lib/platform/mock-data";
import { exportToCsv } from "@/lib/platform/export-utils";
import { openViewInNewTab } from "@/lib/platform/view-links";
import {
  addChallengeNote,
  bulkExtendChallenges,
  effectiveChallenge,
  extendChallengeDays,
  forceFailChallenge,
  useChallengeOverrideVersion,
} from "@/modules/challenges/challenge-override-store";
import { validateForceFailInput } from "@/modules/challenges/challenges-overview-logic";
import {
  buildActiveChallengesCsvRows,
  buildActiveChallengesTelemetry,
  computeActiveChallengesMetrics,
  filterAndSortActiveChallenges,
  validateBulkExtendInput,
  validateRiskFlagNote,
  type ActiveChallengeTelemetry,
  type ActivePhaseFilter,
  type ActiveRiskBand,
  type ActiveRiskFilter,
  type ActiveSortKey,
} from "@/modules/challenges/active-challenges-logic";

function riskTone(band: ActiveRiskBand): "danger" | "warning" | "info" | "success" {
  switch (band) {
    case "danger":
      return "danger";
    case "warning":
      return "warning";
    case "near_pass":
      return "info";
    default:
      return "success";
  }
}

function formatPhase(phase: string): string {
  return phase.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ActiveChallengesPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const tid = runtime.tenant?.id ?? tenant?.id ?? "tenant-alpha";
  const currency = runtime.tenant?.currency ?? tenant?.currency ?? "USD";
  const actor = user?.name ?? "Prop firm admin";
  const canUpdate = hasPermission(user, "challenge.update");
  const canExport = hasPermission(user, "trader.export") || canUpdate;

  const overrideVersion = useChallengeOverrideVersion();

  const rawChallenges = React.useMemo(
    () => getTenantChallenges(tid).map(effectiveChallenge),
    [tid, overrideVersion],
  );
  const accounts = React.useMemo(() => getTenantAccounts(tid), [tid]);
  const positions = React.useMemo(() => getTenantPositions(tid), [tid]);
  const breaches = React.useMemo(() => getTenantBreaches(tid), [tid]);

  const activeItems = React.useMemo(
    () =>
      buildActiveChallengesTelemetry({
        challenges: rawChallenges,
        accounts,
        positions,
        breaches,
      }),
    [rawChallenges, accounts, positions, breaches],
  );

  const metrics = React.useMemo(
    () => computeActiveChallengesMetrics(activeItems),
    [activeItems],
  );

  const [viewMode, setViewMode] = React.useState<"table" | "cards">("table");
  const [riskFilter, setRiskFilter] = React.useState<ActiveRiskFilter>("all");
  const [phaseFilter, setPhaseFilter] = React.useState<ActivePhaseFilter>("all");
  const [platformFilter, setPlatformFilter] = React.useState<string>("all");
  const [sortKey, setSortKey] = React.useState<ActiveSortKey>("dd_risk_desc");
  const [search, setSearch] = React.useState("");

  const visibleItems = React.useMemo(
    () =>
      filterAndSortActiveChallenges(activeItems, {
        risk: riskFilter,
        phase: phaseFilter,
        platform: platformFilter,
        query: search,
        sort: sortKey,
      }),
    [activeItems, riskFilter, phaseFilter, platformFilter, search, sortKey],
  );

  const visibleIds = React.useMemo(() => visibleItems.map((c) => c.id), [visibleItems]);
  const selection = useRowSelection("challenges-active", visibleIds);

  // Dialog states
  const [inspectTarget, setInspectTarget] = React.useState<ActiveChallengeTelemetry | null>(null);

  const [noteTarget, setNoteTarget] = React.useState<ActiveChallengeTelemetry | null>(null);
  const [noteBody, setNoteBody] = React.useState("");
  const [notePinned, setNotePinned] = React.useState(false);
  const [noteIsRiskFlag, setNoteIsRiskFlag] = React.useState(false);

  const [extendTargets, setExtendTargets] = React.useState<ActiveChallengeTelemetry[] | null>(null);
  const [extendDays, setExtendDays] = React.useState<"7" | "14" | "30">("7");
  const [extendReason, setExtendReason] = React.useState("Proactive active evaluation buffer");

  const [failTarget, setFailTarget] = React.useState<ActiveChallengeTelemetry | null>(null);
  const [failReason, setFailReason] = React.useState("");
  const [failCode, setFailCode] = React.useState("");
  const [failError, setFailError] = React.useState<string | null>(null);

  const closeFail = () => {
    setFailTarget(null);
    setFailReason("");
    setFailCode("");
    setFailError(null);
  };

  const openNoteDialog = (item: ActiveChallengeTelemetry, flagRisk = false) => {
    setNoteBody("");
    setNotePinned(flagRisk);
    setNoteIsRiskFlag(flagRisk);
    setNoteTarget(item);
  };

  const handleSaveNote = () => {
    if (!noteTarget || !canUpdate) return;
    const err = validateRiskFlagNote(noteBody);
    if (err) {
      toast({ title: "Note required", description: err, variant: "destructive" });
      return;
    }
    const body = noteIsRiskFlag
      ? `[RISK REVIEW] ${noteBody.trim()}`
      : noteBody.trim();
    addChallengeNote(noteTarget, body, notePinned, actor);
    toast({
      title: noteIsRiskFlag ? "Risk review flagged" : "Note saved",
      description: `Recorded on ${noteTarget.traderName}'s active evaluation.`,
    });
    setNoteTarget(null);
    setNoteBody("");
  };

  const handleConfirmExtend = () => {
    if (!extendTargets || !canUpdate) return;
    const daysNum = Number(extendDays);
    const err = validateBulkExtendInput({
      selectedCount: extendTargets.length,
      days: daysNum,
      reason: extendReason,
    });
    if (err) {
      toast({ title: "Extension blocked", description: err, variant: "destructive" });
      return;
    }
    if (extendTargets.length === 1) {
      extendChallengeDays(extendTargets[0], daysNum, actor);
      addChallengeNote(extendTargets[0], `Extended +${daysNum}d: ${extendReason.trim()}`, false, actor);
      toast({
        title: `Extended ${extendTargets[0].traderName} (+${daysNum}d)`,
        description: `New deadline: ${extendTargets[0].daysLeft + daysNum}d left.`,
      });
    } else {
      const count = bulkExtendChallenges(extendTargets, daysNum, actor);
      selection.clear();
      toast({
        title: `Bulk extended ${count} challenge(s) (+${daysNum}d)`,
        description: extendReason.trim(),
      });
    }
    setExtendTargets(null);
  };

  const handleConfirmForceFail = () => {
    if (!failTarget || !canUpdate) return;
    const err = validateForceFailInput({ reason: failReason, mfaCode: failCode });
    if (err) {
      setFailError(err);
      return;
    }
    const overrideId = `ovr-${Date.now().toString(36).slice(-6)}`;
    forceFailChallenge(failTarget, failReason, overrideId, actor);
    toast({
      title: "EVL-20 override applied",
      description: `Force-failed ${failTarget.traderName} (${overrideId}).`,
    });
    closeFail();
  };

  const handleExportCsv = (onlySelected = false) => {
    if (!canExport) return;
    const targetRows = onlySelected
      ? visibleItems.filter((c) => selection.isSelected(c.id))
      : visibleItems;
    const csvRows = buildActiveChallengesCsvRows(targetRows);
    exportToCsv(`active-challenges-${Date.now()}`, csvRows);
    recordAudit({
      action: "Exported active challenges live telemetry CSV",
      entity: "challenge",
      module: "challenges",
      summary: `Exported ${csvRows.length} running evaluation(s)`,
      severity: "info",
    });
    toast({ title: "Active challenges exported", description: `${csvRows.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Active Challenges — Live Telemetry Desk"
        description="Real-time monitoring across running evaluations: live equity, daily/max drawdown utilization, open lot exposure, expiring deadlines, risk flags, and bulk extensions."
        icon={Activity}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("challenges")} className="gap-1">
              All Challenges <ExternalLink className="h-3 w-3" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("challenges-passed")} className="gap-1">
              Passed Queue <ExternalLink className="h-3 w-3" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("inactivity-sweeper")} className="gap-1">
              Inactivity Sweeper <ExternalLink className="h-3 w-3" />
            </Button>
            {canExport && (
              <Button size="sm" variant="outline" onClick={() => handleExportCsv(false)} className="gap-1.5">
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
            )}
            {canUpdate && (
              <Button
                size="sm"
                disabled={visibleItems.length === 0}
                onClick={() => {
                  const targets =
                    selection.count > 0
                      ? visibleItems.filter((c) => selection.isSelected(c.id))
                      : visibleItems;
                  setExtendDays("7");
                  setExtendReason("Proactive active evaluation buffer");
                  setExtendTargets(targets);
                }}
                className="gap-1.5"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                {selection.count > 0
                  ? `Bulk Extend (${selection.count})`
                  : `Bulk Extend (${visibleItems.length})`}
              </Button>
            )}
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canUpdate && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/70 p-3.5 text-sm dark:bg-amber-950/20">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Read-only active evaluation access
              </p>
              <p className="text-xs text-muted-foreground">
                Your role lacks <code className="font-mono">challenge.update</code> permission. Deadline extensions, notes, risk flags, and force-fail overrides are disabled.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Active Evaluations"
            value={metrics.totalActive}
            deltaLabel={`P1: ${metrics.phase1Count} · P2: ${metrics.phase2Count} · ${formatCurrency(metrics.totalActiveAumUsd, currency)}`}
            tone="info"
            icon={Activity}
          />
          <MetricCard
            label="Drawdown Danger"
            value={metrics.ddDangerCount}
            deltaLabel="≥70% DD used or breached"
            tone={metrics.ddDangerCount > 0 ? "negative" : "positive"}
            icon={AlertTriangle}
          />
          <MetricCard
            label="Near-Pass (≥80%)"
            value={metrics.nearPassCount}
            deltaLabel={`Avg progress: ${metrics.avgProgressPct}%`}
            tone="info"
            icon={Flame}
          />
          <MetricCard
            label="Expiring Soon (≤3d)"
            value={metrics.expiringSoonCount}
            deltaLabel="Proactive extension queue"
            tone={metrics.expiringSoonCount > 0 ? "warning" : "default"}
            icon={Clock}
          />
          <MetricCard
            label="Live Open Exposure"
            value={formatCurrency(metrics.netFloatingPnlUsd, currency)}
            deltaLabel={`${metrics.totalOpenPositions} pos · ${metrics.totalOpenLots} lots`}
            tone={metrics.netFloatingPnlUsd >= 0 ? "positive" : "negative"}
            icon={TrendingUp}
          />
        </div>

        {selection.count > 0 && (
          <BulkActionsBar
            count={selection.count}
            total={visibleItems.length}
            onClear={selection.clear}
          >
            {canUpdate && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setExtendDays("7");
                  setExtendReason("Selected cohort deadline extension");
                  setExtendTargets(visibleItems.filter((c) => selection.isSelected(c.id)));
                }}
              >
                <CalendarPlus className="me-1.5 h-3.5 w-3.5" /> Extend Selected
              </Button>
            )}
            {canExport && (
              <Button size="sm" variant="outline" onClick={() => handleExportCsv(true)}>
                <Download className="me-1.5 h-3.5 w-3.5" /> Export Selected
              </Button>
            )}
          </BulkActionsBar>
        )}

        <Card>
          <CardHeader className="space-y-3 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["all", `All (${metrics.totalActive})`],
                    ["dd_danger", `DD Danger (${metrics.ddDangerCount})`],
                    ["expiring", `Expiring ≤3d (${metrics.expiringSoonCount})`],
                    ["near_pass", `Near Pass (${metrics.nearPassCount})`],
                    ["with_positions", "Open Positions"],
                    ["has_notes", "With Notes"],
                  ] as const
                ).map(([id, label]) => (
                  <Button
                    key={id}
                    size="sm"
                    variant={riskFilter === id ? "default" : "outline"}
                    className="h-7 text-xs"
                    onClick={() => setRiskFilter(id)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant={viewMode === "table" ? "default" : "outline"}
                  className="h-7 px-2"
                  aria-label="Table view"
                  onClick={() => setViewMode("table")}
                >
                  <List className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant={viewMode === "cards" ? "default" : "outline"}
                  className="h-7 px-2"
                  aria-label="Card grid view"
                  onClick={() => setViewMode("cards")}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select value={phaseFilter} onValueChange={(v) => setPhaseFilter(v as ActivePhaseFilter)}>
                <SelectTrigger className="h-8 w-32 text-xs">
                  <SelectValue placeholder="Phase" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Phases</SelectItem>
                  <SelectItem value="phase-1">Phase 1</SelectItem>
                  <SelectItem value="phase-2">Phase 2</SelectItem>
                </SelectContent>
              </Select>
              <Select value={platformFilter} onValueChange={setPlatformFilter}>
                <SelectTrigger className="h-8 w-32 text-xs">
                  <SelectValue placeholder="Platform" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Platforms</SelectItem>
                  <SelectItem value="MT5">MT5</SelectItem>
                  <SelectItem value="MT4">MT4</SelectItem>
                  <SelectItem value="DXTrade">DXTrade</SelectItem>
                </SelectContent>
              </Select>
              <Select value={sortKey} onValueChange={(v) => setSortKey(v as ActiveSortKey)}>
                <SelectTrigger className="h-8 w-44 text-xs">
                  <SelectValue placeholder="Sort" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="dd_risk_desc">Highest DD Risk</SelectItem>
                  <SelectItem value="progress_desc">Highest Progress</SelectItem>
                  <SelectItem value="days_asc">Fewest Days Left</SelectItem>
                  <SelectItem value="floating_asc">Worst Floating P&amp;L</SelectItem>
                  <SelectItem value="capital_desc">Largest Account Size</SelectItem>
                </SelectContent>
              </Select>
              <div className="relative w-56">
                <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search trader, login, plan…"
                  className="h-8 ps-8 text-xs"
                />
              </div>
              <span className="ms-auto text-[11px] text-muted-foreground tabular-nums">
                {visibleItems.length} shown
              </span>
            </div>
          </CardHeader>

          <CardContent className={viewMode === "table" ? "p-0" : "pt-2"}>
            {visibleItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No active evaluations match the current filters.
              </div>
            ) : viewMode === "table" ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-start text-xs">
                  <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="w-10 px-3 py-2.5">
                        <Checkbox
                          aria-label="Select all active evaluations"
                          checked={selection.isAllSelected(visibleIds)}
                          onCheckedChange={() => selection.toggleAll(visibleIds)}
                        />
                      </th>
                      <th className="px-3 py-2.5 text-start">Trader &amp; Risk</th>
                      <th className="px-3 py-2.5 text-start">Login / Platform</th>
                      <th className="px-3 py-2.5 text-end">Size / Live Equity</th>
                      <th className="px-3 py-2.5 text-start">Profit Target</th>
                      <th className="px-3 py-2.5 text-start">Daily / Max DD</th>
                      <th className="px-3 py-2.5 text-end">Exposure</th>
                      <th className="px-3 py-2.5 text-end">Days</th>
                      <th className="w-12 px-3 py-2.5 text-end" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {visibleItems.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => setInspectTarget(c)}
                        className="cursor-pointer hover:bg-muted/20"
                      >
                        <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            aria-label={`Select ${c.traderName}`}
                            checked={selection.isSelected(c.id)}
                            onCheckedChange={() => selection.toggle(c.id)}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-semibold text-foreground">{c.traderName}</div>
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            <StatusBadge tone={riskTone(c.riskBand)}>
                              {c.riskBand.replace("_", " ")}
                            </StatusBadge>
                            {c.openBreachCount > 0 && (
                              <Badge variant="destructive" className="text-[10px]">
                                {c.openBreachCount} breach
                              </Badge>
                            )}
                            {c.operatorNotes.length > 0 && (
                              <Badge variant="outline" className="text-[10px]">
                                {c.operatorNotes.length} note(s)
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-mono font-medium">{c.login}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {c.platform} · {formatPhase(c.phase)} · {c.leverage}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-end font-mono tabular-nums">
                          <div className="font-semibold">{formatCurrency(c.liveEquityUsd, currency)}</div>
                          <div className="text-[10.5px] text-muted-foreground">
                            of {formatCurrency(c.accountSize, currency)}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <Progress value={Math.min(100, c.progressPct)} className="h-1.5 w-16" />
                            <span className="font-mono text-[11px] font-semibold">{c.progressPct}%</span>
                          </div>
                          <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                            {formatCurrency(c.currentProfit, currency)} / {formatCurrency(c.profitTarget, currency)}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="space-y-1 text-[10.5px] font-mono tabular-nums">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">D</span>
                              <span className={c.dailyDdUsedPct >= 70 ? "font-bold text-destructive" : ""}>
                                {c.dailyDdUsedPct}%
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">M</span>
                              <span className={c.maxDdUsedPct >= 70 ? "font-bold text-destructive" : ""}>
                                {c.maxDdUsedPct}%
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-end font-mono tabular-nums">
                          <div className={c.floatingPnlUsd < 0 ? "text-destructive font-semibold" : "text-emerald-700 font-semibold"}>
                            {c.openPositionsCount > 0 ? formatCurrency(c.floatingPnlUsd, currency) : "Flat"}
                          </div>
                          <div className="text-[10.5px] text-muted-foreground">
                            {c.openPositionsCount} pos · {c.openLots} lots
                          </div>
                        </td>
                        <td className="px-3 py-3 text-end font-mono tabular-nums">
                          <span className={c.expiringSoon ? "font-bold text-destructive" : ""}>
                            {c.daysLeft}d
                          </span>
                        </td>
                        <td className="px-3 py-3 text-end" onClick={(e) => e.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Row actions">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-48 text-xs">
                              <DropdownMenuItem onClick={() => setInspectTarget(c)}>
                                <Eye className="me-2 h-3.5 w-3.5" /> Live Telemetry
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => openPanel("challenge-edit", { id: c.id })}>
                                <Target className="me-2 h-3.5 w-3.5" /> Edit Challenge
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => openViewInNewTab("challenge-edit", { id: c.id })}>
                                <ArrowUpRight className="me-2 h-3.5 w-3.5" /> Open in New Tab
                              </DropdownMenuItem>
                              {canUpdate && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    onClick={() => {
                                      setExtendDays("7");
                                      setExtendReason("Individual evaluation extension");
                                      setExtendTargets([c]);
                                    }}
                                  >
                                    <CalendarPlus className="me-2 h-3.5 w-3.5" /> Extend Deadline
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => openNoteDialog(c, false)}>
                                    <MessageSquarePlus className="me-2 h-3.5 w-3.5" /> Notes ({c.operatorNotes.length})
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => openNoteDialog(c, true)}>
                                    <AlertTriangle className="me-2 h-3.5 w-3.5" /> Flag Risk Review
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onClick={() => setFailTarget(c)}
                                  >
                                    <Gavel className="me-2 h-3.5 w-3.5" /> Force Fail (EVL-20)
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {visibleItems.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => setInspectTarget(c)}
                    className="cursor-pointer space-y-2.5 rounded-lg border p-3.5 text-xs transition hover:bg-muted/20"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-sm">{c.traderName}</p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {c.login} · {c.platform} · {formatPhase(c.phase)}
                        </p>
                      </div>
                      <StatusBadge tone={riskTone(c.riskBand)}>
                        {c.riskBand.replace("_", " ")}
                      </StatusBadge>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-muted-foreground">Target Progress</span>
                        <span className="font-mono font-semibold">{c.progressPct}%</span>
                      </div>
                      <Progress value={Math.min(100, c.progressPct)} className="h-1.5" />
                    </div>
                    <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/30 p-2 font-mono text-[11px]">
                      <div>
                        <p className="text-[10px] text-muted-foreground">Equity</p>
                        <p className="font-semibold">{formatCurrency(c.liveEquityUsd, currency)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">DD D/M</p>
                        <p className={c.ddDanger ? "font-bold text-destructive" : "font-semibold"}>
                          {c.dailyDdUsedPct}%/{c.maxDdUsedPct}%
                        </p>
                      </div>
                      <div className="text-end">
                        <p className="text-[10px] text-muted-foreground">Days</p>
                        <p className={c.expiringSoon ? "font-bold text-destructive" : "font-semibold"}>
                          {c.daysLeft}d
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-0.5" onClick={(e) => e.stopPropagation()}>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {c.openPositionsCount} pos · {c.openLots} lots
                      </span>
                      <div className="flex gap-1">
                        {canUpdate && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => {
                              setExtendDays("7");
                              setExtendReason("Individual evaluation extension");
                              setExtendTargets([c]);
                            }}
                          >
                            +Extend
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => openNoteDialog(c, false)}
                        >
                          Notes ({c.operatorNotes.length})
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </PageContent>

      {/* LIVE TELEMETRY INSPECTOR DIALOG */}
      <Dialog open={Boolean(inspectTarget)} onOpenChange={(o) => !o && setInspectTarget(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {inspectTarget?.traderName}
              {inspectTarget && (
                <StatusBadge tone={riskTone(inspectTarget.riskBand)}>
                  {inspectTarget.riskBand.replace("_", " ")}
                </StatusBadge>
              )}
            </DialogTitle>
            <DialogDescription>
              {inspectTarget?.name} · {inspectTarget?.login} ({inspectTarget?.platform} · {inspectTarget?.leverage})
            </DialogDescription>
          </DialogHeader>
          {inspectTarget && (
            <div className="space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-md border p-2.5">
                  <p className="text-muted-foreground">Live Balance</p>
                  <p className="font-mono text-sm font-semibold">{formatCurrency(inspectTarget.liveBalanceUsd, currency)}</p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-muted-foreground">Live Equity</p>
                  <p className="font-mono text-sm font-semibold">{formatCurrency(inspectTarget.liveEquityUsd, currency)}</p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-muted-foreground">Daily DD Used</p>
                  <p className={`font-mono text-sm font-semibold ${inspectTarget.dailyDdUsedPct >= 70 ? "text-destructive" : ""}`}>
                    {inspectTarget.dailyDdUsedPct}%
                  </p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-muted-foreground">Max DD Used</p>
                  <p className={`font-mono text-sm font-semibold ${inspectTarget.maxDdUsedPct >= 70 ? "text-destructive" : ""}`}>
                    {inspectTarget.maxDdUsedPct}%
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="font-semibold">Open Positions ({inspectTarget.openPositionsCount})</p>
                {inspectTarget.openPositions.length === 0 ? (
                  <div className="rounded-md border p-3 text-center text-muted-foreground">
                    Account is currently flat (no open positions).
                  </div>
                ) : (
                  <div className="max-h-40 overflow-y-auto rounded-md border">
                    <table className="w-full text-start">
                      <thead className="bg-muted/50 text-[11px] text-muted-foreground">
                        <tr>
                          <th className="p-2">Symbol</th>
                          <th className="p-2">Side</th>
                          <th className="p-2 text-end">Lots</th>
                          <th className="p-2 text-end">Entry / Curr</th>
                          <th className="p-2 text-end">P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y font-mono text-[11px]">
                        {inspectTarget.openPositions.map((p) => (
                          <tr key={p.id}>
                            <td className="p-2 font-semibold">{p.symbol}</td>
                            <td className="p-2 uppercase">{p.side}</td>
                            <td className="p-2 text-end">{p.volume}</td>
                            <td className="p-2 text-end">{p.entryPrice} / {p.currentPrice}</td>
                            <td className={`p-2 text-end font-semibold ${p.pnl < 0 ? "text-destructive" : "text-emerald-700"}`}>
                              {formatCurrency(p.pnl, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {inspectTarget.openBreachRules.length > 0 && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-destructive">
                  <p className="font-semibold">Open Risk Breaches</p>
                  <ul className="mt-1 list-disc ps-5">
                    {inspectTarget.openBreachRules.map((r, i) => (
                      <li key={`${r}-${i}`}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          <DialogFooter className="flex flex-wrap justify-between gap-2 sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {inspectTarget && canUpdate && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const target = inspectTarget;
                      setInspectTarget(null);
                      setExtendDays("7");
                      setExtendReason("Telemetry review extension");
                      setExtendTargets([target]);
                    }}
                  >
                    <CalendarPlus className="me-1.5 h-3.5 w-3.5" /> Extend
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const target = inspectTarget;
                      setInspectTarget(null);
                      openNoteDialog(target, true);
                    }}
                  >
                    <AlertTriangle className="me-1.5 h-3.5 w-3.5" /> Flag Risk
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      const target = inspectTarget;
                      setInspectTarget(null);
                      setFailTarget(target);
                    }}
                  >
                    <Gavel className="me-1.5 h-3.5 w-3.5" /> Force Fail
                  </Button>
                </>
              )}
            </div>
            <Button size="sm" onClick={() => setInspectTarget(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* NOTES & RISK FLAG DIALOG */}
      <Dialog open={Boolean(noteTarget)} onOpenChange={(o) => !o && setNoteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {noteIsRiskFlag ? "Flag Risk Review" : "Operator Notes"} · {noteTarget?.traderName}
            </DialogTitle>
            <DialogDescription>
              Persistent notes shared across Risk, Support, and Evaluations desks.
            </DialogDescription>
          </DialogHeader>
          {noteTarget && (
            <div className="space-y-3 text-xs">
              {noteTarget.operatorNotes.length > 0 && (
                <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-md border bg-muted/20 p-2.5">
                  {noteTarget.operatorNotes.map((n) => (
                    <div key={n.id} className="rounded border bg-card p-2">
                      <div className="flex justify-between text-[10px] text-muted-foreground">
                        <span>{n.author}{n.pinned ? " · Pinned" : ""}</span>
                        <span>{new Date(n.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="mt-0.5 text-foreground">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
              {canUpdate && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="ac-note-body">Note (min 8 chars) *</Label>
                    <Textarea
                      id="ac-note-body"
                      rows={3}
                      value={noteBody}
                      onChange={(e) => setNoteBody(e.target.value)}
                      placeholder="Add operational or risk review note…"
                      className="text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2">
                    <span>Pin to top</span>
                    <Switch checked={notePinned} onCheckedChange={setNotePinned} />
                  </div>
                </>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setNoteTarget(null)}>
              {canUpdate ? "Cancel" : "Close"}
            </Button>
            {canUpdate && (
              <Button onClick={handleSaveNote}>
                {noteIsRiskFlag ? "Flag & Save Note" : "Save Note"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* EXTEND / BULK EXTEND DIALOG */}
      <Dialog open={Boolean(extendTargets)} onOpenChange={(o) => !o && setExtendTargets(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Extend Deadline{extendTargets && extendTargets.length > 1 ? ` (${extendTargets.length} evaluations)` : ` · ${extendTargets?.[0]?.traderName ?? ""}`}
            </DialogTitle>
            <DialogDescription>
              Adds calendar days to selected running evaluations and logs an audit entry.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label>Duration</Label>
              <Select value={extendDays} onValueChange={(v) => setExtendDays(v as "7" | "14" | "30")}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7">+7 calendar days</SelectItem>
                  <SelectItem value="14">+14 calendar days</SelectItem>
                  <SelectItem value="30">+30 calendar days</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ac-ext-reason">Audit Reason (min 5 chars) *</Label>
              <Textarea
                id="ac-ext-reason"
                rows={2}
                value={extendReason}
                onChange={(e) => setExtendReason(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExtendTargets(null)}>Cancel</Button>
            <Button disabled={!canUpdate} onClick={handleConfirmExtend}>
              Extend +{extendDays}d
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* EVL-20 FORCE FAIL DIALOG */}
      <Dialog open={Boolean(failTarget)} onOpenChange={(o) => !o && closeFail()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-5 w-5" /> Force Fail (EVL-20) · {failTarget?.traderName}
            </DialogTitle>
            <DialogDescription>
              Ends the challenge immediately as failed. Recorded reason and 6-digit MFA code required.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="ac-ff-reason">Recorded Reason (min 10 chars) *</Label>
              <Textarea
                id="ac-ff-reason"
                rows={3}
                value={failReason}
                onChange={(e) => { setFailReason(e.target.value); if (failError) setFailError(null); }}
                className="text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ac-ff-code">2FA Step-Up Code (6 digits) *</Label>
              <Input
                id="ac-ff-code"
                inputMode="numeric"
                maxLength={6}
                value={failCode}
                onChange={(e) => { setFailCode(e.target.value.replace(/\D/g, "")); if (failError) setFailError(null); }}
                placeholder="123456"
                className="font-mono text-xs"
              />
            </div>
            {failError && (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 font-semibold text-destructive">
                {failError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeFail}>Cancel</Button>
            <Button variant="destructive" disabled={!canUpdate} onClick={handleConfirmForceFail}>
              Confirm Force Fail
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
