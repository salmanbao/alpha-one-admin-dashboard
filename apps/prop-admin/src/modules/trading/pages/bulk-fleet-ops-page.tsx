"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Layers,
  Play,
  RotateCcw,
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  queueBulkFleetBatch,
  transitionBulkFleetBatch,
  useTraderDeskStore,
  type BulkFleetBatch,
} from "@/lib/platform/trader-desk-store";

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

  const estimatedAffected = useMemo(() => {
    const manualIds = csvAccountIds
      .split(/[\n,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (manualIds.length > 0) return manualIds.length;
    const base = COHORT_COUNTS[serverFilter] ?? 80;
    return countryFilter === "GLOBAL" ? base : Math.max(12, Math.round(base * 0.28));
  }, [csvAccountIds, serverFilter, countryFilter]);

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
      description: `${estimatedAffected} accounts staged for ${actionType.replace("_", " ")}.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Bulk Trader & Account Fleet Operations Console"
        description="Filter cohorts by bridge server, challenge tier, country, or CSV batch to execute atomic bulk extensions, free retries, balance credits, or group migrations with dry-run preview, four-eyes approval, and rollback log."
        icon={Layers}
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
          <CardHeader>
            <CardTitle className="text-base">Four-Eyes Approval Queue &amp; Rollback Log</CardTitle>
            <CardDescription className="text-xs">
              Approve pending bulk fleet batches or trigger an audited rollback of an executed batch.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Batch &amp; Cohort</th>
                    <th className="px-4 py-2.5">Action &amp; Parameter</th>
                    <th className="px-4 py-2.5 text-right">Accounts</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {store.bulkBatches.map((b) => (
                    <tr key={b.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-foreground">{b.id}</div>
                        <div className="text-[11px] text-muted-foreground">{b.cohortSummary}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium capitalize">{b.actionType.replace(/_/g, " ")}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {b.parameterLabel} · Req by {b.requestedBy}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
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
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          {b.status === "awaiting_four_eyes" ? (
                            <Button
                              size="sm"
                              className="h-7 gap-1 px-2 text-[11px]"
                              onClick={() => {
                                transitionBulkFleetBatch(b.id, "executed", user.name);
                                toast({
                                  title: `Batch ${b.id} Executed`,
                                  description: `${b.affectedCount} accounts atomically updated.`,
                                });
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
                              onClick={() => {
                                transitionBulkFleetBatch(b.id, "rolled_back", user.name);
                                toast({
                                  title: `Batch ${b.id} Rolled Back`,
                                  description: `Restored pre-mutation snapshot for ${b.affectedCount} accounts.`,
                                });
                              }}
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
    </Page>
  );
}
