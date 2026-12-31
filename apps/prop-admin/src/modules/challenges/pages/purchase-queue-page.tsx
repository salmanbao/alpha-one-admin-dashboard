"use client";

/**
 * Purchase Queue — Institutional Fulfillment, Pre-Provisioning Risk & SLA Desk.
 *
 * Preserves live cross-app intake (`useCrossAppPurchases`) and all
 * `purchase-operator-store` write paths while closing prop-firm ops gaps:
 *   - RBAC guard (`challenge.update`) with read-only mode
 *   - 4-card KPI strip (Needs Fulfillment, Pending Value, SLA Breaches, Risk/Hold)
 *   - Deterministic seeded fulfillment orders when cross-app queue is empty
 *   - Pre-provisioning compliance risk flags (KYC, open breach, suspended, velocity, SLA)
 *   - Persisted compliance holds (`purchase-queue-holds-store`) + bulk actions
 *   - Proper Input subject + canned templates in Contact Trader dialog
 *   - Order Fulfillment Inspector, wizard template assignment & CSV export
 */

import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  DollarSign,
  Download,
  History,
  Lock,
  MessageSquare,
  Package,
  PauseCircle,
  PlayCircle,
  Search,
  Server,
  ShieldAlert,
  User,
} from "lucide-react";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import {
  useCrossAppPurchases,
  type PurchaseRecord,
} from "@/lib/platform/cross-app-intake";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  challengeTypes,
  getTenantBreaches,
  getTenantKyc,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { usePublishedChallengeTemplates } from "@/modules/challenges/challenge-templates-store";
import {
  assignProduct,
  contactTrader,
  refundPurchase,
  triggerProvisioning,
  useAllOrderOps,
} from "@/modules/challenges/purchase-operator-store";
import {
  bulkPlacePurchasesOnHold,
  placePurchaseOnHold,
  releasePurchaseHold,
  usePurchaseQueueHoldsState,
} from "@/modules/challenges/purchase-queue-holds-store";
import {
  CONTACT_TEMPLATES,
  HOLD_REASON_PRESETS,
  RISK_FLAG_META,
  buildPurchaseQueueCsvRows,
  buildQueuePurchases,
  computePurchaseQueueKpis,
  enrichPurchaseQueueRows,
  filterAndSortPurchaseQueue,
  validateQueueAuditReason,
  type EnrichedPurchaseQueueRow,
  type PurchaseQueueStage,
} from "@/modules/challenges/purchase-queue-logic";

type ActionKind = "assign" | "refund" | "contact" | "hold";

interface DialogState {
  kind: ActionKind;
  targets: PurchaseRecord[];
  refundReason?: string;
  holdReason?: string;
  subject?: string;
  body?: string;
  error?: string | null;
}

function stageBadgeTone(
  stage: PurchaseQueueStage,
): "success" | "danger" | "warning" | "info" {
  switch (stage) {
    case "provisioned":
      return "success";
    case "refunded":
      return "danger";
    case "on_hold":
      return "warning";
    default:
      return "info";
  }
}

function stageLabel(stage: PurchaseQueueStage): string {
  switch (stage) {
    case "needs_action":
      return "Needs Action";
    case "on_hold":
      return "On Hold";
    case "provisioned":
      return "Provisioned";
    case "refunded":
      return "Refunded";
  }
}

function formatAge(mins: number): string {
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  }
  return `${mins}m`;
}

export function PurchaseQueuePage() {
  const { user, runtime, navigate } = usePlatform();
  const canManage = hasPermission(user, "challenge.update");
  const actorName = user?.name ?? user?.email ?? "Fulfillment Ops";
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const currency = runtime.tenant?.currency ?? "USD";

  const livePurchases = useCrossAppPurchases(tenantId);
  const allOps = useAllOrderOps();
  const holdsState = usePurchaseQueueHoldsState();
  const publishedTemplates = usePublishedChallengeTemplates();

  const tenantData = React.useMemo(
    () => ({
      traders: getTenantTraders(tenantId),
      kyc: getTenantKyc(tenantId),
      breaches: getTenantBreaches(tenantId),
    }),
    [tenantId],
  );

  // Capture mount timestamp once for deterministic SLA calculations within session
  const [nowMs] = React.useState(() => Date.now());

  const items = React.useMemo(
    () =>
      buildQueuePurchases({
        tenantId,
        livePurchases,
        traders: tenantData.traders,
        nowMs,
      }),
    [tenantId, livePurchases, tenantData.traders, nowMs],
  );

  const enrichedRows = React.useMemo(
    () =>
      enrichPurchaseQueueRows({
        items,
        allOps,
        holdsByOrderId: holdsState.holdsByOrderId,
        traders: tenantData.traders,
        kyc: tenantData.kyc,
        breaches: tenantData.breaches,
        nowMs,
      }),
    [items, allOps, holdsState.holdsByOrderId, tenantData, nowMs],
  );

  const kpis = React.useMemo(
    () => computePurchaseQueueKpis(enrichedRows),
    [enrichedRows],
  );

  // Filters & sorting
  const [stageFilter, setStageFilter] = React.useState<
    PurchaseQueueStage | "all"
  >("all");
  const [riskOnly, setRiskOnly] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [sortBy, setSortBy] = React.useState<
    "sla_oldest" | "amount_desc" | "risk_desc"
  >("sla_oldest");

  const visibleRows = React.useMemo(
    () =>
      filterAndSortPurchaseQueue(enrichedRows, {
        stage: stageFilter,
        riskOnly,
        query: searchQuery,
        sortBy,
      }),
    [enrichedRows, stageFilter, riskOnly, searchQuery, sortBy],
  );

  const visibleIds = React.useMemo(
    () => visibleRows.map((r) => r.item.orderId),
    [visibleRows],
  );
  const selection = useRowSelection("purchase-queue", visibleIds);

  // Dialogs
  const [dialog, setDialog] = React.useState<DialogState | null>(null);
  const [confirmRefund, setConfirmRefund] = React.useState(false);
  const [inspectRow, setInspectRow] =
    React.useState<EnrichedPurchaseQueueRow | null>(null);

  const closeDialog = React.useCallback(() => {
    setDialog(null);
    setConfirmRefund(false);
  }, []);

  const assignableProducts = React.useMemo(() => {
    const base = challengeTypes.map((ct) => ({
      id: ct.id,
      name: ct.name,
      description: ct.description,
      source: "Core" as const,
    }));
    const wizard = publishedTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description || "Published from Challenge Wizard",
      source: "Wizard" as const,
    }));
    return [...wizard, ...base];
  }, [publishedTemplates]);

  /* ---------------- Handlers ---------------- */

  const handleAssignProduct = (
    record: PurchaseRecord,
    product: { id: string; name: string },
  ) => {
    if (!canManage) return;
    assignProduct(record, product, actorName);
    toast({
      title: "Product assigned",
      description: `#${record.orderId} → ${product.name}`,
    });
    closeDialog();
  };

  const handleTriggerProvisioning = (record: PurchaseRecord) => {
    if (!canManage) return;
    triggerProvisioning(record, actorName);
    toast({
      title: "Provisioning triggered",
      description: `#${record.orderId} dispatched for ${record.traderName}.`,
    });
  };

  const handleBulkProvisionClean = () => {
    if (!canManage) return;
    const selected = visibleRows.filter((r) =>
      selection.selectedIds.has(r.item.orderId),
    );
    const clean = selected.filter((r) => r.readyForProvisioning);
    const skipped = selected.length - clean.length;
    clean.forEach((r) => triggerProvisioning(r.item, actorName));
    selection.clear();
    toast({
      title: `Provisioned ${clean.length} clean order(s)`,
      description:
        skipped > 0
          ? `Skipped ${skipped} order(s) blocked by risk flags, holds, or status.`
          : "All selected orders dispatched.",
    });
  };

  const handleSubmitHold = () => {
    if (!dialog || dialog.kind !== "hold" || !canManage) return;
    const err = validateQueueAuditReason(dialog.holdReason ?? "");
    if (err) {
      setDialog({ ...dialog, error: err });
      return;
    }
    if (dialog.targets.length === 1) {
      const t = dialog.targets[0];
      placePurchaseOnHold(t.orderId, t.traderName, dialog.holdReason!, actorName);
      toast({ title: `Placed #${t.orderId} on compliance hold` });
    } else {
      bulkPlacePurchasesOnHold(
        dialog.targets.map((t) => ({
          orderId: t.orderId,
          traderName: t.traderName,
        })),
        dialog.holdReason!,
        actorName,
      );
      toast({
        title: `Placed ${dialog.targets.length} orders on compliance hold`,
      });
    }
    selection.clear();
    closeDialog();
  };

  const handleSubmitRefund = () => {
    if (!dialog || dialog.kind !== "refund" || !canManage) return;
    const t = dialog.targets[0];
    refundPurchase(t, dialog.refundReason ?? "", actorName);
    toast({
      title: "Purchase refunded",
      description: `#${t.orderId} refunded ${formatCurrency(t.amount, t.currency)}`,
    });
    closeDialog();
  };

  const handleSubmitContact = () => {
    if (!dialog || dialog.kind !== "contact" || !canManage) return;
    if (!dialog.subject?.trim() || !dialog.body?.trim()) {
      setDialog({ ...dialog, error: "Subject and message are required." });
      return;
    }
    const t = dialog.targets[0];
    contactTrader(t, dialog.subject.trim(), dialog.body.trim(), actorName);
    toast({
      title: "Message sent to trader inbox",
      description: `#${t.orderId}: ${dialog.subject.trim()}`,
    });
    closeDialog();
  };

  const handleExportCsv = () => {
    const rows = buildPurchaseQueueCsvRows(visibleRows);
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`purchase-queue-${stamp}.csv`, rows);
  };

  /* ---------------- Columns ---------------- */

  const columns: Column<EnrichedPurchaseQueueRow>[] = [
    {
      key: "select",
      header: (
        <Checkbox
          checked={selection.isAllSelected(visibleIds) && visibleIds.length > 0}
          onCheckedChange={() => selection.toggleAll(visibleIds)}
          aria-label="Select all visible orders"
        />
      ),
      className: "w-10",
      cell: (row) => (
        <Checkbox
          checked={selection.isSelected(row.item.orderId)}
          onCheckedChange={() => selection.toggle(row.item.orderId)}
          aria-label={`Select order ${row.item.orderId}`}
        />
      ),
    },
    {
      key: "order",
      header: "Order & Source",
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setInspectRow(row)}
              className="font-mono text-xs font-semibold hover:underline"
            >
              #{row.item.orderId}
            </button>
            <Badge variant="outline" className="text-[10px]">
              {row.item.queueSource}
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {new Date(row.item.createdAt).toLocaleString("en-US", {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </div>
      ),
    },
    {
      key: "trader",
      header: "Trader & Compliance",
      cell: (row) => (
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setInspectRow(row)}
            className="font-medium text-foreground hover:underline"
          >
            {row.item.traderName}
          </button>
          <div className="flex flex-wrap gap-1">
            <StatusBadge
              tone={
                row.kycStatus === "approved"
                  ? "success"
                  : row.kycStatus === "rejected"
                    ? "danger"
                    : "warning"
              }
            >
              KYC: {row.kycStatus}
            </StatusBadge>
            {row.openBreachesCount > 0 && (
              <StatusBadge tone="danger">
                {row.openBreachesCount} breach{row.openBreachesCount === 1 ? "" : "es"}
              </StatusBadge>
            )}
          </div>
        </div>
      ),
    },
    {
      key: "plan",
      header: "Plan & Payment",
      cell: (row) => (
        <div className="space-y-0.5 text-xs">
          <p className="font-semibold tabular-nums">
            {formatCurrency(row.item.amount, row.item.currency)}
          </p>
          <p className="text-muted-foreground">
            {row.ops?.assignment?.productName ??
              row.item.challengeType ??
              "Unassigned"}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {row.item.method ?? "Payment method unknown"}
          </p>
        </div>
      ),
    },
    {
      key: "sla",
      header: "SLA & Risk Signals",
      cell: (row) => (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <StatusBadge
              tone={
                row.slaStatus === "breached"
                  ? "danger"
                  : row.slaStatus === "warning"
                    ? "warning"
                    : "muted"
              }
            >
              <Clock className="me-1 inline h-3 w-3" />
              {formatAge(row.ageMinutes)}
            </StatusBadge>
            {row.riskScore > 0 && (
              <span className="font-mono text-[10px] text-muted-foreground">
                risk {row.riskScore}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {row.riskFlags.length === 0 ? (
              <StatusBadge tone="success">Clean</StatusBadge>
            ) : (
              row.riskFlags.map((code) => (
                <StatusBadge key={code} tone={RISK_FLAG_META[code].severity}>
                  {RISK_FLAG_META[code].label}
                </StatusBadge>
              ))
            )}
          </div>
        </div>
      ),
    },
    {
      key: "stage",
      header: "Stage",
      cell: (row) => (
        <div className="space-y-0.5">
          <StatusBadge tone={stageBadgeTone(row.stage)}>
            {stageLabel(row.stage)}
          </StatusBadge>
          {row.hold && (
            <p className="max-w-[160px] truncate text-[10px] text-muted-foreground">
              {row.hold.reason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Controls",
      className: "text-right",
      cell: (row) => (
        <div className="flex flex-wrap items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => setInspectRow(row)}
          >
            Inspect
          </Button>
          {!row.ops?.assignment && row.stage !== "refunded" && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={!canManage}
              onClick={() =>
                setDialog({ kind: "assign", targets: [row.item] })
              }
            >
              <User className="me-1 h-3 w-3" /> Assign
            </Button>
          )}
          {row.stage === "on_hold" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={!canManage}
              onClick={() => {
                releasePurchaseHold(
                  row.item.orderId,
                  row.item.traderName,
                  actorName,
                );
                toast({ title: `Released hold on #${row.item.orderId}` });
              }}
            >
              <PlayCircle className="me-1 h-3 w-3" /> Release
            </Button>
          ) : (
            row.stage === "needs_action" && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                disabled={!canManage}
                onClick={() =>
                  setDialog({
                    kind: "hold",
                    targets: [row.item],
                    holdReason: "",
                    error: null,
                  })
                }
              >
                <PauseCircle className="me-1 h-3 w-3" /> Hold
              </Button>
            )
          )}
          {row.stage === "needs_action" && (
            <Button
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={!canManage}
              onClick={() => handleTriggerProvisioning(row.item)}
            >
              <Server className="me-1 h-3 w-3" /> Provision
            </Button>
          )}
          {row.stage !== "refunded" && row.stage !== "provisioned" && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-destructive hover:text-destructive"
              disabled={!canManage}
              onClick={() =>
                setDialog({
                  kind: "refund",
                  targets: [row.item],
                  refundReason: "",
                  error: null,
                })
              }
            >
              Refund
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            disabled={!canManage}
            title="Contact trader"
            onClick={() =>
              setDialog({
                kind: "contact",
                targets: [row.item],
                subject: "",
                body: "",
                error: null,
              })
            }
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Purchase Queue"
        description="Pre-provisioning fulfillment desk with SLA tracking, compliance holds, risk screening, bulk provisioning, and cross-app trader comms."
        icon={Package}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("provisioning-queue")}
            >
              <Server className="me-1.5 h-3.5 w-3.5" /> Provisioning Queue
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("abandoned-checkouts")}
            >
              <AlertTriangle className="me-1.5 h-3.5 w-3.5 text-amber-600" />
              Abandoned Checkouts
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("purchase-history")}
            >
              <History className="me-1.5 h-3.5 w-3.5" /> History
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canManage && (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardContent className="flex items-center gap-2.5 py-3 text-xs text-muted-foreground">
              <Lock className="h-4 w-4 shrink-0 text-amber-600" />
              Read-only access: assigning products, placing holds, triggering provisioning, or issuing refunds requires{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-foreground">
                challenge.update
              </code>
              .
            </CardContent>
          </Card>
        )}

        {/* 4-Card KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Needs Fulfillment"
            value={String(kpis.needsActionCount)}
            deltaLabel={`${kpis.provisionedCount} provisioned · ${kpis.refundedCount} refunded`}
            icon={Package}
            tone="info"
          />
          <MetricCard
            label="Pending Queue Value"
            value={formatCurrency(kpis.pendingGrossValueUsd, currency)}
            deltaLabel="Across open & held orders"
            icon={DollarSign}
          />
          <MetricCard
            label="SLA Breaches (>60m)"
            value={String(kpis.slaBreachedCount)}
            deltaLabel="Open orders awaiting > 1h"
            icon={Clock}
            tone={kpis.slaBreachedCount > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Risk Flagged / On Hold"
            value={`${kpis.riskFlaggedCount} flagged`}
            deltaLabel={`${kpis.onHoldCount} on compliance hold`}
            icon={ShieldAlert}
            tone={
              kpis.riskFlaggedCount > 0 || kpis.onHoldCount > 0
                ? "warning"
                : "positive"
            }
          />
        </div>

        {/* Filter, Search, Sort & Bulk Toolbar */}
        <Card>
          <CardContent className="space-y-4 pt-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search order, trader, plan, method…"
                  className="pl-8"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: "all", label: `All (${kpis.totalCount})` },
                      {
                        id: "needs_action",
                        label: `Needs Action (${kpis.needsActionCount})`,
                      },
                      { id: "on_hold", label: `On Hold (${kpis.onHoldCount})` },
                      {
                        id: "provisioned",
                        label: `Provisioned (${kpis.provisionedCount})`,
                      },
                      {
                        id: "refunded",
                        label: `Refunded (${kpis.refundedCount})`,
                      },
                    ] as const
                  ).map((pill) => (
                    <Button
                      key={pill.id}
                      size="sm"
                      variant={stageFilter === pill.id ? "default" : "outline"}
                      className="h-8 text-xs"
                      onClick={() => setStageFilter(pill.id)}
                    >
                      {pill.label}
                    </Button>
                  ))}
                </div>

                <Button
                  size="sm"
                  variant={riskOnly ? "destructive" : "outline"}
                  className="h-8 gap-1 text-xs"
                  onClick={() => setRiskOnly((v) => !v)}
                >
                  <ShieldAlert className="h-3.5 w-3.5" /> Risk Only
                </Button>

                <Select
                  value={sortBy}
                  onValueChange={(v) =>
                    setSortBy(
                      v as "sla_oldest" | "amount_desc" | "risk_desc",
                    )
                  }
                >
                  <SelectTrigger className="h-8 w-40 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sla_oldest">SLA Oldest First</SelectItem>
                    <SelectItem value="amount_desc">Highest Value</SelectItem>
                    <SelectItem value="risk_desc">Highest Risk Score</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {selection.count > 0 && (
              <BulkActionsBar
                count={selection.count}
                total={visibleIds.length}
                onClear={selection.clear}
              >
                <Button
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  disabled={!canManage}
                  onClick={handleBulkProvisionClean}
                >
                  <Server className="h-3.5 w-3.5" /> Bulk Provision Clean
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 text-xs"
                  disabled={!canManage}
                  onClick={() => {
                    const targets = visibleRows
                      .filter((r) => selection.selectedIds.has(r.item.orderId))
                      .map((r) => r.item);
                    setDialog({
                      kind: "hold",
                      targets,
                      holdReason: "",
                      error: null,
                    });
                  }}
                >
                  <PauseCircle className="h-3.5 w-3.5" /> Bulk Place on Hold
                </Button>
              </BulkActionsBar>
            )}

            <DataTable
              columns={columns}
              data={visibleRows}
              rowKey={(r) => r.item.orderId}
              emptyTitle="No matching purchase orders"
              emptyDescription="Adjust stage, risk, or search filters to view orders."
            />
          </CardContent>
        </Card>

        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ClipboardList className="h-3.5 w-3.5" />
          Actions write to the shared <code>purchase-ops</code> and{" "}
          <code>purchase-queue-holds</code> stores, emit cross-app lifecycle events, and log to the global audit trail.
        </p>
      </PageContent>

      {/* Order Fulfillment Inspector Dialog */}
      <Dialog
        open={Boolean(inspectRow)}
        onOpenChange={(open) => !open && setInspectRow(null)}
      >
        <DialogContent className="sm:max-w-lg">
          {inspectRow && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center justify-between gap-2">
                  <span className="font-mono">
                    Order #{inspectRow.item.orderId}
                  </span>
                  <StatusBadge tone={stageBadgeTone(inspectRow.stage)}>
                    {stageLabel(inspectRow.stage)}
                  </StatusBadge>
                </DialogTitle>
                <DialogDescription>
                  {inspectRow.item.traderName} ·{" "}
                  {formatCurrency(
                    inspectRow.item.amount,
                    inspectRow.item.currency,
                  )}{" "}
                  · {inspectRow.item.method ?? "Unknown rail"}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-xs">
                <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
                  <p className="font-semibold text-foreground">
                    Pre-Provisioning Checklist
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      Payment verified
                    </span>
                    <span className="flex items-center gap-1.5">
                      {inspectRow.ops?.assignment ||
                      inspectRow.item.challengeType ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      )}
                      Product mapped
                    </span>
                    <span className="flex items-center gap-1.5">
                      {inspectRow.kycStatus === "approved" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      )}
                      KYC: {inspectRow.kycStatus}
                    </span>
                    <span className="flex items-center gap-1.5">
                      {inspectRow.openBreachesCount === 0 ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5 text-destructive" />
                      )}
                      {inspectRow.openBreachesCount} open breach(es)
                    </span>
                  </div>
                </div>

                {inspectRow.hold && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-amber-900 dark:text-amber-200">
                    <p className="font-semibold">Compliance Hold Active</p>
                    <p className="mt-0.5">{inspectRow.hold.reason}</p>
                    <p className="mt-1 text-[10px] opacity-80">
                      Held by {inspectRow.hold.heldBy}
                    </p>
                  </div>
                )}

                {inspectRow.ops?.contacts?.length ? (
                  <div className="space-y-1">
                    <p className="font-semibold text-muted-foreground">
                      Trader Communications ({inspectRow.ops.contacts.length})
                    </p>
                    {inspectRow.ops.contacts.map((c, idx) => (
                      <div key={idx} className="rounded-md border p-2">
                        <p className="font-medium">{c.subject}</p>
                        <p className="text-[10px] text-muted-foreground">
                          Sent by {c.by}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              <DialogFooter className="flex-wrap gap-2">
                <Button variant="outline" onClick={() => setInspectRow(null)}>
                  Close
                </Button>
                {inspectRow.stage === "needs_action" && (
                  <Button
                    disabled={!canManage}
                    onClick={() => {
                      handleTriggerProvisioning(inspectRow.item);
                      setInspectRow(null);
                    }}
                  >
                    <Server className="me-1.5 h-3.5 w-3.5" /> Trigger Provisioning
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Assign Challenge Product Dialog */}
      {dialog?.kind === "assign" && (
        <Dialog open onOpenChange={closeDialog}>
          <DialogContent className="max-h-[82vh] max-w-md overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Assign Challenge Product</DialogTitle>
              <DialogDescription>
                Map order #{dialog.targets[0].orderId} (
                {dialog.targets[0].traderName}) to a challenge SKU.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              {assignableProducts.map((ct) => (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => handleAssignProduct(dialog.targets[0], ct)}
                  className="flex items-center gap-3 rounded-lg border p-3 text-start transition-colors hover:bg-muted"
                >
                  <div className="rounded-md bg-muted p-1.5">
                    <Package className="h-3.5 w-3.5 text-muted-foreground" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-medium">{ct.name}</p>
                      <Badge variant="secondary" className="text-[10px]">
                        {ct.source}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {ct.description}
                    </p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              ))}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Compliance Hold Dialog (Single or Bulk) */}
      {dialog?.kind === "hold" && (
        <Dialog open onOpenChange={closeDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <PauseCircle className="h-5 w-5" />
                Place{" "}
                {dialog.targets.length === 1
                  ? `#${dialog.targets[0].orderId}`
                  : `${dialog.targets.length} Orders`}{" "}
                on Hold
              </DialogTitle>
              <DialogDescription>
                Held orders are skipped by Bulk Provision Clean until compliance releases the hold.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {HOLD_REASON_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() =>
                      setDialog({
                        ...dialog,
                        holdReason: preset,
                        error: null,
                      })
                    }
                  >
                    {preset}
                  </Button>
                ))}
              </div>
              <div className="space-y-1">
                <Label>Hold Reason (min 8 chars)</Label>
                <Textarea
                  rows={3}
                  value={dialog.holdReason ?? ""}
                  onChange={(e) =>
                    setDialog({
                      ...dialog,
                      holdReason: e.target.value,
                      error: null,
                    })
                  }
                  placeholder="Describe compliance or payment check required…"
                />
                {dialog.error && (
                  <p className="text-xs text-destructive">{dialog.error}</p>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button onClick={handleSubmitHold}>Confirm Hold</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Two-Step Refund Dialog */}
      {dialog?.kind === "refund" && !confirmRefund && (
        <Dialog open onOpenChange={closeDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-destructive" />
                Refund Purchase #{dialog.targets[0].orderId}
              </DialogTitle>
              <DialogDescription>
                {formatCurrency(
                  dialog.targets[0].amount,
                  dialog.targets[0].currency,
                )}{" "}
                to {dialog.targets[0].traderName}.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Refund Reason (min 8 chars)</Label>
                <Textarea
                  rows={3}
                  value={dialog.refundReason ?? ""}
                  onChange={(e) =>
                    setDialog({
                      ...dialog,
                      refundReason: e.target.value,
                      error: null,
                    })
                  }
                  placeholder="Enter permanent audit reason…"
                />
                {dialog.error && (
                  <p className="text-xs text-destructive">{dialog.error}</p>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  const err = validateQueueAuditReason(
                    dialog.refundReason ?? "",
                  );
                  if (err) {
                    setDialog({ ...dialog, error: err });
                    return;
                  }
                  setConfirmRefund(true);
                }}
              >
                Continue
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {dialog?.kind === "refund" && confirmRefund && (
        <Dialog open onOpenChange={closeDialog}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" /> Confirm Permanent Refund
              </DialogTitle>
              <DialogDescription>
                Refund #{dialog.targets[0].orderId} for{" "}
                <strong>
                  {formatCurrency(
                    dialog.targets[0].amount,
                    dialog.targets[0].currency,
                  )}
                </strong>
                ?
              </DialogDescription>
            </DialogHeader>
            <p className="rounded-md bg-destructive/10 p-2.5 text-xs text-destructive">
              Reason: {dialog.refundReason}
            </p>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setConfirmRefund(false)}
              >
                Back
              </Button>
              <Button variant="destructive" onClick={handleSubmitRefund}>
                Confirm Refund
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Contact Trader Dialog (Proper Input + Canned Templates) */}
      {dialog?.kind === "contact" && (
        <Dialog open onOpenChange={closeDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Contact Trader</DialogTitle>
              <DialogDescription>
                Send an inbox message to {dialog.targets[0].traderName} regarding
                #{dialog.targets[0].orderId}.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {CONTACT_TEMPLATES.map((tpl) => (
                  <Button
                    key={tpl.id}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() =>
                      setDialog({
                        ...dialog,
                        subject: tpl.subject,
                        body: tpl.body,
                        error: null,
                      })
                    }
                  >
                    {tpl.label}
                  </Button>
                ))}
              </div>
              <div className="space-y-1">
                <Label htmlFor="pq-contact-subject">Subject</Label>
                <Input
                  id="pq-contact-subject"
                  value={dialog.subject ?? ""}
                  onChange={(e) =>
                    setDialog({ ...dialog, subject: e.target.value, error: null })
                  }
                  placeholder="Subject line…"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pq-contact-body">Message</Label>
                <Textarea
                  id="pq-contact-body"
                  rows={4}
                  value={dialog.body ?? ""}
                  onChange={(e) =>
                    setDialog({ ...dialog, body: e.target.value, error: null })
                  }
                  placeholder="Message body…"
                />
              </div>
              {dialog.error && (
                <p className="text-xs text-destructive">{dialog.error}</p>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button onClick={handleSubmitContact}>Send Message</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Page>
  );
}
