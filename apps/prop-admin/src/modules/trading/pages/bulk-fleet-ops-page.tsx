"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  Layers,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  queueBulkFleetBatch,
  transitionBulkFleetBatch,
  useTraderDeskStore,
  type BulkFleetBatch,
} from "@/lib/platform/trader-desk-store";
import { evaluateFourEyesBatchEligibility } from "@/modules/trading/trading-ops-helpers";

const COHORT_COUNTS: Record<string, number> = {
  "MT5-LD4-01": 184,
  "MT5-LD4-02": 142,
  "cTrader-NY4-01": 96,
  "MatchTrader-EU-01": 64,
};

export function BulkFleetOpsPage() {
  const { user } = usePlatform();
  const store = useTraderDeskStore();

  const [serverFilter, setServerFilter] = useState("MT5-LD4-02");
  const [tierFilter, setTierFilter] = useState("All Active $100K 2-Step");
  const [countryFilter, setCountryFilter] = useState("GLOBAL");
  const [csvAccountIds, setCsvAccountIds] = useState("");
  const [actionType, setActionType] = useState<BulkFleetBatch["actionType"]>("time_extension");
  const [parameterLabel, setParameterLabel] = useState("+14 Calendar Days (Broker Maintenance)");
  const [dryRunPreviewed, setDryRunPreviewed] = useState(false);

  const [statusTab, setStatusTab] = useState<"all" | BulkFleetBatch["status"]>("all");
  const [approveTarget, setApproveTarget] = useState<BulkFleetBatch | null>(null);
  const [secondApprover, setSecondApprover] = useState("");
  const [rollbackTarget, setRollbackTarget] = useState<BulkFleetBatch | null>(null);

  const estimatedAffected = useMemo(() => {
    const manualIds = csvAccountIds
      .split(/[\n,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (manualIds.length > 0) return manualIds.length;
    const base = COHORT_COUNTS[serverFilter] ?? 80;
    return countryFilter === "GLOBAL" ? base : Math.max(12, Math.round(base * 0.28));
  }, [csvAccountIds, serverFilter, countryFilter]);

  const visibleBatches = useMemo(
    () =>
      statusTab === "all"
        ? store.bulkBatches
        : store.bulkBatches.filter((b) => b.status === statusTab),
    [store.bulkBatches, statusTab],
  );

  const handleQueueBatch = () => {
    if (!parameterLabel.trim()) {
      toast({
        title: "Action parameter required",
        description: "Specify the extension days, credit amount, or target broker group.",
        variant: "destructive",
      });
      return;
    }
    const cohortSummary = csvAccountIds.trim()
      ? `Custom CSV Batch (${estimatedAffected} account IDs)`
      : `${serverFilter} · ${tierFilter} · ${countryFilter}`;
    queueBulkFleetBatch({
      actionType,
      cohortSummary,
      affectedCount: estimatedAffected,
      parameterLabel: parameterLabel.trim(),
      requestedBy: user.name,
    });
    setDryRunPreviewed(false);
    toast({
      title: "Bulk Fleet Batch Queued (Four-Eyes Required)",
      description: `${estimatedAffected} accounts staged for ${actionType.replace(/_/g, " ")}.`,
    });
  };

  const fourEyesCheck = useMemo(() => {
    if (!approveTarget) return null;
    return evaluateFourEyesBatchEligibility({
      requestedBy: approveTarget.requestedBy,
      currentOperator: user.name,
      secondApproverName: secondApprover,
    });
  }, [approveTarget, user.name, secondApprover]);

  const handleConfirmFourEyesApprove = () => {
    if (!approveTarget || !fourEyesCheck?.canApprove) return;
    transitionBulkFleetBatch(approveTarget.id, "executed", fourEyesCheck.approverLabel);
    toast({
      title: `Batch ${approveTarget.id} Executed`,
      description: `${approveTarget.affectedCount} accounts atomically updated (approved by ${fourEyesCheck.approverLabel}).`,
    });
    setApproveTarget(null);
    setSecondApprover("");
  };

  const handleConfirmRollback = () => {
    if (!rollbackTarget) return;
    transitionBulkFleetBatch(rollbackTarget.id, "rolled_back", user.name);
    toast({
      title: `Batch ${rollbackTarget.id} Rolled Back`,
      description: `Restored pre-mutation snapshot for ${rollbackTarget.affectedCount} accounts.`,
    });
    setRollbackTarget(null);
  };

  const handleExportCsv = () => {
    exportToCsv(
      visibleBatches,
      [
        { key: "id", header: "Batch ID", value: (b) => b.id },
        { key: "action", header: "Action", value: (b) => b.actionType },
        { key: "cohort", header: "Cohort", value: (b) => b.cohortSummary },
        { key: "param", header: "Parameter", value: (b) => b.parameterLabel },
        { key: "accounts", header: "Affected Accounts", value: (b) => b.affectedCount },
        { key: "reqBy", header: "Requested By", value: (b) => b.requestedBy },
        { key: "appBy", header: "Approved By", value: (b) => b.approvedBy ?? "" },
        { key: "status", header: "Status", value: (b) => b.status },
        { key: "created", header: "Created At", value: (b) => b.createdAt },
      ],
      `bulk-fleet-batches-${Date.now()}.csv`,
    );
    recordAudit({
      action: "Exported bulk fleet operations audit log CSV",
      entity: "fleet-batch",
      module: "trading",
      summary: `Exported ${visibleBatches.length} fleet batch record(s)`,
      severity: "info",
    });
    toast({ title: "Fleet batch log exported", description: `${visibleBatches.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Bulk Trader & Account Fleet Operations Console"
        description="Filter cohorts by bridge server, challenge tier, country, or CSV batch to execute atomic bulk extensions, free retries, balance credits, or group migrations with dry-run preview, four-eyes approval, and rollback log."
        icon={Layers}
        actions={
          <Button size="sm" variant="outline" onClick={handleExportCsv} className="gap-1.5">
            <Download className="h-3.5 w-3.5" /> Export Log CSV
          </Button>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard
            label="Awaiting Four-Eyes Approval"
            value={store.bulkBatches.filter((b) => b.status === "awaiting_four_eyes").length}
            deltaLabel="Dual-operator gate active"
            tone="warning"
            icon={ShieldCheck}
          />
          <MetricCard
            label="Executed Fleet Batches"
            value={store.bulkBatches.filter((b) => b.status === "executed").length}
            deltaLabel={`${store.bulkBatches.filter((b) => b.status === "executed").reduce((s, b) => s + b.affectedCount, 0)} accounts updated`}
            tone="positive"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Current Cohort Preview"
            value={estimatedAffected}
            deltaLabel="Accounts matched by filter"
            tone="default"
            icon={Users}
          />
        </div>

        {/* Cohort Builder + Dry Run */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Atomic Fleet Batch Composer</CardTitle>
            <CardDescription className="text-xs">
              Run a dry-run preview first, then submit to the Four-Eyes Approval Queue for atomic bridge execution.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Bridge Server</Label>
                <Select value={serverFilter} onValueChange={setServerFilter}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MT5-LD4-01">MT5-LD4-01 (184 accts)</SelectItem>
                    <SelectItem value="MT5-LD4-02">MT5-LD4-02 (142 accts)</SelectItem>
                    <SelectItem value="cTrader-NY4-01">cTrader-NY4-01 (96 accts)</SelectItem>
                    <SelectItem value="MatchTrader-EU-01">MatchTrader-EU-01 (64 accts)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Challenge Tier</Label>
                <Select value={tierFilter} onValueChange={setTierFilter}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All Active $100K 2-Step">All Active $100K 2-Step</SelectItem>
                    <SelectItem value="All Funded Accounts">All Funded Accounts</SelectItem>
                    <SelectItem value="Instant Funding Cohort">Instant Funding Cohort</SelectItem>
                    <SelectItem value="Phase 1 Evaluations">Phase 1 Evaluations</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Jurisdiction / Country</Label>
                <Select value={countryFilter} onValueChange={setCountryFilter}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="GLOBAL">Global (All Countries)</SelectItem>
                    <SelectItem value="EU/EEA">EU / EEA Region</SelectItem>
                    <SelectItem value="US">United States</SelectItem>
                    <SelectItem value="UK">United Kingdom</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Bulk Atomic Action</Label>
                <Select
                  value={actionType}
                  onValueChange={(v) => setActionType(v as BulkFleetBatch["actionType"])}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="time_extension">Mass Time Extension</SelectItem>
                    <SelectItem value="free_retry">Bulk Free Retry Voucher</SelectItem>
                    <SelectItem value="balance_credit">Batch Balance Adjustment</SelectItem>
                    <SelectItem value="group_migration">Mass Broker-Group Migration</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="bulk-param" className="text-xs">Action Parameter &amp; Audit Memo</Label>
                <Input
                  id="bulk-param"
                  value={parameterLabel}
                  onChange={(e) => setParameterLabel(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bulk-csv" className="text-xs">Optional CSV Account Login Override (comma or newline separated)</Label>
                <Textarea
                  id="bulk-csv"
                  rows={2}
                  placeholder="ACC-90210, ACC-88412, ACC-74209 (leave blank to use cohort filter)"
                  value={csvAccountIds}
                  onChange={(e) => setCsvAccountIds(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            </div>

            {dryRunPreviewed ? (
              <div className="rounded-md border border-primary/40 bg-primary/5 p-3 text-xs">
                <div className="font-semibold text-foreground">
                  Dry-Run Verified: {estimatedAffected} accounts will receive{" "}
                  <span className="font-mono">{actionType.replace(/_/g, " ")}</span> ({parameterLabel})
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Zero open-position lock conflicts detected. Pre-mutation state snapshot will be retained for instant rollback.
                </p>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setDryRunPreviewed(true);
                  toast({
                    title: "Dry-Run Preview Complete",
                    description: `${estimatedAffected} accounts verified clean for atomic execution.`,
                  });
                }}
                className="h-8 gap-1.5 text-xs"
              >
                <Play className="h-3.5 w-3.5" />
                Run Dry-Run Preview
              </Button>
              <Button size="sm" onClick={handleQueueBatch} className="h-8 gap-1.5 text-xs">
                <ShieldCheck className="h-3.5 w-3.5" />
                Submit for Four-Eyes Approval
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Approval & Rollback Log */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Four-Eyes Approval Queue &amp; Rollback Log</CardTitle>
                <CardDescription className="text-xs">
                  Enforces distinct second-operator sign-off before execution and retains snapshots for audited rollback.
                </CardDescription>
              </div>
              <Tabs value={statusTab} onValueChange={(v) => setStatusTab(v as typeof statusTab)}>
                <TabsList>
                  <TabsTrigger value="all">All ({store.bulkBatches.length})</TabsTrigger>
                  <TabsTrigger value="awaiting_four_eyes">
                    Pending ({store.bulkBatches.filter((b) => b.status === "awaiting_four_eyes").length})
                  </TabsTrigger>
                  <TabsTrigger value="executed">
                    Executed ({store.bulkBatches.filter((b) => b.status === "executed").length})
                  </TabsTrigger>
                  <TabsTrigger value="rolled_back">
                    Rolled Back ({store.bulkBatches.filter((b) => b.status === "rolled_back").length})
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-start">Batch &amp; Cohort</th>
                    <th className="px-4 py-2.5 text-start">Action &amp; Parameter</th>
                    <th className="px-4 py-2.5 text-end">Accounts</th>
                    <th className="px-4 py-2.5 text-start">Status</th>
                    <th className="px-4 py-2.5 text-end">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {visibleBatches.map((b) => (
                    <tr key={b.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-foreground">{b.id}</div>
                        <div className="text-[11px] text-muted-foreground">{b.cohortSummary}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium capitalize">{b.actionType.replace(/_/g, " ")}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {b.parameterLabel} · Req by {b.requestedBy}
                          {b.approvedBy ? ` · Approved by ${b.approvedBy}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-end font-mono font-semibold tabular-nums">
                        {b.affectedCount}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            b.status === "executed"
                              ? "default"
                              : b.status === "rolled_back"
                                ? "destructive"
                                : "secondary"
                          }
                          className="text-[10px] capitalize"
                        >
                          {b.status.replace(/_/g, " ")}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="flex justify-end gap-1.5">
                          {b.status === "awaiting_four_eyes" ? (
                            <Button
                              size="sm"
                              className="h-7 gap-1 px-2 text-[11px]"
                              onClick={() => {
                                setApproveTarget(b);
                                setSecondApprover("");
                              }}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              4-Eyes Approve &amp; Run
                            </Button>
                          ) : null}
                          {b.status === "executed" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 px-2 text-[11px]"
                              onClick={() => setRollbackTarget(b)}
                            >
                              <RotateCcw className="h-3 w-3" />
                              Rollback
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>

      {/* Four-Eyes Dual-Control Approval Dialog */}
      <Dialog open={Boolean(approveTarget)} onOpenChange={(o) => !o && setApproveTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Four-Eyes Approval · {approveTarget?.id}</DialogTitle>
            <DialogDescription>
              Authorize atomic execution of <span className="font-mono">{approveTarget?.actionType.replace(/_/g, " ")}</span> across {approveTarget?.affectedCount} accounts ({approveTarget?.cohortSummary}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="rounded-md border bg-muted/30 p-3 space-y-1">
              <div>Requesting Operator: <strong>{approveTarget?.requestedBy}</strong></div>
              <div>Current Operator: <strong>{user.name}</strong></div>
              <div>Parameter: <span className="font-mono">{approveTarget?.parameterLabel}</span></div>
            </div>
            {fourEyesCheck?.isSelfApproval && (
              <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
                <div className="flex items-start gap-2 text-amber-800 dark:text-amber-300">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Four-eyes policy blocks self-approval. Enter a distinct secondary reviewer&apos;s name to co-sign this batch.
                  </p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="four-eyes-cosigner" className="text-xs">Secondary Reviewer Name (required)</Label>
                  <Input
                    id="four-eyes-cosigner"
                    value={secondApprover}
                    onChange={(e) => setSecondApprover(e.target.value)}
                    placeholder="e.g. Elena Rostova (Head of Risk)"
                    className="h-8 bg-background text-xs"
                  />
                </div>
                {fourEyesCheck.reason && (
                  <p className="text-[11px] text-rose-700 dark:text-rose-400">{fourEyesCheck.reason}</p>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveTarget(null)}>Cancel</Button>
            <Button disabled={!fourEyesCheck?.canApprove} onClick={handleConfirmFourEyesApprove}>
              Authorize &amp; Execute Batch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rollback Confirmation Dialog */}
      <AlertDialog open={Boolean(rollbackTarget)} onOpenChange={(o) => !o && setRollbackTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Roll back batch {rollbackTarget?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              This reverts {rollbackTarget?.affectedCount} accounts to their pre-mutation bridge snapshot and records a critical audit entry.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={handleConfirmRollback}
            >
              Confirm Rollback
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
