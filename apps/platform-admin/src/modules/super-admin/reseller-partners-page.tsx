"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Handshake,
  Link2,
  Lock,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCompact, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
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
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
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
  assignSubTenantToReseller,
  createResellerPartner,
  settleResellerCommission,
  updateResellerPartner,
  useEnterpriseFleet,
  type ResellerPartner,
} from "@/lib/platform/enterprise-fleet-store";
import {
  buildResellerIntakeUrl,
  computeResellerMonthlyCommission,
} from "@/lib/platform/enterprise-fleet-logic";

const TIER_DEFAULTS: Record<ResellerPartner["tier"], { feeSharePct: string; gmvBps: string }> = {
  silver: { feeSharePct: "15", gmvBps: "5" },
  gold: { feeSharePct: "18", gmvBps: "8" },
  platinum: { feeSharePct: "22", gmvBps: "12" },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeSlugInput(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40);
}

function finalizeSlug(value: string): string {
  return sanitizeSlugInput(value).replace(/^-+|-+$/g, "");
}

export function ResellerPartnersPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageResellers =
    !isReadOnlyRole && can(["platform.tenants.manage", "platform.billing.*"], user);

  const tenants = useTenants();
  const { resellers } = useEnterpriseFleet();

  const propTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);
  const tenantMap = useMemo(() => new Map(propTenants.map((t) => [t.id, t])), [propTenants]);

  // Search & filter state
  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState<"all" | ResellerPartner["tier"]>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ResellerPartner["status"]>("all");

  // Onboard dialog state
  const [onboardDialogOpen, setOnboardDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [tier, setTier] = useState<ResellerPartner["tier"]>("gold");
  const [contactEmail, setContactEmail] = useState("");
  const [feeSharePct, setFeeSharePct] = useState(TIER_DEFAULTS.gold.feeSharePct);
  const [gmvBps, setGmvBps] = useState(TIER_DEFAULTS.gold.gmvBps);
  const [onboardTouched, setOnboardTouched] = useState(false);

  // Settle confirmation state
  const [settleTarget, setSettleTarget] = useState<ResellerPartner | null>(null);

  // Partner inspector Sheet state
  const [inspectPartnerId, setInspectPartnerId] = useState<string | null>(null);
  const [editTier, setEditTier] = useState<ResellerPartner["tier"]>("gold");
  const [editStatus, setEditStatus] = useState<ResellerPartner["status"]>("active");
  const [editEmail, setEditEmail] = useState("");
  const [editFeeShare, setEditFeeShare] = useState("18");
  const [editGmvBps, setEditGmvBps] = useState("8");
  const [subTenantToAssign, setSubTenantToAssign] = useState("none");

  const inspectedPartner = useMemo(
    () => resellers.find((r) => r.id === inspectPartnerId) ?? null,
    [resellers, inspectPartnerId],
  );

  const openInspector = (partner: ResellerPartner) => {
    setInspectPartnerId(partner.id);
    setEditTier(partner.tier);
    setEditStatus(partner.status);
    setEditEmail(partner.contactEmail);
    setEditFeeShare(String(partner.feeSharePct));
    setEditGmvBps(String(partner.gmvBps));
    setSubTenantToAssign("none");
  };

  const resetOnboardForm = () => {
    setName("");
    setSlug("");
    setSlugTouched(false);
    setTier("gold");
    setContactEmail("");
    setFeeSharePct(TIER_DEFAULTS.gold.feeSharePct);
    setGmvBps(TIER_DEFAULTS.gold.gmvBps);
    setOnboardTouched(false);
  };

  const handleOnboardOpenChange = (open: boolean) => {
    setOnboardDialogOpen(open);
    if (!open) resetOnboardForm();
  };

  const handleTierChange = (nextTier: ResellerPartner["tier"]) => {
    setTier(nextTier);
    setFeeSharePct(TIER_DEFAULTS[nextTier].feeSharePct);
    setGmvBps(TIER_DEFAULTS[nextTier].gmvBps);
  };

  const normalizedSlug = finalizeSlug(slug);
  const slugTaken =
    normalizedSlug.length > 0 && resellers.some((r) => r.slug.toLowerCase() === normalizedSlug);
  const feeNum = Number(feeSharePct);
  const bpsNum = Number(gmvBps);
  const feeValid = feeSharePct.trim() !== "" && Number.isFinite(feeNum) && feeNum >= 0 && feeNum <= 100;
  const bpsValid = gmvBps.trim() !== "" && Number.isFinite(bpsNum) && bpsNum >= 0 && bpsNum <= 10000;
  const emailValid = EMAIL_RE.test(contactEmail.trim());

  const summary = useMemo(() => {
    const activeCount = resellers.filter((r) => r.status === "active").length;
    const totalSubTenants = resellers.reduce((s, r) => s + r.subTenantIds.length, 0);
    const pendingPayout = resellers.reduce((s, r) => s + r.pendingPayoutUsd, 0);
    const channelGmv = resellers.reduce((s, r) => s + r.subTenantMonthlyGmvUsd, 0);
    return { activeCount, totalSubTenants, pendingPayout, channelGmv };
  }, [resellers]);

  const filteredResellers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resellers.filter((r) => {
      if (tierFilter !== "all" && r.tier !== tierFilter) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return `${r.name} ${r.slug} ${r.contactEmail} ${r.tier} ${r.status}`.toLowerCase().includes(q);
    });
  }, [resellers, search, tierFilter, statusFilter]);

  const activeFilterCount =
    (search.trim() ? 1 : 0) + (tierFilter !== "all" ? 1 : 0) + (statusFilter !== "all" ? 1 : 0);

  const clearFilters = () => {
    setSearch("");
    setTierFilter("all");
    setStatusFilter("all");
  };

  const handleOnboard = () => {
    if (!canManageResellers) return;
    setOnboardTouched(true);
    if (!name.trim() || !normalizedSlug || !contactEmail.trim()) {
      toast({
        title: "Missing reseller details",
        description: "Enter agency name, partner slug, and finance contact email.",
        variant: "destructive",
      });
      return;
    }
    if (slugTaken) {
      toast({
        title: "Partner slug already exists",
        description: `The slug "${normalizedSlug}" is already assigned to another reseller.`,
        variant: "destructive",
      });
      return;
    }
    if (!emailValid) {
      toast({
        title: "Invalid finance email",
        description: "Enter a valid email address for partner commission notices.",
        variant: "destructive",
      });
      return;
    }
    if (!feeValid || !bpsValid) {
      toast({
        title: "Invalid commission rates",
        description: "SaaS fee share must be 0–100% and GMV commission must be 0–10,000 bps.",
        variant: "destructive",
      });
      return;
    }
    const created = createResellerPartner(
      {
        name: name.trim(),
        slug: normalizedSlug,
        tier,
        contactEmail: contactEmail.trim(),
        feeSharePct: feeNum,
        gmvBps: bpsNum,
      },
      user.name,
    );
    toast({
      title: "Reseller partner onboarded",
      description: `${created.name} is active with co-branded intake link /apply?partner=${created.slug}.`,
    });
    resetOnboardForm();
    setOnboardDialogOpen(false);
  };

  const handleCopyIntakeLink = (partner: ResellerPartner) => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://platform.alpha1.io";
    const url = buildResellerIntakeUrl(origin, partner.slug);
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => {
          toast({
            title: "Co-branded intake URL copied",
            description: url,
          });
        })
        .catch(() => {
          toast({
            title: "Copy blocked by browser",
            description: `Copy manually: ${url}`,
            variant: "destructive",
          });
        });
    } else {
      toast({
        title: "Clipboard unavailable",
        description: `Copy manually: ${url}`,
      });
    }
  };

  const handleConfirmSettle = () => {
    if (!canManageResellers || !settleTarget) return;
    const paid = settleResellerCommission(settleTarget.id, user.name);
    if (paid <= 0) {
      toast({
        title: "No commission balance due",
        description: `${settleTarget.name} has $0.00 pending settlement.`,
      });
    } else {
      toast({
        title: "Partner commission settled",
        description: `Disbursed ${formatCurrency(paid)} to ${settleTarget.name} and logged to treasury audit.`,
      });
    }
    setSettleTarget(null);
  };

  const handleSavePartnerEdit = () => {
    if (!canManageResellers || !inspectedPartner) return;
    const nextFee = Number(editFeeShare);
    const nextBps = Number(editGmvBps);
    if (!EMAIL_RE.test(editEmail.trim())) {
      toast({
        title: "Invalid finance email",
        description: "Provide a valid contact email before saving.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(nextFee) || nextFee < 0 || nextFee > 100) {
      toast({
        title: "Invalid SaaS fee share",
        description: "Fee share must be between 0% and 100%.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(nextBps) || nextBps < 0 || nextBps > 10000) {
      toast({
        title: "Invalid GMV commission",
        description: "GMV commission must be between 0 and 10,000 bps.",
        variant: "destructive",
      });
      return;
    }
    const updated = updateResellerPartner(
      inspectedPartner.id,
      {
        tier: editTier,
        status: editStatus,
        contactEmail: editEmail.trim(),
        feeSharePct: nextFee,
        gmvBps: nextBps,
      },
      user.name,
    );
    if (updated) {
      toast({
        title: "Partner updated",
        description: `${updated.name} saved (${updated.tier}, ${updated.feeSharePct}% / ${updated.gmvBps} bps, ${updated.status}).`,
      });
    }
  };

  const handleAssignSubTenant = () => {
    if (!canManageResellers || !inspectedPartner || subTenantToAssign === "none") return;
    const ok = assignSubTenantToReseller(inspectedPartner.id, subTenantToAssign, user.name);
    const tName = tenantMap.get(subTenantToAssign)?.name ?? subTenantToAssign;
    if (ok) {
      toast({
        title: "Sub-tenant attributed",
        description: `${tName} is now linked to ${inspectedPartner.name}.`,
      });
      setSubTenantToAssign("none");
    } else {
      toast({
        title: "Already attributed",
        description: `${tName} is already linked to ${inspectedPartner.name}.`,
        variant: "destructive",
      });
    }
  };

  const availableSubTenants = useMemo(() => {
    if (!inspectedPartner) return [];
    const existing = new Set(inspectedPartner.subTenantIds);
    return propTenants.filter((t) => !existing.has(t.id));
  }, [inspectedPartner, propTenants]);

  const handleExport = () => {
    exportToCsv(
      filteredResellers,
      [
        { key: "name", header: "Partner", value: (r) => r.name },
        { key: "slug", header: "Slug", value: (r) => r.slug },
        { key: "email", header: "Finance Email", value: (r) => r.contactEmail },
        { key: "tier", header: "Tier", value: (r) => r.tier },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "subTenants", header: "Sub-Tenants", value: (r) => r.subTenantIds.length },
        { key: "feeShare", header: "Fee Share (%)", value: (r) => r.feeSharePct },
        { key: "gmvBps", header: "GMV Share (bps)", value: (r) => r.gmvBps },
        { key: "pending", header: "Pending Payout (USD)", value: (r) => r.pendingPayoutUsd },
        { key: "lifetime", header: "Lifetime Paid (USD)", value: (r) => r.lifetimePaidUsd },
      ],
      "reseller-commission-ledger.csv",
    );
    recordAudit({
      actor: user.name,
      action: "reseller.ledger_exported",
      target: "reseller-commission-ledger.csv",
      severity: "info",
      detail: `Exported ${filteredResellers.length} reseller partner ledger row(s) to CSV.`,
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
                  summary.pendingPayout > 0
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.pendingPayout > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.activeCount} active partner{summary.activeCount === 1 ? "" : "s"} ·{" "}
                {summary.pendingPayout > 0
                  ? `${formatCurrency(summary.pendingPayout)} pending payout`
                  : "All commissions settled"}
              </span>
              {!canManageResellers ? (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Reseller &amp; Agency Partners
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Manage turnkey prop-firm agencies, broker tech resellers, wholesale fee/GMV pricing tiers, co-branded /apply intake links, and recurring commission settlements.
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
              Export Ledger CSV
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
            {canManageResellers ? (
              <Button
                size="sm"
                onClick={() => setOnboardDialogOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Onboard Partner
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Reseller partner metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "active" ? "all" : "active")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Channel Partners</span>
              <Handshake className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.activeCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {resellers.length} total agenc{resellers.length === 1 ? "y" : "ies"}
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Reseller Sub-Tenants</span>
              <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.totalSubTenants}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Assigned across partner tree
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Channel Monthly GMV</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              ${formatCompact(summary.channelGmv)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tracked for bps rev-share
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pending Partner Payouts</span>
              <Wallet
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.pendingPayout > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.pendingPayout)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Ready for monthly settlement
            </p>
          </div>
        </section>

        {/* ══ Filter Toolbar ══ */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-card p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search partner name, slug, or finance email…"
              className="h-8 ps-8 pe-8 text-xs"
              aria-label="Search reseller partners"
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

          <Select value={tierFilter} onValueChange={(v) => setTierFilter(v as typeof tierFilter)}>
            <SelectTrigger className="h-8 w-[140px] text-xs" aria-label="Filter by tier">
              <SelectValue placeholder="Tier" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tiers</SelectItem>
              <SelectItem value="platinum">Platinum</SelectItem>
              <SelectItem value="gold">Gold</SelectItem>
              <SelectItem value="silver">Silver</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
          >
            <SelectTrigger className="h-8 w-[140px] text-xs" aria-label="Filter by status">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="onboarding">Onboarding</SelectItem>
              <SelectItem value="paused">Paused</SelectItem>
            </SelectContent>
          </Select>

          {activeFilterCount > 0 ? (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="h-8 gap-1 text-xs">
              <X className="h-3.5 w-3.5" />
              Clear ({activeFilterCount})
            </Button>
          ) : null}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Partner Directory &amp; Recurring Commission Ledger</CardTitle>
            <CardDescription>
              Each partner receives a co-branded intake route (/apply?partner=&lt;slug&gt;) that automatically tags new tenant applications into their commission tree.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {filteredResellers.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-12 text-center">
                <Handshake className="h-8 w-8 text-muted-foreground/60" />
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {resellers.length === 0
                      ? "No reseller partners onboarded yet"
                      : "No partners match your current filters"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {resellers.length === 0
                      ? "Onboard an agency or broker tech reseller to generate a co-branded intake link."
                      : "Clear the search or adjust tier/status filters to view the full directory."}
                  </p>
                </div>
                {resellers.length === 0 ? (
                  canManageResellers ? (
                    <Button size="sm" onClick={() => setOnboardDialogOpen(true)}>
                      <Plus className="me-1.5 h-3.5 w-3.5" /> Onboard Partner
                    </Button>
                  ) : null
                ) : (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                )}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-2.5">Agency / Partner</TableHead>
                    <TableHead className="px-2">Tier &amp; Status</TableHead>
                    <TableHead className="px-2">Pricing</TableHead>
                    <TableHead className="px-2 text-end">Firms</TableHead>
                    <TableHead className="px-2 text-end">Est. Comm.</TableHead>
                    <TableHead className="px-2 text-end">Pending</TableHead>
                    <TableHead className="px-2.5 text-end">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredResellers.map((partner) => {
                    const est = computeResellerMonthlyCommission({
                      subTenantMonthlyFeesUsd: partner.subTenantMonthlyFeesUsd,
                      subTenantMonthlyGmvUsd: partner.subTenantMonthlyGmvUsd,
                      feeSharePct: partner.feeSharePct,
                      gmvBps: partner.gmvBps,
                    });
                    return (
                      <TableRow key={partner.id}>
                        <TableCell className="px-2.5 py-2.5">
                          <div className="text-xs font-semibold text-foreground">{partner.name}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            /apply?partner={partner.slug}
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                            {partner.contactEmail}
                          </div>
                        </TableCell>
                        <TableCell className="px-2 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <StatusBadge
                              tone={
                                partner.tier === "platinum"
                                  ? "info"
                                  : partner.tier === "gold"
                                    ? "warning"
                                    : "muted"
                              }
                            >
                              {partner.tier}
                            </StatusBadge>
                            <StatusBadge
                              tone={
                                partner.status === "active"
                                  ? "success"
                                  : partner.status === "paused"
                                    ? "danger"
                                    : "muted"
                              }
                            >
                              {partner.status}
                            </StatusBadge>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {partner.feeSharePct}% SaaS + {partner.gmvBps} bps GMV
                        </TableCell>
                        <TableCell className="text-end font-mono tabular-nums">
                          {partner.subTenantIds.length}
                        </TableCell>
                        <TableCell className="text-end font-mono tabular-nums">
                          {formatCurrency(est.totalCommissionUsd)}
                        </TableCell>
                        <TableCell className="text-end font-mono font-semibold tabular-nums">
                          <div>{formatCurrency(partner.pendingPayoutUsd)}</div>
                          <div className="text-[11px] font-normal text-muted-foreground">
                            Paid YTD: {formatCurrency(partner.lifetimePaidUsd)}
                          </div>
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openInspector(partner)}
                            >
                              <Settings2 className="me-1 h-3 w-3" />
                              Inspect
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleCopyIntakeLink(partner)}
                            >
                              <Copy className="me-1 h-3 w-3" />
                              Intake Link
                            </Button>
                            {canManageResellers ? (
                              <Button
                                size="sm"
                                disabled={partner.pendingPayoutUsd <= 0}
                                onClick={() => setSettleTarget(partner)}
                              >
                                Settle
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
      </PageContent>

      {/* Onboard Partner Dialog */}
      <Dialog open={onboardDialogOpen} onOpenChange={handleOnboardOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">Onboard White-Label Reseller Partner</DialogTitle>
            <DialogDescription>
              Configure wholesale seat/GMV rev-share and mint a co-branded tenant intake link.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="res-name">Partner / Agency Name</Label>
              <Input
                id="res-name"
                placeholder="e.g. Meridian Liquidity Solutions"
                value={name}
                onChange={(e) => {
                  const next = e.target.value;
                  setName(next);
                  if (!slugTouched) setSlug(finalizeSlug(next));
                }}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="res-slug">Intake Link Slug</Label>
                <Input
                  id="res-slug"
                  placeholder="meridian-wl"
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(sanitizeSlugInput(e.target.value));
                  }}
                  onBlur={() => setSlug((s) => finalizeSlug(s))}
                  aria-invalid={onboardTouched && (!normalizedSlug || slugTaken) ? true : undefined}
                />
                {slugTaken ? (
                  <p role="alert" className="text-[11px] font-medium text-destructive">
                    Slug &quot;{normalizedSlug}&quot; is already in use.
                  </p>
                ) : (
                  <p className="font-mono text-[11px] text-muted-foreground">
                    /apply?partner={normalizedSlug || "slug"}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label>Partner Tier</Label>
                <Select
                  value={tier}
                  onValueChange={(v) => handleTierChange(v as ResellerPartner["tier"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="silver">Silver (15% / 5 bps)</SelectItem>
                    <SelectItem value="gold">Gold (18% / 8 bps)</SelectItem>
                    <SelectItem value="platinum">Platinum (22% / 12 bps)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="res-email">Partner Finance Email</Label>
              <Input
                id="res-email"
                type="email"
                placeholder="channel@agency.com"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                aria-invalid={onboardTouched && !emailValid ? true : undefined}
              />
              {onboardTouched && !emailValid ? (
                <p role="alert" className="text-[11px] font-medium text-destructive">
                  Enter a valid finance email address.
                </p>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="res-fee">SaaS Fee Share (%)</Label>
                <Input
                  id="res-fee"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={feeSharePct}
                  onChange={(e) => setFeeSharePct(e.target.value)}
                  aria-invalid={onboardTouched && !feeValid ? true : undefined}
                />
                {onboardTouched && !feeValid ? (
                  <p role="alert" className="text-[11px] font-medium text-destructive">
                    Must be between 0% and 100%.
                  </p>
                ) : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="res-bps">GMV Commission (bps)</Label>
                <Input
                  id="res-bps"
                  type="number"
                  min={0}
                  max={10000}
                  value={gmvBps}
                  onChange={(e) => setGmvBps(e.target.value)}
                  aria-invalid={onboardTouched && !bpsValid ? true : undefined}
                />
                {onboardTouched && !bpsValid ? (
                  <p role="alert" className="text-[11px] font-medium text-destructive">
                    Must be between 0 and 10,000 bps.
                  </p>
                ) : null}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => handleOnboardOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleOnboard}>Create Partner</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Settle Commission AlertDialog */}
      <AlertDialog
        open={!!settleTarget}
        onOpenChange={(open) => {
          if (!open) setSettleTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disburse partner commission payout?</AlertDialogTitle>
            <AlertDialogDescription>
              {settleTarget
                ? `Settle ${formatCurrency(settleTarget.pendingPayoutUsd)} to ${settleTarget.name} (${settleTarget.contactEmail}). The pending balance will reset to $0.00 and a treasury audit entry will be recorded.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmSettle}>
              Confirm Settlement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Partner Inspector Sheet */}
      <Sheet
        open={!!inspectedPartner}
        onOpenChange={(open) => {
          if (!open) setInspectPartnerId(null);
        }}
      >
        <SheetContent size="lg">
          {inspectedPartner ? (
            <>
              <SheetHeader>
                <SheetTitle className="font-serif">{inspectedPartner.name}</SheetTitle>
                <SheetDescription className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                  <span>
                    /apply?partner={inspectedPartner.slug} · Paid YTD:{" "}
                    {formatCurrency(inspectedPartner.lifetimePaidUsd)}
                  </span>
                  <DrawerCopyButton
                    value={`/apply?partner=${inspectedPartner.slug}`}
                    label="Copy link"
                    toastTitle="Referral link copied"
                    variant="ghost"
                    className="h-5 px-1.5 text-[10px]"
                  />
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-5">

              {/* Sub-tenants */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Attributed Sub-Tenants ({inspectedPartner.subTenantIds.length})
                  </h3>
                </div>
                {inspectedPartner.subTenantIds.length === 0 ? (
                  <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                    No sub-tenants attributed to this reseller yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {inspectedPartner.subTenantIds.map((tid) => {
                      const t = tenantMap.get(tid);
                      return (
                        <div
                          key={tid}
                          className="flex items-center justify-between rounded-md border px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">
                              {t?.name ?? tid}
                            </p>
                            <p className="truncate font-mono text-[11px] text-muted-foreground">
                              {t?.domain ?? tid}
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => {
                              setInspectPartnerId(null);
                              navigate("tenant-detail", { id: tid });
                            }}
                          >
                            Open
                            <ExternalLink className="ms-1 h-3 w-3" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {canManageResellers && availableSubTenants.length > 0 ? (
                  <div className="flex items-center gap-2 pt-1">
                    <Select value={subTenantToAssign} onValueChange={setSubTenantToAssign}>
                      <SelectTrigger className="h-8 flex-1 text-xs">
                        <SelectValue placeholder="Assign existing tenant…" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Select a tenant to attribute…</SelectItem>
                        {availableSubTenants.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      disabled={subTenantToAssign === "none"}
                      onClick={handleAssignSubTenant}
                    >
                      Assign
                    </Button>
                  </div>
                ) : null}
              </div>

              <Separator />

              {/* Edit tier / rates / status */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Tier, Rates &amp; Status
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Tier</Label>
                    <Select
                      value={editTier}
                      disabled={!canManageResellers}
                      onValueChange={(v) => {
                        const next = v as ResellerPartner["tier"];
                        setEditTier(next);
                        setEditFeeShare(TIER_DEFAULTS[next].feeSharePct);
                        setEditGmvBps(TIER_DEFAULTS[next].gmvBps);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="silver">Silver (15% / 5 bps)</SelectItem>
                        <SelectItem value="gold">Gold (18% / 8 bps)</SelectItem>
                        <SelectItem value="platinum">Platinum (22% / 12 bps)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Status</Label>
                    <Select
                      value={editStatus}
                      disabled={!canManageResellers}
                      onValueChange={(v) => setEditStatus(v as ResellerPartner["status"])}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="onboarding">Onboarding</SelectItem>
                        <SelectItem value="paused">Paused</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Finance Contact Email</Label>
                  <Input
                    type="email"
                    disabled={!canManageResellers}
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">SaaS Fee Share (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      disabled={!canManageResellers}
                      value={editFeeShare}
                      onChange={(e) => setEditFeeShare(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">GMV Share (bps)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={10000}
                      disabled={!canManageResellers}
                      value={editGmvBps}
                      onChange={(e) => setEditGmvBps(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </div>

              </SheetBody>

              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setInspectPartnerId(null)}>
                  Close
                </Button>
                {canManageResellers ? (
                  <Button size="sm" onClick={handleSavePartnerEdit}>Save Changes</Button>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
