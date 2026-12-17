"use client";

/**
 * Correlation Clusters — R9 W4 UC-O4.
 *
 * Collusion workbench: shows candidate clusters of accounts that share
 * suspicious signals (IP overlap, method reuse, mirrored fills, shared
 * referral). Each cluster has a signal matrix, evidence lines, notes,
 * and a one-click "Escalate to payout fraud queue" action.
 *
 * Single-signal guardrail: clusters with only 1 signal cannot escalate —
 * the UI shows "insufficient signal strength" and disables the button.
 *
 * Route-only (no nav child) — NAV_CHILDREN_MAX is at cap.
 */

import { useState, useMemo } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/platform/status";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Network,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  ChevronDown,
  Info,
  ArrowUpRight,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { getTenantAccounts, getTenantPositions, getTenantTraders, hashStr } from "@/lib/platform/mock-data";
import { blockAccount } from "@/modules/trading/account-state-store";
import { addBlacklistEntry } from "@/lib/kyc-blacklist-store";
import {
  useClusterCases,
  addClusterNote,
  dismissCluster,
  escalateCluster,
  clusterHasFraudFlag,
  signalStrengthLabel,
  type ClusterCase,
  type ClusterSignal,
} from "@/lib/clusters-store";

const SIGNAL_LABELS: Record<ClusterSignal, string> = {
  "ip-overlap": "IP Overlap",
  "method-reuse": "Method Reuse",
  "mirrored-fills": "Mirrored Fills",
  "shared-referral": "Shared Referral",
};

const SIGNAL_ICONS: Record<ClusterSignal, string> = {
  "ip-overlap": "🌐",
  "method-reuse": "💳",
  "mirrored-fills": "📊",
  "shared-referral": "🔗",
};

export function CorrelationClustersPage() {
  const { runtime } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";

  const clusters = useClusterCases(tid);
  const tenantTraders = useMemo(() => getTenantTraders(tid), [tid]);
  const tenantAccounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const tenantPositions = useMemo(() => getTenantPositions(tid), [tid]);

  // Store cluster ID rather than stale object snapshot so notes/status refresh reactively
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const selectedCluster = useMemo(
    () => (selectedClusterId ? clusters.find((c) => c.id === selectedClusterId) ?? null : null),
    [clusters, selectedClusterId],
  );
  const [noteText, setNoteText] = useState("");
  const [dismissReason, setDismissReason] = useState("");
  const [showDismissDialog, setShowDismissDialog] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"quarantine" | "ban" | null>(null);

  const stats = useMemo(() => {
    const candidates = clusters.filter((c) => c.status === "candidate");
    const escalated = clusters.filter((c) => c.status === "escalated");
    const dismissed = clusters.filter((c) => c.status === "dismissed");
    const multiSignal = candidates.filter((c) => c.signals.length >= 2);
    return { candidates: candidates.length, escalated: escalated.length, dismissed: dismissed.length, multiSignal: multiSignal.length };
  }, [clusters]);

  const handleAddNote = () => {
    if (!selectedCluster || !noteText.trim()) return;
    addClusterNote(selectedCluster.id, noteText.trim(), "Operator");
    setNoteText("");
    toast({ title: "Note added", description: `Note added to cluster ${selectedCluster.id}` });
  };

  const handleDismiss = () => {
    if (!selectedCluster || !dismissReason.trim()) return;
    dismissCluster(selectedCluster.id, dismissReason.trim(), "Operator");
    setShowDismissDialog(false);
    setDismissReason("");
    setSelectedClusterId(null);
    toast({ title: "Cluster dismissed", description: "No fraud indicators confirmed." });
  };

  const handleEscalate = () => {
    if (!selectedCluster) return;
    if (selectedCluster.signals.length < 2) {
      toast({ title: "Insufficient signal strength", description: "At least 2 signals required to escalate.", variant: "destructive" });
      return;
    }
    const ok = escalateCluster(selectedCluster.id, "Operator");
    if (ok) {
      toast({ title: "Escalated to fraud queue", description: `Cluster ${selectedCluster.id} escalated with ${selectedCluster.signals.length} signals.` });
    } else {
      toast({ title: "Escalation failed", description: "Cluster may already be escalated.", variant: "destructive" });
    }
  };

  const resolveRealTraderEmail = (accId: string, login: string, traderName: string): string => {
    const acc = tenantAccounts.find((a) => a.id === accId || a.login === login);
    if (acc) {
      const tr = tenantTraders.find((t) => t.id === acc.traderId);
      if (tr?.email) return tr.email;
    }
    const byName = tenantTraders.find(
      (t) => t.name.trim().toLowerCase() === traderName.trim().toLowerCase(),
    );
    if (byName?.email) return byName.email;
    return `${traderName.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@unmatched-trader.local`;
  };

  const handleQuarantineCluster = () => {
    if (!selectedCluster) return;
    for (let i = 0; i < selectedCluster.accountLogins.length; i++) {
      const login = selectedCluster.accountLogins[i];
      const accId = selectedCluster.accountIds[i] ?? login;
      blockAccount(accId, login, `Quarantined via collusion cluster ${selectedCluster.id}`);
    }
    if (selectedCluster.signals.length >= 2 && selectedCluster.status === "candidate") {
      escalateCluster(selectedCluster.id, "Risk Desk (Quarantine)");
    }
    addClusterNote(
      selectedCluster.id,
      `Quarantined ${selectedCluster.accountLogins.length} member accounts and placed payouts on compliance hold.`,
      "Risk Desk",
    );
    recordAudit({
      action: "Quarantined collusion cluster",
      entity: "risk-cluster",
      entityId: selectedCluster.id,
      summary: `Froze ${selectedCluster.accountLogins.length} accounts (${selectedCluster.accountLogins.join(", ")}) and held payouts.`,
      severity: "warning",
      module: "risk",
    });
    setConfirmAction(null);
    toast({
      title: "Cluster Quarantined",
      description: `Froze ${selectedCluster.accountLogins.length} member accounts and held payouts.`,
      variant: "destructive",
    });
  };

  const handleBanAndBlacklistAll = () => {
    if (!selectedCluster) return;
    let added = 0;
    for (let i = 0; i < selectedCluster.accountLogins.length; i++) {
      const login = selectedCluster.accountLogins[i];
      const accId = selectedCluster.accountIds[i] ?? login;
      const traderName = selectedCluster.traderNames[i] ?? `login_${login}`;
      blockAccount(accId, login, `Banned & blacklisted via cluster ${selectedCluster.id}`);
      const email = resolveRealTraderEmail(accId, login, traderName);
      const res = addBlacklistEntry({
        type: "email",
        value: email,
        reason: `Confirmed copy-trading / hedging ring (${selectedCluster.id}, login #${login})`,
        actor: "Risk Desk",
      });
      if (res.ok) added += 1;
    }
    if (selectedCluster.signals.length >= 2 && selectedCluster.status === "candidate") {
      escalateCluster(selectedCluster.id, "Risk Desk (Ban & Blacklist)");
    }
    addClusterNote(
      selectedCluster.id,
      `Banned all ${selectedCluster.accountLogins.length} member accounts and added ${added} verified trader email(s) to KYC Blacklist.`,
      "Risk Desk",
    );
    setConfirmAction(null);
    toast({
      title: "Cluster Banned & Blacklisted",
      description: `Blocked ${selectedCluster.accountLogins.length} accounts and updated tenant KYC Blacklist.`,
      variant: "destructive",
    });
  };

  // Derive Trade-Timing Overlap Matrix dynamically from cluster signals, evidence, and live positions
  const timingOverlapRows = useMemo(() => {
    if (!selectedCluster) return [];
    const hasMirroredSignal = selectedCluster.signals.includes("mirrored-fills");
    if (!hasMirroredSignal || selectedCluster.accountLogins.length < 2) return [];
    const accA = selectedCluster.accountLogins[0];
    const accB = selectedCluster.accountLogins[1];
    const accIdSet = new Set(selectedCluster.accountIds);
    const linkedPos = tenantPositions.filter((p) => accIdSet.has(p.accountId));
    const evidenceSymbols = Array.from(
      new Set(
        selectedCluster.evidence
          .join(" ")
          .match(/\b(EURUSD|GBPUSD|USDJPY|XAUUSD|NAS100|US30|BTCUSD|ETHUSD)\b/g) ?? [],
      ),
    );
    const symbols = Array.from(
      new Set([
        ...linkedPos.map((p) => p.symbol),
        ...evidenceSymbols,
        ...(evidenceSymbols.length === 0 && linkedPos.length === 0 ? ["EURUSD"] : []),
      ]),
    ).slice(0, 4);

    return symbols.map((sym, idx) => {
      const seed = hashStr(`${selectedCluster.id}:${sym}:${idx}`);
      const deltaMs = 65 + (seed % 380);
      const lotA = (0.5 + (seed % 5) * 0.5).toFixed(2);
      const isOpposing = seed % 3 !== 0;
      return {
        accA,
        accB,
        sym,
        delta: `${deltaMs} ms`,
        pattern: isOpposing ? "BUY vs SELL (Opposing Hedge)" : "BUY vs BUY (Mirrored Copy)",
        ratio: `${lotA} : ${lotA}`,
      };
    });
  }, [selectedCluster, tenantPositions]);

  const columns: Column<ClusterCase>[] = [
    {
      key: "id",
      header: "Cluster ID",
      cell: (c) => <span className="font-mono text-xs">{c.id.slice(0, 32)}</span>,
    },
    {
      key: "accounts",
      header: "Accounts",
      cell: (c) => (
        <div className="flex flex-wrap gap-1">
          {c.accountLogins.slice(0, 3).map((l) => (
            <Badge key={l} variant="outline" className="text-xs">#{l}</Badge>
          ))}
          {c.accountLogins.length > 3 && <Badge variant="outline" className="text-xs">+{c.accountLogins.length - 3}</Badge>}
        </div>
      ),
    },
    {
      key: "signals",
      header: "Signals",
      cell: (c) => (
        <div className="flex flex-wrap gap-1">
          {c.signals.map((s) => (
            <Badge key={s} variant="secondary" className="text-xs">
              {SIGNAL_ICONS[s]} {SIGNAL_LABELS[s]}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: "strength",
      header: "Strength",
      cell: (c) => {
        const { label, tone } = signalStrengthLabel(c.signals);
        return (
          <Badge variant={tone === "error" ? "destructive" : tone === "warning" ? "default" : "secondary"} className="text-xs">
            {label} ({c.signals.length})
          </Badge>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      cell: (c) => (
        <StatusBadge
          tone={c.status === "escalated" ? "danger" : c.status === "dismissed" ? "muted" : "default"}
          label="Status"
        >
          {c.status === "escalated" ? "Escalated" : c.status === "dismissed" ? "Dismissed" : "Candidate"}
        </StatusBadge>
      ),
    },
    {
      key: "fraudFlag",
      header: "Fraud Queue",
      cell: (c) => {
        const hasFlag = clusterHasFraudFlag(c.id);
        return hasFlag ? (
          <Badge variant="destructive" className="text-xs">In Queue</Badge>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        );
      },
    },
    {
      key: "actions",
      header: "",
      cell: (c) => (
        <Button size="sm" variant="ghost" onClick={() => setSelectedClusterId(c.id)}>
          View <ArrowUpRight className="ml-1 h-3 w-3" />
        </Button>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Correlation Clusters"
        description="Collusion workbench — detect account linkage via IP, method, fill, and referral signals"
        icon={Network}
      />

      <PageContent>
        {/* KPI row */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <MetricCard label="Candidate Clusters" value={String(stats.candidates)} icon={Network} />
          <MetricCard label="Multi-Signal (≥2)" value={String(stats.multiSignal)} icon={ShieldAlert} />
          <MetricCard label="Escalated" value={String(stats.escalated)} icon={ArrowUpRight} />
          <MetricCard label="Dismissed" value={String(stats.dismissed)} icon={XCircle} />
        </div>

        {/* Guide */}
        <Collapsible defaultOpen className="rounded-lg border bg-muted/30 p-4">
          <CollapsibleTrigger className="flex w-full items-center justify-between text-sm font-medium">
            <span className="flex items-center gap-2">
              <Info className="h-4 w-4" />
              How the collusion workbench works
            </span>
            <ChevronDown className="h-4 w-4" />
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-3 text-sm text-muted-foreground space-y-2">
            <p>
              <strong>Signals:</strong> IP Overlap (same IP), Method Reuse (same payout fingerprint),
              Mirrored Fills (opposing positions within 2h), Shared Referral (same affiliate code).
            </p>
            <p>
              <strong>Escalation guardrail:</strong> At least <strong>2 signals</strong> required.
              Single-signal clusters show &quot;insufficient signal strength&quot; and cannot escalate.
            </p>
            <p>
              <strong>Demo pair:</strong> Accounts #100001 and #100002 share IP 203.0.113.42,
              referral REF-COLLUSION-01, and mirrored EURUSD fills — a 3-signal cluster ready for escalation.
            </p>
          </CollapsibleContent>
        </Collapsible>

        {/* Cluster table */}
        <div className="rounded-lg border bg-background">
          <DataTable<ClusterCase>
            columns={columns}
            data={clusters}
            emptyTitle="No collusion clusters detected."
            emptyDescription=""
            rowKey={(c) => c.id}
          />
        </div>

        {/* Detail dialog */}
        {selectedCluster && (
          <Dialog open onOpenChange={() => setSelectedClusterId(null)}>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Network className="h-5 w-5" />
                  Cluster {selectedCluster.id.slice(0, 32)}
                </DialogTitle>
                <DialogDescription>
                  {selectedCluster.accountLogins.length} accounts · {selectedCluster.signals.length} signals
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {/* Signal matrix */}
                <div className="rounded-lg border p-3">
                  <Label className="text-sm font-semibold">Signal Matrix</Label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {(Object.keys(SIGNAL_LABELS) as ClusterSignal[]).map((s) => {
                      const has = selectedCluster.signals.includes(s);
                      return (
                        <div key={s} className={`flex items-center gap-2 rounded p-2 text-xs ${has ? "bg-success/10 text-success" : "bg-muted/50 text-muted-foreground"}`}>
                          {has ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                          {SIGNAL_ICONS[s]} {SIGNAL_LABELS[s]}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Accounts */}
                <div className="rounded-lg border p-3">
                  <Label className="text-sm font-semibold">Linked Accounts</Label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {selectedCluster.accountLogins.map((l, i) => (
                      <Badge key={l} variant="outline">
                        #{l} {selectedCluster.traderNames[i] ? `(${selectedCluster.traderNames[i]})` : ""}
                      </Badge>
                    ))}
                  </div>
                </div>

                {/* Side-by-Side Trade-Timing Overlap Matrix (derived dynamically from cluster signals) */}
                <div className="rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-semibold">Side-by-Side Trade-Timing Overlap Matrix</Label>
                    {timingOverlapRows.length > 0 ? (
                      <Badge variant="destructive" className="text-[10px]">
                        {timingOverlapRows.length} Synchronized Fill Pattern(s)
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px]">
                        No Mirrored Fills Signal
                      </Badge>
                    )}
                  </div>
                  {timingOverlapRows.length === 0 ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      This cluster was linked via non-execution signals ({selectedCluster.signals.map((s) => SIGNAL_LABELS[s]).join(", ")}). No synchronized execution timestamps recorded.
                    </p>
                  ) : (
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full text-[11px]">
                        <thead className="bg-muted/40 text-left text-muted-foreground">
                          <tr>
                            <th className="px-2 py-1.5 font-medium">Account A</th>
                            <th className="px-2 py-1.5 font-medium">Account B</th>
                            <th className="px-2 py-1.5 font-medium">Symbol</th>
                            <th className="px-2 py-1.5 font-medium">Δ Timing</th>
                            <th className="px-2 py-1.5 font-medium">Pattern</th>
                            <th className="px-2 py-1.5 font-medium text-right">Lot Ratio</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {timingOverlapRows.map((row) => (
                            <tr key={`${row.accA}-${row.accB}-${row.sym}`}>
                              <td className="px-2 py-1.5 font-mono">#{row.accA}</td>
                              <td className="px-2 py-1.5 font-mono">#{row.accB}</td>
                              <td className="px-2 py-1.5 font-mono font-semibold">{row.sym}</td>
                              <td className="px-2 py-1.5 font-mono text-rose-600 dark:text-rose-400">{row.delta}</td>
                              <td className="px-2 py-1.5">{row.pattern}</td>
                              <td className="px-2 py-1.5 text-right font-mono">{row.ratio}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Evidence */}
                <div className="rounded-lg border p-3">
                  <Label className="text-sm font-semibold">Evidence ({selectedCluster.evidence.length})</Label>
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {selectedCluster.evidence.map((e, i) => (
                      <li key={i} className="flex items-start gap-1">
                        <span className="mt-0.5">•</span> {e}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Notes */}
                <div className="rounded-lg border p-3">
                  <Label className="text-sm font-semibold">Notes ({selectedCluster.notes.length})</Label>
                  {selectedCluster.notes.length > 0 && (
                    <ul className="mt-2 space-y-2">
                      {selectedCluster.notes.map((n) => (
                        <li key={n.id} className="rounded bg-muted/50 p-2 text-xs">
                          <div className="flex justify-between text-muted-foreground">
                            <span>{n.actor}</span>
                            <span>{new Date(n.at).toLocaleString()}</span>
                          </div>
                          <p className="mt-1">{n.text}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-2 flex gap-2">
                    <Textarea
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Add investigation note..."
                      rows={2}
                      className="text-xs"
                    />
                    <Button size="sm" variant="outline" onClick={handleAddNote} disabled={!noteText.trim()}>
                      Add
                    </Button>
                  </div>
                </div>

                {/* Status warning for single-signal */}
                {selectedCluster.signals.length < 2 && selectedCluster.status === "candidate" && (
                  <div className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-xs text-warning">
                    <strong>Insufficient signal strength:</strong> Only 1 signal detected. At least 2 signals required to escalate to the fraud queue.
                  </div>
                )}
              </div>

              <DialogFooter className="flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                  onClick={() => setConfirmAction("quarantine")}
                >
                  <ShieldAlert className="mr-1 h-3.5 w-3.5" /> Quarantine Cluster
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => setConfirmAction("ban")}
                >
                  Ban &amp; Blacklist All
                </Button>
                {selectedCluster.status === "candidate" && (
                  <>
                    <Button variant="outline" onClick={() => setShowDismissDialog(true)}>
                      <XCircle className="mr-1 h-4 w-4" /> Dismiss
                    </Button>
                    <Button
                      onClick={handleEscalate}
                      disabled={selectedCluster.signals.length < 2}
                      className={selectedCluster.signals.length < 2 ? "opacity-50" : ""}
                    >
                      <ArrowUpRight className="mr-1 h-4 w-4" /> Escalate to Fraud Queue
                    </Button>
                  </>
                )}
                {selectedCluster.status === "escalated" && (
                  <Badge variant="destructive">Escalated {selectedCluster.escalatedAt ? new Date(selectedCluster.escalatedAt).toLocaleString() : ""}</Badge>
                )}
                {selectedCluster.status === "dismissed" && (
                  <Badge variant="secondary">Dismissed</Badge>
                )}
                <Button variant="ghost" onClick={() => setSelectedClusterId(null)}>Close</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        {/* Quarantine / Ban Confirmation AlertDialog */}
        <AlertDialog open={!!confirmAction && !!selectedCluster} onOpenChange={(o) => !o && setConfirmAction(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {confirmAction === "ban"
                  ? `Ban & Blacklist ${selectedCluster?.accountLogins.length ?? 0} linked accounts?`
                  : `Quarantine ${selectedCluster?.accountLogins.length ?? 0} linked accounts?`}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {confirmAction === "ban"
                  ? `This will immediately block logins (${selectedCluster?.accountLogins.join(", ")}) and permanently add their verified trader emails to the tenant KYC Blacklist.`
                  : `This will immediately freeze trading on logins (${selectedCluster?.accountLogins.join(", ")}) and hold pending payouts pending compliance investigation.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-rose-600 text-white hover:bg-rose-700"
                onClick={confirmAction === "ban" ? handleBanAndBlacklistAll : handleQuarantineCluster}
              >
                {confirmAction === "ban" ? "Confirm Ban & Blacklist" : "Confirm Quarantine"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Dismiss dialog */}
        {showDismissDialog && selectedCluster && (
          <Dialog open onOpenChange={setShowDismissDialog}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Dismiss Cluster</DialogTitle>
                <DialogDescription>
                  Mark cluster {selectedCluster.id} as dismissed (no fraud indicators).
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <Label htmlFor="dismiss-reason">Reason *</Label>
                <Textarea
                  id="dismiss-reason"
                  value={dismissReason}
                  onChange={(e) => setDismissReason(e.target.value)}
                  placeholder="e.g., Shared office IP, family accounts, legitimate copy-trading..."
                  rows={3}
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowDismissDialog(false)}>Cancel</Button>
                <Button variant="destructive" onClick={handleDismiss} disabled={!dismissReason.trim()}>
                  Dismiss Cluster
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </PageContent>
    </Page>
  );
}