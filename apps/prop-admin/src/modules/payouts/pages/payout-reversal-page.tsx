"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantPayouts } from "@/lib/platform/mock-data";
import { effectivePayoutStatus, usePayoutVersion } from "@/modules/payouts/payout-store";
import {
  getTenantReversals,
  initiatePayoutReversal,
  updateReversalStatus,
  usePayoutComplianceVersion,
  type PayoutReversalCase,
  type ReversalReason,
  type ReversalStatus,
} from "@/modules/payouts/payout-compliance-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Undo2,
  Plus,
  Download,
  ShieldAlert,
  DollarSign,
  CheckCircle2,
  Lock,
  ShieldCheck,
} from "lucide-react";

const REASON_LABELS: Record<ReversalReason, string> = {
  chargeback: "Card / PSP Chargeback",
  "post-payout-arbitrage": "Post-Payout Arbitrage",
  "bank-return": "Bank / IBAN Rail Return",
  "kyc-mismatch": "Beneficiary KYC Mismatch",
};

export function PayoutReversalPage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "finance-operator";

  const payoutV = usePayoutVersion();
  const complianceV = usePayoutComplianceVersion();

  const [statusFilter, setStatusFilter] = useState<"all" | ReversalStatus>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedRef, setSelectedRef] = useState("");
  const [reason, setReason] = useState<ReversalReason>("chargeback");
  const [amountInput, setAmountInput] = useState("");
  const [freezeAccount, setFreezeAccount] = useState(true);
  const [noteInput, setNoteInput] = useState("");

  const [transitionTarget, setTransitionTarget] = useState<{
    item: PayoutReversalCase;
    nextStatus: ReversalStatus;
  } | null>(null);
  const [transitionNote, setTransitionNote] = useState("");

  const eligiblePayouts = useMemo(() => {
    void payoutV;
    return getTenantPayouts(tid)
      .map((p) => ({ ...p, status: effectivePayoutStatus(p) }))
      .filter((p) => p.status === "paid" || p.status === "processing" || p.status === "approved");
  }, [tid, payoutV]);

  const reversals = useMemo(() => {
    void complianceV;
    return getTenantReversals(tid);
  }, [tid, complianceV]);

  const filtered = useMemo(() => {
    if (statusFilter === "all") return reversals;
    return reversals.filter((r) => r.status === statusFilter);
  }, [reversals, statusFilter]);

  const activeReversals = reversals.filter((r) => r.status !== "recovered");
  const activeExposure = activeReversals.reduce((s, r) => s + r.amount, 0);
  const recoveredTotal = reversals
    .filter((r) => r.status === "recovered")
    .reduce((s, r) => s + r.amount, 0);
  const frozenCount = activeReversals.filter((r) => r.freezeAccount).length;

  const openCreateModal = () => {
    const first = eligiblePayouts[0];
    setSelectedRef(first?.reference ?? "");
    setAmountInput(first ? String(first.amount) : "");
    setReason("chargeback");
    setFreezeAccount(true);
    setNoteInput("");
    setCreateOpen(true);
  };

  const handleSelectPayout = (ref: string) => {
    setSelectedRef(ref);
    const match = eligiblePayouts.find((p) => p.reference === ref);
    if (match) setAmountInput(String(match.amount));
  };

  const handleInitiate = () => {
    const payout = eligiblePayouts.find((p) => p.reference === selectedRef);
    if (!payout) {
      toast({
        title: "Select a payout",
        description: "Choose an approved or settled payout to reverse.",
        variant: "destructive",
      });
      return;
    }
    const parsedAmt = Number(amountInput);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0 || parsedAmt > payout.amount) {
      toast({
        title: "Invalid clawback amount",
        description: `Amount must be between 1 and ${payout.amount} ${payout.currency}.`,
        variant: "destructive",
      });
      return;
    }
    if (!noteInput.trim()) {
      toast({
        title: "Evidence note required",
        description: "Document the chargeback reference or compliance finding.",
        variant: "destructive",
      });
      return;
    }

    const created = initiatePayoutReversal({
      tenantId: tid,
      reference: payout.reference,
      traderId: payout.traderId,
      traderName: payout.traderName,
      accountId: payout.accountId,
      amount: parsedAmt,
      currency: payout.currency,
      method: payout.method,
      reason,
      freezeAccount,
      note: noteInput,
      actor: operatorName,
    });

    toast({
      title: "Reversal initiated",
      description: `${created.id} opened for ${formatCurrency(created.amount, created.currency)}${freezeAccount ? " · account frozen" : ""}.`,
      variant: "destructive",
    });
    setCreateOpen(false);
  };

  const confirmTransition = () => {
    if (!transitionTarget) return;
    const updated = updateReversalStatus(
      tid,
      transitionTarget.item.id,
      transitionTarget.nextStatus,
      transitionNote || `Status updated to ${transitionTarget.nextStatus}.`,
      operatorName,
    );
    if (updated) {
      toast({
        title: `Case ${updated.id} marked ${updated.status}`,
        description: `${updated.traderName} — ${formatCurrency(updated.amount, updated.currency)}`,
      });
    }
    setTransitionTarget(null);
    setTransitionNote("");
  };

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Reversal ID", value: (r) => r.id },
        { key: "reference", header: "Payout Ref", value: (r) => r.reference },
        { key: "trader", header: "Trader", value: (r) => r.traderName },
        { key: "amount", header: "Clawback Amount", value: (r) => r.amount },
        { key: "currency", header: "Currency", value: (r) => r.currency },
        { key: "reason", header: "Reason", value: (r) => REASON_LABELS[r.reason] },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "frozen", header: "Account Frozen", value: (r) => (r.freezeAccount ? "Yes" : "No") },
        { key: "updatedAt", header: "Last Updated", value: (r) => r.updatedAt },
      ],
      `payout-reversals-${tid}-${Date.now()}.csv`,
    );
  };

  const columns: Column<PayoutReversalCase>[] = [
    {
      key: "id",
      header: "Case ID",
      cell: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.id}</p>
          <p className="font-mono text-[11px] text-muted-foreground">{r.reference}</p>
        </div>
      ),
      sortValue: (r) => r.id,
    },
    {
      key: "trader",
      header: "Trader",
      cell: (r) => (
        <div>
          <p className="font-medium">{r.traderName}</p>
          <p className="text-[11px] text-muted-foreground">{r.method}</p>
        </div>
      ),
      sortValue: (r) => r.traderName,
    },
    {
      key: "amount",
      header: "Clawback",
      cell: (r) => (
        <span className="font-semibold tabular-nums">
          {formatCurrency(r.amount, r.currency)}
        </span>
      ),
      sortValue: (r) => r.amount,
    },
    {
      key: "reason",
      header: "Reason",
      cell: (r) => (
        <div className="space-y-1">
          <span className="text-xs font-medium">{REASON_LABELS[r.reason]}</span>
          {r.freezeAccount ? (
            <div>
              <Badge variant="outline" className="border-rose-500/40 text-[10px] text-rose-700 dark:text-rose-400">
                Account Frozen
              </Badge>
            </div>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.reason,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => {
        const tone =
          r.status === "recovered" ? "success" : r.status === "disputed" ? "danger" : "warning";
        return <StatusBadge tone={tone} className="capitalize">{r.status}</StatusBadge>;
      },
      sortValue: (r) => r.status,
    },
    {
      key: "updatedAt",
      header: "Updated",
      cell: (r) => (
        <span className="text-xs text-muted-foreground">
          {new Date(r.updatedAt).toLocaleDateString("en-US")}
        </span>
      ),
      sortValue: (r) => r.updatedAt,
    },
    {
      key: "actions",
      header: "Resolution",
      cell: (r) =>
        r.status === "recovered" ? (
          <span className="text-xs text-muted-foreground">Settled</span>
        ) : (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="default"
              className="h-7 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                setTransitionNote("");
                setTransitionTarget({ item: r, nextStatus: "recovered" });
              }}
            >
              Mark Recovered
            </Button>
            {r.status === "initiated" ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setTransitionNote("");
                  setTransitionTarget({ item: r, nextStatus: "disputed" });
                }}
              >
                Dispute
              </Button>
            ) : null}
          </div>
        ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Payout Reversals & Clawbacks"
        description="Manage chargebacks, IBAN rail returns, and post-disbursement compliance clawbacks."
        icon={Undo2}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("payout-compliance")}
            >
              <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
              Compliance Audit
            </Button>
            <Button size="sm" variant="outline" onClick={handleExport}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button size="sm" variant="destructive" onClick={openCreateModal}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Initiate Reversal
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Active Clawbacks"
            value={activeReversals.length}
            icon={ShieldAlert}
            tone={activeReversals.length > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Open Exposure"
            value={formatCurrency(activeExposure, currency)}
            icon={DollarSign}
            tone={activeExposure > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Recovered Funds"
            value={formatCurrency(recoveredTotal, currency)}
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="Frozen Accounts"
            value={frozenCount}
            icon={Lock}
            tone={frozenCount > 0 ? "info" : "default"}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${reversals.length})` },
                { id: "initiated", label: "Initiated" },
                { id: "disputed", label: "Disputed" },
                { id: "recovered", label: "Recovered" },
              ] as const
            ).map((tab) => (
              <Button
                key={tab.id}
                size="sm"
                variant={statusFilter === tab.id ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setStatusFilter(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs"
            onClick={() => navigate("payouts-history")}
          >
            Payout History
          </Button>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <DataTable
            columns={columns}
            data={filtered}
            rowKey={(r) => r.id}
            searchableText={(r) => `${r.id} ${r.reference} ${r.traderName} ${r.reason} ${r.status}`}
            searchPlaceholder="Search clawbacks by case ID, payout ref, or trader..."
            emptyTitle="No reversal cases"
            emptyDescription="Disputed disbursements, bank returns, and clawbacks appear here."
          />
        </div>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Initiate Payout Reversal / Clawback</DialogTitle>
              <DialogDescription>
                Create an audited recovery case against an approved or settled payout.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <div className="space-y-1.5">
                <Label htmlFor="rev-payout">Target Payout Reference</Label>
                <select
                  id="rev-payout"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-xs shadow-sm"
                  value={selectedRef}
                  onChange={(e) => handleSelectPayout(e.target.value)}
                >
                  {eligiblePayouts.length === 0 ? (
                    <option value="">No settled/approved payouts available</option>
                  ) : (
                    eligiblePayouts.map((p) => (
                      <option key={p.id} value={p.reference}>
                        {p.reference} — {p.traderName} ({formatCurrency(p.amount, p.currency)})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="rev-reason">Clawback Reason</Label>
                  <select
                    id="rev-reason"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-xs shadow-sm"
                    value={reason}
                    onChange={(e) => setReason(e.target.value as ReversalReason)}
                  >
                    {Object.entries(REASON_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rev-amount">Clawback Amount ({currency})</Label>
                  <Input
                    id="rev-amount"
                    type="number"
                    min={1}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                  />
                </div>
              </div>
              <label className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2">
                <span className="font-medium">Freeze trader account &amp; halt withdrawals</span>
                <Switch checked={freezeAccount} onCheckedChange={setFreezeAccount} />
              </label>
              <div className="space-y-1.5">
                <Label htmlFor="rev-note">Evidence &amp; Settlement Reference</Label>
                <Textarea
                  id="rev-note"
                  rows={3}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Enter PSP dispute ID, SWIFT/SEPA return code, or risk investigation link..."
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={handleInitiate}>
                Open Clawback Case
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AlertDialog
          open={!!transitionTarget}
          onOpenChange={(o) => !o && setTransitionTarget(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Mark {transitionTarget?.item.id} as {transitionTarget?.nextStatus}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {transitionTarget?.nextStatus === "recovered"
                  ? `Confirm that ${transitionTarget.item.amount} ${transitionTarget.item.currency} has been recovered into operating treasury.`
                  : "Escalate this clawback case into formal processor dispute arbitration."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="py-2">
              <Label htmlFor="rev-transition-note" className="text-xs">
                Resolution / Ledger Reference
              </Label>
              <Input
                id="rev-transition-note"
                className="mt-1.5"
                value={transitionNote}
                onChange={(e) => setTransitionNote(e.target.value)}
                placeholder="Optional settlement reference or dispute ticket ID..."
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={confirmTransition}>
                Confirm Update
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
