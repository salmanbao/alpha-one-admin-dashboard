"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  useClusterCases,
  addClusterNote,
  dismissCluster,
  escalateCluster,
  signalStrengthLabel,
  type ClusterCase,
  type ClusterSignal,
} from "@/lib/clusters-store";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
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
import {
  Network,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ExternalLink,
  MessageSquarePlus,
  Users,
} from "lucide-react";

const SIGNAL_META: Record<ClusterSignal, { label: string; color: string }> = {
  "ip-overlap": { label: "Shared IP Subnet", color: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300" },
  "method-reuse": { label: "Payout Method Reuse", color: "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300" },
  "mirrored-fills": { label: "Mirrored / Hedged Fills", color: "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300" },
  "shared-referral": { label: "Shared Affiliate Link", color: "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300" },
};

export function AccountLinkageGraphPage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const operatorName = runtime.user?.name ?? "risk-analyst";

  const clusters = useClusterCases(tid);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const [dismissOpen, setDismissOpen] = useState(false);
  const [dismissReason, setDismissReason] = useState("");

  const activeCluster = useMemo<ClusterCase | null>(() => {
    if (clusters.length === 0) return null;
    return clusters.find((c) => c.id === selectedId) ?? clusters[0];
  }, [clusters, selectedId]);

  const multiSignalCount = clusters.filter((c) => c.signals.length >= 2 && c.status === "candidate").length;
  const escalatedCount = clusters.filter((c) => c.status === "escalated").length;
  const linkedAccountsTotal = new Set(clusters.flatMap((c) => c.accountIds)).size;

  const handleAddNote = () => {
    if (!activeCluster || !noteText.trim()) return;
    addClusterNote(activeCluster.id, noteText.trim(), operatorName);
    setNoteText("");
    toast({ title: "Investigation note appended", description: `Added to cluster ${activeCluster.id}.` });
  };

  const handleEscalate = () => {
    if (!activeCluster) return;
    const ok = escalateCluster(activeCluster.id, operatorName);
    if (ok) {
      toast({
        title: "Cluster escalated to Payout Fraud Queue",
        description: `Accounts #${activeCluster.accountLogins.join(", #")} frozen pending compliance review.`,
      });
    } else {
      toast({
        variant: "destructive",
        title: "Escalation blocked",
        description: "Multi-signal confirmation (>= 2 independent signals) is required before escalating.",
      });
    }
  };

  const handleConfirmDismiss = () => {
    if (!activeCluster || !dismissReason.trim()) return;
    dismissCluster(activeCluster.id, dismissReason.trim(), operatorName);
    setDismissReason("");
    setDismissOpen(false);
    toast({ title: "Cluster dismissed", description: `${activeCluster.id} cleared as false positive.` });
  };

  return (
    <Page>
      <PageHeader
        title="Account Linkage & Syndicate Topology"
        description="Interactive graph of linked accounts sharing IPs, payout fingerprints, referral links, or opposite-side hedging."
        icon={Network}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("correlation-clusters")}>
              Cluster Matrix
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("payout-fraud-queue")}>
              Fraud Queue
            </Button>
          </div>
        }
      />

      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Detected Clusters" value={clusters.length} icon={Network} />
          <MetricCard label="Multi-Signal Candidates" value={multiSignalCount} icon={AlertTriangle} tone={multiSignalCount > 0 ? "warning" : "positive"} />
          <MetricCard label="Escalated Syndicates" value={escalatedCount} icon={ShieldAlert} tone={escalatedCount > 0 ? "negative" : "default"} />
          <MetricCard label="Linked Accounts" value={linkedAccountsTotal} icon={Users} />
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left rail: Cluster selector list */}
          <div className="space-y-2 lg:col-span-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-1">
              Syndicate Candidates ({clusters.length})
            </div>
            {clusters.length === 0 ? (
              <div className="rounded-lg border bg-card p-6 text-center text-xs text-muted-foreground">
                No correlated account clusters detected for this tenant.
              </div>
            ) : (
              clusters.map((c) => {
                const isSelected = activeCluster?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full rounded-lg border p-3 text-left transition-all ${
                      isSelected
                        ? "border-emerald-600 bg-emerald-500/5 ring-1 ring-emerald-600/30"
                        : "bg-card hover:border-foreground/30"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold">{c.id}</span>
                      <StatusBadge
                        tone={
                          c.status === "escalated"
                            ? "danger"
                            : c.status === "dismissed"
                              ? "muted"
                              : c.signals.length >= 2
                                ? "warning"
                                : "info"
                        }
                        className="capitalize"
                      >
                        {c.status}
                      </StatusBadge>
                    </div>
                    <div className="mt-1 text-xs text-foreground font-medium truncate">
                      {c.traderNames.join(", ")}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {c.signals.map((sig) => (
                        <Badge key={sig} variant="outline" className="text-[10px]">
                          {SIGNAL_META[sig].label}
                        </Badge>
                      ))}
                    </div>
                    <div className="mt-1.5 text-[11px] text-muted-foreground">
                      {c.accountLogins.length} accounts · {signalStrengthLabel(c.signals).label} strength
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right workspace: SVG Topology + Forensic Controls */}
          <div className="space-y-4 lg:col-span-8">
            {activeCluster ? (
              <>
                <div className="rounded-lg border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b">
                    <div>
                      <h2 className="text-sm font-semibold flex items-center gap-2">
                        Topology Map — <span className="font-mono">{activeCluster.id}</span>
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        {activeCluster.signals.length} overlapping signal vectors across {activeCluster.accountLogins.length} accounts
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {activeCluster.status === "candidate" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setDismissOpen(true)}
                          >
                            <XCircle className="mr-1 h-3.5 w-3.5" /> Dismiss
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={activeCluster.signals.length < 2}
                            title={activeCluster.signals.length < 2 ? "Requires at least 2 independent signals" : undefined}
                            onClick={handleEscalate}
                          >
                            <ShieldAlert className="mr-1 h-3.5 w-3.5" /> Escalate Syndicate
                          </Button>
                        </>
                      )}
                      {activeCluster.status === "escalated" && (
                        <Button size="sm" variant="outline" onClick={() => navigate("payout-fraud-queue")}>
                          <ExternalLink className="mr-1 h-3.5 w-3.5" /> Open Fraud Flag ({activeCluster.fraudFlagId ?? "Active"})
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Interactive SVG Topology Graph */}
                  <div className="mt-3 rounded-lg border bg-muted/20 p-3">
                    <svg
                      viewBox="0 0 640 240"
                      className="w-full h-56"
                      role="img"
                      aria-label={`Account linkage graph for cluster ${activeCluster.id}`}
                    >
                      {/* Edges from hub (320, 120) to each account node */}
                      {activeCluster.accountLogins.map((login, idx) => {
                        const count = activeCluster.accountLogins.length;
                        const angle = ((idx / Math.max(1, count)) * Math.PI * 2) - Math.PI / 2;
                        const rx = 200;
                        const ry = 82;
                        const x = 320 + Math.cos(angle) * rx;
                        const y = 120 + Math.sin(angle) * ry;
                        return (
                          <g key={login}>
                            <line
                              x1={320}
                              y1={120}
                              x2={x}
                              y2={y}
                              stroke={activeCluster.status === "escalated" ? "#e11d48" : "#d97706"}
                              strokeWidth={2}
                              strokeDasharray={activeCluster.signals.length >= 2 ? undefined : "5 4"}
                            />
                            <g
                              className="cursor-pointer"
                              onClick={() => {
                                const tidTarget = activeCluster.traderIds[idx];
                                if (tidTarget) navigate("trader-detail", { id: tidTarget });
                              }}
                            >
                              <rect
                                x={x - 68}
                                y={y - 22}
                                width={136}
                                height={44}
                                rx={8}
                                fill="hsl(var(--card))"
                                stroke="hsl(var(--border))"
                                strokeWidth={1.5}
                              />
                              <text
                                x={x}
                                y={y - 3}
                                textAnchor="middle"
                                className="fill-foreground text-[11px] font-mono font-bold"
                              >
                                #{login}
                              </text>
                              <text
                                x={x}
                                y={y + 13}
                                textAnchor="middle"
                                className="fill-muted-foreground text-[10px]"
                              >
                                {(activeCluster.traderNames[idx] ?? "Trader").slice(0, 18)}
                              </text>
                            </g>
                          </g>
                        );
                      })}
                      {/* Central Syndicate Correlation Hub */}
                      <circle
                        cx={320}
                        cy={120}
                        r={38}
                        fill={activeCluster.status === "escalated" ? "#ffe4e6" : "#fef3c7"}
                        stroke={activeCluster.status === "escalated" ? "#e11d48" : "#d97706"}
                        strokeWidth={2}
                      />
                      <text x={320} y={116} textAnchor="middle" className="fill-foreground text-[11px] font-bold">
                        {activeCluster.signals.length} Signals
                      </text>
                      <text x={320} y={131} textAnchor="middle" className="fill-muted-foreground text-[10px]">
                        {activeCluster.accountLogins.length} Accounts
                      </text>
                    </svg>
                  </div>

                  {/* Evidence & Signal Breakdown */}
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <div className="text-xs font-semibold">Correlated Signals</div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeCluster.signals.map((s) => (
                          <span key={s} className={`rounded-md border px-2 py-1 text-[11px] font-medium ${SIGNAL_META[s].color}`}>
                            {SIGNAL_META[s].label}
                          </span>
                        ))}
                      </div>
                      <div className="text-xs font-semibold pt-2">Forensic Evidence Log</div>
                      <ul className="space-y-1 text-xs text-muted-foreground">
                        {activeCluster.evidence.map((ev, i) => (
                          <li key={i} className="rounded bg-muted/40 px-2.5 py-1.5 font-mono text-[11px] text-foreground">
                            • {ev}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-semibold">Analyst Notes ({activeCluster.notes.length})</div>
                      <div className="max-h-36 space-y-1.5 overflow-y-auto">
                        {activeCluster.notes.length === 0 ? (
                          <p className="text-xs text-muted-foreground">No analyst notes yet.</p>
                        ) : (
                          activeCluster.notes.map((n) => (
                            <div key={n.id} className="rounded border bg-muted/30 p-2 text-xs">
                              <div className="flex justify-between text-[10px] text-muted-foreground">
                                <span className="font-semibold text-foreground">{n.actor}</span>
                                <span>{new Date(n.at).toLocaleString()}</span>
                              </div>
                              <p className="mt-0.5">{n.text}</p>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="flex gap-2 pt-1">
                        <Textarea
                          value={noteText}
                          onChange={(e) => setNoteText(e.target.value)}
                          placeholder="Record correlation finding (e.g. opposite XAUUSD lots within 400ms)..."
                          rows={2}
                          className="text-xs"
                        />
                        <Button size="sm" variant="outline" className="shrink-0 self-end" onClick={handleAddNote} disabled={!noteText.trim()}>
                          <MessageSquarePlus className="mr-1 h-3.5 w-3.5" /> Add Note
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-lg border bg-card p-8 text-center text-xs text-muted-foreground">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600 mb-2" />
                No active linkage clusters to inspect.
              </div>
            )}
          </div>
        </div>

        <AlertDialog open={dismissOpen} onOpenChange={setDismissOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Dismiss Syndicate Cluster {activeCluster?.id}?</AlertDialogTitle>
              <AlertDialogDescription>
                Dismissing marks this cluster as benign (e.g., household members verified via KYC). Provide an audit reason.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="py-2 space-y-1.5">
              <Label htmlFor="dismiss-cluster-reason" className="text-xs">Dismissal Justification (Required)</Label>
              <Textarea
                id="dismiss-cluster-reason"
                value={dismissReason}
                onChange={(e) => setDismissReason(e.target.value)}
                placeholder="e.g. Co-located corporate office IP verified across separate KYC passports"
                rows={2}
                className="text-xs"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleConfirmDismiss} disabled={!dismissReason.trim()}>
                Confirm Dismissal
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
