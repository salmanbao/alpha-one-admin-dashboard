"use client";

import { useState } from "react";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/platform/data-table";
import { DestructiveActionDialog } from "@/components/platform/destructive-action-dialog";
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
import { formatCurrency, StatusBadge } from "@/components/platform/status";
import { useInvoices } from "@/lib/platform/invoice-store";
import { useDunningRecords, escalateDunning, sendReminder, suspendTenant, reinstateTenant, type DunningRecord } from "@/lib/platform/dunning-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";
import { Download, AlertCircle, CreditCard, AlertTriangle, FileText, Ban, Play } from "lucide-react";

type PendingDunningConfirm =
  | { type: "remind"; dunningId?: string; tenantId: string; tenantName: string; invoiceNumber: string }
  | { type: "escalate"; record: DunningRecord }
  | { type: "reinstate"; record: DunningRecord };

export function PlatformBillingPage() {
  const { navigate, user } = usePlatform();
  const dunningRecords = useDunningRecords();
  const invoices = useInvoices();

  const [pendingConfirm, setPendingConfirm] = useState<PendingDunningConfirm | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<DunningRecord | null>(null);

  // Build billing records from the real invoice store (P0-1).
  const records = invoices.map((inv) => ({
    id: inv.invoiceNumber,
    tenantName: inv.tenantName,
    tenantId: inv.tenantId,
    plan: inv.lines[0]?.description ?? "",
    amount: inv.total,
    currency: inv.currency,
    status: inv.status,
    due: inv.dueDate,
    generated: inv.issueDate,
    method: inv.status === "paid" ? "Card" : "—",
    overdueDays: inv.status === "past due"
      ? Math.max(0, Math.floor((Date.now() - new Date(inv.dueDate).getTime()) / 86400000))
      : 0,
    invoiceId: inv.id as string | undefined,
  }));

  // Separate dunning overdue records for KPI count
  const dunningOverdue = dunningRecords.filter((r) => r.status === "pastDue" || r.status === "overdue");
  const pastDue = records.filter((r) => r.status === "past due").concat(
    dunningOverdue
      .filter((d) => !records.some((r) => r.status === "past due" && r.id === d.invoiceNumber))
      .map((d) => ({
        id: d.invoiceNumber,
        tenantName: d.tenantName,
        tenantId: d.tenantId,
        plan: "",
        amount: d.amount,
        currency: "USD",
        status: "past due" as const,
        due: d.lastReminderAt,
        generated: d.lastReminderAt,
        method: "",
        overdueDays: d.daysOverdue,
        invoiceId: d.invoiceId as string | undefined,
      })),
  );
  const totalRevenue = records.filter((r) => r.status === "paid").reduce((s, r) => s + r.amount, 0);

  // Build dunning actions based on status
  const dunningActions = (record: DunningRecord) => {
    const isPastDue = record.status === "pastDue";
    const isOverdue = record.status === "overdue";
    const isSuspended = record.status === "suspended";

    return (
      <div className="flex items-center gap-1">
        {(isPastDue || isOverdue) && (
          <>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 text-xs"
              onClick={() =>
                setPendingConfirm({
                  type: "remind",
                  dunningId: record.id,
                  tenantId: record.tenantId,
                  tenantName: record.tenantName,
                  invoiceNumber: record.invoiceNumber,
                })
              }
            >
              <AlertCircle className="h-3 w-3" /> Remind
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 text-xs"
              onClick={() => setPendingConfirm({ type: "escalate", record })}
            >
              <AlertTriangle className="h-3 w-3" /> Escalate
            </Button>
          </>
        )}
        {isOverdue && (
          <Button
            size="sm"
            variant="destructive"
            className="h-7 gap-1 text-xs"
            onClick={() => setSuspendTarget(record)}
          >
            <Ban className="h-3 w-3" /> Suspend
          </Button>
        )}
        {isSuspended && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs"
            onClick={() => setPendingConfirm({ type: "reinstate", record })}
          >
            <Play className="h-3 w-3" /> Reinstate
          </Button>
        )}
      </div>
    );
  };

  const downloadStatement = (record: typeof records[0]) => {
    const content = [
      `ALPHA-ONE PFAAS — INVOICE STATEMENT`,
      `Invoice: ${record.id}`,
      `Tenant: ${record.tenantName} (${record.tenantId})`,
      `Plan / Line: ${record.plan || "Platform Subscription"}`,
      `Status: ${record.status.toUpperCase()}`,
      `Amount: ${formatCurrency(record.amount, record.currency)}`,
      `Issued: ${new Date(record.generated).toLocaleDateString()}`,
      `Due Date: ${new Date(record.due).toLocaleDateString()}`,
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${record.id}-${record.tenantId}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    recordAudit({
      actor: user.name,
      action: "billing.statement_downloaded",
      target: record.id,
      severity: "info",
      detail: `Downloaded statement ${record.id} for ${record.tenantName}`,
    });
    toast({ title: "Statement downloaded", description: `${record.id} for ${record.tenantName} saved.` });
  };

  const handleConfirmDunning = () => {
    if (!pendingConfirm) return;
    if (pendingConfirm.type === "remind") {
      if (pendingConfirm.dunningId) {
        const res = sendReminder(pendingConfirm.dunningId);
        toast({ title: res.title, description: res.description });
      } else {
        recordAudit({
          actor: user.name,
          action: "dunning.reminder_sent",
          target: pendingConfirm.tenantId,
          severity: "info",
          detail: `Sent payment reminder for invoice ${pendingConfirm.invoiceNumber} (${pendingConfirm.tenantName}).`,
        });
        toast({
          title: "Payment reminder sent",
          description: `Dispatched reminder to ${pendingConfirm.tenantName} for ${pendingConfirm.invoiceNumber}.`,
        });
      }
    } else if (pendingConfirm.type === "escalate") {
      const res = escalateDunning(pendingConfirm.record.id);
      toast({ title: res.title, description: res.description });
    } else if (pendingConfirm.type === "reinstate") {
      const res = reinstateTenant(pendingConfirm.record.id);
      toast({ title: res.title, description: res.description });
    }
    setPendingConfirm(null);
  };

  const columns: Column<typeof records[0]>[] = [
    { key: "id", header: "Invoice", cell: (r) => <span className="font-mono text-xs">{r.id}</span>, sortValue: (r) => r.id },
    { key: "tenant", header: "Tenant", cell: (r) => <span className="font-medium text-xs">{r.tenantName}</span>, sortValue: (r) => r.tenantName },
    { key: "plan", header: "Plan", cell: (r) => <Badge variant="outline" className="text-[10px] capitalize">{r.plan || "Subscription"}</Badge>, sortValue: (r) => r.plan },
    { key: "amount", header: "Amount", cell: (r) => <span className="tabular-nums text-xs">{formatCurrency(r.amount, r.currency)}</span>, sortValue: (r) => r.amount, numeric: true },
    { key: "due", header: "Due", cell: (r) => <span className="text-xs tabular-nums">{new Date(r.due).toLocaleDateString()}</span>, sortValue: (r) => r.due },
    { key: "status", header: "Status", cell: (r) => <StatusBadge tone={r.status === "paid" ? "success" : r.status === "sent" || r.status === "draft" ? "warning" : r.status === "disputed" ? "info" : "danger"}>{r.status}</StatusBadge>, sortValue: (r) => r.status },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <div className="flex gap-1">
          {r.invoiceId && (
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                navigate("invoice-detail", { id: r.invoiceId! });
              }}
            >
              <FileText className="h-3 w-3 mr-0.5" /> View
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              downloadStatement(r);
            }}
          >
            <Download className="h-3 w-3 mr-0.5" /> Statement
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader title="Billing & Invoices" description="Subscription billing, invoice tracking, and payment status across all tenants." icon={CreditCard} />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-6">
          <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Invoices (30d)</p><p className="text-2xl font-bold tabular-nums">{records.length}</p></CardContent></Card>
          <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Paid revenue</p><p className="text-2xl font-bold tabular-nums">{formatCurrency(totalRevenue)}</p></CardContent></Card>
          <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Pending</p><p className="text-2xl font-bold tabular-nums">{records.filter((r) => r.status === "draft" || r.status === "sent").length}</p></CardContent></Card>
          <Card className={pastDue.length > 0 ? "border-rose-500/30 bg-rose-500/10" : ""}><CardContent className="pt-6"><p className="text-xs text-muted-foreground flex items-center gap-1">Overdue <AlertCircle className="h-3 w-3 text-rose-500" /></p><p className="text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">{pastDue.length}</p></CardContent></Card>
        </div>

        {pastDue.length > 0 && (
          <Card className="mb-6 border-rose-500/30 bg-rose-500/5">
            <CardHeader className="pb-2"><span className="text-sm font-medium text-rose-700 dark:text-rose-300">Overdue payments — action required</span></CardHeader>
            <CardContent>
              <div className="space-y-2">
                {pastDue.map((r) => {
                  const dunningRecord =
                    dunningRecords.find((dr) => dr.tenantId === r.tenantId && dr.invoiceNumber === r.id) ??
                    dunningRecords.find((dr) => dr.tenantId === r.tenantId);
                  if (dunningRecord) {
                    return (
                      <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-3 py-2 border text-xs">
                        <div>
                          <span className="font-mono font-medium">{r.id}</span> — <span>{r.tenantName}</span> {r.plan ? `(${r.plan})` : ""}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-bold tabular-nums">{formatCurrency(r.amount, r.currency)}</span>
                          <span className="text-rose-600 dark:text-rose-400 font-semibold tabular-nums">{r.overdueDays}d overdue</span>
                          {dunningActions(dunningRecord)}
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-3 py-2 border text-xs">
                      <div>
                        <span className="font-mono font-medium">{r.id}</span> — <span>{r.tenantName}</span> {r.plan ? `(${r.plan})` : ""}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold tabular-nums">{formatCurrency(r.amount, r.currency)}</span>
                        <span className="text-rose-600 dark:text-rose-400 font-semibold tabular-nums">{r.overdueDays}d overdue</span>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-xs"
                          onClick={() =>
                            setPendingConfirm({
                              type: "remind",
                              tenantId: r.tenantId,
                              tenantName: r.tenantName,
                              invoiceNumber: r.id,
                            })
                          }
                        >
                          Remind
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="pb-2"><span className="text-sm font-medium">Invoice ledger</span></CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={records}
              rowKey={(r) => r.id}
              onRowClick={(r) => r.invoiceId && navigate("invoice-detail", { id: r.invoiceId })}
              searchableText={(r) => `${r.id} ${r.tenantName} ${r.status}`}
              searchPlaceholder="Search invoices…"
              pageSize={10}
              emptyTitle="No invoices yet"
              emptyDescription="Invoices appear after the first billing cycle."
            />
          </CardContent>
        </Card>
      </PageContent>

      <AlertDialog open={pendingConfirm !== null} onOpenChange={(o) => !o && setPendingConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingConfirm?.type === "remind" && `Send payment reminder to ${pendingConfirm.tenantName}?`}
              {pendingConfirm?.type === "escalate" && `Escalate dunning for ${pendingConfirm.record.tenantName}?`}
              {pendingConfirm?.type === "reinstate" && `Reinstate ${pendingConfirm.record.tenantName}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingConfirm?.type === "remind" &&
                `Dispatches an overdue notice for invoice ${pendingConfirm.invoiceNumber} and records the outreach in the audit log.`}
              {pendingConfirm?.type === "escalate" &&
                `Advances dunning stage for ${pendingConfirm.record.invoiceNumber} from "${pendingConfirm.record.status}" to the next enforcement tier.`}
              {pendingConfirm?.type === "reinstate" &&
                `Clears billing suspension for ${pendingConfirm.record.tenantName} and restores normal subscription status.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDunning}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DestructiveActionDialog
        dialogId="billing-suspend-tenant"
        open={suspendTarget !== null}
        onOpenChange={(o) => !o && setSuspendTarget(null)}
        variant="suspend"
        title={suspendTarget ? `Suspend ${suspendTarget.tenantName} for non-payment?` : ""}
        consequence={
          suspendTarget
            ? `Suspends ${suspendTarget.tenantName} over unpaid invoice ${suspendTarget.invoiceNumber} (${formatCurrency(suspendTarget.amount, "USD")}). Traders lose access until payment clears.`
            : ""
        }
        reasonLabel="Suspension reason (required)"
        onConfirm={(reason) => {
          if (!suspendTarget) return;
          const res = suspendTenant(suspendTarget.id, reason);
          toast({ title: res.title, description: res.description });
          setSuspendTarget(null);
        }}
      />
    </Page>
  );
}
