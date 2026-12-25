"use client";

/**
 * Tenant Contracts, Quotas & SLA Entitlements.
 *
 * Enterprise B2B governance console for prop-firm MSA terms, contracted
 * MRR/discounts, renewal tracking, tax/KYC/residency pins, and per-tenant
 * API/seat/storage SLA overrides. Persists directly to `tenant-store`.
 */

import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import { usePlans } from "@/lib/platform/plan-catalog-store";
import type { TenantContext } from "@/lib/platform/types";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  PLAN_BASE_PRICES,
  daysUntilRenewal,
  renewalStatus,
  effectiveEntitlements,
  summarizeTenantContracts,
  saveTenantCommercialTerms,
  type RenewalStatus,
} from "@/lib/platform/tenant-contracts";
import { TENANT_REGIONS, regionLabel } from "@/lib/platform/regions";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  DollarSign,
  CalendarClock,
  ShieldCheck,
  Sliders,
  Plus,
  Building2,
  Lock,
  RotateCcw,
  Sparkles,
} from "lucide-react";

const KYC_LABEL_MAP: Record<string, string> = {
  "int-006": "Persona",
  persona: "Persona",
  "int-007": "Sumsub",
  sumsub: "Sumsub",
  veriff: "Veriff",
  onfido: "Onfido",
  manual: "Manual review",
  none: "Unconfigured",
  "": "Unconfigured",
};

function normalizeKycValue(raw?: string): string {
  if (!raw) return "none";
  const key = raw.toLowerCase();
  if (key === "int-006") return "persona";
  if (key === "int-007") return "sumsub";
  if (key === "persona" || key === "sumsub" || key === "veriff" || key === "onfido" || key === "manual") {
    return key;
  }
  return "none";
}

function formatKycLabel(raw?: string): string {
  if (!raw) return "Unconfigured";
  return KYC_LABEL_MAP[raw.toLowerCase()] ?? raw;
}

function formatUtcDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const RENEWAL_META: Record<
  RenewalStatus,
  { label: string; tone: "success" | "warning" | "danger" | "muted" | "info" }
> = {
  healthy: { label: "Active", tone: "success" },
  upcoming: { label: "60d window", tone: "info" },
  expiring_soon: { label: "Expiring ≤30d", tone: "warning" },
  expired: { label: "Expired", tone: "danger" },
  unconfigured: { label: "Unconfigured", tone: "muted" },
};

export function TenantContractsPage() {
  const { router, navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canEditContracts =
    !isReadOnlyRole && can(["*", "platform.tenants.manage", "platform.billing.*"], user);
  const canCreateTenant =
    !isReadOnlyRole && can(["*", "platform.tenants.manage"], user);

  const tenants = useTenants();
  const plans = usePlans();
  const tenantFilterId = router.params.tenant || "";

  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const catalogPriceOf = useMemo(() => {
    const map: Record<string, number> = { ...PLAN_BASE_PRICES };
    for (const p of plans) {
      map[p.id] = p.priceMonthly;
    }
    return (planId: TenantContext["plan"]): number =>
      map[planId] ?? PLAN_BASE_PRICES[planId] ?? 0;
  }, [plans]);

  const { data: hydrated, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => true, { delayMs: 250 }),
    [],
  );

  const [planFilter, setPlanFilter] = useState<string>("all");
  const [renewalFilter, setRenewalFilter] = useState<string>("all");
  const [residencyFilter, setResidencyFilter] = useState<string>("all");

  const [editing, setEditing] = useState<TenantContext | null>(null);
  const [plan, setPlan] = useState<TenantContext["plan"]>("growth");
  const [billingCycle, setBillingCycle] =
    useState<NonNullable<TenantContext["billingCycle"]>>("monthly");
  const [priceOverride, setPriceOverride] = useState("");
  const [discountPct, setDiscountPct] = useState("");
  const [taxId, setTaxId] = useState("");
  const [startedAt, setStartedAt] = useState("");
  const [renewsAt, setRenewsAt] = useState("");
  const [contractTerm, setContractTerm] = useState("Annual");
  const [region, setRegion] = useState("unpinned");
  const [kycProvider, setKycProvider] = useState("persona");
  const [seats, setSeats] = useState("");
  const [rateTier, setRateTier] = useState("standard");
  const [supportTier, setSupportTier] = useState("standard");
  const [apiCallsPerDay, setApiCallsPerDay] = useState("");
  const [storageGb, setStorageGb] = useState("");
  const [eventsPerDay, setEventsPerDay] = useState("");
  const [pendingCommit, setPendingCommit] = useState<{
    tenant: TenantContext;
    terms: Parameters<typeof saveTenantCommercialTerms>[1];
    beforeState: Record<string, unknown>;
    afterState: Record<string, unknown>;
  } | null>(null);

  const roster = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const summary = useMemo(
    () => summarizeTenantContracts(tenants, nowMs ?? 0),
    [tenants, nowMs],
  );

  const effectiveMrrOf = (t: Pick<TenantContext, "plan" | "priceOverride" | "discountPct">): number => {
    const hasOverride =
      typeof t.priceOverride === "number" &&
      Number.isFinite(t.priceOverride) &&
      t.priceOverride > 0;
    const anchor = hasOverride ? (t.priceOverride as number) : catalogPriceOf(t.plan);
    const pct =
      typeof t.discountPct === "number" && Number.isFinite(t.discountPct)
        ? Math.max(0, Math.min(100, t.discountPct))
        : 0;
    return Math.round(anchor * (1 - pct / 100));
  };

  const liveContractedMrr = useMemo(
    () => roster.reduce((sum, t) => sum + effectiveMrrOf(t), 0),
    [roster, catalogPriceOf],
  );

  const rows = useMemo(() => {
    return roster.filter((t) => {
      if (tenantFilterId && t.id !== tenantFilterId) return false;
      if (planFilter !== "all" && t.plan !== planFilter) return false;
      if (residencyFilter === "pinned" && !t.region) return false;
      if (residencyFilter === "unpinned" && Boolean(t.region)) return false;
      if (renewalFilter !== "all") {
        const st = renewalStatus(t.contract?.renewsAt, nowMs ?? 0);
        if (renewalFilter === "attention") {
          if (st !== "expiring_soon" && st !== "expired") return false;
        } else if (st !== renewalFilter) {
          return false;
        }
      }
      return true;
    });
  }, [roster, tenantFilterId, planFilter, residencyFilter, renewalFilter, nowMs]);

  const hasActiveFilters =
    planFilter !== "all" || renewalFilter !== "all" || residencyFilter !== "all";

  const resetFilters = () => {
    setPlanFilter("all");
    setRenewalFilter("all");
    setResidencyFilter("all");
  };

  const openEditor = (t: TenantContext) => {
    if (!canEditContracts) return;
    const eff = effectiveEntitlements(t);
    setEditing(t);
    setPlan(t.plan);
    setBillingCycle(t.billingCycle ?? "monthly");
    setPriceOverride(t.priceOverride && t.priceOverride > 0 ? String(t.priceOverride) : "");
    setDiscountPct(t.discountPct && t.discountPct > 0 ? String(t.discountPct) : "");
    setTaxId(t.taxId ?? "");
    setStartedAt(t.contract?.startedAt?.slice(0, 10) ?? "");
    setRenewsAt(t.contract?.renewsAt?.slice(0, 10) ?? "");
    setContractTerm(t.contract?.term ?? "Annual");
    setRegion(t.region ?? "unpinned");
    setKycProvider(normalizeKycValue(t.kycProvider));
    setSeats(String(eff.seats));
    setRateTier(eff.rateTier);
    setSupportTier(eff.supportTier);
    setApiCallsPerDay(String(eff.apiCallsPerDay));
    setStorageGb(String(eff.storageGb));
    setEventsPerDay(String(eff.eventsPerDay));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;

    const parsedOverride = priceOverride.trim() ? Number(priceOverride) : 0;
    const parsedDiscount = discountPct.trim() ? Number(discountPct) : 0;
    const parsedSeats = Number(seats);
    const parsedApi = Number(apiCallsPerDay);
    const parsedStorage = Number(storageGb);
    const parsedEvents = Number(eventsPerDay);

    if (
      (priceOverride.trim() && (!Number.isFinite(parsedOverride) || parsedOverride < 0)) ||
      (discountPct.trim() &&
        (!Number.isFinite(parsedDiscount) || parsedDiscount < 0 || parsedDiscount > 100))
    ) {
      toast({
        title: "Invalid commercial pricing",
        description: "Price override must be ≥ 0 and discount must be 0–100%.",
        variant: "destructive",
      });
      return;
    }

    if (startedAt && renewsAt && new Date(renewsAt).getTime() < new Date(startedAt).getTime()) {
      toast({
        title: "Invalid contract dates",
        description: "Renewal date must be on or after the contract start date.",
        variant: "destructive",
      });
      return;
    }

    if (
      !Number.isFinite(parsedSeats) ||
      parsedSeats <= 0 ||
      !Number.isFinite(parsedApi) ||
      parsedApi <= 0 ||
      !Number.isFinite(parsedStorage) ||
      parsedStorage <= 0 ||
      !Number.isFinite(parsedEvents) ||
      parsedEvents <= 0
    ) {
      toast({
        title: "Invalid quota limits",
        description: "Seats, API calls/day, storage GB, and events/day must be positive numbers.",
        variant: "destructive",
      });
      return;
    }

    const nextTerms: Parameters<typeof saveTenantCommercialTerms>[1] = {
      plan,
      billingCycle,
      priceOverride: parsedOverride,
      discountPct: parsedDiscount,
      taxId,
      region: region === "unpinned" ? "" : region,
      kycProvider: kycProvider === "none" ? "" : kycProvider,
      contract:
        startedAt || renewsAt || contractTerm.trim()
          ? {
              startedAt: startedAt || undefined,
              renewsAt: renewsAt || undefined,
              term: contractTerm.trim() || undefined,
            }
          : undefined,
      entitlements: {
        seats: Math.round(parsedSeats),
        rateTier,
        supportTier,
        quotas: {
          apiCallsPerDay: Math.round(parsedApi),
          storageGb: Math.round(parsedStorage),
          eventsPerDay: Math.round(parsedEvents),
        },
      },
    };

    const currentEff = effectiveEntitlements(editing);
    const beforeState: Record<string, unknown> = {
      plan: editing.plan,
      billingCycle: editing.billingCycle ?? "monthly",
      contractTerm: editing.contract?.term ?? "Monthly",
      priceOverrideUsd: editing.priceOverride ?? 0,
      discountPct: editing.discountPct ?? 0,
      effectiveMrrUsd: effectiveMrrOf(editing),
      region: editing.region ?? "unpinned",
      kycProvider: normalizeKycValue(editing.kycProvider),
      taxId: editing.taxId ?? "",
      renewsAt: editing.contract?.renewsAt?.slice(0, 10) ?? "",
      seats: currentEff.seats,
      rateTier: currentEff.rateTier,
      supportTier: currentEff.supportTier,
      apiCallsPerDay: currentEff.apiCallsPerDay,
      storageGb: currentEff.storageGb,
      eventsPerDay: currentEff.eventsPerDay,
    };

    const nextEffectiveMrr = effectiveMrrOf({
      plan,
      priceOverride: parsedOverride,
      discountPct: parsedDiscount,
    });
    const afterState: Record<string, unknown> = {
      plan,
      billingCycle,
      contractTerm: contractTerm.trim() || "Monthly",
      priceOverrideUsd: parsedOverride,
      discountPct: parsedDiscount,
      effectiveMrrUsd: nextEffectiveMrr,
      region,
      kycProvider,
      taxId,
      renewsAt,
      seats: Math.round(parsedSeats),
      rateTier,
      supportTier,
      apiCallsPerDay: Math.round(parsedApi),
      storageGb: Math.round(parsedStorage),
      eventsPerDay: Math.round(parsedEvents),
    };

    setPendingCommit({
      tenant: editing,
      terms: nextTerms,
      beforeState,
      afterState,
    });
    setEditing(null);
  };

  const columns: Column<TenantContext>[] = [
    {
      key: "name",
      header: "Tenant",
      sortValue: (t) => t.name,
      cell: (t) => (
        <div className="min-w-[140px]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate("tenant-detail", { id: t.id });
            }}
            className="font-medium text-foreground underline-offset-2 hover:underline text-start"
          >
            {t.name}
          </button>
          <div className="text-[11px] text-muted-foreground">
            {t.owner || "Unassigned owner"} · {t.currency}
          </div>
        </div>
      ),
    },
    {
      key: "plan",
      header: "Plan & Term",
      sortValue: (t) => t.plan,
      cell: (t) => (
        <div className="space-y-0.5 whitespace-nowrap">
          <span className="text-xs font-medium capitalize">{t.plan}</span>
          <div className="text-[11px] text-muted-foreground capitalize">
            {t.contract?.term || "Monthly"} · {t.billingCycle ?? "monthly"}
          </div>
        </div>
      ),
    },
    {
      key: "mrr",
      header: "Contracted MRR",
      numeric: true,
      sortValue: (t) => effectiveMrrOf(t),
      cell: (t) => {
        const mrr = effectiveMrrOf(t);
        const hasCustom = Boolean(t.priceOverride && t.priceOverride > 0);
        return (
          <div className="text-end whitespace-nowrap">
            <span className="font-mono font-semibold tabular-nums">
              {formatCurrency(mrr)}
            </span>
            <div className="text-[11px] text-muted-foreground tabular-nums">
              {hasCustom
                ? `Override${t.discountPct ? ` · −${t.discountPct}%` : ""}`
                : `Catalog $${catalogPriceOf(t.plan).toLocaleString()}`}
            </div>
          </div>
        );
      },
    },
    {
      key: "renewal",
      header: "Renewal",
      sortValue: (t) => (t.contract?.renewsAt ? new Date(t.contract.renewsAt).getTime() : 0),
      cell: (t) => {
        const st = nowMs !== null ? renewalStatus(t.contract?.renewsAt, nowMs) : (t.contract?.renewsAt ? "healthy" : "unconfigured");
        const days = nowMs !== null ? daysUntilRenewal(t.contract?.renewsAt, nowMs) : null;
        const meta = RENEWAL_META[st];
        return (
          <div className="space-y-0.5 whitespace-nowrap">
            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
            <div className="text-[11px] text-muted-foreground tabular-nums">
              {t.contract?.renewsAt
                ? `${formatUtcDate(t.contract.renewsAt)}${
                    days !== null ? ` (${days >= 0 ? `${days}d left` : `${Math.abs(days)}d overdue`})` : ""
                  }`
                : "No renewal date"}
            </div>
          </div>
        );
      },
    },
    {
      key: "quotas",
      header: "Entitlements & SLA",
      sortValue: (t) => effectiveEntitlements(t).seats,
      cell: (t) => {
        const eff = effectiveEntitlements(t);
        return (
          <div className="space-y-0.5 whitespace-nowrap text-xs">
            <span className="font-mono tabular-nums">
              {eff.seats} seats · {Math.round(eff.apiCallsPerDay / 1000).toLocaleString()}k API/d
            </span>
            <div className="text-[11px] text-muted-foreground capitalize">
              {eff.storageGb} GB · {eff.supportTier.replace(/_/g, " ")} SLA
            </div>
          </div>
        );
      },
    },
    {
      key: "residency",
      header: "Residency & KYC",
      sortValue: (t) => t.region ?? "",
      cell: (t) => (
        <div className="space-y-0.5 whitespace-nowrap text-xs">
          <span className={t.region ? "text-foreground" : "text-amber-600 dark:text-amber-400"}>
            {t.region ? regionLabel(t.region) : "Unpinned"}
          </span>
          <div className="text-[11px] text-muted-foreground">
            KYC: {formatKycLabel(t.kycProvider)}
            {t.taxId ? ` · Tax ${t.taxId}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (t) => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          {canEditContracts ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs whitespace-nowrap shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                openEditor(t);
              }}
            >
              <Sliders className="h-3 w-3 me-1" /> Edit terms
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2.5 text-xs whitespace-nowrap shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                navigate("tenant-detail", { id: t.id });
              }}
            >
              Inspect
            </Button>
          )}
        </div>
      ),
    },
  ];

  const attentionCount = nowMs !== null ? summary.expiringSoonCount + summary.expiredCount : 0;

  return (
    <Page>
      <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                nowMs !== null && summary.expiredCount > 0
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  : attentionCount > 0 || summary.unpinnedResidencyCount > 0
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  nowMs !== null && summary.expiredCount > 0
                    ? "bg-rose-500"
                    : attentionCount > 0 || summary.unpinnedResidencyCount > 0
                      ? "bg-amber-500"
                      : "bg-emerald-500",
                )}
              />
              {nowMs !== null && summary.expiredCount > 0
                ? `${summary.expiredCount} expired contract${summary.expiredCount === 1 ? "" : "s"}`
                : attentionCount > 0
                  ? `${attentionCount} renewal${attentionCount === 1 ? "" : "s"} due ≤30d`
                  : "Contracts current"}
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {summary.totalTenants} governed firm{summary.totalTenants === 1 ? "" : "s"}
            </span>
            {!canEditContracts ? (
              <Badge variant="outline" className="gap-1 text-[10px]">
                <Lock className="h-3 w-3" /> Read-only
              </Badge>
            ) : null}
          </div>
          <div>
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
              Contracts, Quotas &amp; SLA Entitlements
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Govern master service agreements, custom pricing &amp; discounts, renewal dates, data residency pins, and tenant API/seat quotas.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          {tenantFilterId ? (
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs whitespace-nowrap shrink-0"
              onClick={() => navigate("tenant-contracts")}
            >
              Show all tenants
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate("ai-copilot")}
            className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
          </Button>
          {canCreateTenant ? (
            <Button
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap shrink-0"
              onClick={() => navigate("create-tenant")}
            >
              <Plus className="h-3.5 w-3.5" /> Provision firm
            </Button>
          ) : null}
        </div>
      </header>

      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading tenant contracts…"
        >
          <section
            aria-label="Contract and entitlement metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Contracted MRR</span>
                <DollarSign className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatCurrency(liveContractedMrr)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {summary.customPricedCount} custom MSA pricing
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                setRenewalFilter((prev) => (prev === "attention" ? "all" : "attention"))
              }
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                renewalFilter === "attention" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Renewals ≤30d / Expired</span>
                <CalendarClock
                  className={cn(
                    "h-4 w-4 shrink-0",
                    nowMs !== null && summary.expiredCount > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : attentionCount > 0
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {nowMs !== null ? attentionCount : "—"}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {summary.unconfiguredContractCount} without renewal date
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setResidencyFilter((prev) => (prev === "unpinned" ? "all" : "unpinned"))
              }
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                residencyFilter === "unpinned" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Unpinned Residency</span>
                <ShieldCheck
                  className={cn(
                    "h-4 w-4 shrink-0",
                    summary.unpinnedResidencyCount > 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {summary.unpinnedResidencyCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {summary.unpinnedResidencyCount > 0
                  ? "Requires region assignment"
                  : "All firms pinned"}
              </p>
            </button>

            <button
              type="button"
              onClick={resetFilters}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Governed Firms</span>
                <Building2 className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {summary.totalTenants}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Across all lifecycle stages</p>
            </button>
          </section>

          <DataTable
            columns={columns}
            data={rows}
            rowKey={(t) => t.id}
            searchPlaceholder="Search firm, owner, tax ID, KYC provider…"
            searchableText={(t) =>
              `${t.name} ${t.id} ${t.owner ?? ""} ${t.taxId ?? ""} ${t.kycProvider ?? ""} ${formatKycLabel(t.kycProvider)} ${t.region ?? ""}`
            }
            pageSize={10}
            onRowClick={(t) =>
              canEditContracts ? openEditor(t) : navigate("tenant-detail", { id: t.id })
            }
            exportCsv={{
              filename: "tenant-contracts-entitlements",
              headers: [
                "Tenant ID",
                "Tenant Name",
                "Plan",
                "Billing Cycle",
                "Contracted MRR USD",
                "Price Override USD",
                "Discount %",
                "Contract Started",
                "Renews At",
                "Contract Term",
                "Seats",
                "API Calls Per Day",
                "Storage GB",
                "Events Per Day",
                "Support Tier",
                "Residency Region",
                "KYC Provider",
                "Tax ID",
              ],
              toRow: (t) => {
                const eff = effectiveEntitlements(t);
                return [
                  t.id,
                  t.name,
                  t.plan,
                  t.billingCycle ?? "monthly",
                  String(effectiveMrrOf(t)),
                  String(t.priceOverride ?? 0),
                  String(t.discountPct ?? 0),
                  t.contract?.startedAt ?? "",
                  t.contract?.renewsAt ?? "",
                  t.contract?.term ?? "",
                  String(eff.seats),
                  String(eff.apiCallsPerDay),
                  String(eff.storageGb),
                  String(eff.eventsPerDay),
                  eff.supportTier,
                  t.region ?? "unpinned",
                  t.kycProvider ?? "",
                  t.taxId ?? "",
                ];
              },
            }}
            toolbar={
              <div className="flex flex-wrap items-center gap-2">
                <Select value={planFilter} onValueChange={setPlanFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by plan">
                    <SelectValue placeholder="All plans" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All plans</SelectItem>
                    {plans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={renewalFilter} onValueChange={setRenewalFilter}>
                  <SelectTrigger className="h-8 w-44 text-xs" aria-label="Filter by renewal status">
                    <SelectValue placeholder="Renewal status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All renewal states</SelectItem>
                    <SelectItem value="attention">Needs attention (≤30d / Expired)</SelectItem>
                    <SelectItem value="healthy">Active (&gt;60d)</SelectItem>
                    <SelectItem value="upcoming">60d window</SelectItem>
                    <SelectItem value="expiring_soon">Expiring ≤30d</SelectItem>
                    <SelectItem value="expired">Expired</SelectItem>
                    <SelectItem value="unconfigured">Unconfigured</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={residencyFilter} onValueChange={setResidencyFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by residency">
                    <SelectValue placeholder="Residency" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All residency</SelectItem>
                    <SelectItem value="pinned">Pinned</SelectItem>
                    <SelectItem value="unpinned">Unpinned</SelectItem>
                  </SelectContent>
                </Select>
                {hasActiveFilters ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 gap-1 px-2.5 text-xs"
                    onClick={resetFilters}
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </Button>
                ) : null}
              </div>
            }
            emptyTitle="No contracts match filters"
            emptyDescription="Clear filters or provision a new prop firm."
          />
        </PageAsyncBoundary>
      </PageContent>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Edit Commercial Terms &amp; Entitlements — {editing?.name}
            </DialogTitle>
            <DialogDescription>
              Updates persist across reloads and emit an audit entry for finance &amp; compliance review.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="contract-plan" className="text-xs">Plan tier</Label>
                <Select
                  value={plan}
                  onValueChange={(v) => setPlan(v as TenantContext["plan"])}
                >
                  <SelectTrigger id="contract-plan">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {plans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} (${p.priceMonthly.toLocaleString()}/mo)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contract-cycle" className="text-xs">Billing cycle</Label>
                <Select
                  value={billingCycle}
                  onValueChange={(v) =>
                    setBillingCycle(v as NonNullable<TenantContext["billingCycle"]>)
                  }
                >
                  <SelectTrigger id="contract-cycle">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="weekly">Weekly</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="quarterly">Quarterly</SelectItem>
                    <SelectItem value="annually">Annually</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contract-term" className="text-xs">MSA term</Label>
                <Input
                  id="contract-term"
                  value={contractTerm}
                  onChange={(e) => setContractTerm(e.target.value)}
                  placeholder="Annual / 24-month"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="contract-override" className="text-xs">
                  Monthly price override (USD)
                </Label>
                <Input
                  id="contract-override"
                  type="number"
                  min={0}
                  value={priceOverride}
                  onChange={(e) => setPriceOverride(e.target.value)}
                  placeholder={`0 = catalog ($${catalogPriceOf(plan).toLocaleString()})`}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contract-discount" className="text-xs">
                  MSA discount (%)
                </Label>
                <Input
                  id="contract-discount"
                  type="number"
                  min={0}
                  max={100}
                  value={discountPct}
                  onChange={(e) => setDiscountPct(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contract-taxid" className="text-xs">Tax / VAT ID</Label>
                <Input
                  id="contract-taxid"
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder="US-EIN / GB-VAT"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="contract-start" className="text-xs">Contract start date</Label>
                <Input
                  id="contract-start"
                  type="date"
                  value={startedAt}
                  onChange={(e) => setStartedAt(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contract-renew" className="text-xs">Renewal date</Label>
                <Input
                  id="contract-renew"
                  type="date"
                  value={renewsAt}
                  onChange={(e) => setRenewsAt(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="contract-region" className="text-xs">Data residency pin</Label>
                <Select value={region} onValueChange={setRegion}>
                  <SelectTrigger id="contract-region">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unpinned">Unpinned</SelectItem>
                    {TENANT_REGIONS.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.label} ({r.id})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contract-kyc" className="text-xs">KYC provider</Label>
                <Select value={kycProvider} onValueChange={setKycProvider}>
                  <SelectTrigger id="contract-kyc">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unconfigured</SelectItem>
                    <SelectItem value="manual">Manual review</SelectItem>
                    <SelectItem value="persona">Persona</SelectItem>
                    <SelectItem value="sumsub">Sumsub</SelectItem>
                    <SelectItem value="veriff">Veriff</SelectItem>
                    <SelectItem value="onfido">Onfido</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="contract-seats" className="text-xs">Admin seats</Label>
                <Input
                  id="contract-seats"
                  type="number"
                  min={1}
                  value={seats}
                  onChange={(e) => setSeats(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contract-rate" className="text-xs">API rate tier</Label>
                <Select value={rateTier} onValueChange={setRateTier}>
                  <SelectTrigger id="contract-rate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="standard">Standard</SelectItem>
                    <SelectItem value="priority">Priority</SelectItem>
                    <SelectItem value="dedicated">Dedicated</SelectItem>
                    <SelectItem value="custom">Custom</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contract-support" className="text-xs">SLA support tier</Label>
                <Select value={supportTier} onValueChange={setSupportTier}>
                  <SelectTrigger id="contract-support">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="standard">Standard</SelectItem>
                    <SelectItem value="priority">Priority</SelectItem>
                    <SelectItem value="dedicated">Dedicated</SelectItem>
                    <SelectItem value="enterprise_24x7">Enterprise 24x7</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="contract-api" className="text-xs">API calls / day</Label>
                <Input
                  id="contract-api"
                  type="number"
                  min={1}
                  value={apiCallsPerDay}
                  onChange={(e) => setApiCallsPerDay(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contract-storage" className="text-xs">Storage quota (GB)</Label>
                <Input
                  id="contract-storage"
                  type="number"
                  min={1}
                  value={storageGb}
                  onChange={(e) => setStorageGb(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contract-events" className="text-xs">Events / day</Label>
                <Input
                  id="contract-events"
                  type="number"
                  min={1}
                  value={eventsPerDay}
                  onChange={(e) => setEventsPerDay(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Save commercial terms</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <SensitiveActionDialog
        open={pendingCommit !== null}
        onOpenChange={(open) => {
          if (!open) setPendingCommit(null);
        }}
        actionKey="tenant.contract_terms_update"
        title={
          pendingCommit
            ? `Apply commercial & quota changes — ${pendingCommit.tenant.name}`
            : "Apply commercial changes"
        }
        consequence="Updates contracted pricing, discount percentages, SLA tier, and API/storage quotas immediately upon 2FA confirmation."
        blastRadius={
          pendingCommit
            ? [
                `Contracted MRR: ${formatCurrency(Number(pendingCommit.beforeState.effectiveMrrUsd))} → ${formatCurrency(Number(pendingCommit.afterState.effectiveMrrUsd))}`,
                `Plan tier: ${String(pendingCommit.beforeState.plan)} → ${String(pendingCommit.afterState.plan)} (${String(pendingCommit.afterState.supportTier).replace(/_/g, " ")} SLA)`,
                `Quotas: ${Number(pendingCommit.afterState.seats)} seats · ${Number(pendingCommit.afterState.apiCallsPerDay).toLocaleString()} API calls/day`,
              ]
            : undefined
        }
        tenantId={pendingCommit?.tenant.id}
        requireReason
        beforeState={pendingCommit?.beforeState}
        afterState={pendingCommit?.afterState}
        onExecute={(reason) => {
          const commit = pendingCommit;
          if (!commit) return;
          saveTenantCommercialTerms(
            commit.tenant,
            commit.terms,
            `${user.name}${reason ? ` (${reason})` : ""}`,
          );
          toast({
            title: "Contract & entitlements updated",
            description: `Saved commercial terms and SLA quotas for ${commit.tenant.name} (2FA verified & audited).`,
          });
          setPendingCommit(null);
        }}
      />
    </Page>
  );
}
