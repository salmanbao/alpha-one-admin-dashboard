"use client";

import { useMemo, useState } from "react";
import {
  ArchiveX,
  Bell,
  CalendarPlus,
  Clock,
  Download,
  ShieldAlert,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";
import { evaluateInactivityStage } from "@/lib/platform/trader-desk-logic";
import {
  actOnInactivityAccount,
  useTraderDeskStore,
  type InactivityAccountRecord,
} from "@/lib/platform/trader-desk-store";
import { blockAccount, extendAccount } from "@/modules/trading/account-state-store";

export function InactivitySweeperPage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();
  const [stageTab, setStageTab] = useState<"all" | "breach_ready" | "warning" | "grace" | "archived">("all");
  const [search, setSearch] = useState("");
  const [graceTarget, setGraceTarget] = useState<InactivityAccountRecord | null>(null);
  const [graceReason, setGraceReason] = useState("Verified medical / holiday travel exemption");
  const [sweepTarget, setSweepTarget] = useState<InactivityAccountRecord | null>(null);
  const [bulkSweepOpen, setBulkSweepOpen] = useState(false);

  const breachEligibleItems = useMemo(
    () =>
      store.inactivityQueue.filter(
        (a) =>
          a.status !== "breached_archived" &&
          evaluateInactivityStage(a.daysSinceLastTrade, a.graceExtensionDays).breachEligible,
      ),
    [store.inactivityQueue],
  );

  const breachReadyCount = breachEligibleItems.length;
  const warningZoneCount = store.inactivityQueue.filter(
    (a) => a.status !== "breached_archived" && a.daysSinceLastTrade >= 21 && a.daysSinceLastTrade < 30,
  ).length;
  const graceActiveCount = store.inactivityQueue.filter((a) => a.status === "grace_active").length;
  const archivedCount = store.inactivityQueue.filter((a) => a.status === "breached_archived").length;

  const visibleQueue = useMemo(() => {
    return store.inactivityQueue.filter((item) => {
      const stage = evaluateInactivityStage(item.daysSinceLastTrade, item.graceExtensionDays);
      if (stageTab === "breach_ready" && !(item.status !== "breached_archived" && stage.breachEligible)) {
        return false;
      }
      if (
        stageTab === "warning" &&
        !(item.status !== "breached_archived" && item.daysSinceLastTrade >= 21 && item.daysSinceLastTrade < 30)
      ) {
        return false;
      }
      if (stageTab === "grace" && item.status !== "grace_active") return false;
      if (stageTab === "archived" && item.status !== "breached_archived") return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.traderName.toLowerCase().includes(q) ||
          item.accountId.toLowerCase().includes(q) ||
          item.programName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [store.inactivityQueue, stageTab, search]);

  const handleConfirmSingleSweep = () => {
    if (!sweepTarget) return;
    actOnInactivityAccount(sweepTarget.id, "breach_archive");
    blockAccount(sweepTarget.accountId, sweepTarget.accountId, "30-day inactivity dormancy archive");
    toast({
      title: `Dormancy Breach Executed (${sweepTarget.accountId})`,
      description: "Account archived on trading bridge and synced to Accounts ledger.",
    });
    setSweepTarget(null);
  };

  const handleBulkSweep = () => {
    const count = breachEligibleItems.length;
    for (const item of breachEligibleItems) {
      actOnInactivityAccount(item.id, "breach_archive");
      blockAccount(item.accountId, item.accountId, "Bulk 30-day inactivity dormancy sweep");
    }
    recordAudit({
      action: "Executed bulk 30-day inactivity dormancy sweep",
      entity: "account",
      module: "trading",
      summary: `Archived ${count} dormant account(s) exceeding 30-day inactivity threshold`,
      severity: "warning",
    });
    toast({
      title: `Swept ${count} dormant account(s)`,
      description: "All Day 30+ accounts have been archived on the bridge and logged.",
    });
    setBulkSweepOpen(false);
  };

  const handleExportCsv = () => {
    exportToCsv(
      visibleQueue,
      [
        { key: "account", header: "Account ID", value: (a) => a.accountId },
        { key: "trader", header: "Trader", value: (a) => a.traderName },
        { key: "email", header: "Email", value: (a) => a.traderEmail },
        { key: "program", header: "Program", value: (a) => a.programName },
        { key: "size", header: "Size ($)", value: (a) => a.accountSizeUsd },
        { key: "lastTrade", header: "Last Trade Date", value: (a) => a.lastTradeDate },
        { key: "idleDays", header: "Idle Days", value: (a) => a.daysSinceLastTrade },
        { key: "grace", header: "Grace Days", value: (a) => a.graceExtensionDays },
        { key: "warnings", header: "Warnings Sent", value: (a) => a.warningSentCount },
        { key: "status", header: "Status", value: (a) => a.status },
      ],
      `inactivity-sweeper-${Date.now()}.csv`,
    );
    recordAudit({
      action: "Exported inactivity sweeper queue CSV",
      entity: "account",
      module: "trading",
      summary: `Exported ${visibleQueue.length} dormancy-tracked account(s)`,
      severity: "info",
    });
    toast({ title: "Sweeper queue exported", description: `${visibleQueue.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="30-Day Inactivity & Dormancy Sweeper Queue"
        description="Automated Day 21/27/29 warning triggers, Day 30 dormancy breach & bridge archival execution, and audited 7-day medical/holiday grace extensions."
        icon={Clock}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCsv} className="gap-1.5">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            {breachReadyCount > 0 && (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setBulkSweepOpen(true)}
                className="gap-1.5"
              >
                <ArchiveX className="h-3.5 w-3.5" /> Sweep All Day 30+ ({breachReadyCount})
              </Button>
            )}
          </div>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Day 30+ Breach Ready"
            value={breachReadyCount}
            deltaLabel="Eligible for dormancy archive"
            tone={breachReadyCount > 0 ? "negative" : "positive"}
            icon={ShieldAlert}
          />
          <MetricCard
            label="Day 21–29 Warning Zone"
            value={warningZoneCount}
            deltaLabel="Auto email/push reminders"
            tone="warning"
            icon={Bell}
          />
          <MetricCard
            label="Audited Grace Extensions"
            value={graceActiveCount}
            deltaLabel="+7 day medical / travel holds"
            tone="positive"
            icon={CalendarPlus}
          />
          <MetricCard
            label="Archived Dormant"
            value={archivedCount}
            deltaLabel="Read-only bridge archival"
            tone="default"
            icon={ArchiveX}
          />
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Inactivity &amp; Dormancy Pipeline</CardTitle>
                <CardDescription className="text-xs">
                  Tracks days elapsed since last filled trade. Grant audited 7-day exemptions or sweep Day 30+ dormant accounts cleanly.
                </CardDescription>
              </div>
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search trader, account, program…"
                className="h-8 w-56 text-xs"
              />
            </div>
            <div className="pt-2">
              <Tabs value={stageTab} onValueChange={(v) => setStageTab(v as typeof stageTab)}>
                <TabsList>
                  <TabsTrigger value="all">All ({store.inactivityQueue.length})</TabsTrigger>
                  <TabsTrigger value="breach_ready">Breach Ready ({breachReadyCount})</TabsTrigger>
                  <TabsTrigger value="warning">Warning Zone ({warningZoneCount})</TabsTrigger>
                  <TabsTrigger value="grace">Grace Active ({graceActiveCount})</TabsTrigger>
                  <TabsTrigger value="archived">Archived ({archivedCount})</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-start">Trader &amp; Account</th>
                    <th className="px-4 py-2.5 text-start">Program &amp; Size</th>
                    <th className="px-4 py-2.5 text-end">Idle Days</th>
                    <th className="px-4 py-2.5 text-start">Sweeper Stage</th>
                    <th className="px-4 py-2.5 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {visibleQueue.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                        No accounts match the selected sweeper stage filter.
                      </td>
                    </tr>
                  ) : (
                    visibleQueue.map((item) => {
                      const evalStage = evaluateInactivityStage(
                        item.daysSinceLastTrade,
                        item.graceExtensionDays,
                      );
                      const archived = item.status === "breached_archived";
                      return (
                        <tr key={item.id} className="hover:bg-muted/20">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-foreground">{item.traderName}</div>
                            <div className="font-mono text-[10.5px] text-muted-foreground">
                              {item.accountId} · Last trade {item.lastTradeDate} · {item.warningSentCount} warning(s)
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium">{item.programName}</div>
                            <div className="font-mono text-[10.5px] text-muted-foreground">
                              {formatCurrency(item.accountSizeUsd, tenant.currency)}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-end font-mono tabular-nums">
                            <div className={evalStage.breachEligible ? "font-bold text-rose-600" : "font-semibold"}>
                              Day {item.daysSinceLastTrade}
                            </div>
                            <div className="text-[10.5px] text-muted-foreground">
                              {item.graceExtensionDays > 0
                                ? `+${item.graceExtensionDays}d grace`
                                : `${evalStage.daysRemaining}d left`}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {archived ? (
                              <Badge variant="destructive" className="text-[10px]">
                                Breached &amp; Archived
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className={
                                  evalStage.breachEligible
                                    ? "border-rose-500/40 text-rose-700 dark:text-rose-400 text-[10px]"
                                    : evalStage.stage === "grace_extended"
                                      ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400 text-[10px]"
                                      : "border-amber-500/40 text-amber-700 dark:text-amber-400 text-[10px]"
                                }
                              >
                                {evalStage.stage.replace(/_/g, " ").toUpperCase()}
                              </Badge>
                            )}
                            {item.graceReason ? (
                              <div className="mt-1 text-[10.5px] text-muted-foreground">{item.graceReason}</div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 text-end">
                            {!archived ? (
                              <div className="flex flex-wrap justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-[11px]"
                                  onClick={() => {
                                    actOnInactivityAccount(item.id, "send_warning");
                                    toast({
                                      title: `Inactivity Warning Sent (${item.traderName})`,
                                      description: `Reminder dispatched to ${item.traderEmail}.`,
                                    });
                                  }}
                                >
                                  <Bell className="h-3 w-3" />
                                  Send Warning
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  className="h-7 gap-1 px-2 text-[11px]"
                                  onClick={() => setGraceTarget(item)}
                                >
                                  <CalendarPlus className="h-3 w-3" />
                                  +7d Grace
                                </Button>
                                {evalStage.breachEligible ? (
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    className="h-7 gap-1 px-2 text-[11px]"
                                    onClick={() => setSweepTarget(item)}
                                  >
                                    <ArchiveX className="h-3 w-3" />
                                    Sweep Breach
                                  </Button>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">Archived</span>
                            )}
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

        {/* Single Sweep Confirmation */}
        <AlertDialog open={Boolean(sweepTarget)} onOpenChange={(o) => !o && setSweepTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Archive dormant account {sweepTarget?.accountId}?</AlertDialogTitle>
              <AlertDialogDescription>
                {sweepTarget?.traderName} has been inactive for {sweepTarget?.daysSinceLastTrade} days. Executing the dormancy breach places the account into read-only archive on the trading bridge.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-rose-600 text-white hover:bg-rose-700"
                onClick={handleConfirmSingleSweep}
              >
                Confirm Dormancy Breach
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Bulk Sweep Confirmation */}
        <AlertDialog open={bulkSweepOpen} onOpenChange={setBulkSweepOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Sweep {breachReadyCount} Day 30+ dormant account(s)?</AlertDialogTitle>
              <AlertDialogDescription>
                All breach-eligible accounts without an active grace hold will be archived on the bridge and recorded in the global audit log.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-rose-600 text-white hover:bg-rose-700"
                onClick={handleBulkSweep}
              >
                Execute Bulk Sweep ({breachReadyCount})
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Dialog open={Boolean(graceTarget)} onOpenChange={(o) => !o && setGraceTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Grant 7-Day Audited Grace Extension · {graceTarget?.accountId}</DialogTitle>
              <DialogDescription>
                Extends the 30-day inactivity threshold by +7 days for {graceTarget?.traderName} with audit log attribution.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 text-xs">
              <Label htmlFor="grace-reason" className="text-xs">Exemption Reason</Label>
              <Input
                id="grace-reason"
                value={graceReason}
                onChange={(e) => setGraceReason(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setGraceTarget(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (!graceTarget) return;
                  actOnInactivityAccount(graceTarget.id, "grant_grace_7d", graceReason.trim());
                  extendAccount(graceTarget.accountId, graceTarget.accountId);
                  toast({
                    title: "7-Day Grace Granted",
                    description: `${graceTarget.accountId} extended by +7 days and synced to Accounts ledger.`,
                  });
                  setGraceTarget(null);
                }}
              >
                Confirm +7d Grace
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
