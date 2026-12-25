"use client";

/**
 * Checkout Payment Methods — Terra Operations Control Plane.
 *
 * Allows Platform Admin to:
 *   - Provision or de-provision checkout payment rails per prop firm (tenant)
 *   - Assign PSP processor, live/sandbox environment, fee %, fixed fee,
 *     USD min/max limits, supported currencies, KYC gate, and lock overrides
 *   - Apply regional/compliance presets (with confirmation)
 *   - Review and approve or decline prop firm payment method access requests
 *   - Search, filter, and export cross-tenant checkout coverage to CSV
 */

import { useEffect, useMemo, useState } from "react";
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
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  useCheckoutAccessRequests,
  useCheckoutMethodsVersion,
  useTenantCheckoutMethods,
} from "@/lib/platform/checkout-methods-hook";
import { Page, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { EmptyState } from "@/components/platform/guards";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Lock,
  LockOpen,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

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
  return CHECKOUT_METHOD_CATALOG.find((c) => c.id === methodId) ?? null;
}

function formatUtcDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toISOString().slice(0, 10);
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
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnlyRole && can("platform.tenants.manage", user);

  const methods = useTenantCheckoutMethods(tenantId);

  const [selectedPreset, setSelectedPreset] = useState<string>("global-standard");
  const [editingMethod, setEditingMethod] = useState<TenantCheckoutMethodConfig | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [provisionFilter, setProvisionFilter] = useState<"all" | "provisioned" | "blocked" | "locked">("all");
  const [envFilter, setEnvFilter] = useState<"all" | "live" | "sandbox">("all");
  const [confirmDisableRail, setConfirmDisableRail] = useState<TenantCheckoutMethodConfig | null>(null);
  const [confirmPresetOpen, setConfirmPresetOpen] = useState(false);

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

  const filteredMethods = useMemo(() => {
    const q = search.trim().toLowerCase();
    return methods.filter((cfg) => {
      const cat = catalogFor(cfg.methodId);
      if (provisionFilter === "provisioned" && !cfg.platformProvisioned) return false;
      if (provisionFilter === "blocked" && cfg.platformProvisioned) return false;
      if (provisionFilter === "locked" && !cfg.platformLocked) return false;
      if (envFilter !== "all" && cfg.environment !== envFilter) return false;
      if (!q) return true;
      const hay = `${cat?.defaultLabel ?? cfg.methodId} ${cat?.categoryLabel ?? ""} ${cfg.processorName} ${cfg.supportedCurrencies.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [methods, search, provisionFilter, envFilter]);

  const hasFilters = Boolean(search.trim()) || provisionFilter !== "all" || envFilter !== "all";

  const commitProvisionToggle = (
    cfg: TenantCheckoutMethodConfig,
    nextProvisioned: boolean,
  ) => {
    if (!canManage) return;
    const label = catalogFor(cfg.methodId)?.defaultLabel ?? cfg.methodId;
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
        ? `Provisioned ${label} for ${tenantName} (${cfg.processorName}).`
        : `De-provisioned ${label} for ${tenantName}; trader checkout toggle cleared.`,
    });
    toast({
      title: nextProvisioned ? `${label} provisioned` : `${label} de-provisioned`,
      description: nextProvisioned
        ? `${tenantName} can now enable this method for traders.`
        : `Removed from ${tenantName}'s checkout and disabled for traders.`,
    });
  };

  const handleProvisionToggle = (
    cfg: TenantCheckoutMethodConfig,
    nextProvisioned: boolean,
  ) => {
    if (!canManage) return;
    // Confirm before de-provisioning a rail that is currently live for traders
    if (!nextProvisioned && cfg.platformProvisioned && cfg.firmEnabledForTraders) {
      setConfirmDisableRail(cfg);
      return;
    }
    commitProvisionToggle(cfg, nextProvisioned);
  };

  const handleLockToggle = (cfg: TenantCheckoutMethodConfig, locked: boolean) => {
    if (!canManage) return;
    const label = catalogFor(cfg.methodId)?.defaultLabel ?? cfg.methodId;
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
        ? `Locked ${label} on ${tenantName}: ${reason}`
        : `Unlocked ${label} on ${tenantName}; firm controls restored.`,
    });
    toast({
      title: locked ? `${label} locked` : `${label} unlocked`,
      description: locked
        ? `${tenantName} cannot override this payment method while locked.`
        : `${tenantName} can toggle this method if provisioned.`,
    });
  };

  const handleApplyPreset = () => {
    if (!canManage) return;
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
    setConfirmPresetOpen(false);
  };

  const handleSaveEdit = () => {
    if (!editingMethod || !canManage) return;
    const cat = catalogFor(editingMethod.methodId);
    if (!cat) {
      toast({
        title: "Unknown payment method",
        description: `No catalog entry found for ${editingMethod.methodId}.`,
        variant: "destructive",
      });
      return;
    }

    // Numeric bounds validation
    if (
      !Number.isFinite(editingMethod.platformFeePct) ||
      editingMethod.platformFeePct < 0 ||
      editingMethod.platformFeePct > 100
    ) {
      setEditError("Platform fee (%) must be between 0 and 100.");
      toast({
        title: "Invalid platform fee",
        description: "Platform fee (%) must be between 0 and 100.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(editingMethod.fixedFeeUsd) || editingMethod.fixedFeeUsd < 0) {
      setEditError("Fixed fee (USD) cannot be negative.");
      toast({
        title: "Invalid fixed fee",
        description: "Fixed fee (USD) must be 0 or greater.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(editingMethod.minAmountUsd) || editingMethod.minAmountUsd < 0) {
      setEditError("Minimum order amount (USD) cannot be negative.");
      toast({
        title: "Invalid minimum amount",
        description: "Minimum order amount (USD) must be 0 or greater.",
        variant: "destructive",
      });
      return;
    }
    if (
      !Number.isFinite(editingMethod.maxAmountUsd) ||
      editingMethod.maxAmountUsd < editingMethod.minAmountUsd
    ) {
      setEditError("Maximum order amount must be greater than or equal to the minimum.");
      toast({
        title: "Invalid order bounds",
        description: "minAmountUsd must be less than or equal to maxAmountUsd.",
        variant: "destructive",
      });
      return;
    }

    setEditError(null);
    const proc =
      cat.processors.find((p) => p.id === editingMethod.processorId) ?? cat.processors[0];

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

  const handleExportWorkspaceCsv = () => {
    exportToCsv(
      filteredMethods,
      [
        { key: "tenantId", header: "Tenant ID", value: () => tenantId },
        { key: "method", header: "Method", value: (m) => catalogFor(m.methodId)?.defaultLabel ?? m.methodId },
        { key: "processor", header: "Processor", value: (m) => m.processorName },
        { key: "environment", header: "Environment", value: (m) => m.environment },
        { key: "feePct", header: "Fee %", value: (m) => m.platformFeePct.toFixed(2) },
        { key: "fixedFeeUsd", header: "Fixed Fee USD", value: (m) => m.fixedFeeUsd.toFixed(2) },
        { key: "minUsd", header: "Min USD", value: (m) => m.minAmountUsd },
        { key: "maxUsd", header: "Max USD", value: (m) => m.maxAmountUsd },
        { key: "currencies", header: "Currencies", value: (m) => m.supportedCurrencies.join(" ") },
        { key: "provisioned", header: "Provisioned", value: (m) => (m.platformProvisioned ? "Yes" : "No") },
        { key: "locked", header: "Locked", value: (m) => (m.platformLocked ? "Yes" : "No") },
        { key: "firmLive", header: "Live for Traders", value: (m) => (m.firmEnabledForTraders ? "Yes" : "No") },
      ],
      `${tenantId}-checkout-methods.csv`,
    );
  };

  const activeCatalog = editingMethod ? catalogFor(editingMethod.methodId) : null;
  const selectedPresetObj = CHECKOUT_METHOD_PRESETS.find((p) => p.id === selectedPreset);

  return (
    <div className="space-y-4">
      {/* Header & Preset Controls */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="h-4 w-4 text-muted-foreground" />
              <span className="font-serif text-base font-semibold text-foreground">
                {tenantName}
              </span>
              <Badge variant="outline" className="font-mono text-[11px]">
                {tenantId}
              </Badge>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
              {onOpenTenantDetail && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={onOpenTenantDetail}
                >
                  Open Tenant Detail <ExternalLink className="ms-1 h-3 w-3" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Provision payment rails for this prop firm. Provisioned methods appear in the firm&apos;s admin console where they can enable or disable each option for traders unless locked by platform policy.
            </p>
          </div>

          {canManage ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Select value={selectedPreset} onValueChange={setSelectedPreset}>
                <SelectTrigger className="h-9 w-[220px] text-xs" aria-label="Choose checkout stack preset">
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
              <Button size="sm" variant="outline" onClick={() => setConfirmPresetOpen(true)}>
                <SlidersHorizontal className="me-1.5 h-3.5 w-3.5" />
                Apply Preset
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Summary Bar */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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

      {/* Rail Governance Table (Shadcn Table) */}
      <Card className="overflow-hidden">
        <CardHeader className="space-y-3 border-b bg-muted/30 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-serif text-sm font-semibold text-foreground">
                Checkout Payment Rails &amp; Governance
              </h3>
              <p className="text-xs text-muted-foreground">
                Control provisioning, processor assignment, limits, and lock policy per method.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!compact && (
                <span className="hidden text-xs text-muted-foreground xl:inline">
                  Changes sync immediately with Prop Firm Admin
                </span>
              )}
              <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={handleExportWorkspaceCsv}>
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search rail, processor, or currency…"
                className="h-8 ps-8 pe-8 text-xs"
                aria-label="Search payment rails"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear rail search"
                  className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <Select
              value={provisionFilter}
              onValueChange={(v) => setProvisionFilter(v as typeof provisionFilter)}
            >
              <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by rail status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Rail States</SelectItem>
                <SelectItem value="provisioned">Provisioned</SelectItem>
                <SelectItem value="blocked">Blocked</SelectItem>
                <SelectItem value="locked">Policy Locked</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={envFilter}
              onValueChange={(v) => setEnvFilter(v as typeof envFilter)}
            >
              <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by environment">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Envs</SelectItem>
                <SelectItem value="live">Live</SelectItem>
                <SelectItem value="sandbox">Sandbox</SelectItem>
              </SelectContent>
            </Select>
            {hasFilters ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 gap-1 text-xs"
                onClick={() => {
                  setSearch("");
                  setProvisionFilter("all");
                  setEnvFilter("all");
                }}
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/20 hover:bg-muted/20">
                <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Payment Method</TableHead>
                <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Processor &amp; Env</TableHead>
                <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Fee &amp; USD Bounds</TableHead>
                <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Currencies</TableHead>
                <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Platform Provisioned</TableHead>
                <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Policy Lock</TableHead>
                <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Prop Firm Status</TableHead>
                <TableHead className="px-4 text-end text-[11px] font-semibold uppercase tracking-wide">Configure</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredMethods.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="p-0">
                    <EmptyState
                      title="No payment rails match filters"
                      description="Clear your search or status filters to view all payment methods."
                      action={
                        hasFilters ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSearch("");
                              setProvisionFilter("all");
                              setEnvFilter("all");
                            }}
                          >
                            Reset filters
                          </Button>
                        ) : undefined
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : (
                filteredMethods.map((cfg) => {
                  const cat = catalogFor(cfg.methodId);
                  const methodLabel = cat?.defaultLabel ?? cfg.methodId;
                  return (
                    <TableRow key={cfg.methodId} className="transition-colors hover:bg-muted/20">
                      <TableCell className="px-2.5 py-2.5 align-top">
                        <div className="text-xs font-medium text-foreground">{methodLabel}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {cat ? `${cat.categoryLabel} · ${cat.settlementWindow}` : cfg.methodId}
                        </div>
                        {cfg.kycRequiredBeforeCheckout && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            <ShieldCheck className="h-3 w-3" />
                            KYC gate enforced
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="px-2 py-2.5 align-top">
                        <div className="text-xs font-medium text-foreground">{cfg.processorName}</div>
                        <div className="mt-1">
                          <StatusBadge tone={cfg.environment === "live" ? "success" : "warning"}>
                            {cfg.environment === "live" ? "Live" : "Sandbox"}
                          </StatusBadge>
                        </div>
                      </TableCell>

                      <TableCell className="px-2 py-2.5 align-top text-xs tabular-nums whitespace-nowrap">
                        <div className="font-medium text-foreground">
                          {cfg.platformFeePct.toFixed(2)}%
                          {cfg.fixedFeeUsd > 0 ? ` + $${cfg.fixedFeeUsd.toFixed(2)}` : ""}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          ${cfg.minAmountUsd.toLocaleString("en-US")} – $
                          {cfg.maxAmountUsd.toLocaleString("en-US")}
                        </div>
                      </TableCell>

                      <TableCell className="max-w-[110px] px-2 py-2.5 align-top">
                        <div className="flex flex-wrap gap-1">
                          {cfg.supportedCurrencies.map((c) => (
                            <Badge key={c} variant="outline" className="px-1 py-0 font-mono text-[10px]">
                              {c}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>

                      <TableCell className="px-2 py-2.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <Switch
                            disabled={!canManage}
                            aria-label={`Provision ${methodLabel} for ${tenantName}`}
                            checked={cfg.platformProvisioned}
                            onCheckedChange={(v) => handleProvisionToggle(cfg, v)}
                          />
                          <span className="text-[11px] text-muted-foreground">
                            {cfg.platformProvisioned ? "On" : "Off"}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="px-2 py-2.5 align-top">
                        <Button
                          size="sm"
                          disabled={!canManage}
                          variant={cfg.platformLocked ? "secondary" : "ghost"}
                          className="h-7 px-2 text-xs"
                          onClick={() => handleLockToggle(cfg, !cfg.platformLocked)}
                        >
                          {cfg.platformLocked ? (
                            <>
                              <Lock className="me-1 h-3 w-3 text-amber-600 dark:text-amber-400" />
                              Locked
                            </>
                          ) : (
                            <>
                              <LockOpen className="me-1 h-3 w-3 text-muted-foreground" />
                              Unlocked
                            </>
                          )}
                        </Button>
                        {cfg.platformLocked && cfg.lockReason && (
                          <p className="mt-1 max-w-[180px] text-[11px] text-muted-foreground">
                            {cfg.lockReason}
                          </p>
                        )}
                      </TableCell>

                      <TableCell className="px-4 py-3 align-top">
                        {!cfg.platformProvisioned ? (
                          <StatusBadge tone="muted">Not Provisioned</StatusBadge>
                        ) : cfg.firmEnabledForTraders ? (
                          <div className="space-y-1">
                            <StatusBadge tone="success">Live for Traders</StatusBadge>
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
                      </TableCell>

                      <TableCell className="px-4 py-3 text-end align-top">
                        {canManage ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            aria-label={`Configure ${methodLabel} rail`}
                            onClick={() => {
                              setEditError(null);
                              setEditingMethod({
                                ...cfg,
                                supportedCurrencies: [...cfg.supportedCurrencies],
                              });
                            }}
                          >
                            <Settings2 className="me-1.5 h-3.5 w-3.5" />
                            Configure
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">View only</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Confirm disabling a live rail */}
      <AlertDialog
        open={confirmDisableRail !== null}
        onOpenChange={(open) => !open && setConfirmDisableRail(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>De-provision live payment rail?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-medium text-foreground">
                {confirmDisableRail
                  ? catalogFor(confirmDisableRail.methodId)?.defaultLabel ??
                    confirmDisableRail.methodId
                  : ""}
              </span>{" "}
              is currently live for traders on {tenantName}. De-provisioning removes it from checkout immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (confirmDisableRail) commitProvisionToggle(confirmDisableRail, false);
                setConfirmDisableRail(null);
              }}
            >
              De-provision rail
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm applying preset */}
      <AlertDialog open={confirmPresetOpen} onOpenChange={setConfirmPresetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apply checkout stack preset?</AlertDialogTitle>
            <AlertDialogDescription>
              Applying{" "}
              <span className="font-medium text-foreground">
                {selectedPresetObj?.label ?? selectedPreset}
              </span>{" "}
              will overwrite the current provisioning and policy defaults for {tenantName}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleApplyPreset}>Apply preset</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Rail & Limits Dialog */}
      <Dialog open={!!editingMethod} onOpenChange={(open) => !open && setEditingMethod(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {editingMethod && activeCatalog && (
            <>
              <DialogHeader>
                <DialogTitle className="font-serif">
                  Configure {activeCatalog.defaultLabel}
                </DialogTitle>
                <DialogDescription>
                  Set processor routing, fees, transaction limits, and policy locks for {tenantName}.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                {editError ? (
                  <div
                    role="alert"
                    className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                  >
                    {editError}
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">PSP Processor</Label>
                    <Select
                      value={editingMethod.processorId}
                      onValueChange={(procId) => {
                        const proc = activeCatalog.processors.find((p) => p.id === procId);
                        setEditingMethod({
                          ...editingMethod,
                          processorId: procId,
                          processorName: proc?.name ?? editingMethod.processorName,
                          platformFeePct: proc?.defaultFeePct ?? editingMethod.platformFeePct,
                          fixedFeeUsd: proc?.defaultFixedFeeUsd ?? editingMethod.fixedFeeUsd,
                        });
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {activeCatalog.processors.map((proc) => (
                          <SelectItem key={proc.id} value={proc.id}>
                            {proc.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Environment</Label>
                    <Select
                      value={editingMethod.environment}
                      onValueChange={(env: "live" | "sandbox") =>
                        setEditingMethod({ ...editingMethod, environment: env })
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
                    <Label className="text-xs">Platform Fee (0–100%)</Label>
                    <Input
                      type="number"
                      step="0.05"
                      min="0"
                      max="100"
                      value={editingMethod.platformFeePct}
                      onChange={(e) =>
                        setEditingMethod({
                          ...editingMethod,
                          platformFeePct: Number(e.target.value),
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
                          fixedFeeUsd: Number(e.target.value),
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
                          minAmountUsd: Number(e.target.value),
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
                          maxAmountUsd: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">Supported Currencies</Label>
                  <div className="flex flex-wrap gap-3 rounded-md border p-2.5">
                    {SUPPORTED_CHECKOUT_CURRENCIES.map((cur) => {
                      const checked = editingMethod.supportedCurrencies.includes(cur);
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
                                : editingMethod.supportedCurrencies.filter((c) => c !== cur);
                              setEditingMethod({
                                ...editingMethod,
                                supportedCurrencies: list.length > 0 ? list : [cur],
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
                      <p className="text-xs font-medium">Provisioned for {tenantName}</p>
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
                          firmEnabledForTraders: v ? editingMethod.firmEnabledForTraders : false,
                        })
                      }
                    />
                  </div>

                  {editingMethod.platformProvisioned && (
                    <div className="flex items-center justify-between gap-2 border-t pt-2">
                      <div>
                        <p className="text-xs font-medium">Enable for Traders Immediately</p>
                        <p className="text-[11px] text-muted-foreground">
                          Overrides initial firm toggle so traders see it right away.
                        </p>
                      </div>
                      <Switch
                        checked={editingMethod.firmEnabledForTraders}
                        onCheckedChange={(v) =>
                          setEditingMethod({ ...editingMethod, firmEnabledForTraders: v })
                        }
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 border-t pt-2">
                    <div>
                      <p className="text-xs font-medium">Require KYC Before Checkout</p>
                      <p className="text-[11px] text-muted-foreground">
                        Traders must complete identity check to use this rail.
                      </p>
                    </div>
                    <Switch
                      checked={editingMethod.kycRequiredBeforeCheckout}
                      onCheckedChange={(v) =>
                        setEditingMethod({ ...editingMethod, kycRequiredBeforeCheckout: v })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t pt-2">
                    <div>
                      <p className="text-xs font-medium">Lock Policy (Prevent Firm Override)</p>
                      <p className="text-[11px] text-muted-foreground">
                        Prevents prop firm admin from toggling this rail.
                      </p>
                    </div>
                    <Switch
                      checked={editingMethod.platformLocked}
                      onCheckedChange={(v) =>
                        setEditingMethod({ ...editingMethod, platformLocked: v })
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
                        setEditingMethod({ ...editingMethod, lockReason: e.target.value })
                      }
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs">Platform Notes (Visible to Prop Firm Admin)</Label>
                  <Textarea
                    rows={2}
                    placeholder="Optional compliance or onboarding instructions for the firm..."
                    value={editingMethod.platformNotes ?? ""}
                    onChange={(e) =>
                      setEditingMethod({ ...editingMethod, platformNotes: e.target.value })
                    }
                  />
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setEditingMethod(null)}>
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
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnlyRole && can("platform.tenants.manage", user);

  const rawTenants = useTenants();
  const tenants = useMemo(
    () => rawTenants.filter((t) => t.id !== "platform"),
    [rawTenants],
  );
  const requests = useCheckoutAccessRequests();
  const methodsVersion = useCheckoutMethodsVersion();

  const paramTenantId = router.params?.tenantId ?? router.params?.tenant;
  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    () => paramTenantId || tenants[0]?.id || "",
  );
  const [matrixSearch, setMatrixSearch] = useState("");
  const [matrixFilter, setMatrixFilter] = useState<"all" | "locked" | "live">("all");
  const [decisionModal, setDecisionModal] = useState<{
    req: CheckoutMethodAccessRequest;
    decision: "approved" | "declined";
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [enableImmediately, setEnableImmediately] = useState(true);

  useEffect(() => {
    if (paramTenantId && tenants.some((t) => t.id === paramTenantId)) {
      setSelectedTenantId(paramTenantId);
    } else if (!tenants.some((t) => t.id === selectedTenantId) && tenants[0]) {
      setSelectedTenantId(tenants[0].id);
    }
  }, [paramTenantId, tenants, selectedTenantId]);

  const selectedTenant =
    tenants.find((t) => t.id === selectedTenantId) ?? tenants[0] ?? null;

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === "pending" && r.tenantId !== "platform"),
    [requests],
  );

  const crossTenantSummary = useMemo(() => {
    void methodsVersion;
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
  }, [tenants, methodsVersion]);

  const filteredSummary = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    return crossTenantSummary.filter((row) => {
      if (matrixFilter === "locked" && row.locked === 0) return false;
      if (matrixFilter === "live" && row.firmActive === 0) return false;
      if (!q) return true;
      return `${row.tenant.name} ${row.tenant.id} ${row.tenant.currency}`
        .toLowerCase()
        .includes(q);
    });
  }, [crossTenantSummary, matrixSearch, matrixFilter]);

  const totalProvisioned = crossTenantSummary.reduce((sum, r) => sum + r.provisioned, 0);
  const totalLive = crossTenantSummary.reduce((sum, r) => sum + r.firmActive, 0);
  const hasMatrixFilters = Boolean(matrixSearch.trim()) || matrixFilter !== "all";

  const postureTone: "success" | "warning" =
    pendingRequests.length > 0 ? "warning" : "success";
  const postureLabel =
    pendingRequests.length > 0
      ? `${pendingRequests.length} access request${pendingRequests.length === 1 ? "" : "s"} pending`
      : "All checkout rails governed";

  const handleConfirmDecision = () => {
    if (!decisionModal || !canManage) return;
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

  const handleExportMatrixCsv = () => {
    exportToCsv(
      filteredSummary,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenant.id },
        { key: "tenantName", header: "Prop Firm", value: (r) => r.tenant.name },
        { key: "currency", header: "Currency", value: (r) => r.tenant.currency },
        { key: "provisioned", header: "Provisioned", value: (r) => r.provisioned },
        { key: "total", header: "Total Rails", value: (r) => r.configs.length },
        { key: "firmLive", header: "Firm Live", value: (r) => r.firmActive },
        { key: "locked", header: "Locked", value: (r) => r.locked },
      ],
      "checkout-methods-matrix.csv",
    );
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  postureTone === "success"
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    postureTone === "success"
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {postureLabel}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {tenants.length} prop firms
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Checkout Payment Methods
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Provision checkout payment rails per prop firm, enforce compliance locks, and review firm enablement requests.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportMatrixCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export Matrix
            </Button>
          </div>
        </header>

        {/* Top 4-col KPI Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              <div>
                <h2 className="font-serif text-sm font-semibold text-foreground">
                  Prop Firm Access Requests ({pendingRequests.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Approve requests to provision the requested payment rail for the firm.
                </p>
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
                        Requested by {req.requestedBy} · {formatUtcDate(req.requestedAt)} UTC
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{req.justification}</p>
                  </div>
                  {canManage ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDecisionNote("");
                          setDecisionModal({ req, decision: "declined" });
                        }}
                      >
                        <XCircle className="me-1.5 h-3.5 w-3.5" />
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
                        <CheckCircle2 className="me-1.5 h-3.5 w-3.5" />
                        Approve &amp; Provision
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">Read-only</span>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Cross-Tenant Matrix (Shadcn Table) */}
        <Card className="overflow-hidden">
          <CardHeader className="space-y-3 border-b bg-muted/30 px-4 py-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-serif text-sm font-semibold text-foreground">
                  Cross-Tenant Checkout Matrix
                </h2>
                <p className="text-xs text-muted-foreground">
                  Select a prop firm below to inspect or modify its checkout payment methods.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-xs text-muted-foreground">Selected Firm:</Label>
                <Select
                  value={selectedTenant?.id ?? ""}
                  onValueChange={setSelectedTenantId}
                >
                  <SelectTrigger className="h-8 w-[220px] text-xs" aria-label="Select prop firm">
                    <SelectValue placeholder="Choose firm" />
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
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                  placeholder="Search prop firms or currency…"
                  className="h-8 ps-8 pe-8 text-xs"
                  aria-label="Search prop firms"
                />
                {matrixSearch ? (
                  <button
                    type="button"
                    onClick={() => setMatrixSearch("")}
                    aria-label="Clear firm search"
                    className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <Select
                value={matrixFilter}
                onValueChange={(v) => setMatrixFilter(v as typeof matrixFilter)}
              >
                <SelectTrigger className="h-8 w-44 text-xs" aria-label="Filter firms">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Prop Firms</SelectItem>
                  <SelectItem value="live">Has Live Rails</SelectItem>
                  <SelectItem value="locked">Has Locked Rails</SelectItem>
                </SelectContent>
              </Select>
              {hasMatrixFilters ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1 text-xs"
                  onClick={() => {
                    setMatrixSearch("");
                    setMatrixFilter("all");
                  }}
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/20 hover:bg-muted/20">
                  <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Prop Firm</TableHead>
                  <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Provisioned</TableHead>
                  <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Firm Live</TableHead>
                  <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wide">Method Coverage</TableHead>
                  <TableHead className="px-4 text-end text-[11px] font-semibold uppercase tracking-wide">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {filteredSummary.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="p-0">
                      <EmptyState
                        title="No prop firms match filters"
                        description="Try clearing your search term or status filter."
                        action={
                          hasMatrixFilters ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setMatrixSearch("");
                                setMatrixFilter("all");
                              }}
                            >
                              Reset filters
                            </Button>
                          ) : undefined
                        }
                      />
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredSummary.map((row) => {
                    const isSelected = row.tenant.id === selectedTenant?.id;
                    return (
                      <TableRow
                        key={row.tenant.id}
                        className={isSelected ? "bg-primary/5 hover:bg-primary/10" : "hover:bg-muted/20"}
                      >
                        <TableCell className="px-4 py-2.5">
                          <div className="font-medium text-foreground">{row.tenant.name}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {row.tenant.id} · {row.tenant.currency}
                          </div>
                        </TableCell>
                        <TableCell className="px-4 py-2.5 font-medium tabular-nums">
                          {row.provisioned} / {row.configs.length}
                        </TableCell>
                        <TableCell className="px-4 py-2.5 font-medium tabular-nums">
                          {row.firmActive} active
                          {row.locked > 0 && (
                            <span className="ms-1.5 text-amber-600 dark:text-amber-400">
                              ({row.locked} locked)
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="px-4 py-2.5">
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
                                  className="px-1.5 py-0 text-[11px]"
                                >
                                  {METHOD_SHORT_CODE[c.methodId]}
                                  {c.platformLocked ? " · Locked" : ""}
                                </StatusBadge>
                              );
                            })}
                          </div>
                        </TableCell>
                        <TableCell className="px-4 py-2.5 text-end">
                          <Button
                            size="sm"
                            variant={isSelected ? "default" : "outline"}
                            className="h-7 text-xs"
                            onClick={() => setSelectedTenantId(row.tenant.id)}
                          >
                            {isSelected ? "Configuring" : "Configure"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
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
      <Dialog open={!!decisionModal} onOpenChange={(open) => !open && setDecisionModal(null)}>
        <DialogContent className="sm:max-w-md">
          {decisionModal && (
            <>
              <DialogHeader>
                <DialogTitle className="font-serif">
                  {decisionModal.decision === "approved"
                    ? `Approve ${decisionModal.req.methodLabel}`
                    : `Decline ${decisionModal.req.methodLabel}`}
                </DialogTitle>
                <DialogDescription>
                  {decisionModal.req.tenantName} requested {decisionModal.req.methodLabel}.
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
                    <Switch checked={enableImmediately} onCheckedChange={setEnableImmediately} />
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
                <Button variant="outline" onClick={() => setDecisionModal(null)}>
                  Cancel
                </Button>
                <Button
                  variant={decisionModal.decision === "declined" ? "destructive" : "default"}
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
