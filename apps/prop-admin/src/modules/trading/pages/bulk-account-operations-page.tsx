"use client";

/**
 * Bulk Account Operations Studio (`?view=bulk-account-operations`).
 *
 * Institutional 4-step batch operations workbench:
 * - 11 real operations wired to `account-interventions-store` (syncing
 *   `account-state-store` + `@pfaas/lifecycle`) and `trading-credentials-store`
 * - Cohort filtering + CSV/newline login paste parser
 * - Live Pre-Flight Dry-Run & Blast Radius preview (open positions, funded
 *   exposure, exact financial delta USD, per-account eligibility verdicts)
 * - Typed destructive confirmation phrase when warranted
 * - Persistent Run History with per-account outcomes, CSV export, and
 *   1-click rollback on reversible operations
 * - RBAC gating (`getTradingRoleCapabilities`)
 */

import { Fragment, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  History,
  Layers,
  Lock,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Users,
  XCircle,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantAccounts, getTenantPositions } from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getAccountOverride,
  useAccountInterventionsVersion,
  type AccountOverrideState,
} from "@/lib/account-interventions-store";
import {
  getAccountState,
  useAccountStateVersion,
} from "@/modules/trading/account-state-store";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  BULK_CATEGORY_LABELS,
  BULK_OPERATIONS,
  buildBulkCandidateAccounts,
  buildBulkRunCsvRows,
  evaluateBulkDryRun,
  filterBulkCandidates,
  getBulkOperationDef,
  parseBulkLoginPaste,
  validateBulkOperationParams,
  type AccountStateLite,
  type BulkCandidateAccount,
  type BulkOperationCategory,
  type BulkOperationId,
  type BulkOperationParams,
  type BulkOperationRunRecord,
} from "@/modules/trading/bulk-account-ops-logic";
import {
  executeBulkAccountOperation,
  getBulkOperationRuns,
  rollbackBulkOperationRun,
  useBulkAccountOpsVersion,
} from "@/modules/trading/bulk-account-ops-store";

const STEPS = [
  "Select Operation",
  "Target Cohort",
  "Configure & Guardrails",
  "Dry-Run & Execute",
] as const;

function riskBadgeClass(level: "low" | "medium" | "high" | "critical"): string {
  if (level === "critical") {
    return "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300";
  }
  if (level === "high") {
    return "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  }
  if (level === "medium") {
    return "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300";
  }
  return "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
}

export function BulkAccountOperationsPage() {
  const { runtime, user, navigate } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? user?.email ?? "Operator";

  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canWrite = caps.canWriteAccounts;
  const canExport = caps.canExportAccounts;

  const interventionsVersion = useAccountInterventionsVersion();
  const accountStateVersion = useAccountStateVersion();
  const bulkOpsVersion = useBulkAccountOpsVersion();

  const candidates = useMemo(() => {
    void interventionsVersion;
    void accountStateVersion;
    const accounts = getTenantAccounts(tenantId);
    const positions = getTenantPositions(tenantId);
    const overridesById: Record<string, AccountOverrideState | undefined> = {};
    const statesById: Record<string, AccountStateLite | undefined> = {};
    for (const a of accounts) {
      overridesById[a.id] = getAccountOverride(a.id);
      statesById[a.id] = getAccountState(a.id);
    }
    return buildBulkCandidateAccounts(accounts, positions, overridesById, statesById);
  }, [tenantId, interventionsVersion, accountStateVersion]);

  const candidatesById = useMemo(() => {
    const map: Record<string, BulkCandidateAccount | undefined> = {};
    for (const c of candidates) map[c.id] = c;
    return map;
  }, [candidates]);

  const runs = useMemo(() => {
    void bulkOpsVersion;
    return getBulkOperationRuns(tenantId);
  }, [tenantId, bulkOpsVersion]);

  // Wizard state
  const [activeTab, setActiveTab] = useState<"builder" | "history">("builder");
  const [step, setStep] = useState(0);
  const [opId, setOpId] = useState<BulkOperationId>("block");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(candidates.slice(0, 3).map((c) => c.id)),
  );

  // Cohort filters
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState<"all" | "MT5" | "MT4" | "DXTrade">("all");
  const [phaseFilter, setPhaseFilter] = useState<"all" | "phase-1" | "phase-2" | "funded">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "blocked" | "passed" | "breached" | "pending">("all");

  // CSV paste state
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteResult, setPasteResult] = useState<{ matched: number; unmatched: string[] } | null>(null);

  // Params state
  const [params, setParams] = useState<BulkOperationParams>({
    reason: "",
    schedule: "immediate",
    notifyTraders: true,
    extendDays: 7,
    balanceDeltaUsd: 250,
    targetServerGroup: "mt5\\eval\\phase-1\\100k",
    targetLeverage: 50,
    revokeSessionsOnRotate: true,
    forceIncludeOpenPositions: false,
    closeOnlyTarget: true,
  });

  // Execute dialog
  const [executeOpen, setExecuteOpen] = useState(false);
  const [typedConfirm, setTypedConfirm] = useState("");

  // History expand + rollback dialog
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [rollbackRun, setRollbackRun] = useState<BulkOperationRunRecord | null>(null);
  const [rollbackReason, setRollbackReason] = useState("");
  const [rollbackError, setRollbackError] = useState<string | null>(null);

  const selectedOp = useMemo(() => getBulkOperationDef(opId), [opId]);

  const filteredCandidates = useMemo(
    () =>
      filterBulkCandidates(candidates, {
        search,
        platform: platformFilter,
        phase: phaseFilter,
        status: statusFilter,
      }),
    [candidates, search, platformFilter, phaseFilter, statusFilter],
  );

  const selectedAccounts = useMemo(
    () => candidates.filter((c) => selectedIds.has(c.id)),
    [candidates, selectedIds],
  );

  const paramCheck = useMemo(
    () => validateBulkOperationParams(opId, params),
    [opId, params],
  );

  const dryRun = useMemo(
    () => evaluateBulkDryRun(opId, selectedAccounts, params),
    [opId, selectedAccounts, params],
  );

  const allFilteredSelected =
    filteredCandidates.length > 0 &&
    filteredCandidates.every((c) => selectedIds.has(c.id));

  const toggleAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredCandidates.forEach((c) => next.delete(c.id));
      } else {
        filteredCandidates.forEach((c) => next.add(c.id));
      }
      return next;
    });
  };

  const handleApplyPaste = () => {
    const res = parseBulkLoginPaste(pasteText, candidates);
    setSelectedIds(new Set(res.matchedIds));
    setPasteResult({ matched: res.matchedIds.length, unmatched: res.unmatchedTokens });
    toast({
      title: `Matched ${res.matchedIds.length} account(s)`,
      description:
        res.unmatchedTokens.length > 0
          ? `${res.unmatchedTokens.length} unmatched token(s) ignored.`
          : "Selection replaced with pasted logins.",
    });
  };

  const handleConfirmExecute = () => {
    const run = executeBulkAccountOperation({
      tenantId,
      opId,
      dryRun,
      candidatesById,
      params,
      actor,
    });
    setExecuteOpen(false);
    setTypedConfirm("");
    setStep(0);
    setParams((p) => ({ ...p, reason: "" }));
    setExpandedRunId(run.id);
    setActiveTab("history");
    toast({
      title: `${run.opLabel} (${run.id})`,
      description: `${run.succeededCount} succeeded · ${run.skippedCount} skipped · ${run.failedCount} failed.`,
    });
  };

  const handleConfirmRollback = () => {
    if (!rollbackRun) return;
    const res = rollbackBulkOperationRun({
      tenantId,
      runId: rollbackRun.id,
      actor,
      reason: rollbackReason,
      candidatesById,
    });
    if (!res.ok) {
      setRollbackError(res.error ?? "Rollback failed.");
      return;
    }
    setRollbackRun(null);
    setRollbackReason("");
    setRollbackError(null);
    toast({
      title: "Batch rolled back",
      description: `Reversed ${res.reversedCount} account(s) from ${rollbackRun.id}.`,
    });
  };

  const handleExportRunCsv = (run: BulkOperationRunRecord) => {
    const rows = buildBulkRunCsvRows(run);
    exportToCsv(
      rows,
      [
        { key: "runId", header: "Run ID", value: (r) => r.runId },
        { key: "operation", header: "Operation", value: (r) => r.operation },
        { key: "executedAt", header: "Executed At", value: (r) => r.executedAt },
        { key: "actor", header: "Actor", value: (r) => r.actor },
        { key: "login", header: "Login", value: (r) => r.login },
        { key: "traderName", header: "Trader", value: (r) => r.traderName },
        { key: "outcome", header: "Outcome", value: (r) => r.outcome },
        { key: "detail", header: "Detail", value: (r) => r.detail },
        { key: "reason", header: "Reason", value: (r) => r.reason },
      ],
      `${run.id}-outcomes.csv`,
    );
    toast({ title: "Run report exported", description: `${rows.length} rows exported.` });
  };

  const confirmPhraseValid =
    !dryRun.requiresTypedConfirm ||
    typedConfirm.trim().toUpperCase() === dryRun.expectedConfirmPhrase;

  const groupedOps = useMemo(() => {
    const categories: BulkOperationCategory[] = [
      "access",
      "risk",
      "commercial",
      "broker",
    ];
    return categories.map((cat) => ({
      cat,
      label: BULK_CATEGORY_LABELS[cat],
      ops: BULK_OPERATIONS.filter((o) => o.category === cat),
    }));
  }, []);

  return (
    <Page>
      <PageHeader
        title="Bulk Account Operations Studio"
        description="Execute audited batch operations across trading cohorts with live dry-run blast radius, typed confirmations, and reversible rollbacks."
        icon={Layers}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("bulk-fleet-ops")}
              className="h-8 text-xs gap-1"
            >
              Four-Eyes Fleet Console
              <ExternalLink className="h-3 w-3" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("trading-accounts")}
              className="h-8 text-xs gap-1"
            >
              Accounts
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {/* RBAC Banner */}
        <div
          className={cn(
            "flex items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs",
            canWrite
              ? "border-sky-500/30 bg-sky-500/5"
              : "border-amber-500/40 bg-amber-500/10",
          )}
        >
          <div className="flex items-center gap-2">
            {canWrite ? (
              <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            ) : (
              <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            )}
            <span>
              {canWrite ? (
                <>
                  <strong>Real batch execution enabled.</strong> Every run writes to <code>account-interventions-store</code> or <code>trading-credentials-store</code> with full audit trail.
                </>
              ) : (
                <>
                  <strong>Read-only mode.</strong> Your role lacks <code>account.write</code> permission — batch execution and rollback are disabled.
                </>
              )}
            </span>
          </div>
          <Badge variant="outline" className="text-[10px]">
            {runs.length} recorded run(s)
          </Badge>
        </div>

        {/* 4-Card KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Tenant Accounts"
            value={candidates.length}
            deltaLabel={`${candidates.filter((c) => c.openPositionsCount > 0).length} with open positions`}
            icon={Users}
          />
          <MetricCard
            label="Selected Targets"
            value={selectedIds.size}
            deltaLabel={`${dryRun.fundedCount} funded in selection`}
            icon={Layers}
          />
          <MetricCard
            label="Dry-Run Executable"
            value={`${dryRun.executableCount} / ${dryRun.totalSelected}`}
            deltaLabel={`${dryRun.warningCount} warning · ${dryRun.skippedCount} skipped`}
            icon={ShieldAlert}
            tone={dryRun.warningCount > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Recorded Runs"
            value={runs.length}
            deltaLabel={`${runs.filter((r) => r.reversible && !r.rolledBackAt).length} reversible`}
            icon={History}
          />
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "builder" | "history")}
          className="space-y-4"
        >
          <TabsList>
            <TabsTrigger value="builder" className="gap-1.5">
              <Play className="h-3.5 w-3.5" />
              Batch Builder Wizard
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-1.5">
              <History className="h-3.5 w-3.5" />
              Run History &amp; Rollback ({runs.length})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Batch Builder Wizard */}
          <TabsContent value="builder" className="space-y-4">
            {/* Step Indicator */}
            <div className="flex items-center gap-2 rounded-lg border bg-muted/30 p-3.5">
              {STEPS.map((label, i) => (
                <Fragment key={label}>
                  <button
                    type="button"
                    onClick={() => {
                      if (i <= step) setStep(i);
                    }}
                    className="flex items-center gap-2 text-start"
                  >
                    <span
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                        i < step
                          ? "bg-primary text-primary-foreground"
                          : i === step
                            ? "border-2 border-primary bg-background text-primary"
                            : "bg-muted text-muted-foreground",
                      )}
                    >
                      {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
                    </span>
                    <span
                      className={cn(
                        "hidden text-xs font-semibold sm:block",
                        i === step ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {label}
                    </span>
                  </button>
                  {i < STEPS.length - 1 && (
                    <div
                      className={cn(
                        "h-0.5 flex-1",
                        i < step ? "bg-primary" : "bg-border",
                      )}
                    />
                  )}
                </Fragment>
              ))}
            </div>

            {/* Step 0: Select Operation */}
            {step === 0 && (
              <div className="space-y-4">
                {groupedOps.map((group) => (
                  <Card key={group.cat}>
                    <CardHeader className="pb-2.5">
                      <CardTitle className="text-sm font-semibold">
                        {group.label}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {group.ops.map((op) => {
                        const active = opId === op.id;
                        return (
                          <button
                            key={op.id}
                            type="button"
                            onClick={() => setOpId(op.id)}
                            className={cn(
                              "rounded-lg border p-3.5 text-start transition-colors",
                              active
                                ? "border-primary bg-primary/5 ring-1 ring-primary"
                                : "border-border hover:bg-muted/40",
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-foreground">
                                {op.label}
                              </span>
                              <Badge
                                variant="outline"
                                className={cn("shrink-0 text-[9px] capitalize", riskBadgeClass(op.riskLevel))}
                              >
                                {op.riskLevel}
                              </Badge>
                            </div>
                            <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                              {op.description}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-1">
                              {op.reversible ? (
                                <Badge variant="secondary" className="text-[9px]">
                                  Reversible
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[9px] text-muted-foreground">
                                  One-way
                                </Badge>
                              )}
                              {op.requiresTypedConfirm && (
                                <Badge variant="outline" className="border-amber-500/40 text-amber-600 text-[9px]">
                                  Typed confirm
                                </Badge>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Step 1: Select Cohort & CSV Paste */}
            {step === 1 && (
              <Card>
                <CardHeader className="pb-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-sm font-semibold">
                        Target Account Cohort ({selectedIds.size} selected)
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Filter by platform, phase, or effective status — or paste login numbers directly from CSV.
                      </CardDescription>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1.5"
                      onClick={() => setPasteOpen((o) => !o)}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Paste Logins (CSV)
                    </Button>
                  </div>

                  {pasteOpen && (
                    <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                      <Label className="text-xs">
                        Paste logins or account IDs (comma, space, or newline separated)
                      </Label>
                      <Textarea
                        rows={3}
                        value={pasteText}
                        onChange={(e) => setPasteText(e.target.value)}
                        placeholder="882049, 441200, 771410..."
                        className="font-mono text-xs"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] text-muted-foreground">
                          {pasteResult
                            ? `Matched ${pasteResult.matched}${
                                pasteResult.unmatched.length > 0
                                  ? ` · Unmatched: ${pasteResult.unmatched.slice(0, 5).join(", ")}`
                                  : ""
                              }`
                            : "Replaces current selection with matched accounts."}
                        </div>
                        <Button size="sm" className="h-7 text-xs" onClick={handleApplyPaste}>
                          Match &amp; Select
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[200px] flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search login, trader, phase..."
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                    <Select
                      value={platformFilter}
                      onValueChange={(v) => setPlatformFilter(v as typeof platformFilter)}
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Platforms</SelectItem>
                        <SelectItem value="MT5">MT5</SelectItem>
                        <SelectItem value="MT4">MT4</SelectItem>
                        <SelectItem value="DXTrade">DXTrade</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select
                      value={phaseFilter}
                      onValueChange={(v) => setPhaseFilter(v as typeof phaseFilter)}
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Phases</SelectItem>
                        <SelectItem value="phase-1">Phase 1</SelectItem>
                        <SelectItem value="phase-2">Phase 2</SelectItem>
                        <SelectItem value="funded">Funded</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select
                      value={statusFilter}
                      onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Statuses</SelectItem>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="blocked">Blocked</SelectItem>
                        <SelectItem value="passed">Passed</SelectItem>
                        <SelectItem value="breached">Breached</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={toggleAllFiltered}
                    >
                      {allFilteredSelected ? "Deselect Visible" : "Select All Visible"}
                    </Button>
                    {selectedIds.size > 0 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs"
                        onClick={() => setSelectedIds(new Set())}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="max-h-[420px] overflow-auto">
                    <table className="w-full text-start text-xs">
                      <thead>
                        <tr className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                          <th className="w-10 px-4 py-2.5">
                            <Checkbox
                              checked={allFilteredSelected}
                              onCheckedChange={toggleAllFiltered}
                            />
                          </th>
                          <th className="px-3 py-2.5">Login</th>
                          <th className="px-3 py-2.5">Trader</th>
                          <th className="px-3 py-2.5">Platform / Phase</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5">Open Pos</th>
                          <th className="px-4 py-2.5 text-end">Equity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y tabular-nums">
                        {filteredCandidates.map((c) => (
                          <tr key={c.id} className="hover:bg-muted/25">
                            <td className="px-4 py-2.5">
                              <Checkbox
                                checked={selectedIds.has(c.id)}
                                onCheckedChange={() =>
                                  setSelectedIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(c.id)) next.delete(c.id);
                                    else next.add(c.id);
                                    return next;
                                  })
                                }
                              />
                            </td>
                            <td className="px-3 py-2.5 font-mono font-semibold">
                              #{c.login}
                            </td>
                            <td className="px-3 py-2.5">{c.traderName}</td>
                            <td className="px-3 py-2.5">
                              <span className="font-medium">{c.platform}</span> ·{" "}
                              <span className="text-muted-foreground">{c.effectivePhase}</span>
                            </td>
                            <td className="px-3 py-2.5">
                              <Badge variant="outline" className="text-[10px] capitalize">
                                {c.effectiveStatus}
                              </Badge>
                              {c.closeOnlyActive && (
                                <Badge variant="destructive" className="ms-1 text-[9px]">
                                  RO
                                </Badge>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono">
                              {c.openPositionsCount > 0
                                ? `${c.openPositionsCount} (${c.openLotsTotal}L)`
                                : "Flat"}
                            </td>
                            <td className="px-4 py-2.5 text-end font-mono">
                              {formatCurrency(c.effectiveEquity, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Step 2: Configure & Guardrails */}
            {step === 2 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold">
                    Configure {selectedOp.label}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {selectedOp.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {opId === "extend_days" && (
                      <div className="space-y-1">
                        <Label className="text-xs">Additional Days (1–180)</Label>
                        <Input
                          type="number"
                          min={1}
                          max={180}
                          value={params.extendDays}
                          onChange={(e) =>
                            setParams((p) => ({
                              ...p,
                              extendDays: Number(e.target.value),
                            }))
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                    )}
                    {opId === "balance_adjust" && (
                      <div className="space-y-1">
                        <Label className="text-xs">
                          Adjustment Amount per Account ({currency}, negative = debit)
                        </Label>
                        <Input
                          type="number"
                          step="0.01"
                          value={params.balanceDeltaUsd}
                          onChange={(e) =>
                            setParams((p) => ({
                              ...p,
                              balanceDeltaUsd: Number(e.target.value),
                            }))
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                    )}
                    {opId === "group_swap" && (
                      <div className="space-y-1">
                        <Label className="text-xs">Target Broker Manager Group</Label>
                        <Input
                          value={params.targetServerGroup}
                          onChange={(e) =>
                            setParams((p) => ({
                              ...p,
                              targetServerGroup: e.target.value,
                            }))
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                    )}
                    {opId === "leverage_swap" && (
                      <div className="space-y-1">
                        <Label className="text-xs">Target Leverage Ratio (1:N)</Label>
                        <Select
                          value={String(params.targetLeverage)}
                          onValueChange={(v) =>
                            setParams((p) => ({ ...p, targetLeverage: Number(v) }))
                          }
                        >
                          <SelectTrigger className="h-9 font-mono text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {[10, 20, 30, 50, 100, 200].map((n) => (
                              <SelectItem key={n} value={String(n)}>
                                1:{n}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    {opId === "close_only" && (
                      <label className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                        Enable Close-Only (OFF lifts Close-Only)
                        <Switch
                          checked={params.closeOnlyTarget}
                          onCheckedChange={(v) =>
                            setParams((p) => ({ ...p, closeOnlyTarget: v }))
                          }
                        />
                      </label>
                    )}
                    {opId === "rotate_passwords" && (
                      <label className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                        Revoke active terminal sessions on rotation
                        <Switch
                          checked={params.revokeSessionsOnRotate}
                          onCheckedChange={(v) =>
                            setParams((p) => ({ ...p, revokeSessionsOnRotate: v }))
                          }
                        />
                      </label>
                    )}
                    {opId === "reset" && (
                      <label className="flex items-center justify-between rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs">
                        Override open-position safety skip
                        <Switch
                          checked={params.forceIncludeOpenPositions}
                          onCheckedChange={(v) =>
                            setParams((p) => ({
                              ...p,
                              forceIncludeOpenPositions: v,
                            }))
                          }
                        />
                      </label>
                    )}

                    <div className="space-y-1">
                      <Label className="text-xs">Execution Schedule</Label>
                      <Select
                        value={params.schedule}
                        onValueChange={(v) =>
                          setParams((p) => ({
                            ...p,
                            schedule: v as BulkOperationParams["schedule"],
                          }))
                        }
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="immediate">Execute immediately</SelectItem>
                          <SelectItem value="maintenance_window">
                            Schedule for next maintenance window
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <label className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                      Notify affected traders
                      <Switch
                        checked={params.notifyTraders}
                        onCheckedChange={(v) =>
                          setParams((p) => ({ ...p, notifyTraders: v }))
                        }
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Mandatory Audit Reason (min 5 characters)
                    </Label>
                    <Textarea
                      rows={3}
                      value={params.reason}
                      onChange={(e) =>
                        setParams((p) => ({ ...p, reason: e.target.value }))
                      }
                      placeholder="Explain ticket ID, broker incident, or compliance directive..."
                    />
                  </div>

                  {!paramCheck.valid && (
                    <div className="space-y-0.5 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
                      {paramCheck.errors.map((err) => (
                        <p key={err}>&bull; {err}</p>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Step 3: Dry-Run Blast Radius & Execute */}
            {step === 3 && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Card>
                    <CardContent className="pt-4">
                      <div className="text-xs text-muted-foreground">Executable Targets</div>
                      <div className="mt-1 font-mono text-xl font-bold">
                        {dryRun.executableCount} / {dryRun.totalSelected}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {dryRun.warningCount} warning · {dryRun.skippedCount} skipped
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-4">
                      <div className="text-xs text-muted-foreground">Funded Accounts Hit</div>
                      <div className="mt-1 font-mono text-xl font-bold">
                        {dryRun.fundedCount}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Live-payout cohort exposure
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-4">
                      <div className="text-xs text-muted-foreground">Open Positions Affected</div>
                      <div className="mt-1 font-mono text-xl font-bold">
                        {dryRun.openPositionsAffected}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Across executable logins
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-4">
                      <div className="text-xs text-muted-foreground">
                        {opId === "balance_adjust" ? "Total Financial Delta" : "Equity Impacted"}
                      </div>
                      <div className="mt-1 font-mono text-xl font-bold">
                        {opId === "balance_adjust"
                          ? `${dryRun.totalFinancialDeltaUsd >= 0 ? "+" : ""}${formatCurrency(dryRun.totalFinancialDeltaUsd, currency)}`
                          : formatCurrency(dryRun.totalEquityImpactedUsd, currency)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Schedule: {params.schedule.replace("_", " ")}
                      </div>
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">
                      Per-Account Pre-Flight Dry-Run Verdicts
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Audit reason: <strong className="text-foreground">{params.reason}</strong>
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="max-h-[340px] overflow-auto">
                      <table className="w-full text-start text-xs">
                        <thead>
                          <tr className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                            <th className="px-4 py-2">Login</th>
                            <th className="px-3 py-2">Trader</th>
                            <th className="px-3 py-2">Phase / Status</th>
                            <th className="px-3 py-2">Verdict</th>
                            <th className="px-4 py-2">Pre-Flight Note</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {dryRun.verdicts.map((v) => (
                            <tr key={v.accountId} className="hover:bg-muted/25">
                              <td className="px-4 py-2 font-mono font-semibold">
                                #{v.login}
                              </td>
                              <td className="px-3 py-2">{v.traderName}</td>
                              <td className="px-3 py-2">
                                {v.phase} · <span className="capitalize">{v.effectiveStatus}</span>
                              </td>
                              <td className="px-3 py-2">
                                <StatusBadge
                                  tone={
                                    v.eligibility === "eligible"
                                      ? "success"
                                      : v.eligibility === "warning"
                                        ? "warning"
                                        : "muted"
                                  }
                                >
                                  {v.eligibility}
                                </StatusBadge>
                              </td>
                              <td className="px-4 py-2 text-muted-foreground">{v.note}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Wizard Footer Navigation */}
            <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-3">
              <Button
                size="sm"
                variant="ghost"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="gap-1.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </Button>
              {step < 3 ? (
                <Button
                  size="sm"
                  disabled={
                    (step === 1 && selectedIds.size === 0) ||
                    (step === 2 && !paramCheck.valid)
                  }
                  onClick={() => setStep((s) => Math.min(3, s + 1))}
                  className="gap-1.5"
                >
                  Next <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant={selectedOp.riskLevel === "critical" ? "destructive" : "default"}
                  disabled={!canWrite || dryRun.executableCount === 0}
                  onClick={() => {
                    setTypedConfirm("");
                    setExecuteOpen(true);
                  }}
                  className="gap-1.5"
                >
                  <Play className="h-3.5 w-3.5" />
                  Execute on {dryRun.executableCount} Account(s)
                </Button>
              )}
            </div>
          </TabsContent>

          {/* TAB 2: Run History & Rollback */}
          <TabsContent value="history" className="space-y-3">
            {runs.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-xs text-muted-foreground">
                  No bulk operations executed yet in this session.
                </CardContent>
              </Card>
            ) : (
              runs.map((run) => {
                const expanded = expandedRunId === run.id;
                return (
                  <Card key={run.id}>
                    <CardContent className="space-y-3 pt-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold">{run.id}</span>
                            <span className="text-sm font-semibold">{run.opLabel}</span>
                            <StatusBadge
                              tone={
                                run.status === "rolled_back"
                                  ? "muted"
                                  : run.status === "partial"
                                    ? "warning"
                                    : run.status === "scheduled"
                                      ? "info"
                                      : "success"
                              }
                            >
                              {run.status.replace("_", " ")}
                            </StatusBadge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {run.succeededCount} succeeded · {run.skippedCount} skipped ·{" "}
                            {run.failedCount} failed · by {run.actor} ·{" "}
                            {new Date(run.executedAt).toLocaleString()}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Reason: <span className="text-foreground">{run.reason}</span>
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] gap-1"
                            disabled={!canExport}
                            onClick={() => handleExportRunCsv(run)}
                          >
                            <Download className="h-3 w-3" /> CSV
                          </Button>
                          {run.reversible && !run.rolledBackAt && canWrite && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] gap-1 text-rose-600"
                              onClick={() => {
                                setRollbackRun(run);
                                setRollbackReason("");
                                setRollbackError(null);
                              }}
                            >
                              <RotateCcw className="h-3 w-3" /> Rollback
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-[11px] gap-1"
                            onClick={() =>
                              setExpandedRunId(expanded ? null : run.id)
                            }
                          >
                            Details
                            {expanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                          </Button>
                        </div>
                      </div>

                      {expanded && (
                        <div className="max-h-[260px] overflow-auto rounded-md border">
                          <table className="w-full text-start text-xs">
                            <thead>
                              <tr className="border-b bg-muted/40 text-[10px] uppercase text-muted-foreground">
                                <th className="px-3 py-1.5">Login</th>
                                <th className="px-3 py-1.5">Trader</th>
                                <th className="px-3 py-1.5">Outcome</th>
                                <th className="px-3 py-1.5">Detail</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {run.items.map((item) => (
                                <tr key={`${run.id}-${item.accountId}`}>
                                  <td className="px-3 py-1.5 font-mono">#{item.login}</td>
                                  <td className="px-3 py-1.5">{item.traderName}</td>
                                  <td className="px-3 py-1.5">
                                    <span className="inline-flex items-center gap-1 capitalize">
                                      {item.outcome === "succeeded" ? (
                                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                      ) : item.outcome === "failed" ? (
                                        <XCircle className="h-3 w-3 text-rose-600" />
                                      ) : (
                                        <AlertTriangle className="h-3 w-3 text-amber-600" />
                                      )}
                                      {item.outcome}
                                    </span>
                                  </td>
                                  <td className="px-3 py-1.5 text-muted-foreground">
                                    {item.detail}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Execute Confirmation Dialog (with optional typed confirmation phrase) */}
      <Dialog open={executeOpen} onOpenChange={setExecuteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Confirm {selectedOp.label} ({dryRun.executableCount})
            </DialogTitle>
            <DialogDescription>
              {params.schedule === "maintenance_window"
                ? "Stages these accounts for the next maintenance window."
                : "Executes real state changes across all eligible/warning accounts immediately."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="rounded-md border bg-muted/30 p-3 space-y-1">
              <div>
                <strong>Executable:</strong> {dryRun.executableCount} account(s) (
                {dryRun.skippedCount} skipped)
              </div>
              <div>
                <strong>Funded affected:</strong> {dryRun.fundedCount} ·{" "}
                <strong>Open positions:</strong> {dryRun.openPositionsAffected}
              </div>
              <div>
                <strong>Reason:</strong> {params.reason}
              </div>
            </div>
            {dryRun.requiresTypedConfirm && (
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Type <code className="font-mono font-bold">{dryRun.expectedConfirmPhrase}</code> to confirm
                </Label>
                <Input
                  value={typedConfirm}
                  onChange={(e) => setTypedConfirm(e.target.value)}
                  placeholder={dryRun.expectedConfirmPhrase}
                  className="font-mono text-xs"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExecuteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={selectedOp.riskLevel === "critical" ? "destructive" : "default"}
              disabled={!confirmPhraseValid}
              onClick={handleConfirmExecute}
            >
              Execute Batch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rollback Run Dialog */}
      <Dialog
        open={rollbackRun !== null}
        onOpenChange={(o) => !o && setRollbackRun(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Rollback {rollbackRun?.id}?</DialogTitle>
            <DialogDescription>
              Reverses {rollbackRun?.opLabel} across{" "}
              {rollbackRun?.succeededCount ?? 0} succeeded account(s).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Rollback Audit Reason (min 5 chars)</Label>
            <Textarea
              rows={2}
              value={rollbackReason}
              onChange={(e) => {
                setRollbackReason(e.target.value);
                if (rollbackError) setRollbackError(null);
              }}
              placeholder="e.g. Executed against wrong cohort filter"
            />
            {rollbackError && (
              <p className="text-[11px] text-destructive">{rollbackError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRollbackRun(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmRollback}>
              Confirm Rollback
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
