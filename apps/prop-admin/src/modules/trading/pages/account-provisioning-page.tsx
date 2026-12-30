"use client";

/**
 * Account Provisioning Operations Console (`?view=account-provisioning`).
 *
 * Institutional prop-firm broker provisioning desk:
 * - 5-card live KPI strip (Tracked/Success %, Ready/P95 Latency, Active/SLA >15m,
 *   Bridge Failures/Risk-Unbound, Paid Orders Awaiting Login)
 * - Collapsible Broker Server Pool capacity & latency strip (click to scope)
 * - Live Unprovisioned Paid Orders intake wired to `orders-ops-store`
 * - 6-stage pipeline inspector with root-cause failure classification & targeted
 *   remediation (server/group failover, risk hook bind, SMTP override, hold release)
 * - `Trading Account Credentials` panel with audited master password reveal,
 *   live trading / read-only safety switch, and password rotation modal
 * - Full paginated Multi-Account Queue with triage tabs, search/filters,
 *   bulk remediation (`useRowSelection` + `BulkActionsBar`), and CSV export
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserPlus,
  Wrench,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantAccounts, getTenantTraders } from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  getManualAccountRecords,
  useManualAccountsVersion,
} from "@/modules/trading/manual-accounts-store";
import { buildEnrichedOrders } from "@/modules/trading/orders-desk-logic";
import {
  getOrdersOpsSnapshot,
  provisionOrderAccount,
  useOrdersOpsVersion,
} from "@/modules/trading/orders-ops-store";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  useCrossAppProvisioning,
  type PurchaseRecord,
} from "@/lib/platform/cross-app-intake";
import {
  deliverCredentials as deliverCrossAppCredentials,
  failWithReason as failCrossAppProvisioning,
  markActivated as activateCrossAppProvisioning,
  retryStage as retryCrossAppStage,
} from "@/modules/challenges/provisioning-operator-store";
import {
  FAILURE_CODE_META,
  PROVISIONING_SERVERS,
  buildCredentialsCardText,
  buildProvisioningDiagnosticReport,
  buildProvisioningRows,
  computeProvisioningMetrics,
  computeServerPoolHealth,
  filterAndSortProvisioningRows,
  validateEmailOverrideInput,
  validateHoldReleaseInput,
  validateMarkFailedInput,
  validatePasswordRotationInput,
  validateServerReassignInput,
  type ProvisioningAccountRow,
  type ProvisioningFailureCode,
  type ProvisioningQueueTab,
  type ProvisioningSortKey,
  type ProvisioningTriggerType,
} from "@/modules/trading/account-provisioning-logic";
import {
  attachRiskEngineHook,
  bulkRetryProvisioning,
  getOrchestratorPolicy,
  getProvisioningOverrides,
  getWarmPoolBuckets,
  markProvisioningFailed,
  reassignServerAndGroup,
  reconcileBrokerSpecDrift,
  releaseProvisioningHold,
  resendProvisioningCredentials,
  retryBridgeProvisioning,
  rotateAccountPasswords,
  toggleAccountTradingEnabled,
  topUpWarmPoolBucket,
  updateOrchestratorPolicy,
  useProvisioningOpsVersion,
} from "@/modules/trading/account-provisioning-store";

const PAGE_SIZE = 15;

export function AccountProvisioningPage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const operatorName = runtime.user?.name ?? "Provisioning Desk";
  const caps = getTradingRoleCapabilities(runtime.user);
  const canWrite = caps.canWriteAccounts;
  const canNotify = caps.canNotifyTraderFromPosition;
  const canExport = caps.canExportAccounts;

  const manualVersion = useManualAccountsVersion();
  const opsVersion = useProvisioningOpsVersion();
  const ordersVersion = useOrdersOpsVersion();

  const accounts = useMemo(() => {
    void manualVersion;
    return getTenantAccounts(tid);
  }, [tid, manualVersion]);

  const manualRecords = useMemo(() => {
    void manualVersion;
    return getManualAccountRecords(tid);
  }, [tid, manualVersion]);

  const traders = useMemo(() => {
    void manualVersion;
    return getTenantTraders(tid);
  }, [tid, manualVersion]);

  const orders = useMemo(() => {
    void ordersVersion;
    return buildEnrichedOrders(tid, traders, getOrdersOpsSnapshot());
  }, [tid, traders, ordersVersion]);

  const pendingPaidOrders = useMemo(
    () => orders.filter((o) => o.status === "paid" && !o.provisioned),
    [orders],
  );

  const policy = useMemo(() => {
    void opsVersion;
    return getOrchestratorPolicy(tid);
  }, [tid, opsVersion]);

  const warmPools = useMemo(() => {
    void opsVersion;
    return getWarmPoolBuckets(tid);
  }, [tid, opsVersion]);

  const crossAppRecords = useCrossAppProvisioning(tid);

  const liveBridgeServers = useMemo(() => {
    void opsVersion;
    return getBridgeServers();
  }, [opsVersion]);

  const rows = useMemo(() => {
    void opsVersion;
    return buildProvisioningRows(
      tid,
      accounts,
      manualRecords,
      getProvisioningOverrides(tid),
      Date.now(),
      policy.maxAutoRetries,
    );
  }, [tid, accounts, manualRecords, opsVersion, policy.maxAutoRetries]);

  const metrics = useMemo(
    () => computeProvisioningMetrics(rows, pendingPaidOrders.length, warmPools),
    [rows, pendingPaidOrders.length, warmPools],
  );

  const serverPool = useMemo(
    () => computeServerPoolHealth(rows, liveBridgeServers),
    [rows, liveBridgeServers],
  );

  // UI state
  const [selectedId, setSelectedId] = useState<string>(rows[0]?.account.id ?? "");
  const [showServers, setShowServers] = useState(true);
  const [showWarmPools, setShowWarmPools] = useState(false);
  const [tab, setTab] = useState<ProvisioningQueueTab>("all");
  const [platformFilter, setPlatformFilter] = useState<"all" | "MT5" | "MT4" | "DXTrade">("all");
  const [serverFilter, setServerFilter] = useState<string>("all");
  const [phaseFilter, setPhaseFilter] = useState<"all" | "phase-1" | "phase-2" | "funded">("all");
  const [triggerFilter, setTriggerFilter] = useState<"all" | ProvisioningTriggerType>("all");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<ProvisioningSortKey>("urgency");
  const [page, setPage] = useState(0);
  const [resyncing, setResyncing] = useState(false);
  const [revealedPasswordId, setRevealedPasswordId] = useState<string | null>(null);

  // Dialog states
  const [rotateOpen, setRotateOpen] = useState(false);
  const [rotateInvestor, setRotateInvestor] = useState(true);
  const [rotateEmailTrader, setRotateEmailTrader] = useState(true);
  const [rotateReason, setRotateReason] = useState("");
  const [rotateError, setRotateError] = useState<string | null>(null);

  const [failoverOpen, setFailoverOpen] = useState(false);
  const [targetServer, setTargetServer] = useState(PROVISIONING_SERVERS[0]!.server);
  const [targetGroup, setTargetGroup] = useState(PROVISIONING_SERVERS[0]!.defaultGroups[0]!);
  const [failoverReason, setFailoverReason] = useState("");
  const [failoverError, setFailoverError] = useState<string | null>(null);

  const [resendOpen, setResendOpen] = useState(false);
  const [resendChannel, setResendChannel] = useState<"smtp" | "portal-inbox">("smtp");
  const [overrideEmail, setOverrideEmail] = useState("");
  const [resendError, setResendError] = useState<string | null>(null);

  const [holdOpen, setHoldOpen] = useState(false);
  const [holdNote, setHoldNote] = useState("");
  const [holdError, setHoldError] = useState<string | null>(null);

  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incidentCode, setIncidentCode] = useState<ProvisioningFailureCode>("BRIDGE_AUTH_TIMEOUT");
  const [incidentDetail, setIncidentDetail] = useState("");
  const [incidentError, setIncidentError] = useState<string | null>(null);

  const filteredRows = useMemo(
    () =>
      filterAndSortProvisioningRows(rows, {
        tab,
        platform: platformFilter,
        server: serverFilter,
        phase: phaseFilter,
        trigger: triggerFilter,
        query,
        sortBy,
      }),
    [rows, tab, platformFilter, serverFilter, phaseFilter, triggerFilter, query, sortBy],
  );

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedRows = useMemo(
    () => filteredRows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filteredRows, safePage],
  );
  const pageIds = useMemo(() => pagedRows.map((r) => r.account.id), [pagedRows]);
  const selection = useRowSelection("account-provisioning", pageIds);
  const selectedBulkRows = useMemo(
    () => filteredRows.filter((r) => selection.isSelected(r.account.id)),
    [filteredRows, selection],
  );

  const selectedRow = useMemo(
    () => rows.find((r) => r.account.id === selectedId) ?? rows[0] ?? null,
    [rows, selectedId],
  );

  const resetFilters = () => {
    setTab("all");
    setPlatformFilter("all");
    setServerFilter("all");
    setPhaseFilter("all");
    setTriggerFilter("all");
    setQuery("");
    setSortBy("urgency");
    setPage(0);
  };

  const handleDownloadCredentialsCard = (row: ProvisioningAccountRow) => {
    const content = buildCredentialsCardText(row);
    const blob = new Blob([content + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `credentials-${row.account.login.toLowerCase()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitQuarantineIncident = () => {
    if (!selectedRow) return;
    const err = validateMarkFailedInput(incidentDetail);
    if (err) {
      setIncidentError(err);
      return;
    }
    markProvisioningFailed({
      tenantId: tid,
      row: selectedRow,
      failureCode: incidentCode,
      detail: incidentDetail.trim(),
      actor: operatorName,
    });
    setIncidentOpen(false);
    toast({
      title: "Incident quarantined",
      description: `${selectedRow.account.login} flagged (${incidentCode}) and locked read-only.`,
      variant: "destructive",
    });
  };

  const handleRetrySingle = (row: ProvisioningAccountRow) => {
    if (!canWrite) return;
    setResyncing(true);
    setTimeout(() => {
      setResyncing(false);
      retryBridgeProvisioning({ tenantId: tid, row, actor: operatorName });
      toast({
        title: "Provisioning synced",
        description: `${row.account.login} is active on ${row.server} with Risk Engine attached.`,
      });
    }, 250);
  };

  const handleBulkRetry = () => {
    const res = bulkRetryProvisioning({
      tenantId: tid,
      rows: selectedBulkRows,
      actor: operatorName,
    });
    selection.clear();
    toast({
      title: "Bulk retry completed",
      description: `Activated ${res.retriedCount} account(s)${res.skippedHeldCount > 0 ? ` (${res.skippedHeldCount} skipped due to Compliance Hold)` : ""}.`,
    });
  };

  const handleBulkResend = () => {
    let count = 0;
    for (const r of selectedBulkRows) {
      if (r.status === "held") continue;
      resendProvisioningCredentials({
        tenantId: tid,
        row: r,
        channel: "smtp",
        actor: operatorName,
      });
      count += 1;
    }
    selection.clear();
    toast({
      title: "Credentials resent",
      description: `Dispatched encrypted credentials for ${count} account(s).`,
    });
  };

  const handleRevealPassword = (row: ProvisioningAccountRow) => {
    if (revealedPasswordId === row.account.id) {
      setRevealedPasswordId(null);
      return;
    }
    setRevealedPasswordId(row.account.id);
    recordAudit({
      action: "provisioning.reveal_master_password",
      entity: "account",
      entityId: row.account.id,
      module: "trading",
      severity: "warning",
      summary: `Operator ${operatorName} revealed master password for ${row.account.login}.`,
    });
  };

  const handleCopyCredentials = (row: ProvisioningAccountRow) => {
    const text = `Server: ${row.server}\nGroup: ${row.managerGroup}\nLogin: ${row.account.login}\nPlatform: ${row.account.platform}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    toast({ title: "Credentials copied", description: `${row.account.login} server & login copied.` });
  };

  const handleDownloadDiagnostics = (row: ProvisioningAccountRow) => {
    const content = buildProvisioningDiagnosticReport(row);
    const blob = new Blob([content + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `provisioning-diagnostics-${row.account.login.toLowerCase()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = (rowsToExport: readonly ProvisioningAccountRow[], label: string) => {
    exportToCsv(
      [...rowsToExport],
      [
        { key: "id", header: "Account ID", value: (r) => r.account.id },
        { key: "login", header: "Login", value: (r) => r.account.login },
        { key: "trader", header: "Trader", value: (r) => r.account.traderName },
        { key: "platform", header: "Platform", value: (r) => r.account.platform },
        { key: "server", header: "Server", value: (r) => r.server },
        { key: "group", header: "Manager Group", value: (r) => r.managerGroup },
        { key: "origin", header: "Origin", value: (r) => r.originLabel },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "failureCode", header: "Failure Code", value: (r) => r.failureCode ?? "" },
        { key: "riskBound", header: "Risk Engine Bound", value: (r) => (r.riskEngineBound ? "YES" : "NO") },
        { key: "smtp", header: "SMTP Status", value: (r) => r.smtpStatus },
        { key: "tradeEnabled", header: "Trade Enabled", value: (r) => (r.tradeEnabled ? "LIVE" : "LOCKED") },
        { key: "elapsedSec", header: "Elapsed (s)", value: (r) => r.elapsedSeconds },
        { key: "slaBreach", header: "SLA Breach", value: (r) => (r.slaBreached ? "YES" : "NO") },
        { key: "retries", header: "Retries", value: (r) => r.retriedCount },
      ],
      `account-provisioning-${label}-${Date.now()}.csv`,
    );
    recordAudit({
      action: "provisioning.export_csv",
      entity: "account",
      entityId: `${rowsToExport.length}-rows`,
      module: "trading",
      severity: "info",
      summary: `Exported ${rowsToExport.length} provisioning record(s) (${label}) to CSV.`,
    });
    toast({ title: "Provisioning log exported", description: `${rowsToExport.length} rows exported.` });
  };

  const openFailoverModal = (row: ProvisioningAccountRow) => {
    const healthyAlt =
      PROVISIONING_SERVERS.find((s) => s.server !== row.server && s.status === "online") ??
      PROVISIONING_SERVERS[0]!;
    setTargetServer(healthyAlt.server);
    setTargetGroup(healthyAlt.defaultGroups[0]!);
    setFailoverReason("");
    setFailoverError(null);
    setFailoverOpen(true);
  };

  const openRotateModal = () => {
    setRotateInvestor(true);
    setRotateEmailTrader(true);
    setRotateReason("");
    setRotateError(null);
    setRotateOpen(true);
  };

  const openResendModal = (row: ProvisioningAccountRow) => {
    setResendChannel(row.smtpStatus === "bounced" ? "portal-inbox" : "smtp");
    setOverrideEmail(row.emailOverride ?? "");
    setResendError(null);
    setResendOpen(true);
  };

  const openHoldModal = () => {
    setHoldNote("");
    setHoldError(null);
    setHoldOpen(true);
  };

  const submitRotatePasswords = () => {
    if (!selectedRow) return;
    const err = validatePasswordRotationInput(rotateReason);
    if (err) {
      setRotateError(err);
      return;
    }
    rotateAccountPasswords({
      tenantId: tid,
      row: selectedRow,
      rotateInvestor,
      emailTrader: rotateEmailTrader,
      reason: rotateReason,
      actor: operatorName,
    });
    setRotateOpen(false);
    toast({
      title: "Passwords rotated",
      description: `Issued new credentials for ${selectedRow.account.login}.`,
    });
  };

  const submitServerFailover = () => {
    if (!selectedRow) return;
    const err = validateServerReassignInput({
      currentServer: selectedRow.server,
      currentGroup: selectedRow.managerGroup,
      targetServer,
      targetGroup,
      reason: failoverReason,
    });
    if (err) {
      setFailoverError(err);
      return;
    }
    reassignServerAndGroup({
      tenantId: tid,
      row: selectedRow,
      targetServer,
      targetGroup,
      reason: failoverReason,
      actor: operatorName,
    });
    setFailoverOpen(false);
    toast({
      title: "Server failover completed",
      description: `${selectedRow.account.login} moved to ${targetServer} (${targetGroup}).`,
    });
  };

  const submitResendCredentials = () => {
    if (!selectedRow) return;
    const err = validateEmailOverrideInput(overrideEmail);
    if (err) {
      setResendError(err);
      return;
    }
    resendProvisioningCredentials({
      tenantId: tid,
      row: selectedRow,
      channel: resendChannel,
      overrideEmail,
      actor: operatorName,
    });
    setResendOpen(false);
    toast({
      title: "Credentials dispatched",
      description: `Sent via ${resendChannel === "smtp" ? "Primary SMTP" : "Trader Portal Inbox"} for ${selectedRow.account.login}.`,
    });
  };

  const submitReleaseHold = () => {
    if (!selectedRow) return;
    const err = validateHoldReleaseInput(holdNote);
    if (err) {
      setHoldError(err);
      return;
    }
    releaseProvisioningHold({
      tenantId: tid,
      row: selectedRow,
      note: holdNote,
      actor: operatorName,
    });
    setHoldOpen(false);
    toast({
      title: "Compliance hold released",
      description: `${selectedRow.account.login} activated and enabled for live trading.`,
    });
  };

  const selectedServerSpec =
    PROVISIONING_SERVERS.find((s) => s.server === targetServer) ?? PROVISIONING_SERVERS[0]!;

  return (
    <Page>
      <PageHeader
        title="Account Provisioning Console"
        description="Monitor broker account creation pipelines, remediate bridge/risk/SMTP failures, execute server failover, and govern trading credentials."
        icon={Wrench}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWrite ? (
              <Button size="sm" onClick={() => navigate("trading-add-account")}>
                <Plus className="me-1 h-3.5 w-3.5" /> Add Account
              </Button>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => navigate("server-catalog")}>
              <Server className="me-1 h-3.5 w-3.5" /> Bridge Servers
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("bridge-sync-log")}>
              Sync Log
            </Button>
            {canExport ? (
              <Button size="sm" variant="outline" onClick={() => handleExportCsv(filteredRows, tab)}>
                <Download className="me-1 h-3.5 w-3.5" /> Export CSV
              </Button>
            ) : null}
            {selectedRow ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("account-workspace", { id: selectedRow.account.id })}
              >
                <ExternalLink className="me-1 h-3.5 w-3.5" /> Workspace
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent className="space-y-5">
        {/* 5-Card Institutional KPI Strip */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <MetricCard
            label="Tracked Accounts"
            value={metrics.total}
            deltaLabel={`${metrics.successRatePct}% ready rate`}
            icon={Server}
          />
          <MetricCard
            label="Ready to Trade"
            value={metrics.ready}
            deltaLabel={`Avg ${metrics.avgProvisioningSec}s · P95 ${metrics.p95ProvisioningSec}s`}
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="Active & SLA Breaches"
            value={metrics.inProgress}
            deltaLabel={`${metrics.slaBreachCount} SLA >15m`}
            icon={Clock}
            tone={metrics.slaBreachCount > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Bridge Failures"
            value={metrics.failed}
            deltaLabel={`${metrics.riskUnboundCount} risk-unbound · ${metrics.held} held`}
            icon={AlertTriangle}
            tone={metrics.failed > 0 ? "negative" : "positive"}
          />
          <MetricCard
            label="Paid Orders Awaiting Login"
            value={metrics.pendingOrdersCount}
            deltaLabel="Unprovisioned checkout intake"
            icon={UserPlus}
            tone={metrics.pendingOrdersCount > 0 ? "warning" : "positive"}
          />
        </div>

        {/* Orchestrator Circuit Breaker & Auto-Retry Policy Strip */}
        <Card className={cn(policy.autoProvisionPaused && "border-rose-500/60 bg-rose-500/5")}>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "h-2.5 w-2.5 rounded-full",
                    policy.autoProvisionPaused ? "bg-rose-500 animate-pulse" : "bg-emerald-500",
                  )}
                />
                <span className="font-semibold text-foreground">
                  {policy.autoProvisionPaused
                    ? "Auto-Provisioning PAUSED (Circuit Breaker)"
                    : "Orchestrator Active"}
                </span>
                <Switch
                  checked={!policy.autoProvisionPaused}
                  disabled={!canWrite}
                  onCheckedChange={(active) => {
                    updateOrchestratorPolicy(tid, { autoProvisionPaused: !active }, operatorName);
                    toast({
                      title: active ? "Auto-provisioning resumed" : "Circuit breaker engaged",
                      description: active
                        ? "Automated checkout & promotion provisioning is live."
                        : "Incoming jobs queued safely until resumed.",
                      variant: active ? "default" : "destructive",
                    });
                  }}
                  aria-label="Toggle auto-provisioning circuit breaker"
                />
              </div>

              <label className="flex items-center gap-2 text-muted-foreground">
                <span>Warm Pool First</span>
                <Switch
                  checked={policy.useWarmPoolFirst}
                  disabled={!canWrite}
                  onCheckedChange={(v) => updateOrchestratorPolicy(tid, { useWarmPoolFirst: v }, operatorName)}
                />
              </label>

              <label className="flex items-center gap-2 text-muted-foreground">
                <span>Auto-Failover Quota</span>
                <Switch
                  checked={policy.autoFailoverOnQuota}
                  disabled={!canWrite}
                  onCheckedChange={(v) => updateOrchestratorPolicy(tid, { autoFailoverOnQuota: v }, operatorName)}
                />
              </label>

              <label className="flex items-center gap-2 text-muted-foreground">
                <span>Lock if Risk Unbound</span>
                <Switch
                  checked={policy.lockReadOnlyOnRiskUnbound}
                  disabled={!canWrite}
                  onCheckedChange={(v) => updateOrchestratorPolicy(tid, { lockReadOnlyOnRiskUnbound: v }, operatorName)}
                />
              </label>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Max Retries → DLQ:</span>
              <Select
                value={String(policy.maxAutoRetries)}
                disabled={!canWrite}
                onValueChange={(v) => updateOrchestratorPolicy(tid, { maxAutoRetries: Number(v) }, operatorName)}
              >
                <SelectTrigger className="h-7 w-[64px] font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => setShowWarmPools((v) => !v)}
              >
                Warm Pools: {metrics.warmPoolReadyTotal}
                {metrics.warmPoolLowBucketsCount > 0 ? (
                  <span className="ms-1.5 rounded bg-rose-500/15 px-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                    {metrics.warmPoolLowBucketsCount} Low
                  </span>
                ) : null}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Warm Account Pool (Pre-Warmed Instant Login Buffer) */}
        {showWarmPools ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Pre-Warmed Instant Login Pool</CardTitle>
              <CardDescription className="text-xs">
                Standby broker logins ready for &lt;3s checkout assignment without hitting live Manager API limits.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {warmPools.map((b) => {
                const isLow = b.readyCount <= b.lowWaterMark;
                const pct = Math.min(100, Math.round((b.readyCount / b.targetCount) * 100));
                return (
                  <div
                    key={b.id}
                    className={cn(
                      "rounded-xl border p-3 text-xs space-y-2",
                      isLow ? "border-rose-500/50 bg-rose-500/5" : "border-border/70",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-foreground">{b.label}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">{b.server}</div>
                      </div>
                      {isLow ? (
                        <Badge variant="destructive" className="text-[10px]">Low Water</Badge>
                      ) : null}
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn("h-full rounded-full", isLow ? "bg-rose-500" : "bg-emerald-500")}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span>{b.readyCount} / {b.targetCount}</span>
                      {canWrite ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[10px]"
                          onClick={() => {
                            topUpWarmPoolBucket({ tenantId: tid, bucketId: b.id, addCount: 25, actor: operatorName });
                            toast({ title: "Warm pool replenished", description: `Queued +25 logins for ${b.label}.` });
                          }}
                        >
                          +25
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}

        {/* Broker Server Pool Capacity & Health Strip */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm">Broker Server Pool Capacity &amp; Health</CardTitle>
                <CardDescription className="text-xs">
                  Click any server node to scope the provisioning queue below.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {serverFilter !== "all" ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs text-primary"
                    onClick={() => setServerFilter("all")}
                  >
                    Clear server scope
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => setShowServers((v) => !v)}
                >
                  {showServers ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </Button>
              </div>
            </div>
          </CardHeader>
          {showServers ? (
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {serverPool.map((srv) => {
                const active = serverFilter === srv.server;
                return (
                  <button
                    key={srv.server}
                    type="button"
                    onClick={() => {
                      setServerFilter(active ? "all" : srv.server);
                      setPage(0);
                    }}
                    className={cn(
                      "rounded-xl border p-3 text-left text-xs transition-colors hover:bg-muted/30",
                      active ? "border-primary bg-primary/5" : "border-border/70",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-foreground">{srv.server}</span>
                      <Badge
                        variant={srv.status === "online" ? "default" : "destructive"}
                        className="text-[10px]"
                      >
                        {srv.status} · {srv.latencyMs}ms
                      </Badge>
                    </div>
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      {srv.platform} · {srv.region}
                      {srv.routingMode ? ` · ${srv.routingMode}` : ""}
                      {srv.draining ? " · DRAINING" : ""}
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          srv.utilizationPct >= 90 ? "bg-rose-500" : "bg-emerald-500",
                        )}
                        style={{ width: `${srv.utilizationPct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                      <span>
                        {srv.accountsUsed}/{srv.maxAccounts} ({srv.utilizationPct}%)
                      </span>
                      {srv.failedCount > 0 ? (
                        <span className="font-semibold text-rose-600 dark:text-rose-400">
                          {srv.failedCount} failed
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </CardContent>
          ) : null}
        </Card>

        {/* Live Cross-App Trader Portal Intake (demo transport) */}
        {crossAppRecords.length > 0 ? (
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">
                    Live Cross-App Provisioning Intake ({crossAppRecords.length}){" "}
                    <Badge variant="outline" className="ms-1 text-[10px] font-normal">
                      demo transport
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Events emitted live from the Trader Portal &amp; Checkout flow.
                  </CardDescription>
                </div>
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate("provisioning-queue")}>
                  Full Cross-App Queue
                </Button>
              </div>
            </CardHeader>
            <CardContent className="divide-y divide-border/60">
              {crossAppRecords.slice(0, 5).map((rec) => {
                const asPurchase: PurchaseRecord = {
                  id: rec.id,
                  tenantId: rec.tenantId,
                  traderId: rec.traderId,
                  traderName: rec.traderName,
                  accountName: rec.accountName,
                  status: "awaiting-provisioning",
                  orderId: rec.accountName,
                  amount: 0,
                  currency: runtime.tenant?.currency ?? "USD",
                  createdAt: rec.createdAt,
                  source: rec.source,
                };
                return (
                  <div key={rec.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-xs">
                    <div>
                      <span className="font-semibold text-foreground">{rec.traderName}</span>{" "}
                      <span className="font-mono text-[11px] text-muted-foreground">{rec.accountName}</span>{" "}
                      <Badge variant="secondary" className="text-[10px]">{rec.status}</Badge>
                    </div>
                    {canWrite ? (
                      <div className="flex items-center gap-1.5">
                        {rec.status === "failed" ? (
                          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => retryCrossAppStage(asPurchase, "Retried from Provisioning Console")}>
                            Retry
                          </Button>
                        ) : null}
                        {(rec.status === "in-progress" || rec.status === "retry") ? (
                          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => deliverCrossAppCredentials(asPurchase, "prop-admin")}>
                            Deliver Creds
                          </Button>
                        ) : null}
                        {rec.status === "credentials-delivered" ? (
                          <Button size="sm" className="h-7 text-[11px]" onClick={() => activateCrossAppProvisioning(asPurchase, "prop-admin")}>
                            Activate
                          </Button>
                        ) : null}
                        {rec.status !== "failed" && rec.status !== "active" ? (
                          <Button size="sm" variant="ghost" className="h-7 text-[11px] text-destructive" onClick={() => failCrossAppProvisioning(asPurchase, "Flagged during ops review", "prop-admin")}>
                            Fail
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}

        {/* Live Unprovisioned Paid Orders Intake */}
        {pendingPaidOrders.length > 0 ? (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <UserPlus className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    Unprovisioned Paid Orders Intake ({pendingPaidOrders.length})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Live settled challenge purchases from the Orders desk awaiting broker logins.
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate("orders")}>
                    Open Orders Ledger
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate("provisioning-queue")}>
                    Cross-App Queue
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="divide-y divide-border/60">
              {pendingPaidOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-foreground">{ord.id}</span>
                      <span className="font-medium text-foreground">{ord.traderName}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {ord.product} ({ord.platform})
                      </Badge>
                      {ord.complianceHold?.active ? (
                        <Badge variant="destructive" className="text-[10px]">
                          Compliance Hold
                        </Badge>
                      ) : ord.unprovisionedAgeMinutes > 15 ? (
                        <Badge variant="destructive" className="text-[10px]">
                          SLA &gt;15m ({ord.unprovisionedAgeMinutes}m)
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {ord.provisioningFailureReason ?? `Settled via ${ord.paymentProvider} · ready to assign login.`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {ord.complianceHold?.active ? (
                      <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => navigate("orders")}>
                        Review Hold in Orders
                      </Button>
                    ) : canWrite ? (
                      <Button
                        size="sm"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          const login = provisionOrderAccount({ order: ord, actor: operatorName });
                          toast({
                            title: "Broker account provisioned",
                            description: `Assigned ${login} for ${ord.traderName} (${ord.id}).`,
                          });
                        }}
                      >
                        <UserPlus className="me-1 h-3 w-3" /> Provision Login
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {/* Selected Account Pipeline Inspector & Credentials Card */}
        {selectedRow ? (
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left: 6-Stage Pipeline & Bridge Trace */}
            <div className="space-y-4 lg:col-span-8">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-sm">
                        <span>Provisioning Pipeline — {selectedRow.account.login}</span>
                        <Badge
                          variant={
                            selectedRow.status === "ready"
                              ? "default"
                              : selectedRow.status === "failed" || selectedRow.status === "held"
                                ? "destructive"
                                : "secondary"
                          }
                          className="text-[10px]"
                        >
                          {selectedRow.status === "ready"
                            ? "Ready"
                            : selectedRow.status === "failed"
                              ? "Failed"
                              : selectedRow.status === "held"
                                ? "Compliance Hold"
                                : "In Progress"}
                        </Badge>
                        {selectedRow.slaBreached ? (
                          <Badge variant="destructive" className="text-[10px]">
                            SLA Breach ({Math.round(selectedRow.elapsedSeconds / 60)}m)
                          </Badge>
                        ) : null}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {selectedRow.account.traderName} · {selectedRow.account.platform} ·{" "}
                        {selectedRow.account.phase} · {selectedRow.triggerType}
                        {selectedRow.promotedFromLogin ? ` (from ${selectedRow.promotedFromLogin})` : ""}
                        {selectedRow.isDeadLetter ? " · DEAD-LETTER QUEUE" : ""}
                      </CardDescription>
                    </div>
                    <Select value={selectedRow.account.id} onValueChange={setSelectedId}>
                      <SelectTrigger className="h-8 w-[220px] text-xs" aria-label="Switch inspected account">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {rows.map((r) => (
                          <SelectItem key={r.account.id} value={r.account.id}>
                            {r.account.login} — {r.status}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Broker Config Spec Drift Banner */}
                  {selectedRow.specDrift?.hasDrift ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                      <div>
                        <div className="font-semibold text-amber-800 dark:text-amber-300">
                          Broker Config Spec Drift Detected ({selectedRow.specDrift.field})
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Expected <strong className="text-foreground">{selectedRow.specDrift.expected}</strong> ·
                          Actual on {selectedRow.server}: <strong className="text-foreground">{selectedRow.specDrift.actual}</strong>
                        </p>
                      </div>
                      {canWrite ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            reconcileBrokerSpecDrift({ tenantId: tid, row: selectedRow, actor: operatorName });
                            toast({
                              title: "Broker config reconciled",
                              description: `Synced ${selectedRow.specDrift?.field} on ${selectedRow.account.login}.`,
                            });
                          }}
                        >
                          Reconcile Broker Config
                        </Button>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Root-Cause Failure Banner & Targeted Remediation CTA */}
                  {selectedRow.failureCode ? (
                    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/5 p-3.5 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-semibold text-rose-700 dark:text-rose-400">
                          <ShieldAlert className="h-4 w-4 shrink-0" />
                          {FAILURE_CODE_META[selectedRow.failureCode].label} ({selectedRow.failureCode})
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {FAILURE_CODE_META[selectedRow.failureCode].description}{" "}
                          <span className="font-medium text-foreground">
                            Recommended: {FAILURE_CODE_META[selectedRow.failureCode].recommendedAction}
                          </span>
                        </p>
                      </div>
                      {canWrite ? (
                        <div className="flex flex-wrap gap-2">
                          {selectedRow.failureCode === "GROUP_QUOTA_FULL" ? (
                            <Button size="sm" variant="destructive" onClick={() => openFailoverModal(selectedRow)}>
                              Failover Server / Group
                            </Button>
                          ) : selectedRow.failureCode === "RISK_HOOK_UNBOUND" ? (
                            <Button
                              size="sm"
                              onClick={() => {
                                attachRiskEngineHook({
                                  tenantId: tid,
                                  row: selectedRow,
                                  actor: operatorName,
                                });
                                toast({
                                  title: "Risk Engine bound",
                                  description: `Drawdown webhook active on ${selectedRow.account.login}.`,
                                });
                              }}
                            >
                              Attach Risk Engine Hook
                            </Button>
                          ) : selectedRow.failureCode === "SMTP_BOUNCE" ? (
                            <Button size="sm" onClick={() => openResendModal(selectedRow)}>
                              Fix Email / Resend
                            </Button>
                          ) : selectedRow.failureCode === "COMPLIANCE_HOLD" ? (
                            <Button size="sm" onClick={openHoldModal}>
                              <Unlock className="me-1 h-3.5 w-3.5" /> Release Hold
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              disabled={resyncing}
                              onClick={() => handleRetrySingle(selectedRow)}
                            >
                              <RefreshCw className={cn("me-1 h-3.5 w-3.5", resyncing && "animate-spin")} />
                              Retry Bridge Creation
                            </Button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {/* 6-Stage Vertical Pipeline Stepper */}
                  <div className="space-y-0">
                    {selectedRow.stages.map((st, idx) => (
                      <div key={st.key}>
                        <div className="flex items-start gap-3 py-1">
                          <div className="mt-0.5 shrink-0">
                            {st.state === "done" ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                            ) : st.state === "failed" ? (
                              <AlertTriangle className="h-5 w-5 text-rose-500" />
                            ) : st.state === "held" ? (
                              <Lock className="h-5 w-5 text-amber-600" />
                            ) : st.state === "in_progress" ? (
                              <Clock className="h-5 w-5 text-amber-500" />
                            ) : (
                              <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold">{st.label}</p>
                              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                                {st.timestamp}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground">{st.detail}</p>
                          </div>
                          <Badge
                            variant={
                              st.state === "done"
                                ? "default"
                                : st.state === "failed" || st.state === "held"
                                  ? "destructive"
                                  : st.state === "in_progress"
                                    ? "secondary"
                                    : "outline"
                            }
                            className="shrink-0 text-[10px]"
                          >
                            {st.state === "done"
                              ? "Done"
                              : st.state === "failed"
                                ? "Failed"
                                : st.state === "held"
                                  ? "Held"
                                  : st.state === "in_progress"
                                    ? "Running"
                                    : "Queued"}
                          </Badge>
                        </div>
                        {idx < selectedRow.stages.length - 1 ? (
                          <div className="ms-2.5 h-4 w-px bg-border" aria-hidden="true" />
                        ) : null}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Bridge & Provisioning Event Trace */}
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm">
                      Bridge &amp; Provisioning Event Trace ({selectedRow.logs.length})
                    </CardTitle>
                    {canExport ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => handleDownloadDiagnostics(selectedRow)}
                      >
                        <Download className="me-1 h-3 w-3" /> Diagnostics (.txt)
                      </Button>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent className="divide-y text-xs">
                  {selectedRow.logs.slice(0, 8).map((log) => (
                    <div key={log.id} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-medium text-foreground">
                          <span
                            className={cn(
                              "h-2 w-2 rounded-full shrink-0",
                              log.level === "error"
                                ? "bg-rose-500"
                                : log.level === "warning"
                                  ? "bg-amber-500"
                                  : "bg-emerald-500",
                            )}
                          />
                          <span className="font-mono text-[11px]">{log.action}</span>
                          <span className="text-[11px] text-muted-foreground">· {log.actor}</span>
                        </div>
                        <p className="mt-0.5 pl-4 text-[11px] text-muted-foreground">{log.detail}</p>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        {new Date(log.at).toISOString().slice(11, 19)}Z
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            {/* Right: Trading Account Credentials (exact heading preserved for parity test) */}
            <div className="lg:col-span-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <Server className="h-4 w-4" /> Trading Account Credentials
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground">Platform</span>
                    <Badge variant="outline">{selectedRow.account.platform}</Badge>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground">Server</span>
                    <span className="font-mono font-medium">{selectedRow.server}</span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground">Manager Group</span>
                    <span className="max-w-[160px] truncate font-mono text-[11px]">
                      {selectedRow.managerGroup}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground">Login ID</span>
                    <span className="font-mono font-medium">{selectedRow.account.login}</span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground">Initial Balance</span>
                    <span className="font-mono font-medium tabular-nums">
                      ${selectedRow.account.balance.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground">Risk Engine</span>
                    <Badge variant={selectedRow.riskEngineBound ? "default" : "destructive"} className="text-[10px]">
                      {selectedRow.riskEngineBound ? "Bound" : "Unbound"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground">SMTP Delivery</span>
                    <Badge
                      variant={
                        selectedRow.smtpStatus === "delivered"
                          ? "default"
                          : selectedRow.smtpStatus === "bounced"
                            ? "destructive"
                            : "secondary"
                      }
                      className="text-[10px]"
                    >
                      {selectedRow.smtpStatus}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground">Trade Execution</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium">
                        {selectedRow.tradeEnabled ? "Live" : "Read-Only"}
                      </span>
                      <Switch
                        checked={selectedRow.tradeEnabled}
                        disabled={!canWrite || selectedRow.status === "held"}
                        onCheckedChange={(v) => {
                          toggleAccountTradingEnabled({
                            tenantId: tid,
                            row: selectedRow,
                            enabled: v,
                            actor: operatorName,
                          });
                          toast({
                            title: v ? "Trading enabled" : "Read-only lock active",
                            description: `${selectedRow.account.login} updated on ${selectedRow.server}.`,
                          });
                        }}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground">Master Password</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-medium">
                        {revealedPasswordId === selectedRow.account.id
                          ? selectedRow.revealedPassword
                          : selectedRow.maskedPassword}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRevealPassword(selectedRow)}
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label="Toggle master password visibility"
                      >
                        {revealedPasswordId === selectedRow.account.id ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-muted-foreground">Bridge Sync Retries</span>
                    <span className="font-mono font-medium tabular-nums">{selectedRow.retriedCount}</span>
                  </div>

                  <div className="space-y-2 pt-1">
                    <Button size="sm" variant="outline" className="w-full" onClick={() => handleCopyCredentials(selectedRow)}>
                      <Copy className="me-1 h-3.5 w-3.5" /> Copy Server &amp; Login
                    </Button>
                    {canExport ? (
                      <Button size="sm" variant="outline" className="w-full" onClick={() => handleDownloadCredentialsCard(selectedRow)}>
                        <Download className="me-1 h-3.5 w-3.5" /> Download Credentials (.txt)
                      </Button>
                    ) : null}
                    {canNotify ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full"
                        onClick={() => openResendModal(selectedRow)}
                      >
                        <Mail className="me-1 h-3.5 w-3.5" /> Resend Credentials
                      </Button>
                    ) : null}
                    {canWrite ? (
                      <>
                        <Button size="sm" variant="outline" className="w-full" onClick={openRotateModal}>
                          <KeyRound className="me-1 h-3.5 w-3.5" /> Rotate Passwords
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full"
                          onClick={() => openFailoverModal(selectedRow)}
                        >
                          <Server className="me-1 h-3.5 w-3.5" /> Reassign Server / Group
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="w-full text-destructive hover:text-destructive"
                          onClick={() => {
                            setIncidentCode("BRIDGE_AUTH_TIMEOUT");
                            setIncidentDetail("");
                            setIncidentError(null);
                            setIncidentOpen(true);
                          }}
                        >
                          <ShieldAlert className="me-1 h-3.5 w-3.5" /> Flag Incident / Quarantine
                        </Button>
                      </>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="w-full"
                      onClick={() => navigate("trader-detail", { id: selectedRow.account.traderId })}
                    >
                      Open Trader Profile
                    </Button>
                  </div>

                  <p className="flex items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    Password reveals and rotations are logged in the firm audit trail.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        ) : null}

        {/* Full Paginated Multi-Account Provisioning Queue */}
        <Card>
          <CardHeader className="space-y-3 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm">Multi-Account Provisioning Queue</CardTitle>
                <CardDescription className="text-xs">
                  Showing {filteredRows.length} of {rows.length} tenant account(s) — zero silent truncation.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["all", `All (${metrics.total})`],
                    ["failed", `Failed (${metrics.failed})`],
                    ["dlq", `DLQ (${metrics.deadLetterCount})`],
                    ["spec_drift", `Spec Drift (${metrics.specDriftCount})`],
                    ["sla_breach", `SLA >15m (${metrics.slaBreachCount})`],
                    ["held", `Held (${metrics.held})`],
                    ["in_progress", `In Progress (${metrics.inProgress})`],
                    ["ready", `Ready (${metrics.ready})`],
                  ] as const
                ).map(([val, label]) => (
                  <Button
                    key={val}
                    size="sm"
                    variant={tab === val ? "default" : "outline"}
                    className="h-7 text-xs"
                    onClick={() => {
                      setTab(val);
                      setPage(0);
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                placeholder="Search login, trader, server, group, failure code…"
                className="h-8 min-w-[220px] flex-1 text-xs"
              />
              <Select
                value={platformFilter}
                onValueChange={(v) => {
                  setPlatformFilter(v as typeof platformFilter);
                  setPage(0);
                }}
              >
                <SelectTrigger className="h-8 w-[120px] text-xs" aria-label="Filter by platform">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All platforms</SelectItem>
                  <SelectItem value="MT5">MT5</SelectItem>
                  <SelectItem value="DXTrade">DXTrade</SelectItem>
                  <SelectItem value="MT4">MT4</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={phaseFilter}
                onValueChange={(v) => {
                  setPhaseFilter(v as typeof phaseFilter);
                  setPage(0);
                }}
              >
                <SelectTrigger className="h-8 w-[120px] text-xs" aria-label="Filter by phase">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All phases</SelectItem>
                  <SelectItem value="phase-1">Phase 1</SelectItem>
                  <SelectItem value="phase-2">Phase 2</SelectItem>
                  <SelectItem value="funded">Funded</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={triggerFilter}
                onValueChange={(v) => {
                  setTriggerFilter(v as typeof triggerFilter);
                  setPage(0);
                }}
              >
                <SelectTrigger className="h-8 w-[145px] text-xs" aria-label="Filter by trigger type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All triggers</SelectItem>
                  <SelectItem value="Initial Purchase">Initial Purchase</SelectItem>
                  <SelectItem value="Phase-2 Promotion">Phase-2 Promotion</SelectItem>
                  <SelectItem value="Funded Promotion">Funded Promotion</SelectItem>
                  <SelectItem value="Account Reset">Account Reset</SelectItem>
                  <SelectItem value="Scaling Top-Up">Scaling Top-Up</SelectItem>
                  <SelectItem value="Manual Desk">Manual Desk</SelectItem>
                </SelectContent>
              </Select>
              <Select value={sortBy} onValueChange={(v) => setSortBy(v as ProvisioningSortKey)}>
                <SelectTrigger className="h-8 w-[135px] text-xs" aria-label="Sort queue">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="urgency">Urgency first</SelectItem>
                  <SelectItem value="sla-desc">Longest wait</SelectItem>
                  <SelectItem value="balance-desc">Highest balance</SelectItem>
                  <SelectItem value="login-asc">Login (A–Z)</SelectItem>
                </SelectContent>
              </Select>
              {(tab !== "all" || platformFilter !== "all" || serverFilter !== "all" || phaseFilter !== "all" || query) ? (
                <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={resetFilters}>
                  Clear
                </Button>
              ) : null}
            </div>

            {selection.count > 0 ? (
              <BulkActionsBar
                count={selection.count}
                total={filteredRows.length}
                onClear={selection.clear}
              >
                {canWrite ? (
                  <Button size="sm" className="h-7 text-xs" onClick={handleBulkRetry}>
                    <RefreshCw className="me-1 h-3 w-3" /> Retry Selected
                  </Button>
                ) : null}
                {canNotify ? (
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={handleBulkResend}>
                    <Mail className="me-1 h-3 w-3" /> Resend Credentials
                  </Button>
                ) : null}
                {canExport ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => handleExportCsv(selectedBulkRows, "selected")}
                  >
                    <Download className="me-1 h-3 w-3" /> Export Selected
                  </Button>
                ) : null}
              </BulkActionsBar>
            ) : null}
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-2.5 text-center">
                      <Checkbox
                        checked={selection.isAllSelected(pageIds)}
                        onCheckedChange={() => selection.toggleAll(pageIds)}
                        aria-label="Select all visible rows"
                      />
                    </th>
                    <th className="px-3 py-2.5 text-start">Login &amp; Trader</th>
                    <th className="px-3 py-2.5 text-start">Server &amp; Group</th>
                    <th className="px-3 py-2.5 text-end">Balance</th>
                    <th className="px-3 py-2.5 text-start">Pipeline &amp; Root Cause</th>
                    <th className="px-3 py-2.5 text-start">Checks</th>
                    <th className="px-3 py-2.5 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pagedRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No provisioning records match the active filters.
                      </td>
                    </tr>
                  ) : (
                    pagedRows.map((row) => (
                      <tr
                        key={row.account.id}
                        className={cn(
                          "cursor-pointer hover:bg-muted/20",
                          selectedRow?.account.id === row.account.id && "bg-primary/5",
                        )}
                        onClick={() => setSelectedId(row.account.id)}
                      >
                        <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={selection.isSelected(row.account.id)}
                            onCheckedChange={() => selection.toggle(row.account.id)}
                            aria-label={`Select ${row.account.login}`}
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono font-semibold text-foreground">{row.account.login}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {row.account.traderName} · {row.account.phase}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono text-foreground">{row.server}</div>
                          <div className="max-w-[160px] truncate font-mono text-[10px] text-muted-foreground">
                            {row.managerGroup}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-end font-mono tabular-nums">
                          ${row.account.balance.toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant={
                                row.status === "ready"
                                  ? "default"
                                  : row.status === "failed" || row.status === "held"
                                    ? "destructive"
                                    : "secondary"
                              }
                              className="text-[10px]"
                            >
                              {row.status === "ready"
                                ? "Ready"
                                : row.status === "failed"
                                  ? "Failed"
                                  : row.status === "held"
                                    ? "Held"
                                    : "In Progress"}
                            </Badge>
                            {row.slaBreached ? (
                              <span className="font-mono text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                                &gt;15m
                              </span>
                            ) : null}
                          </div>
                          {row.failureCode ? (
                            <div className="mt-0.5 text-[10px] font-medium text-muted-foreground">
                              {FAILURE_CODE_META[row.failureCode].label}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 text-[10px] font-mono">
                          <div className={row.riskEngineBound ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                            Risk: {row.riskEngineBound ? "OK" : "UNBOUND"}
                          </div>
                          <div className={row.smtpStatus === "delivered" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                            SMTP: {row.smtpStatus.toUpperCase()}
                          </div>
                          {row.specDrift?.hasDrift ? (
                            <div className="font-semibold text-amber-600 dark:text-amber-400">
                              DRIFT: {row.specDrift.field}
                            </div>
                          ) : null}
                          {row.isDeadLetter ? (
                            <div className="font-semibold text-rose-600 dark:text-rose-400">
                              DLQ ({row.retriedCount}x)
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 text-end" onClick={(e) => e.stopPropagation()}>
                          {row.status === "held" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              onClick={() => {
                                setSelectedId(row.account.id);
                                openHoldModal();
                              }}
                            >
                              Release Hold
                            </Button>
                          ) : row.status !== "ready" && canWrite ? (
                            <Button
                              size="sm"
                              variant={row.status === "failed" ? "destructive" : "outline"}
                              className="h-7 text-[11px]"
                              onClick={() => handleRetrySingle(row)}
                            >
                              <RefreshCw className="me-1 h-3 w-3" />
                              {row.status === "failed" ? "Retry" : "Sync"}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-[11px]"
                              onClick={() => setSelectedId(row.account.id)}
                            >
                              Inspect
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
              <div className="flex items-center justify-between border-t px-4 py-2.5 text-xs text-muted-foreground">
                <span>
                  Page {safePage + 1} of {totalPages} ({filteredRows.length} total)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={safePage === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={safePage >= totalPages - 1}
                    onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </PageContent>

      {/* Dialog 1: Rotate Trading Passwords */}
      <Dialog open={rotateOpen} onOpenChange={setRotateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rotate Trading Passwords</DialogTitle>
            <DialogDescription>
              Generate fresh encrypted credentials for {selectedRow?.account.login}. Current sessions will require re-authentication.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <label className="flex items-center justify-between rounded-lg border p-2.5">
              <span>Also rotate read-only Investor password</span>
              <Switch checked={rotateInvestor} onCheckedChange={setRotateInvestor} />
            </label>
            <label className="flex items-center justify-between rounded-lg border p-2.5">
              <span>Dispatch new credentials via email</span>
              <Switch checked={rotateEmailTrader} onCheckedChange={setRotateEmailTrader} />
            </label>
            <div className="space-y-1.5">
              <Label className="text-xs">Security / Support Rationale (required)</Label>
              <Textarea
                rows={2}
                value={rotateReason}
                onChange={(e) => setRotateReason(e.target.value)}
                placeholder="e.g. Trader reported suspected device compromise on ticket #48201."
                className="text-xs"
              />
            </div>
            {rotateError ? <p className="text-xs text-destructive">{rotateError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRotateOpen(false)}>Cancel</Button>
            <Button onClick={submitRotatePasswords}>Rotate Passwords</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Failover Server & Reassign Manager Group */}
      <Dialog open={failoverOpen} onOpenChange={setFailoverOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Failover Server &amp; Reassign Group</DialogTitle>
            <DialogDescription>
              Migrate {selectedRow?.account.login} from {selectedRow?.server} ({selectedRow?.managerGroup}) to a healthy node.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs">Destination Broker Server</Label>
              <Select
                value={targetServer}
                onValueChange={(v) => {
                  setTargetServer(v);
                  const spec = PROVISIONING_SERVERS.find((s) => s.server === v);
                  if (spec?.defaultGroups[0]) setTargetGroup(spec.defaultGroups[0]);
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROVISIONING_SERVERS.map((s) => (
                    <SelectItem key={s.server} value={s.server}>
                      {s.server} ({s.platform} · {s.status} · {s.latencyMs}ms)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Manager Group</Label>
              <Select value={targetGroup} onValueChange={setTargetGroup}>
                <SelectTrigger className="h-9 font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {selectedServerSpec.defaultGroups.map((g) => (
                    <SelectItem key={g} value={g} className="font-mono text-xs">
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Reassignment Rationale (required)</Label>
              <Textarea
                rows={2}
                value={failoverReason}
                onChange={(e) => setFailoverReason(e.target.value)}
                placeholder="e.g. Primary group quota exhausted; migrating to NY4 pool."
                className="text-xs"
              />
            </div>
            {failoverError ? <p className="text-xs text-destructive">{failoverError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFailoverOpen(false)}>Cancel</Button>
            <Button onClick={submitServerFailover}>Execute Failover</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Resend Credentials & Email Override */}
      <Dialog open={resendOpen} onOpenChange={setResendOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Resend Account Credentials</DialogTitle>
            <DialogDescription>
              Choose delivery channel for {selectedRow?.account.login} ({selectedRow?.account.traderName}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs">Delivery Channel</Label>
              <Select value={resendChannel} onValueChange={(v) => setResendChannel(v as "smtp" | "portal-inbox")}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="smtp">Primary SMTP Email</SelectItem>
                  <SelectItem value="portal-inbox">Trader Portal Encrypted Inbox</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Corrected Email Override (optional)</Label>
              <Input
                type="email"
                value={overrideEmail}
                onChange={(e) => setOverrideEmail(e.target.value)}
                placeholder="Leave blank to use trader profile email"
                className="h-9 text-xs"
              />
            </div>
            {resendError ? <p className="text-xs text-destructive">{resendError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResendOpen(false)}>Cancel</Button>
            <Button onClick={submitResendCredentials}>Dispatch Credentials</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 4: Release Compliance Hold */}
      <Dialog open={holdOpen} onOpenChange={setHoldOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Release Compliance Hold</DialogTitle>
            <DialogDescription>
              Confirm KYC and source-of-funds clearance before activating {selectedRow?.account.login}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-1 text-xs">
            <Label className="text-xs">Compliance Clearance Note (required)</Label>
            <Textarea
              rows={3}
              value={holdNote}
              onChange={(e) => setHoldNote(e.target.value)}
              placeholder="e.g. Verified government ID, liveness check, and funding receipt."
              className="text-xs"
            />
            {holdError ? <p className="text-xs text-destructive">{holdError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setHoldOpen(false)}>Cancel</Button>
            <Button onClick={submitReleaseHold}>Release &amp; Activate</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 5: Flag Provisioning Incident / Quarantine */}
      <Dialog open={incidentOpen} onOpenChange={setIncidentOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Flag Provisioning Incident</DialogTitle>
            <DialogDescription>
              Quarantine {selectedRow?.account.login} and lock terminal access to read-only pending remediation.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs">Failure Classification</Label>
              <Select
                value={incidentCode}
                onValueChange={(v) => setIncidentCode(v as ProvisioningFailureCode)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(FAILURE_CODE_META) as ProvisioningFailureCode[]).map((code) => (
                    <SelectItem key={code} value={code}>
                      {FAILURE_CODE_META[code].label} ({code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Incident / Quarantine Details (required)</Label>
              <Textarea
                rows={3}
                value={incidentDetail}
                onChange={(e) => setIncidentDetail(e.target.value)}
                placeholder="e.g. Detected missing drawdown hook after server restart."
                className="text-xs"
              />
            </div>
            {incidentError ? <p className="text-xs text-destructive">{incidentError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIncidentOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={submitQuarantineIncident}>Quarantine Account</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
