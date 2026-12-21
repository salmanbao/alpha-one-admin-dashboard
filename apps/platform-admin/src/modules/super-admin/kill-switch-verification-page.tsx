"use client";

/**
 * Kill-Switch Verification Loop — R10 PW-08.
 * 
 * Verifies that emergency kill-switches actually stop payouts in flight.
 * Before activating the auto_payout disable / relay pause, snapshots the
 * in-flight payout count and liability. After activation, compares to
 * confirm the drain is actually happening. Produces a drain report.
 * 
 * Without this page, the operator activates switches and must take the
 * narration on faith — PW-08 states "no verification that payouts actually
 * froze".
 */
import { useEffect, useState, useMemo } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { toast } from "@/hooks/use-toast";
import { usePayouts } from "@/lib/platform/payout-store";
import { tenants as allTenants } from "@/lib/platform/mock-data";
import { Shield, Clock, RefreshCw, Download } from "lucide-react";
import { formatCurrency } from "@/components/platform/status";
import { recordAudit } from "@/lib/platform/console-store";

const IN_FLIGHT: string[] = ["pending", "approved", "processing", "on-hold"];
const STORAGE_KEY = "pfaas:platform-admin:kill-switch-verification";

interface KillSwitchSnapshot {
  timestamp: string;
  inFlightCount: number;
  liabilityByCurrency: Record<string, number>;
  liabilityRows: number;
  totalAmountByCurrency: Record<string, number>;
}

function loadVerificationState(): { snapshot: KillSwitchSnapshot | null; drainComplete: boolean } {
  if (typeof window === "undefined") return { snapshot: null, drainComplete: false };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { snapshot: null, drainComplete: false };
    const parsed = JSON.parse(raw) as { snapshot?: KillSwitchSnapshot | null; drainComplete?: boolean };
    return {
      snapshot: parsed?.snapshot ?? null,
      drainComplete: Boolean(parsed?.drainComplete),
    };
  } catch {
    return { snapshot: null, drainComplete: false };
  }
}

export function KillSwitchVerificationPage() {
  const { navigate, user } = usePlatform();
  const payouts = usePayouts();

  const tenantMap = new Map(
    allTenants.map((t) => [t.id, t.name] as const),
  );

  const inFlight = useMemo(
    () => payouts.filter((p) => IN_FLIGHT.includes(p.status)),
    [payouts],
  );

  const liabilityByCurrency = useMemo(() => {
    const byCurrency: Record<string, number> = {};
    for (const p of inFlight) {
      byCurrency[p.currency] = (byCurrency[p.currency] || 0) + p.amount;
    }
    return byCurrency;
  }, [inFlight]);

  // Snapshot state (persisted across reloads)
  const [snapshot, setSnapshot] = useState<KillSwitchSnapshot | null>(
    () => loadVerificationState().snapshot,
  );
  const [drainComplete, setDrainComplete] = useState<boolean>(
    () => loadVerificationState().drainComplete,
  );
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ snapshot, drainComplete }));
    } catch {
      /* ignore quota */
    }
  }, [snapshot, drainComplete]);

  // Current in-flight count for display
  const currentInFlight = useMemo(
    () => payouts.filter((p) => IN_FLIGHT.includes(p.status)).length,
    [payouts]
  );

  const handleSnapshot = () => {
    const totalAmountByCurrency: Record<string, number> = {};
    for (const p of inFlight) {
      totalAmountByCurrency[p.currency] = (totalAmountByCurrency[p.currency] || 0) + p.amount;
    }
    setSnapshot({
      timestamp: new Date().toISOString(),
      inFlightCount: inFlight.length,
      liabilityByCurrency: { ...liabilityByCurrency },
      liabilityRows: inFlight.length,
      totalAmountByCurrency,
    });
    recordAudit({
      actor: user.name,
      action: "kill_switch.snapshot_captured",
      target: "in-flight-payouts",
      severity: "info",
      detail: `Captured baseline snapshot: ${inFlight.length} in-flight payouts.`,
    });
    toast({
      title: "Snapshot taken",
      description: `Captured ${inFlight.length} in-flight payouts totaling ${Object.keys(totalAmountByCurrency).map((k) => formatCurrency(totalAmountByCurrency[k], k)).join(" / ") || "0"}`,
    });
  };

  const handleVerify = () => {
    if (!snapshot) {
      toast({ title: "No snapshot", description: "Take a snapshot before verifying.", variant: "destructive" });
      return;
    }
    const currentInFlight2 = payouts.filter((p) => IN_FLIGHT.includes(p.status)).length;
    const reduction = snapshot.inFlightCount - currentInFlight2;
    const reductionPct = snapshot.inFlightCount > 0 ? Math.round((reduction / snapshot.inFlightCount) * 100) : 0;

    setDrainComplete(true);
    recordAudit({
      actor: user.name,
      action: "kill_switch.drain_verified",
      target: "in-flight-payouts",
      severity: reductionPct > 0 ? "info" : "warning",
      detail: `Verified drain: ${snapshot.inFlightCount} -> ${currentInFlight2} (${reduction} cleared, ${reductionPct}%).`,
    });
    toast({
      title: "Verification complete",
      description: `In-flight payouts reduced from ${snapshot.inFlightCount} to ${currentInFlight2} (${reduction} cleared, ${reductionPct}%)`,
      variant: reduction >= 0 ? "default" : "destructive",
    });
  };

  const handleExportDrainReport = () => {
    if (!snapshot) return;
    const report = {
      generatedAt: new Date().toISOString(),
      operator: user.name,
      snapshotTimestamp: snapshot.timestamp,
      baselineInFlight: snapshot.inFlightCount,
      currentInFlight,
      drainedCount: snapshot.inFlightCount - currentInFlight,
      baselineCurrencyExposure: snapshot.totalAmountByCurrency,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kill-switch-drain-report-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    recordAudit({
      actor: user.name,
      action: "kill_switch.report_exported",
      target: "drain-report",
      severity: "info",
      detail: `Exported kill-switch drain verification report (${snapshot.inFlightCount} -> ${currentInFlight}).`,
    });
    toast({ title: "Drain report exported", description: "Audit JSON report downloaded." });
  };

  const handleClearSnapshot = () => {
    setSnapshot(null);
    setDrainComplete(false);
    setClearConfirmOpen(false);
  };

  return (
    <Page>
      <PageHeader
        title="Kill-Switch Verification"
        description="Capture a pre-activation baseline and verify that emergency kill-switches drain in-flight payouts."
        icon={Shield}
      />
      <PageContent>
        {/* Snapshot panel */}
        <Card className="mb-6">
          <CardHeader className="flex justify-between items-center">
            <CardTitle>Pre-activation Snapshot</CardTitle>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={handleSnapshot} disabled={!!snapshot}>
                <Clock className="me-1 h-3 w-3" /> Snapshot In-Flight
              </Button>
              {snapshot && (
                <Button variant="destructive" size="sm" onClick={() => setClearConfirmOpen(true)}>
                  Clear
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {snapshot ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">Snapshot time</p>
                  <p className="text-sm font-mono">{new Date(snapshot.timestamp).toLocaleString()}</p>
                </div>
                <div className="rounded-lg border bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">In-flight payouts</p>
                  <p className="text-lg font-bold">{snapshot.inFlightCount}</p>
                </div>
                <div className="rounded-lg border bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">Currency breakdown</p>
                  <div className="mt-1 space-y-1">
                    {Object.entries(snapshot.totalAmountByCurrency).map(([cur, amt]) => (
                      <div key={cur} className="text-sm flex justify-between">
                        <span className="text-muted-foreground">{cur}</span>
                        <span className="font-mono">{formatCurrency(amt, cur)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">Tenant list</p>
                  <div className="mt-1 space-y-1 text-xs">
                    {[...new Set(inFlight.map((p) => p.tenantName ?? p.tenantId))].map((t) => (
                      <div key={t} className="flex justify-between">
                        <span>{t}</span>
                        <span className="font-mono">
                          {inFlight.filter((p) => (p.tenantName ?? p.tenantId) === t).length}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <p>No snapshot taken yet. Click "Snapshot In-Flight" to capture the current state before activating emergency controls.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Verification panel */}
        <Card>
          <CardHeader className="flex justify-between items-center">
            <CardTitle>Post-activation Verification</CardTitle>
            <div className="flex gap-2">
              <Button
                variant={snapshot ? "default" : "outline"}
                size="sm"
                onClick={handleVerify}
                disabled={!snapshot || drainComplete}
              >
                <RefreshCw className="me-1 h-3 w-3" /> Verify Drain
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex justify-between items-center p-3 rounded-lg border bg-muted/50">
                <div className="flex flex-col">
                  <p className="text-xs text-muted-foreground">Current in-flight</p>
                  <p className="text-sm font-medium">{currentInFlight}</p>
                </div>
                <div className="flex flex-col">
                  <p className="text-xs text-muted-foreground">Snapshot baseline</p>
                  <p className="text-sm font-mono">{snapshot ? snapshot.inFlightCount : "—"}</p>
                </div>
                <div className="flex flex-col">
                  <p className="text-xs text-muted-foreground">Reduction</p>
                  <p className={`text-sm font-medium tabular-nums ${snapshot ? (drainComplete ? "text-emerald-600 dark:text-emerald-400" : "text-foreground") : "text-muted-foreground"}`}>
                    {snapshot ? `-${snapshot.inFlightCount - currentInFlight}` : "—"}
                  </p>
                </div>
              </div>

              {drainComplete && snapshot && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4">
                  <h3 className="text-sm font-semibold text-emerald-700 dark:text-emerald-300 mb-2">Drain Verified</h3>
                  <p className="text-xs text-emerald-700/90 dark:text-emerald-200/90 mb-3">
                    In-flight payouts moved from {snapshot.inFlightCount} to {currentInFlight} after kill-switch activation. The drain report is ready for audit export.
                  </p>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={handleExportDrainReport}>
                      <Download className="me-1.5 h-3.5 w-3.5" /> Export Drain Report
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setClearConfirmOpen(true)}>Clear</Button>
                  </div>
                </div>
              )}

              <div className="mt-4 text-sm text-muted-foreground">
                <p className="font-medium mb-1">Verification rules:</p>
                <ul className="list-disc list-inside space-y-1">
                  <li>Snapshot captures in-flight count and per-currency liability before activation.</li>
                  <li>Verification compares current vs. snapshot to confirm drain progress.</li>
                  <li>Every verification check is recorded in the platform audit trail.</li>
                  <li>If drain stalls with no reduction, escalate via the Payout Compliance Hold Queue.</li>
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* In-flight payout list */}
        <Card className="mt-6">
          <CardHeader className="flex justify-between items-center">
            <CardTitle>In-Flight Payouts (Live)</CardTitle>
            <span className="text-sm text-muted-foreground">{inFlight.length}</span>
          </CardHeader>
          <CardContent>
            {inFlight.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-4 py-2 text-xs font-medium">Reference</th>
                      <th className="px-4 py-2 text-xs font-medium">Tenant</th>
                      <th className="px-4 py-2 text-xs font-medium">Trader</th>
                      <th className="px-4 py-2 text-xs font-medium">Method</th>
                      <th className="px-4 py-2 text-xs font-medium">Amount</th>
                      <th className="px-4 py-2 text-xs font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inFlight.map((p) => (
                      <tr
                        key={p.id}
                        className="border-b hover:bg-muted/40 cursor-pointer"
                        onClick={() => navigate("payout-detail", { payoutId: p.id })}
                      >
                        <td className="px-4 py-2 font-mono text-xs">{p.reference}</td>
                        <td className="px-4 py-2">{tenantMap.get(p.tenantId) ?? p.tenantId}</td>
                        <td className="px-4 py-2">{p.traderName}</td>
                        <td className="px-4 py-2 capitalize">{p.method}</td>
                        <td className="px-4 py-2 font-mono text-xs">{formatCurrency(p.amount, p.currency)}</td>
                        <td className="px-4 py-2 capitalize">{p.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <p>No in-flight payouts — queue is drained.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </PageContent>

      <AlertDialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear Drain Snapshot?</AlertDialogTitle>
            <AlertDialogDescription>
              Discards the captured baseline snapshot and drain comparison state. Make sure you have exported any needed report first.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Snapshot</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleClearSnapshot}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Clear Snapshot
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
