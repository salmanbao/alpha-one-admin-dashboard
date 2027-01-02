"use client";

/**
 * Correlation Clusters — Collusion & Syndicate Workbench
 * (`?view=correlation-clusters`).
 *
 * Upgraded senior prop-firm surveillance desk:
 * - Financial exposure rollups (combined capital, pending & realized payouts)
 * - Collusion typology classification & 0–99 risk scoring
 * - Tenant-safe persisted overrides (`correlation-clusters-ops`) fixing silent
 *   drops on non-"platform" tenants + real logged-in actor audit trails
 * - SVG Account-Signal Linkage Graph inside the Cluster Inspector
 * - RBAC gating (`risk.configure`), Risk Case escalation, Reopen workflow,
 *   unified search/filter/sort bar, Connected Desks, & CSV export
 */

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  Lock,
  Network,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Wallet,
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  addClusterNote,
  clusterHasFraudFlag,
  dismissCluster,
  escalateCluster,
  useClusterCases,
  type ClusterCase,
  type ClusterSignal,
} from "@/lib/clusters-store";
import { addBlacklistEntry } from "@/lib/kyc-blacklist-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantPayouts,
  getTenantPositions,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import { blockAccount } from "@/modules/trading/account-state-store";
import { createRiskCase } from "../risk-case-store";
import {
  DEFAULT_CORRELATION_POLICY,
  buildClustersCsvRows,
  buildCorrelationClustersReport,
  enforcementLabel,
  filterAndSortClusters,
  typologyLabel,
  validateClusterReason,
  validateCorrelationPolicy,
  type ClusterRiskTier,
  type ClusterSortKey,
  type CollusionTypology,
  type CorrelationPolicy,
  type EnrichedClusterRecord,
} from "../correlation-clusters-logic";
import {
  attachClusterRiskCase,
  recordClusterOpsAction,
  reopenClusterOps,
  resetCorrelationPolicy,
  updateCorrelationPolicy,
  useCorrelationClustersOpsState,
} from "../correlation-clusters-ops-store";

const SIGNAL_LABELS: Record<ClusterSignal, string> = {
  "ip-overlap": "IP Overlap",
  "method-reuse": "Method Reuse",
  "mirrored-fills": "Mirrored Fills",
  "shared-referral": "Shared Referral",
};

const SIGNAL_SHORT: Record<ClusterSignal, string> = {
  "ip-overlap": "IP",
  "method-reuse": "PAY",
  "mirrored-fills": "FILL",
  "shared-referral": "REF",
};

function tierTone(
  tier: ClusterRiskTier,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (tier) {
    case "critical":
      return "danger";
    case "high":
      return "warning";
    case "medium":
      return "info";
    case "low":
    default:
      return "success";
  }
}

function statusTone(
  status: ClusterCase["status"],
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (status) {
    case "escalated":
      return "danger";
    case "dismissed":
      return "muted";
    case "candidate":
    default:
      return "warning";
  }
}

function typologyTone(
  t: CollusionTypology,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (t) {
    case "funded_hedging_ring":
    case "payout_method_ring":
      return "danger";
    case "pass_farm_syndicate":
      return "warning";
    case "coordinated_group":
      return "info";
    case "single_signal_watch":
    default:
      return "muted";
  }
}

export function CorrelationClustersPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const clusters = useClusterCases(tid);
  const ops = useCorrelationClustersOpsState();
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const payouts = useMemo(() => getTenantPayouts(tid), [tid]);
  const positions = useMemo(() => getTenantPositions(tid), [tid]);

  const fraudFlaggedIds = useMemo(() => {
    const s = new Set<string>();
    for (const c of clusters) {
      if (clusterHasFraudFlag(c.id)) s.add(c.id);
    }
    return s;
  }, [clusters]);

  const report = useMemo(
    () =>
      buildCorrelationClustersReport({
        clusters,
        accounts,
        traders,
        payouts,
        positions,
        overridesByClusterId: ops.overridesByClusterId,
        fraudFlaggedIds,
        policy: ops.policy,
      }),
    [
      clusters,
      accounts,
      traders,
      payouts,
      positions,
      ops.overridesByClusterId,
      fraudFlaggedIds,
      ops.policy,
    ],
  );

  // Unified filters & sort
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ClusterCase["status"]>("all");
  const [signalFilter, setSignalFilter] = useState<"all" | ClusterSignal>("all");
  const [typologyFilter, setTypologyFilter] = useState<"all" | CollusionTypology>("all");
  const [multiSignalOnly, setMultiSignalOnly] = useState(false);
  const [sortKey, setSortKey] = useState<ClusterSortKey>("score_desc");

  const filtered = useMemo(
    () =>
      filterAndSortClusters(report.records, {
        search,
        status: statusFilter,
        signal: signalFilter,
        typology: typologyFilter,
        multiSignalOnly,
        sortKey,
      }),
    [report.records, search, statusFilter, signalFilter, typologyFilter, multiSignalOnly, sortKey],
  );

  // Dialog states
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(
    () => report.records.find((r) => r.cluster.id === selectedId) ?? null,
    [report.records, selectedId],
  );

  const [noteText, setNoteText] = useState("");
  const [dismissOpen, setDismissOpen] = useState(false);
  const [dismissReason, setDismissReason] = useState("");
  const [dismissError, setDismissError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"quarantine" | "ban" | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyDraft, setPolicyDraft] = useState<CorrelationPolicy>(ops.policy);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const handleAddNote = () => {
    if (!canConfigure || !selected || !noteText.trim()) return;
    const text = noteText.trim();
    addClusterNote(selected.cluster.id, text, actor);
    recordClusterOpsAction({
      clusterId: selected.cluster.id,
      noteText: text,
      actor,
    });
    setNoteText("");
    toast({
      title: "Note added",
      description: `Investigation note saved to cluster ${selected.cluster.id}.`,
    });
  };

  const handleDismiss = () => {
    if (!canConfigure || !selected) return;
    const err = validateClusterReason(dismissReason);
    if (err) {
      setDismissError(err);
      return;
    }
    const clean = dismissReason.trim();
    dismissCluster(selected.cluster.id, clean, actor);
    recordClusterOpsAction({
      clusterId: selected.cluster.id,
      statusOverride: "dismissed",
      noteText: `Dismissed: ${clean}`,
      actor,
    });
    setDismissOpen(false);
    setDismissReason("");
    setDismissError(null);
    setSelectedId(null);
    toast({
      title: "Cluster dismissed",
      description: "Marked dismissed with compliance rationale.",
    });
  };

  const handleReopen = (rec: EnrichedClusterRecord) => {
    if (!canConfigure) return;
    reopenClusterOps(rec.cluster.id, actor);
    toast({
      title: "Cluster reopened",
      description: `${rec.cluster.id} returned to Candidate status.`,
    });
  };

  const handleEscalateFraud = (rec: EnrichedClusterRecord) => {
    if (!canConfigure) return;
    if (rec.cluster.signals.length < ops.policy.minSignalsToEscalate) {
      toast({
        title: "Insufficient signal strength",
        description: `At least ${ops.policy.minSignalsToEscalate} signals required to escalate.`,
        variant: "destructive",
      });
      return;
    }
    escalateCluster(rec.cluster.id, actor);
    recordClusterOpsAction({
      clusterId: rec.cluster.id,
      statusOverride: "escalated",
      noteText: `Escalated to payout fraud queue (${rec.cluster.signals.length} signals).`,
      actor,
    });
    toast({
      title: "Escalated to fraud queue",
      description: `Cluster ${rec.cluster.id} escalated with ${rec.cluster.signals.length} signals.`,
    });
  };

  const handleEscalateRiskCase = (rec: EnrichedClusterRecord) => {
    if (!canConfigure) return;
    if (rec.escalatedCaseId) {
      navigate("risk-cases");
      return;
    }
    const lead = rec.memberDetails[0];
    const created = createRiskCase(tid, {
      severity:
        rec.riskTier === "critical" || rec.pendingPayoutsUsd >= ops.policy.highPendingPayoutUsd
          ? "critical"
          : "high",
      traderId: lead?.traderId ?? rec.cluster.id,
      traderName: lead?.traderName ?? rec.cluster.id,
      signal: `Collusion Cluster: ${typologyLabel(rec.typology)}`,
      signalDetail: `${rec.memberDetails.length} linked accounts (${rec.cluster.accountLogins.join(", ")}), ${rec.cluster.signals.length} signals, pending payouts ${formatCurrency(rec.pendingPayoutsUsd, currency)}.`,
    });
    attachClusterRiskCase(rec.cluster.id, created.id, actor);
    toast({
      title: "Risk Case created",
      description: `Created ${created.id} linked to cluster ${rec.cluster.id}.`,
    });
  };

  const handleQuarantine = () => {
    if (!canConfigure || !selected) return;
    for (const m of selected.memberDetails) {
      blockAccount(m.accountId, m.login, `Quarantined via collusion cluster ${selected.cluster.id}`);
    }
    if (selected.cluster.signals.length >= ops.policy.minSignalsToEscalate) {
      escalateCluster(selected.cluster.id, actor);
    }
    recordClusterOpsAction({
      clusterId: selected.cluster.id,
      statusOverride: "escalated",
      enforcement: "quarantined",
      noteText: `Quarantined ${selected.memberDetails.length} member accounts and held pending payouts.`,
      actor,
    });
    recordAudit({
      action: "correlation_clusters.quarantined",
      entity: "risk_cluster",
      entityId: selected.cluster.id,
      summary: `Quarantined ${selected.memberDetails.length} accounts (${selected.cluster.accountLogins.join(", ")}).`,
      severity: "warning",
      module: "risk",
      actor,
    });
    setConfirmAction(null);
    toast({
      title: "Cluster Quarantined",
      description: `Froze ${selected.memberDetails.length} account(s) and flagged payouts.`,
      variant: "destructive",
    });
  };

  const handleBanAndBlacklist = () => {
    if (!canConfigure || !selected) return;
    let added = 0;
    for (const m of selected.memberDetails) {
      blockAccount(m.accountId, m.login, `Banned & blacklisted via cluster ${selected.cluster.id}`);
      const res = addBlacklistEntry({
        type: "email",
        value: m.email,
        reason: `Confirmed collusion ring (${selected.cluster.id}, login #${m.login})`,
        actor,
      });
      if (res.ok) added += 1;
    }
    if (selected.cluster.signals.length >= ops.policy.minSignalsToEscalate) {
      escalateCluster(selected.cluster.id, actor);
    }
    recordClusterOpsAction({
      clusterId: selected.cluster.id,
      statusOverride: "escalated",
      enforcement: "banned_blacklisted",
      noteText: `Banned ${selected.memberDetails.length} accounts and blacklisted ${added} trader email(s).`,
      actor,
    });
    setConfirmAction(null);
    toast({
      title: "Cluster Banned & Blacklisted",
      description: `Blocked ${selected.memberDetails.length} account(s) and updated KYC Blacklist (${added} added).`,
      variant: "destructive",
    });
  };

  const handleSavePolicy = () => {
    if (!canConfigure) return;
    const err = validateCorrelationPolicy(policyDraft);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateCorrelationPolicy(policyDraft, actor);
    setPolicyOpen(false);
    setPolicyError(null);
    toast({
      title: "Collusion policy updated",
      description: `Min signals ${policyDraft.minSignalsToEscalate} · Critical ≥${policyDraft.criticalScoreThreshold}.`,
    });
  };

  const handleExportCsv = () => {
    const rows = buildClustersCsvRows(filtered);
    exportToCsv(`correlation-clusters-${tid}.csv`, rows);
    toast({
      title: "Exported CSV",
      description: `${rows.length} cluster record(s) exported.`,
    });
  };

  const columns: Column<EnrichedClusterRecord>[] = [
    {
      key: "cluster",
      header: "Cluster & Typology",
      cell: (r) => (
        <div className="space-y-1">
          <div className="font-mono text-xs font-semibold">
            {r.cluster.id.slice(0, 28)}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <StatusBadge tone={typologyTone(r.typology)}>
              {typologyLabel(r.typology)}
            </StatusBadge>
            {r.enforcement !== "none" ? (
              <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">
                {enforcementLabel(r.enforcement)}
              </Badge>
            ) : null}
          </div>
        </div>
      ),
      sortValue: (r) => r.cluster.id,
    },
    {
      key: "accounts",
      header: "Linked Accounts",
      cell: (r) => (
        <div className="space-y-1">
          <div className="flex flex-wrap gap-1">
            {r.cluster.accountLogins.slice(0, 3).map((l) => (
              <Badge key={l} variant="outline" className="font-mono text-[10px]">
                #{l}
              </Badge>
            ))}
            {r.cluster.accountLogins.length > 3 ? (
              <Badge variant="outline" className="text-[10px]">
                +{r.cluster.accountLogins.length - 3}
              </Badge>
            ) : null}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {r.distinctTradersCount} trader{r.distinctTradersCount === 1 ? "" : "s"} ·{" "}
            {r.fundedAccountsCount} funded
          </div>
        </div>
      ),
      sortValue: (r) => r.cluster.accountLogins.length,
    },
    {
      key: "signals",
      header: "Signals",
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.cluster.signals.map((s) => (
            <Badge key={s} variant="secondary" className="text-[10px]">
              {SIGNAL_LABELS[s]}
            </Badge>
          ))}
        </div>
      ),
      sortValue: (r) => r.cluster.signals.length,
    },
    {
      key: "exposure",
      header: "Exposure / Pending",
      numeric: true,
      cell: (r) => (
        <div className="text-right font-mono text-xs tabular-nums">
          <div className="font-semibold">
            {formatCurrency(r.combinedBalanceUsd, currency)}
          </div>
          <div
            className={cn(
              "text-[10px]",
              r.pendingPayoutsUsd > 0
                ? "font-medium text-rose-600 dark:text-rose-400"
                : "text-muted-foreground",
            )}
          >
            Pending: {formatCurrency(r.pendingPayoutsUsd, currency)}
          </div>
        </div>
      ),
      sortValue: (r) => r.pendingPayoutsUsd,
    },
    {
      key: "score",
      header: "Score",
      numeric: true,
      cell: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <span className="font-mono text-xs font-bold tabular-nums">
            {r.collusionScore}/100
          </span>
          <StatusBadge tone={tierTone(r.riskTier)}>{r.riskTier}</StatusBadge>
        </div>
      ),
      sortValue: (r) => r.collusionScore,
    },
    {
      key: "status",
      header: "Status & Queue",
      cell: (r) => (
        <div className="space-y-1">
          <StatusBadge tone={statusTone(r.effectiveStatus)}>
            {r.effectiveStatus}
          </StatusBadge>
          <div className="flex flex-wrap gap-1">
            {r.hasFraudFlag ? (
              <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">
                Fraud Queue
              </Badge>
            ) : null}
            {r.escalatedCaseId ? (
              <button
                type="button"
                className="font-mono text-[10px] text-amber-700 hover:underline dark:text-amber-400"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("risk-cases");
                }}
              >
                {r.escalatedCaseId}
              </button>
            ) : null}
          </div>
        </div>
      ),
      sortValue: (r) => r.effectiveStatus,
    },
    {
      key: "actions",
      header: "",
      numeric: true,
      cell: (r) => (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => setSelectedId(r.cluster.id)}
        >
          <Eye className="h-3.5 w-3.5" /> Inspect
        </Button>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Correlation Clusters"
        description="Syndicate collusion workbench with financial exposure rollups, typology scoring, linkage graphs, and KYC/fraud escalation."
        icon={Network}
        actions={
          <div className="flex flex-wrap items-center gap-2">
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
              Collusion Policy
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
              to add notes, quarantine, ban/blacklist, dismiss, escalate, or edit policy.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Candidate Clusters"
            value={report.candidateCount}
            icon={Network}
            tone={report.candidateCount > 0 ? "warning" : "positive"}
            deltaLabel={`${report.multiSignalCount} multi-signal (≥ ${ops.policy.minSignalsToEscalate})`}
          />
          <MetricCard
            label="Pending Payouts at Risk"
            value={formatCurrency(report.totalPendingPayoutsAtRiskUsd, currency)}
            icon={Wallet}
            tone={report.totalPendingPayoutsAtRiskUsd > 0 ? "negative" : "default"}
            deltaLabel="Unpaid exposure in active clusters"
          />
          <MetricCard
            label="Combined Capital"
            value={formatCurrency(report.totalCombinedCapitalUsd, currency)}
            icon={ShieldAlert}
            deltaLabel={`${report.totalClusters} total clusters tracked`}
          />
          <MetricCard
            label="Escalated / Enforced"
            value={report.escalatedCount}
            icon={Ban}
            tone={report.escalatedCount > 0 ? "negative" : "default"}
            deltaLabel={`${report.quarantinedOrBannedCount} quarantined or banned`}
          />
          <MetricCard
            label="Dismissed"
            value={report.dismissedCount}
            icon={XCircle}
            deltaLabel="Cleared with compliance rationale"
          />
        </div>

        {/* Connected Desks Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Separator orientation="vertical" className="h-4" />
          {[
            { id: "account-ip-addresses", label: "Account IP Addresses" },
            { id: "copy-trading-events", label: "Copy Trading Events" },
            { id: "inverse-trading-events", label: "Inverse Trading Events" },
            { id: "pre-payout-audit", label: "Pre-Payout Audit" },
            { id: "kyc-risk", label: "KYC Risk & Blacklist" },
            { id: "risk-cases", label: "Risk Cases" },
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

        {/* Unified Filter & Sort Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2.5">
          <Filter className="h-3.5 w-3.5 text-muted-foreground" />
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search cluster ID, account login, trader, evidence…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | ClusterCase["status"])
            }
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="all">All Status</option>
            <option value="candidate">Candidate</option>
            <option value="escalated">Escalated</option>
            <option value="dismissed">Dismissed</option>
          </select>
          <select
            value={signalFilter}
            onChange={(e) =>
              setSignalFilter(e.target.value as "all" | ClusterSignal)
            }
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="all">All Signals</option>
            <option value="ip-overlap">IP Overlap</option>
            <option value="method-reuse">Method Reuse</option>
            <option value="mirrored-fills">Mirrored Fills</option>
            <option value="shared-referral">Shared Referral</option>
          </select>
          <select
            value={typologyFilter}
            onChange={(e) =>
              setTypologyFilter(e.target.value as "all" | CollusionTypology)
            }
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="all">All Typologies</option>
            <option value="funded_hedging_ring">Funded Hedging Ring</option>
            <option value="pass_farm_syndicate">Pass-Farm Syndicate</option>
            <option value="payout_method_ring">Payout Method Ring</option>
            <option value="coordinated_group">Coordinated Group</option>
            <option value="single_signal_watch">Single-Signal Watch</option>
          </select>
          <Button
            size="sm"
            variant={multiSignalOnly ? "secondary" : "outline"}
            className="h-8 px-2 text-xs"
            onClick={() => setMultiSignalOnly((v) => !v)}
          >
            Multi-Signal Only
          </Button>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as ClusterSortKey)}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="score_desc">Highest Score</option>
            <option value="pending_payouts_desc">Highest Pending Payouts</option>
            <option value="exposure_desc">Highest Capital</option>
            <option value="signals_desc">Most Signals</option>
            <option value="accounts_desc">Most Accounts</option>
          </select>
        </div>

        {/* Cluster Table — NO duplicate searchableText */}
        <div className="rounded-lg border bg-card">
          <DataTable<EnrichedClusterRecord>
            columns={columns}
            data={filtered}
            rowKey={(r) => r.cluster.id}
            onRowClick={(r) => setSelectedId(r.cluster.id)}
            pageSize={10}
            emptyTitle="No collusion clusters match your filters"
            emptyDescription="Adjust filters or lower the minimum signal threshold in Collusion Policy."
          />
        </div>
      </PageContent>

      {/* Dialog 1: Forensic Cluster Inspector */}
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(o) => {
          if (!o) setSelectedId(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          {selected ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <Network className="h-4 w-4 text-primary" />
                  <span className="font-mono text-sm">
                    {selected.cluster.id.slice(0, 32)}
                  </span>
                  <StatusBadge tone={typologyTone(selected.typology)}>
                    {typologyLabel(selected.typology)}
                  </StatusBadge>
                  <StatusBadge tone={tierTone(selected.riskTier)}>
                    {selected.collusionScore}/100 ({selected.riskTier})
                  </StatusBadge>
                  <StatusBadge tone={statusTone(selected.effectiveStatus)}>
                    {selected.effectiveStatus}
                  </StatusBadge>
                </DialogTitle>
                <DialogDescription>
                  {selected.memberDetails.length} linked accounts ·{" "}
                  {selected.distinctTradersCount} distinct traders ·{" "}
                  {selected.cluster.signals.length} signal(s)
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {/* Financial Exposure Strip */}
                <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                  <div className="rounded-md border p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">
                      Combined Capital
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">
                      {formatCurrency(selected.combinedBalanceUsd, currency)}
                    </div>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">
                      Pending Payouts
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-rose-600 dark:text-rose-400">
                      {formatCurrency(selected.pendingPayoutsUsd, currency)}
                    </div>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">
                      Realized Payouts
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">
                      {formatCurrency(selected.realizedPayoutsUsd, currency)}
                    </div>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">
                      Funded Accounts
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">
                      {selected.fundedAccountsCount} / {selected.memberDetails.length}
                    </div>
                  </div>
                </div>

                {/* SVG Account-Signal Linkage Graph */}
                <div className="rounded-lg border bg-muted/20 p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                    <span>Account-Signal Linkage Topology</span>
                    <span className="text-[10px] font-normal text-muted-foreground">
                      Shared signals hub-connected to member logins
                    </span>
                  </div>
                  <ClusterLinkageGraph record={selected} />
                </div>

                {/* Signal Matrix */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(Object.keys(SIGNAL_LABELS) as ClusterSignal[]).map((s) => {
                    const active = selected.cluster.signals.includes(s);
                    return (
                      <div
                        key={s}
                        className={cn(
                          "flex items-center gap-1.5 rounded-md border p-2 text-xs",
                          active
                            ? "border-rose-500/40 bg-rose-500/10 font-medium text-rose-700 dark:text-rose-300"
                            : "bg-muted/30 text-muted-foreground",
                        )}
                      >
                        {active ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 shrink-0" />
                        )}
                        {SIGNAL_LABELS[s]}
                      </div>
                    );
                  })}
                </div>

                {/* Member Accounts Table (Clickable Drill-Through) */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Member Accounts ({selected.memberDetails.length})
                  </Label>
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full text-start text-xs">
                      <thead className="bg-muted/50 text-[11px] text-muted-foreground">
                        <tr>
                          <th className="px-2.5 py-1.5">Account</th>
                          <th className="px-2.5 py-1.5">Trader</th>
                          <th className="px-2.5 py-1.5">Phase</th>
                          <th className="px-2.5 py-1.5 text-end">Balance</th>
                          <th className="px-2.5 py-1.5 text-end">Pending</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {selected.memberDetails.map((m) => (
                          <tr key={m.accountId}>
                            <td className="px-2.5 py-1.5">
                              <button
                                type="button"
                                className="font-mono font-semibold hover:text-primary hover:underline"
                                onClick={() => {
                                  setSelectedId(null);
                                  navigate("account-workspace", { id: m.accountId });
                                }}
                              >
                                #{m.login}
                              </button>
                            </td>
                            <td className="px-2.5 py-1.5">
                              <button
                                type="button"
                                className="hover:text-primary hover:underline"
                                onClick={() => {
                                  setSelectedId(null);
                                  navigate("trader-detail", { id: m.traderId });
                                }}
                              >
                                {m.traderName}
                              </button>
                            </td>
                            <td className="px-2.5 py-1.5">
                              <Badge variant="outline" className="text-[10px]">
                                {m.phase}
                              </Badge>
                            </td>
                            <td className="px-2.5 py-1.5 text-end font-mono tabular-nums">
                              {formatCurrency(m.balance, currency)}
                            </td>
                            <td className="px-2.5 py-1.5 text-end font-mono tabular-nums">
                              {formatCurrency(m.pendingPayoutUsd, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Timing Overlap Matrix */}
                {selected.timingOverlapRows.length > 0 ? (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">
                      Trade-Timing Overlap Matrix
                    </Label>
                    <div className="overflow-x-auto rounded-md border">
                      <table className="w-full text-[11px]">
                        <thead className="bg-muted/40 text-start text-muted-foreground">
                          <tr>
                            <th className="px-2 py-1.5">Account A</th>
                            <th className="px-2 py-1.5">Account B</th>
                            <th className="px-2 py-1.5">Symbol</th>
                            <th className="px-2 py-1.5">Δ Timing</th>
                            <th className="px-2 py-1.5">Pattern</th>
                            <th className="px-2 py-1.5 text-end">Lot Ratio</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {selected.timingOverlapRows.map((row) => (
                            <tr key={`${row.accA}-${row.accB}-${row.sym}`}>
                              <td className="px-2 py-1.5 font-mono">#{row.accA}</td>
                              <td className="px-2 py-1.5 font-mono">#{row.accB}</td>
                              <td className="px-2 py-1.5 font-mono font-semibold">
                                {row.sym}
                              </td>
                              <td className="px-2 py-1.5 font-mono text-rose-600 dark:text-rose-400">
                                {row.deltaMs} ms
                              </td>
                              <td className="px-2 py-1.5">{row.pattern}</td>
                              <td className="px-2 py-1.5 text-end font-mono">
                                {row.ratio}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}

                {/* Evidence */}
                <div className="rounded-md border p-3">
                  <Label className="text-xs font-semibold">
                    Evidence ({selected.cluster.evidence.length})
                  </Label>
                  <ul className="mt-1.5 space-y-1 text-xs text-muted-foreground">
                    {selected.cluster.evidence.map((e, i) => (
                      <li key={i}>• {e}</li>
                    ))}
                  </ul>
                </div>

                {/* Notes */}
                <div className="space-y-2 rounded-md border p-3">
                  <Label className="text-xs font-semibold">
                    Investigation Notes ({selected.allNotes.length})
                  </Label>
                  {selected.allNotes.length > 0 ? (
                    <ul className="max-h-32 space-y-1.5 overflow-y-auto">
                      {selected.allNotes.map((n) => (
                        <li key={n.id} className="rounded bg-muted/50 p-2 text-xs">
                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>{n.actor}</span>
                            <span>{new Date(n.at).toLocaleString()}</span>
                          </div>
                          <p className="mt-0.5">{n.text}</p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {canConfigure ? (
                    <div className="flex gap-2">
                      <Textarea
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        placeholder="Add investigation note…"
                        rows={2}
                        className="text-xs"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!noteText.trim()}
                        onClick={handleAddNote}
                      >
                        Add
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>

              <DialogFooter className="flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1"
                  disabled={!canConfigure && !selected.escalatedCaseId}
                  onClick={() => handleEscalateRiskCase(selected)}
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {selected.escalatedCaseId ?? "Escalate Case"}
                </Button>
                {selected.effectiveStatus === "dismissed" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    disabled={!canConfigure}
                    onClick={() => handleReopen(selected)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reopen
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  className="border-amber-500/40 text-amber-700 dark:text-amber-300"
                  disabled={!canConfigure}
                  onClick={() => setConfirmAction("quarantine")}
                >
                  Quarantine
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={!canConfigure}
                  onClick={() => setConfirmAction("ban")}
                >
                  Ban &amp; Blacklist
                </Button>
                {selected.effectiveStatus === "candidate" ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canConfigure}
                      onClick={() => {
                        setDismissReason("");
                        setDismissError(null);
                        setDismissOpen(true);
                      }}
                    >
                      Dismiss
                    </Button>
                    <Button
                      size="sm"
                      disabled={
                        !canConfigure ||
                        selected.cluster.signals.length < ops.policy.minSignalsToEscalate
                      }
                      onClick={() => handleEscalateFraud(selected)}
                    >
                      Escalate Fraud
                    </Button>
                  </>
                ) : null}
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Quarantine / Ban AlertDialog */}
      <AlertDialog
        open={Boolean(confirmAction && selected)}
        onOpenChange={(o) => !o && setConfirmAction(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction === "ban"
                ? `Ban & Blacklist ${selected?.memberDetails.length ?? 0} linked accounts?`
                : `Quarantine ${selected?.memberDetails.length ?? 0} linked accounts?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction === "ban"
                ? `Blocks logins (${selected?.cluster.accountLogins.join(", ")}) and adds verified trader emails to the tenant KYC Blacklist.`
                : `Freezes trading on (${selected?.cluster.accountLogins.join(", ")}) and flags pending payouts pending investigation.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={
                confirmAction === "ban" ? handleBanAndBlacklist : handleQuarantine
              }
            >
              {confirmAction === "ban" ? "Confirm Ban & Blacklist" : "Confirm Quarantine"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dismiss Dialog */}
      <Dialog open={dismissOpen} onOpenChange={setDismissOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Dismiss Cluster</DialogTitle>
            <DialogDescription>
              Document why this cluster is cleared (min 8 characters).
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            value={dismissReason}
            onChange={(e) => {
              setDismissReason(e.target.value);
              if (dismissError) setDismissError(null);
            }}
            placeholder="e.g. Verified shared family household Wi-Fi with independent trading strategies…"
          />
          {dismissError ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {dismissError}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDismissOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleDismiss}>
              Dismiss Cluster
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Collusion Threshold Policy Dialog */}
      <Dialog
        open={policyOpen}
        onOpenChange={(o) => {
          setPolicyOpen(o);
          if (!o) setPolicyError(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Collusion Threshold Policy</DialogTitle>
            <DialogDescription>
              Configure escalation guardrails and risk-score cutoffs.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Min Signals to Escalate (1–4)</Label>
              <Input
                type="number"
                min={1}
                max={4}
                disabled={!canConfigure}
                value={policyDraft.minSignalsToEscalate}
                onChange={(e) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    minSignalsToEscalate: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Critical Score Threshold (40–99)</Label>
              <Input
                type="number"
                min={40}
                max={99}
                disabled={!canConfigure}
                value={policyDraft.criticalScoreThreshold}
                onChange={(e) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    criticalScoreThreshold: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">High Pending Payout Alert (USD)</Label>
              <Input
                type="number"
                min={0}
                step={500}
                disabled={!canConfigure}
                value={policyDraft.highPendingPayoutUsd}
                onChange={(e) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    highPendingPayoutUsd: Number(e.target.value),
                  }))
                }
              />
            </div>
            {policyError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {policyError}
              </p>
            ) : null}
          </div>
          <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canConfigure}
              onClick={() => {
                resetCorrelationPolicy(actor);
                setPolicyDraft(DEFAULT_CORRELATION_POLICY);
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

function ClusterLinkageGraph({ record }: { record: EnrichedClusterRecord }) {
  const sigs = record.cluster.signals;
  const members = record.memberDetails.slice(0, 6);
  const w = 520;
  const h = 160;
  const leftX = 110;
  const rightX = 410;

  const sigY = (i: number) =>
    sigs.length === 1 ? h / 2 : 28 + (i / (sigs.length - 1)) * (h - 56);
  const memY = (i: number) =>
    members.length === 1 ? h / 2 : 24 + (i / (members.length - 1)) * (h - 48);

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-40 w-full"
      role="img"
      aria-label={`Linkage graph for cluster ${record.cluster.id}`}
    >
      {/* Edges connecting signals to member accounts */}
      {sigs.map((s, si) =>
        members.map((m, mi) => (
          <line
            key={`${s}-${m.accountId}`}
            x1={leftX + 46}
            y1={sigY(si)}
            x2={rightX - 58}
            y2={memY(mi)}
            stroke={s === "mirrored-fills" ? "#e11d48" : "#0f766e"}
            strokeOpacity={0.35}
            strokeWidth={1.5}
          />
        )),
      )}

      {/* Signal Hub Nodes */}
      {sigs.map((s, si) => (
        <g key={s}>
          <rect
            x={leftX - 46}
            y={sigY(si) - 13}
            width={92}
            height={26}
            rx={6}
            fill={s === "mirrored-fills" ? "#e11d48" : "#0f766e"}
          />
          <text
            x={leftX}
            y={sigY(si) + 4}
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="#ffffff"
          >
            {SIGNAL_SHORT[s]} · {SIGNAL_LABELS[s].split(" ")[0]}
          </text>
        </g>
      ))}

      {/* Account Nodes */}
      {members.map((m, mi) => (
        <g key={m.accountId}>
          <rect
            x={rightX - 58}
            y={memY(mi) - 12}
            width={116}
            height={24}
            rx={6}
            fill="currentColor"
            fillOpacity={0.08}
            stroke="currentColor"
            strokeOpacity={0.25}
          />
          <text
            x={rightX}
            y={memY(mi) + 4}
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="currentColor"
          >
            #{m.login}
          </text>
        </g>
      ))}
    </svg>
  );
}
