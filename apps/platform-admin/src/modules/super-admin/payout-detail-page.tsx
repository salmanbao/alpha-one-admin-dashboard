"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DestructiveActionDialog } from "@/components/platform/destructive-action-dialog";
import { PromptDialog } from "@/components/platform/prompt-dialog";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { PayoutLedgerEntry, useLedgerForTenant } from "@/lib/platform/payout-ledger";
import {
  usePayouts,
  approvePayout,
  holdPayout,
  releasePayout,
  retryPayout,
  cancelPayout,
  attachEvidence,
  addNote,
  type PlatformPayout,
} from "@/lib/platform/payout-store";
import { tenants as allTenants } from "@/lib/platform/mock-data";
import { toast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle,
  DollarSign,
  FilePlus2,
  MessageSquarePlus,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Share2,
  User,
  Wallet,
  XCircle,
} from "lucide-react";

const entryTone = (type: PayoutLedgerEntry["type"]) =>
  type === "clawback" || type === "fail"
    ? "danger"
    : type === "execute" || type === "release"
      ? "success"
      : type === "hold"
        ? "warning"
        : "info";

const payoutStatusTone = (status: string) =>
  status === "paid" || status === "approved"
    ? "success"
    : status === "failed" || status === "rejected" || status === "cancelled"
      ? "danger"
      : status === "on-hold"
        ? "warning"
        : "info";

type PayoutLifecycleAction = "approve" | "hold" | "release" | "retry" | "cancel";

export function PayoutDetailPage({ params }: { params: Record<string, string> }) {
  const { navigate, user } = usePlatform();
  const payoutId = params.payoutId ?? params.id ?? "";
  const payouts = usePayouts();
  const payout = payouts.find((p) => p.id === payoutId);
  const tenantId = payout?.tenantId ?? "";
  const tenant = allTenants.find((t) => t.id === tenantId);
  const tenantName = tenant ? tenant.name : tenantId;

  const ledgerEntries = useLedgerForTenant(tenantId);

  const [pendingAction, setPendingAction] = useState<PayoutLifecycleAction | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [evidenceType, setEvidenceType] = useState<"bank-confirmation" | "transaction-hash" | "psp-receipt" | "other">("transaction-hash");
  const [evidenceRef, setEvidenceRef] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<PayoutLedgerEntry | null>(null);

  const columns: Column<PayoutLedgerEntry>[] = useMemo(() => {
    return [
      {
        key: "at",
        header: "Time",
        cell: (e) => <span className="font-mono text-xs tabular-nums">{new Date(e.at).toLocaleString()}</span>,
        sortValue: (e) => e.at,
      },
      {
        key: "type",
        header: "Type",
        cell: (e) => <StatusBadge tone={entryTone(e.type)}>{e.type}</StatusBadge>,
        sortValue: (e) => e.type,
      },
      {
        key: "reference",
        header: "Reference",
        cell: (e) => <span className="font-mono text-xs">{e.reference}</span>,
        sortValue: (e) => e.reference,
      },
      {
        key: "tenant",
        header: "Tenant",
        cell: (e) => (
          <span className="text-sm font-medium">
            {allTenants.find((t) => t.id === e.tenantId)?.name ?? e.tenantId}
          </span>
        ),
        sortValue: (e) => allTenants.find((t) => t.id === e.tenantId)?.name ?? e.tenantId,
      },
      {
        key: "trader",
        header: "Trader",
        cell: (e) => <span className="text-sm">{e.traderName}</span>,
        sortValue: (e) => e.traderName,
      },
      {
        key: "currency",
        header: "Currency",
        cell: (e) => <span className="font-mono text-xs">{e.currency}</span>,
      },
      {
        key: "amount",
        header: "Amount",
        numeric: true,
        cell: (e) => (
          <span className={`font-mono text-sm tabular-nums ${e.signedAmount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
            {e.signedAmount >= 0 ? "+" : "-"}{formatCurrency(Math.abs(e.signedAmount), e.currency)}
          </span>
        ),
        sortValue: (e) => e.signedAmount,
      },
      {
        key: "actor",
        header: "Actor",
        cell: (e) => <span className="text-sm">{e.actor}</span>,
      },
      {
        key: "reason",
        header: "Reason",
        cell: (e) => (
          <span className="block max-w-xs truncate text-sm" title={e.reason}>
            {e.reason}
          </span>
        ),
        sortValue: (e) => e.reason,
      },
    ];
  }, []);

  if (!payout) {
    return (
      <Page>
        <PageHeader
          title="Payout Detail"
          description="Select a payout record to inspect its settlement ledger and evidence attachments."
          icon={ArrowRight}
          actions={
            <Button size="sm" variant="outline" onClick={() => navigate("payout-ledger")}>
              <ArrowLeft className="me-1.5 h-3.5 w-3.5" />
              Back to Ledger
            </Button>
          }
        />
        <PageContent>
          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Select a Payout ({payouts.length})</span>
            </CardHeader>
            <CardContent className="space-y-2">
              {payouts.map((p) => {
                const tName = allTenants.find((t) => t.id === p.tenantId)?.name ?? p.tenantId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => navigate("payout-detail", { payoutId: p.id })}
                    className="flex w-full items-center justify-between gap-3 rounded-md border bg-card px-3 py-2.5 text-start transition-colors hover:bg-muted/50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold">{p.reference}</span>
                        <Badge variant="outline" className="text-[10px]">{tName}</Badge>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {p.traderName} · {p.method} · {new Date(p.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-sm font-semibold tabular-nums">
                        {formatCurrency(p.amount, p.currency)}
                      </span>
                      <StatusBadge tone={payoutStatusTone(p.status)}>{p.status}</StatusBadge>
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>
        </PageContent>
      </Page>
    );
  }

  function runLifecycleAction(action: PayoutLifecycleAction, reason: string, p: PlatformPayout) {
    const res =
      action === "approve"
        ? approvePayout(p.id, user.name, reason)
        : action === "hold"
          ? holdPayout(p.id, user.name, reason)
          : action === "release"
            ? releasePayout(p.id, user.name, reason)
            : action === "retry"
              ? retryPayout(p.id, user.name, reason)
              : cancelPayout(p.id, user.name, reason);
    if (res.ok) {
      toast({
        title: `Payout ${action} updated`,
        description: `${p.reference} transitioned — ledger & audit updated.`,
      });
    } else {
      toast({
        title: "Action blocked",
        description: res.error ?? "The payout status does not allow that transition.",
        variant: "destructive",
      });
    }
    setPendingAction(null);
  }

  const evidenceBlock = (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      {payout.evidence && (
        <div className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          <p className="mb-1 flex items-center gap-1 font-medium text-foreground">
            <Share2 className="h-4 w-4" /> Evidence Attachments
          </p>
          <ul className="list-inside list-disc space-y-1 text-xs">
            <li>
              <strong>{payout.evidence.type}:</strong> <span className="font-mono">{payout.evidence.reference}</span>
            </li>
            <li className="tabular-nums">
              <strong>Attached:</strong> {new Date(payout.evidence.attachedAt).toLocaleString()}
            </li>
          </ul>
        </div>
      )}
      {payout.notes && (
        <div className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          <p className="mb-1 flex items-center gap-1 font-medium text-foreground">
            <MessageSquarePlus className="h-4 w-4" /> Operator Notes
          </p>
          <p className="text-xs whitespace-pre-wrap">{payout.notes}</p>
        </div>
      )}
    </div>
  );

  return (
    <Page>
      <PageHeader
        title={`Payout Detail: ${payout.reference}`}
        description={`Complete money-movement ledger and settlement telemetry for ${payout.reference}.`}
        icon={ArrowRight}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={payoutStatusTone(payout.status)}>{payout.status}</StatusBadge>
            <Button size="sm" variant="outline" onClick={() => navigate("tenant-detail", { id: tenantId })}>
              <Building2 className="me-1.5 h-3.5 w-3.5" />
              {tenantName}
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("payout-ledger")}>
              <ArrowLeft className="me-1.5 h-3.5 w-3.5" />
              Back to Ledger
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-4">
          <MetricCard label="Tenant" value={tenantName} icon={Building2} />
          <MetricCard label="Trader" value={payout.traderName} icon={User} />
          <MetricCard label="Amount" value={formatCurrency(payout.amount, payout.currency)} icon={DollarSign} />
          <MetricCard label="Method" value={payout.method} icon={Wallet} />
        </div>

        <Card className="mb-4">
          <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {payout.status === "pending" && (
                <>
                  <Button size="sm" onClick={() => setPendingAction("approve")}>
                    <CheckCircle className="me-1.5 h-3.5 w-3.5" /> Approve
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setPendingAction("hold")}>
                    <PauseCircle className="me-1.5 h-3.5 w-3.5" /> Hold
                  </Button>
                </>
              )}
              {payout.status === "on-hold" && (
                <Button size="sm" variant="outline" onClick={() => setPendingAction("release")}>
                  <PlayCircle className="me-1.5 h-3.5 w-3.5" /> Release
                </Button>
              )}
              {payout.status === "failed" && (
                <Button size="sm" variant="outline" onClick={() => setPendingAction("retry")}>
                  <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Retry
                </Button>
              )}
              {["pending", "approved", "on-hold"].includes(payout.status) && (
                <Button size="sm" variant="destructive" onClick={() => setPendingAction("cancel")}>
                  <XCircle className="me-1.5 h-3.5 w-3.5" /> Cancel
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setEvidenceOpen(true)}>
                <FilePlus2 className="me-1.5 h-3.5 w-3.5" /> Attach Evidence
              </Button>
              <Button size="sm" variant="outline" onClick={() => setNoteOpen(true)}>
                <MessageSquarePlus className="me-1.5 h-3.5 w-3.5" /> Add Note
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <span className="text-sm font-medium">Ledger Entries</span>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={ledgerEntries.filter((e) => e.payoutId === payoutId)}
              rowKey={(e) => e.id}
              pageSize={25}
              onRowClick={(e) => setSelectedEntry(e)}
              searchableText={(e) => `${e.reference} ${e.traderName} ${e.tenantId}`}
              emptyTitle={`No ledger entries for ${payout.reference}`}
              emptyDescription="No ledger entries found for this payout."
            />
          </CardContent>
        </Card>
        {evidenceBlock}
      </PageContent>

      <DestructiveActionDialog
        dialogId={`payout-detail-${pendingAction ?? "none"}`}
        open={pendingAction !== null}
        onOpenChange={(o) => !o && setPendingAction(null)}
        variant={pendingAction === "cancel" ? "reject-payout" : "custom"}
        title={pendingAction ? `Confirm ${pendingAction} for ${payout.reference}?` : ""}
        consequence={`Moves payout ${payout.reference} (${formatCurrency(payout.amount, payout.currency)}) through the ledger and writes an immutable audit entry.`}
        reasonLabel="Audit reason (required)"
        onConfirm={(reason) => {
          if (pendingAction) runLifecycleAction(pendingAction, reason, payout);
        }}
      />

      <Dialog open={evidenceOpen} onOpenChange={setEvidenceOpen}>
        <DialogContent className="sm:max-w-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!evidenceRef.trim()) return;
              const res = attachEvidence(payout.id, user.name, evidenceType, evidenceRef.trim());
              if (res.ok) {
                toast({ title: "Evidence attached", description: `${evidenceType}: ${evidenceRef.trim()}` });
                setEvidenceRef("");
                setEvidenceOpen(false);
              }
            }}
          >
            <DialogHeader>
              <DialogTitle>Attach Settlement Evidence</DialogTitle>
              <DialogDescription>
                Attach a transaction hash, wire reference, or compliance receipt to {payout.reference}.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-4">
              <div className="space-y-1.5">
                <Label>Evidence Type</Label>
                <Select
                  value={evidenceType}
                  onValueChange={(v) => setEvidenceType(v as "bank-confirmation" | "transaction-hash" | "psp-receipt" | "other")}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="transaction-hash">Blockchain Tx Hash</SelectItem>
                    <SelectItem value="bank-confirmation">Bank Wire Reference</SelectItem>
                    <SelectItem value="psp-receipt">PSP / Compliance Receipt</SelectItem>
                    <SelectItem value="other">Other Settlement Proof</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="evidence-ref">Reference / Hash</Label>
                <Input
                  id="evidence-ref"
                  value={evidenceRef}
                  onChange={(e) => setEvidenceRef(e.target.value)}
                  placeholder="e.g. 0x89f... or WIRE-2026-991"
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEvidenceOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={!evidenceRef.trim()}>Attach Evidence</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PromptDialog
        open={noteOpen}
        onOpenChange={setNoteOpen}
        title={`Add Operator Note — ${payout.reference}`}
        description="Notes are appended to the payout record and logged in the money-movement ledger."
        label="Operator note"
        placeholder="e.g. Verified beneficiary IBAN match with KYC dossier"
        confirmLabel="Save Note"
        onConfirm={(note) => {
          const res = addNote(payout.id, user.name, note);
          if (res.ok) {
            toast({ title: "Note added", description: `Saved note on ${payout.reference}.` });
          }
        }}
      />

      <Sheet open={selectedEntry !== null} onOpenChange={(o) => !o && setSelectedEntry(null)}>
        <SheetContent size="md">
          {selectedEntry && (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle className="font-mono text-base">{selectedEntry.id}</SheetTitle>
                  <StatusBadge
                    tone={
                      selectedEntry.signedAmount > 0
                        ? "success"
                        : selectedEntry.signedAmount < 0
                          ? "danger"
                          : "info"
                    }
                  >
                    {selectedEntry.signedAmount > 0
                      ? "credit"
                      : selectedEntry.signedAmount < 0
                        ? "debit"
                        : "neutral"}
                  </StatusBadge>
                </div>
                <SheetDescription>
                  {selectedEntry.type.toUpperCase()} · {new Date(selectedEntry.at).toLocaleString()}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4 text-sm">
                <div className="rounded-lg border bg-muted/30 p-3.5">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Signed Delta
                  </p>
                  <p
                    className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                      selectedEntry.signedAmount > 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : selectedEntry.signedAmount < 0
                          ? "text-rose-700 dark:text-rose-400"
                          : "text-foreground"
                    }`}
                  >
                    {selectedEntry.signedAmount > 0 ? "+" : selectedEntry.signedAmount < 0 ? "-" : ""}
                    {formatCurrency(Math.abs(selectedEntry.signedAmount), selectedEntry.currency)}
                  </p>
                </div>
                <div className="rounded-lg border bg-card p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Reference</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-medium">{selectedEntry.reference}</span>
                      <DrawerCopyButton
                        value={selectedEntry.reference}
                        iconOnly
                        variant="ghost"
                        toastTitle="Reference copied"
                        className="h-5 w-5"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Entry Type</span>
                    <span className="font-medium capitalize">{selectedEntry.type}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Transition</span>
                    <span className="font-mono">
                      {selectedEntry.fromStatus
                        ? `${selectedEntry.fromStatus} → ${selectedEntry.toStatus}`
                        : selectedEntry.toStatus ?? "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Actor</span>
                    <span className="font-medium">{selectedEntry.actor}</span>
                  </div>
                </div>
                <div className="rounded-lg border bg-card p-3.5">
                  <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Reason / Audit Detail
                  </p>
                  <p className="text-xs leading-relaxed text-foreground">{selectedEntry.reason}</p>
                </div>
              </SheetBody>
              <SheetFooter className="sm:justify-between">
                <DrawerCopyButton
                  value={selectedEntry.id}
                  label="Copy Entry ID"
                  toastTitle="Ledger entry ID copied"
                  className="h-8 text-xs"
                />
                <Button variant="outline" size="sm" onClick={() => setSelectedEntry(null)}>
                  Close
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </Page>
  );
}