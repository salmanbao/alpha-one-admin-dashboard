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
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/platform/permission-engine";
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
  Eye,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

type DispositionAction = "clear" | "flag" | "confirm-hit";

function buildMatchEvidence(t: TraderScreeningStatus) {
  const seed = t.traderId.split("").reduce((acc, ch) => ((acc * 31 + ch.charCodeAt(0)) >>> 0), 13);
  const parts = t.traderName.split(" ");
  const last = parts[parts.length - 1] ?? t.traderName;
  const first = parts[0] ?? "A.";
  const alias = `${last.toUpperCase()}, ${first.slice(0, 1).toUpperCase()}. (${t.traderName.toUpperCase()})`;
  const dob = `${1974 + (seed % 26)}-${String(1 + (seed % 12)).padStart(2, "0")}-${String(1 + (seed % 27)).padStart(2, "0")}`;
  const primary = t.matchDetails[0];
  const score = primary?.matchScore ?? (t.screeningStatus === "clear" ? 12 : 76);
  return {
    alias,
    dob,
    listSource: primary?.listName ?? "OFAC SDN / EU Consolidated / UN Sanctions",
    matchType: primary?.matchType ?? "fuzzy",
    score,
    nameScore: Math.min(100, score + 6),
    dobScore: Math.max(25, score - 12),
    jurisdictionWeight: Math.max(20, score - 18),
  };
}

export function PortfolioScreeningPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const actor = user?.name ?? "Compliance Officer";
  const canDecide = hasPermission(user, "kyc.approve");
  const decideTitle = canDecide ? undefined : "Requires KYC & Compliance Approval access";
  const version = usePortfolioScreeningVersion();

  const [dispositionTarget, setDispositionTarget] = useState<{
    trader: TraderScreeningStatus;
    action: DispositionAction;
  } | null>(null);
  const [rationale, setRationale] = useState("");
  const [evidenceTarget, setEvidenceTarget] = useState<TraderScreeningStatus | null>(null);
  const [escalationNotice, setEscalationNotice] = useState<{
    traderId: string;
    traderName: string;
    caseRef: string;
    rationale: string;
    at: string;
  } | null>(null);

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

  const openDisposition = (trader: TraderScreeningStatus, action: DispositionAction) => {
    if (!canDecide) return;
    setRationale("");
    setDispositionTarget({ trader, action });
  };

  const confirmDisposition = () => {
    if (!dispositionTarget || !canDecide) return;
    const cleanReason = rationale.trim();
    if (cleanReason.length < 5) {
      toast({
        title: "Compliance rationale required",
        description: "Provide at least 5 characters explaining this screening disposition for MLRO audit.",
        variant: "destructive",
      });
      return;
    }
    const { trader: t, action } = dispositionTarget;
    const now = new Date().toISOString();

    if (action === "clear") {
      upsertTraderScreeningStatus(t.traderId, {
        traderName: t.traderName,
        screeningStatus: "clear",
        matchDetails: [],
        requiresRescreening: false,
        lastScreenedAt: now,
      });
      recordAudit({
        action: "Cleared sanctions/PEP screening match",
        entity: "portfolio-screening",
        entityId: t.traderId,
        summary: `${actor} marked ${t.traderName} CLEAR — ${cleanReason}`,
        severity: "info",
        module: "kyc",
      });
      toast({ title: "Marked Clear", description: `${t.traderName} cleared & logged by ${actor}.` });
    } else if (action === "flag") {
      upsertTraderScreeningStatus(t.traderId, {
        traderName: t.traderName,
        screeningStatus: "potential-match",
        matchDetails: [
          {
            listName: "Manual MLRO Review",
            matchScore: 78,
            matchType: "partial",
            matchedAt: now,
          },
        ],
        requiresRescreening: true,
        lastScreenedAt: now,
      });
      recordAudit({
        action: "Flagged potential sanctions/PEP match",
        entity: "portfolio-screening",
        entityId: t.traderId,
        summary: `${actor} flagged ${t.traderName} as potential match — ${cleanReason}`,
        severity: "warning",
        module: "kyc",
      });
      toast({ title: "Flagged Potential Match", description: `${t.traderName} escalated for MLRO review.` });
    } else {
      upsertTraderScreeningStatus(t.traderId, {
        traderName: t.traderName,
        screeningStatus: "confirmed-match",
        matchDetails: [
          {
            listName: "Confirmed Sanctions / PEP Hit",
            matchScore: 100,
            matchType: "exact",
            matchedAt: now,
          },
        ],
        requiresRescreening: false,
        lastScreenedAt: now,
      });
      const caseRef = `AML-ESC-${Date.now().toString(36).toUpperCase().slice(-5)}`;
      recordAudit({
        action: "Confirmed sanctions/PEP hit — AML escalation opened",
        entity: "portfolio-screening",
        entityId: t.traderId,
        summary: `[${caseRef}] ${actor} confirmed sanctions hit for ${t.traderName}; payouts/account flagged for freeze — ${cleanReason}`,
        severity: "critical",
        module: "kyc",
      });
      setEscalationNotice({
        traderId: t.traderId,
        traderName: t.traderName,
        caseRef,
        rationale: cleanReason,
        at: now,
      });
      toast({
        title: `Confirmed Sanctions Hit (${caseRef})`,
        description: `AML/sanctions escalation note auto-opened for ${t.traderName}.`,
        variant: "destructive",
      });
    }
    setDispositionTarget(null);
    setRationale("");
  };

  return (
    <Page>
      <PageHeader
        title="Portfolio Screening"
        description="Automated sanctions/PEP rescreening schedule, KYC document expiry alerts, and per-trader screening match dispositions."
        icon={ShieldCheck}
        actions={
          <Button size="sm" onClick={handleRunRescreen}>
            <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Run Portfolio Rescreen Now
          </Button>
        }
      />
      <PageContent className="space-y-4">
        {escalationNotice && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs">
            <div className="space-y-0.5">
              <p className="font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4" />
                AML / Sanctions Escalation Opened — {escalationNotice.caseRef} ({escalationNotice.traderName})
              </p>
              <p className="text-rose-700/80 dark:text-rose-300/80">
                MLRO Rationale: &ldquo;{escalationNotice.rationale}&rdquo; · Freeze payouts &amp; file STR if confirmed.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => navigate("kyc-risk")}>
                Open Blacklist &amp; Risk
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEscalationNotice(null)}>
                Dismiss
              </Button>
            </div>
          </div>
        )}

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
                      variant="ghost"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => setEvidenceTarget(t)}
                    >
                      <Eye className="me-1 h-3 w-3" /> Evidence
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      disabled={!canDecide}
                      title={decideTitle}
                      onClick={() => openDisposition(t, "clear")}
                    >
                      <CheckCircle2 className="me-1 h-3 w-3 text-emerald-600" /> Clear
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[11px] text-amber-700"
                      disabled={!canDecide}
                      title={decideTitle}
                      onClick={() => openDisposition(t, "flag")}
                    >
                      <AlertTriangle className="me-1 h-3 w-3" /> Flag
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[11px] text-rose-600"
                      disabled={!canDecide}
                      title={decideTitle}
                      onClick={() => openDisposition(t, "confirm-hit")}
                    >
                      <ShieldAlert className="me-1 h-3 w-3" /> Confirm Hit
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
                      <Send className="me-1 h-3 w-3" /> Request Re-KYC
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

      {/* Rationale Dialog for Clear / Flag / Confirm Hit */}
      <Dialog open={!!dispositionTarget} onOpenChange={(o) => !o && setDispositionTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {dispositionTarget?.action === "clear"
                ? "Clear Screening Match"
                : dispositionTarget?.action === "flag"
                  ? "Flag Potential Match"
                  : "Confirm Sanctions / PEP Hit"}{" "}
              — {dispositionTarget?.trader.traderName}
            </DialogTitle>
            <DialogDescription>
              {dispositionTarget?.action === "confirm-hit"
                ? "Confirming a true sanctions/PEP hit logs a critical MLRO audit event and opens an AML escalation note."
                : "Document your compliance rationale (recorded to the immutable audit trail)."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="screening-rationale" className="text-xs">
              MLRO Compliance Rationale (required, min 5 chars)
            </Label>
            <Textarea
              id="screening-rationale"
              rows={3}
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="e.g. Verified passport DOB & citizenship do not match SDN alias; false positive dismissed."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDispositionTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={dispositionTarget?.action === "confirm-hit" ? "destructive" : "default"}
              disabled={rationale.trim().length < 5}
              onClick={confirmDisposition}
            >
              Confirm Disposition
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Match Evidence Drawer */}
      <Sheet open={!!evidenceTarget} onOpenChange={(o) => !o && setEvidenceTarget(null)}>
        <SheetContent className="sm:max-w-lg overflow-y-auto p-6">
          {evidenceTarget ? (() => {
            const ev = buildMatchEvidence(evidenceTarget);
            return (
              <div className="space-y-5 text-xs">
                <SheetHeader className="p-0">
                  <SheetTitle>Sanctions / PEP Match Evidence</SheetTitle>
                  <SheetDescription>
                    {evidenceTarget.traderName} ({evidenceTarget.traderId}) · Status:{" "}
                    {evidenceTarget.screeningStatus.replace("-", " ")}
                  </SheetDescription>
                </SheetHeader>

                <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Matched Watchlist Alias</span>
                    <span className="font-mono font-semibold text-foreground">{ev.alias}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Watchlist DOB</span>
                    <span className="font-mono">{ev.dob}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">List Source</span>
                    <span className="font-semibold">{ev.listSource}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Match Type</span>
                    <Badge variant="outline" className="text-[10px] capitalize">{ev.matchType}</Badge>
                  </div>
                </div>

                <div className="rounded-lg border p-3 space-y-2.5">
                  <div className="flex items-center justify-between font-semibold">
                    <span>Composite Match Score Breakdown</span>
                    <span className="font-mono text-sm">{ev.score}%</span>
                  </div>
                  {[
                    { label: "Name Fuzzy Similarity", score: ev.nameScore },
                    { label: "DOB Proximity Weight", score: ev.dobScore },
                    { label: "Jurisdiction Risk Weight", score: ev.jurisdictionWeight },
                  ].map((item) => (
                    <div key={item.label} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-muted-foreground">{item.label}</span>
                        <span className="font-mono font-medium">{item.score}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${item.score >= 75 ? "bg-rose-500" : item.score >= 50 ? "bg-amber-500" : "bg-emerald-500"}`}
                          style={{ width: `${item.score}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canDecide}
                    title={decideTitle}
                    onClick={() => {
                      const target = evidenceTarget;
                      setEvidenceTarget(null);
                      openDisposition(target, "clear");
                    }}
                  >
                    <CheckCircle2 className="me-1 h-3.5 w-3.5 text-emerald-600" /> Clear
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canDecide}
                    title={decideTitle}
                    onClick={() => {
                      const target = evidenceTarget;
                      setEvidenceTarget(null);
                      openDisposition(target, "flag");
                    }}
                  >
                    <AlertTriangle className="me-1 h-3.5 w-3.5 text-amber-600" /> Flag
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={!canDecide}
                    title={decideTitle}
                    onClick={() => {
                      const target = evidenceTarget;
                      setEvidenceTarget(null);
                      openDisposition(target, "confirm-hit");
                    }}
                  >
                    <ShieldAlert className="me-1 h-3.5 w-3.5" /> Confirm Hit
                  </Button>
                </div>
              </div>
            );
          })() : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
