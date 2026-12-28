"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  Lock,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Split,
  XCircle,
} from "lucide-react";
import {
  DEFAULT_ARCHETYPE_OPS_STATE,
  getArchetypeOpsVersion,
  readArchetypeOpsState,
  subscribeArchetypeOps,
  writeArchetypeOpsState,
  type CorporateActionItem,
} from "@pfaas/platform-core";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const EMPTY_SUBSCRIBE = () => () => {};

function getDefaultEffectiveDate(): string {
  return new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const ACTION_TYPE_LABELS: Record<CorporateActionItem["actionType"], string> = {
  dividend: "Cash Dividend",
  split: "Stock Split",
  ticker_change: "Ticker Change",
  halt: "Trading Halt",
};

const STATUS_TONE: Record<CorporateActionItem["status"], "success" | "warning" | "danger"> = {
  applied: "success",
  scheduled: "warning",
  cancelled: "danger",
};

type PendingAction =
  | { kind: "apply"; item: CorporateActionItem }
  | { kind: "cancel"; item: CorporateActionItem }
  | { kind: "rollback"; item: CorporateActionItem };

export function CorporateActionsFeedPage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);
  const canReadTenants = can("platform.tenants.read", user);

  const isHydrated = useSyncExternalStore(EMPTY_SUBSCRIBE, () => true, () => false);
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = isHydrated ? readArchetypeOpsState() : DEFAULT_ARCHETYPE_OPS_STATE;

  const [symbol, setSymbol] = useState("AAPL");
  const [actionType, setActionType] = useState<CorporateActionItem["actionType"]>("dividend");
  const [effectiveDate, setEffectiveDate] = useState<string>(getDefaultEffectiveDate);
  const [ratioOrAmount, setRatioOrAmount] = useState("$0.25 / share");
  const [autoAdjustOpenOrders, setAutoAdjustOpenOrders] = useState(true);
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<"all" | CorporateActionItem["actionType"]>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | CorporateActionItem["status"]>("all");
  const [inspectorItemId, setInspectorItemId] = useState<string | null>(null);
  const [dryRunItem, setDryRunItem] = useState<CorporateActionItem | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const impactedFirms = useMemo(
    () => tenants.filter((t) => t.id !== "platform" && t.firmType === "equities_options"),
    [tenants],
  );

  const actions = ops.corporateActions;
  const scheduledCount = actions.filter((a) => a.status === "scheduled").length;
  const appliedCount = actions.filter((a) => a.status === "applied").length;
  const autoAdjustCount = actions.filter((a) => a.autoAdjustOpenOrders).length;

  const filteredActions = useMemo(
    () =>
      actions.filter((item) => {
        if (typeFilter !== "all" && item.actionType !== typeFilter) return false;
        if (statusFilter !== "all" && item.status !== statusFilter) return false;
        return true;
      }),
    [actions, typeFilter, statusFilter],
  );

  const duplicateWarning = useMemo(() => {
    const clean = symbol.trim().toUpperCase();
    if (!clean || !effectiveDate) return null;
    return (
      actions.find(
        (a) =>
          a.status === "scheduled" &&
          a.symbol.toUpperCase() === clean &&
          a.actionType === actionType &&
          a.effectiveDate === effectiveDate,
      ) ?? null
    );
  }, [actions, symbol, actionType, effectiveDate]);

  const inspectorItem = useMemo(
    () => actions.find((a) => a.id === inspectorItemId) ?? null,
    [actions, inspectorItemId],
  );

  const handlePublish = () => {
    if (!canManage) return;
    const cleanSymbol = symbol.trim().toUpperCase();
    const cleanRatio = ratioOrAmount.trim();
    const cleanNotes = notes.trim();

    if (!cleanSymbol || !/^[A-Z0-9.-]{1,12}$/.test(cleanSymbol)) {
      setFormError("Enter a valid ticker symbol (1–12 alphanumeric characters).");
      return;
    }
    if (!cleanRatio) {
      setFormError("Provide a split ratio, dividend amount, or halt reason.");
      return;
    }
    if (!isValidIsoDate(effectiveDate)) {
      setFormError("Effective date must be a valid calendar date in YYYY-MM-DD format.");
      return;
    }

    setFormError(null);
    const affectedTenantIds = impactedFirms.map((f) => f.id);
    const newItem: CorporateActionItem = {
      id: `ca-${Date.now().toString(36)}`,
      symbol: cleanSymbol,
      actionType,
      effectiveDate,
      ratioOrAmount: cleanRatio,
      autoAdjustOpenOrders,
      status: "scheduled",
      notes: cleanNotes || undefined,
      affectedTenantIds,
    };

    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        corporateActions: [newItem, ...prev.corporateActions],
      }),
      `Corporate action queued: ${cleanSymbol}`,
      `${ACTION_TYPE_LABELS[actionType]} (${cleanRatio}) effective ${effectiveDate}`,
      user.name,
      { source: "platform-admin" },
    );

    recordAudit({
      actor: user.name,
      action: "corp_action.published",
      target: cleanSymbol,
      tenantId: "platform",
      severity: "info",
      detail: `Scheduled ${actionType} for ${cleanSymbol} (${cleanRatio}) effective ${effectiveDate}. Auto-adjust: ${autoAdjustOpenOrders ? "on" : "off"}. Impacted firms: ${affectedTenantIds.length}.${cleanNotes ? ` Notes: ${cleanNotes}` : ""}`,
    });

    setNotes("");
    toast({
      title: "Corporate action broadcast",
      description: `${cleanSymbol} ${ACTION_TYPE_LABELS[actionType]} queued for ${impactedFirms.length} Equities & Options firm(s).`,
    });
  };

  const executeCancel = (item: CorporateActionItem, reason: string) => {
    const cleanReason = reason.trim();
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        corporateActions: prev.corporateActions.map((a) =>
          a.id === item.id
            ? {
                ...a,
                status: "cancelled",
                notes: cleanReason
                  ? `${a.notes ? `${a.notes} | ` : ""}Cancelled: ${cleanReason}`
                  : a.notes,
              }
            : a,
        ),
      }),
      `Corporate action cancelled: ${item.symbol}`,
      `Cancelled scheduled ${item.actionType} (${item.ratioOrAmount}). Reason: ${cleanReason}`,
      user.name,
      { source: "platform-admin" },
    );

    recordAudit({
      actor: user.name,
      action: "corp_action.cancelled",
      target: item.symbol,
      tenantId: "platform",
      severity: "warning",
      detail: `Cancelled scheduled ${item.actionType} on ${item.symbol} (${item.id}). Reason: ${cleanReason}`,
    });

    toast({
      title: "Corporate action cancelled",
      description: `${item.symbol} (${item.ratioOrAmount}) removed from ex-date execution queue.`,
    });
  };

  const executeRollback = (item: CorporateActionItem, reason: string) => {
    const nowIso = new Date().toISOString();
    const cleanReason = reason.trim();
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        corporateActions: prev.corporateActions.map((a) =>
          a.id === item.id
            ? {
                ...a,
                status: "scheduled",
                rolledBackAtIso: nowIso,
                notes: cleanReason
                  ? `${a.notes ? `${a.notes} | ` : ""}Rolled back: ${cleanReason}`
                  : a.notes,
              }
            : a,
        ),
      }),
      `Corporate action rolled back: ${item.symbol}`,
      `Reverted ${item.actionType} (${item.ratioOrAmount}) to scheduled state. Reason: ${cleanReason}`,
      user.name,
      { source: "platform-admin" },
    );

    recordAudit({
      actor: user.name,
      action: "corp_action.rolled_back",
      target: item.symbol,
      tenantId: "platform",
      severity: "warning",
      detail: `Rolled back applied ${item.actionType} on ${item.symbol} (${item.id}) to scheduled. Reason: ${cleanReason}`,
    });

    toast({
      title: "Adjustment rolled back",
      description: `${item.symbol} returned to scheduled status and open-order sync flagged for review.`,
    });
  };

  const handleExport = () => {
    exportToCsv(
      filteredActions,
      [
        { key: "id", header: "ID", value: (a) => a.id },
        { key: "symbol", header: "Symbol", value: (a) => a.symbol },
        { key: "actionType", header: "Action Type", value: (a) => a.actionType },
        { key: "effectiveDate", header: "Effective Date", value: (a) => a.effectiveDate },
        { key: "ratioOrAmount", header: "Ratio / Amount", value: (a) => a.ratioOrAmount },
        { key: "autoAdjust", header: "Auto-Adjust Open Orders", value: (a) => (a.autoAdjustOpenOrders ? "yes" : "no") },
        { key: "status", header: "Status", value: (a) => a.status },
        { key: "notes", header: "Notes", value: (a) => a.notes ?? "" },
        { key: "appliedAt", header: "Applied At (ISO)", value: (a) => a.appliedAtIso ?? "" },
        { key: "appliedBy", header: "Applied By", value: (a) => a.appliedBy ?? "" },
      ],
      `corporate-actions-${Date.now()}.csv`,
    );
    if (filteredActions.length > 0) {
      recordAudit({
        actor: user.name,
        action: "corp_action.export",
        target: "corporate-actions",
        tenantId: "platform",
        severity: "info",
        detail: `Exported ${filteredActions.length} corporate action record(s) to CSV.`,
      });
    }
  };

  const openPendingFromInspector = (next: PendingAction) => {
    setInspectorItemId(null);
    setPendingAction(next);
  };

  const openDryRunFromInspector = (item: CorporateActionItem) => {
    setInspectorItemId(null);
    setDryRunItem(item);
  };

  const columns: Column<CorporateActionItem>[] = [
    {
      key: "symbol",
      header: "Symbol",
      sortValue: (a) => a.symbol,
      cell: (item) => (
        <div className="flex flex-col">
          <span className="font-mono text-sm font-semibold text-foreground">{item.symbol}</span>
          <span className="font-mono text-[10px] text-muted-foreground">{item.id}</span>
        </div>
      ),
    },
    {
      key: "actionType",
      header: "Action Type",
      sortValue: (a) => a.actionType,
      cell: (item) => (
        <Badge variant="outline" className="text-[11px] font-medium">
          {ACTION_TYPE_LABELS[item.actionType]}
        </Badge>
      ),
    },
    {
      key: "effectiveDate",
      header: "Effective Date",
      sortValue: (a) => a.effectiveDate,
      cell: (item) => (
        <span className="font-mono text-xs tabular-nums text-foreground">
          {item.effectiveDate}
        </span>
      ),
    },
    {
      key: "ratioOrAmount",
      header: "Ratio / Adjustment",
      sortValue: (a) => a.ratioOrAmount,
      cell: (item) => (
        <div className="max-w-[240px]">
          <p className="text-xs font-medium text-foreground">{item.ratioOrAmount}</p>
          {item.notes ? (
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.notes}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "autoAdjust",
      header: "Open Orders",
      sortValue: (a) => (a.autoAdjustOpenOrders ? 1 : 0),
      cell: (item) => (
        <span className="text-xs text-muted-foreground">
          {item.autoAdjustOpenOrders ? "Auto-adjust" : "Manual"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (a) => a.status,
      cell: (item) => (
        <StatusBadge tone={STATUS_TONE[item.status]}>
          <span className="capitalize">{item.status}</span>
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: <span className="block text-end">Actions</span>,
      sortValue: (a) => a.status,
      cell: (item) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setDryRunItem(item);
            }}
          >
            <Eye className="h-3 w-3" />
            Dry Run
          </Button>
          {canManage && item.status === "scheduled" ? (
            <>
              <Button
                size="sm"
                className="h-7 px-2.5 text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setPendingAction({ kind: "apply", item });
                }}
              >
                Apply
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                aria-label={`Cancel ${item.symbol}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setPendingAction({ kind: "cancel", item });
                }}
              >
                <XCircle className="h-3 w-3" />
              </Button>
            </>
          ) : null}
          {canManage && item.status === "applied" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                setPendingAction({ kind: "rollback", item });
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Rollback
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const simulateDryRun = (item: CorporateActionItem) => {
    if (item.actionType === "split") {
      return "Working limit/stop orders will scale quantity upward and price downward by the split factor; cost basis remains constant.";
    }
    if (item.actionType === "dividend") {
      return "Open GTC buy-limit orders will be reduced by the per-share dividend amount on ex-date; credited cash accrues to settled ledger.";
    }
    if (item.actionType === "ticker_change") {
      return "Instrument symbol alias mapped across OMS order books; historical fills remain linked to the legacy CUSIP/ticker.";
    }
    return "New order entries for this symbol are paused across routed brokers until the halt is cleared; working orders remain queued.";
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  scheduledCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    scheduledCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {scheduledCount > 0
                  ? `${scheduledCount} scheduled event${scheduledCount === 1 ? "" : "s"} pending ex-date`
                  : "All corporate actions synchronized"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Corporate Actions &amp; Split/Dividend Feed
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Queue, dry-run, apply, cancel, or roll back splits, dividends, ticker changes, and trading halts across Equities &amp; Options tenants.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExport}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("clearing-opra-console")}
            >
              <Split className="h-3.5 w-3.5" />
              Clearing Console
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Corporate actions summary"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Scheduled Events</span>
              <CalendarClock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {scheduledCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Pending ex-date adjustment</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Applied Adjustments</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {appliedCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Positions &amp; ledgers synced</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Auto-Adjust Enabled</span>
              <Split className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {autoAdjustCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Of {actions.length} total feed events
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Impacted Firms</span>
              <Building2 className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {impactedFirms.length}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Equities &amp; Options tenants</p>
          </div>
        </section>

        {/* Impacted Firms Strip */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Impacted Equities &amp; Options Firms</CardTitle>
            <CardDescription className="text-xs">
              Live roster of tenant desks receiving corporate-action webhook broadcasts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {impactedFirms.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No Equities &amp; Options tenants are currently active in the tenant roster.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {impactedFirms.map((firm) => (
                  <Button
                    key={firm.id}
                    variant="outline"
                    size="sm"
                    disabled={!canReadTenants}
                    onClick={() => navigate("tenant-detail", { id: firm.id })}
                    className="h-7 gap-1.5 text-xs"
                  >
                    <Building2 className="h-3 w-3 text-muted-foreground" />
                    <span>{firm.name}</span>
                    <Badge variant="secondary" className="text-[10px] capitalize">
                      {firm.status}
                    </Badge>
                    {canReadTenants ? (
                      <ArrowRight className="h-3 w-3 text-muted-foreground rtl:rotate-180" />
                    ) : null}
                  </Button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Publish Corporate Action Form */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Publish Corporate Action Webhook</CardTitle>
            <CardDescription>
              Broadcast an upcoming split, dividend, ticker migration, or trading halt. Applying an event to live ledgers requires two-operator approval.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
              <div className="space-y-1">
                <Label htmlFor="ca-symbol" className="text-xs">Symbol</Label>
                <Input
                  id="ca-symbol"
                  value={symbol}
                  disabled={!canManage}
                  onChange={(e) => {
                    setSymbol(e.target.value.toUpperCase());
                    if (formError) setFormError(null);
                  }}
                  placeholder="AAPL"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ca-type" className="text-xs">Action Type</Label>
                <Select
                  value={actionType}
                  disabled={!canManage}
                  onValueChange={(v) => setActionType(v as CorporateActionItem["actionType"])}
                >
                  <SelectTrigger id="ca-type" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="dividend">Cash Dividend</SelectItem>
                    <SelectItem value="split">Stock Split</SelectItem>
                    <SelectItem value="ticker_change">Ticker Change</SelectItem>
                    <SelectItem value="halt">Trading Halt</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="ca-date" className="text-xs">Effective Date</Label>
                <Input
                  id="ca-date"
                  type="date"
                  disabled={!canManage}
                  value={effectiveDate}
                  onChange={(e) => {
                    setEffectiveDate(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ca-ratio" className="text-xs">Ratio / Amount</Label>
                <Input
                  id="ca-ratio"
                  disabled={!canManage}
                  value={ratioOrAmount}
                  onChange={(e) => {
                    setRatioOrAmount(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="$0.25 / share"
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex items-end">
                <Button
                  size="sm"
                  className="h-9 w-full"
                  disabled={!canManage}
                  onClick={handlePublish}
                >
                  <Plus className="me-1.5 h-3.5 w-3.5" />
                  Publish Event
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="ca-notes" className="text-xs">Operator Notes (optional)</Label>
                <Input
                  id="ca-notes"
                  disabled={!canManage}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="CUSIP reference, issuer announcement link, or desk instruction"
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2">
                <div>
                  <p className="text-xs font-medium text-foreground">Auto-adjust open orders</p>
                  <p className="text-[11px] text-muted-foreground">
                    Normalize working limit and stop orders on ex-date.
                  </p>
                </div>
                <Switch
                  checked={autoAdjustOpenOrders}
                  disabled={!canManage}
                  onCheckedChange={setAutoAdjustOpenOrders}
                  aria-label="Toggle auto-adjust open orders"
                />
              </div>
            </div>

            {formError ? (
              <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {formError}
              </div>
            ) : null}

            {duplicateWarning ? (
              <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                Duplicate warning: {duplicateWarning.symbol} already has a scheduled {ACTION_TYPE_LABELS[duplicateWarning.actionType]} on {duplicateWarning.effectiveDate} ({duplicateWarning.id}).
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Filters & DataTable */}
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Corporate Actions Queue</CardTitle>
              <CardDescription className="text-xs">
                Click any row to inspect impact metadata and execution audit trail.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap items-center rounded-md border bg-muted/30 p-0.5">
                {(["all", "dividend", "split", "ticker_change", "halt"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={cn(
                      "rounded px-2 py-1 text-[11px] font-medium transition-colors",
                      typeFilter === t
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t === "all" ? "All types" : ACTION_TYPE_LABELS[t]}
                  </button>
                ))}
              </div>
              <div className="inline-flex items-center rounded-md border bg-muted/30 p-0.5">
                {(["all", "scheduled", "applied", "cancelled"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={cn(
                      "rounded px-2 py-1 text-[11px] font-medium capitalize transition-colors",
                      statusFilter === st
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            <DataTable
              columns={columns}
              data={filteredActions}
              rowKey={(item) => item.id}
              onRowClick={(item) => setInspectorItemId(item.id)}
              pageSize={10}
              searchableText={(item) =>
                `${item.id} ${item.symbol} ${item.actionType} ${item.effectiveDate} ${item.ratioOrAmount} ${item.status} ${item.notes ?? ""}`
              }
              searchPlaceholder="Search symbol, ID, type, ratio, or notes…"
              emptyTitle="No corporate actions match"
              emptyDescription="Adjust your type or status filters, or publish a new corporate action above."
            />
          </CardContent>
        </Card>

        {/* Inspector Sheet */}
        <Sheet open={inspectorItem !== null} onOpenChange={(o) => { if (!o) setInspectorItemId(null); }}>
          <SheetContent size="lg">
            {inspectorItem ? (
              <>
                <SheetHeader>
                  <SheetTitle className="flex flex-wrap items-center gap-2 font-mono">
                    {inspectorItem.symbol}
                    <StatusBadge tone={STATUS_TONE[inspectorItem.status]}>
                      <span className="capitalize">{inspectorItem.status}</span>
                    </StatusBadge>
                  </SheetTitle>
                  <SheetDescription>
                    {ACTION_TYPE_LABELS[inspectorItem.actionType]} · {inspectorItem.id}
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4 text-sm">
                  <div className="space-y-2 rounded-lg border p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Effective Date</span>
                      <span className="font-mono tabular-nums">{inspectorItem.effectiveDate}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Ratio / Amount</span>
                      <span className="font-medium">{inspectorItem.ratioOrAmount}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Open Orders</span>
                      <span>{inspectorItem.autoAdjustOpenOrders ? "Auto-adjust enabled" : "Manual review"}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Impacted Firms</span>
                      <span className="font-mono tabular-nums">
                        {inspectorItem.affectedTenantIds?.length ?? impactedFirms.length}
                      </span>
                    </div>
                    {inspectorItem.appliedBy ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Applied By</span>
                        <span>{inspectorItem.appliedBy}</span>
                      </div>
                    ) : null}
                    {inspectorItem.appliedAtIso ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Applied At</span>
                        <span className="font-mono text-[11px]">{inspectorItem.appliedAtIso.slice(0, 19).replace("T", " ")}Z</span>
                      </div>
                    ) : null}
                    {inspectorItem.rolledBackAtIso ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Last Rollback</span>
                        <span className="font-mono text-[11px]">{inspectorItem.rolledBackAtIso.slice(0, 19).replace("T", " ")}Z</span>
                      </div>
                    ) : null}
                  </div>

                  {inspectorItem.notes ? (
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <p className="mb-1 text-xs font-medium text-foreground">Notes</p>
                      <p className="text-xs text-muted-foreground">{inspectorItem.notes}</p>
                    </div>
                  ) : null}

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openDryRunFromInspector(inspectorItem)}
                  >
                    <Eye className="me-1.5 h-3.5 w-3.5" />
                    Dry-Run Preview
                  </Button>
                </SheetBody>
                <SheetFooter className="flex-wrap sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setInspectorItemId(null)}>
                    Close
                  </Button>
                  <div className="flex flex-wrap items-center gap-2">
                    {canManage && inspectorItem.status === "scheduled" ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive hover:text-destructive"
                          onClick={() => openPendingFromInspector({ kind: "cancel", item: inspectorItem })}
                        >
                          Cancel Scheduled
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => openPendingFromInspector({ kind: "apply", item: inspectorItem })}
                        >
                          Apply Adjustment
                        </Button>
                      </>
                    ) : null}
                    {canManage && inspectorItem.status === "applied" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openPendingFromInspector({ kind: "rollback", item: inspectorItem })}
                      >
                        <RotateCcw className="me-1.5 h-3.5 w-3.5" />
                        Rollback Applied
                      </Button>
                    ) : null}
                  </div>
                </SheetFooter>
              </>
            ) : null}
          </SheetContent>
        </Sheet>

        {/* Dry-Run Impact Preview Dialog */}
        <Dialog open={dryRunItem !== null} onOpenChange={(o) => { if (!o) setDryRunItem(null); }}>
          <DialogContent className="sm:max-w-lg">
            {dryRunItem ? (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-primary" />
                    Dry-Run Impact Preview — <span className="font-mono">{dryRunItem.symbol}</span>
                  </DialogTitle>
                  <DialogDescription>
                    Simulated ledger and order-book impact for {ACTION_TYPE_LABELS[dryRunItem.actionType]} ({dryRunItem.ratioOrAmount}) effective {dryRunItem.effectiveDate}.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-xs">
                  <div className="rounded-lg border bg-muted/30 p-3">
                    <p className="font-medium text-foreground">Expected Normalization</p>
                    <p className="mt-1 text-muted-foreground">{simulateDryRun(dryRunItem)}</p>
                  </div>
                  <div className="space-y-2 rounded-lg border p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Auto-adjust open orders</span>
                      <span className="font-medium">{dryRunItem.autoAdjustOpenOrders ? "Yes" : "No (manual)"}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Target Equities/Options firms</span>
                      <span className="font-mono tabular-nums">{impactedFirms.length}</span>
                    </div>
                    {impactedFirms.length > 0 ? (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {impactedFirms.map((f) => (
                          <Badge key={f.id} variant="outline" className="text-[10px]">
                            {f.name}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setDryRunItem(null)}>
                    Close
                  </Button>
                  {canManage && dryRunItem.status === "scheduled" ? (
                    <Button
                      onClick={() => {
                        const target = dryRunItem;
                        setDryRunItem(null);
                        setPendingAction({ kind: "apply", item: target });
                      }}
                    >
                      Proceed to Apply
                    </Button>
                  ) : null}
                </DialogFooter>
              </>
            ) : null}
          </DialogContent>
        </Dialog>

        {/* High-risk confirmation dialog (no nesting) */}
        {pendingAction?.kind === "apply" ? (
          <SensitiveActionDialog
            open
            onOpenChange={(o) => { if (!o) setPendingAction(null); }}
            actionKey="corp_action.apply"
            twoOperator
            requireReason
            approvalPayload={{ id: pendingAction.item.id }}
            title={`Apply ${pendingAction.item.symbol} ${ACTION_TYPE_LABELS[pendingAction.item.actionType]}`}
            consequence={`Commit ${pendingAction.item.ratioOrAmount} adjustment across all impacted Equities & Options tenant ledgers.`}
            blastRadius={[
              `${impactedFirms.length} Equities & Options firm(s) will sync adjusted positions and working orders.`,
              pendingAction.item.autoAdjustOpenOrders
                ? "Open limit/stop orders will be repriced/resized automatically."
                : "Open orders remain untouched for manual desk adjustment.",
              "Requires second-operator approval within 10 minutes.",
            ]}
            beforeState={{
              id: pendingAction.item.id,
              symbol: pendingAction.item.symbol,
              status: pendingAction.item.status,
              autoAdjustOpenOrders: pendingAction.item.autoAdjustOpenOrders,
            }}
            afterState={{
              id: pendingAction.item.id,
              symbol: pendingAction.item.symbol,
              status: "applied",
              autoAdjustOpenOrders: pendingAction.item.autoAdjustOpenOrders,
            }}
            onExecute={() => undefined}
          />
        ) : null}

        {pendingAction?.kind === "cancel" ? (
          <SensitiveActionDialog
            open
            onOpenChange={(o) => { if (!o) setPendingAction(null); }}
            actionKey="corp_action.cancel"
            requireReason
            title={`Cancel scheduled ${pendingAction.item.symbol} action`}
            consequence={`Remove ${ACTION_TYPE_LABELS[pendingAction.item.actionType]} (${pendingAction.item.ratioOrAmount}) from the ex-date broadcast queue.`}
            beforeState={{
              id: pendingAction.item.id,
              symbol: pendingAction.item.symbol,
              status: pendingAction.item.status,
            }}
            afterState={{
              id: pendingAction.item.id,
              symbol: pendingAction.item.symbol,
              status: "cancelled",
            }}
            onExecute={(reason) => executeCancel(pendingAction.item, reason)}
          />
        ) : null}

        {pendingAction?.kind === "rollback" ? (
          <SensitiveActionDialog
            open
            onOpenChange={(o) => { if (!o) setPendingAction(null); }}
            actionKey="corp_action.rollback"
            requireReason
            title={`Roll back applied ${pendingAction.item.symbol} adjustment`}
            consequence={`Revert ${pendingAction.item.symbol} (${pendingAction.item.ratioOrAmount}) to scheduled status and notify tenant desks to reconcile fills.`}
            beforeState={{
              id: pendingAction.item.id,
              symbol: pendingAction.item.symbol,
              status: pendingAction.item.status,
              appliedBy: pendingAction.item.appliedBy ?? "—",
            }}
            afterState={{
              id: pendingAction.item.id,
              symbol: pendingAction.item.symbol,
              status: "scheduled",
              rolledBackBy: user.name,
            }}
            onExecute={(reason) => executeRollback(pendingAction.item, reason)}
          />
        ) : null}
      </PageContent>
    </Page>
  );
}
