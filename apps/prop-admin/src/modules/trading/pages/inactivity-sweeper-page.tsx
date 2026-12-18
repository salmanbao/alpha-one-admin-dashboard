"use client";

import { useState } from "react";
import {
  ArchiveX,
  Bell,
  CalendarPlus,
  Clock,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { evaluateInactivityStage } from "@/lib/platform/trader-desk-logic";
import {
  actOnInactivityAccount,
  useTraderDeskStore,
  type InactivityAccountRecord,
} from "@/lib/platform/trader-desk-store";

export function InactivitySweeperPage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();
  const [graceTarget, setGraceTarget] = useState<InactivityAccountRecord | null>(null);
  const [graceReason, setGraceReason] = useState("Verified medical / holiday travel exemption");

  const breachReadyCount = store.inactivityQueue.filter(
    (a) =>
      a.status !== "breached_archived" &&
      evaluateInactivityStage(a.daysSinceLastTrade, a.graceExtensionDays).breachEligible,
  ).length;
  const warningZoneCount = store.inactivityQueue.filter(
    (a) => a.status !== "breached_archived" && a.daysSinceLastTrade >= 21 && a.daysSinceLastTrade < 30,
  ).length;
  const graceActiveCount = store.inactivityQueue.filter((a) => a.status === "grace_active").length;

  return (
    <Page>
      <PageHeader
        title="30-Day Inactivity & Dormancy Sweeper Queue"
        description="Automated Day 21/27/29 warning triggers, Day 30 dormancy breach & bridge archival execution, and audited 7-day medical/holiday grace extensions."
        icon={Clock}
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
            value={store.inactivityQueue.filter((a) => a.status === "breached_archived").length}
            deltaLabel="Read-only bridge archival"
            tone="default"
            icon={ArchiveX}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Inactivity &amp; Dormancy Pipeline</CardTitle>
            <CardDescription className="text-xs">
              Tracks days elapsed since last filled trade. Grant audited 7-day exemptions or sweep Day 30+ dormant accounts cleanly.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Trader &amp; Account</th>
                    <th className="px-4 py-2.5">Program &amp; Size</th>
                    <th className="px-4 py-2.5 text-right">Idle Days</th>
                    <th className="px-4 py-2.5">Sweeper Stage</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {store.inactivityQueue.map((item) => {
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
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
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
                        <td className="px-4 py-3 text-right">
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
                                  onClick={() => {
                                    actOnInactivityAccount(item.id, "breach_archive");
                                    toast({
                                      title: `Dormancy Breach Executed (${item.accountId})`,
                                      description: "Account archived on trading bridge for 30-day inactivity.",
                                    });
                                  }}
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
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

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
                  toast({
                    title: "7-Day Grace Granted",
                    description: `${graceTarget.accountId} extended by +7 days.`,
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
