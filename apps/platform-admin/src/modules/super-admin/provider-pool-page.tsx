"use client";

/**
 * Provider Pool & BYOK Governance — Terra Operations Control Plane.
 *
 * Preserves the full 35-category BYOK Matrix, per-tenant exceptions, and Legacy
 * Shared Subaccounts pool:
 *  - QuotaRing & ReputationGauge use semantic theme tokens (no hardcoded hex).
 *  - CapacityDialog persists real master pool & per-allocation quotas to provider-pool-store.
 *  - Release from quarantine runs through SensitiveActionDialog (twoOperator) matching
 *    its 2-operator approval copy.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/platform/console-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  INTEGRATION_CATEGORIES,
  BYOK_PROVIDER_CATALOG,
  OPERATIONAL_PILLARS,
  TIER_ACCESS_LABELS,
  DEFAULT_BYOK_ENTITLEMENT_POLICY,
  readByokEntitlementPolicy,
  updateTierByokPolicy,
  setTenantByokOverride,
  removeTenantByokOverride,
  subscribeByokEntitlements,
  getByokEntitlementsVersion,
  type IntegrationCategoryId,
  type OperationalPillarId,
  type OwnershipPolicy,
  type RolloutWave,
  type SaasPlanTier,
  type TierAccessMode,
} from "@pfaas/platform-core";
import {
  useProviderPool,
  quarantineAllocation,
  releaseAllocation,
  reallocateAllocation,
  updateAllocationIpPool,
  updateProviderCapacity,
  updateAllocationQuota,
  addProvider,
  type Provider,
  type Allocation,
  type ProviderKind,
  type QuarantineReason,
} from "@/lib/platform/provider-pool-store";
import {
  Network,
  Plus,
  Settings2,
  Mail,
  MessageSquare,
  MessagesSquare,
  ShieldAlert,
  ArrowRightLeft,
  AlertTriangle,
  Activity,
  CheckCircle2,
  Layers,
  KeyRound,
  Trash2,
  UserCheck,
  Download,
  Sparkles,
  Lock,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Helpers (strictly semantic theme tokens — zero hardcoded hex)       */
/* ------------------------------------------------------------------ */

const kindMeta: Record<ProviderKind, { icon: React.ComponentType<{ className?: string }>; badge: string }> = {
  Email: { icon: Mail, badge: "SMTP" },
  SMS: { icon: MessageSquare, badge: "SMS" },
  WhatsApp: { icon: MessagesSquare, badge: "Cloud API" },
};

const quarantineReasons: QuarantineReason[] = ["complaint rate", "spam traps", "abuse report"];
const ipPools = ["shared-us-east", "shared-eu-west", "warmup-pool-2", "isolated-quarantine"];

const repStrokeClass = (score: number) =>
  score < 40
    ? "stroke-rose-600 dark:stroke-rose-400"
    : score < 70
      ? "stroke-amber-600 dark:stroke-amber-400"
      : "stroke-emerald-600 dark:stroke-emerald-400";

const repTextClass = (score: number) =>
  score < 40
    ? "text-rose-600 dark:text-rose-400"
    : score < 70
      ? "text-amber-600 dark:text-amber-400"
      : "text-emerald-600 dark:text-emerald-400";

const repLabel = (score: number) => (score < 40 ? "Poor" : score < 70 ? "Fair" : "Good");

function QuotaRing({ used, total, label }: { used: number; total: number; label: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  const r = 30;
  const circumference = 2 * Math.PI * r;
  const strokeClass =
    pct >= 90
      ? "stroke-rose-600 dark:stroke-rose-400"
      : pct >= 75
        ? "stroke-amber-600 dark:stroke-amber-400"
        : "stroke-emerald-600 dark:stroke-emerald-400";
  return (
    <svg viewBox="0 0 72 72" className="h-20 w-20 shrink-0" role="img" aria-label={label}>
      <circle cx="36" cy="36" r={r} fill="none" className="stroke-muted" strokeWidth="7" />
      <circle
        cx="36"
        cy="36"
        r={r}
        fill="none"
        className={strokeClass}
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - pct / 100)}
        transform="rotate(-90 36 36)"
      />
      <text
        x="36"
        y="40"
        textAnchor="middle"
        style={{ fontSize: 15, fontWeight: 700 }}
        className="fill-foreground tabular-nums"
      >
        {pct}%
      </text>
    </svg>
  );
}

function ReputationGauge({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, score));
  const r = 16;
  const arcLength = Math.PI * r;
  return (
    <div className="flex items-center gap-1.5">
      <svg
        viewBox="0 0 40 24"
        className="h-6 w-10 shrink-0"
        role="img"
        aria-label={`Reputation ${clamped} ${repLabel(clamped)}`}
      >
        <path
          d="M4 20 A 16 16 0 0 1 36 20"
          fill="none"
          className="stroke-muted"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M4 20 A 16 16 0 0 1 36 20"
          fill="none"
          className={repStrokeClass(clamped)}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={arcLength * (1 - clamped / 100)}
        />
      </svg>
      <span className={cn("text-xs font-bold tabular-nums", repTextClass(clamped))}>{clamped}</span>
      <span className="text-[10px] text-muted-foreground">{repLabel(clamped)}</span>
    </div>
  );
}

function QuotaBar({ used, assigned }: { used: number; assigned: number }) {
  const pct = assigned > 0 ? Math.min(100, Math.round((used / assigned) * 100)) : 0;
  const tone = pct >= 90 ? "bg-rose-500" : pct >= 75 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="w-full min-w-[120px]">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className={cn("font-semibold tabular-nums", pct >= 90 ? "text-rose-600 dark:text-rose-400" : "text-foreground")}>
          {pct}%
        </span>
        <span className="tabular-nums text-muted-foreground">
          {used.toLocaleString()} / {assigned.toLocaleString()}
        </span>
      </div>
      <div
        className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Subaccount quota consumed"
      >
        <div className={cn("h-full rounded-full transition-all", tone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Quarantine drawer                                                   */
/* ------------------------------------------------------------------ */

function QuarantineDrawer({
  allocation,
  provider,
  onClose,
  onConfirm,
  isReadOnly = false,
}: {
  allocation: Allocation;
  provider: Provider | undefined;
  onClose: () => void;
  onConfirm: (reason: QuarantineReason) => void;
  isReadOnly?: boolean;
}) {
  const [reason, setReason] = useState<QuarantineReason | "">("");
  const [typed, setTyped] = useState("");
  const phrase = allocation.tenant;
  const ok = !isReadOnly && typed.trim() === phrase && reason !== "";
  const isoSubaccount = `iso-${allocation.subaccount}`;

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent size="lg">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 font-serif">
            <ShieldAlert className="h-4 w-4 text-destructive" /> Quarantine {allocation.tenant}
          </SheetTitle>
          <SheetDescription>
            Re-routes only this tenant&apos;s traffic on {provider?.name ?? "the shared provider"} —
            every other tenant keeps its pool, IP and reputation.
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-5">
          {isReadOnly ? (
            <DrawerReadOnlyNotice message="Read-only mode active — tenant quarantine controls are disabled." />
          ) : null}
          <div>
            <Label className="text-xs">Reason</Label>
            <Select value={reason} disabled={isReadOnly} onValueChange={(v) => setReason(v as QuarantineReason)}>
              <SelectTrigger className="mt-1 w-full" aria-label="Quarantine reason">
                <SelectValue placeholder="Select a reason" />
              </SelectTrigger>
              <SelectContent>
                {quarantineReasons.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r === "complaint rate" ? "Complaint rate" : r === "spam traps" ? "Spam traps" : "Abuse report"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <section className="rounded-lg border border-amber-500/30 bg-amber-50/30 p-3 dark:bg-amber-950/10">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
              <Activity className="h-3.5 w-3.5" /> Isolated destination preview
            </h3>
            <div className="mt-2 space-y-1.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Isolated subaccount</span>
                <code className="rounded bg-background px-2 py-0.5 text-xs font-semibold">{isoSubaccount}</code>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Isolated IP pool</span>
                <code className="rounded bg-background px-2 py-0.5 text-xs font-semibold">quarantine-pool-1 · 198.51.100.77</code>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Current assignment</span>
                <code className="rounded bg-background px-2 py-0.5 text-xs">{allocation.subaccount} · {allocation.ipPool}</code>
              </div>
            </div>
          </section>

          <section>
            <h3 className="mb-1 text-sm font-semibold">Notification plan</h3>
            <p className="text-xs text-muted-foreground">
              The tenant is informed: a banner is pinned on their channel dashboard (M2.1, scoped to their tenant), their admin receives an email naming the reason and reversal path, and the action is written to the platform audit log.
            </p>
          </section>

          <section>
            <h3 className="mb-1 text-sm font-semibold">Reversal path</h3>
            <ol className="list-decimal space-y-1 ps-5 text-xs text-muted-foreground">
              <li>Operator files an incident with the offending evidence (complaint samples, spam-trap hits).</li>
              <li>Tenant remediates: suppression list sync + campaign pause confirmed.</li>
              <li>After 7 clean days on the isolated pool, an operator releases the tenant back to the shared pool — 2-operator approval in the Approval Center.</li>
            </ol>
          </section>

          <Separator />

          <div>
            <Label className="text-xs" htmlFor="quarantine-confirm">
              Type <span className="font-mono font-semibold">{phrase}</span> to confirm
            </Label>
            <Input
              id="quarantine-confirm"
              value={typed}
              disabled={isReadOnly}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={phrase}
              className="mt-1 font-mono"
              autoComplete="off"
            />
            {reason === "" ? (
              <p className="mt-1 text-xs text-muted-foreground">Select a reason to continue.</p>
            ) : null}
          </div>
        </SheetBody>
        <SheetFooter className="sm:justify-between">
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={!ok}
            onClick={() => reason && onConfirm(reason)}
          >
            <ShieldAlert className="me-1 h-4 w-4" /> Confirm quarantine
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function ProviderPoolPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "operator";

  const { providers, allocations } = useProviderPool();
  const [addOpen, setAddOpen] = useState(false);
  const [capacityOpen, setCapacityOpen] = useState(false);
  const [quarantineId, setQuarantineId] = useState<string | null>(null);
  const [reallocId, setReallocId] = useState<string | null>(null);
  const [releaseTarget, setReleaseTarget] = useState<Allocation | null>(null);
  const [inspectedProviderId, setInspectedProviderId] = useState<string | null>(null);

  const providerById = (id: string) => providers.find((p) => p.id === id);
  const quarantineTarget = allocations.find((a) => a.id === quarantineId) ?? null;
  const reallocTarget = allocations.find((a) => a.id === reallocId) ?? null;
  const inspectedProvider = inspectedProviderId ? providerById(inspectedProviderId) ?? null : null;

  const subaccountCount = (providerId: string) =>
    allocations.filter((a) => a.providerId === providerId).length;

  const quarantinedCount = allocations.filter((a) => a.status === "quarantined").length;

  const changeIpPool = (alloc: Allocation, pool: string) => {
    if (isReadOnly || pool === alloc.ipPool) return;
    updateAllocationIpPool(alloc.id, pool, actor);
    toast({
      title: "IP pool change scheduled",
      description: `${alloc.tenant} moved to ${pool} at the next send batch.`,
    });
  };

  const confirmQuarantine = (reason: QuarantineReason) => {
    if (isReadOnly) return;
    const target = quarantineTarget;
    if (!target) return;
    quarantineAllocation(target.tenant, reason, actor);
    setQuarantineId(null);
    toast({
      title: `${target.tenant} quarantined`,
      description: `Reason: ${reason}. Traffic re-routed to isolated quarantine pool.`,
    });
  };

  const submitReallocate = (targetProviderId: string, subaccountLabel: string) => {
    if (isReadOnly) return;
    const target = reallocTarget;
    if (!target) return;
    const destination = providerById(targetProviderId);
    if (!destination) return;
    const usedOnDestination = allocations
      .filter((a) => a.providerId === destination.id && a.id !== target.id)
      .reduce((s, a) => s + a.quotaUsed, 0);
    const free = destination.quotaTotal - usedOnDestination;

    if (free < target.quotaUsed) {
      setReallocId(null);
      toast({
        title: "Reallocation failed — rolled back",
        description: `${destination.name} has ${free.toLocaleString()} free capacity; ${target.quotaUsed.toLocaleString()} required. No change applied.`,
        variant: "destructive",
      });
      return;
    }

    const newLabel =
      subaccountLabel.trim() ||
      `${destination.id.slice(4)}-${target.tenant.toLowerCase().split(" ")[0]}`;
    reallocateAllocation(target.id, destination.id, newLabel, actor);
    setReallocId(null);
    toast({
      title: "Tenant reallocated",
      description: `${target.tenant} now sends from ${destination.name} / ${newLabel}. Takes effect at the next batch boundary.`,
    });
  };

  const handleAddProvider = (name: string, kind: ProviderKind) => {
    if (isReadOnly) return;
    addProvider(name, kind, actor);
    setAddOpen(false);
    toast({
      title: "Shared provider connected",
      description: `${name} (${kind}) added at the platform level — subaccounts can now be allocated.`,
    });
  };

  const columns: Column<Allocation>[] = [
    {
      key: "tenant",
      header: "Tenant",
      sortValue: (a) => a.tenant,
      cell: (a) => (
        <div className="flex flex-col gap-0.5">
          <span className="font-medium text-foreground">{a.tenant}</span>
          <div className="flex items-center gap-1">
            <Badge variant="secondary" className="text-[9px]">{a.plan}</Badge>
            {a.status === "quarantined" ? (
              <StatusBadge tone="danger">
                Quarantined{a.quarantineReason ? ` · ${a.quarantineReason}` : ""}
              </StatusBadge>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      key: "provider",
      header: "Provider",
      sortValue: (a) => providerById(a.providerId)?.name ?? "",
      cell: (a) => {
        const provider = providerById(a.providerId);
        const Icon = provider ? kindMeta[provider.kind].icon : Network;
        return (
          <span className="flex items-center gap-1.5 text-xs">
            <Icon className="h-3.5 w-3.5 text-muted-foreground" />
            {provider?.name ?? "Unknown provider"}
          </span>
        );
      },
    },
    {
      key: "subaccount",
      header: "Subaccount label",
      sortValue: (a) => a.subaccount,
      cell: (a) => <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">{a.subaccount}</code>,
    },
    {
      key: "quota",
      header: "Quota used / assigned",
      sortValue: (a) => (a.quotaAssigned > 0 ? a.quotaUsed / a.quotaAssigned : 0),
      cell: (a) => <QuotaBar used={a.quotaUsed} assigned={a.quotaAssigned} />,
    },
    {
      key: "ipPool",
      header: "IP pool",
      sortValue: (a) => a.ipPool,
      cell: (a) => (
        <Select
          value={a.ipPool}
          disabled={isReadOnly}
          onValueChange={(v) => changeIpPool(a, v)}
        >
          <SelectTrigger className="h-7 w-[140px] text-xs" aria-label={`IP pool for ${a.tenant}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ipPools.map((p) => (
              <SelectItem key={p} value={p} className="text-xs">{p}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    {
      key: "reputation",
      header: "Reputation",
      sortValue: (a) => a.reputation,
      cell: (a) => <ReputationGauge score={a.reputation} />,
    },
    {
      key: "costCenter",
      header: "Cost center",
      sortValue: (a) => a.costCenter,
      cell: (a) => <Badge variant="outline" className="text-[9px]">{a.costCenter}</Badge>,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (a) => (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[10px]"
            disabled={isReadOnly}
            aria-label={`Reallocate ${a.tenant}`}
            onClick={() => setReallocId(a.id)}
          >
            <ArrowRightLeft className="me-1 h-3 w-3" /> Reallocate
          </Button>
          {a.status === "quarantined" ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[10px]"
              disabled={isReadOnly}
              aria-label={`Release ${a.tenant} from quarantine`}
              onClick={() => setReleaseTarget(a)}
            >
              <CheckCircle2 className="me-1 h-3 w-3" /> Release
            </Button>
          ) : (
            <Button
              size="sm"
              variant="destructive"
              className="h-7 px-2 text-[10px]"
              disabled={isReadOnly}
              aria-label={`Quarantine ${a.tenant}`}
              onClick={() => setQuarantineId(a.id)}
            >
              <ShieldAlert className="me-1 h-3 w-3" /> Quarantine
            </Button>
          )}
        </div>
      ),
    },
  ];

  const tenants = useTenants();
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const byokVersion = useSyncExternalStore(
    subscribeByokEntitlements,
    getByokEntitlementsVersion,
    () => 0,
  );
  const byokPolicy = useMemo(() => {
    void byokVersion;
    return isHydrated ? readByokEntitlementPolicy() : DEFAULT_BYOK_ENTITLEMENT_POLICY;
  }, [isHydrated, byokVersion]);

  const [overrideDrawerOpen, setOverrideDrawerOpen] = useState(false);
  const [ovrTenantId, setOvrTenantId] = useState("alpha-capital");
  const [ovrCategory, setOvrCategory] = useState<IntegrationCategoryId>("payment_gateways_apms");
  const [ovrMode, setOvrMode] = useState<TierAccessMode>("pool_and_byok");
  const [ovrReason, setOvrReason] = useState("");
  const [matrixFilter, setMatrixFilter] = useState("");
  const [matrixPillar, setMatrixPillar] = useState<"all" | OperationalPillarId>("all");
  const [ownershipFilter, setOwnershipFilter] = useState<"all" | OwnershipPolicy>("all");
  const [waveFilter, setWaveFilter] = useState<"all" | "1" | "2" | "3">("all");

  const ownershipCounts = useMemo(() => {
    let pure = 0;
    let hybrid = 0;
    let brokered = 0;
    for (const c of INTEGRATION_CATEGORIES) {
      if (c.ownershipPolicy === "pure_byok") pure += 1;
      else if (c.ownershipPolicy === "hybrid_pool_or_byok") hybrid += 1;
      else brokered += 1;
    }
    return { all: INTEGRATION_CATEGORIES.length, pure, hybrid, brokered };
  }, []);

  const categoryWavesMap = useMemo(() => {
    const map = new Map<IntegrationCategoryId, Set<RolloutWave>>();
    for (const p of BYOK_PROVIDER_CATALOG) {
      let set = map.get(p.category);
      if (!set) {
        set = new Set<RolloutWave>();
        map.set(p.category, set);
      }
      set.add(p.wave);
    }
    return map;
  }, []);

  const filteredMatrixCategories = useMemo(() => {
    const pillarCatIds =
      matrixPillar === "all"
        ? null
        : new Set(
            OPERATIONAL_PILLARS.find((p) => p.id === matrixPillar)?.categories ?? [],
          );
    const waveNum = waveFilter === "all" ? null : (Number(waveFilter) as RolloutWave);
    const q = matrixFilter.trim().toLowerCase();
    return INTEGRATION_CATEGORIES.filter((c) => {
      if (pillarCatIds && !pillarCatIds.has(c.id)) return false;
      if (ownershipFilter !== "all" && c.ownershipPolicy !== ownershipFilter) return false;
      if (waveNum !== null && !categoryWavesMap.get(c.id)?.has(waveNum)) return false;
      if (!q) return true;
      return (
        c.label.toLowerCase().includes(q) ||
        c.shortLabel.toLowerCase().includes(q) ||
        c.ownershipPolicy.toLowerCase().includes(q)
      );
    });
  }, [matrixFilter, matrixPillar, ownershipFilter, waveFilter, categoryWavesMap]);

  const handleTierPolicyChange = (
    category: IntegrationCategoryId,
    tier: SaasPlanTier,
    nextMode: TierAccessMode,
  ) => {
    if (isReadOnly) return;
    updateTierByokPolicy(category, tier, nextMode);
    const catLabel = INTEGRATION_CATEGORIES.find((c) => c.id === category)?.label ?? category;
    recordAudit({
      actor,
      action: "Updated BYOK tier policy",
      target: `integration_connector:${category}`,
      severity: "info",
      detail: `${catLabel} (${tier}) set to ${TIER_ACCESS_LABELS[nextMode]} (broadcast via pfaas-integrations-sync)`,
    });
    toast({
      title: "BYOK Tier Policy Updated",
      description: `${catLabel} on ${tier.toUpperCase()} set to ${TIER_ACCESS_LABELS[nextMode]} and synced to Prop Admin.`,
    });
  };

  const handleSaveTenantOverride = () => {
    if (isReadOnly) return;
    if (!ovrReason.trim()) {
      toast({
        title: "Justification required",
        description: "Provide an audit reason for this per-tenant BYOK override.",
        variant: "destructive",
      });
      return;
    }
    const matchedTenant = tenants.find((t) => t.id === ovrTenantId || t.slug === ovrTenantId);
    const tenantName = matchedTenant?.name ?? (ovrTenantId === "alpha-capital" ? "Alpha Capital" : ovrTenantId);
    const rawTier = (matchedTenant?.plan ?? "growth").toLowerCase();
    const tenantTier: SaasPlanTier =
      rawTier === "starter" || rawTier === "enterprise" ? rawTier : "growth";
    setTenantByokOverride({
      tenantId: ovrTenantId,
      tenantName,
      tenantTier,
      category: ovrCategory,
      accessMode: ovrMode,
      reason: ovrReason.trim(),
      updatedBy: actor,
    });
    recordAudit({
      actor,
      action: "Updated BYOK tier policy",
      target: `integration_connector:${ovrTenantId}:${ovrCategory}`,
      severity: "warning",
      detail: `Per-tenant override for ${tenantName} (${ovrCategory}) set to ${TIER_ACCESS_LABELS[ovrMode]} · Reason: ${ovrReason.trim()}`,
    });
    toast({
      title: "Per-tenant override saved",
      description: `${tenantName} granted ${TIER_ACCESS_LABELS[ovrMode]} for ${ovrCategory}.`,
    });
    setOvrReason("");
    setOverrideDrawerOpen(false);
  };

  const handleDeleteOverride = (id: string, tenantName: string, category: string) => {
    if (isReadOnly) return;
    removeTenantByokOverride(id);
    recordAudit({
      actor,
      action: "Updated BYOK tier policy",
      target: `integration_connector:${category}`,
      severity: "info",
      detail: `Removed per-tenant BYOK override for ${tenantName} (${category})`,
    });
    toast({
      title: "Override revoked",
      description: `${tenantName} now inherits standard SaaS tier BYOK entitlements.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredMatrixCategories,
      [
        { key: "order", header: "Order", value: (c) => c.order },
        { key: "label", header: "Category", value: (c) => c.label },
        { key: "ownership", header: "Ownership Policy", value: (c) => c.ownershipPolicy },
        { key: "starter", header: "Starter", value: (c) => byokPolicy.tierMatrix[c.id]?.starter ?? "pool_only" },
        { key: "growth", header: "Growth", value: (c) => byokPolicy.tierMatrix[c.id]?.growth ?? "pool_only" },
        { key: "enterprise", header: "Enterprise", value: (c) => byokPolicy.tierMatrix[c.id]?.enterprise ?? "pool_only" },
      ],
      "provider-pool-byok-matrix.csv",
    );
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
                  quarantinedCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    quarantinedCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {quarantinedCount > 0
                  ? `${quarantinedCount} subaccount${quarantinedCount === 1 ? "" : "s"} quarantined`
                  : `${providers.length} shared pools healthy`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Provider Pool &amp; BYOK Governance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Govern {INTEGRATION_CATEGORIES.length}-category SaaS tier BYOK entitlements ({BYOK_PROVIDER_CATALOG.length} providers across {OPERATIONAL_PILLARS.length} pillars), per-tenant exceptions, and shared subaccount pools.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnly}
              onClick={() => setOverrideDrawerOpen(true)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <UserCheck className="h-3.5 w-3.5" /> Per-Tenant Override
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnly}
              onClick={() => setCapacityOpen(true)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Settings2 className="h-3.5 w-3.5" /> Capacity
            </Button>
            <Button
              size="sm"
              disabled={isReadOnly}
              onClick={() => setAddOpen(true)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Add Provider
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Provider pool summary metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">BYOK Categories</span>
              <Layers className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {INTEGRATION_CATEGORIES.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {BYOK_PROVIDER_CATALOG.length} canonical providers
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tenant Overrides</span>
              <UserCheck className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {byokPolicy.tenantOverrides.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Active per-firm exceptions</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Shared Pools</span>
              <Network className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {providers.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {allocations.length} subaccount allocations
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Quarantined</span>
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {quarantinedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Require 2-operator release</p>
          </div>
        </section>

        <PageAsyncBoundary
          loading={false}
          error={undefined}
          onRetry={() => undefined}
          hasData={true}
          loadingLabel="Loading provider pool…"
        >
          <div className="flex flex-col gap-3 rounded-lg border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-xs lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-0.5">
              <p className="font-semibold text-foreground">
                How External Integrations Work (3-Surface Architecture)
              </p>
              <p className="text-muted-foreground">
                <strong>1. Provider Pool &amp; BYOK Matrix (this page):</strong> set SaaS tier rules (Pure BYOK vs. Shared Pool).{" "}
                <strong>2. Integrations / Tenant Setup:</strong> configure keys for a specific tenant (e.g., SendGrid) or copy their setup link.{" "}
                <strong>3. Provider Registry:</strong> rotate Master Pooled keys &amp; trip circuit breakers.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate("integrations")}>
                Tenant Setup &amp; Fleet DLQ
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate("provider-registry")}>
                Master Pooled Vault
              </Button>
            </div>
          </div>

          <Tabs defaultValue="byok-matrix" className="space-y-4">
            <TabsList>
              <TabsTrigger value="byok-matrix" className="gap-1.5">
                <Layers className="h-3.5 w-3.5" />
                BYOK Governance Matrix ({INTEGRATION_CATEGORIES.length} Categories)
              </TabsTrigger>
              <TabsTrigger value="shared-pool" className="gap-1.5">
                <Network className="h-3.5 w-3.5" />
                Legacy Shared Subaccounts (Optional Pool · {providers.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="byok-matrix" className="mt-0 space-y-4">
              <Card>
                <CardHeader className="flex flex-col gap-3 pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2 font-serif text-base">
                        <KeyRound className="h-4 w-4 text-primary" />
                        <span>SaaS Tier BYOK Governance Matrix</span>
                      </CardTitle>
                      <CardDescription>
                        Control whether each of the {INTEGRATION_CATEGORIES.length} operational categories ({BYOK_PROVIDER_CATALOG.length} canonical providers) runs as Platform Pool Only, BYOK Allowed, Pool + BYOK Failover, or Disabled across SaaS tiers. Changes broadcast live via <code className="font-mono text-[11px]">pfaas-integrations-sync</code>.
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Input
                        value={matrixFilter}
                        onChange={(e) => setMatrixFilter(e.target.value)}
                        placeholder={`Filter ${INTEGRATION_CATEGORIES.length} categories…`}
                        className="h-8 w-48 text-xs"
                        aria-label="Filter BYOK governance categories"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        disabled={isReadOnly}
                        onClick={() => setOverrideDrawerOpen(true)}
                      >
                        <UserCheck className="me-1.5 h-3.5 w-3.5" />
                        Overrides ({byokPolicy.tenantOverrides.length})
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter governance matrix by operational pillar">
                    <Button
                      type="button"
                      size="sm"
                      variant={matrixPillar === "all" ? "default" : "outline"}
                      className="h-7 px-2.5 text-[11px]"
                      onClick={() => setMatrixPillar("all")}
                    >
                      All {OPERATIONAL_PILLARS.length} Pillars ({INTEGRATION_CATEGORIES.length})
                    </Button>
                    {OPERATIONAL_PILLARS.map((pillar) => (
                      <Button
                        key={pillar.id}
                        type="button"
                        size="sm"
                        variant={matrixPillar === pillar.id ? "default" : "outline"}
                        className="h-7 px-2.5 text-[11px]"
                        onClick={() => setMatrixPillar(pillar.id)}
                      >
                        {pillar.shortLabel} ({pillar.categories.length})
                      </Button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter governance matrix by ownership policy">
                      {(
                        [
                          { id: "all", label: `All (${ownershipCounts.all})` },
                          { id: "pure_byok", label: `Pure BYOK (${ownershipCounts.pure})` },
                          { id: "hybrid_pool_or_byok", label: `Hybrid Pool/BYOK (${ownershipCounts.hybrid})` },
                          { id: "platform_brokered", label: `Platform Brokered (${ownershipCounts.brokered})` },
                        ] as const
                      ).map((opt) => (
                        <Button
                          key={opt.id}
                          type="button"
                          size="sm"
                          variant={ownershipFilter === opt.id ? "secondary" : "outline"}
                          className="h-7 px-2.5 text-[11px]"
                          onClick={() => setOwnershipFilter(opt.id)}
                        >
                          {opt.label}
                        </Button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <Select
                        value={waveFilter}
                        onValueChange={(v) => setWaveFilter(v as "all" | "1" | "2" | "3")}
                      >
                        <SelectTrigger className="h-7 w-[132px] text-[11px]" aria-label="Filter governance matrix by rollout wave">
                          <SelectValue placeholder="All Waves" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all" className="text-xs">All Waves</SelectItem>
                          <SelectItem value="1" className="text-xs">Wave 1</SelectItem>
                          <SelectItem value="2" className="text-xs">Wave 2</SelectItem>
                          <SelectItem value="3" className="text-xs">Wave 3</SelectItem>
                        </SelectContent>
                      </Select>
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        Showing {filteredMatrixCategories.length} of {INTEGRATION_CATEGORIES.length}
                      </span>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b bg-muted/40 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                          <th className="px-4 py-2.5 text-start">Category &amp; Catalog Coverage</th>
                          <th className="px-4 py-2.5 text-start">Ownership Model</th>
                          <th className="px-4 py-2.5 text-start">Starter Tier</th>
                          <th className="px-4 py-2.5 text-start">Growth Tier</th>
                          <th className="px-4 py-2.5 text-start">Enterprise Tier</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {filteredMatrixCategories.map((cat) => {
                          const catProviders = BYOK_PROVIDER_CATALOG.filter((p) => p.category === cat.id);
                          const count = catProviders.length;
                          const waves = Array.from(categoryWavesMap.get(cat.id) ?? []).sort();
                          const row = byokPolicy.tierMatrix[cat.id];
                          return (
                            <tr key={cat.id} className="transition-colors hover:bg-muted/20">
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="w-5 font-mono text-[10px] tabular-nums text-muted-foreground">
                                    {String(cat.order).padStart(2, "0")}
                                  </span>
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="font-medium text-foreground">{cat.label}</p>
                                      {waves.map((w) => (
                                        <Badge key={w} variant="outline" className="px-1 py-0 font-mono text-[9px]">
                                          W{w}
                                        </Badge>
                                      ))}
                                    </div>
                                    <p className="text-[11px] text-muted-foreground">
                                      {count} providers{cat.failoverGroup ? ` · Failover: ${cat.failoverGroup}` : ""}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-2.5">
                                <Badge variant="outline" className="text-[10px] capitalize">
                                  {cat.ownershipPolicy.replace(/_/g, " ")}
                                </Badge>
                              </td>
                              {(["starter", "growth", "enterprise"] as const).map((tier) => {
                                const val = row?.[tier] ?? "pool_only";
                                return (
                                  <td key={tier} className="px-4 py-2.5">
                                    <Select
                                      value={val}
                                      disabled={isReadOnly}
                                      onValueChange={(v) =>
                                        handleTierPolicyChange(cat.id, tier, v as TierAccessMode)
                                      }
                                    >
                                      <SelectTrigger
                                        className={cn(
                                          "h-7 w-[168px] text-[11px]",
                                          val === "disabled" && "border-rose-500/40 text-rose-700 dark:text-rose-400",
                                          val === "pool_only" && "border-amber-500/40 text-amber-700 dark:text-amber-400",
                                          val === "byok_allowed" && "border-sky-500/40 text-sky-700 dark:text-sky-400",
                                          val === "pool_and_byok" && "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
                                        )}
                                        aria-label={`${cat.label} ${tier} access mode`}
                                      >
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {(Object.keys(TIER_ACCESS_LABELS) as TierAccessMode[]).map((modeKey) => (
                                          <SelectItem key={modeKey} value={modeKey} className="text-xs">
                                            {TIER_ACCESS_LABELS[modeKey]}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* Active Per-Tenant Overrides */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle className="font-serif text-sm font-semibold">
                      Active Per-Tenant BYOK Exceptions
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Targeted overrides unlocking or restricting BYOK categories for specific prop firms.
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={isReadOnly}
                    onClick={() => setOverrideDrawerOpen(true)}
                  >
                    <Plus className="me-1 h-3.5 w-3.5" /> Add Override
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {byokPolicy.tenantOverrides.length === 0 ? (
                    <p className="rounded-md border border-dashed p-4 text-center text-muted-foreground">
                      No per-tenant overrides configured — all prop firms follow the SaaS tier matrix above.
                    </p>
                  ) : (
                    byokPolicy.tenantOverrides.map((ovr) => {
                      const cat = INTEGRATION_CATEGORIES.find((c) => c.id === ovr.category);
                      return (
                        <div
                          key={ovr.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2.5"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-foreground">{ovr.tenantName}</span>
                              <Badge variant="secondary" className="text-[10px] capitalize">
                                {ovr.tenantTier}
                              </Badge>
                              <Badge variant="outline" className="text-[10px]">
                                {cat?.shortLabel ?? ovr.category}
                              </Badge>
                              <StatusBadge tone="info">{TIER_ACCESS_LABELS[ovr.accessMode]}</StatusBadge>
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {ovr.reason} · Updated by {ovr.updatedBy}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={isReadOnly}
                            className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                            onClick={() => handleDeleteOverride(ovr.id, ovr.tenantName, ovr.category)}
                          >
                            <Trash2 className="me-1 h-3.5 w-3.5" /> Revoke
                          </Button>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="shared-pool" className="mt-0 space-y-4">
              <div className="rounded-lg border border-muted bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
                <strong className="text-foreground">Legacy Shared Subaccounts:</strong> Pure BYOK categories (like Email/SendGrid) default to tenant-owned keys in Tab 1. Use this tab only if you operate optional legacy shared SendGrid/Twilio/WhatsApp subaccount pools with IP isolation and reputation quarantine.
              </div>
              {providers.length === 0 ? (
                <EmptyState
                  icon={Network}
                  title="No shared providers"
                  description="Connect a shared SendGrid, Twilio or WhatsApp business account to isolate tenants into subaccounts with per-tenant quotas, IP pools and reputation quarantine."
                  action={
                    <Button size="sm" disabled={isReadOnly} onClick={() => setAddOpen(true)}>
                      <Plus className="me-1 h-4 w-4" /> Add shared provider
                    </Button>
                  }
                />
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {providers.map((p) => {
                      const Icon = kindMeta[p.kind].icon;
                      const pct = p.quotaTotal > 0 ? Math.round((p.quotaUsed / p.quotaTotal) * 100) : 0;
                      return (
                        <Card key={p.id}>
                          <CardHeader className="pb-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <div className="rounded-md border bg-muted p-1.5">
                                  <Icon className="h-4 w-4" />
                                </div>
                                <div>
                                  <p className="text-sm font-semibold leading-tight">{p.name}</p>
                                  <p className="text-[10px] text-muted-foreground">{kindMeta[p.kind].badge} · {p.kind}</p>
                                </div>
                              </div>
                              <StatusBadge tone={p.masterStatus === "connected" ? "success" : "warning"}>
                                master {p.masterStatus}
                              </StatusBadge>
                            </div>
                          </CardHeader>
                          <CardContent>
                            <div className="flex items-center gap-4">
                              <QuotaRing used={p.quotaUsed} total={p.quotaTotal} label={`${p.name} quota ${pct}% consumed`} />
                              <div className="min-w-0 flex-1 space-y-2 text-xs">
                                <div className="flex items-center justify-between">
                                  <span className="text-muted-foreground">Subaccounts</span>
                                  <span className="font-semibold tabular-nums">{subaccountCount(p.id)} active</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-muted-foreground">Quota</span>
                                  <span className="font-semibold tabular-nums">
                                    {p.quotaUsed.toLocaleString()} / {p.quotaTotal.toLocaleString()}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-muted-foreground">Aggregate health</span>
                                  <span className={cn("font-semibold tabular-nums", repTextClass(p.health))}>
                                    {p.health}% {repLabel(p.health)}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              className="mt-3 w-full"
                              onClick={() => setInspectedProviderId(p.id)}
                              aria-label={`Inspect ${p.name} pool`}
                            >
                              Inspect pool
                            </Button>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>

                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-serif text-base font-semibold">Tenant allocations</h2>
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <AlertTriangle className="h-3.5 w-3.5" /> IP changes apply at batch boundaries
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <DataTable
                        columns={columns}
                        data={allocations}
                        rowKey={(a) => a.id}
                        loading={false}
                        searchableText={(a) => `${a.tenant} ${a.subaccount} ${a.ipPool} ${a.costCenter} ${a.status}`}
                        searchPlaceholder="Search allocations…"
                        pageSize={8}
                        emptyTitle="No tenant allocations"
                        emptyDescription="Allocations appear once tenants are assigned to a shared provider subaccount."
                      />
                    </CardContent>
                  </Card>
                </>
              )}
            </TabsContent>
          </Tabs>
        </PageAsyncBoundary>
      </PageContent>

      {/* Per-Tenant BYOK Override Drawer */}
      <Sheet open={overrideDrawerOpen} onOpenChange={setOverrideDrawerOpen}>
        <SheetContent size="lg">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2 font-serif">
              <UserCheck className="h-4 w-4 text-primary" />
              Per-Tenant BYOK Override
            </SheetTitle>
            <SheetDescription>
              Grant or restrict BYOK credentials for an individual prop firm without altering their global SaaS plan tier.
            </SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-4 text-xs">
            {isReadOnly ? (
              <DrawerReadOnlyNotice message="Read-only mode active — per-tenant BYOK overrides are disabled." />
            ) : null}
            <div className="space-y-1.5">
              <Label className="text-xs">Prop Firm Tenant</Label>
              <Select value={ovrTenantId} disabled={isReadOnly} onValueChange={setOvrTenantId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose tenant" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="alpha-capital">Alpha Capital (Growth)</SelectItem>
                  <SelectItem value="apex-funded">Apex Funded Markets (Starter)</SelectItem>
                  {tenants
                    .filter((t) => t.slug !== "alpha-capital" && t.id !== "alpha-capital" && t.slug !== "apex-funded")
                    .map((t) => (
                      <SelectItem key={t.id} value={t.slug || t.id}>
                        {t.name || t.slug || t.id} ({t.plan || "Growth"})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Integration Category</Label>
              <Select
                value={ovrCategory}
                disabled={isReadOnly}
                onValueChange={(v) => setOvrCategory(v as IntegrationCategoryId)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INTEGRATION_CATEGORIES.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.order}. {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Override Entitlement Mode</Label>
              <Select
                value={ovrMode}
                disabled={isReadOnly}
                onValueChange={(v) => setOvrMode(v as TierAccessMode)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(TIER_ACCESS_LABELS) as TierAccessMode[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {TIER_ACCESS_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ovr-reason" className="text-xs">Audit Justification</Label>
              <Input
                id="ovr-reason"
                value={ovrReason}
                disabled={isReadOnly}
                onChange={(e) => setOvrReason(e.target.value)}
                placeholder="e.g. Approved direct Stripe & NMI MID contract for Q1 pilot"
              />
            </div>
          </SheetBody>
          <SheetFooter className="sm:justify-between">
            <Button variant="outline" size="sm" onClick={() => setOverrideDrawerOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={isReadOnly} onClick={handleSaveTenantOverride}>
              Apply Override &amp; Broadcast Live
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Quarantine drawer */}
      {quarantineTarget ? (
        <QuarantineDrawer
          key={`q-${quarantineTarget.id}`}
          allocation={quarantineTarget}
          provider={providerById(quarantineTarget.providerId)}
          isReadOnly={isReadOnly}
          onClose={() => setQuarantineId(null)}
          onConfirm={confirmQuarantine}
        />
      ) : null}

      {/* Reallocate dialog */}
      {reallocTarget ? (
        <ReallocateDialog
          key={`r-${reallocTarget.id}`}
          allocation={reallocTarget}
          providers={providers}
          allocations={allocations}
          onClose={() => setReallocId(null)}
          onConfirm={submitReallocate}
        />
      ) : null}

      {/* Add shared provider */}
      <AddProviderDialog open={addOpen} onClose={() => setAddOpen(false)} onAdd={handleAddProvider} />

      {/* Persisted capacity settings */}
      <CapacityDialog
        open={capacityOpen}
        providers={providers}
        allocations={allocations}
        actor={actor}
        onClose={() => setCapacityOpen(false)}
      />

      {/* Release from quarantine — 2-operator approval via SensitiveActionDialog */}
      <SensitiveActionDialog
        open={releaseTarget !== null}
        onOpenChange={(open) => !open && setReleaseTarget(null)}
        actionKey="provider_pool.release"
        twoOperator
        requireReason
        title={
          releaseTarget
            ? `Release ${releaseTarget.tenant} from quarantine`
            : "Release from quarantine"
        }
        consequence="Returns this tenant's subaccount traffic back to the shared IP pool. Requires 2-operator approval after confirming 7 clean sending days."
        blastRadius={
          releaseTarget
            ? [
                `Subaccount: ${releaseTarget.subaccount}`,
                `Current IP pool: ${releaseTarget.ipPool} (returns to shared-us-east)`,
                "Queued in Approval Center until a second operator signs off",
              ]
            : undefined
        }
        beforeState={
          releaseTarget
            ? {
                tenant: releaseTarget.tenant,
                status: releaseTarget.status,
                ipPool: releaseTarget.ipPool,
                reason: releaseTarget.quarantineReason ?? "none",
              }
            : undefined
        }
        afterState={
          releaseTarget
            ? {
                tenant: releaseTarget.tenant,
                status: "active",
                ipPool: "shared-us-east",
              }
            : undefined
        }
        approvalPayload={
          releaseTarget ? { tenant: releaseTarget.tenant } : undefined
        }
        onExecute={(reason) => {
          if (!releaseTarget) return;
          releaseAllocation(releaseTarget.tenant, actor, reason);
          toast({
            title: "Released from quarantine",
            description: `${releaseTarget.tenant} returned to the shared pool.`,
          });
          setReleaseTarget(null);
        }}
        onApprovalInitiated={() => {
          if (!releaseTarget) return;
          toast({
            title: "Release queued for 2-operator approval",
            description: `${releaseTarget.tenant} awaits second-operator sign-off in Approval Center.`,
          });
          setReleaseTarget(null);
        }}
      />

      {/* Inspect provider Sheet */}
      <Sheet
        open={inspectedProvider !== null}
        onOpenChange={(open) => !open && setInspectedProviderId(null)}
      >
        <SheetContent size="lg">
          {inspectedProvider && (() => {
            const subs = allocations.filter((a) => a.providerId === inspectedProvider.id);
            const free = Math.max(0, inspectedProvider.quotaTotal - inspectedProvider.quotaUsed);
            return (
              <>
                <SheetHeader>
                  <SheetTitle className="font-serif">{inspectedProvider.name}</SheetTitle>
                  <SheetDescription>
                    {inspectedProvider.kind} · {subs.length} allocated subaccount(s) · {free.toLocaleString()} free quota
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4 text-xs">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Status</p>
                      <p className="font-semibold capitalize">{inspectedProvider.masterStatus}</p>
                    </div>
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Used / Cap</p>
                      <p className="font-mono font-semibold tabular-nums">
                        {inspectedProvider.quotaUsed.toLocaleString()} / {inspectedProvider.quotaTotal.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Health</p>
                      <p className="font-semibold tabular-nums">{inspectedProvider.health}%</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <h4 className="font-semibold uppercase tracking-wide text-muted-foreground">Subaccounts in pool</h4>
                    {subs.length === 0 ? (
                      <p className="rounded-md border p-3 text-muted-foreground">
                        No tenants currently allocated to this provider.
                      </p>
                    ) : (
                      subs.map((a) => (
                        <div key={a.id} className="flex items-center justify-between rounded-md border p-2.5">
                          <div>
                            <p className="font-medium">
                              {a.tenant} <span className="font-mono text-muted-foreground">({a.subaccount})</span>
                            </p>
                            <p className="text-muted-foreground">Pool: {a.ipPool} · Rep {a.reputation}</p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isReadOnly}
                              onClick={() => {
                                setInspectedProviderId(null);
                                setReallocId(a.id);
                              }}
                            >
                              Reallocate
                            </Button>
                            {a.status === "quarantined" ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isReadOnly}
                                onClick={() => {
                                  setInspectedProviderId(null);
                                  setReleaseTarget(a);
                                }}
                              >
                                Release
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={isReadOnly}
                                onClick={() => {
                                  setInspectedProviderId(null);
                                  setQuarantineId(a.id);
                                }}
                              >
                                Quarantine
                              </Button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </SheetBody>
                <SheetFooter className="sm:justify-end">
                  <Button variant="outline" size="sm" onClick={() => setInspectedProviderId(null)}>
                    Close
                  </Button>
                </SheetFooter>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Reallocate dialog                                                   */
/* ------------------------------------------------------------------ */

function ReallocateDialog({
  allocation,
  providers,
  allocations,
  onClose,
  onConfirm,
}: {
  allocation: Allocation;
  providers: Provider[];
  allocations: Allocation[];
  onClose: () => void;
  onConfirm: (providerId: string, subaccount: string) => void;
}) {
  const [providerId, setProviderId] = useState(providers[0]?.id ?? "");
  const [label, setLabel] = useState("");
  const destination = providers.find((p) => p.id === providerId);
  const usedOnDestination = allocations
    .filter((a) => a.providerId === providerId && a.id !== allocation.id)
    .reduce((s, a) => s + a.quotaUsed, 0);
  const free = destination ? destination.quotaTotal - usedOnDestination : 0;
  const capacityOk = free >= allocation.quotaUsed;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif">
            <ArrowRightLeft className="h-4 w-4" /> Reallocate {allocation.tenant}
          </DialogTitle>
          <DialogDescription>
            Move this tenant&apos;s subaccount to another shared provider. The change takes effect at the next batch boundary so campaigns are never split mid-send.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label className="text-xs">Target provider</Label>
            <Select value={providerId} onValueChange={setProviderId}>
              <SelectTrigger className="mt-1 w-full">
                <SelectValue placeholder="Provider" />
              </SelectTrigger>
              <SelectContent>
                {providers.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs" htmlFor="realloc-label">Subaccount label</Label>
            <Input
              id="realloc-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={`${allocation.providerId.slice(4)}-${allocation.tenant.toLowerCase().split(" ")[0]}`}
              className="mt-1 font-mono text-xs"
            />
          </div>

          <div
            className={cn(
              "rounded-md border px-3 py-2 text-xs",
              capacityOk
                ? "border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/10"
                : "border-rose-500/30 bg-rose-50/40 dark:bg-rose-950/20",
            )}
          >
            <p className="font-medium tabular-nums">
              Free capacity on {destination?.name}: {free.toLocaleString()}
            </p>
            <p className="mt-0.5 text-muted-foreground tabular-nums">
              Required for {allocation.tenant}: {allocation.quotaUsed.toLocaleString()}.
              {!capacityOk ? " Exceeds free capacity — this reallocation will be rejected and rolled back." : ""}
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onConfirm(providerId, label)}>
            {capacityOk ? "Reallocate" : "Attempt reallocation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Add shared provider + persisted capacity settings                   */
/* ------------------------------------------------------------------ */

function AddProviderDialog({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (name: string, kind: ProviderKind) => void;
}) {
  const [kind, setKind] = useState<ProviderKind>("Email");
  const [label, setLabel] = useState("");
  const [showError, setShowError] = useState(false);
  const ok = label.trim().length >= 3;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setLabel("");
          setShowError(false);
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif">
            <Plus className="h-4 w-4" /> Add shared provider
          </DialogTitle>
          <DialogDescription>
            Opens the connection flow at the platform level: authenticate the master account, then allocate isolated subaccounts per tenant.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Provider type</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as ProviderKind)}>
              <SelectTrigger className="mt-1 w-full">
                <SelectValue placeholder="Provider type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Email">Email (SendGrid / Amazon SES)</SelectItem>
                <SelectItem value="SMS">SMS (Twilio)</SelectItem>
                <SelectItem value="WhatsApp">WhatsApp (Cloud API)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs" htmlFor="provider-name">Master account label</Label>
            <Input
              id="provider-name"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. SendGrid — shared business (EU)"
              className="mt-1"
            />
            {showError && !ok ? (
              <p className="mt-1 text-xs text-destructive">
                Give the account a label (at least 3 characters).
              </p>
            ) : null}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            onClick={() => {
              setShowError(true);
              if (ok) onAdd(label.trim(), kind);
            }}
          >
            Connect provider
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CapacityDialog({
  open,
  providers,
  allocations,
  actor,
  onClose,
}: {
  open: boolean;
  providers: Provider[];
  allocations: Allocation[];
  actor: string;
  onClose: () => void;
}) {
  const [providerCaps, setProviderCaps] = useState<Record<string, string>>({});
  const [allocQuotas, setAllocQuotas] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const nextP: Record<string, string> = {};
    for (const p of providers) nextP[p.id] = String(p.quotaTotal);
    setProviderCaps(nextP);

    const nextA: Record<string, string> = {};
    for (const a of allocations) nextA[a.id] = String(a.quotaAssigned);
    setAllocQuotas(nextA);
  }, [open, providers, allocations]);

  const handleSave = () => {
    let changes = 0;
    for (const p of providers) {
      const parsed = Number(providerCaps[p.id]);
      if (Number.isFinite(parsed) && parsed > 0 && Math.round(parsed) !== p.quotaTotal) {
        updateProviderCapacity(p.id, parsed, actor, "Updated via Provider Pool capacity settings");
        changes += 1;
      }
    }
    for (const a of allocations) {
      const parsed = Number(allocQuotas[a.id]);
      if (Number.isFinite(parsed) && parsed > 0 && Math.round(parsed) !== a.quotaAssigned) {
        updateAllocationQuota(a.id, parsed, actor, "Updated via Provider Pool capacity settings");
        changes += 1;
      }
    }
    onClose();
    toast({
      title: changes > 0 ? "Capacity settings persisted" : "No changes detected",
      description:
        changes > 0
          ? `Updated ${changes} provider/subaccount quota${changes === 1 ? "" : "s"} in store and audit log.`
          : "All pool and subaccount quotas match persisted values.",
    });
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif">
            <Settings2 className="h-4 w-4" /> Capacity settings
          </DialogTitle>
          <DialogDescription>
            Persist master pool capacity and per-tenant subaccount quotas directly to the provider pool store. Values cannot drop below current usage.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Master Pool Quotas
            </p>
            {providers.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 rounded-md border p-2.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="text-[10px] tabular-nums text-muted-foreground">
                    Used: {p.quotaUsed.toLocaleString()}
                  </p>
                </div>
                <Input
                  type="number"
                  min={p.quotaUsed}
                  aria-label={`${p.name} capacity`}
                  value={providerCaps[p.id] ?? String(p.quotaTotal)}
                  onChange={(e) => setProviderCaps((prev) => ({ ...prev, [p.id]: e.target.value }))}
                  className="h-8 w-32 font-mono text-xs tabular-nums"
                />
              </div>
            ))}
          </div>

          <Separator />

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Tenant Subaccount Quotas
            </p>
            {allocations.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 rounded-md border p-2.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {a.tenant} <span className="font-mono text-muted-foreground">({a.subaccount})</span>
                  </p>
                  <p className="text-[10px] tabular-nums text-muted-foreground">
                    Used: {a.quotaUsed.toLocaleString()}
                  </p>
                </div>
                <Input
                  type="number"
                  min={a.quotaUsed}
                  aria-label={`${a.tenant} quota`}
                  value={allocQuotas[a.id] ?? String(a.quotaAssigned)}
                  onChange={(e) => setAllocQuotas((prev) => ({ ...prev, [a.id]: e.target.value }))}
                  className="h-8 w-32 font-mono text-xs tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave}>Save &amp; persist quotas</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
