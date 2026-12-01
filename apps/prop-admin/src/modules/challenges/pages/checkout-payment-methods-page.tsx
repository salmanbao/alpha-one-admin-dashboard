"use client";

/**
 * Checkout Payment Methods — Prop Firm Admin Configuration
 *
 * Allows a Prop Firm Admin to:
 *   - View which checkout payment methods Platform Admin has provisioned for
 *     their firm (with processor rail, environment, fees, limits, and currencies)
 *   - Enable or disable provisioned payment methods for their traders
 *     (blocked when unprovisioned or locked by Platform Admin policy)
 *   - Reorder display priority on trader checkout
 *   - Customize trader-facing label, subtitle, badge, and fee pass-through
 *   - Submit access requests to Platform Admin for unprovisioned methods
 *   - Preview the exact ordered methods currently live on trader checkout
 */

import { useMemo, useState } from "react";
import {
  CHECKOUT_METHOD_CATALOG,
  moveFirmMethodOrder,
  submitCheckoutMethodAccessRequest,
  toggleFirmMethodEnabled,
  updateFirmMethodPresentation,
  type CheckoutMethodId,
  type TenantCheckoutMethodConfig,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  useActiveTraderMethods,
  useFirmAccessRequests,
  useFirmCheckoutMethods,
} from "@/lib/platform/checkout-methods-hook";
import { recordAudit } from "@/lib/audit";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  CreditCard,
  Lock,
  Pencil,
  PlusCircle,
  Search,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react";

type FilterTab = "all" | "enabled" | "disabled_by_firm" | "not_provisioned";

function catalogFor(methodId: CheckoutMethodId) {
  return CHECKOUT_METHOD_CATALOG.find((c) => c.id === methodId)!;
}

export function CheckoutPaymentMethodsPage() {
  const { runtime, user, navigate } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? "Alpha Capital";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Prop Firm Admin";

  const methods = useFirmCheckoutMethods(tenantId);
  const activeTraderMethods = useActiveTraderMethods(tenantId, currency);
  const accessRequests = useFirmAccessRequests(tenantId);

  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");

  // Customize Presentation Dialog
  const [editing, setEditing] = useState<TenantCheckoutMethodConfig | null>(null);
  const [customLabel, setCustomLabel] = useState("");
  const [customSubtitle, setCustomSubtitle] = useState("");
  const [badgeText, setBadgeText] = useState("");
  const [passFeeToTrader, setPassFeeToTrader] = useState(false);
  const [surchargePct, setSurchargePct] = useState("0");

  // Request Access Dialog
  const [requestTarget, setRequestTarget] = useState<CheckoutMethodId | null>(null);
  const [justification, setJustification] = useState("");

  const stats = useMemo(() => {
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

  const filteredMethods = useMemo(() => {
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
      const hay = `${cat.defaultLabel} ${cfg.customLabel ?? ""} ${cat.categoryLabel} ${cfg.processorName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [methods, filterTab, search]);

  const pendingRequestFor = (methodId: CheckoutMethodId) =>
    accessRequests.find(
      (r) => r.methodId === methodId && r.status === "pending",
    );

  const handleToggleTraderVisibility = (
    cfg: TenantCheckoutMethodConfig,
    nextEnabled: boolean,
  ) => {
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
    moveFirmMethodOrder(tenantId, methodId, direction);
    const cat = catalogFor(methodId);
    recordAudit({
      action: "Reordered checkout payment methods",
      entity: "checkout_payment_method",
      entityId: methodId,
      summary: `Moved ${cat.defaultLabel} ${direction} in trader checkout order.`,
      severity: "info",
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
    if (!editing) return;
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
    });
    toast({
      title: "Checkout presentation saved",
      description: `${customLabel.trim() || cat.defaultLabel} updated for traders.`,
    });
    setEditing(null);
  };

  const handleSubmitRequest = () => {
    if (!requestTarget) return;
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
    });
    toast({
      title: "Access request submitted",
      description: `Platform Admin received your request to provision ${req.methodLabel}.`,
    });
    setRequestTarget(null);
    setJustification("");
  };

  return (
    <Page>
      <PageHeader
        title="Checkout Payment Methods"
        description={`Control which platform-provisioned payment rails are active on ${tenantName}'s trader checkout, set display order, and customize trader labels.`}
        icon={CreditCard}
        actions={
          <Button onClick={() => navigate("checkout")}>
            <ShoppingCart className="mr-1.5 h-4 w-4" />
            Open Trader Checkout
          </Button>
        }
      />
      <PageContent>
        {/* KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Provisioned by Platform"
            value={`${stats.provisionedCount} / ${methods.length}`}
            icon={ShieldCheck}
            deltaLabel="Rails approved for this firm"
          />
          <MetricCard
            label="Active for Traders"
            value={String(stats.activeCount)}
            tone={stats.activeCount > 0 ? "positive" : "negative"}
            icon={CheckCircle2}
            deltaLabel="Visible at challenge checkout"
          />
          <MetricCard
            label="Disabled by Firm"
            value={String(stats.disabledByFirmCount)}
            tone={stats.disabledByFirmCount > 0 ? "warning" : "default"}
            icon={CreditCard}
            deltaLabel="Provisioned, turned off"
          />
          <MetricCard
            label="Restricted / Locked"
            value={String(stats.restrictedCount)}
            tone={stats.restrictedCount > 0 ? "warning" : "default"}
            icon={Lock}
            deltaLabel="Not provisioned or locked"
          />
        </div>

        {/* Live Trader Checkout Summary Banner */}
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
                        <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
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
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Search & Filter Toolbar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter payment methods">
            {(
              [
                { id: "all", label: `All (${methods.length})` },
                { id: "enabled", label: `Enabled for Traders (${stats.activeCount})` },
                {
                  id: "disabled_by_firm",
                  label: `Disabled by Firm (${stats.disabledByFirmCount})`,
                },
                {
                  id: "not_provisioned",
                  label: `Not Provisioned (${methods.filter((m) => !m.platformProvisioned).length})`,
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
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search method or PSP..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        {/* Payment Methods List */}
        <div className="space-y-3">
          {filteredMethods.map((cfg) => {
            const cat = catalogFor(cfg.methodId);
            const globalIndex = methods.findIndex(
              (m) => m.methodId === cfg.methodId,
            );
            const pendingReq = pendingRequestFor(cfg.methodId);
            const canToggle = cfg.platformProvisioned && !cfg.platformLocked;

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
                  {/* Left: Identity & Platform Governance */}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">
                        #{cfg.sortOrder}
                      </span>
                      <h3 className="text-sm font-semibold text-foreground">
                        {cfg.customLabel || cat.defaultLabel}
                      </h3>
                      {cfg.customLabel && (
                        <span className="text-xs text-muted-foreground">
                          ({cat.defaultLabel})
                        </span>
                      )}
                      {cfg.badgeText && (
                        <Badge variant="secondary" className="text-[10px]">
                          {cfg.badgeText}
                        </Badge>
                      )}
                      {!cfg.platformProvisioned ? (
                        <StatusBadge tone="muted">Not Provisioned</StatusBadge>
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
                        Platform fee: {cfg.platformFeePct.toFixed(2)}%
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
                          Trader surcharge: +{cfg.traderFeeSurchargePct}%
                        </span>
                      )}
                    </div>

                    {cfg.platformLocked && cfg.lockReason && (
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        <span>{cfg.lockReason}</span>
                      </div>
                    )}

                    {cfg.platformNotes && (
                      <p className="text-[11px] text-muted-foreground">
                        Platform note: {cfg.platformNotes}
                      </p>
                    )}
                  </div>

                  {/* Right: Actions & Firm Toggle */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {cfg.platformProvisioned ? (
                      <>
                        <div className="flex items-center gap-1 rounded-md border px-2 py-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            aria-label={`Move ${cat.defaultLabel} up`}
                            disabled={globalIndex === 0}
                            onClick={() => handleMove(cfg.methodId, "up")}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            aria-label={`Move ${cat.defaultLabel} down`}
                            disabled={globalIndex === methods.length - 1}
                            onClick={() => handleMove(cfg.methodId, "down")}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                        </div>

                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          onClick={() => openCustomize(cfg)}
                        >
                          <Pencil className="mr-1.5 h-3 w-3" />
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
                        Request Pending ({new Date(pendingReq.requestedAt).toLocaleDateString()})
                      </StatusBadge>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={cfg.platformLocked}
                        onClick={() => {
                          setJustification("");
                          setRequestTarget(cfg.methodId);
                        }}
                      >
                        <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
                        Request Platform Access
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Firm Access Requests History */}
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
                    {req.decisionNote && (
                      <p className="text-[11px] text-muted-foreground">
                        Platform response: {req.decisionNote}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {new Date(req.requestedAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </PageContent>

      {/* Customize Trader Presentation Dialog */}
      <Dialog
        open={!!editing}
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
                    <div className="space-y-1 border-t pt-2">
                      <Label className="text-xs">Trader Surcharge (%)</Label>
                      <Input
                        type="number"
                        step="0.1"
                        min="0"
                        value={surchargePct}
                        onChange={(e) => setSurchargePct(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button onClick={handleSaveCustomization}>Save Changes</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Request Access Dialog */}
      <Dialog
        open={!!requestTarget}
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
    </Page>
  );
}
