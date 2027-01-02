"use client";

/**
 * Copy Trading Analysis Page — Pairwise Copy & Inverse Trade Forensics Workbench
 * (`?view=copy-trading-analysis`).
 *
 * Separates same-direction Copy Matches from opposite-direction Inverse/Hedge
 * Matches using REAL matched position timestamps, computes Master → Slave
 * lead/lag attribution and lot-to-balance sizing parity, overlays live breach,
 * AML, and collusion cluster signals, and lets officers save investigations,
 * log Copy Events, escalate Risk Cases, or export Forensic Proof CSVs.
 */

import { useMemo, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  ArrowUpRight,
  BookmarkPlus,
  Clock,
  Copy,
  Download,
  Gauge,
  Lock,
  Search,
  Settings2,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { EmptyState } from "@/components/platform/guards";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { useClusterCases } from "@/lib/clusters-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantPositions,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import { listAmlAlerts, useAmlVersion } from "../aml-store";
import { effectiveBreachStatus, useBreachVersion } from "../breach-store";
import {
  DEFAULT_COPY_DETECTION_POLICY,
  buildCopyTradingEventsReport,
} from "../copy-trading-events-logic";
import { addManualCopyEvent } from "../copy-trading-events-ops-store";
import { createRiskCase } from "../risk-case-store";
import {
  DEFAULT_ANALYSIS_POLICY,
  analyzeAccountPair,
  buildAccountForensicSummary,
  buildForensicProofCsvRows,
  validateAnalysisNote,
  validateAnalysisPolicy,
  type AccountForensicSummary,
  type AnalysisPolicy,
  type AnalysisRange,
  type ForensicVerdict,
  type PairForensicReport,
} from "../copy-trading-analysis-logic";
import {
  attachInvestigationRiskCase,
  deleteForensicInvestigation,
  resetAnalysisPolicy,
  saveForensicInvestigation,
  updateAnalysisPolicy,
  useCopyTradingAnalysisOpsState,
} from "../copy-trading-analysis-ops-store";

function verdictMeta(verdict: ForensicVerdict): {
  label: string;
  tone: "danger" | "warning" | "success" | "muted";
} {
  switch (verdict) {
    case "likely_copy":
      return { label: "Likely Copy Trading", tone: "danger" };
    case "likely_inverse":
      return { label: "Likely Inverse Hedge", tone: "danger" };
    case "borderline":
      return { label: "Borderline Match", tone: "warning" };
    case "independent":
    default:
      return { label: "Independent", tone: "success" };
  }
}

function leaderLabel(report: PairForensicReport): string {
  switch (report.leaderAttribution) {
    case "account1_master":
      return `#${report.account1.login} leads (${report.account1LeadPct}%)`;
    case "account2_master":
      return `#${report.account2.login} leads (${(100 - report.account1LeadPct).toFixed(1)}%)`;
    case "balanced":
      return "Balanced / alternating";
    case "none":
    default:
      return "No matched legs";
  }
}

export function CopyTradingAnalysisPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const ops = useCopyTradingAnalysisOpsState();
  const breachVersion = useBreachVersion();
  const amlVersion = useAmlVersion();
  const clusters = useClusterCases(tid);

  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const positions = useMemo(() => getTenantPositions(tid), [tid]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const breaches = useMemo(() => {
    void breachVersion;
    return getTenantBreaches(tid).map((b) => ({
      ...b,
      status: effectiveBreachStatus(b),
    }));
  }, [tid, breachVersion]);
  const amlAlerts = useMemo(() => {
    void amlVersion;
    return listAmlAlerts();
  }, [amlVersion]);

  const quickPairs = useMemo(
    () =>
      buildCopyTradingEventsReport({
        tenantId: tid,
        positions,
        accounts,
        clusters,
        policy: DEFAULT_COPY_DETECTION_POLICY,
      }).events.slice(0, 4),
    [tid, positions, accounts, clusters],
  );

  // Form state
  const [login1, setLogin1] = useState("");
  const [login2, setLogin2] = useState("");
  const [range, setRange] = useState<AnalysisRange>("all");
  const [report, setReport] = useState<PairForensicReport | null>(null);

  // Dialogs
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveNote, setSaveNote] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<AnalysisPolicy>(ops.policy);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const runAnalysis = (overrideL1?: string, overrideL2?: string) => {
    const l1 = (overrideL1 ?? login1).trim();
    const l2 = (overrideL2 ?? login2).trim();
    if (!l1 || !l2) {
      toast({
        title: "Both logins required",
        description: "Select or enter two distinct account logins.",
        variant: "destructive",
      });
      return;
    }
    if (l1 === l2) {
      toast({
        title: "Accounts must differ",
        description: "Choose two distinct accounts to run pairwise forensics.",
        variant: "destructive",
      });
      return;
    }

    const s1 = buildAccountForensicSummary({
      login: l1,
      accounts,
      positions,
      traders,
      breaches,
      amlAlerts,
      range,
    });
    const s2 = buildAccountForensicSummary({
      login: l2,
      accounts,
      positions,
      traders,
      breaches,
      amlAlerts,
      range,
    });
    const next = analyzeAccountPair({
      summary1: s1,
      summary2: s2,
      clusters,
      policy: ops.policy,
    });
    setReport(next);
    toast({
      title: "Forensic analysis complete",
      description: `${verdictMeta(next.verdict).label} · copy ${next.copyCorrelationPct}% · inverse ${next.inverseCorrelationPct}%`,
    });
  };

  const handleSaveInvestigation = () => {
    if (!report) return;
    const err = validateAnalysisNote(saveNote);
    if (err) {
      setSaveError(err);
      return;
    }
    const id = `inv-${Date.now()}`;
    saveForensicInvestigation(
      {
        id,
        login1: report.account1.login,
        login2: report.account2.login,
        traderName1: report.account1.traderName,
        traderName2: report.account2.traderName,
        scope: report.scope,
        verdict: report.verdict,
        copyCorrelationPct: report.copyCorrelationPct,
        inverseCorrelationPct: report.inverseCorrelationPct,
        avgOpenDeltaSec: report.avgOpenDeltaSec,
        analystNote: saveNote.trim(),
        actor,
        savedAtIso: new Date().toISOString(),
      },
      actor,
    );
    toast({
      title: "Investigation saved",
      description: `Stored forensic snapshot ${id} for ${report.account1.login} ↔ ${report.account2.login}.`,
    });
    setSaveOpen(false);
    setSaveNote("");
    setSaveError(null);
  };

  const handleLogCopyEvent = () => {
    if (!report) return;
    const sameLeg = report.matchedPairs.find(
      (m) =>
        m.relation === "same_direction" &&
        !m.position1.id.startsWith("syn-") &&
        !m.position2.id.startsWith("syn-"),
    );
    if (!sameLeg) {
      toast({
        title: "No real matched copy leg",
        description:
          "Logging directly to Copy Trading Events requires two real same-direction positions.",
        variant: "destructive",
      });
      return;
    }
    const id = `cte-ana-${Date.now()}`;
    addManualCopyEvent(
      {
        id,
        tenantId: tid,
        position1Id: sameLeg.position1.id,
        position2Id: sameLeg.position2.id,
        openTimeDeltaMs: Math.round(sameLeg.openDeltaSec * 1000),
        closeTimeDeltaSec: 5,
        sharedIpDetected: report.clusterOverlapCount > 0,
        reasons: `Logged from Pairwise Analysis: ${report.verdictSummary}`,
        expired: false,
        createdAt: new Date().toISOString(),
      },
      actor,
    );
    toast({
      title: "Logged to Copy Events",
      description: `Created ${id} in the Copy Trading Events queue.`,
    });
  };

  const handleEscalateCase = () => {
    if (!report) return;
    const created = createRiskCase(tid, {
      severity:
        report.verdict === "likely_copy" || report.verdict === "likely_inverse"
          ? "critical"
          : "high",
      traderId: report.account2.traderId,
      traderName: report.account2.traderName,
      signal: `Pairwise analysis (${verdictMeta(report.verdict).label})`,
      signalDetail: `#${report.account1.login} (${report.account1.traderName}) ↔ #${report.account2.login} (${report.account2.traderName}) · ${report.verdictSummary}`,
    });
    const matchedSaved = ops.savedInvestigations.find(
      (s) =>
        s.login1 === report.account1.login &&
        s.login2 === report.account2.login &&
        !s.escalatedCaseId,
    );
    if (matchedSaved) {
      attachInvestigationRiskCase(matchedSaved.id, created.id, actor);
    }
    toast({
      title: `Escalated to ${created.id}`,
      description: `Opened risk case for #${report.account1.login} ↔ #${report.account2.login}.`,
    });
  };

  const handleExportProof = () => {
    if (!report) return;
    const rows = buildForensicProofCsvRows(report);
    if (rows.length === 0) {
      toast({
        title: "No matched legs to export",
        description: "The two accounts have zero overlapping symbol pairs.",
        variant: "destructive",
      });
      return;
    }
    exportToCsv(
      rows,
      [
        { key: "verdict", header: "Verdict", value: (r) => r.verdict },
        { key: "scope", header: "Scope", value: (r) => r.scope },
        { key: "copyCorrelationPct", header: "Copy Corr %", value: (r) => r.copyCorrelationPct },
        { key: "inverseCorrelationPct", header: "Inverse Corr %", value: (r) => r.inverseCorrelationPct },
        { key: "symbol", header: "Symbol", value: (r) => r.symbol },
        { key: "relation", header: "Relation", value: (r) => r.relation },
        { key: "login1", header: "Login 1", value: (r) => r.login1 },
        { key: "side1", header: "Side 1", value: (r) => r.side1 },
        { key: "vol1", header: "Vol 1", value: (r) => r.vol1 },
        { key: "entry1", header: "Entry 1", value: (r) => r.entry1 },
        { key: "openedAt1", header: "Opened 1", value: (r) => r.openedAt1 },
        { key: "login2", header: "Login 2", value: (r) => r.login2 },
        { key: "side2", header: "Side 2", value: (r) => r.side2 },
        { key: "vol2", header: "Vol 2", value: (r) => r.vol2 },
        { key: "entry2", header: "Entry 2", value: (r) => r.entry2 },
        { key: "openedAt2", header: "Opened 2", value: (r) => r.openedAt2 },
        { key: "openDeltaSec", header: "Open Delta (s)", value: (r) => r.openDeltaSec },
        { key: "leader", header: "Leader", value: (r) => r.leader },
        { key: "lotParityPct", header: "Lot Parity %", value: (r) => r.lotParityPct },
        { key: "entryPriceDiffPct", header: "Entry Diff %", value: (r) => r.entryPriceDiffPct },
        { key: "combinedPnlUsd", header: "Combined PnL", value: (r) => r.combinedPnlUsd },
      ],
      `copy-forensic-proof-${report.account1.login}-${report.account2.login}.csv`,
    );
    toast({
      title: "Proof packet exported",
      description: `Exported ${rows.length} matched leg(s) to CSV.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Copy Trading Analysis"
        description="Pairwise forensic workbench comparing same-direction Copy vs opposite-direction Inverse fills, real timestamp deltas, Master/Slave lead attribution, and lot parity."
        icon={ArrowLeftRight}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                setDraftPolicy({ ...ops.policy });
                setPolicyError(null);
                setPolicyOpen(true);
              }}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Sensitivity
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              disabled={!report}
              onClick={handleExportProof}
            >
              <Download className="h-3.5 w-3.5" />
              Export Proof CSV
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1 text-xs"
              onClick={() => navigate("risk-hub")}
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
              Read-only mode: <span className="font-mono">risk.configure</span>{" "}
              permission is required to save investigations, log copy events,
              escalate risk cases, or edit sensitivity thresholds.
            </span>
          </div>
        ) : null}

        {/* Connected Desks */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card px-3 py-2">
          <span className="me-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("copy-trading-events")}>
            Copy Events <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("inverse-trading-events")}>
            Inverse Events <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("correlation-clusters")}>
            Clusters <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("account-linkage-graph")}>
            Linkage Graph <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("account-ip-addresses")}>
            IP Trails <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("execution-forensics")}>
            Execution Forensics <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-cases")}>
            Risk Cases <ArrowUpRight className="h-3 w-3" />
          </Button>
        </div>

        {/* Pair Selection Form + Quick-Load Suspicious Pairs */}
        <div className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Search className="h-4 w-4 text-muted-foreground" />
              Pairwise Forensic Comparison
            </p>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1 text-xs"
              onClick={() => {
                setLogin1(login2);
                setLogin2(login1);
              }}
            >
              <ArrowLeftRight className="h-3 w-3" />
              Swap
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="cta-login1" className="text-xs">
                Account 1 (Login or Picker)
              </Label>
              <div className="flex gap-1.5">
                <Input
                  id="cta-login1"
                  value={login1}
                  onChange={(e) => setLogin1(e.target.value)}
                  placeholder="Enter login…"
                  className="h-9 font-mono text-xs"
                />
                <Select value="" onValueChange={(v) => setLogin1(v)}>
                  <SelectTrigger className="h-9 w-[110px] text-[11px]" aria-label="Pick account 1">
                    <SelectValue placeholder="Pick" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.slice(0, 30).map((a) => (
                      <SelectItem key={a.id} value={a.login}>
                        #{a.login} · {a.traderName.split(" ")[0]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cta-login2" className="text-xs">
                Account 2 (Login or Picker)
              </Label>
              <div className="flex gap-1.5">
                <Input
                  id="cta-login2"
                  value={login2}
                  onChange={(e) => setLogin2(e.target.value)}
                  placeholder="Enter login…"
                  className="h-9 font-mono text-xs"
                />
                <Select value="" onValueChange={(v) => setLogin2(v)}>
                  <SelectTrigger className="h-9 w-[110px] text-[11px]" aria-label="Pick account 2">
                    <SelectValue placeholder="Pick" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.slice(0, 30).map((a) => (
                      <SelectItem key={a.id} value={a.login}>
                        #{a.login} · {a.traderName.split(" ")[0]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cta-range" className="text-xs">
                Position Window
              </Label>
              <div className="flex gap-2">
                <Select
                  value={range}
                  onValueChange={(v) => setRange(v as AnalysisRange)}
                >
                  <SelectTrigger id="cta-range" className="h-9 flex-1 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All time</SelectItem>
                    <SelectItem value="24h">Last 24h</SelectItem>
                    <SelectItem value="7d">Last 7 days</SelectItem>
                    <SelectItem value="30d">Last 30 days</SelectItem>
                    <SelectItem value="90d">Last 90 days</SelectItem>
                  </SelectContent>
                </Select>
                <Button size="sm" className="h-9 gap-1.5 px-4 text-xs" onClick={() => runAnalysis()}>
                  <Search className="h-3.5 w-3.5" />
                  Analyze
                </Button>
              </div>
            </div>
          </div>

          {quickPairs.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Quick-Load Pairs:
              </span>
              {quickPairs.map((qp) => (
                <Button
                  key={qp.id}
                  size="sm"
                  variant="outline"
                  className="h-6 gap-1 px-2 font-mono text-[10px]"
                  onClick={() => {
                    setLogin1(qp.accountLogin1);
                    setLogin2(qp.accountLogin2);
                    runAnalysis(qp.accountLogin1, qp.accountLogin2);
                  }}
                >
                  #{qp.accountLogin1} ↔ #{qp.accountLogin2} · {qp.symbol}
                </Button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Forensic Report Output */}
        {report ? (
          <div className="space-y-4">
            {/* 5-Card Verdict KPI Strip */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <MetricCard
                label="Copy Correlation"
                value={`${report.copyCorrelationPct}%`}
                deltaLabel={`${report.sameDirectionCount} / ${report.totalCompared} same-side`}
                icon={Copy}
                tone={
                  report.copyCorrelationPct >= ops.policy.likelyCorrelationPct
                    ? "negative"
                    : "default"
                }
              />
              <MetricCard
                label="Inverse Correlation"
                value={`${report.inverseCorrelationPct}%`}
                deltaLabel={`${report.oppositeDirectionCount} / ${report.totalCompared} opposite-side`}
                icon={ArrowLeftRight}
                tone={
                  report.inverseCorrelationPct >= 50 ? "negative" : "default"
                }
              />
              <MetricCard
                label="Avg Open Delta"
                value={`${report.avgOpenDeltaSec}s`}
                deltaLabel={leaderLabel(report)}
                icon={Clock}
                tone={
                  report.matchedPairs.length > 0 &&
                  report.avgOpenDeltaSec <= ops.policy.tightSyncSec
                    ? "negative"
                    : "default"
                }
              />
              <MetricCard
                label="Lot Sizing Parity"
                value={`${report.lotParityAvgPct}%`}
                deltaLabel="Balance-adjusted lot ratio"
                icon={Gauge}
                tone={report.lotParityAvgPct >= 80 ? "warning" : "default"}
              />
              <MetricCard
                label="Forensic Verdict"
                value={verdictMeta(report.verdict).label}
                deltaLabel={`${report.scope === "third_party" ? "Third-party" : "Same-trader"} · ${report.clusterOverlapCount} cluster(s)`}
                icon={ShieldAlert}
                tone={
                  report.verdict === "likely_copy" ||
                  report.verdict === "likely_inverse"
                    ? "negative"
                    : report.verdict === "borderline"
                      ? "warning"
                      : "positive"
                }
              />
            </div>

            {/* Verdict Summary + Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3.5">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={verdictMeta(report.verdict).tone}>
                    {verdictMeta(report.verdict).label}
                  </StatusBadge>
                  <StatusBadge
                    tone={report.scope === "third_party" ? "danger" : "info"}
                  >
                    {report.scope === "third_party"
                      ? "Third-Party Accounts"
                      : "Same Trader Mirror"}
                  </StatusBadge>
                  {(report.account1.isSyntheticFallback ||
                    report.account2.isSyntheticFallback) ? (
                    <Badge variant="outline" className="text-[10px]">
                      Includes fallback sample legs
                    </Badge>
                  ) : null}
                </div>
                <p className="text-xs font-medium text-foreground">
                  {report.verdictSummary}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Recommendation: {report.recommendedAction}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 text-xs"
                  disabled={!canConfigure}
                  onClick={() => {
                    setSaveNote("");
                    setSaveError(null);
                    setSaveOpen(true);
                  }}
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  Save Snapshot
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 text-xs"
                  disabled={!canConfigure}
                  onClick={handleLogCopyEvent}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Log Copy Event
                </Button>
                <Button
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  disabled={!canConfigure}
                  onClick={handleEscalateCase}
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Escalate Case
                </Button>
              </div>
            </div>

            {/* Matched-Leg Pair Forensics Table */}
            <div className="rounded-lg border bg-card">
              <div className="border-b px-4 py-2.5">
                <p className="text-sm font-semibold">
                  Matched-Leg Pair Forensics ({report.matchedPairs.length})
                </p>
                <p className="text-xs text-muted-foreground">
                  Symbol-paired by tightest real entry timestamp delta; distinguishes
                  copying from inverse hedging.
                </p>
              </div>
              {report.matchedPairs.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                  Zero overlapping symbol positions found in this window.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="h-8 px-3 text-[10px] uppercase">Symbol</TableHead>
                        <TableHead className="h-8 px-3 text-[10px] uppercase">Relation</TableHead>
                        <TableHead className="h-8 px-3 text-[10px] uppercase">Leg 1 (#{report.account1.login})</TableHead>
                        <TableHead className="h-8 px-3 text-[10px] uppercase">Leg 2 (#{report.account2.login})</TableHead>
                        <TableHead className="h-8 px-3 text-end text-[10px] uppercase">Open Δ</TableHead>
                        <TableHead className="h-8 px-3 text-[10px] uppercase">Leader</TableHead>
                        <TableHead className="h-8 px-3 text-end text-[10px] uppercase">Lot Parity</TableHead>
                        <TableHead className="h-8 px-3 text-end text-[10px] uppercase">Combined P&L</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.matchedPairs.map((m) => (
                        <TableRow key={m.id}>
                          <TableCell className="px-3 py-2 font-mono text-xs font-semibold">
                            {m.symbol}
                          </TableCell>
                          <TableCell className="px-3 py-2">
                            <StatusBadge
                              tone={
                                m.relation === "same_direction"
                                  ? "warning"
                                  : "danger"
                              }
                            >
                              {m.relation === "same_direction"
                                ? "Copy (Same)"
                                : "Inverse (Opp)"}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="px-3 py-2 font-mono text-[11px]">
                            {m.position1.side.toUpperCase()} {m.position1.volume}L @{" "}
                            {m.position1.entryPrice}
                          </TableCell>
                          <TableCell className="px-3 py-2 font-mono text-[11px]">
                            {m.position2.side.toUpperCase()} {m.position2.volume}L @{" "}
                            {m.position2.entryPrice}
                          </TableCell>
                          <TableCell className="px-3 py-2 text-end font-mono text-xs tabular-nums">
                            {m.openDeltaSec}s
                          </TableCell>
                          <TableCell className="px-3 py-2 text-[11px]">
                            {m.leader === "account1"
                              ? `#${report.account1.login}`
                              : m.leader === "account2"
                                ? `#${report.account2.login}`
                                : "Sync"}
                          </TableCell>
                          <TableCell className="px-3 py-2 text-end font-mono text-xs tabular-nums">
                            {m.lotParityPct}%
                          </TableCell>
                          <TableCell
                            className={cn(
                              "px-3 py-2 text-end font-mono text-xs font-semibold tabular-nums",
                              m.combinedPnlUsd >= 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-rose-700 dark:text-rose-400",
                            )}
                          >
                            {m.combinedPnlUsd >= 0 ? "+" : ""}
                            {formatCurrency(m.combinedPnlUsd, currency)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            {/* Side-by-Side Account Forensics Panels */}
            <div className="grid gap-4 md:grid-cols-2">
              <ForensicAccountPanel
                title="Account 1"
                summary={report.account1}
                currency={currency}
                onOpenTrader={(id) => navigate("trader-detail", { id })}
              />
              <ForensicAccountPanel
                title="Account 2"
                summary={report.account2}
                currency={currency}
                onOpenTrader={(id) => navigate("trader-detail", { id })}
              />
            </div>
          </div>
        ) : (
          <EmptyState
            icon={ArrowLeftRight}
            title="Select two accounts to compare"
            description="Pick two account logins above or click a Quick-Load Pair to inspect same-direction copy fills, inverse hedges, real timestamp deltas, and Master/Slave leadership."
          />
        )}

        {/* Saved Investigations Register */}
        {ops.savedInvestigations.length > 0 ? (
          <div className="rounded-lg border bg-card">
            <div className="border-b px-4 py-2.5">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Activity className="h-4 w-4 text-muted-foreground" />
                Saved Forensic Investigations ({ops.savedInvestigations.length})
              </p>
            </div>
            <div className="divide-y">
              {ops.savedInvestigations.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold">
                        #{rec.login1} ↔ #{rec.login2}
                      </span>
                      <StatusBadge tone={verdictMeta(rec.verdict).tone}>
                        {verdictMeta(rec.verdict).label}
                      </StatusBadge>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        copy {rec.copyCorrelationPct}% · inv{" "}
                        {rec.inverseCorrelationPct}% · Δ {rec.avgOpenDeltaSec}s
                      </span>
                      {rec.escalatedCaseId ? (
                        <Badge variant="secondary" className="text-[10px]">
                          {rec.escalatedCaseId}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-muted-foreground">
                      <strong>{rec.actor}:</strong> {rec.analystNote}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => {
                        setLogin1(rec.login1);
                        setLogin2(rec.login2);
                        runAnalysis(rec.login1, rec.login2);
                      }}
                    >
                      Reload
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700"
                      disabled={!canConfigure}
                      onClick={() => {
                        deleteForensicInvestigation(rec.id, actor);
                        toast({
                          title: "Investigation removed",
                          description: `Deleted ${rec.id}.`,
                        });
                      }}
                      aria-label={`Delete investigation ${rec.id}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </PageContent>

      {/* Dialog 1: Save Investigation */}
      <Dialog
        open={saveOpen}
        onOpenChange={(open) => {
          setSaveOpen(open);
          if (!open) setSaveError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Save Forensic Investigation</DialogTitle>
            <DialogDescription>
              {report
                ? `Store conclusion for #${report.account1.login} ↔ #${report.account2.login} (${verdictMeta(report.verdict).label}).`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-1">
            <Label htmlFor="save-inv-note" className="text-xs">
              Analyst Conclusion (min 8 chars)
            </Label>
            <Textarea
              id="save-inv-note"
              rows={3}
              value={saveNote}
              onChange={(e) => {
                setSaveNote(e.target.value);
                if (saveError) setSaveError(null);
              }}
              placeholder="Summarize execution evidence, master/slave lead findings, and next action…"
              className="text-xs"
            />
            {saveError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {saveError}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSaveOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!canConfigure}
              onClick={handleSaveInvestigation}
            >
              Save Snapshot
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Sensitivity Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pairwise Sensitivity Thresholds</DialogTitle>
            <DialogDescription>
              Adjust correlation cutoffs and timestamp synchronization windows.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="ana-win" className="text-xs">
                Max Match Window (seconds)
              </Label>
              <Input
                id="ana-win"
                type="number"
                min="5"
                max="3600"
                disabled={!canConfigure}
                value={draftPolicy.maxMatchWindowSec}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    maxMatchWindowSec: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ana-corr" className="text-xs">
                Likely Copy Correlation (%)
              </Label>
              <Input
                id="ana-corr"
                type="number"
                min="25"
                max="98"
                disabled={!canConfigure}
                value={draftPolicy.likelyCorrelationPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    likelyCorrelationPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ana-tight" className="text-xs">
                Tight Sync Warning (seconds)
              </Label>
              <Input
                id="ana-tight"
                type="number"
                min="1"
                max="120"
                disabled={!canConfigure}
                value={draftPolicy.tightSyncSec}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    tightSyncSec: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>
            <p className="text-[10px] text-muted-foreground">
              Defaults: {DEFAULT_ANALYSIS_POLICY.maxMatchWindowSec}s window,{" "}
              {DEFAULT_ANALYSIS_POLICY.likelyCorrelationPct}% correlation,{" "}
              {DEFAULT_ANALYSIS_POLICY.tightSyncSec}s tight sync.
            </p>
            {policyError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {policyError}
              </p>
            ) : null}
          </div>
          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canConfigure}
              onClick={() => {
                const next = resetAnalysisPolicy(actor);
                setDraftPolicy({ ...next });
                setPolicyError(null);
              }}
            >
              Reset Defaults
            </Button>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPolicyOpen(false)}
              >
                Close
              </Button>
              <Button
                size="sm"
                disabled={!canConfigure}
                onClick={() => {
                  const err = validateAnalysisPolicy(draftPolicy);
                  if (err) {
                    setPolicyError(err);
                    return;
                  }
                  updateAnalysisPolicy(draftPolicy, actor);
                  setPolicyOpen(false);
                  toast({
                    title: "Sensitivity updated",
                    description: "Re-run Analyze to evaluate with new thresholds.",
                  });
                }}
              >
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

function ForensicAccountPanel({
  title,
  summary,
  currency,
  onOpenTrader,
}: {
  title: string;
  summary: AccountForensicSummary;
  currency: string;
  onOpenTrader: (id: string) => void;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Copy className="h-4 w-4 text-muted-foreground" />
          {title} · <span className="font-mono">#{summary.login}</span>
        </p>
        <div className="flex flex-wrap items-center gap-1">
          <Badge variant="outline" className="text-[10px]">
            {summary.platform} · {summary.phase}
          </Badge>
          {summary.amlHoldActive ? (
            <StatusBadge tone="danger">AML Hold</StatusBadge>
          ) : null}
          {summary.openBreachesCount > 0 ? (
            <StatusBadge tone="warning">
              {summary.openBreachesCount} breach(es)
            </StatusBadge>
          ) : null}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-[10px] uppercase text-muted-foreground">Trader</dt>
          <dd>
            <button
              type="button"
              onClick={() => onOpenTrader(summary.traderId)}
              className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              {summary.traderName}
            </button>
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase text-muted-foreground">Balance</dt>
          <dd className="font-mono font-semibold tabular-nums">
            {formatCurrency(summary.balance, currency)}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase text-muted-foreground">Positions</dt>
          <dd className="font-mono font-semibold tabular-nums">
            {summary.openPositionsCount}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase text-muted-foreground">Total P&L</dt>
          <dd
            className={cn(
              "font-mono font-semibold tabular-nums",
              summary.totalPnlUsd >= 0
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-rose-700 dark:text-rose-400",
            )}
          >
            {summary.totalPnlUsd >= 0 ? "+" : ""}
            {formatCurrency(summary.totalPnlUsd, currency)}
          </dd>
        </div>
      </dl>

      <Separator className="my-3" />

      <div className="max-h-56 overflow-auto rounded-md border">
        <table className="w-full text-[11px]">
          <thead className="bg-muted/40 text-[10px] uppercase text-muted-foreground">
            <tr>
              <th className="px-2 py-1.5 text-start">Symbol</th>
              <th className="px-2 py-1.5 text-start">Side</th>
              <th className="px-2 py-1.5 text-end">Vol</th>
              <th className="px-2 py-1.5 text-start">Opened</th>
              <th className="px-2 py-1.5 text-end">P&L</th>
            </tr>
          </thead>
          <tbody>
            {summary.positions.map((p) => (
              <tr key={p.id} className="border-t">
                <td className="px-2 py-1.5 font-mono font-medium">{p.symbol}</td>
                <td className="px-2 py-1.5">
                  <Badge
                    variant="outline"
                    className={cn(
                      "px-1 py-0 text-[9px] uppercase",
                      p.side === "buy"
                        ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                        : "border-rose-500/40 text-rose-700 dark:text-rose-400",
                    )}
                  >
                    {p.side === "buy" ? "Long" : "Short"}
                  </Badge>
                </td>
                <td className="px-2 py-1.5 text-end font-mono tabular-nums">
                  {p.volume}
                </td>
                <td className="px-2 py-1.5 text-muted-foreground">
                  {new Date(p.openedAt).toLocaleTimeString()}
                </td>
                <td
                  className={cn(
                    "px-2 py-1.5 text-end font-mono font-medium tabular-nums",
                    p.pnl >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-700 dark:text-rose-400",
                  )}
                >
                  {p.pnl >= 0 ? "+" : ""}
                  {formatCurrency(p.pnl, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
