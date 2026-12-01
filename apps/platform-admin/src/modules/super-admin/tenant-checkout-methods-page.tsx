"use client";

/**
 * Checkout Payment Methods — Platform Admin Provisioning & Governance
 *
 * Allows Platform Admin to:
 *   - Provision or de-provision checkout payment rails per prop firm (tenant)
 *   - Assign PSP processor, live/sandbox environment, fee %, fixed fee,
 *     USD min/max limits, supported currencies, KYC gate, and lock overrides
 *   - Apply regional/compliance presets across a tenant's payment stack
 *   - Review and approve or decline prop firm payment method access requests
 *   - Inspect real-time Prop Firm enablement status (whether the firm has
 *     switched each provisioned rail ON or OFF for their traders)
 */

import { useMemo, useState } from "react";
import {
  applyPlatformCheckoutPreset,
  CHECKOUT_METHOD_CATALOG,
  CHECKOUT_METHOD_PRESETS,
  decideCheckoutMethodAccessRequest,
  getTenantCheckoutMethods,
  SUPPORTED_CHECKOUT_CURRENCIES,
  updatePlatformMethodConfig,
  type CheckoutMethodAccessRequest,
  type CheckoutMethodId,
  type TenantCheckoutMethodConfig,
} from "@pfaas/platform-core";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  useCheckoutAccessRequests,
  useTenantCheckoutMethods,
} from "@/lib/platform/checkout-methods-hook";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
  Building2,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Lock,
  LockOpen,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";

const METHOD_SHORT_CODE: Record<CheckoutMethodId, string> = {
  card: "CARD",
  crypto: "CRYPTO",
  paypal: "PAYPAL",
  skrill: "SKRILL",
  apple_google_pay: "WALLET",
  bank_transfer: "WIRE",
  local_apm: "APM",
};

function catalogFor(methodId: CheckoutMethodId) {
  return CHECKOUT_METHOD_CATALOG.find((c) => c.id === methodId)!;
}

/* ------------------------------------------------------------------ */
/* Reusable Per-Tenant Checkout Methods Workbench                      */
/* ------------------------------------------------------------------ */

export function TenantCheckoutMethodsWorkspace({
  tenantId,
  tenantName,
  compact = false,
  onOpenTenantDetail,
}: {
  tenantId: string;
  tenantName: string;
  compact?: boolean;
  onOpenTenantDetail?: () => void;
}) {
  const { user } = usePlatform();
  const actor = user?.name ?? "Platform Operator";
  const methods = useTenantCheckoutMethods(tenantId);

  const [selectedPreset, setSelectedPreset] = useState<string>("global-standard");
  const [editingMethod, setEditingMethod] =
    useState<TenantCheckoutMethodConfig | null>(null);

  const stats = useMemo(() => {
    const provisioned = methods.filter((m) => m.platformProvisioned).length;
    const firmActive = methods.filter(
      (m) => m.platformProvisioned && m.firmEnabledForTraders,
    ).length;
    const firmDisabled = methods.filter(
      (m) => m.platformProvisioned && !m.firmEnabledForTraders,
    ).length;
    const locked = methods.filter((m) => m.platformLocked).length;
    return { provisioned, firmActive, firmDisabled, locked };
  }, [methods]);

  const handleProvisionToggle = (
    cfg: TenantCheckoutMethodConfig,
    nextProvisioned: boolean,
  ) => {
    const cat = catalogFor(cfg.methodId);
    updatePlatformMethodConfig(tenantId, cfg.methodId, {
      platformProvisioned: nextProvisioned,
    });
    recordAudit({
      actor,
      action: nextProvisioned
        ? "checkout_method.provisioned"
        : "checkout_method.deprovisioned",
      target: `${tenantId}:${cfg.methodId}`,
      tenantId,
      severity: nextProvisioned ? "info" : "warning",
      detail: nextProvisioned
        ? `Provisioned ${cat.defaultLabel} for ${tenantName} (${cfg.processorName}).`
        : `De-provisioned ${cat.defaultLabel} for ${tenantName}; trader checkout toggle cleared.`,
    });
    toast({
      title: nextProvisioned
        ? `${cat.defaultLabel} provisioned`
        : `${cat.defaultLabel} de-provisioned`,
      description: nextProvisioned
        ? `${tenantName} can now enable this method for traders.`
        : `Removed from ${tenantName}'s checkout and disabled for traders.`,
    });
  };

  const handleLockToggle = (cfg: TenantCheckoutMethodConfig, locked: boolean) => {
    const cat = catalogFor(cfg.methodId);
    const reason = locked
      ? cfg.lockReason?.trim() ||
        (cfg.platformProvisioned
          ? "Locked active by Platform Admin policy."
          : "Disabled and locked by Platform Compliance.")
      : undefined;

    updatePlatformMethodConfig(tenantId, cfg.methodId, {
      platformLocked: locked,
      lockReason: reason,
    });
    recordAudit({
      actor,
      action: locked ? "checkout_method.locked" : "checkout_method.unlocked",
      target: `${tenantId}:${cfg.methodId}`,
      tenantId,
      severity: locked ? "warning" : "info",
      detail: locked
        ? `Locked ${cat.defaultLabel} on ${tenantName}: ${reason}`
        : `Unlocked ${cat.defaultLabel} on ${tenantName}; firm controls restored.`,
    });
    toast({
      title: locked ? `${cat.defaultLabel} locked` : `${cat.defaultLabel} unlocked`,
      description: locked
        ? `${tenantName} cannot override this payment method while locked.`
        : `${tenantName} can toggle this method if provisioned.`,
    });
  };

  const handleApplyPreset = () => {
    const preset = CHECKOUT_METHOD_PRESETS.find((p) => p.id === selectedPreset);
    if (!preset) return;
    applyPlatformCheckoutPreset(tenantId, preset.id);
    recordAudit({
      actor,
      action: "checkout_method.preset_applied",
      target: `${tenantId}:${preset.id}`,
      tenantId,
      severity: "warning",
      detail: `Applied "${preset.label}" checkout preset to ${tenantName}.`,
    });
    toast({
      title: "Checkout preset applied",
      description: `${preset.label} applied to ${tenantName}.`,
    });
  };

  const handleSaveEdit = () => {
    if (!editingMethod) return;
    const cat = catalogFor(editingMethod.methodId);
    const proc =
      cat.processors.find((p) => p.id === editingMethod.processorId) ??
      cat.processors[0];

    updatePlatformMethodConfig(tenantId, editingMethod.methodId, {
      platformProvisioned: editingMethod.platformProvisioned,
      platformLocked: editingMethod.platformLocked,
      lockReason: editingMethod.platformLocked
        ? editingMethod.lockReason?.trim() || "Locked by Platform Admin policy."
        : undefined,
      environment: editingMethod.environment,
      processorId: proc.id,
      processorName: proc.name,
      platformFeePct: editingMethod.platformFeePct,
      fixedFeeUsd: editingMethod.fixedFeeUsd,
      minAmountUsd: editingMethod.minAmountUsd,
      maxAmountUsd: editingMethod.maxAmountUsd,
      supportedCurrencies: editingMethod.supportedCurrencies,
      kycRequiredBeforeCheckout: editingMethod.kycRequiredBeforeCheckout,
      platformNotes: editingMethod.platformNotes?.trim() || undefined,
      firmEnabledForTraders: editingMethod.firmEnabledForTraders,
    });

    recordAudit({
      actor,
      action: "checkout_method.configured",
      target: `${tenantId}:${editingMethod.methodId}`,
      tenantId,
      severity: "info",
      detail: `Updated ${cat.defaultLabel} rail (${proc.name}, ${editingMethod.environment}) for ${tenantName}.`,
    });
    toast({
      title: "Payment rail updated",
      description: `${cat.defaultLabel} settings saved for ${tenantName}.`,
    });
    setEditingMethod(null);
  };

  return (
    <div className="space-y-4">
      {/* Header & Preset Controls */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="h-4 w-4 text-muted-foreground" />
              <span className="text-base font-semibold text-foreground">
                {tenantName}
              </span>
              <Badge variant="outline" className="font-mono text-[11px]">
                {tenantId}
              </Badge>
              {onOpenTenantDetail && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={onOpenTenantDetail}
                >
                  Open Tenant Detail <ExternalLink className="ml-1 h-3 w-3" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Provision payment rails for this prop firm. Provisioned methods appear in the firm&apos;s admin console where they can enable or disable each option for traders unless locked by platform policy.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Select value={selectedPreset} onValueChange={setSelectedPreset}>
              <SelectTrigger className="h-9 w-[220px] text-xs">
                <SelectValue placeholder="Choose stack preset" />
              </SelectTrigger>
              <SelectContent>
                {CHECKOUT_METHOD_PRESETS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" onClick={handleApplyPreset}>
              <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
              Apply Preset
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Summary Bar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Provisioned for Firm"
          value={`${stats.provisioned} / ${methods.length}`}
          deltaLabel="Available to firm admin"
        />
        <MetricCard
          label="Enabled for Traders"
          value={String(stats.firmActive)}
          tone="positive"
          deltaLabel="Live on trader checkout"
        />
        <MetricCard
          label="Disabled by Firm"
          value={String(stats.firmDisabled)}
          tone={stats.firmDisabled > 0 ? "warning" : "default"}
          deltaLabel="Provisioned, turned off by firm"
        />
        <MetricCard
          label="Platform Locked"
          value={String(stats.locked)}
          tone={stats.locked > 0 ? "warning" : "default"}
          deltaLabel="Firm toggle overridden"
        />
      </div>

      {/* Rail Governance Table */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b bg-muted/30 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Checkout Payment Rails &amp; Governance
              </h3>
              <p className="text-xs text-muted-foreground">
                Control provisioning, processor assignment, limits, and lock policy per method.
              </p>
            </div>
            {!compact && (
              <span className="text-xs text-muted-foreground">
                Changes sync immediately with Prop Firm Admin &amp; Trader Checkout
              </span>
            )}
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/20 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Payment Method</th>
                <th className="px-4 py-3">Processor &amp; Env</th>
                <th className="px-4 py-3">Fee &amp; USD Bounds</th>
                <th className="px-4 py-3">Currencies</th>
                <th className="px-4 py-3">Platform Provisioned</th>
                <th className="px-4 py-3">Policy Lock</th>
                <th className="px-4 py-3">Prop Firm Status</th>
                <th className="px-4 py-3 text-right">Configure</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {methods.map((cfg) => {
                const cat = catalogFor(cfg.methodId);
                return (
                  <tr
                    key={cfg.methodId}
                    className="transition-colors hover:bg-muted/20"
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium text-foreground">
                        {cat.defaultLabel}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {cat.categoryLabel} · {cat.settlementWindow}
                      </div>
                      {cfg.kycRequiredBeforeCheckout && (
                        <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          <ShieldCheck className="h-3 w-3" />
                          KYC gate enforced
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3 align-top">
                      <div className="text-xs font-medium text-foreground">
                        {cfg.processorName}
                      </div>
                      <div className="mt-1">
                        <StatusBadge
                          tone={cfg.environment === "live" ? "success" : "warning"}
                        >
                          {cfg.environment === "live" ? "Live" : "Sandbox"}
                        </StatusBadge>
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top text-xs tabular-nums">
                      <div className="font-medium text-foreground">
                        {cfg.platformFeePct.toFixed(2)}%
                        {cfg.fixedFeeUsd > 0
                          ? ` + $${cfg.fixedFeeUsd.toFixed(2)}`
                          : ""}
                      </div>
                      <div className="text-muted-foreground">
                        ${cfg.minAmountUsd.toLocaleString()} – $
                        {cfg.maxAmountUsd.toLocaleString()}
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-wrap gap-1">
                        {cfg.supportedCurrencies.map((c) => (
                          <Badge
                            key={c}
                            variant="outline"
                            className="px-1.5 py-0 text-[10px] font-mono"
                          >
                            {c}
                          </Badge>
                        ))}
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top">
                      <div className="flex items-center gap-2">
                        <Switch
                          aria-label={`Provision ${cat.defaultLabel} for ${tenantName}`}
                          checked={cfg.platformProvisioned}
                          onCheckedChange={(v) => handleProvisionToggle(cfg, v)}
                        />
                        <span className="text-xs text-muted-foreground">
                          {cfg.platformProvisioned ? "Provisioned" : "Blocked"}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top">
                      <Button
                        size="sm"
                        variant={cfg.platformLocked ? "secondary" : "ghost"}
                        className="h-7 px-2 text-xs"
                        onClick={() =>
                          handleLockToggle(cfg, !cfg.platformLocked)
                        }
                      >
                        {cfg.platformLocked ? (
                          <>
                            <Lock className="mr-1 h-3 w-3 text-amber-600" />
                            Locked
                          </>
                        ) : (
                          <>
                            <LockOpen className="mr-1 h-3 w-3 text-muted-foreground" />
                            Unlocked
                          </>
                        )}
                      </Button>
                      {cfg.platformLocked && cfg.lockReason && (
                        <p className="mt-1 max-w-[180px] text-[11px] text-muted-foreground">
                          {cfg.lockReason}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3 align-top">
                      {!cfg.platformProvisioned ? (
                        <StatusBadge tone="muted">Not Provisioned</StatusBadge>
                      ) : cfg.firmEnabledForTraders ? (
                        <div className="space-y-1">
                          <StatusBadge tone="success">
                            Live for Traders
                          </StatusBadge>
                          {cfg.customLabel && (
                            <p className="text-[11px] text-muted-foreground">
                              Shown as &ldquo;{cfg.customLabel}&rdquo;
                            </p>
                          )}
                          {cfg.passFeeToTrader && (
                            <p className="text-[11px] text-muted-foreground tabular-nums">
                              +{cfg.traderFeeSurchargePct}% fee pass-through
                            </p>
                          )}
                        </div>
                      ) : (
                        <StatusBadge tone="warning">Disabled by Firm</StatusBadge>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right align-top">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        aria-label={`Configure ${cat.defaultLabel} rail`}
                        onClick={() =>
                          setEditingMethod({
                            ...cfg,
                            supportedCurrencies: [...cfg.supportedCurrencies],
                          })
                        }
                      >
                        <Settings2 className="mr-1.5 h-3.5 w-3.5" />
                        Configure
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Edit Rail & Limits Dialog */}
      <Dialog
        open={!!editingMethod}
        onOpenChange={(open) => !open && setEditingMethod(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {editingMethod && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Configure {catalogFor(editingMethod.methodId).defaultLabel}
                </DialogTitle>
                <DialogDescription>
                  Set processor routing, fees, transaction limits, and policy locks for {tenantName}.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">PSP Processor</Label>
                    <Select
                      value={editingMethod.processorId}
                      onValueChange={(procId) => {
                        const cat = catalogFor(editingMethod.methodId);
                        const proc = cat.processors.find((p) => p.id === procId);
                        setEditingMethod({
                          ...editingMethod,
                          processorId: procId,
                          processorName:
                            proc?.name ?? editingMethod.processorName,
                          platformFeePct:
                            proc?.defaultFeePct ?? editingMethod.platformFeePct,
                          fixedFeeUsd:
                            proc?.defaultFixedFeeUsd ??
                            editingMethod.fixedFeeUsd,
                        });
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {catalogFor(editingMethod.methodId).processors.map(
                          (proc) => (
                            <SelectItem key={proc.id} value={proc.id}>
                              {proc.name}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Environment</Label>
                    <Select
                      value={editingMethod.environment}
                      onValueChange={(env: "live" | "sandbox") =>
                        setEditingMethod({
                          ...editingMethod,
                          environment: env,
                        })
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="live">Live Production</SelectItem>
                        <SelectItem value="sandbox">Sandbox / Test</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Platform Fee (%)</Label>
                    <Input
                      type="number"
                      step="0.05"
                      min="0"
                      value={editingMethod.platformFeePct}
                      onChange={(e) =>
                        setEditingMethod({
                          ...editingMethod,
                          platformFeePct: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Fixed Fee (USD)</Label>
                    <Input
                      type="number"
                      step="0.05"
                      min="0"
                      value={editingMethod.fixedFeeUsd}
                      onChange={(e) =>
                        setEditingMethod({
                          ...editingMethod,
                          fixedFeeUsd: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Min Order Amount (USD)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={editingMethod.minAmountUsd}
                      onChange={(e) =>
                        setEditingMethod({
                          ...editingMethod,
                          minAmountUsd: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Max Order Amount (USD)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={editingMethod.maxAmountUsd}
                      onChange={(e) =>
                        setEditingMethod({
                          ...editingMethod,
                          maxAmountUsd: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">Supported Currencies</Label>
                  <div className="flex flex-wrap gap-3 rounded-md border p-2.5">
                    {SUPPORTED_CHECKOUT_CURRENCIES.map((cur) => {
                      const checked =
                        editingMethod.supportedCurrencies.includes(cur);
                      return (
                        <label
                          key={cur}
                          className="flex cursor-pointer items-center gap-2 text-xs font-medium"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(next) => {
                              const list = next
                                ? [...editingMethod.supportedCurrencies, cur]
                                : editingMethod.supportedCurrencies.filter(
                                    (c) => c !== cur,
                                  );
                              setEditingMethod({
                                ...editingMethod,
                                supportedCurrencies:
                                  list.length > 0 ? list : [cur],
                              });
                            }}
                          />
                          {cur}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium">
                        Provisioned for {tenantName}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Allows the prop firm to manage this payment method.
                      </p>
                    </div>
                    <Switch
                      checked={editingMethod.platformProvisioned}
                      onCheckedChange={(v) =>
                        setEditingMethod({
                          ...editingMethod,
                          platformProvisioned: v,
                          firmEnabledForTraders: v
                            ? editingMethod.firmEnabledForTraders
                            : false,
                        })
                      }
                    />
                  </div>

                  {editingMethod.platformProvisioned && (
                    <div className="flex items-center justify-between gap-2 border-t pt-2">
                      <div>
                        <p className="text-xs font-medium">
                          Enable for Traders Immediately
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Overrides initial firm toggle so traders see it right away.
                        </p>
                      </div>
                      <Switch
                        checked={editingMethod.firmEnabledForTraders}
                        onCheckedChange={(v) =>
                          setEditingMethod({
                            ...editingMethod,
                            firmEnabledForTraders: v,
                          })
                        }
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 border-t pt-2">
                    <div>
                      <p className="text-xs font-medium">
                        Require KYC Before Checkout
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Traders must complete identity check to use this rail.
                      </p>
                    </div>
                    <Switch
                      checked={editingMethod.kycRequiredBeforeCheckout}
                      onCheckedChange={(v) =>
                        setEditingMethod({
                          ...editingMethod,
                          kycRequiredBeforeCheckout: v,
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t pt-2">
                    <div>
                      <p className="text-xs font-medium">
                        Lock Policy (Prevent Firm Override)
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Prevents prop firm admin from toggling this rail.
                      </p>
                    </div>
                    <Switch
                      checked={editingMethod.platformLocked}
                      onCheckedChange={(v) =>
                        setEditingMethod({
                          ...editingMethod,
                          platformLocked: v,
                        })
                      }
                    />
                  </div>
                </div>

                {editingMethod.platformLocked && (
                  <div className="space-y-1.5">
                    <Label className="text-xs">Lock Policy Reason</Label>
                    <Input
                      placeholder="e.g., Mandatory primary acquiring rail under contract."
                      value={editingMethod.lockReason ?? ""}
                      onChange={(e) =>
                        setEditingMethod({
                          ...editingMethod,
                          lockReason: e.target.value,
                        })
                      }
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Platform Notes (Visible to Prop Firm Admin)
                  </Label>
                  <Textarea
                    rows={2}
                    placeholder="Optional compliance or onboarding instructions for the firm..."
                    value={editingMethod.platformNotes ?? ""}
                    onChange={(e) =>
                      setEditingMethod({
                        ...editingMethod,
                        platformNotes: e.target.value,
                      })
                    }
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setEditingMethod(null)}
                >
                  Cancel
                </Button>
                <Button onClick={handleSaveEdit}>Save Rail Settings</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Standalone Platform Admin Page                                      */
/* ------------------------------------------------------------------ */

export function TenantCheckoutMethodsPage() {
  const { navigate, user, router } = usePlatform();
  const actor = user?.name ?? "Platform Operator";
  const tenants = useTenants();
  const requests = useCheckoutAccessRequests();

  const initialTenant =
    (router.params?.tenantId as string | undefined) ||
    tenants[0]?.id ||
    "tenant-alpha";
  const [selectedTenantId, setSelectedTenantId] = useState<string>(initialTenant);
  const [decisionModal, setDecisionModal] = useState<{
    req: CheckoutMethodAccessRequest;
    decision: "approved" | "declined";
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [enableImmediately, setEnableImmediately] = useState(true);

  const selectedTenant =
    tenants.find((t) => t.id === selectedTenantId) ?? tenants[0];

  const pendingRequests = requests.filter((r) => r.status === "pending");

  const crossTenantSummary = useMemo(() => {
    return tenants.map((t) => {
      const cfgs = getTenantCheckoutMethods(t.id);
      return {
        tenant: t,
        configs: cfgs,
        provisioned: cfgs.filter((c) => c.platformProvisioned).length,
        firmActive: cfgs.filter(
          (c) => c.platformProvisioned && c.firmEnabledForTraders,
        ).length,
        locked: cfgs.filter((c) => c.platformLocked).length,
      };
    });
  }, [tenants, requests]);

  const totalProvisioned = crossTenantSummary.reduce(
    (sum, r) => sum + r.provisioned,
    0,
  );
  const totalLive = crossTenantSummary.reduce((sum, r) => sum + r.firmActive, 0);

  const handleConfirmDecision = () => {
    if (!decisionModal) return;
    const { req, decision } = decisionModal;
    const updated = decideCheckoutMethodAccessRequest(
      req.id,
      decision,
      actor,
      decisionNote,
      enableImmediately,
    );
    if (updated) {
      recordAudit({
        actor,
        action:
          decision === "approved"
            ? "checkout_method.request_approved"
            : "checkout_method.request_declined",
        target: `${req.tenantId}:${req.methodId}`,
        tenantId: req.tenantId,
        severity: decision === "approved" ? "info" : "warning",
        detail: `${decision === "approved" ? "Approved" : "Declined"} ${req.methodLabel} access request for ${req.tenantName}${decisionNote ? ` (${decisionNote})` : ""}.`,
      });
      toast({
        title:
          decision === "approved"
            ? `Provisioned ${req.methodLabel}`
            : `Declined ${req.methodLabel}`,
        description:
          decision === "approved"
            ? `${req.tenantName} now has ${req.methodLabel} provisioned.`
            : `${req.tenantName} has been notified of the decision.`,
      });
    }
    setDecisionModal(null);
    setDecisionNote("");
    setEnableImmediately(true);
  };

  return (
    <Page>
      <PageHeader
        title="Checkout Payment Methods"
        description="Provision checkout payment rails per prop firm, enforce compliance locks, and review firm enablement requests."
        icon={CreditCard}
      />
      <PageContent>
        {/* Top KPIs */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Managed Prop Firms"
            value={String(tenants.length)}
            icon={Building2}
            deltaLabel="Active tenant checkout configs"
          />
          <MetricCard
            label="Provisioned Rails"
            value={String(totalProvisioned)}
            icon={CreditCard}
            deltaLabel="Across all prop firms"
          />
          <MetricCard
            label="Live for Traders"
            value={String(totalLive)}
            tone="positive"
            icon={CheckCircle2}
            deltaLabel="Enabled by firm admins"
          />
          <MetricCard
            label="Pending Access Requests"
            value={String(pendingRequests.length)}
            tone={pendingRequests.length > 0 ? "warning" : "default"}
            icon={ShieldCheck}
            deltaLabel="Awaiting platform approval"
          />
        </div>

        {/* Pending Access Requests Queue */}
        {pendingRequests.length > 0 && (
          <Card className="border-amber-500/30">
            <CardHeader className="border-b bg-amber-50/40 px-4 py-3 dark:bg-amber-950/20">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Prop Firm Access Requests ({pendingRequests.length})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Approve requests to provision the requested payment rail for the firm.
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="divide-y p-0">
              {pendingRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {req.tenantName}
                      </span>
                      <StatusBadge tone="warning">{req.methodLabel}</StatusBadge>
                      <span className="text-xs text-muted-foreground">
                        Requested by {req.requestedBy} ·{" "}
                        {new Date(req.requestedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {req.justification}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setDecisionNote("");
                        setDecisionModal({ req, decision: "declined" });
                      }}
                    >
                      <XCircle className="mr-1.5 h-3.5 w-3.5" />
                      Decline
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setDecisionNote("");
                        setEnableImmediately(true);
                        setDecisionModal({ req, decision: "approved" });
                      }}
                    >
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Approve &amp; Provision
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Cross-Tenant Matrix */}
        <Card className="overflow-hidden">
          <CardHeader className="border-b bg-muted/30 px-4 py-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Cross-Tenant Checkout Matrix
                </h2>
                <p className="text-xs text-muted-foreground">
                  Select a prop firm below to inspect or modify its checkout payment methods.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-xs text-muted-foreground">
                  Selected Firm:
                </Label>
                <Select
                  value={selectedTenant?.id ?? ""}
                  onValueChange={setSelectedTenantId}
                >
                  <SelectTrigger className="h-8 w-[220px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {tenants.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/20 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Prop Firm</th>
                  <th className="px-4 py-2.5">Provisioned</th>
                  <th className="px-4 py-2.5">Firm Live</th>
                  <th className="px-4 py-2.5">Method Coverage</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {crossTenantSummary.map((row) => {
                  const isSelected = row.tenant.id === selectedTenant?.id;
                  return (
                    <tr
                      key={row.tenant.id}
                      className={
                        isSelected
                          ? "bg-primary/5"
                          : "transition-colors hover:bg-muted/20"
                      }
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-foreground">
                          {row.tenant.name}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {row.tenant.id} · {row.tenant.currency}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums font-medium">
                        {row.provisioned} / {row.configs.length}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums font-medium">
                        {row.firmActive} active
                        {row.locked > 0 && (
                          <span className="ml-1.5 text-amber-600">
                            ({row.locked} locked)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {row.configs.map((c) => {
                            const tone = !c.platformProvisioned
                              ? "muted"
                              : c.firmEnabledForTraders
                                ? "success"
                                : "warning";
                            return (
                              <StatusBadge
                                key={c.methodId}
                                tone={tone}
                                className="px-1.5 py-0 text-[10px]"
                              >
                                {METHOD_SHORT_CODE[c.methodId]}
                                {c.platformLocked ? " · Locked" : ""}
                              </StatusBadge>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          size="sm"
                          variant={isSelected ? "default" : "outline"}
                          className="h-7 text-xs"
                          onClick={() => setSelectedTenantId(row.tenant.id)}
                        >
                          {isSelected ? "Configuring" : "Configure"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Active Tenant Workspace */}
        {selectedTenant && (
          <TenantCheckoutMethodsWorkspace
            tenantId={selectedTenant.id}
            tenantName={selectedTenant.name}
            onOpenTenantDetail={() =>
              navigate("tenant-detail", {
                id: selectedTenant.id,
                tab: "checkout-methods",
              })
            }
          />
        )}
      </PageContent>

      {/* Approve / Decline Access Request Dialog */}
      <Dialog
        open={!!decisionModal}
        onOpenChange={(open) => !open && setDecisionModal(null)}
      >
        <DialogContent className="sm:max-w-md">
          {decisionModal && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {decisionModal.decision === "approved"
                    ? `Approve ${decisionModal.req.methodLabel}`
                    : `Decline ${decisionModal.req.methodLabel}`}
                </DialogTitle>
                <DialogDescription>
                  {decisionModal.req.tenantName} requested{" "}
                  {decisionModal.req.methodLabel}.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                {decisionModal.decision === "approved" && (
                  <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                    <div>
                      <p className="text-xs font-medium">
                        Enable on Trader Checkout Immediately
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        If off, the method is provisioned and the firm enables it manually.
                      </p>
                    </div>
                    <Switch
                      checked={enableImmediately}
                      onCheckedChange={setEnableImmediately}
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label className="text-xs">Decision Note (Optional)</Label>
                  <Textarea
                    rows={3}
                    placeholder={
                      decisionModal.decision === "approved"
                        ? "e.g., Provisioned under EU tier pricing."
                        : "e.g., Additional KYB addendum required before activation."
                    }
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setDecisionModal(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant={
                    decisionModal.decision === "declined"
                      ? "destructive"
                      : "default"
                  }
                  onClick={handleConfirmDecision}
                >
                  {decisionModal.decision === "approved"
                    ? "Approve & Provision"
                    : "Decline Request"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
