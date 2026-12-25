"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  Download,
  ExternalLink,
  Layers,
  Lock,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCompact, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  assignTenantToHoldingGroup,
  createHoldingGroup,
  removeTenantFromHoldingGroup,
  toggleHoldingGroupSetting,
  useEnterpriseFleet,
} from "@/lib/platform/enterprise-fleet-store";
import { computeHoldingGroupRollup } from "@/lib/platform/enterprise-fleet-logic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function tenantStatusTone(status?: string): "success" | "danger" | "warning" | "muted" {
  switch (status) {
    case "active":
      return "success";
    case "suspended":
    case "terminated":
    case "provisioning_failed":
      return "danger";
    case "trial":
    case "onboarding":
    case "provisioning":
    case "invited":
      return "warning";
    default:
      return "muted";
  }
}

export function HoldingGroupsPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageGroups =
    !isReadOnlyRole && can(["platform.tenants.manage", "platform.billing.*"], user);

  const tenants = useTenants();
  const { holdingGroups } = useEnterpriseFleet();

  // Filter state
  const [search, setSearch] = useState("");
  const [invoicingFilter, setInvoicingFilter] = useState<"all" | "consolidated" | "per_brand">("all");
  const [ssoFilter, setSsoFilter] = useState<"all" | "enabled" | "disabled">("all");
  const [tierFilter, setTierFilter] = useState<string>("all");

  // Create dialog state
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [legalEntity, setLegalEntity] = useState("");
  const [hqCountry, setHqCountry] = useState("United Arab Emirates");
  const [billingEmail, setBillingEmail] = useState("");
  const [consolidatedInvoicing, setConsolidatedInvoicing] = useState(true);
  const [sharedOperatorSso, setSharedOperatorSso] = useState(true);
  const [createTouched, setCreateTouched] = useState(false);

  // Assign / Remove brand state
  const [assignGroupId, setAssignGroupId] = useState<string | null>(null);
  const [selectedTenantToAssign, setSelectedTenantToAssign] = useState<string>("none");
  const [removeTarget, setRemoveTarget] = useState<{
    groupId: string;
    groupName: string;
    tenantId: string;
    tenantName: string;
  } | null>(null);

  const propTenants = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const tenantMap = useMemo(
    () => new Map(propTenants.map((t) => [t.id, t])),
    [propTenants],
  );

  const assignedTenantIds = useMemo(() => {
    const ids = new Set<string>();
    for (const g of holdingGroups) {
      for (const tid of g.childTenantIds) ids.add(tid);
    }
    return ids;
  }, [holdingGroups]);

  const unassignedTenants = useMemo(
    () => propTenants.filter((t) => !assignedTenantIds.has(t.id)),
    [propTenants, assignedTenantIds],
  );

  const enrichedGroups = useMemo(
    () =>
      holdingGroups.map((g) => {
        const children = g.childTenantIds.map((tid) => {
          const fin = g.childFinancials[tid] ?? {
            monthlyGmvUsd: 950_000,
            monthlyFeeUsd: 3_500,
            activeTraders: 850,
          };
          return {
            tenantId: tid,
            tenantName: tenantMap.get(tid)?.name ?? tid,
            ...fin,
          };
        });
        return {
          group: g,
          children,
          rollup: computeHoldingGroupRollup(children),
        };
      }),
    [holdingGroups, tenantMap],
  );

  const tierOptions = useMemo(
    () => Array.from(new Set(enrichedGroups.map((e) => e.rollup.tierLabel))),
    [enrichedGroups],
  );

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedGroups.filter(({ group, children, rollup }) => {
      if (invoicingFilter === "consolidated" && !group.consolidatedInvoicing) return false;
      if (invoicingFilter === "per_brand" && group.consolidatedInvoicing) return false;
      if (ssoFilter === "enabled" && !group.sharedOperatorSso) return false;
      if (ssoFilter === "disabled" && group.sharedOperatorSso) return false;
      if (tierFilter !== "all" && rollup.tierLabel !== tierFilter) return false;
      if (!q) return true;
      const haystack = [
        group.name,
        group.legalEntity,
        group.hqCountry,
        group.billingEmail,
        rollup.tierLabel,
        ...children.map((c) => `${c.tenantName} ${c.tenantId}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [enrichedGroups, search, invoicingFilter, ssoFilter, tierFilter]);

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (invoicingFilter !== "all" ? 1 : 0) +
    (ssoFilter !== "all" ? 1 : 0) +
    (tierFilter !== "all" ? 1 : 0);

  const clearFilters = () => {
    setSearch("");
    setInvoicingFilter("all");
    setSsoFilter("all");
    setTierFilter("all");
  };

  const totals = useMemo(() => {
    const totalGmv = enrichedGroups.reduce((s, g) => s + g.rollup.aggregateGmvUsd, 0);
    const totalNetFees = enrichedGroups.reduce((s, g) => s + g.rollup.netConsolidatedInvoiceUsd, 0);
    const linkedBrands = enrichedGroups.reduce((s, g) => s + g.rollup.childCount, 0);
    const ssoEnabled = holdingGroups.filter((g) => g.sharedOperatorSso).length;
    return { totalGmv, totalNetFees, linkedBrands, ssoEnabled };
  }, [enrichedGroups, holdingGroups]);

  const resetCreateDialog = () => {
    setGroupName("");
    setLegalEntity("");
    setHqCountry("United Arab Emirates");
    setBillingEmail("");
    setConsolidatedInvoicing(true);
    setSharedOperatorSso(true);
    setCreateTouched(false);
  };

  const handleCreateDialogChange = (open: boolean) => {
    setCreateDialogOpen(open);
    if (!open) resetCreateDialog();
  };

  const emailError =
    createTouched && billingEmail.trim().length > 0 && !EMAIL_RE.test(billingEmail.trim())
      ? "Enter a valid consolidated billing email address."
      : createTouched && !billingEmail.trim()
        ? "Consolidated billing email is required."
        : undefined;

  const handleCreateGroup = () => {
    if (!canManageGroups) return;
    setCreateTouched(true);
    if (!groupName.trim() || !legalEntity.trim() || !billingEmail.trim()) {
      toast({
        title: "Missing holding group details",
        description: "Provide parent name, legal entity, and consolidated billing email.",
        variant: "destructive",
      });
      return;
    }
    if (!EMAIL_RE.test(billingEmail.trim())) {
      toast({
        title: "Invalid billing email",
        description: "Enter a valid email address for consolidated parent invoicing.",
        variant: "destructive",
      });
      return;
    }
    const created = createHoldingGroup(
      {
        name: groupName.trim(),
        legalEntity: legalEntity.trim(),
        hqCountry: hqCountry.trim() || "United Arab Emirates",
        billingEmail: billingEmail.trim(),
        consolidatedInvoicing,
        sharedOperatorSso,
        childTenantIds: [],
      },
      user.name,
    );
    toast({
      title: "Holding group created",
      description: `${created.name} is ready for child brand assignment and consolidated billing.`,
    });
    resetCreateDialog();
    setCreateDialogOpen(false);
  };

  const handleAssignTenant = () => {
    if (!canManageGroups || !assignGroupId || selectedTenantToAssign === "none") return;
    const targetName = tenantMap.get(selectedTenantToAssign)?.name ?? selectedTenantToAssign;
    const ok = assignTenantToHoldingGroup(assignGroupId, selectedTenantToAssign, user.name);
    if (!ok) {
      toast({
        title: "Brand could not be assigned",
        description: `${targetName} is already linked to this holding group or the group was not found.`,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "Brand assigned to holding group",
      description: `${targetName} now rolls up into parent GMV discount and invoicing.`,
    });
    setAssignGroupId(null);
    setSelectedTenantToAssign("none");
  };

  const handleConfirmRemoveBrand = () => {
    if (!canManageGroups || !removeTarget) return;
    const ok = removeTenantFromHoldingGroup(
      removeTarget.groupId,
      removeTarget.tenantId,
      user.name,
    );
    if (ok) {
      toast({
        title: "Brand removed from holding group",
        description: `${removeTarget.tenantName} detached from ${removeTarget.groupName}.`,
      });
    } else {
      toast({
        title: "Could not remove brand",
        description: `${removeTarget.tenantName} is no longer linked to ${removeTarget.groupName}.`,
        variant: "destructive",
      });
    }
    setRemoveTarget(null);
  };

  const handleExport = () => {
    exportToCsv(
      filteredGroups,
      [
        { key: "name", header: "Holding Group", value: (r) => r.group.name },
        { key: "entity", header: "Legal Entity", value: (r) => r.group.legalEntity },
        { key: "hqCountry", header: "HQ Country", value: (r) => r.group.hqCountry },
        { key: "billingEmail", header: "Billing Email", value: (r) => r.group.billingEmail },
        { key: "tier", header: "Volume Tier", value: (r) => r.rollup.tierLabel },
        { key: "brands", header: "Child Brands", value: (r) => r.rollup.childCount },
        { key: "gmv", header: "Aggregate Monthly GMV (USD)", value: (r) => r.rollup.aggregateGmvUsd },
        { key: "discount", header: "Volume Discount (%)", value: (r) => r.rollup.volumeDiscountPct },
        { key: "net", header: "Consolidated Invoice (USD)", value: (r) => r.rollup.netConsolidatedInvoiceUsd },
        { key: "invoicing", header: "Invoicing Mode", value: (r) => (r.group.consolidatedInvoicing ? "Consolidated" : "Per-Brand") },
        { key: "sso", header: "Shared Operator SSO", value: (r) => (r.group.sharedOperatorSso ? "Enabled" : "Disabled") },
      ],
      "holding-groups-rollup.csv",
    );
    recordAudit({
      actor: user.name,
      action: "holding_group.csv_exported",
      target: "holding-groups-rollup.csv",
      severity: "info",
      detail: `Exported ${filteredGroups.length} filtered holding group rollup row(s) to CSV.`,
    });
  };

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Terra Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  totals.linkedBrands > 0
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-border bg-muted/60 text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    totals.linkedBrands > 0
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : "bg-foreground/50",
                  )}
                />
                {holdingGroups.length} holding group{holdingGroups.length === 1 ? "" : "s"} · {totals.linkedBrands} linked brands
              </span>
              {!canManageGroups ? (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Parent Holding Groups
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Group multi-brand prop conglomerates under a parent legal entity for consolidated invoicing, shared operator SSO, and aggregate GMV volume discounts.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export Rollup CSV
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
            {canManageGroups ? (
              <Button
                size="sm"
                onClick={() => setCreateDialogOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                New Holding Group
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Holding group metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={clearFilters}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Parent Holding Groups</span>
              <Layers className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {holdingGroups.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {totals.linkedBrands} linked child brand{totals.linkedBrands === 1 ? "" : "s"}
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Aggregate Monthly GMV</span>
              <Building2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              ${formatCompact(totals.totalGmv)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Qualifies for volume tiering
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setInvoicingFilter(invoicingFilter === "consolidated" ? "all" : "consolidated")
            }
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Consolidated Net Billing</span>
              <Receipt className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(totals.totalNetFees)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              After multi-brand GMV discounts
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSsoFilter(ssoFilter === "enabled" ? "all" : "enabled")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Shared Operator SSO</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totals.ssoEnabled} / {holdingGroups.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Cross-brand identity federation
            </p>
          </button>
        </section>

        {/* ══ Filter Toolbar ══ */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-card p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search groups, entities, jurisdictions, or child brands…"
              className="h-8 ps-8 pe-8 text-xs"
              aria-label="Search holding groups"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <Select
            value={invoicingFilter}
            onValueChange={(v) => setInvoicingFilter(v as typeof invoicingFilter)}
          >
            <SelectTrigger className="h-8 w-[160px] text-xs" aria-label="Filter by invoicing mode">
              <SelectValue placeholder="Invoicing" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All invoicing modes</SelectItem>
              <SelectItem value="consolidated">Consolidated invoice</SelectItem>
              <SelectItem value="per_brand">Per-brand invoicing</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={ssoFilter}
            onValueChange={(v) => setSsoFilter(v as typeof ssoFilter)}
          >
            <SelectTrigger className="h-8 w-[140px] text-xs" aria-label="Filter by SSO status">
              <SelectValue placeholder="SSO" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All SSO states</SelectItem>
              <SelectItem value="enabled">SSO enabled</SelectItem>
              <SelectItem value="disabled">SSO disabled</SelectItem>
            </SelectContent>
          </Select>

          <Select value={tierFilter} onValueChange={setTierFilter}>
            <SelectTrigger className="h-8 w-[190px] text-xs" aria-label="Filter by volume tier">
              <SelectValue placeholder="Volume tier" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All volume tiers</SelectItem>
              {tierOptions.map((tier) => (
                <SelectItem key={tier} value={tier}>
                  {tier}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {activeFilterCount > 0 ? (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="h-8 gap-1 text-xs">
              <X className="h-3.5 w-3.5" />
              Clear ({activeFilterCount})
            </Button>
          ) : null}
        </div>

        {/* ══ Group Cards ══ */}
        {filteredGroups.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <Layers className="h-8 w-8 text-muted-foreground/60" />
              <div>
                <p className="text-sm font-medium text-foreground">
                  {holdingGroups.length === 0
                    ? "No holding groups configured yet"
                    : "No holding groups match your filters"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {holdingGroups.length === 0
                    ? "Create a parent legal entity to pool GMV volume discounts across child brands."
                    : "Try clearing search or adjusting the invoicing, SSO, or tier filters."}
                </p>
              </div>
              {holdingGroups.length === 0 ? (
                canManageGroups ? (
                  <Button size="sm" onClick={() => setCreateDialogOpen(true)}>
                    <Plus className="me-1.5 h-3.5 w-3.5" /> New Holding Group
                  </Button>
                ) : null
              ) : (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {filteredGroups.map(({ group, children, rollup }) => (
              <Card key={group.id}>
                <CardHeader className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">{group.name}</CardTitle>
                      <StatusBadge tone={rollup.volumeDiscountPct >= 18 ? "success" : "info"}>
                        {rollup.tierLabel}
                      </StatusBadge>
                      <StatusBadge tone={group.consolidatedInvoicing ? "info" : "muted"}>
                        {group.consolidatedInvoicing ? "Consolidated Parent Invoice" : "Per-Brand Invoicing"}
                      </StatusBadge>
                    </div>
                    <CardDescription className="mt-1">
                      {group.legalEntity} · HQ: {group.hqCountry} · Billing: {group.billingEmail}
                    </CardDescription>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs">
                      <span className="text-muted-foreground">Consolidated Invoice</span>
                      <Switch
                        checked={group.consolidatedInvoicing}
                        disabled={!canManageGroups}
                        aria-label={`Toggle consolidated invoicing for ${group.name}`}
                        onCheckedChange={() => {
                          if (!canManageGroups) return;
                          toggleHoldingGroupSetting(group.id, "consolidatedInvoicing", user.name);
                          toast({
                            title: "Invoicing mode updated",
                            description: `${group.name} invoicing preference persisted and audit-logged.`,
                          });
                        }}
                      />
                    </div>
                    <div className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs">
                      <span className="text-muted-foreground">Shared SSO</span>
                      <Switch
                        checked={group.sharedOperatorSso}
                        disabled={!canManageGroups}
                        aria-label={`Toggle shared SSO for ${group.name}`}
                        onCheckedChange={() => {
                          if (!canManageGroups) return;
                          toggleHoldingGroupSetting(group.id, "sharedOperatorSso", user.name);
                          toast({
                            title: "Shared Operator SSO updated",
                            description: `Cross-brand SSO toggle saved for ${group.name}.`,
                          });
                        }}
                      />
                    </div>
                    {canManageGroups ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setAssignGroupId(group.id);
                          setSelectedTenantToAssign("none");
                        }}
                      >
                        <Plus className="me-1.5 h-3.5 w-3.5" />
                        Assign Brand
                      </Button>
                    ) : null}
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="grid gap-3 rounded-md border bg-muted/20 p-3 sm:grid-cols-4">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Aggregate GMV</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {formatCurrency(rollup.aggregateGmvUsd)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Gross Platform Fees</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {formatCurrency(rollup.grossPlatformFeeUsd)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Volume Discount ({rollup.volumeDiscountPct}%)
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        -{formatCurrency(rollup.grossPlatformFeeUsd - rollup.netConsolidatedInvoiceUsd)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Net Parent Invoice</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {formatCurrency(rollup.netConsolidatedInvoiceUsd)}
                      </p>
                    </div>
                  </div>

                  {children.length === 0 ? (
                    <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                      No child brands assigned yet. Use &quot;Assign Brand&quot; to attach an existing prop firm tenant.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Child Prop Brand</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-end">Active Traders</TableHead>
                          <TableHead className="text-end">Monthly GMV</TableHead>
                          <TableHead className="text-end">Base Platform Fee</TableHead>
                          <TableHead className="text-end">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {children.map((child) => {
                          const t = tenantMap.get(child.tenantId);
                          return (
                            <TableRow key={child.tenantId}>
                              <TableCell className="font-medium">
                                <div>{child.tenantName}</div>
                                <div className="text-xs text-muted-foreground">{t?.domain ?? child.tenantId}</div>
                              </TableCell>
                              <TableCell>
                                <StatusBadge tone={tenantStatusTone(t?.status)}>
                                  {t?.status ? t.status.replace("_", " ") : "unknown"}
                                </StatusBadge>
                              </TableCell>
                              <TableCell className="text-end font-mono tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Users className="h-3 w-3 text-muted-foreground" />
                                  {child.activeTraders.toLocaleString()}
                                </span>
                              </TableCell>
                              <TableCell className="text-end font-mono tabular-nums">
                                {formatCurrency(child.monthlyGmvUsd)}
                              </TableCell>
                              <TableCell className="text-end font-mono tabular-nums">
                                {formatCurrency(child.monthlyFeeUsd)}
                              </TableCell>
                              <TableCell className="text-end">
                                <div className="flex items-center justify-end gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      navigate("tenant-detail", { id: child.tenantId })
                                    }
                                  >
                                    Inspect
                                    <ExternalLink className="ms-1 h-3 w-3" />
                                  </Button>
                                  {canManageGroups ? (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="text-destructive hover:text-destructive"
                                      aria-label={`Remove ${child.tenantName} from ${group.name}`}
                                      onClick={() =>
                                        setRemoveTarget({
                                          groupId: group.id,
                                          groupName: group.name,
                                          tenantId: child.tenantId,
                                          tenantName: child.tenantName,
                                        })
                                      }
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  ) : null}
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </PageContent>

      {/* Create Holding Group Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={handleCreateDialogChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">Create Parent Holding Group</DialogTitle>
            <DialogDescription>
              Establish a multi-brand parent entity for consolidated billing, GMV discount pooling, and cross-brand operator SSO.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="hg-name">Holding Group Name</Label>
              <Input
                id="hg-name"
                placeholder="e.g. Summit Global Trading Holdings"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="hg-entity">Parent Legal Entity</Label>
              <Input
                id="hg-entity"
                placeholder="e.g. Summit Holdings Ltd. (ADGM)"
                value={legalEntity}
                onChange={(e) => setLegalEntity(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="hg-country">HQ Jurisdiction</Label>
                <Input
                  id="hg-country"
                  value={hqCountry}
                  onChange={(e) => setHqCountry(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="hg-email">Consolidated Billing Email</Label>
                <Input
                  id="hg-email"
                  type="email"
                  placeholder="billing@holding.com"
                  value={billingEmail}
                  onChange={(e) => setBillingEmail(e.target.value)}
                  onBlur={() => setCreateTouched(true)}
                  aria-invalid={emailError ? true : undefined}
                />
                {emailError ? (
                  <p role="alert" className="text-[11px] font-medium text-destructive">
                    {emailError}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Consolidated Parent Invoicing</p>
                <p className="text-xs text-muted-foreground">Roll all child brand fees into one monthly parent invoice</p>
              </div>
              <Switch checked={consolidatedInvoicing} onCheckedChange={setConsolidatedInvoicing} />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Shared Operator SSO</p>
                <p className="text-xs text-muted-foreground">Allow parent staff to switch across sister brands with one SAML login</p>
              </div>
              <Switch checked={sharedOperatorSso} onCheckedChange={setSharedOperatorSso} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => handleCreateDialogChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateGroup}>Create Holding Group</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Brand Dialog */}
      <Dialog
        open={!!assignGroupId}
        onOpenChange={(o) => {
          if (!o) {
            setAssignGroupId(null);
            setSelectedTenantToAssign("none");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">Assign Child Brand Tenant</DialogTitle>
            <DialogDescription>
              Link an unassigned prop firm tenant under this holding group for aggregate GMV discount calculation.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Select Tenant</Label>
            {unassignedTenants.length === 0 ? (
              <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                Every active prop firm tenant is already assigned to a holding group.
              </p>
            ) : (
              <Select value={selectedTenantToAssign} onValueChange={setSelectedTenantToAssign}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a tenant" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Select a prop firm...</SelectItem>
                  {unassignedTenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({t.domain})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setAssignGroupId(null);
                setSelectedTenantToAssign("none");
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={selectedTenantToAssign === "none" || unassignedTenants.length === 0}
              onClick={handleAssignTenant}
            >
              Assign to Group
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Remove Brand AlertDialog */}
      <AlertDialog
        open={!!removeTarget}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove child brand from holding group?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeTarget
                ? `${removeTarget.tenantName} will be detached from ${removeTarget.groupName}. Future GMV and consolidated invoicing rollups will exclude this brand, and the action will be audit-logged.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmRemoveBrand}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Remove Brand
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
