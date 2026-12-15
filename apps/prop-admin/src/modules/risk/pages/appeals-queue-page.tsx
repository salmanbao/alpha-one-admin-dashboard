"use client";

/**
 * Appeals Queue & Side-by-Side Breach Appeal Split-View (R9 W1 + Audit Upgrade).
 *
 * When an appeal is selected:
 *   • Left pane  — Trader dispute notes, evidence attachments, claim summary,
 *                  rule threshold vs. observed, and Approve/Reverse Breach vs.
 *                  Uphold Breach verdict controls.
 *   • Right pane — Exact Tick/Trade Breach Snapshot with SVG equity-vs-floor
 *                  trajectory chart, triggering tick highlight, bridge latency
 *                  & slippage telemetry, and liquidated positions table.
 */

import { useState } from "react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { usePlatform, useRouter } from "@/lib/platform/platform-context";
import {
  breachToReverse,
  decideAppeal,
  useAppeals,
  type Appeal,
  type AppealVerdict,
  type BreachTelemetrySnapshot,
} from "@/lib/appeals-store";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Gauge,
  Paperclip,
  Scale,
  XCircle,
} from "lucide-react";

const STATUS_BADGE: Record<
  Appeal["status"],
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  open: { label: "Open", variant: "destructive" },
  "under-review": { label: "Under review", variant: "secondary" },
  accepted: { label: "Reversed (Accepted)", variant: "default" },
  rejected: { label: "Upheld (Rejected)", variant: "outline" },
};

const KIND_LABEL: Record<Appeal["kind"], string> = {
  "outage-claim": "Outage claim",
  "breach-dispute": "Breach dispute",
};

function fmt(v: string): string {
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : new Date(t).toLocaleString();
}

export function AppealsQueuePage() {
  const { runtime } = usePlatform();
  const { navigate } = useRouter();
  const tid = runtime.tenant?.id ?? "platform";
  const appeals = useAppeals();

  const [filter, setFilter] = useState<"all" | "open" | "decided">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{ appeal: Appeal; verdict: AppealVerdict } | null>(null);
  const [reason, setReason] = useState("");

  const rows = appeals.filter((a) =>
    filter === "all"
      ? true
      : filter === "open"
        ? a.status === "open" || a.status === "under-review"
        : a.status === "accepted" || a.status === "rejected",
  );
  const openCount = appeals.filter((a) => a.status === "open").length;

  const selected: Appeal | null =
    (selectedId ? rows.find((r) => r.id === selectedId) : undefined) ?? rows[0] ?? null;

  function confirmVerdict(): void {
    if (!deciding) return;
    if (reason.trim().length < 5) {
      toast({
        title: "Reason required",
        description: "Verdicts must state why (min 5 chars) — the trader sees this reason.",
        variant: "destructive",
      });
      return;
    }
    const done = decideAppeal(tid, deciding.appeal.id, deciding.verdict, reason);
    if (done) {
      const reversed = deciding.verdict === "accepted" ? breachToReverse(done) : undefined;
      toast({
        title:
          deciding.verdict === "accepted"
            ? "Appeal approved — breach reversed"
            : "Breach upheld — appeal rejected",
        description: reversed
          ? `${done.id} decided — breach ${reversed.id} reversed; trader notified.`
          : `${done.id} decided — trader notified with your reason.`,
      });
    }
    setDeciding(null);
    setReason("");
  }

  function openVerdict(a: Appeal, verdict: AppealVerdict): void {
    setReason("");
    setDeciding({ appeal: a, verdict });
  }

  const pendingBreach = deciding?.verdict === "accepted" ? breachToReverse(deciding.appeal) : undefined;
  const selectedBreach = selected?.evidence.breachAlertId ? breachToReverse(selected) : undefined;
  const snapshot = selected?.evidence.breachSnapshot;

  return (
    <Page>
      <PageHeader
        title="Breach Appeals & Split-View Adjudication"
        description="Inspect trader dispute claims side-by-side against exact tick/trade breach telemetry, bridge latency, and liquidated positions."
        icon={Scale}
      />
      <PageContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <MetricCard label="Total appeals" value={String(appeals.length)} icon={Scale} />
          <MetricCard label="Open queue" value={String(openCount)} icon={AlertTriangle} tone={openCount > 0 ? "warning" : "positive"} />
          <MetricCard
            label="Breaches Reversed"
            value={String(appeals.filter((a) => a.status === "accepted").length)}
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="Breaches Upheld"
            value={String(appeals.filter((a) => a.status === "rejected").length)}
            icon={XCircle}
          />
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2">
          {(["all", "open", "decided"] as const).map((f) => (
            <Button
              key={f}
              size="sm"
              variant={filter === f ? "default" : "outline"}
              className="h-8 text-xs"
              onClick={() => setFilter(f)}
            >
              {f === "all" ? `All (${appeals.length})` : f === "open" ? `Open (${openCount})` : "Decided"}
            </Button>
          ))}
          <button
            type="button"
            onClick={() => navigate("risk-rule-engine")}
            className="ml-auto text-xs font-medium text-primary hover:underline"
          >
            Rule versions →
          </button>
        </div>

        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            No appeals in this filter.
          </div>
        ) : (
          <>
            {/* Compact Queue Selector Strip */}
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {rows.map((a) => {
                const isSelected = selected?.id === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedId(a.id)}
                    className={`rounded-xl border p-3 text-left transition-all ${
                      isSelected
                        ? "border-primary bg-primary/5 ring-2 ring-primary/30"
                        : "bg-card hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-foreground">{a.id}</span>
                      <Badge variant={STATUS_BADGE[a.status].variant} className="text-[10px]">
                        {STATUS_BADGE[a.status].label}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate text-xs font-semibold text-foreground">
                      {a.traderId}{" "}
                      <span className="font-mono font-normal text-muted-foreground">
                        ({a.accountId})
                      </span>
                    </p>
                    <p className="mt-0.5 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{KIND_LABEL[a.kind]}</span>
                      <span className="font-mono">
                        {a.evidence.breachSnapshot?.symbol ?? a.evidence.ruleId ?? "—"}
                      </span>
                    </p>
                  </button>
                );
              })}
            </div>

            {/* True Side-by-Side Breach Appeal Split-View */}
            {selected ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {/* LEFT PANE: Trader Dispute Notes, Evidence Attachments, Claim Summary & Verdict Controls */}
                <section className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs space-y-4">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-foreground">
                            {selected.id}
                          </span>
                          <Badge variant="secondary" className="text-[10px]">
                            {KIND_LABEL[selected.kind]}
                          </Badge>
                          <Badge variant={STATUS_BADGE[selected.status].variant} className="text-[10px]">
                            {STATUS_BADGE[selected.status].label}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Trader <strong className="text-foreground">{selected.traderId}</strong> · Account{" "}
                          <span className="font-mono text-foreground">{selected.accountId}</span> · Opened{" "}
                          {fmt(selected.openedAt)}
                        </p>
                      </div>
                    </div>

                    {/* Rule Citation Summary */}
                    <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Rule &amp; Claim Summary
                      </p>
                      {selected.evidence.ruleId ? (
                        <p className="text-foreground">
                          Rule <code className="rounded bg-muted px-1 font-mono">{selected.evidence.ruleId}</code>
                          {typeof selected.evidence.threshold === "number" &&
                          typeof selected.evidence.observed === "number" ? (
                            <span>
                              {" "}— Limit <strong>{selected.evidence.threshold}%</strong> vs. Observed{" "}
                              <strong className="text-rose-600 dark:text-rose-400">
                                {selected.evidence.observed}%
                              </strong>
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                      <p className="text-muted-foreground">{selected.notes ?? "No summary supplied."}</p>
                      {selectedBreach ? (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          Linked Risk Alert: {selectedBreach.id} ({selectedBreach.ruleName})
                        </p>
                      ) : null}
                    </div>

                    {/* Trader Dispute Notes */}
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <FileText className="h-3.5 w-3.5 text-primary" />
                        Trader Dispute Statement
                      </p>
                      <div className="rounded-lg border bg-background p-3 text-xs leading-relaxed text-foreground">
                        {snapshot?.traderClaimNotes ?? selected.notes ?? "—"}
                      </div>
                    </div>

                    {/* Trader Evidence Attachments */}
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
                        Submitted Evidence Attachments ({snapshot?.traderAttachments.length ?? 0})
                      </p>
                      {snapshot?.traderAttachments.length ? (
                        <div className="space-y-1.5">
                          {snapshot.traderAttachments.map((att) => (
                            <div
                              key={att.id}
                              className="flex items-center justify-between rounded-lg border bg-muted/20 px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Badge variant="outline" className="text-[9px] uppercase">
                                  {att.kind}
                                </Badge>
                                <span className="truncate font-mono text-foreground">{att.name}</span>
                              </div>
                              <span className="shrink-0 text-[11px] text-muted-foreground">{att.size}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">No files attached.</p>
                      )}
                    </div>

                    {/* Existing Verdict Readout */}
                    {selected.verdictReason ? (
                      <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
                        <p className="font-bold uppercase tracking-wider text-primary">
                          Recorded Verdict ({STATUS_BADGE[selected.status].label})
                        </p>
                        <p className="mt-1 text-foreground">{selected.verdictReason}</p>
                        {selected.decidedAt ? (
                          <p className="mt-1 text-[10px] text-muted-foreground">
                            Decided {fmt(selected.decidedAt)}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {/* Verdict Action Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                    <span className="text-[11px] text-muted-foreground">
                      {selected.status === "open"
                        ? "Decision writes to audit trail & trader inbox."
                        : "Appeal adjudication complete."}
                    </span>
                    {selected.status === "open" ? (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 text-xs text-rose-700 hover:bg-rose-500/10 dark:text-rose-400"
                          onClick={() => openVerdict(selected, "rejected")}
                        >
                          <XCircle className="h-3.5 w-3.5" /> Uphold Breach
                        </Button>
                        <Button
                          size="sm"
                          className="gap-1.5 text-xs"
                          onClick={() => openVerdict(selected, "accepted")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Reverse Breach
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </section>

                {/* RIGHT PANE: Exact Tick/Trade Breach Snapshot Telemetry */}
                <section className="rounded-xl border bg-card p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b pb-3">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                        <Activity className="h-4 w-4 text-rose-600" />
                        Exact Tick / Trade Breach Snapshot
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Server-side bridge telemetry captured at liquidation timestamp.
                      </p>
                    </div>
                    {snapshot ? (
                      <Badge variant="outline" className="font-mono text-xs font-bold">
                        {snapshot.symbol} @ {snapshot.triggerTickPrice}
                      </Badge>
                    ) : null}
                  </div>

                  {snapshot ? (
                    <>
                      {/* Telemetry Metrics Strip */}
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <div className="rounded-lg border bg-muted/25 p-2.5">
                          <span className="text-[10px] uppercase text-muted-foreground">
                            Equity at Breach
                          </span>
                          <p className="mt-0.5 font-mono text-xs font-bold text-rose-600 dark:text-rose-400">
                            {formatCurrencyValue(snapshot.equityAtBreach, "USD")}
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/25 p-2.5">
                          <span className="text-[10px] uppercase text-muted-foreground">
                            Drawdown Floor
                          </span>
                          <p className="mt-0.5 font-mono text-xs font-bold text-foreground">
                            {formatCurrencyValue(snapshot.drawdownFloor, "USD")}
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/25 p-2.5">
                          <span className="flex items-center gap-1 text-[10px] uppercase text-muted-foreground">
                            <Gauge className="h-3 w-3" /> Bridge Latency
                          </span>
                          <p
                            className={`mt-0.5 font-mono text-xs font-bold ${
                              snapshot.bridgeLatencyMs > 200
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-emerald-600 dark:text-emerald-400"
                            }`}
                          >
                            {snapshot.bridgeLatencyMs} ms
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/25 p-2.5">
                          <span className="text-[10px] uppercase text-muted-foreground">
                            Fill Slippage
                          </span>
                          <p
                            className={`mt-0.5 font-mono text-xs font-bold ${
                              snapshot.slippagePips > 5
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-600 dark:text-emerald-400"
                            }`}
                          >
                            {snapshot.slippagePips} pips
                          </p>
                        </div>
                      </div>

                      {/* SVG Equity-vs-Floor Trajectory Chart with Triggering Tick Highlight */}
                      <div className="rounded-lg border bg-background p-3">
                        <div className="mb-1.5 flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-foreground">
                            Equity vs. Breach Floor Trajectory
                          </span>
                          <span className="font-mono text-[10px] text-rose-600 dark:text-rose-400">
                            ● Red marker = Triggering tick ({snapshot.triggerTickPrice})
                          </span>
                        </div>
                        <BreachSnapshotChart snapshot={snapshot} />
                      </div>

                      {/* Liquidated Positions Table */}
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-foreground">
                          Positions Liquidated at Breach ({snapshot.openPositionsAtLiquidation.length})
                        </p>
                        <div className="overflow-x-auto rounded-lg border">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-muted/50 text-[10px] uppercase tracking-wider text-muted-foreground">
                              <tr>
                                <th className="px-2.5 py-2">Ticket</th>
                                <th className="px-2.5 py-2">Symbol</th>
                                <th className="px-2.5 py-2">Side</th>
                                <th className="px-2.5 py-2 text-right">Lots</th>
                                <th className="px-2.5 py-2 text-right">Entry → Liq.</th>
                                <th className="px-2.5 py-2 text-right">P&amp;L</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {snapshot.openPositionsAtLiquidation.map((pos) => (
                                <tr key={pos.ticket}>
                                  <td className="px-2.5 py-2 font-mono font-medium">{pos.ticket}</td>
                                  <td className="px-2.5 py-2 font-mono">{pos.symbol}</td>
                                  <td className="px-2.5 py-2 uppercase font-semibold">
                                    <span className={pos.side === "buy" ? "text-emerald-600" : "text-rose-600"}>
                                      {pos.side}
                                    </span>
                                  </td>
                                  <td className="px-2.5 py-2 text-right font-mono">{pos.lots}</td>
                                  <td className="px-2.5 py-2 text-right font-mono text-[11px]">
                                    {pos.entryPrice} → {pos.liquidationPrice}
                                  </td>
                                  <td className="px-2.5 py-2 text-right font-mono font-semibold text-rose-600 dark:text-rose-400">
                                    {formatCurrencyValue(pos.pnlUsd, "USD")}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
                      No automated tick snapshot attached to this appeal. Trade refs:{" "}
                      {selected.evidence.tradeRefs.join(", ") || "none"}.
                    </div>
                  )}
                </section>
              </div>
            ) : null}
          </>
        )}
      </PageContent>

      {/* Verdict confirm modal */}
      <Dialog
        open={!!deciding}
        onOpenChange={(o) => {
          if (!o) setDeciding(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {deciding?.verdict === "accepted"
                ? "Approve Appeal & Reverse Breach"
                : "Uphold Breach & Reject Appeal"}{" "}
              — {deciding?.appeal.id}
            </DialogTitle>
            <DialogDescription>
              {deciding?.verdict === "accepted"
                ? "The trader receives your explanation in their inbox and the disputed breach is reversed."
                : "The trader receives your explanation in their inbox; the breach remains in effect."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {deciding?.verdict === "accepted" && (
              <div className="rounded-md border p-3 text-xs">
                {pendingBreach ? (
                  <>
                    <span className="font-semibold">Will reverse breach {pendingBreach.id}</span>{" "}
                    <span className="text-muted-foreground">
                      ({pendingBreach.ruleName} — {pendingBreach.accountLogin ?? pendingBreach.accountId})
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    Marks appeal accepted and notifies trader to resume evaluation/funded standing.
                  </span>
                )}
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold" htmlFor="verdict-reason">
                Verdict reason (required — shown to the trader)
              </label>
              <Textarea
                id="verdict-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Bridge latency spike (312ms) confirmed in LD4 logs — daily loss breach reversed."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDeciding(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant={deciding?.verdict === "rejected" ? "destructive" : "default"}
              onClick={confirmVerdict}
            >
              {deciding?.verdict === "accepted" ? "Confirm Reversal" : "Confirm Uphold Breach"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

function BreachSnapshotChart({ snapshot }: { snapshot: BreachTelemetrySnapshot }) {
  const pts = snapshot.tickSeries;
  const w = 520;
  const h = 165;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 26;

  const vals = pts.flatMap((p) => [p.equity, p.floor]);
  const minV = Math.min(...vals) * 0.996;
  const maxV = Math.max(...vals) * 1.004;
  const span = Math.max(1, maxV - minV);
  const count = Math.max(2, pts.length);

  const xOf = (i: number) => padL + (i / (count - 1)) * (w - padL - padR);
  const yOf = (v: number) => padT + (1 - (v - minV) / span) * (h - padT - padB);

  const eqPath = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yOf(p.equity).toFixed(1)}`)
    .join(" ");
  const floorPath = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yOf(p.floor).toFixed(1)}`)
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-40 w-full overflow-visible"
      role="img"
      aria-label={`Breach tick trajectory for ${snapshot.symbol}`}
    >
      {[maxV, (maxV + minV) / 2, minV].map((v, i) => (
        <g key={i}>
          <line
            x1={padL}
            x2={w - padR}
            y1={yOf(v)}
            y2={yOf(v)}
            stroke="currentColor"
            strokeOpacity={0.12}
            strokeDasharray="3 3"
          />
          <text x={padL - 8} y={yOf(v) + 3} textAnchor="end" fontSize="10" fill="currentColor" opacity={0.6}>
            ${(v / 1000).toFixed(1)}k
          </text>
        </g>
      ))}
      <path d={floorPath} fill="none" stroke="#e11d48" strokeWidth="1.75" strokeDasharray="5 3" />
      <path d={eqPath} fill="none" stroke="#0f766e" strokeWidth="2.5" strokeLinecap="round" />
      {pts.map((p, i) => (
        <g key={p.ts}>
          <circle
            cx={xOf(i)}
            cy={yOf(p.equity)}
            r={p.isTrigger ? 5.5 : 3}
            fill={p.isTrigger ? "#e11d48" : "#0f766e"}
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          <text
            x={xOf(i)}
            y={h - 6}
            textAnchor="middle"
            fontSize="9.5"
            fill="currentColor"
            opacity={p.isTrigger ? 1 : 0.6}
            fontWeight={p.isTrigger ? "700" : "400"}
          >
            {p.ts}
          </text>
        </g>
      ))}
    </svg>
  );
}
