"use client";

/**
 * Checkout Payment Methods & Providers — Institutional Payment Ops Console.
 *
 * Preserves full `@pfaas/platform-core` checkout payment methods provisioning,
 * ordering, customization, and access requests while closing prop-firm gaps:
 *   - RBAC guard (`challenge.update`) with read-only mode
 *   - Acquirer MID Fleet monitoring (Visa VAMP ratio, monthly cap, reserves,
 *     circuit breakers)
 *   - Geo & Ticket-Size Smart Routing Rules + Soft-Decline Auto-Cascade Simulator
 *   - Persisted Crypto Partial-Payment Triage with tolerance policy engine
 *   - Card surcharge compliance validation & deterministic rail health probing
 *   - CSV export & persisted Payment Ops audit trail
 */

import * as React from "react";
import {
  CHECKOUT_METHOD_CATALOG,
  DEFAULT_CRYPTO_PARTIAL_CASES,
  evaluateSoftDeclineCascade,
  moveFirmMethodOrder,
  submitCheckoutMethodAccessRequest,
  toggleFirmMethodEnabled,
  updateFirmMethodPresentation,
  type CheckoutMethodId,
  type CryptoPartialPayCase,
  type TenantCheckoutMethodConfig,
} from "@pfaas/platform-core";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Coins,
  CreditCard,
  Download,
  GitBranch,
  History,
  Lock,
  Pencil,
  Plus,
  PlusCircle,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  useActiveTraderMethods,
  useFirmAccessRequests,
  useFirmCheckoutMethods,
} from "@/lib/platform/checkout-methods-hook";
import { exportToCsv } from "@/lib/platform/export-utils";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  buildCheckoutProvidersCsvRows,
  computeCheckoutEconomics,
  deterministicProbeLatency,
  evaluateCryptoCasePolicy,
  evaluateMidHealth,
  simulateSmartPaymentRouting,
  validateMethodCustomization,
  type AcquirerMidRecord,
  type CheckoutOpsAuditItem,
  type CryptoTriagePolicy,
  type MidStatus,
  type RoutingRegion,
  type SmartRoutingRule,
} from "@/modules/challenges/checkout-providers-logic";
import {
  addSmartRoutingRule,
  deleteSmartRoutingRule,
  recordMethodHealthProbe,
  resetCheckoutProvidersOps,
  resolveCryptoPartialCase,
  setCheckoutCascadeEnabled,
  toggleSmartRoutingRule,
  updateAcquirerMid,
  updateCryptoTriagePolicy,
  useCheckoutProvidersOpsState,
} from "@/modules/challenges/checkout-providers-store";

type FilterTab = "all" | "enabled" | "disabled_by_firm" | "not_provisioned";

function catalogFor(methodId: CheckoutMethodId) {
  return CHECKOUT_METHOD_CATALOG.find((c) => c.id === methodId)!;
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function CheckoutPaymentMethodsPage() {
  const { runtime, user, navigate } = usePlatform();
  const canManage = hasPermission(user, "challenge.update");
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? "Alpha Capital";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? user?.email ?? "Prop Firm Admin";

  const methods = useFirmCheckoutMethods(tenantId);
  const activeTraderMethods = useActiveTraderMethods(tenantId, currency);
  const accessRequests = useFirmAccessRequests(tenantId);
  const ops = useCheckoutProvidersOpsState();

  const [search, setSearch] = React.useState("");
  const [filterTab, setFilterTab] = React.useState<FilterTab>("all");

  // Customize Presentation Dialog
  const [editing, setEditing] =
    React.useState<TenantCheckoutMethodConfig | null>(null);
  const [customLabel, setCustomLabel] = React.useState("");
  const [customSubtitle, setCustomSubtitle] = React.useState("");
  const [badgeText, setBadgeText] = React.useState("");
  const [passFeeToTrader, setPassFeeToTrader] = React.useState(false);
  const [surchargePct, setSurchargePct] = React.useState("0");

  // Request Access Dialog
  const [requestTarget, setRequestTarget] =
    React.useState<CheckoutMethodId | null>(null);
  const [justification, setJustification] = React.useState("");

  // Smart Routing & Cascade Simulator
  const [simRegion, setSimRegion] = React.useState<RoutingRegion>("EU");
  const [simAmount, setSimAmount] = React.useState("549");
  const [simDeclineCode, setSimDeclineCode] = React.useState("do_not_honor");

  // Edit MID Dialog
  const [editMid, setEditMid] = React.useState<AcquirerMidRecord | null>(null);
  const [midWeightDraft, setMidWeightDraft] = React.useState("");
  const [midCapDraft, setMidCapDraft] = React.useState("");

  // Add Routing Rule Dialog
  const [ruleDialogOpen, setRuleDialogOpen] = React.useState(false);
  const [ruleDraft, setRuleDraft] = React.useState<{
    name: string;
    region: RoutingRegion;
    minAmountUsd: string;
    maxAmountUsd: string;
    preferredRail: "card" | "crypto" | "bank";
    targetMidId: string;
    force3ds: boolean;
    notes: string;
  }>({
    name: "",
    region: "APAC",
    minAmountUsd: "0",
    maxAmountUsd: "10000",
    preferredRail: "card",
    targetMidId: "MID-CKO-EU",
    force3ds: false,
    notes: "",
  });

  // Crypto Tolerance Policy Draft
  const [policyDraft, setPolicyDraft] = React.useState<CryptoTriagePolicy>(
    () => ({ ...ops.cryptoPolicy }),
  );
  React.useEffect(() => {
    setPolicyDraft({ ...ops.cryptoPolicy });
  }, [ops.cryptoPolicy]);

  // Crypto Case Resolution Dialog
  const [resolveDialog, setResolveDialog] = React.useState<{
    item: CryptoPartialPayCase;
    resolution: "provisioned" | "refunded" | "credited";
    note: string;
  } | null>(null);

  const econ = React.useMemo(
    () => computeCheckoutEconomics(methods, ops.mids, 549),
    [methods, ops.mids],
  );

  const stats = React.useMemo(() => {
    const provisioned = methods.filter((m) => m.platformProvisioned);
    const active = provisioned.filter((m) => m.firmEnabledForTraders);
    const disabledByFirm = provisioned.filter((m) => !m.firmEnabledForTraders);
    const restricted = methods.filter(
      (m) => !m.platformProvisioned || m.platformLocked,
    );
    return {
      provisionedCount: provisioned.length,
      activeCount: active.length,
      disabledByFirmCount: disabledByFirm.length,
      restrictedCount: restricted.length,
    };
  }, [methods]);

  const cryptoCases = React.useMemo(() => {
    return DEFAULT_CRYPTO_PARTIAL_CASES.map((c) => {
      const res = ops.cryptoResolutionsById[c.id];
      return res ? { ...c, status: res.status } : c;
    });
  }, [ops.cryptoResolutionsById]);

  const openCryptoCount = cryptoCases.filter((c) => c.status === "open").length;

  const smartPreview = React.useMemo(
    () =>
      simulateSmartPaymentRouting({
        region: simRegion,
        amountUsd: Math.max(0, Number(simAmount) || 0),
        declineCode: simDeclineCode,
        cascadeEnabled: ops.cascadeEnabled,
        mids: ops.mids,
        rules: ops.routingRules,
      }),
    [simRegion, simAmount, simDeclineCode, ops.cascadeEnabled, ops.mids, ops.routingRules],
  );

  const cascadePreview = React.useMemo(
    () =>
      evaluateSoftDeclineCascade({
        declineCode: simDeclineCode,
        cascadeEnabled: ops.cascadeEnabled,
        primaryMidName: smartPreview.primaryMidName,
        fallbackMidName:
          smartPreview.fallbackMidName ?? "No secondary MID available",
      }),
    [simDeclineCode, ops.cascadeEnabled, smartPreview],
  );

  const filteredMethods = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return methods.filter((cfg) => {
      if (filterTab === "enabled") {
        if (!cfg.platformProvisioned || !cfg.firmEnabledForTraders) return false;
      } else if (filterTab === "disabled_by_firm") {
        if (!cfg.platformProvisioned || cfg.firmEnabledForTraders) return false;
      } else if (filterTab === "not_provisioned") {
        if (cfg.platformProvisioned) return false;
      }
      if (!q) return true;
      const cat = catalogFor(cfg.methodId);
      const hay =
        `${cat.defaultLabel} ${cfg.customLabel ?? ""} ${cat.categoryLabel} ${cfg.processorName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [methods, filterTab, search]);

  const customValidation = React.useMemo(() => {
    if (!editing) return { errors: [], warnings: [] };
    return validateMethodCustomization({
      methodId: editing.methodId,
      passFeeToTrader,
      surchargePct: Number(surchargePct),
    });
  }, [editing, passFeeToTrader, surchargePct]);

  const pendingRequestFor = (methodId: CheckoutMethodId) =>
    accessRequests.find(
      (r) => r.methodId === methodId && r.status === "pending",
    );

  /* ---------------- Handlers ---------------- */

  const handleToggleTraderVisibility = (
    cfg: TenantCheckoutMethodConfig,
    nextEnabled: boolean,
  ) => {
    if (!canManage) return;
    const cat = catalogFor(cfg.methodId);
    const res = toggleFirmMethodEnabled(tenantId, cfg.methodId, nextEnabled);
    if (!res.ok) {
      toast({
        title: "Cannot update payment method",
        description: res.message,
        variant: "destructive",
      });
      return;
    }

    recordAudit({
      action: nextEnabled
        ? "Enabled checkout payment method"
        : "Disabled checkout payment method",
      entity: "checkout_payment_method",
      entityId: cfg.methodId,
      summary: `${nextEnabled ? "Enabled" : "Disabled"} ${cat.defaultLabel} on trader checkout for ${tenantName}.`,
      severity: nextEnabled ? "info" : "warning",
      module: "challenges",
    });

    toast({
      title: nextEnabled
        ? `${cat.defaultLabel} enabled for traders`
        : `${cat.defaultLabel} disabled for traders`,
      description: nextEnabled
        ? "Traders will immediately see this payment method at checkout."
        : "Hidden from trader checkout until re-enabled.",
    });
  };

  const handleMove = (methodId: CheckoutMethodId, direction: "up" | "down") => {
    if (!canManage) return;
    moveFirmMethodOrder(tenantId, methodId, direction);
    const cat = catalogFor(methodId);
    recordAudit({
      action: "Reordered checkout payment methods",
      entity: "checkout_payment_method",
      entityId: methodId,
      summary: `Moved ${cat.defaultLabel} ${direction} in trader checkout order.`,
      severity: "info",
      module: "challenges",
    });
  };

  const openCustomize = (cfg: TenantCheckoutMethodConfig) => {
    setEditing(cfg);
    setCustomLabel(cfg.customLabel ?? "");
    setCustomSubtitle(cfg.customSubtitle ?? "");
    setBadgeText(cfg.badgeText ?? "");
    setPassFeeToTrader(cfg.passFeeToTrader);
    setSurchargePct(String(cfg.traderFeeSurchargePct || cfg.platformFeePct));
  };

  const handleSaveCustomization = () => {
    if (!editing || !canManage) return;
    if (customValidation.errors.length > 0) {
      toast({
        title: "Invalid surcharge setting",
        description: customValidation.errors[0],
        variant: "destructive",
      });
      return;
    }
    const cat = catalogFor(editing.methodId);
    const parsedPct = Math.max(0, Number(surchargePct) || 0);
    updateFirmMethodPresentation(tenantId, editing.methodId, {
      customLabel: customLabel.trim() || undefined,
      customSubtitle: customSubtitle.trim() || undefined,
      badgeText: badgeText.trim() || undefined,
      passFeeToTrader,
      traderFeeSurchargePct: passFeeToTrader ? parsedPct : 0,
    });
    recordAudit({
      action: "Updated checkout method presentation",
      entity: "checkout_payment_method",
      entityId: editing.methodId,
      summary: `Updated trader label/surcharge for ${cat.defaultLabel} on ${tenantName}.`,
      severity: "info",
      module: "challenges",
    });
    toast({
      title: "Checkout presentation saved",
      description: `${customLabel.trim() || cat.defaultLabel} updated for traders.`,
    });
    setEditing(null);
  };

  const handleSubmitRequest = () => {
    if (!requestTarget || !canManage) return;
    const trimmed = justification.trim();
    if (trimmed.length < 8) {
      toast({
        title: "Justification required",
        description: "Provide a brief business reason for Platform Admin review.",
        variant: "destructive",
      });
      return;
    }
    const req = submitCheckoutMethodAccessRequest({
      tenantId,
      tenantName,
      methodId: requestTarget,
      justification: trimmed,
      requestedBy: actor,
    });
    recordAudit({
      action: "Requested checkout payment method provisioning",
      entity: "checkout_payment_method",
      entityId: requestTarget,
      summary: `Submitted platform provisioning request for ${req.methodLabel} (${req.id}).`,
      severity: "info",
      module: "challenges",
    });
    toast({
      title: "Access request submitted",
      description: `Platform Admin received your request to provision ${req.methodLabel}.`,
    });
    setRequestTarget(null);
    setJustification("");
  };

  const handleMidStatus = (mid: AcquirerMidRecord, status: MidStatus) => {
    if (!canManage) return;
    updateAcquirerMid(mid.id, { status }, actor);
    toast({
      title: `${mid.id} → ${status.toUpperCase()}`,
      description: `${mid.name} circuit breaker updated.`,
    });
  };

  const handleSaveMidConfig = () => {
    if (!editMid || !canManage) return;
    const weight = Math.max(0, Math.min(100, Number(midWeightDraft) || 0));
    const cap = Math.max(10000, Number(midCapDraft) || editMid.monthlyVolumeCapUsd);
    updateAcquirerMid(
      editMid.id,
      { weightPct: weight, monthlyVolumeCapUsd: cap },
      actor,
    );
    toast({ title: `Updated ${editMid.id} routing weight & monthly cap` });
    setEditMid(null);
  };

  const handleAddRule = () => {
    if (!canManage || !ruleDraft.name.trim()) return;
    const rule: SmartRoutingRule = {
      id: `rt-${Date.now().toString(36)}`,
      name: ruleDraft.name.trim(),
      enabled: true,
      region: ruleDraft.region,
      minAmountUsd: Math.max(0, Number(ruleDraft.minAmountUsd) || 0),
      maxAmountUsd: Math.max(1, Number(ruleDraft.maxAmountUsd) || 25000),
      preferredRail: ruleDraft.preferredRail,
      targetMidId: ruleDraft.targetMidId,
      force3ds: ruleDraft.force3ds,
      notes: ruleDraft.notes.trim(),
    };
    addSmartRoutingRule(rule, actor);
    toast({ title: `Added routing rule "${rule.name}"` });
    setRuleDialogOpen(false);
    setRuleDraft({
      name: "",
      region: "APAC",
      minAmountUsd: "0",
      maxAmountUsd: "10000",
      preferredRail: "card",
      targetMidId: "MID-CKO-EU",
      force3ds: false,
      notes: "",
    });
  };

  const handleConfirmResolveCrypto = () => {
    if (!resolveDialog || !canManage) return;
    if (resolveDialog.note.trim().length < 5) {
      toast({
        title: "Audit note required",
        description: "Provide at least 5 characters explaining this resolution.",
        variant: "destructive",
      });
      return;
    }
    resolveCryptoPartialCase(
      resolveDialog.item,
      resolveDialog.resolution,
      resolveDialog.note,
      actor,
    );
    toast({
      title: `Crypto Case ${resolveDialog.item.id} Resolved`,
      description: `Action: ${resolveDialog.resolution} (${resolveDialog.item.orderId}).`,
    });
    setResolveDialog(null);
  };

  const handleExportCsv = () => {
    const rows = buildCheckoutProvidersCsvRows(methods, ops.mids);
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`checkout-providers-${stamp}.csv`, rows);
  };

  const auditColumns: Column<CheckoutOpsAuditItem>[] = [
    {
      key: "time",
      header: "Timestamp",
      className: "w-40",
      cell: (a) => (
        <span className="font-mono text-xs text-muted-foreground">
          {formatTimestamp(a.at)}
        </span>
      ),
    },
    {
      key: "severity",
      header: "Severity",
      className: "w-24",
      cell: (a) => (
        <StatusBadge
          tone={
            a.severity === "critical"
              ? "danger"
              : a.severity === "warning"
                ? "warning"
                : "info"
          }
        >
          {a.severity}
        </StatusBadge>
      ),
    },
    {
      key: "action",
      header: "Action",
      className: "w-52",
      cell: (a) => <span className="font-mono text-xs">{a.action}</span>,
    },
    {
      key: "summary",
      header: "Summary",
      cell: (a) => <span className="text-sm">{a.summary}</span>,
    },
    {
      key: "actor",
      header: "Operator",
      className: "w-32",
      cell: (a) => (
        <span className="text-xs text-muted-foreground">{a.actor}</span>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Checkout Payment Methods"
        description={`Manage ${tenantName}'s payment rails, acquirer MID risk (Visa VAMP / caps), geo routing, soft-decline cascading, and crypto partial-pay triage.`}
        icon={CreditCard}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("chargeback-defense")}
            >
              <ShieldAlert className="me-1.5 h-3.5 w-3.5" />
              Chargeback Defense
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="me-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button size="sm" onClick={() => navigate("checkout")}>
              <ShoppingCart className="me-1.5 h-4 w-4" />
              Open Trader Checkout
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canManage && (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardContent className="flex items-center gap-2.5 py-3 text-xs text-muted-foreground">
              <Lock className="h-4 w-4 shrink-0 text-amber-600" />
              Read-only access: modifying payment methods, MID circuit breakers, routing rules, or crypto resolutions requires{" "}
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
            label="Active Trader Rails"
            value={`${stats.activeCount} / ${stats.provisionedCount}`}
            tone={stats.activeCount > 0 ? "positive" : "negative"}
            icon={CheckCircle2}
            deltaLabel={`${stats.restrictedCount} restricted/locked`}
          />
          <MetricCard
            label="Blended Approval & Fee"
            value={`${econ.weightedApprovalRatePct.toFixed(1)}% · ${econ.blendedFeePct.toFixed(2)}%`}
            icon={ShieldCheck}
            deltaLabel={`Net $${econ.netCostOnSampleUsd.toFixed(2)} on $549 ticket`}
          />
          <MetricCard
            label="MID Risk & Reserve"
            value={`$${Math.round(econ.totalReserveHeldUsd / 1000)}K held`}
            tone={
              econ.vampAlertCount > 0 || econ.nearCapMidCount > 0
                ? "warning"
                : "positive"
            }
            icon={AlertTriangle}
            deltaLabel={`${econ.vampAlertCount} VAMP watch · ${econ.nearCapMidCount} near cap`}
          />
          <MetricCard
            label="Open Crypto Triage"
            value={String(openCryptoCount)}
            tone={openCryptoCount > 0 ? "warning" : "positive"}
            icon={Coins}
            deltaLabel={`Auto-waive <= $${ops.cryptoPolicy.autoWaiveUnderUsd}`}
          />
        </div>

        {/* Live Trader Checkout Order Banner */}
        {activeTraderMethods.length === 0 ? (
          <Card className="border-rose-500/40 bg-rose-50/50 dark:bg-rose-950/20">
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
                <div>
                  <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">
                    No payment methods active for traders
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Enable at least one platform-provisioned payment method below so traders can complete challenge purchases in {currency}.
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("checkout")}
              >
                Inspect Checkout State
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Live Trader Checkout Order ({currency})
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {activeTraderMethods.map((m, idx) => (
                    <div
                      key={m.id}
                      className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-medium"
                    >
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {idx + 1}.
                      </span>
                      <span>{m.displayLabel}</span>
                      {m.badgeText && (
                        <Badge
                          variant="secondary"
                          className="px-1.5 py-0 text-[10px]"
                        >
                          {m.badgeText}
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => navigate("checkout")}
              >
                Preview Trader Checkout
                <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
              </Button>
            </CardContent>
          </Card>
        )}

        <Tabs defaultValue="methods" className="space-y-4">
          <TabsList className="grid w-full grid-cols-2 lg:grid-cols-4">
            <TabsTrigger value="methods" className="text-xs">
              Payment Methods ({methods.length})
            </TabsTrigger>
            <TabsTrigger value="bridgerpay" className="text-xs">
              MIDs, Routing &amp; Cascading
            </TabsTrigger>
            <TabsTrigger value="crypto-triage" className="text-xs">
              Crypto Triage ({openCryptoCount})
            </TabsTrigger>
            <TabsTrigger value="audit" className="text-xs">
              Ops Audit Trail
            </TabsTrigger>
          </TabsList>

          {/* ---------------------------------------------------------- */}
          {/* TAB 1: Payment Methods & Rail Health                        */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="methods" className="mt-0 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div
                className="flex flex-wrap gap-1.5"
                role="tablist"
                aria-label="Filter payment methods"
              >
                {(
                  [
                    { id: "all", label: `All (${methods.length})` },
                    {
                      id: "enabled",
                      label: `Enabled (${stats.activeCount})`,
                    },
                    {
                      id: "disabled_by_firm",
                      label: `Disabled (${stats.disabledByFirmCount})`,
                    },
                    {
                      id: "not_provisioned",
                      label: `Unprovisioned (${methods.filter((m) => !m.platformProvisioned).length})`,
                    },
                  ] as const
                ).map((tab) => (
                  <Button
                    key={tab.id}
                    size="sm"
                    variant={filterTab === tab.id ? "default" : "outline"}
                    className="h-8 text-xs"
                    onClick={() => setFilterTab(tab.id)}
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search method or PSP..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-8 ps-8 text-xs"
                />
              </div>
            </div>

            <div className="space-y-3">
              {filteredMethods.map((cfg) => {
                const cat = catalogFor(cfg.methodId);
                const globalIndex = methods.findIndex(
                  (m) => m.methodId === cfg.methodId,
                );
                const pendingReq = pendingRequestFor(cfg.methodId);
                const canToggle =
                  canManage && cfg.platformProvisioned && !cfg.platformLocked;
                const probe = ops.lastProbedAtByMethod[cfg.methodId];

                return (
                  <Card
                    key={cfg.methodId}
                    className={
                      !cfg.platformProvisioned
                        ? "bg-muted/20"
                        : cfg.firmEnabledForTraders
                          ? "border-emerald-500/30"
                          : ""
                    }
                  >
                    <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground">
                            #{cfg.sortOrder}
                          </span>
                          <h3 className="text-sm font-semibold text-foreground">
                            {cfg.customLabel || cat.defaultLabel}
                          </h3>
                          {cfg.badgeText && (
                            <Badge variant="secondary" className="text-[10px]">
                              {cfg.badgeText}
                            </Badge>
                          )}
                          {!cfg.platformProvisioned ? (
                            <StatusBadge tone="muted">
                              Not Provisioned
                            </StatusBadge>
                          ) : cfg.firmEnabledForTraders ? (
                            <StatusBadge tone="success">
                              Enabled for Traders
                            </StatusBadge>
                          ) : (
                            <StatusBadge tone="warning">
                              Disabled by Firm
                            </StatusBadge>
                          )}
                          {cfg.platformLocked && (
                            <StatusBadge tone="warning">
                              Platform Locked
                            </StatusBadge>
                          )}
                          {probe && (
                            <Badge
                              variant="outline"
                              className="border-emerald-500/40 font-mono text-[10px] text-emerald-700 dark:text-emerald-400"
                            >
                              Probed OK ({probe.latencyMs}ms)
                            </Badge>
                          )}
                        </div>

                        <p className="text-xs text-muted-foreground">
                          {cfg.customSubtitle || cat.defaultSubtitle}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground tabular-nums">
                          <span>
                            Processor:{" "}
                            <strong className="font-medium text-foreground">
                              {cfg.processorName}
                            </strong>{" "}
                            ({cfg.environment})
                          </span>
                          <span>
                            Fee: {cfg.platformFeePct.toFixed(2)}%
                            {cfg.fixedFeeUsd > 0
                              ? ` + $${cfg.fixedFeeUsd.toFixed(2)}`
                              : ""}
                          </span>
                          <span>
                            Limits: ${cfg.minAmountUsd.toLocaleString()} – $
                            {cfg.maxAmountUsd.toLocaleString()}
                          </span>
                          <span>
                            Currencies: {cfg.supportedCurrencies.join(", ")}
                          </span>
                          {cfg.passFeeToTrader && (
                            <span className="text-foreground">
                              Surcharge: +{cfg.traderFeeSurchargePct}%
                            </span>
                          )}
                        </div>

                        {cfg.platformLocked && cfg.lockReason && (
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                            <Lock className="h-3.5 w-3.5 shrink-0" />
                            <span>{cfg.lockReason}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {cfg.platformProvisioned ? (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 gap-1 text-xs"
                              onClick={() => {
                                const ms = deterministicProbeLatency(cfg.methodId);
                                recordMethodHealthProbe(
                                  cfg.methodId,
                                  cat.defaultLabel,
                                  ms,
                                  actor,
                                );
                                toast({
                                  title: `${cat.defaultLabel} rail healthy`,
                                  description: `HTTP 200 OK · ${ms}ms latency`,
                                });
                              }}
                            >
                              <Activity className="h-3.5 w-3.5" />
                              Probe
                            </Button>

                            <div className="flex items-center gap-1 rounded-md border px-2 py-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-6 w-6"
                                aria-label={`Move ${cat.defaultLabel} up`}
                                disabled={!canManage || globalIndex === 0}
                                onClick={() => handleMove(cfg.methodId, "up")}
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-6 w-6"
                                aria-label={`Move ${cat.defaultLabel} down`}
                                disabled={
                                  !canManage ||
                                  globalIndex === methods.length - 1
                                }
                                onClick={() => handleMove(cfg.methodId, "down")}
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </Button>
                            </div>

                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              disabled={!canManage}
                              onClick={() => openCustomize(cfg)}
                            >
                              <Pencil className="me-1.5 h-3 w-3" />
                              Customize
                            </Button>

                            <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-1.5">
                              <Switch
                                aria-label={`Enable ${cat.defaultLabel} for traders`}
                                checked={cfg.firmEnabledForTraders}
                                disabled={!canToggle}
                                onCheckedChange={(v) =>
                                  handleToggleTraderVisibility(cfg, v)
                                }
                              />
                              <span className="text-xs font-medium">
                                {cfg.firmEnabledForTraders ? "Live" : "Off"}
                              </span>
                            </div>
                          </>
                        ) : pendingReq ? (
                          <StatusBadge tone="warning">
                            Pending (
                            {new Date(
                              pendingReq.requestedAt,
                            ).toLocaleDateString()}
                            )
                          </StatusBadge>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!canManage || cfg.platformLocked}
                            onClick={() => {
                              setJustification("");
                              setRequestTarget(cfg.methodId);
                            }}
                          >
                            <PlusCircle className="me-1.5 h-3.5 w-3.5" />
                            Request Access
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {accessRequests.length > 0 && (
              <Card>
                <CardHeader className="border-b bg-muted/30 px-4 py-3">
                  <h2 className="text-sm font-semibold">
                    Platform Provisioning Requests
                  </h2>
                </CardHeader>
                <CardContent className="divide-y p-0">
                  {accessRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-col gap-1.5 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold">
                            {req.methodLabel}
                          </span>
                          <StatusBadge
                            tone={
                              req.status === "approved"
                                ? "success"
                                : req.status === "declined"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {req.status}
                          </StatusBadge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {req.justification}
                        </p>
                      </div>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {new Date(req.requestedAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 2: Acquirer MIDs, Geo Routing & Soft-Decline Cascading  */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="bridgerpay" className="mt-0 space-y-4">
            {/* Acquirer MID Fleet */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Acquirer MID Fleet &amp; Visa VAMP Health
                </CardTitle>
                <CardDescription>
                  Monitor chargeback ratios against Visa&apos;s 0.90% VAMP ceiling, monthly processing caps, rolling reserves, and circuit breakers.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                {ops.mids.map((mid) => {
                  const h = evaluateMidHealth(mid);
                  return (
                    <div
                      key={mid.id}
                      className={`space-y-3 rounded-lg border p-3.5 text-xs ${
                        mid.status === "halted"
                          ? "border-destructive/50 bg-destructive/5"
                          : h.chargebackRisk !== "healthy" || h.capRisk !== "healthy"
                            ? "border-amber-500/40 bg-amber-500/5"
                            : "bg-card"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-foreground">
                              {mid.name}
                            </span>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {mid.id}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            Regions: {mid.regions.join(", ")} · Weight {mid.weightPct}% · Fee {mid.feePct}%
                          </p>
                        </div>
                        <StatusBadge
                          tone={
                            mid.status === "halted"
                              ? "danger"
                              : mid.status === "draining"
                                ? "warning"
                                : "success"
                          }
                        >
                          {mid.status}
                        </StatusBadge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 tabular-nums">
                        <div>
                          <p className="text-[10px] text-muted-foreground">Approval / 3DS</p>
                          <p className="font-mono font-semibold">
                            {mid.approvalRatePct}% / {mid.threeDsFrictionlessPct}%
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground">CB Ratio (VAMP)</p>
                          <StatusBadge
                            tone={
                              h.chargebackRisk === "vamp_breach"
                                ? "danger"
                                : h.chargebackRisk === "watch"
                                  ? "warning"
                                  : "success"
                            }
                          >
                            {mid.chargebackRatioPct.toFixed(2)}%
                          </StatusBadge>
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground">Reserve Held</p>
                          <p className="font-mono font-semibold">
                            ${Math.round(mid.reserveHeldUsd / 1000)}K ({mid.rollingReservePct}%)
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-muted-foreground">
                          <span>Monthly Volume Cap</span>
                          <span className="font-mono tabular-nums">
                            ${Math.round(mid.monthlyVolumeUsedUsd / 1000)}K / $
                            {Math.round(mid.monthlyVolumeCapUsd / 1000)}K (
                            {h.capUtilizationPct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full ${
                              h.capRisk === "exhausted"
                                ? "bg-rose-500"
                                : h.capRisk === "near_cap"
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                            }`}
                            style={{ width: `${h.capUtilizationPct}%` }}
                          />
                        </div>
                      </div>

                      {h.alerts.length > 0 && (
                        <p className="text-[11px] text-amber-800 dark:text-amber-300">
                          {h.alerts[0]}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 border-t pt-2">
                        <Button
                          size="sm"
                          variant={mid.status === "active" ? "secondary" : "outline"}
                          className="h-7 px-2 text-[11px]"
                          disabled={!canManage || mid.status === "active"}
                          onClick={() => handleMidStatus(mid, "active")}
                        >
                          Activate
                        </Button>
                        <Button
                          size="sm"
                          variant={mid.status === "draining" ? "secondary" : "outline"}
                          className="h-7 px-2 text-[11px]"
                          disabled={!canManage || mid.status === "draining"}
                          onClick={() => handleMidStatus(mid, "draining")}
                        >
                          Drain
                        </Button>
                        <Button
                          size="sm"
                          variant={mid.status === "halted" ? "destructive" : "outline"}
                          className="h-7 px-2 text-[11px]"
                          disabled={!canManage || mid.status === "halted"}
                          onClick={() => handleMidStatus(mid, "halted")}
                        >
                          Halt
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-auto h-7 px-2 text-[11px]"
                          disabled={!canManage}
                          onClick={() => {
                            setEditMid(mid);
                            setMidWeightDraft(String(mid.weightPct));
                            setMidCapDraft(String(mid.monthlyVolumeCapUsd));
                          }}
                        >
                          <Pencil className="me-1 h-3 w-3" /> Cap / Weight
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* Smart Geo & Ticket Routing Rules */}
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Geo &amp; Ticket-Size Smart Routing Rules
                  </CardTitle>
                  <CardDescription>
                    Rules evaluate top-down before falling back to weighted MID allocation.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canManage}
                  onClick={() => setRuleDialogOpen(true)}
                >
                  <Plus className="me-1 h-3.5 w-3.5" /> Add Routing Rule
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                {ops.routingRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 p-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold">{rule.name}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {rule.region}
                        </Badge>
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          ${rule.minAmountUsd.toLocaleString()}–${rule.maxAmountUsd.toLocaleString()}
                        </Badge>
                        {rule.force3ds && (
                          <StatusBadge tone="info">Force 3DS2</StatusBadge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Target: <strong>{rule.targetMidId}</strong> ({rule.preferredRail}) · {rule.notes}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        disabled={!canManage}
                        checked={rule.enabled}
                        onCheckedChange={(v) =>
                          toggleSmartRoutingRule(rule.id, v, actor)
                        }
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive hover:text-destructive"
                        disabled={!canManage}
                        onClick={() => deleteSmartRoutingRule(rule.id, actor)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Interactive Routing & Soft-Decline Cascade Simulator */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <GitBranch className="h-4 w-4 text-primary" />
                      Smart Routing &amp; Soft-Decline Cascade Simulator
                    </CardTitle>
                    <CardDescription>
                      Test geo/ticket matching, MID failover, and BridgerPay / Praxis soft vs. hard decline cascading.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs">
                    <span className="font-medium">Auto-Cascade</span>
                    <Switch
                      disabled={!canManage}
                      checked={ops.cascadeEnabled}
                      onCheckedChange={(v) => setCheckoutCascadeEnabled(v, actor)}
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Trader Region</Label>
                    <Select
                      value={simRegion}
                      onValueChange={(v) => setSimRegion(v as RoutingRegion)}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["EU", "UK", "US", "APAC", "LATAM", "HIGH_RISK"].map(
                          (r) => (
                            <SelectItem key={r} value={r}>
                              {r}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Ticket Amount ($)</Label>
                    <Input
                      type="number"
                      min={1}
                      value={simAmount}
                      onChange={(e) => setSimAmount(e.target.value)}
                      className="h-9 font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Simulated Decline Code</Label>
                    <Select
                      value={simDeclineCode}
                      onValueChange={setSimDeclineCode}
                    >
                      <SelectTrigger className="h-9 font-mono text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="do_not_honor">
                          do_not_honor (Soft)
                        </SelectItem>
                        <SelectItem value="issuer_timeout">
                          issuer_timeout (Soft)
                        </SelectItem>
                        <SelectItem value="try_again_later">
                          try_again_later (Soft)
                        </SelectItem>
                        <SelectItem value="stolen_card">
                          stolen_card (Hard — Halt)
                        </SelectItem>
                        <SelectItem value="fraud_suspected">
                          fraud_suspected (Hard — Halt)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      Rule: {smartPreview.matchedRuleName}
                    </Badge>
                    <Badge variant="secondary">
                      Primary: {smartPreview.primaryMidName}
                    </Badge>
                    {smartPreview.force3ds && (
                      <StatusBadge tone="info">3DS2 Required</StatusBadge>
                    )}
                    <StatusBadge
                      tone={
                        cascadePreview.shouldCascade && smartPreview.shouldCascade
                          ? "success"
                          : "danger"
                      }
                    >
                      {cascadePreview.shouldCascade && smartPreview.shouldCascade
                        ? "CASCADE TO FALLBACK"
                        : "HALT — NO RETRY"}
                    </StatusBadge>
                  </div>
                  <p className="text-muted-foreground">
                    {smartPreview.reason}
                  </p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 3: Crypto Partial-Pay Triage & Tolerance Policy         */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="crypto-triage" className="mt-0 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">
                  Crypto Settlement Tolerance Policy
                </CardTitle>
                <CardDescription>
                  Automated thresholds guiding underpayment waivers, manual review escalations, and overpayment refunds.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-4 sm:items-end">
                <div className="space-y-1">
                  <Label className="text-[11px]">Auto-Waive Under ($)</Label>
                  <Input
                    type="number"
                    min={0}
                    disabled={!canManage}
                    value={policyDraft.autoWaiveUnderUsd}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({
                        ...p,
                        autoWaiveUnderUsd: Number(e.target.value) || 0,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Manual Review Up To ($)</Label>
                  <Input
                    type="number"
                    min={0}
                    disabled={!canManage}
                    value={policyDraft.manualReviewUpToUsd}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({
                        ...p,
                        manualReviewUpToUsd: Number(e.target.value) || 0,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Quote Expiry (mins)</Label>
                  <Input
                    type="number"
                    min={5}
                    max={120}
                    disabled={!canManage}
                    value={policyDraft.quoteExpiryMinutes}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({
                        ...p,
                        quoteExpiryMinutes: Number(e.target.value) || 20,
                      }))
                    }
                  />
                </div>
                <Button
                  size="sm"
                  disabled={!canManage}
                  onClick={() => {
                    updateCryptoTriagePolicy(policyDraft, actor);
                    toast({ title: "Crypto tolerance policy saved" });
                  }}
                >
                  <Save className="me-1.5 h-3.5 w-3.5" /> Save Policy
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Coins className="h-4 w-4 text-primary" />
                  Crypto Partial-Payment &amp; Late-Confirmation Triage Queue
                </CardTitle>
                <CardDescription>
                  Resolutions persist across reloads and require a mandatory compliance audit note.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-y bg-muted/40 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-2.5">Case &amp; Order</th>
                        <th className="px-4 py-2.5">Trader &amp; Plan</th>
                        <th className="px-4 py-2.5">Asset / Issue</th>
                        <th className="px-4 py-2.5 text-end">Expected vs. Received</th>
                        <th className="px-4 py-2.5">Policy Guidance</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-end">Resolution</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {cryptoCases.map((c) => {
                        const evalRec = evaluateCryptoCasePolicy(
                          c,
                          ops.cryptoPolicy,
                        );
                        return (
                          <tr key={c.id} className="hover:bg-muted/20">
                            <td className="px-4 py-2.5">
                              <p className="font-mono font-semibold">{c.id}</p>
                              <p className="font-mono text-[10px] text-muted-foreground">
                                {c.orderId} · {c.txHash}
                              </p>
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="font-medium">{c.traderName}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {c.challengePlan}
                              </p>
                            </td>
                            <td className="px-4 py-2.5">
                              <Badge
                                variant="outline"
                                className="font-mono text-[10px]"
                              >
                                {c.asset}
                              </Badge>
                              <p className="mt-0.5 capitalize text-[11px] text-amber-700 dark:text-amber-400">
                                {c.issueType.replace(/_/g, " ")}
                              </p>
                            </td>
                            <td className="px-4 py-2.5 text-end font-mono tabular-nums">
                              <div>Exp: ${c.expectedUsd.toFixed(2)}</div>
                              <div
                                className={
                                  c.receivedUsd < c.expectedUsd
                                    ? "font-semibold text-rose-600"
                                    : "font-semibold text-emerald-600"
                                }
                              >
                                Rec: ${c.receivedUsd.toFixed(2)}
                              </div>
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge
                                tone={
                                  evalRec.recommendation === "reject_shortfall"
                                    ? "danger"
                                    : evalRec.recommendation === "manual_approval"
                                      ? "warning"
                                      : "info"
                                }
                              >
                                {evalRec.label}
                              </StatusBadge>
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge
                                tone={
                                  c.status === "open" ? "warning" : "success"
                                }
                              >
                                {c.status}
                              </StatusBadge>
                            </td>
                            <td className="px-4 py-2.5 text-end">
                              {c.status === "open" ? (
                                <Button
                                  size="sm"
                                  className="h-7 text-[11px]"
                                  disabled={!canManage}
                                  onClick={() =>
                                    setResolveDialog({
                                      item: c,
                                      resolution:
                                        c.issueType === "underpayment"
                                          ? "credited"
                                          : c.issueType === "overpayment"
                                            ? "refunded"
                                            : "provisioned",
                                      note: evalRec.label,
                                    })
                                  }
                                >
                                  Resolve
                                </Button>
                              ) : (
                                <span className="text-muted-foreground">
                                  Resolved
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 4: Payment Ops Audit Trail                              */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="audit" className="mt-0 space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <History className="h-4 w-4 text-primary" />
                    Payment Operations Audit Trail
                  </CardTitle>
                  <CardDescription>
                    Persisted log of MID circuit-breaker actions, routing rules, rail probes, crypto policy updates, and triage resolutions.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canManage}
                  onClick={() => {
                    resetCheckoutProvidersOps(actor);
                    toast({ title: "Reset payment ops state to defaults" });
                  }}
                >
                  <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Reset Defaults
                </Button>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={auditColumns}
                  data={ops.auditHistory}
                  rowKey={(a) => a.id}
                  emptyTitle="No payment ops events recorded yet"
                  emptyDescription="Probe a rail, toggle a MID, or resolve a crypto case to record an audit entry."
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Customize Trader Presentation Dialog */}
      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent className="sm:max-w-md">
          {editing && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Customize {catalogFor(editing.methodId).defaultLabel}
                </DialogTitle>
                <DialogDescription>
                  Update how this payment method appears to traders at checkout.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 py-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Trader Display Label</Label>
                  <Input
                    placeholder={catalogFor(editing.methodId).defaultLabel}
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Subtitle</Label>
                  <Input
                    placeholder={catalogFor(editing.methodId).defaultSubtitle}
                    value={customSubtitle}
                    onChange={(e) => setCustomSubtitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Badge Tag (Optional)</Label>
                  <Input
                    placeholder="e.g., Instant, Recommended, 0% FX"
                    value={badgeText}
                    onChange={(e) => setBadgeText(e.target.value)}
                  />
                </div>

                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium">
                        Pass Processing Fee to Trader
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Adds a processing fee line item on trader checkout.
                      </p>
                    </div>
                    <Switch
                      checked={passFeeToTrader}
                      onCheckedChange={setPassFeeToTrader}
                    />
                  </div>
                  {passFeeToTrader && (
                    <div className="space-y-1.5 border-t pt-2">
                      <Label className="text-xs">Trader Surcharge (%)</Label>
                      <Input
                        type="number"
                        step="0.1"
                        min="0"
                        max="10"
                        value={surchargePct}
                        onChange={(e) => setSurchargePct(e.target.value)}
                      />
                      {customValidation.errors.map((err, i) => (
                        <p key={i} className="text-[11px] text-destructive">
                          {err}
                        </p>
                      ))}
                      {customValidation.warnings.map((w, i) => (
                        <p
                          key={i}
                          className="flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-400"
                        >
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          {w}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button
                  disabled={customValidation.errors.length > 0}
                  onClick={handleSaveCustomization}
                >
                  Save Changes
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Request Access Dialog */}
      <Dialog
        open={Boolean(requestTarget)}
        onOpenChange={(open) => !open && setRequestTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          {requestTarget && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Request {catalogFor(requestTarget).defaultLabel}
                </DialogTitle>
                <DialogDescription>
                  Submit a provisioning request to Platform Admin to unlock this payment rail for {tenantName}.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2 py-2">
                <Label className="text-xs">Business Justification</Label>
                <Textarea
                  rows={3}
                  placeholder="Describe target trader regions, expected monthly checkout volume, or conversion impact..."
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                />
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setRequestTarget(null)}
                >
                  Cancel
                </Button>
                <Button onClick={handleSubmitRequest}>Submit Request</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit MID Cap / Weight Dialog */}
      <Dialog
        open={Boolean(editMid)}
        onOpenChange={(open) => !open && setEditMid(null)}
      >
        <DialogContent className="sm:max-w-sm">
          {editMid && (
            <>
              <DialogHeader>
                <DialogTitle>Configure {editMid.id}</DialogTitle>
                <DialogDescription>{editMid.name}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <div className="space-y-1">
                  <Label className="text-xs">Routing Weight (%)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={midWeightDraft}
                    onChange={(e) => setMidWeightDraft(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Monthly Volume Cap ($)</Label>
                  <Input
                    type="number"
                    min={10000}
                    step={50000}
                    value={midCapDraft}
                    onChange={(e) => setMidCapDraft(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setEditMid(null)}>
                  Cancel
                </Button>
                <Button onClick={handleSaveMidConfig}>Save MID Config</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Smart Routing Rule Dialog */}
      <Dialog open={ruleDialogOpen} onOpenChange={setRuleDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Smart Routing Rule</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs">Rule Name</Label>
              <Input
                value={ruleDraft.name}
                onChange={(e) =>
                  setRuleDraft((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="e.g. APAC Cards → Nuvei"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Region</Label>
                <Select
                  value={ruleDraft.region}
                  onValueChange={(v) =>
                    setRuleDraft((p) => ({ ...p, region: v as RoutingRegion }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["ALL", "EU", "UK", "US", "APAC", "LATAM", "HIGH_RISK"].map(
                      (r) => (
                        <SelectItem key={r} value={r}>
                          {r}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Target MID</Label>
                <Select
                  value={ruleDraft.targetMidId}
                  onValueChange={(v) =>
                    setRuleDraft((p) => ({ ...p, targetMidId: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ops.mids.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Min Ticket ($)</Label>
                <Input
                  type="number"
                  value={ruleDraft.minAmountUsd}
                  onChange={(e) =>
                    setRuleDraft((p) => ({ ...p, minAmountUsd: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Ticket ($)</Label>
                <Input
                  type="number"
                  value={ruleDraft.maxAmountUsd}
                  onChange={(e) =>
                    setRuleDraft((p) => ({ ...p, maxAmountUsd: e.target.value }))
                  }
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <Switch
                checked={ruleDraft.force3ds}
                onCheckedChange={(v) =>
                  setRuleDraft((p) => ({ ...p, force3ds: v }))
                }
              />
              Force 3DS2 Authentication
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRuleDialogOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!ruleDraft.name.trim()} onClick={handleAddRule}>
              Create Rule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resolve Crypto Case Dialog */}
      <Dialog
        open={Boolean(resolveDialog)}
        onOpenChange={(open) => !open && setResolveDialog(null)}
      >
        <DialogContent className="sm:max-w-md">
          {resolveDialog && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Resolve Crypto Case {resolveDialog.item.id}
                </DialogTitle>
                <DialogDescription>
                  {resolveDialog.item.traderName} ({resolveDialog.item.orderId}) —{" "}
                  Expected ${resolveDialog.item.expectedUsd.toFixed(2)}, received $
                  {resolveDialog.item.receivedUsd.toFixed(2)}.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <div className="space-y-1">
                  <Label className="text-xs">Resolution Action</Label>
                  <Select
                    value={resolveDialog.resolution}
                    onValueChange={(v) =>
                      setResolveDialog((p) =>
                        p
                          ? {
                              ...p,
                              resolution: v as
                                | "provisioned"
                                | "refunded"
                                | "credited",
                            }
                          : p,
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="credited">
                        Waive Diff / Credit &amp; Provision
                      </SelectItem>
                      <SelectItem value="refunded">
                        Refund Overpayment &amp; Provision
                      </SelectItem>
                      <SelectItem value="provisioned">
                        Force-Provision Login
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Mandatory Audit Note (min 5 chars)</Label>
                  <Textarea
                    rows={3}
                    value={resolveDialog.note}
                    onChange={(e) =>
                      setResolveDialog((p) =>
                        p ? { ...p, note: e.target.value } : p,
                      )
                    }
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setResolveDialog(null)}
                >
                  Cancel
                </Button>
                <Button onClick={handleConfirmResolveCrypto}>
                  Confirm Resolution
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
