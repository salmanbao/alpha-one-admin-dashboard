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
import { Checkbox } from "@/components/ui/checkbox";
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
  Hash,
  Layers,
  Plus,
  ShieldCheck,
  Split,
  XCircle,
} from "lucide-react";

type RailName = "Rise" | "Match2Pay USDT-TRC20" | "Bank Wire";
type BatchStatus = "Draft" | "Exported" | "Dispatched" | "Settled" | "Cancelled";

const batchRowSchema = z.object({
  id: z.string(),
  payoutRef: z.string(),
  traderName: z.string(),
  amount: z.number(),
  rail: z.enum(["Rise", "Match2Pay USDT-TRC20", "Bank Wire"]),
  trancheLabel: z.string().optional(),
  beneficiary: z.string().optional(),
  checksumValid: z.boolean().optional(),
  railFee: z.number().optional(),
  txHash: z.string().optional(),
  status: z.enum(["queued", "settled", "bounced"]),
  bounceReason: z.string().optional(),
});

const batchSchema = z.object({
  id: z.string(),
  name: z.string(),
  rail: z.enum(["Rise", "Match2Pay USDT-TRC20", "Bank Wire"]),
  status: z.enum(["Draft", "Exported", "Dispatched", "Settled", "Cancelled"]),
  createdAt: z.string(),
  txHash: z.string().optional(),
  rows: z.array(batchRowSchema),
});

const batchesSchema = z.array(batchSchema);
type DisbursementBatch = z.infer<typeof batchSchema>;
type BatchRow = z.infer<typeof batchRowSchema>;

const SLOT = "payout-batches";

function railForMethod(method: Payout["method"]): RailName {
  if (method === "crypto") return "Match2Pay USDT-TRC20";
  if (method === "bank-transfer") return "Bank Wire";
  return "Rise";
}

function estimateRailFee(rail: RailName, amount: number): number {
  if (rail === "Match2Pay USDT-TRC20") {
    return Math.round((1.5 + amount * 0.001) * 100) / 100;
  }
  if (rail === "Bank Wire") {
    return 25;
  }
  // Riseworks flat 0.25% settlement fee
  return Math.round(amount * 0.0025 * 100) / 100;
}

function beneficiaryInfo(payoutRef: string, rail: RailName): {
  address: string;
  checkLabel: string;
  valid: boolean;
} {
  const hash = payoutRef
    .split("")
    .reduce((acc, ch) => ((acc * 31 + ch.charCodeAt(0)) >>> 0), 17)
    .toString(16)
    .padStart(8, "0")
    .toUpperCase();
  if (rail === "Match2Pay USDT-TRC20") {
    return {
      address: `T${hash}9K4mPq7vR2x8wN`,
      checkLabel: "TRC20 Base58 OK",
      valid: true,
    };
  }
  if (rail === "Bank Wire") {
    return {
      address: `DE89 3704 0044 ${hash.slice(0, 4)} ${hash.slice(4, 8)} 00`,
      checkLabel: "IBAN Mod-97 OK",
      valid: true,
    };
  }
  return {
    address: `rise_${hash.toLowerCase()}@riseworks.io`,
    checkLabel: "Rise ID Verified",
    valid: true,
  };
}

const DEFAULT_BATCHES: DisbursementBatch[] = [
  {
    id: "BAT-2026-041",
    name: "Weekly Rise Settlement — Tranche A",
    rail: "Rise",
    status: "Dispatched",
    createdAt: "2026-12-14T09:00:00.000Z",
    txHash: "RISE-BATCH-20261214-041",
    rows: [
      {
        id: "r-1",
        payoutRef: "PO-2026-001",
        traderName: "Liam Smith",
        amount: 4200,
        rail: "Rise",
        beneficiary: beneficiaryInfo("PO-2026-001", "Rise").address,
        checksumValid: true,
        railFee: estimateRailFee("Rise", 4200),
        status: "queued",
      },
      {
        id: "r-2",
        payoutRef: "PO-2026-004",
        traderName: "Olivia Garcia",
        amount: 2850,
        rail: "Rise",
        beneficiary: beneficiaryInfo("PO-2026-004", "Rise").address,
        checksumValid: true,
        railFee: estimateRailFee("Rise", 2850),
        status: "queued",
      },
    ],
  },
  {
    id: "BAT-2026-042",
    name: "Match2Pay USDT-TRC20 Express Run",
    rail: "Match2Pay USDT-TRC20",
    status: "Draft",
    createdAt: "2026-12-15T11:30:00.000Z",
    rows: [
      {
        id: "r-3",
        payoutRef: "PO-2026-007",
        traderName: "Noah Chen",
        amount: 6400,
        rail: "Match2Pay USDT-TRC20",
        beneficiary: beneficiaryInfo("PO-2026-007", "Match2Pay USDT-TRC20").address,
        checksumValid: true,
        railFee: estimateRailFee("Match2Pay USDT-TRC20", 6400),
        status: "queued",
      },
    ],
  },
];

const NEXT_STATUS: Record<BatchStatus, BatchStatus | null> = {
  Draft: "Exported",
  Exported: "Dispatched",
  Dispatched: "Settled",
  Settled: null,
  Cancelled: null,
};

function evaluatePayoutTranches(
  allBatches: DisbursementBatch[],
  payoutRef: string,
): { total: number; settled: number; bounced: number; queued: number } {
  let total = 0;
  let settled = 0;
  let bounced = 0;
  let queued = 0;
  for (const b of allBatches) {
    if (b.status === "Cancelled") continue;
    for (const r of b.rows) {
      if (r.payoutRef !== payoutRef) continue;
      total += 1;
      if (r.status === "settled") settled += 1;
      else if (r.status === "bounced") bounced += 1;
      else queued += 1;
    }
  }
  return { total, settled, bounced, queued };
}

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
  const [pickedRefs, setPickedRefs] = useState<Set<string>>(new Set());

  // Split-payment modal
  const [splitTarget, setSplitTarget] = useState<Payout | null>(null);
  const [railA, setRailA] = useState<RailName>("Rise");
  const [railB, setRailB] = useState<RailName>("Match2Pay USDT-TRC20");
  const [pctA, setPctA] = useState("60");

  // Dispatch / Settle TxHash modal
  const [advanceTarget, setAdvanceTarget] = useState<{
    batch: DisbursementBatch;
    nextStatus: "Dispatched" | "Settled";
  } | null>(null);
  const [txHashInput, setTxHashInput] = useState("");

  const persist = (next: DisbursementBatch[]) => {
    setBatches(next);
    saveDemoState(SLOT, next);
  };

  // Double-disbursement guard: exclude any payout reference already in any
  // non-cancelled batch (unless every tranche previously bounced).
  const activeBatchedRefs = useMemo(() => {
    const counts = new Map<string, { active: number }>();
    for (const b of batches) {
      if (b.status === "Cancelled") continue;
      for (const r of b.rows) {
        if (r.status === "queued" || r.status === "settled") {
          const cur = counts.get(r.payoutRef) ?? { active: 0 };
          cur.active += 1;
          counts.set(r.payoutRef, cur);
        }
      }
    }
    return new Set(counts.keys());
  }, [batches]);

  const eligibleApprovedPayouts = useMemo(
    () =>
      payouts.filter(
        (p) =>
          (p.status === "approved" || p.status === "processing") &&
          !activeBatchedRefs.has(p.reference),
      ),
    [payouts, activeBatchedRefs],
  );

  // Group eligible payouts by their natural rail
  const railGroupedCounts = useMemo(() => {
    const map: Record<RailName, number> = {
      Rise: 0,
      "Match2Pay USDT-TRC20": 0,
      "Bank Wire": 0,
    };
    for (const p of eligibleApprovedPayouts) {
      map[railForMethod(p.method)] += 1;
    }
    return map;
  }, [eligibleApprovedPayouts]);

  const railCandidates = useMemo(
    () => eligibleApprovedPayouts.filter((p) => railForMethod(p.method) === selectedRail),
    [eligibleApprovedPayouts, selectedRail],
  );

  const togglePick = (ref: string) => {
    setPickedRefs((prev) => {
      const next = new Set(prev);
      if (next.has(ref)) next.delete(ref);
      else next.add(ref);
      return next;
    });
  };

  const selectedCandidates = useMemo(() => {
    const matchingPicked = railCandidates.filter((p) => pickedRefs.has(p.reference));
    return matchingPicked.length > 0 ? matchingPicked : railCandidates;
  }, [railCandidates, pickedRefs]);

  const previewGross = selectedCandidates.reduce((s, p) => s + p.amount, 0);
  const previewFees = selectedCandidates.reduce(
    (s, p) => s + estimateRailFee(selectedRail, p.amount),
    0,
  );
  const previewNet = Math.max(0, previewGross - previewFees);

  const createBatchFromApproved = () => {
    const candidates = selectedCandidates.filter((p) => !activeBatchedRefs.has(p.reference));
    if (candidates.length === 0) {
      toast({
        title: `No unbatched ${selectedRail} payouts ready`,
        description:
          "All approved withdrawals on this rail are already in an active disbursement batch or none are approved yet.",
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
      rows: candidates.map((p, idx) => {
        const ben = beneficiaryInfo(p.reference, selectedRail);
        return {
          id: `${id}-r${idx}`,
          payoutRef: p.reference,
          traderName: p.traderName,
          amount: p.amount,
          rail: selectedRail,
          beneficiary: ben.address,
          checksumValid: ben.valid,
          railFee: estimateRailFee(selectedRail, p.amount),
          status: "queued",
        };
      }),
    };
    persist([nextBatch, ...batches]);
    setPickedRefs(new Set());
    recordAudit({
      action: "Created treasury disbursement batch",
      entity: "payout-batch",
      entityId: id,
      summary: `${actor} grouped ${candidates.length} payout(s) on ${selectedRail} (gross ${formatCurrency(previewGross, currency)}, est. fees ${formatCurrency(previewFees, currency)}).`,
      module: "payouts",
    });
    toast({
      title: `Batch ${id} created`,
      description: `Grouped ${candidates.length} payout(s) for ${selectedRail}.`,
    });
  };

  const handleConfirmSplit = () => {
    if (!splitTarget) return;
    if (activeBatchedRefs.has(splitTarget.reference)) {
      toast({
        title: "Already in active batch",
        description: `${splitTarget.reference} is already assigned to an active disbursement batch.`,
        variant: "destructive",
      });
      setSplitTarget(null);
      return;
    }
    const ratio = Math.min(90, Math.max(10, Number(pctA) || 50));
    const amtA = Math.round((splitTarget.amount * ratio) / 100);
    const amtB = Math.max(1, splitTarget.amount - amtA);
    const id = `BAT-SPL-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const benA = beneficiaryInfo(splitTarget.reference, railA);
    const benB = beneficiaryInfo(splitTarget.reference, railB);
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
          beneficiary: benA.address,
          checksumValid: benA.valid,
          railFee: estimateRailFee(railA, amtA),
          status: "queued",
        },
        {
          id: `${id}-t2`,
          payoutRef: splitTarget.reference,
          traderName: splitTarget.traderName,
          amount: amtB,
          rail: railB,
          trancheLabel: `Tranche 2 (${100 - ratio}% · ${railB})`,
          beneficiary: benB.address,
          checksumValid: benB.valid,
          railFee: estimateRailFee(railB, amtB),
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

  const commitBatchAdvance = (
    batch: DisbursementBatch,
    nextStatus: BatchStatus,
    txRef?: string,
  ) => {
    const cleanTx = txRef?.trim() || batch.txHash || `${batch.id}-TX-${Date.now().toString(36).toUpperCase()}`;
    const nextBatches = batches.map((b) =>
      b.id === batch.id
        ? {
            ...b,
            status: nextStatus,
            txHash: nextStatus === "Dispatched" || nextStatus === "Settled" ? cleanTx : b.txHash,
            rows:
              nextStatus === "Settled"
                ? b.rows.map((r) =>
                    r.status === "queued"
                      ? { ...r, status: "settled" as const, txHash: r.txHash ?? cleanTx }
                      : r,
                  )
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
          { key: "beneficiary", header: "Beneficiary", value: (r) => r.beneficiary ?? beneficiaryInfo(r.payoutRef, r.rail).address },
          { key: "amount", header: "Gross Amount", value: (r) => r.amount },
          { key: "railFee", header: "Est. Rail Fee", value: (r) => r.railFee ?? estimateRailFee(r.rail, r.amount) },
          { key: "net", header: "Net Amount", value: (r) => Math.max(0, r.amount - (r.railFee ?? estimateRailFee(r.rail, r.amount))) },
          { key: "tranche", header: "Tranche", value: (r) => r.trancheLabel ?? "Full" },
        ],
        `${batch.id.toLowerCase()}-disbursement.csv`,
      );
    }

    if (nextStatus === "Dispatched") {
      const uniqueRefs = new Set(batch.rows.filter((r) => r.status === "queued").map((r) => r.payoutRef));
      for (const ref of uniqueRefs) {
        applyPayoutDecision(ref, "processing", {
          operatorName: actor,
          providerTransactionId: cleanTx,
        });
      }
    }

    let fullyPaidRefs = 0;
    let partialRefs = 0;
    if (nextStatus === "Settled") {
      const uniqueRefs = new Set(batch.rows.map((r) => r.payoutRef));
      for (const ref of uniqueRefs) {
        const tranches = evaluatePayoutTranches(nextBatches, ref);
        // Only mark parent payout "paid" when ALL tranches are settled (0 queued, 0 bounced).
        if (tranches.total > 0 && tranches.settled === tranches.total) {
          applyPayoutDecision(ref, "paid", {
            operatorName: actor,
            providerTransactionId: cleanTx,
          });
          fullyPaidRefs += 1;
        } else if (tranches.settled > 0) {
          partialRefs += 1;
        }
      }
    }

    recordAudit({
      action: `Advanced disbursement batch to ${nextStatus}`,
      entity: "payout-batch",
      entityId: batch.id,
      summary: `${batch.name}: ${batch.status} → ${nextStatus} (${batch.rows.length} rows${cleanTx ? `, ref ${cleanTx}` : ""}).`,
      module: "payouts",
    });

    toast({
      title: `Batch ${batch.id} → ${nextStatus}`,
      description:
        nextStatus === "Settled"
          ? `${fullyPaidRefs} payout(s) fully settled & marked Paid${partialRefs > 0 ? `; ${partialRefs} partially settled/bounced (awaiting remaining tranches)` : ""}.`
          : `Batch status updated to ${nextStatus}${nextStatus === "Dispatched" ? ` (${cleanTx})` : ""}.`,
    });
  };

  const requestAdvanceBatch = (batch: DisbursementBatch) => {
    const nextStatus = NEXT_STATUS[batch.status];
    if (!nextStatus) return;
    if (nextStatus === "Dispatched" || nextStatus === "Settled") {
      const prefix =
        batch.rail === "Match2Pay USDT-TRC20"
          ? "0x" + batch.id.replace(/[^A-Z0-9]/gi, "").toLowerCase() + "f94a82c1"
          : batch.rail === "Rise"
            ? `RISE-${batch.id}`
            : `SWIFT-${batch.id}`;
      setTxHashInput(batch.txHash || prefix);
      setAdvanceTarget({ batch, nextStatus });
      return;
    }
    commitBatchAdvance(batch, nextStatus);
  };

  const settleSingleRow = (batchId: string, row: BatchRow) => {
    const rowTx = row.txHash || `${batchId}-${row.id.toUpperCase()}`;
    const nextBatches = batches.map((b) =>
      b.id === batchId
        ? {
            ...b,
            rows: b.rows.map((r) =>
              r.id === row.id ? { ...r, status: "settled" as const, txHash: rowTx } : r,
            ),
          }
        : b,
    );
    // Auto-complete batch status if no queued rows remain
    const finalizedBatches = nextBatches.map((b) => {
      if (b.id !== batchId) return b;
      const hasQueued = b.rows.some((r) => r.status === "queued");
      return hasQueued ? b : { ...b, status: "Settled" as const };
    });
    persist(finalizedBatches);

    const tranches = evaluatePayoutTranches(finalizedBatches, row.payoutRef);
    if (tranches.total > 0 && tranches.settled === tranches.total) {
      applyPayoutDecision(row.payoutRef, "paid", {
        operatorName: actor,
        providerTransactionId: rowTx,
      });
      toast({
        title: "All tranches settled — Payout Paid",
        description: `${row.payoutRef} (${tranches.settled}/${tranches.total} tranches) marked Paid.`,
      });
    } else {
      recordAudit({
        action: "Settled split-payout tranche",
        entity: "payout",
        entityId: row.payoutRef,
        summary: `${row.trancheLabel ?? row.rail} settled (${tranches.settled}/${tranches.total} tranches). Parent payout remains open until all tranches settle.`,
        module: "payouts",
      });
      toast({
        title: `Tranche settled (${tranches.settled}/${tranches.total})`,
        description: `${row.payoutRef} stays in progress until remaining ${tranches.queued} tranche(s) settle.`,
      });
    }
  };

  const markRowBounced = (batchId: string, row: BatchRow) => {
    const reason = `Beneficiary bank / wallet bounce on ${row.trancheLabel ?? row.rail}`;
    const next = batches.map((b) =>
      b.id === batchId
        ? {
            ...b,
            rows: b.rows.map((r) =>
              r.id === row.id ? { ...r, status: "bounced" as const, bounceReason: reason } : r,
            ),
          }
        : b,
    );
    persist(next);
    const tranches = evaluatePayoutTranches(next, row.payoutRef);
    const partialNote =
      tranches.settled > 0
        ? `${reason} (Partial bounce: ${tranches.settled}/${tranches.total} tranche(s) already settled — manual reconciliation required)`
        : reason;
    applyPayoutDecision(row.payoutRef, "failed", { reason: partialNote, operatorName: actor });
    toast({
      title: tranches.settled > 0 ? "Partial bounce recorded" : "Row marked bounced (payout.failed)",
      description: `${row.payoutRef}: ${partialNote}`,
      variant: "destructive",
    });
  };

  const cancelDraftBatch = (batch: DisbursementBatch) => {
    if (batch.status !== "Draft") return;
    persist(batches.map((b) => (b.id === batch.id ? { ...b, status: "Cancelled" as const } : b)));
    recordAudit({
      action: "Cancelled draft disbursement batch",
      entity: "payout-batch",
      entityId: batch.id,
      summary: `${actor} cancelled draft batch ${batch.id}; ${batch.rows.length} payout(s) released back to eligible pool.`,
      module: "payouts",
    });
    toast({
      title: `Batch ${batch.id} cancelled`,
      description: "Payouts returned to eligible disbursement pool.",
    });
  };

  return (
    <div className="space-y-4">
      {/* Batch Builder Toolbar */}
      <div className="rounded-lg border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <Layers className="h-4 w-4 text-primary" />
              Treasury Disbursement Batches &amp; Split-Payment Runs
            </h2>
            <p className="text-xs text-muted-foreground">
              Pick unbatched approved payouts grouped by actual settlement rail. Already-batched payouts are automatically locked against double disbursement.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={selectedRail}
              onValueChange={(v) => {
                setSelectedRail(v as RailName);
                setPickedRefs(new Set());
              }}
            >
              <SelectTrigger className="h-8 w-56 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Rise">Rise ({railGroupedCounts.Rise} ready)</SelectItem>
                <SelectItem value="Match2Pay USDT-TRC20">
                  Match2Pay USDT-TRC20 ({railGroupedCounts["Match2Pay USDT-TRC20"]} ready)
                </SelectItem>
                <SelectItem value="Bank Wire">
                  Bank Wire ({railGroupedCounts["Bank Wire"]} ready)
                </SelectItem>
              </SelectContent>
            </Select>
            <Button size="sm" onClick={createBatchFromApproved} disabled={selectedCandidates.length === 0}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Bundle {selectedCandidates.length} on {selectedRail}
            </Button>
          </div>
        </div>

        {/* Selectable eligible payouts on selected rail + fee/net preview */}
        {railCandidates.length > 0 ? (
          <div className="space-y-2 rounded-md border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-foreground">
                Eligible {selectedRail} Payouts ({railCandidates.length} unbatched)
              </span>
              <span className="font-mono text-muted-foreground">
                Gross <strong className="text-foreground">{formatCurrency(previewGross, currency)}</strong> · Est. Fees{" "}
                <strong className="text-amber-700 dark:text-amber-400">-{formatCurrency(previewFees, currency)}</strong> · Net{" "}
                <strong className="text-emerald-700 dark:text-emerald-400">{formatCurrency(previewNet, currency)}</strong>
              </span>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {railCandidates.map((p) => {
                const ben = beneficiaryInfo(p.reference, selectedRail);
                const checked = pickedRefs.has(p.reference);
                return (
                  <label
                    key={p.id}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5 text-xs hover:bg-muted/30"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Checkbox checked={checked} onCheckedChange={() => togglePick(p.reference)} />
                      <div className="min-w-0">
                        <p className="font-mono font-semibold truncate">{p.reference} · {p.traderName}</p>
                        <p className="text-[10px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                          <ShieldCheck className="h-3 w-3 shrink-0" /> {ben.checkLabel}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-semibold shrink-0">{formatCurrency(p.amount, currency)}</span>
                  </label>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            No unbatched approved payouts on <strong>{selectedRail}</strong>. Switch rails above or approve pending withdrawals first.
          </p>
        )}
      </div>

      {/* Large Approved Payouts Ready for Split */}
      {eligibleApprovedPayouts.length > 0 ? (
        <div className="rounded-lg border bg-card p-4 space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Split Unbatched Approved Payout Across 2 Rails
          </p>
          <div className="flex flex-wrap gap-2">
            {eligibleApprovedPayouts.slice(0, 6).map((p) => (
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
          const totalFees = b.rows.reduce((s, r) => s + (r.railFee ?? estimateRailFee(r.rail, r.amount)), 0);
          const netTotal = Math.max(0, total - totalFees);
          const nextStep = NEXT_STATUS[b.status];
          return (
            <div key={b.id} className="rounded-lg border bg-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold">{b.id}</span>
                    <Badge variant="outline" className="text-[10px]">{b.rail}</Badge>
                    <Badge
                      variant={
                        b.status === "Settled"
                          ? "secondary"
                          : b.status === "Cancelled"
                            ? "destructive"
                            : "default"
                      }
                      className="text-[10px]"
                    >
                      {b.status}
                    </Badge>
                    <span className="text-sm font-semibold">{b.name}</span>
                    {b.txHash ? (
                      <Badge variant="outline" className="font-mono text-[10px]">
                        <Hash className="mr-0.5 h-2.5 w-2.5" /> {b.txHash}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {b.rows.length} line item(s) · Gross{" "}
                    <strong className="text-foreground">{formatCurrency(total, currency)}</strong> · Est. Fees{" "}
                    <strong className="text-amber-700 dark:text-amber-400">-{formatCurrency(totalFees, currency)}</strong> · Net{" "}
                    <strong className="text-emerald-700 dark:text-emerald-400">{formatCurrency(netTotal, currency)}</strong> · Created{" "}
                    {new Date(b.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {b.status === "Draft" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-xs text-rose-600 hover:text-rose-700"
                      onClick={() => cancelDraftBatch(b)}
                    >
                      <XCircle className="mr-1 h-3.5 w-3.5" /> Cancel Draft
                    </Button>
                  ) : null}
                  {nextStep ? (
                    <Button size="sm" onClick={() => requestAdvanceBatch(b)}>
                      {nextStep === "Exported" ? (
                        <Download className="mr-1 h-3.5 w-3.5" />
                      ) : nextStep === "Settled" ? (
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                      ) : (
                        <ArrowRight className="mr-1 h-3.5 w-3.5" />
                      )}
                      Advance to {nextStep}
                    </Button>
                  ) : b.status === "Settled" ? (
                    <Badge variant="secondary" className="text-xs">
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-emerald-600" /> Settled
                    </Badge>
                  ) : null}
                </div>
              </div>

              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-left text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Payout Ref</th>
                      <th className="px-3 py-2 font-medium">Trader</th>
                      <th className="px-3 py-2 font-medium">Rail / Tranche</th>
                      <th className="px-3 py-2 font-medium">Beneficiary &amp; Checksum</th>
                      <th className="px-3 py-2 font-medium text-right">Gross / Net</th>
                      <th className="px-3 py-2 font-medium">Row / Tranche Status</th>
                      <th className="px-3 py-2 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {b.rows.map((r) => {
                      const ben = beneficiaryInfo(r.payoutRef, r.rail);
                      const fee = r.railFee ?? estimateRailFee(r.rail, r.amount);
                      const net = Math.max(0, r.amount - fee);
                      const tranches = evaluatePayoutTranches(batches, r.payoutRef);
                      const isSplit = tranches.total > 1;
                      return (
                        <tr key={r.id}>
                          <td className="px-3 py-2 font-mono font-medium">{r.payoutRef}</td>
                          <td className="px-3 py-2">{r.traderName}</td>
                          <td className="px-3 py-2">{r.trancheLabel ?? r.rail}</td>
                          <td className="px-3 py-2">
                            <div className="font-mono text-[11px] text-foreground truncate max-w-[180px]">
                              {r.beneficiary ?? ben.address}
                            </div>
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400">
                              <ShieldCheck className="h-3 w-3" /> {ben.checkLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono">
                            <div className="font-semibold">{formatCurrency(r.amount, currency)}</div>
                            <div className="text-[10px] text-muted-foreground">
                              Net {formatCurrency(net, currency)} (-{formatCurrency(fee, currency)})
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap items-center gap-1">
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
                              {isSplit ? (
                                <Badge variant="outline" className="text-[10px]">
                                  {tranches.bounced > 0 && tranches.settled > 0
                                    ? `Partial Bounce (${tranches.settled}/${tranches.total})`
                                    : `${tranches.settled}/${tranches.total} settled`}
                                </Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right">
                            {b.status === "Cancelled" ? (
                              <span className="text-[10px] text-muted-foreground">Cancelled</span>
                            ) : r.status === "bounced" ? (
                              <span className="text-[10px] text-rose-600">payout.failed emitted</span>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                {b.status === "Dispatched" && r.status === "queued" ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-6 px-2 text-[11px] text-emerald-700"
                                    onClick={() => settleSingleRow(b.id, r)}
                                  >
                                    <CheckCircle2 className="mr-1 h-3 w-3" /> Settle
                                  </Button>
                                ) : null}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 px-2 text-[11px] text-rose-600 hover:text-rose-700"
                                  onClick={() => markRowBounced(b.id, r)}
                                >
                                  <AlertTriangle className="mr-1 h-3 w-3" /> Mark Bounced
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>

      {/* Dispatch / Settle TxHash Modal */}
      <Dialog open={!!advanceTarget} onOpenChange={(o) => !o && setAdvanceTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {advanceTarget?.nextStatus === "Dispatched"
                ? `Dispatch Batch ${advanceTarget.batch.id}`
                : `Confirm Settlement — ${advanceTarget?.batch.id}`}
            </DialogTitle>
            <DialogDescription>
              Record the on-chain TxHash, Rise Batch ID, or SWIFT wire reference for treasury reconciliation and audit trail.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="batch-tx-hash" className="text-xs">
                TxHash / Rise Batch ID / Wire Reference
              </Label>
              <Input
                id="batch-tx-hash"
                value={txHashInput}
                onChange={(e) => setTxHashInput(e.target.value)}
                placeholder="e.g. 0x88f1a942... or RISE-BAT-2026-041"
                className="font-mono text-xs"
              />
            </div>
            {advanceTarget ? (
              <div className="rounded-md border bg-muted/20 p-2.5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Rail</span>
                  <span className="font-medium">{advanceTarget.batch.rail}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Queued Rows</span>
                  <span className="font-mono">
                    {advanceTarget.batch.rows.filter((r) => r.status === "queued").length} of{" "}
                    {advanceTarget.batch.rows.length}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdvanceTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={txHashInput.trim().length < 4}
              onClick={() => {
                if (!advanceTarget) return;
                commitBatchAdvance(advanceTarget.batch, advanceTarget.nextStatus, txHashInput);
                setAdvanceTarget(null);
              }}
            >
              Confirm {advanceTarget?.nextStatus}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Split-Payment Modal */}
      <Dialog open={!!splitTarget} onOpenChange={(o) => !o && setSplitTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Split Payout Across 2 Rails</DialogTitle>
            <DialogDescription>
              {splitTarget
                ? `Divide ${splitTarget.reference} (${formatCurrency(splitTarget.amount, currency)}) into 2 settlement tranches. Parent payout marks Paid only once both tranches settle.`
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
            {splitTarget ? (() => {
              const r = Math.min(90, Math.max(10, Number(pctA) || 50));
              const a = Math.round((splitTarget.amount * r) / 100);
              const bAmt = Math.max(1, splitTarget.amount - a);
              const feeA = estimateRailFee(railA, a);
              const feeB = estimateRailFee(railB, bAmt);
              return (
                <div className="rounded-md border bg-muted/20 p-2.5 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span>Tranche 1 ({railA})</span>
                    <span className="font-mono">{formatCurrency(a, currency)} (fee {formatCurrency(feeA, currency)})</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Tranche 2 ({railB})</span>
                    <span className="font-mono">{formatCurrency(bAmt, currency)} (fee {formatCurrency(feeB, currency)})</span>
                  </div>
                </div>
              );
            })() : null}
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
