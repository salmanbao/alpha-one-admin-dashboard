"use client";

/**
 * Payout Split-Payment & Treasury Batch Disbursement Run Panel.
 * Persists batches under `pfaas:demo:payout-batches` (registered in DEMO_STORES).
 */

import { useMemo, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { applyPayoutDecision } from "@/modules/payouts/payout-store";
import type { Payout } from "@/lib/platform/mock-data";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Layers,
  Plus,
  Split,
} from "lucide-react";

type RailName = "Rise" | "Match2Pay USDT-TRC20" | "Bank Wire";
type BatchStatus = "Draft" | "Exported" | "Dispatched" | "Settled";

const batchRowSchema = z.object({
  id: z.string(),
  payoutRef: z.string(),
  traderName: z.string(),
  amount: z.number(),
  rail: z.enum(["Rise", "Match2Pay USDT-TRC20", "Bank Wire"]),
  trancheLabel: z.string().optional(),
  status: z.enum(["queued", "settled", "bounced"]),
  bounceReason: z.string().optional(),
});

const batchSchema = z.object({
  id: z.string(),
  name: z.string(),
  rail: z.enum(["Rise", "Match2Pay USDT-TRC20", "Bank Wire"]),
  status: z.enum(["Draft", "Exported", "Dispatched", "Settled"]),
  createdAt: z.string(),
  rows: z.array(batchRowSchema),
});

const batchesSchema = z.array(batchSchema);
type DisbursementBatch = z.infer<typeof batchSchema>;

const SLOT = "payout-batches";

const DEFAULT_BATCHES: DisbursementBatch[] = [
  {
    id: "BAT-2026-041",
    name: "Weekly Rise Settlement — Tranche A",
    rail: "Rise",
    status: "Dispatched",
    createdAt: "2026-12-14T09:00:00.000Z",
    rows: [
      { id: "r-1", payoutRef: "PO-2026-001", traderName: "Liam Smith", amount: 4200, rail: "Rise", status: "queued" },
      { id: "r-2", payoutRef: "PO-2026-004", traderName: "Olivia Garcia", amount: 2850, rail: "Rise", status: "queued" },
    ],
  },
  {
    id: "BAT-2026-042",
    name: "Match2Pay USDT-TRC20 Express Run",
    rail: "Match2Pay USDT-TRC20",
    status: "Draft",
    createdAt: "2026-12-15T11:30:00.000Z",
    rows: [
      { id: "r-3", payoutRef: "PO-2026-007", traderName: "Noah Chen", amount: 6400, rail: "Match2Pay USDT-TRC20", status: "queued" },
    ],
  },
];

const NEXT_STATUS: Record<BatchStatus, BatchStatus | null> = {
  Draft: "Exported",
  Exported: "Dispatched",
  Dispatched: "Settled",
  Settled: null,
};

export function DisbursementBatchesPanel({
  payouts,
  currency,
  actor,
}: {
  payouts: Payout[];
  currency: string;
  actor: string;
}) {
  const [batches, setBatches] = useState<DisbursementBatch[]>(() =>
    loadDemoState(SLOT, batchesSchema, DEFAULT_BATCHES),
  );
  const [selectedRail, setSelectedRail] = useState<RailName>("Rise");

  // Split-payment modal
  const [splitTarget, setSplitTarget] = useState<Payout | null>(null);
  const [railA, setRailA] = useState<RailName>("Rise");
  const [railB, setRailB] = useState<RailName>("Match2Pay USDT-TRC20");
  const [pctA, setPctA] = useState("60");

  const persist = (next: DisbursementBatch[]) => {
    setBatches(next);
    saveDemoState(SLOT, next);
  };

  const approvedPayouts = useMemo(
    () => payouts.filter((p) => p.status === "approved" || p.status === "processing"),
    [payouts],
  );

  const createBatchFromApproved = () => {
    const candidates = approvedPayouts.slice(0, 6);
    if (candidates.length === 0) {
      toast({
        title: "No approved payouts ready",
        description: "Approve one or more pending withdrawals first to bundle a treasury batch.",
        variant: "destructive",
      });
      return;
    }
    const id = `BAT-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    const nextBatch: DisbursementBatch = {
      id,
      name: `${selectedRail} Disbursement Run (${new Date().toLocaleDateString()})`,
      rail: selectedRail,
      status: "Draft",
      createdAt: new Date().toISOString(),
      rows: candidates.map((p, idx) => ({
        id: `${id}-r${idx}`,
        payoutRef: p.reference,
        traderName: p.traderName,
        amount: p.amount,
        rail: selectedRail,
        status: "queued",
      })),
    };
    persist([nextBatch, ...batches]);
    recordAudit({
      action: "Created treasury disbursement batch",
      entity: "payout-batch",
      entityId: id,
      summary: `${actor} grouped ${candidates.length} payout(s) on ${selectedRail} (${formatCurrency(candidates.reduce((s, p) => s + p.amount, 0), currency)}).`,
      module: "payouts",
    });
    toast({
      title: `Batch ${id} created`,
      description: `Grouped ${candidates.length} payout(s) for ${selectedRail}.`,
    });
  };

  const handleConfirmSplit = () => {
    if (!splitTarget) return;
    const ratio = Math.min(90, Math.max(10, Number(pctA) || 50));
    const amtA = Math.round((splitTarget.amount * ratio) / 100);
    const amtB = Math.max(1, splitTarget.amount - amtA);
    const id = `BAT-SPL-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const splitBatch: DisbursementBatch = {
      id,
      name: `Split Payment · ${splitTarget.reference} (${splitTarget.traderName})`,
      rail: railA,
      status: "Draft",
      createdAt: new Date().toISOString(),
      rows: [
        {
          id: `${id}-t1`,
          payoutRef: splitTarget.reference,
          traderName: splitTarget.traderName,
          amount: amtA,
          rail: railA,
          trancheLabel: `Tranche 1 (${ratio}% · ${railA})`,
          status: "queued",
        },
        {
          id: `${id}-t2`,
          payoutRef: splitTarget.reference,
          traderName: splitTarget.traderName,
          amount: amtB,
          rail: railB,
          trancheLabel: `Tranche 2 (${100 - ratio}% · ${railB})`,
          status: "queued",
        },
      ],
    };
    persist([splitBatch, ...batches]);
    recordAudit({
      action: "Split payout across 2 rails",
      entity: "payout",
      entityId: splitTarget.reference,
      summary: `${splitTarget.traderName} ${formatCurrency(splitTarget.amount, currency)} split → ${formatCurrency(amtA, currency)} (${railA}) + ${formatCurrency(amtB, currency)} (${railB}).`,
      module: "payouts",
    });
    toast({
      title: "Payout split into 2 tranches",
      description: `${formatCurrency(amtA, currency)} via ${railA} + ${formatCurrency(amtB, currency)} via ${railB}.`,
    });
    setSplitTarget(null);
  };

  const advanceBatchStatus = (batch: DisbursementBatch) => {
    const nextStatus = NEXT_STATUS[batch.status];
    if (!nextStatus) return;
    const nextBatches = batches.map((b) =>
      b.id === batch.id
        ? {
            ...b,
            status: nextStatus,
            rows:
              nextStatus === "Settled"
                ? b.rows.map((r) => (r.status === "queued" ? { ...r, status: "settled" as const } : r))
                : b.rows,
          }
        : b,
    );
    persist(nextBatches);
    if (nextStatus === "Exported") {
      exportToCsv(
        batch.rows,
        [
          { key: "payoutRef", header: "Payout Ref", value: (r) => r.payoutRef },
          { key: "traderName", header: "Trader", value: (r) => r.traderName },
          { key: "rail", header: "Rail", value: (r) => r.rail },
          { key: "amount", header: "Amount", value: (r) => r.amount },
          { key: "tranche", header: "Tranche", value: (r) => r.trancheLabel ?? "Full" },
        ],
        `${batch.id.toLowerCase()}-disbursement.csv`,
      );
    }
    if (nextStatus === "Settled") {
      for (const r of batch.rows) {
        if (r.status === "queued") {
          applyPayoutDecision(r.payoutRef, "paid", {
            operatorName: actor,
            providerTransactionId: `${batch.id}-${r.id}`,
          });
        }
      }
    }
    recordAudit({
      action: `Advanced disbursement batch to ${nextStatus}`,
      entity: "payout-batch",
      entityId: batch.id,
      summary: `${batch.name}: ${batch.status} → ${nextStatus} (${batch.rows.length} rows).`,
      module: "payouts",
    });
    toast({
      title: `Batch ${batch.id} → ${nextStatus}`,
      description:
        nextStatus === "Settled"
          ? "All non-bounced rows marked Paid & synced to Trader Portal."
          : `Batch status updated to ${nextStatus}.`,
    });
  };

  const markRowBounced = (batchId: string, rowId: string, payoutRef: string) => {
    const reason = "Beneficiary bank / wallet bounce (treasury return)";
    const next = batches.map((b) =>
      b.id === batchId
        ? {
            ...b,
            rows: b.rows.map((r) =>
              r.id === rowId ? { ...r, status: "bounced" as const, bounceReason: reason } : r,
            ),
          }
        : b,
    );
    persist(next);
    applyPayoutDecision(payoutRef, "failed", { reason, operatorName: actor });
    toast({
      title: "Row marked bounced (payout.failed)",
      description: `${payoutRef} flagged failed and routed to exception queue.`,
      variant: "destructive",
    });
  };

  return (
    <div className="space-y-4">
      {/* Batch Builder Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <Layers className="h-4 w-4 text-primary" />
            Treasury Disbursement Batches &amp; Split-Payment Runs
          </h2>
          <p className="text-xs text-muted-foreground">
            Bundle approved withdrawals by settlement rail, split large payouts across 2 rails, export CSVs, and handle bounced rows.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedRail} onValueChange={(v) => setSelectedRail(v as RailName)}>
            <SelectTrigger className="h-8 w-48 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Rise">Rise</SelectItem>
              <SelectItem value="Match2Pay USDT-TRC20">Match2Pay USDT-TRC20</SelectItem>
              <SelectItem value="Bank Wire">Bank Wire</SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" onClick={createBatchFromApproved}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Bundle Approved ({approvedPayouts.length})
          </Button>
        </div>
      </div>

      {/* Large Approved Payouts Ready for Split */}
      {approvedPayouts.length > 0 ? (
        <div className="rounded-lg border bg-card p-4 space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Split Large Approved Payout Across 2 Rails
          </p>
          <div className="flex flex-wrap gap-2">
            {approvedPayouts.slice(0, 5).map((p) => (
              <Button
                key={p.id}
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => setSplitTarget(p)}
              >
                <Split className="mr-1.5 h-3.5 w-3.5" />
                Split {p.reference} · {p.traderName} ({formatCurrency(p.amount, currency)})
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Active & Historical Batches */}
      <div className="space-y-3">
        {batches.map((b) => {
          const total = b.rows.reduce((s, r) => s + r.amount, 0);
          const nextStep = NEXT_STATUS[b.status];
          return (
            <div key={b.id} className="rounded-lg border bg-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold">{b.id}</span>
                    <Badge variant="outline" className="text-[10px]">{b.rail}</Badge>
                    <Badge
                      variant={b.status === "Settled" ? "secondary" : "default"}
                      className="text-[10px]"
                    >
                      {b.status}
                    </Badge>
                    <span className="text-sm font-semibold">{b.name}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {b.rows.length} line item(s) · Total{" "}
                    <strong className="text-foreground">{formatCurrency(total, currency)}</strong> · Created{" "}
                    {new Date(b.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {nextStep ? (
                    <Button size="sm" onClick={() => advanceBatchStatus(b)}>
                      {nextStep === "Exported" ? (
                        <Download className="mr-1 h-3.5 w-3.5" />
                      ) : nextStep === "Settled" ? (
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                      ) : (
                        <ArrowRight className="mr-1 h-3.5 w-3.5" />
                      )}
                      Advance to {nextStep}
                    </Button>
                  ) : (
                    <Badge variant="secondary" className="text-xs">
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-emerald-600" /> Settled
                    </Badge>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-left text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Payout Ref</th>
                      <th className="px-3 py-2 font-medium">Trader</th>
                      <th className="px-3 py-2 font-medium">Rail / Tranche</th>
                      <th className="px-3 py-2 font-medium text-right">Amount</th>
                      <th className="px-3 py-2 font-medium">Row Status</th>
                      <th className="px-3 py-2 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {b.rows.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2 font-mono font-medium">{r.payoutRef}</td>
                        <td className="px-3 py-2">{r.traderName}</td>
                        <td className="px-3 py-2">{r.trancheLabel ?? r.rail}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">
                          {formatCurrency(r.amount, currency)}
                        </td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={
                              r.status === "bounced"
                                ? "destructive"
                                : r.status === "settled"
                                  ? "secondary"
                                  : "outline"
                            }
                            className="text-[10px] capitalize"
                          >
                            {r.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right">
                          {r.status !== "bounced" ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[11px] text-rose-600 hover:text-rose-700"
                              onClick={() => markRowBounced(b.id, r.id, r.payoutRef)}
                            >
                              <AlertTriangle className="mr-1 h-3 w-3" /> Mark Bounced
                            </Button>
                          ) : (
                            <span className="text-[10px] text-rose-600">payout.failed emitted</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>

      {/* Split-Payment Modal */}
      <Dialog open={!!splitTarget} onOpenChange={(o) => !o && setSplitTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Split Payout Across 2 Rails</DialogTitle>
            <DialogDescription>
              {splitTarget
                ? `Divide ${splitTarget.reference} (${formatCurrency(splitTarget.amount, currency)}) into 2 settlement tranches.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Tranche 1 Rail</Label>
                <Select value={railA} onValueChange={(v) => setRailA(v as RailName)}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Rise">Rise</SelectItem>
                    <SelectItem value="Match2Pay USDT-TRC20">Match2Pay USDT-TRC20</SelectItem>
                    <SelectItem value="Bank Wire">Bank Wire</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tranche 2 Rail</Label>
                <Select value={railB} onValueChange={(v) => setRailB(v as RailName)}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Rise">Rise</SelectItem>
                    <SelectItem value="Match2Pay USDT-TRC20">Match2Pay USDT-TRC20</SelectItem>
                    <SelectItem value="Bank Wire">Bank Wire</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Tranche 1 Allocation (%)</Label>
              <Input
                type="number"
                min={10}
                max={90}
                value={pctA}
                onChange={(e) => setPctA(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSplitTarget(null)}>Cancel</Button>
            <Button onClick={handleConfirmSplit}>Create Split Batch</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
