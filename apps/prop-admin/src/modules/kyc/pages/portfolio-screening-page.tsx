"use client";

/**
 * R10-D1 — Portfolio Screening Workbench (operator-facing).
 *
 * Interactive operator view over `portfolio-screening-store`:
 *   • Reactive schedule editor & "Run Portfolio Rescreen Now" button.
 *   • Per-Trader Screening Status table with match disposition actions.
 *   • KYC Document Expiry Alerts with Acknowledge & Request Re-KYC buttons.
 *   • Live Rescreening Job Log (re-renders reactively without frozen useMemo([])).
 */

import { useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable } from "@/components/platform/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { getTenantTraders } from "@/lib/platform/mock-data";
import { requestKyc } from "@/modules/kyc/kyc-store";
import {
  acknowledgeExpiryAlert,
  getAllTraderScreeningStatuses,
  getExpiryAlerts,
  getRescreeningJobs,
  getScreeningSchedule,
  getScreeningStats,
  triggerRescreening,
  updateScreeningSchedule,
  upsertTraderScreeningStatus,
  usePortfolioScreeningVersion,
  type TraderScreeningStatus,
} from "@/lib/portfolio-screening-store";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

export function PortfolioScreeningPage() {
  const { runtime, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const actor = user?.name ?? "Compliance Officer";
  const version = usePortfolioScreeningVersion();

  const schedule = useMemo(() => {
    void version;
    return getScreeningSchedule();
  }, [version]);

  const stats = useMemo(() => {
    void version;
    return getScreeningStats();
  }, [version]);

  const expiryAlerts = useMemo(() => {
    void version;
    return getExpiryAlerts();
  }, [version]);

  const jobs = useMemo(() => {
    void version;
    return getRescreeningJobs();
  }, [version]);

  const traderStatuses = useMemo<TraderScreeningStatus[]>(() => {
    void version;
    const stored = getAllTraderScreeningStatuses();
    const byId = new Map<string, TraderScreeningStatus>(stored.map((s) => [s.traderId, s]));
    for (const tr of getTenantTraders(tid).slice(0, 10)) {
      if (!byId.has(tr.id)) {
        const flagged = tr.status === "suspended" || tr.status === "breached";
        byId.set(tr.id, {
          traderId: tr.id,
          traderName: tr.name,
          lastScreenedAt: new Date(Date.now() - 14 * 86_400_000).toISOString(),
          screeningStatus: flagged ? "potential-match" : "clear",
          matchDetails: flagged
            ? [
                {
                  listName: "OFAC / PEP Watchlist",
                  matchScore: 72,
                  matchType: "fuzzy",
                  matchedAt: new Date(Date.now() - 14 * 86_400_000).toISOString(),
                },
              ]
            : [],
          requiresRescreening: tr.status !== "active",
        });
      }
    }
    return [...byId.values()];
  }, [version, tid]);

  const [freqDays, setFreqDays] = useState(String(schedule.frequencyDays));

  const handleRunRescreen = () => {
    for (const row of traderStatuses) {
      if (!getAllTraderScreeningStatuses().some((s) => s.traderId === row.traderId)) {
        upsertTraderScreeningStatus(row.traderId, row);
      }
    }
    const job = triggerRescreening("portfolio", "manual");
    toast({
      title: "Portfolio Rescreen Triggered",
      description: `Job ${job.id} is scanning ${traderStatuses.length} traders across OFAC/PEP/Sanctions lists.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Portfolio Screening"
        description="Automated sanctions/PEP rescreening schedule, KYC document expiry alerts, and per-trader screening match dispositions."
        icon={ShieldCheck}
        actions={
          <Button size="sm" onClick={handleRunRescreen}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Run Portfolio Rescreen Now
          </Button>
        }
      />
      <PageContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard label="Total Traders" value={Math.max(stats.totalTraders, traderStatuses.length)} />
          <MetricCard label="Clear" value={traderStatuses.filter((t) => t.screeningStatus === "clear").length} tone="positive" />
          <MetricCard
            label="Potential Matches"
            value={traderStatuses.filter((t) => t.screeningStatus === "potential-match").length}
            tone="warning"
          />
          <MetricCard
            label="Confirmed Matches"
            value={traderStatuses.filter((t) => t.screeningStatus === "confirmed-match").length}
            tone="negative"
          />
          <MetricCard
            label="Open Expiry Alerts"
            value={expiryAlerts.filter((a) => !a.acknowledgedAt).length}
            tone={expiryAlerts.some((a) => !a.acknowledgedAt) ? "warning" : "positive"}
          />
        </div>

        {/* Interactive Screening Schedule */}
        <section className="rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Automated Screening Schedule</h2>
              <p className="text-xs text-muted-foreground">
                Next scheduled run: {schedule.nextRunAt ? new Date(schedule.nextRunAt).toLocaleString() : "Not scheduled"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span>Auto-Screen Enabled</span>
                <Switch
                  checked={schedule.enabled}
                  onCheckedChange={(v) => {
                    updateScreeningSchedule({ enabled: v }, actor);
                    toast({ title: "Schedule updated", description: v ? "Auto-screening enabled." : "Auto-screening paused." });
                  }}
                />
              </div>
              <div className="flex items-center gap-1.5">
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={freqDays}
                  onChange={(e) => setFreqDays(e.target.value)}
                  className="h-8 w-20 text-xs"
                />
                <span className="text-xs text-muted-foreground">days</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => {
                    const days = Math.max(1, Number(freqDays) || 30);
                    updateScreeningSchedule({ frequencyDays: days }, actor);
                    toast({ title: "Frequency saved", description: `Portfolio will rescreen every ${days} days.` });
                  }}
                >
                  Save Cadence
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* Per-Trader Screening Status & Match Disposition */}
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Per-Trader Screening Status &amp; Disposition</h2>
          <DataTable
            columns={[
              {
                key: "trader",
                header: "Trader",
                cell: (t) => (
                  <div>
                    <p className="font-medium text-xs">{t.traderName}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">{t.traderId}</p>
                  </div>
                ),
                sortValue: (t) => t.traderName,
              },
              {
                key: "status",
                header: "Status",
                cell: (t) => (
                  <Badge
                    variant={
                      t.screeningStatus === "confirmed-match"
                        ? "destructive"
                        : t.screeningStatus === "potential-match"
                          ? "outline"
                          : "secondary"
                    }
                    className="text-[10px] capitalize"
                  >
                    {t.screeningStatus.replace("-", " ")}
                  </Badge>
                ),
              },
              {
                key: "details",
                header: "Match Details",
                cell: (t) => (
                  <span className="text-xs text-muted-foreground">
                    {t.matchDetails.length > 0
                      ? t.matchDetails.map((m) => `${m.listName} (${m.matchScore}% ${m.matchType})`).join("; ")
                      : "No sanctions/PEP hits"}
                  </span>
                ),
              },
              {
                key: "last",
                header: "Last Screened",
                cell: (t) => (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {new Date(t.lastScreenedAt).toLocaleDateString()}
                  </span>
                ),
              },
              {
                key: "actions",
                header: "Disposition",
                cell: (t) => (
                  <div className="flex flex-wrap gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => {
                        upsertTraderScreeningStatus(t.traderId, {
                          traderName: t.traderName,
                          screeningStatus: "clear",
                          matchDetails: [],
                          requiresRescreening: false,
                          lastScreenedAt: new Date().toISOString(),
                        });
                        toast({ title: "Marked Clear", description: `${t.traderName} cleared by ${actor}.` });
                      }}
                    >
                      <CheckCircle2 className="mr-1 h-3 w-3 text-emerald-600" /> Clear
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[11px] text-amber-700"
                      onClick={() => {
                        upsertTraderScreeningStatus(t.traderId, {
                          traderName: t.traderName,
                          screeningStatus: "potential-match",
                          matchDetails: [
                            {
                              listName: "Manual MLRO Review",
                              matchScore: 78,
                              matchType: "partial",
                              matchedAt: new Date().toISOString(),
                            },
                          ],
                          requiresRescreening: true,
                        });
                        toast({ title: "Flagged Potential Match", description: `${t.traderName} escalated for review.` });
                      }}
                    >
                      <AlertTriangle className="mr-1 h-3 w-3" /> Flag
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[11px] text-rose-600"
                      onClick={() => {
                        upsertTraderScreeningStatus(t.traderId, {
                          traderName: t.traderName,
                          screeningStatus: "confirmed-match",
                          matchDetails: [
                            {
                              listName: "Confirmed Sanctions / PEP Hit",
                              matchScore: 100,
                              matchType: "exact",
                              matchedAt: new Date().toISOString(),
                            },
                          ],
                          requiresRescreening: false,
                        });
                        toast({
                          title: "Confirmed Sanctions Match",
                          description: `${t.traderName} marked confirmed match.`,
                          variant: "destructive",
                        });
                      }}
                    >
                      <ShieldAlert className="mr-1 h-3 w-3" /> Confirm Hit
                    </Button>
                  </div>
                ),
              },
            ]}
            data={traderStatuses}
            rowKey={(t) => t.traderId}
            pageSize={8}
            searchableText={(t) => `${t.traderName} ${t.traderId} ${t.screeningStatus}`}
            searchPlaceholder="Search traders or screening status…"
          />
        </section>

        {/* KYC Expiry Alerts */}
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">KYC Document Expiry Alerts ({expiryAlerts.length})</h2>
          <DataTable
            columns={[
              { key: "documentType", header: "Document", cell: (a) => <span className="capitalize text-xs font-medium">{a.documentType.replace(/-/g, " ")}</span> },
              { key: "traderName", header: "Trader", cell: (a) => <span className="text-xs font-medium">{a.traderName}</span> },
              {
                key: "status",
                header: "Status",
                cell: (a) => (
                  <Badge variant={a.status === "expired" || a.status === "critical" ? "destructive" : "outline"} className="text-[10px] capitalize">
                    {a.status}
                  </Badge>
                ),
              },
              { key: "daysUntilExpiry", header: "Days Left", cell: (a) => <span className="font-mono text-xs">{a.daysUntilExpiry}d</span> },
              {
                key: "actions",
                header: "Actions",
                cell: (a) => (
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      disabled={!!a.acknowledgedAt}
                      onClick={() => {
                        acknowledgeExpiryAlert(a.id, actor);
                        toast({ title: "Alert acknowledged", description: `${a.traderName} (${a.documentType}) marked acknowledged.` });
                      }}
                    >
                      {a.acknowledgedAt ? "Acknowledged" : "Acknowledge"}
                    </Button>
                    <Button
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        requestKyc(a.traderId, a.traderName);
                        acknowledgeExpiryAlert(a.id, actor);
                        toast({ title: "Re-KYC Requested", description: `Sent fresh document upload prompt to ${a.traderName}.` });
                      }}
                    >
                      <Send className="mr-1 h-3 w-3" /> Request Re-KYC
                    </Button>
                  </div>
                ),
              },
            ]}
            data={expiryAlerts}
            rowKey={(a) => a.id}
            pageSize={8}
          />
        </section>

        {/* Rescreening Job Log */}
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Rescreening Job Log ({jobs.length})</h2>
          <DataTable
            columns={[
              { key: "id", header: "Job ID", cell: (j) => <span className="font-mono text-xs">{j.id}</span> },
              { key: "trigger", header: "Trigger", cell: (j) => <Badge variant="outline" className="text-[10px] capitalize">{j.trigger}</Badge> },
              { key: "status", header: "Status", cell: (j) => <Badge variant={j.status === "completed" ? "secondary" : "outline"} className="text-[10px] capitalize">{j.status}</Badge> },
              { key: "scannedTraders", header: "Scanned", cell: (j) => <span className="text-xs font-mono">{j.scannedTraders}</span> },
              { key: "cleared", header: "Cleared", cell: (j) => <span className="text-xs font-mono">{j.clearedMatches}</span> },
              { key: "startedAt", header: "Started", cell: (j) => <span className="text-xs text-muted-foreground">{new Date(j.startedAt).toLocaleString()}</span> },
            ]}
            data={jobs}
            rowKey={(j) => j.id}
            pageSize={8}
          />
        </section>
      </PageContent>
    </Page>
  );
}
