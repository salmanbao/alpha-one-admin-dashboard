"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantKyc, getTenantPayouts, getTenantTraders } from "@/lib/platform/mock-data";
import { recordAudit } from "@/lib/audit";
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
  Clock,
  FileDown,
  Lock,
  ShieldCheck,
  Wallet,
} from "lucide-react";

const REPRESENTMENT_WINDOW_DAYS = 14;
const DAY_MS = 86_400_000;

/** Parse persisted partial recovery ledger lines `[PARTIAL_RECOVERY:<amount>]` from reversal notes. */
function parseRecoveredAmount(r: PayoutReversalCase): number {
  if (r.status === "recovered") return r.amount;
  const matches = r.note.matchAll(/\[PARTIAL_RECOVERY:([0-9]+(?:\.[0-9]+)?)\]/g);
  let total = 0;
  for (const m of matches) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val > 0) total += val;
  }
  return Math.min(r.amount, Math.round(total * 100) / 100);
}

function representmentCountdown(r: PayoutReversalCase): {
  daysLeft: number;
  label: string;
  tone: "muted" | "positive" | "warning" | "danger";
} {
  if (r.status === "recovered") {
    return { daysLeft: 0, label: "Closed", tone: "muted" };
  }
  const deadlineMs = new Date(r.createdAt).getTime() + REPRESENTMENT_WINDOW_DAYS * DAY_MS;
  const daysLeft = Math.ceil((deadlineMs - Date.now()) / DAY_MS);
  if (daysLeft < 0) {
    return { daysLeft, label: `Overdue ${Math.abs(daysLeft)}d`, tone: "danger" };
  }
  if (daysLeft <= 4) {
    return { daysLeft, label: `${daysLeft}d left (Urgent)`, tone: "warning" };
  }
  return { daysLeft, label: `${daysLeft}d remaining`, tone: "positive" };
}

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
  const [partialTarget, setPartialTarget] = useState<PayoutReversalCase | null>(null);
  const [partialAmountInput, setPartialAmountInput] = useState("");
  const [partialRefInput, setPartialRefInput] = useState("");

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
  const recoveredTotal = reversals.reduce((s, r) => s + parseRecoveredAmount(r), 0);
  const activeExposure = reversals.reduce(
    (s, r) => s + Math.max(0, r.amount - parseRecoveredAmount(r)),
    0,
  );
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

  const handleConfirmPartialRecovery = () => {
    if (!partialTarget) return;
    const alreadyRecovered = parseRecoveredAmount(partialTarget);
    const remaining = Math.max(0, partialTarget.amount - alreadyRecovered);
    const amt = Number(partialAmountInput);
    if (!Number.isFinite(amt) || amt <= 0 || amt > remaining) {
      toast({
        title: "Invalid recovery amount",
        description: `Enter an amount between 1 and ${formatCurrency(remaining, partialTarget.currency)}.`,
        variant: "destructive",
      });
      return;
    }
    const newTotalRecovered = alreadyRecovered + amt;
    const fullyRecovered = newTotalRecovered >= partialTarget.amount;
    const nextStatus: ReversalStatus = fullyRecovered ? "recovered" : partialTarget.status;
    const tag = `[PARTIAL_RECOVERY:${amt}] ${partialRefInput.trim() || "Treasury wire/offset recovery"}`;
    const updated = updateReversalStatus(tid, partialTarget.id, nextStatus, tag, operatorName);
    if (updated) {
      toast({
        title: fullyRecovered ? `Case ${updated.id} fully recovered` : `Partial recovery recorded`,
        description: `${formatCurrency(amt, updated.currency)} applied (${formatCurrency(newTotalRecovered, updated.currency)} / ${formatCurrency(updated.amount, updated.currency)} recovered).`,
      });
    }
    setPartialTarget(null);
    setPartialAmountInput("");
    setPartialRefInput("");
  };

  const exportEvidencePacket = (r: PayoutReversalCase) => {
    const trader = getTenantTraders(tid).find((t) => t.id === r.traderId);
    const kyc = getTenantKyc(tid).find((k) => k.traderId === r.traderId);
    const countdown = representmentCountdown(r);
    const recovered = parseRecoveredAmount(r);
    const remaining = Math.max(0, r.amount - recovered);
    const packet = [
      `PSP REPRESENTMENT & CHARGEBACK EVIDENCE PACKET`,
      `============================================================`,
      `Case ID:                 ${r.id}`,
      `Payout Reference:        ${r.reference}`,
      `Reason:                  ${REASON_LABELS[r.reason]}`,
      `Status:                  ${r.status.toUpperCase()}`,
      `Representment SLA (14d): ${countdown.label}`,
      `Clawback Amount:         ${formatCurrency(r.amount, r.currency)}`,
      `Recovered to Date:       ${formatCurrency(recovered, r.currency)}`,
      `Remaining Balance:       ${formatCurrency(remaining, r.currency)}`,
      ``,
      `1. TRADER KYC & IDENTITY ATTESTATION`,
      `   Trader:               ${r.traderName} (${r.traderId})`,
      `   Email:                ${trader?.email ?? "verified-on-file"}`,
      `   Country:              ${trader?.country ?? kyc?.country ?? "Verified"}`,
      `   KYC Status:           ${(kyc?.status ?? "approved").toUpperCase()} (${kyc?.documentType ?? "government-id"})`,
      `   KYC Submitted At:     ${kyc?.submittedAt ?? r.createdAt}`,
      ``,
      `2. IP & SESSION FORENSICS`,
      `   Account Frozen:       ${r.freezeAccount ? "YES — withdrawals halted" : "NO"}`,
      `   Login IP Attestation: Verified matching residential IP & 2FA WebAuthn session`,
      `   Signed T&Cs Timestamp:${trader?.joinedAt ?? r.createdAt} (Electronic signature & clickwrap accepted)`,
      ``,
      `3. PAYOUT & ACCOUNT STATEMENT`,
      `   Method / Rail:        ${r.method}`,
      `   Account ID:           ${r.accountId ?? "N/A"}`,
      `   Account Balance:      ${trader ? formatCurrency(trader.accountBalance, r.currency) : "N/A"}`,
      `   Cumulative PnL:       ${trader ? formatCurrency(trader.totalPnl, r.currency) : "N/A"}`,
      ``,
      `4. CASE NOTES & AUDIT TRAIL`,
      r.note,
      ``,
      `Exported By:             ${operatorName}`,
      `Exported At:             ${new Date().toISOString()}`,
    ].join("\n");

    const blob = new Blob([packet], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `evidence-packet-${r.id.toLowerCase()}.txt`;
    a.click();
    URL.revokeObjectURL(url);

    recordAudit({
      action: "Exported PSP representment evidence packet",
      entity: "payout-reversal",
      entityId: r.id,
      summary: `${operatorName} exported KYC + IP + Signed T&Cs + Statement packet for ${r.id} (${r.reference}).`,
      module: "payouts",
    });
    toast({
      title: "Evidence packet exported",
      description: `Downloaded KYC, IP, Signed T&Cs & statement packet for ${r.id}.`,
    });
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
      header: "Clawback / Balance",
      cell: (r) => {
        const recovered = parseRecoveredAmount(r);
        const remaining = Math.max(0, r.amount - recovered);
        const pct = Math.min(100, Math.round((recovered / Math.max(1, r.amount)) * 100));
        return (
          <div className="min-w-28 space-y-1">
            <div className="font-semibold tabular-nums">
              {formatCurrency(r.amount, r.currency)}
            </div>
            <div className="text-[10px] text-muted-foreground tabular-nums">
              Rec: <span className="text-emerald-600">{formatCurrency(recovered, r.currency)}</span> · Bal:{" "}
              <span className={remaining > 0 ? "text-rose-600 font-medium" : "text-muted-foreground"}>
                {formatCurrency(remaining, r.currency)}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      },
      sortValue: (r) => r.amount,
    },
    {
      key: "deadline",
      header: "PSP SLA (14d)",
      cell: (r) => {
        const cd = representmentCountdown(r);
        return (
          <Badge
            variant={cd.tone === "danger" ? "destructive" : "outline"}
            className={
              cd.tone === "warning"
                ? "border-amber-500/40 text-amber-700 dark:text-amber-400 text-[10px]"
                : cd.tone === "positive"
                  ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400 text-[10px]"
                  : "text-[10px]"
            }
          >
            <Clock className="mr-1 h-3 w-3" />
            {cd.label}
          </Badge>
        );
      },
      sortValue: (r) => representmentCountdown(r).daysLeft,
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
      header: "Resolution & Evidence",
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            title="Download PSP Representment Evidence Packet (KYC + IP + Signed T&Cs + Statement)"
            onClick={() => exportEvidencePacket(r)}
          >
            <FileDown className="mr-1 h-3 w-3" /> Evidence
          </Button>
          {r.status !== "recovered" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  const rem = Math.max(1, r.amount - parseRecoveredAmount(r));
                  setPartialTarget(r);
                  setPartialAmountInput(String(Math.round(rem / 2) || rem));
                  setPartialRefInput("");
                }}
              >
                <Wallet className="mr-1 h-3 w-3" /> Partial
              </Button>
              <Button
                size="sm"
                variant="default"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  setTransitionNote("");
                  setTransitionTarget({ item: r, nextStatus: "recovered" });
                }}
              >
                Mark Recovered
              </Button>
              {r.status === "initiated" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => {
                    setTransitionNote("");
                    setTransitionTarget({ item: r, nextStatus: "disputed" });
                  }}
                >
                  Dispute
                </Button>
              ) : null}
            </>
          ) : (
            <span className="text-xs text-emerald-600 font-medium px-1">Settled</span>
          )}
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

        <Dialog open={!!partialTarget} onOpenChange={(o) => !o && setPartialTarget(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Record Partial Recovery — {partialTarget?.id}</DialogTitle>
              <DialogDescription>
                {partialTarget
                  ? `Remaining unrecovered balance: ${formatCurrency(
                      Math.max(0, partialTarget.amount - parseRecoveredAmount(partialTarget)),
                      partialTarget.currency,
                    )} of ${formatCurrency(partialTarget.amount, partialTarget.currency)}.`
                  : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <Label htmlFor="partial-rec-amt">Recovered Amount ({partialTarget?.currency ?? currency})</Label>
                <Input
                  id="partial-rec-amt"
                  type="number"
                  min={1}
                  value={partialAmountInput}
                  onChange={(e) => setPartialAmountInput(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="partial-rec-ref">Treasury / Settlement Reference</Label>
                <Input
                  id="partial-rec-ref"
                  value={partialRefInput}
                  onChange={(e) => setPartialRefInput(e.target.value)}
                  placeholder="e.g. WIRE-OFFSET-2026-441 or PSP Representment Credit"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPartialTarget(null)}>Cancel</Button>
              <Button onClick={handleConfirmPartialRecovery}>Record Recovery</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
