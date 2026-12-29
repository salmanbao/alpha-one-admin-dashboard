"use client";

import * as React from "react";
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Ban,
  Lock,
  MoreVertical,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  formatCompactCurrencyValue,
  formatCurrencyValue,
  useTenantMigrations,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import {
  getTenantAccounts,
  getTenantAffiliates,
  getTenantBreaches,
  getTenantKyc,
  getTenantPayouts,
  getTenantPositions,
  getTenantTraders,
  type Trader,
} from "@/lib/platform/mock-data";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { useSavedViews } from "@/lib/platform/saved-views";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { SavedViewsBar } from "@/components/platform/saved-views-bar";
import {
  TraderExportDrawer,
  type ExportScopeId,
} from "@/components/trading/trader-export-drawer";
import {
  applyTraderStatus,
  effectiveTraderStatus,
  useTraderStatusVersion,
} from "@/modules/trading/trader-store";
import {
  effectiveKycStatus,
  reinitiateKyc,
  requestKyc,
  useKycVersion,
} from "@/modules/kyc/kyc-store";
import { effectiveBreachStatus, useBreachVersion } from "@/modules/risk/breach-store";
import { effectivePayoutStatus, usePayoutVersion } from "@/modules/payouts/payout-store";
import { useKycBlacklistVersion } from "@/lib/kyc-blacklist-store";
import {
  getAddedTenantTraders,
  getParticipantGovernance,
  useParticipantGovernanceVersion,
} from "@/modules/trading/participant-governance-store";
import {
  computeParticipantCohortMetrics,
  computeParticipantProfile,
  filterAndSortParticipants,
  matchesCohortTab,
  PRESET_PARTICIPANT_TAGS,
  type CohortTabId,
  type EnrichedParticipant,
  type ParticipantSortField,
} from "@/modules/trading/participant-desk-logic";
import {
  AddParticipantSheet,
  AuditedSuspendSheet,
  BlacklistParticipantSheet,
  ImpersonateParticipantSheet,
  MessageParticipantSheet,
  ParticipantComplianceDrawer,
  PayoutHoldSheet,
  TagsAndCapSheet,
} from "@/modules/trading/components/participant-governance-drawers";
import {
  StitchButton,
  StitchCard,
  StitchConfirm,
  StitchEmpty,
  StitchKpi,
  StitchPageHeader,
  StitchSheet,
  StitchStateBadge,
  StitchTable,
  type StitchTone,
} from "@/components/stitch/stitch";
import { Checkbox } from "@/components/ui/checkbox";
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
import { recordAudit } from "@/lib/audit";
import { cn } from "@/lib/utils";

function formatMoney(v: number, currency = "USD") {
  return formatCurrencyValue(v, currency);
}

function statusTone(s: string): StitchTone {
  switch (s) {
    case "active":
    case "verified":
      return "positive";
    case "breached":
    case "rejected":
      return "negative";
    case "suspended":
    case "pending":
      return "warning";
    case "invited":
      return "info";
    default:
      return "muted";
  }
}

function CompactSelect({
  value,
  onChange,
  options,
  width,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  width?: string;
  ariaLabel?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        aria-label={ariaLabel}
        className={cn(
          "h-8 rounded-lg bg-card px-2.5 text-xs font-medium text-foreground shadow-sm",
          width ?? "w-36",
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const OPTIONAL_COLUMNS: { id: string; label: string }[] = [
  { id: "status", label: "Status" },
  { id: "accounts", label: "Accounts & Phase" },
  { id: "allocation", label: "Funded Allocation" },
  { id: "compliance", label: "KYC & Tax" },
  { id: "risk", label: "Risk Score" },
  { id: "equityPnl", label: "Equity & P&L" },
  { id: "paidOut", label: "Paid Out" },
];

export function ParticipantsDirectoryPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  useTenantMigrations();
  const { openPanel } = useDetailOverlay();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";

  // Reactive subscriptions to cross-module stores
  const traderStatusVer = useTraderStatusVersion();
  const kycVer = useKycVersion();
  const breachVer = useBreachVersion();
  const payoutVer = usePayoutVersion();
  const govVer = useParticipantGovernanceVersion();
  useKycBlacklistVersion();

  // Filter & sort state
  const [cohort, setCohort] = React.useState<CohortTabId>("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [phaseFilter, setPhaseFilter] = React.useState("all");
  const [countryFilter, setCountryFilter] = React.useState("all");
  const [kycFilter, setKycFilter] = React.useState("all");
  const [riskFilter, setRiskFilter] = React.useState("all");
  const [tagFilter, setTagFilter] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [sortBy, setSortBy] = React.useState<ParticipantSortField>("equity");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("desc");
  const [pageSize, setPageSize] = React.useState(15);

  // Columns popover with click-outside
  const [columnsOpen, setColumnsOpen] = React.useState(false);
  const columnsRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!columnsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (columnsRef.current && !columnsRef.current.contains(e.target as Node)) {
        setColumnsOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [columnsOpen]);

  const [visibleCols, setVisibleCols] = React.useState<Set<string>>(
    () => new Set(["status", "accounts", "allocation", "compliance", "risk", "equityPnl"]),
  );
  const toggleCol = (col: string) =>
    setVisibleCols((prev) => {
      const next = new Set(prev);
      if (next.has(col)) next.delete(col);
      else next.add(col);
      return next;
    });

  // Action sheets & dialogs
  const [addOpen, setAddOpen] = React.useState(false);
  const [inspectId, setInspectId] = React.useState<string | null>(null);
  const [tagsTargets, setTagsTargets] = React.useState<EnrichedParticipant[]>([]);
  const [holdTargets, setHoldTargets] = React.useState<EnrichedParticipant[]>([]);
  const [blacklistTarget, setBlacklistTarget] = React.useState<EnrichedParticipant | null>(null);
  const [suspendTargets, setSuspendTargets] = React.useState<Trader[]>([]);
  const [reactivateTarget, setReactivateTarget] = React.useState<Trader | null>(null);
  const [resetTarget, setResetTarget] = React.useState<Trader | null>(null);
  const [messageTarget, setMessageTarget] = React.useState<Trader | null>(null);
  const [impersonateTarget, setImpersonateTarget] = React.useState<Trader | null>(null);
  const [bulkEmailOpen, setBulkEmailOpen] = React.useState(false);
  const [bulkEmailSubject, setBulkEmailSubject] = React.useState("");
  const [bulkEmailBody, setBulkEmailBody] = React.useState("");
  const [exportDrawerOpen, setExportDrawerOpen] = React.useState(false);
  const [exportDefaultScope, setExportDefaultScope] = React.useState<ExportScopeId>("filtered");

  // Enrich all tenant participants with live multi-account, KYC, tax, breach, payout, and governance data
  const enrichedProfiles = React.useMemo(() => {
    void traderStatusVer;
    void kycVer;
    void breachVer;
    void payoutVer;
    void govVer;

    const baseTraders = getTenantTraders(tid);
    const addedTraders = getAddedTenantTraders(tid);
    const allTraders = [...addedTraders, ...baseTraders];

    const allAccounts = getTenantAccounts(tid);
    const allPositions = getTenantPositions(tid);
    const allKyc = getTenantKyc(tid);
    const allBreaches = getTenantBreaches(tid).map((b) => ({
      ...b,
      status: effectiveBreachStatus(b),
    }));
    const allPayouts = getTenantPayouts(tid).map((p) => ({
      ...p,
      status: effectivePayoutStatus(p),
    }));
    const allAffiliates = getTenantAffiliates(tid);

    return allTraders.map((trader) => {
      const kycRecord = allKyc.find((k) => k.traderId === trader.id);
      return computeParticipantProfile({
        trader,
        effectiveStatus: effectiveTraderStatus(trader),
        accounts: allAccounts.filter((a) => a.traderId === trader.id),
        positions: allPositions.filter((p) => p.traderId === trader.id),
        kycRecord,
        effectiveKycStatus: kycRecord ? effectiveKycStatus(kycRecord) : undefined,
        breaches: allBreaches.filter((b) => b.traderId === trader.id),
        payouts: allPayouts.filter((p) => p.traderId === trader.id),
        affiliates: allAffiliates,
        governance: getParticipantGovernance(trader.id),
      });
    });
  }, [tid, traderStatusVer, kycVer, breachVer, payoutVer, govVer]);

  const allTraders = React.useMemo(
    () => enrichedProfiles.map((p) => p.trader),
    [enrichedProfiles],
  );

  const metrics = React.useMemo(
    () => computeParticipantCohortMetrics(enrichedProfiles),
    [enrichedProfiles],
  );

  const inspectedParticipant = React.useMemo(
    () => (inspectId ? enrichedProfiles.find((p) => p.trader.id === inspectId) ?? null : null),
    [enrichedProfiles, inspectId],
  );

  const countries = React.useMemo(
    () => Array.from(new Set(enrichedProfiles.map((p) => p.trader.country))).sort(),
    [enrichedProfiles],
  );
  const statuses = React.useMemo(
    () => Array.from(new Set(enrichedProfiles.map((p) => p.effectiveStatus))).sort(),
    [enrichedProfiles],
  );
  const availableTags = React.useMemo(() => {
    const set = new Set<string>(PRESET_PARTICIPANT_TAGS);
    for (const p of enrichedProfiles) {
      for (const t of p.tags) set.add(t);
    }
    return Array.from(set).sort();
  }, [enrichedProfiles]);

  const filteredProfiles = React.useMemo(
    () =>
      filterAndSortParticipants(enrichedProfiles, {
        cohort,
        status: statusFilter,
        phase: phaseFilter,
        country: countryFilter,
        kyc: kycFilter,
        risk: riskFilter,
        tag: tagFilter,
        query,
        sortBy,
        sortDir,
      }),
    [
      enrichedProfiles,
      cohort,
      statusFilter,
      phaseFilter,
      countryFilter,
      kycFilter,
      riskFilter,
      tagFilter,
      query,
      sortBy,
      sortDir,
    ],
  );

  const filteredTraders = React.useMemo(
    () => filteredProfiles.map((p) => p.trader),
    [filteredProfiles],
  );

  const filteredIds = React.useMemo(
    () => filteredProfiles.map((p) => p.trader.id),
    [filteredProfiles],
  );
  const selection = useRowSelection("trading-traders", filteredIds);
  const { views, saveView, deleteView } = useSavedViews("trading-traders", user?.id ?? "anon");

  const currentFiltersRecord = {
    cohort,
    status: statusFilter,
    phase: phaseFilter,
    country: countryFilter,
    kyc: kycFilter,
    risk: riskFilter,
    tag: tagFilter,
    q: query,
  };

  const applySavedFilters = (f: Record<string, string>) => {
    setCohort((f.cohort as CohortTabId) || "all");
    setStatusFilter(f.status ?? "all");
    setPhaseFilter(f.phase ?? "all");
    setCountryFilter(f.country ?? "all");
    setKycFilter(f.kyc ?? "all");
    setRiskFilter(f.risk ?? "all");
    setTagFilter(f.tag ?? "all");
    setQuery(f.q ?? "");
  };

  const selectedProfiles = React.useMemo(
    () => filteredProfiles.filter((p) => selection.isSelected(p.trader.id)),
    [filteredProfiles, selection],
  );
  const selectedTraders = React.useMemo(
    () => selectedProfiles.map((p) => p.trader),
    [selectedProfiles],
  );

  const savedExportSegments = React.useMemo(
    () =>
      views.map((v) => {
        const matched = filterAndSortParticipants(enrichedProfiles, {
          cohort: (v.filters.cohort as CohortTabId) || "all",
          status: v.filters.status ?? "all",
          phase: v.filters.phase ?? "all",
          country: v.filters.country ?? "all",
          kyc: v.filters.kyc ?? "all",
          risk: v.filters.risk ?? "all",
          tag: v.filters.tag ?? "all",
          query: v.filters.q ?? "",
          sortBy: "equity",
          sortDir: "desc",
        }).map((p) => p.trader);
        return {
          id: `saved-${v.id}`,
          name: `Saved View: ${v.name}`,
          count: matched.length,
          traders: matched,
        };
      }),
    [views, enrichedProfiles],
  );

  const activeFilterCount =
    (cohort !== "all" ? 1 : 0) +
    (statusFilter !== "all" ? 1 : 0) +
    (phaseFilter !== "all" ? 1 : 0) +
    (countryFilter !== "all" ? 1 : 0) +
    (kycFilter !== "all" ? 1 : 0) +
    (riskFilter !== "all" ? 1 : 0) +
    (tagFilter !== "all" ? 1 : 0) +
    (query.trim() ? 1 : 0);

  const clearAllFilters = () => {
    setCohort("all");
    setStatusFilter("all");
    setPhaseFilter("all");
    setCountryFilter("all");
    setKycFilter("all");
    setRiskFilter("all");
    setTagFilter("all");
    setQuery("");
  };

  const activeFilterSummary = React.useMemo(() => {
    const parts: string[] = [];
    if (cohort !== "all") parts.push(`cohort=${cohort}`);
    if (statusFilter !== "all") parts.push(`status=${statusFilter}`);
    if (phaseFilter !== "all") parts.push(`phase=${phaseFilter}`);
    if (kycFilter !== "all") parts.push(`kyc=${kycFilter}`);
    if (riskFilter !== "all") parts.push(`risk=${riskFilter}`);
    if (tagFilter !== "all") parts.push(`tag=${tagFilter}`);
    if (countryFilter !== "all") parts.push(`country=${countryFilter}`);
    if (query.trim()) parts.push(`q="${query.trim()}"`);
    return parts.length > 0 ? parts.join(", ") : "All participants";
  }, [cohort, statusFilter, phaseFilter, kycFilter, riskFilter, tagFilter, countryFilter, query]);

  const cohortTabs: { id: CohortTabId; label: string; count: number }[] = React.useMemo(
    () => [
      { id: "all", label: "All", count: enrichedProfiles.length },
      { id: "funded", label: "Funded", count: enrichedProfiles.filter((p) => matchesCohortTab(p, "funded")).length },
      { id: "kyc-blocker", label: "KYC / Tax Blocker", count: enrichedProfiles.filter((p) => matchesCohortTab(p, "kyc-blocker")).length },
      { id: "high-risk", label: "High Risk", count: enrichedProfiles.filter((p) => matchesCohortTab(p, "high-risk")).length },
      { id: "payout-hold", label: "Payout Hold", count: enrichedProfiles.filter((p) => matchesCohortTab(p, "payout-hold")).length },
      { id: "cap-alert", label: "Cap ≥ 80%", count: enrichedProfiles.filter((p) => matchesCohortTab(p, "cap-alert")).length },
      { id: "restricted", label: "Suspended / Banned", count: enrichedProfiles.filter((p) => matchesCohortTab(p, "restricted")).length },
    ],
    [enrichedProfiles],
  );

  const caps = getTradingRoleCapabilities(runtime.user);
  const canBulkAct = caps.canMessageTraders || caps.canExportTraders || caps.canManageTraders;

  const handleTriggerKyc = (p: EnrichedParticipant) => {
    const recId = p.kycRecord?.id ?? `kyc-req-${p.trader.id}`;
    if (p.kycRecord) reinitiateKyc(recId, p.trader.name);
    else requestKyc(recId, p.trader.name);
    toast({
      title: "KYC verification requested",
      description: `Verification link dispatched to ${p.trader.email}.`,
    });
  };

  const handleBulkRequestKyc = () => {
    for (const p of selectedProfiles) {
      const recId = p.kycRecord?.id ?? `kyc-req-${p.trader.id}`;
      if (p.kycRecord) reinitiateKyc(recId, p.trader.name);
      else requestKyc(recId, p.trader.name);
    }
    toast({
      title: "Bulk KYC request sent",
      description: `Sent biometric verification prompts to ${selectedProfiles.length} participants.`,
    });
    selection.clear();
  };

  return (
    <div className="flex flex-col gap-5">
      <StitchPageHeader
        icon="badge"
        title={plural(term("trader"))}
        subtitle={`${metrics.totalParticipants.toLocaleString()} ${plural(term("trader")).toLowerCase()} at ${tenant.branding.name} — CRM, caps, KYC/tax & risk.`}
        actions={
          <>
            {caps.canImportTraders ? (
              <StitchButton
                variant="surface"
                icon="upload_file"
                className="whitespace-nowrap"
                onClick={() => navigate("tenant-migration-center")}
              >
                Import
              </StitchButton>
            ) : null}
            {caps.canExportTraders ? (
              <StitchButton
                variant="surface"
                icon="download"
                className="whitespace-nowrap"
                onClick={() => {
                  setExportDefaultScope("filtered");
                  setExportDrawerOpen(true);
                }}
              >
                Export
              </StitchButton>
            ) : null}
            <div ref={columnsRef} className="relative">
              <StitchButton
                variant="surface"
                icon="view_column"
                className="whitespace-nowrap"
                onClick={() => setColumnsOpen((o) => !o)}
              >
                Columns
              </StitchButton>
              {columnsOpen ? (
                <div className="absolute end-0 top-10 z-40 w-48 rounded-xl bg-card p-2 shadow-xl ring-1 ring-border">
                  <p className="px-2 py-1 text-xs font-semibold text-muted-foreground">Visible Columns</p>
                  {OPTIONAL_COLUMNS.map(({ id, label }) => (
                    <label
                      key={id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-muted/60"
                    >
                      <Checkbox
                        checked={visibleCols.has(id)}
                        onCheckedChange={() => toggleCol(id)}
                        className="border-muted-foreground/50"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
            {caps.canManageTraders ? (
              <StitchButton
                variant="primary"
                icon="person_add"
                className="whitespace-nowrap"
                onClick={() => setAddOpen(true)}
              >
                Add {term("trader")}
              </StitchButton>
            ) : null}
          </>
        }
      />

      {/* 4-Card Executive Cohort KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StitchKpi
          icon="group"
          label={`Total ${plural(term("trader"))}`}
          value={metrics.totalParticipants.toLocaleString()}
          hint={`${metrics.activeCount} active · ${metrics.fundedCount} funded`}
          tone="positive"
        />
        <StitchKpi
          icon="account_balance"
          label="Funded Allocation"
          value={formatCompactCurrencyValue(metrics.totalFundedAllocationUsd, currency)}
          hint={
            metrics.capAlertCount > 0
              ? `${metrics.capAlertCount} at ≥80% firm cap`
              : `Paid out ${formatCompactCurrencyValue(metrics.totalPaidOutUsd, currency)}`
          }
          tone={metrics.capAlertCount > 0 ? "warning" : "info"}
        />
        <StitchKpi
          icon="verified_user"
          label="KYC & Tax Readiness"
          value={`${metrics.kycVerifiedPct}%`}
          hint={`${metrics.complianceBlockerCount} with KYC or W-8/W-9 blocker`}
          tone={metrics.complianceBlockerCount > 0 ? "warning" : "positive"}
        />
        <StitchKpi
          icon="gpp_maybe"
          label="Risk & Restrictions"
          value={metrics.highRiskCount.toLocaleString()}
          hint={`${metrics.payoutHoldCount} payout hold · ${metrics.blacklistedCount} blacklisted`}
          tone={metrics.highRiskCount > 0 || metrics.blacklistedCount > 0 ? "negative" : "default"}
        />
      </div>

      {/* Instant Cohort Triage Tabs + Saved Views */}
      <div className="flex flex-col gap-2.5">
        <div
          role="tablist"
          aria-label="Participant cohorts"
          className="flex flex-wrap items-center gap-1.5"
        >
          {cohortTabs.map((t) => {
            const active = cohort === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setCohort(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border/70 bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <span>{t.label}</span>
                <span
                  className={cn(
                    "tabular-nums text-[11px]",
                    active ? "text-primary-foreground/85" : "text-muted-foreground",
                  )}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>

        <SavedViewsBar
          views={views}
          currentFilters={currentFiltersRecord}
          onApply={(v) => applySavedFilters(v.filters)}
          onSave={(name, filters) => {
            saveView(name, filters);
            toast({
              title: "View saved",
              description: `“${name}” has been saved to your participant presets.`,
            });
          }}
          onDelete={deleteView}
        />
      </div>

      {/* Filter & Sort Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border/60 bg-muted/35 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, email, login, tag, ref…"
              className="h-8 w-full rounded-lg border border-border/60 bg-card ps-8 pe-3 text-xs text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-primary"
            />
          </div>
          <CompactSelect
            ariaLabel="Filter by status"
            value={statusFilter}
            onChange={setStatusFilter}
            width="w-32"
            options={[{ value: "all", label: "All statuses" }, ...statuses.map((s) => ({ value: s, label: s }))]}
          />
          <CompactSelect
            ariaLabel="Filter by phase"
            value={phaseFilter}
            onChange={setPhaseFilter}
            width="w-32"
            options={[
              { value: "all", label: "All phases" },
              { value: "phase-1", label: "Phase 1" },
              { value: "phase-2", label: "Phase 2" },
              { value: "funded", label: "Funded" },
              { value: "none", label: "No phase" },
            ]}
          />
          <CompactSelect
            ariaLabel="Filter by KYC"
            value={kycFilter}
            onChange={setKycFilter}
            width="w-32"
            options={[
              { value: "all", label: "All KYC" },
              { value: "verified", label: "KYC Verified" },
              { value: "pending", label: "KYC Pending" },
              { value: "rejected", label: "KYC Rejected" },
              { value: "missing", label: "KYC Missing" },
            ]}
          />
          <CompactSelect
            ariaLabel="Filter by risk tier"
            value={riskFilter}
            onChange={setRiskFilter}
            width="w-32"
            options={[
              { value: "all", label: "All risk" },
              { value: "critical", label: "Critical Risk" },
              { value: "high", label: "High Risk" },
              { value: "elevated", label: "Elevated Risk" },
              { value: "low", label: "Low Risk" },
            ]}
          />
          <CompactSelect
            ariaLabel="Filter by tag"
            value={tagFilter}
            onChange={setTagFilter}
            width="w-36"
            options={[
              { value: "all", label: "All tags" },
              ...availableTags.map((t) => ({ value: t, label: t })),
            ]}
          />
          <CompactSelect
            ariaLabel="Filter by country"
            value={countryFilter}
            onChange={setCountryFilter}
            width="w-32"
            options={[{ value: "all", label: "All countries" }, ...countries.map((c) => ({ value: c, label: c }))]}
          />
          {activeFilterCount > 0 ? (
            <StitchButton variant="ghost" icon="restart_alt" onClick={clearAllFilters}>
              Clear all
            </StitchButton>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-xs">
          <span className="tabular-nums text-muted-foreground" aria-live="polite">
            Showing <strong className="font-semibold text-foreground">{filteredProfiles.length}</strong> of{" "}
            {enrichedProfiles.length} {plural(term("trader")).toLowerCase()}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Sort by</span>
            <CompactSelect
              ariaLabel="Sort participants by"
              value={sortBy}
              onChange={(v) => setSortBy(v as ParticipantSortField)}
              width="w-40"
              options={[
                { value: "equity", label: "Equity" },
                { value: "totalPnl", label: "Total P&L" },
                { value: "allocation", label: "Funded Allocation" },
                { value: "riskScore", label: "Risk Score" },
                { value: "accounts", label: "Linked Accounts" },
                { value: "paidOut", label: "Total Paid Out" },
                { value: "name", label: "Name" },
                { value: "joinedAt", label: "Joined Date" },
              ]}
            />
            <button
              type="button"
              aria-label={`Toggle sort direction (currently ${sortDir})`}
              onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted/60"
            >
              {sortDir === "desc" ? (
                <ArrowDownWideNarrow className="h-3.5 w-3.5" />
              ) : (
                <ArrowUpNarrowWide className="h-3.5 w-3.5" />
              )}
              <span>{sortDir === "desc" ? "Desc" : "Asc"}</span>
            </button>
            <CompactSelect
              ariaLabel="Rows per page"
              value={String(pageSize)}
              onChange={(v) => setPageSize(Number(v))}
              width="w-24"
              options={[
                { value: "10", label: "10 / pg" },
                { value: "15", label: "15 / pg" },
                { value: "25", label: "25 / pg" },
                { value: "50", label: "50 / pg" },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Bulk Governance Actions Bar */}
      {canBulkAct ? (
        <BulkActionsBar count={selection.count} total={filteredProfiles.length} onClear={selection.clear}>
          {caps.canManageTraders ? (
            <>
              <StitchButton
                variant="surface"
                icon="label"
                className="whitespace-nowrap"
                onClick={() => setTagsTargets(selectedProfiles)}
              >
                Tag Selected
              </StitchButton>
              <StitchButton
                variant="surface"
                icon="lock"
                className="whitespace-nowrap"
                onClick={() => setHoldTargets(selectedProfiles)}
              >
                Payout Hold
              </StitchButton>
              <StitchButton
                variant="surface"
                icon="verified_user"
                className="whitespace-nowrap"
                onClick={handleBulkRequestKyc}
              >
                Request KYC
              </StitchButton>
            </>
          ) : null}
          {caps.canMessageTraders ? (
            <StitchButton
              variant="surface"
              icon="mail"
              className="whitespace-nowrap"
              onClick={() => setBulkEmailOpen(true)}
            >
              Email Selected
            </StitchButton>
          ) : null}
          {caps.canExportTraders ? (
            <StitchButton
              variant="surface"
              icon="download"
              className="whitespace-nowrap"
              onClick={() => {
                setExportDefaultScope("selected");
                setExportDrawerOpen(true);
              }}
            >
              Export Selected
            </StitchButton>
          ) : null}
          {caps.canManageTraders ? (
            <StitchButton
              variant="destructive"
              icon="pause_circle"
              className="whitespace-nowrap"
              onClick={() => setSuspendTargets(selectedTraders)}
            >
              Suspend Selected
            </StitchButton>
          ) : null}
        </BulkActionsBar>
      ) : null}

      {/* Main Directory Grid */}
      <StitchCard className="p-0">
        {filteredProfiles.length === 0 ? (
          <StitchEmpty
            icon={enrichedProfiles.length === 0 ? "group_off" : "filter_alt_off"}
            title={
              enrichedProfiles.length === 0
                ? `No ${plural(term("trader")).toLowerCase()} yet`
                : "No participants match your filters"
            }
            body={
              enrichedProfiles.length === 0
                ? `When ${plural(term("trader")).toLowerCase()} join ${tenant.branding.name}, they appear here with linked accounts, allocation caps, KYC/tax readiness, and risk telemetry.`
                : "Try switching back to All cohorts or clearing one of your active filters."
            }
            action={
              enrichedProfiles.length > 0 ? (
                <StitchButton variant="primary" onClick={clearAllFilters}>
                  Reset Filters
                </StitchButton>
              ) : caps.canManageTraders ? (
                <StitchButton variant="primary" onClick={() => setAddOpen(true)}>
                  Add {term("trader")}
                </StitchButton>
              ) : undefined
            }
          />
        ) : (
          <StitchTable
            keyOf={(p) => p.trader.id}
            onRowClick={(p) => openPanel("trader-detail", { id: p.trader.id })}
            rows={filteredProfiles}
            pageSize={pageSize}
            columns={[
              ...(canBulkAct
                ? [
                    {
                      header: (
                        <Checkbox
                          aria-label="Select all participants"
                          checked={selection.isAllSelected(filteredIds)}
                          onCheckedChange={() => selection.toggleAll(filteredIds)}
                          className="border-muted-foreground/50"
                          onClick={(e: React.MouseEvent) => e.stopPropagation()}
                        />
                      ),
                      cell: (p: EnrichedParticipant) => (
                        <Checkbox
                          aria-label={`Select ${p.trader.name}`}
                          checked={selection.isSelected(p.trader.id)}
                          onCheckedChange={() => selection.toggle(p.trader.id)}
                          className="border-muted-foreground/50"
                          onClick={(e: React.MouseEvent) => e.stopPropagation()}
                        />
                      ),
                      className: "w-10",
                    },
                  ]
                : []),
              {
                header: term("trader"),
                cell: (p: EnrichedParticipant) => (
                  <div className="flex max-w-[235px] items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/12 text-[10px] font-bold text-primary">
                      {p.trader.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")
                        .slice(0, 2)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-semibold text-foreground">{p.trader.name}</p>
                        {p.blacklisted ? (
                          <span
                            title="Blacklisted"
                            className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-destructive"
                          >
                            <Ban className="h-3 w-3" /> Banned
                          </span>
                        ) : null}
                        {p.payoutHold ? (
                          <span
                            title={p.payoutHold.reason}
                            className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400"
                          >
                            <Lock className="h-3 w-3" /> Hold
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {p.trader.country}
                        <span aria-hidden="true"> · </span>
                        {p.trader.email}
                        {p.tags.length > 0 ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-foreground/75">{p.tags[0]}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                  </div>
                ),
              },
              ...(visibleCols.has("status")
                ? [
                    {
                      header: "Status",
                      cell: (p: EnrichedParticipant) => (
                        <StitchStateBadge
                          state={p.blacklisted ? "blacklisted" : p.effectiveStatus}
                          tone={p.blacklisted ? "negative" : statusTone(p.effectiveStatus)}
                          meaning={`${p.effectiveStatus} participant`}
                        />
                      ),
                    },
                  ]
                : []),
              ...(visibleCols.has("accounts")
                ? [
                    {
                      header: "Accounts",
                      cell: (p: EnrichedParticipant) => (
                        <div className="whitespace-nowrap">
                          <p className="text-xs font-medium tabular-nums text-foreground">
                            {p.accountCount} {p.accountCount === 1 ? "acct" : "accts"}
                            {p.fundedAccountCount > 0 ? (
                              <span className="text-primary"> · {p.fundedAccountCount}F</span>
                            ) : null}
                          </p>
                          <p className="text-[11px] capitalize text-muted-foreground">
                            {(p.trader.challengePhase ?? "none").replace("-", " ")}
                          </p>
                        </div>
                      ),
                    },
                  ]
                : []),
              ...(visibleCols.has("allocation")
                ? [
                    {
                      header: "Allocation",
                      cell: (p: EnrichedParticipant) => (
                        <div className="w-24">
                          <div className="flex items-baseline justify-between text-xs tabular-nums">
                            <span className="font-semibold text-foreground">
                              {p.fundedAllocationUsd > 0
                                ? formatCompactCurrencyValue(p.fundedAllocationUsd, currency)
                                : "—"}
                            </span>
                            <span
                              className={cn(
                                "text-[11px]",
                                p.isCapExceeded
                                  ? "font-semibold text-destructive"
                                  : p.isCapWarning
                                    ? "font-semibold text-amber-700 dark:text-amber-400"
                                    : "text-muted-foreground",
                              )}
                            >
                              {p.fundedAllocationUsd > 0
                                ? `${p.allocationUtilizationPct}%`
                                : formatCompactCurrencyValue(p.allocationCapUsd, currency)}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                p.isCapExceeded
                                  ? "bg-destructive"
                                  : p.isCapWarning
                                    ? "bg-amber-500"
                                    : "bg-primary",
                              )}
                              style={{ width: `${Math.min(100, p.allocationUtilizationPct)}%` }}
                            />
                          </div>
                        </div>
                      ),
                    },
                  ]
                : []),
              ...(visibleCols.has("compliance")
                ? [
                    {
                      header: "KYC & Tax",
                      cell: (p: EnrichedParticipant) => (
                        <div className="whitespace-nowrap text-xs">
                          <p
                            className={cn(
                              "font-medium capitalize",
                              p.kycStatus === "verified"
                                ? "text-primary"
                                : p.kycStatus === "rejected"
                                  ? "text-destructive"
                                  : "text-amber-700 dark:text-amber-400",
                            )}
                          >
                            KYC {p.kycStatus}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {p.taxFormType} · <span className="capitalize">{p.taxFormStatus}</span>
                          </p>
                        </div>
                      ),
                    },
                  ]
                : []),
              ...(visibleCols.has("risk")
                ? [
                    {
                      header: "Risk",
                      cell: (p: EnrichedParticipant) => (
                        <div className="whitespace-nowrap text-xs">
                          <p
                            className={cn(
                              "font-semibold tabular-nums capitalize",
                              p.riskTier === "critical" || p.riskTier === "high"
                                ? "text-destructive"
                                : p.riskTier === "elevated"
                                  ? "text-amber-700 dark:text-amber-400"
                                  : "text-foreground",
                            )}
                          >
                            {p.riskScore} · {p.riskTier}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {p.fraudSignals.length > 0
                              ? `${p.fraudSignals.length} signal${p.fraudSignals.length > 1 ? "s" : ""}`
                              : p.payoutEligible
                                ? "Clear"
                                : "Gate held"}
                          </p>
                        </div>
                      ),
                    },
                  ]
                : []),
              ...(visibleCols.has("equityPnl")
                ? [
                    {
                      header: "Equity / P&L",
                      cell: (p: EnrichedParticipant) => (
                        <div className="whitespace-nowrap text-end tabular-nums">
                          <p className="text-xs font-medium text-foreground">
                            {formatMoney(p.trader.equity, currency)}
                          </p>
                          <p
                            className={cn(
                              "text-[11px] font-semibold",
                              p.trader.totalPnl >= 0 ? "text-primary" : "text-destructive",
                            )}
                          >
                            {p.trader.totalPnl >= 0 ? "+" : ""}
                            {formatMoney(p.trader.totalPnl, currency)}
                          </p>
                        </div>
                      ),
                      numeric: true,
                    },
                  ]
                : []),
              ...(visibleCols.has("paidOut")
                ? [
                    {
                      header: "Paid Out",
                      cell: (p: EnrichedParticipant) => (
                        <span className="whitespace-nowrap tabular-nums text-foreground">
                          {p.totalPaidOutUsd > 0 ? formatMoney(p.totalPaidOutUsd, currency) : "—"}
                        </span>
                      ),
                      numeric: true,
                    },
                  ]
                : []),
              {
                header: "",
                cell: (p: EnrichedParticipant) => (
                  <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      title="Compliance & Risk Snapshot"
                      aria-label={`Inspect compliance for ${p.trader.name}`}
                      onClick={() => setInspectId(p.trader.id)}
                      className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-primary"
                    >
                      <ShieldCheck className="h-4 w-4" />
                    </button>
                    <ParticipantRowMenu
                      participant={p}
                      canManage={caps.canManageTraders}
                      canMessage={caps.canMessageTraders}
                      canImpersonate={caps.canImpersonateTrader}
                      onInspectCompliance={() => setInspectId(p.trader.id)}
                      onManageTags={() => setTagsTargets([p])}
                      onPayoutHold={() => setHoldTargets([p])}
                      onRequestKyc={() => handleTriggerKyc(p)}
                      onProvisionAccount={() => navigate("trading-add-account")}
                      onBlacklist={() => setBlacklistTarget(p)}
                      onSuspend={() => setSuspendTargets([p.trader])}
                      onReactivate={() => setReactivateTarget(p.trader)}
                      onReset={() => setResetTarget(p.trader)}
                      onMessage={() => setMessageTarget(p.trader)}
                      onImpersonate={() => setImpersonateTarget(p.trader)}
                    />
                  </div>
                ),
                className: "w-16",
              },
            ]}
          />
        )}
      </StitchCard>

      {/* ── Wired Governance Sheets & Dialogs ── */}
      <ParticipantComplianceDrawer
        participant={inspectedParticipant}
        currency={currency}
        canManage={caps.canManageTraders}
        onClose={() => setInspectId(null)}
        onOpenFullProfile={(id) => openPanel("trader-detail", { id })}
        onOpenAccountConfig={(accountId) => navigate("account-configuration", { id: accountId })}
        onOpenTags={(p) => setTagsTargets([p])}
        onOpenPayoutHold={(p) => setHoldTargets([p])}
        onOpenBlacklist={(p) => setBlacklistTarget(p)}
      />

      <TagsAndCapSheet
        targets={tagsTargets}
        onClose={() => {
          setTagsTargets([]);
          if (tagsTargets.length > 1) selection.clear();
        }}
      />

      <PayoutHoldSheet
        targets={holdTargets}
        onClose={() => {
          setHoldTargets([]);
          if (holdTargets.length > 1) selection.clear();
        }}
      />

      <BlacklistParticipantSheet
        target={blacklistTarget}
        onClose={() => setBlacklistTarget(null)}
      />

      <AuditedSuspendSheet
        targets={suspendTargets}
        onClose={() => setSuspendTargets([])}
        onDone={() => {
          if (suspendTargets.length > 1) selection.clear();
        }}
      />

      <AddParticipantSheet
        open={addOpen}
        onOpenChange={setAddOpen}
        tenantId={tid}
        termLabel={term("trader")}
        existingEmails={allTraders.map((t) => t.email)}
      />

      <TraderExportDrawer
        open={exportDrawerOpen}
        onOpenChange={setExportDrawerOpen}
        allTraders={allTraders}
        filteredTraders={filteredTraders}
        selectedTraders={selectedTraders}
        visibleDirectoryCols={visibleCols}
        defaultScope={exportDefaultScope}
        activeFilterSummary={activeFilterSummary}
        savedSegments={savedExportSegments}
        sourceLabel="Participants Directory"
      />

      <StitchConfirm
        open={Boolean(reactivateTarget)}
        onOpenChange={(o) => !o && setReactivateTarget(null)}
        icon="play_circle"
        title={`Reactivate ${reactivateTarget?.name ?? "participant"}?`}
        body="Trading access will be restored immediately. Any previously breached accounts remain in their current state. This action is logged."
        confirmLabel="Reactivate"
        destructive={false}
        onConfirm={() => {
          if (reactivateTarget) applyTraderStatus(reactivateTarget.id, "active");
          toast({
            title: "Participant reactivated",
            description: `${reactivateTarget?.name} can trade again.`,
          });
        }}
      />

      <StitchConfirm
        open={Boolean(resetTarget)}
        onOpenChange={(o) => !o && setResetTarget(null)}
        icon="lock_reset"
        title="Reset portal password?"
        body={`A new temporary password will be emailed to ${resetTarget?.email ?? "the participant"}. The previous password stops working immediately.`}
        confirmLabel="Send Reset Email"
        destructive={false}
        onConfirm={() => {
          if (resetTarget) {
            recordAudit({
              action: "trader.password.reset",
              entity: "trader",
              entityId: resetTarget.id,
              summary: `Sent portal password reset to ${resetTarget.email}`,
              module: "trading",
            });
          }
          toast({ title: "Reset email sent", description: resetTarget?.email });
        }}
      />

      <MessageParticipantSheet target={messageTarget} onClose={() => setMessageTarget(null)} />
      <ImpersonateParticipantSheet target={impersonateTarget} onClose={() => setImpersonateTarget(null)} />

      <StitchSheet
        open={bulkEmailOpen}
        onOpenChange={setBulkEmailOpen}
        icon="mail"
        title={`Email ${selection.count} selected ${plural(term("trader")).toLowerCase()}`}
        description="Delivered to selected participants' registered email addresses and portal inbox."
        footer={
          <>
            <StitchButton variant="surface" onClick={() => setBulkEmailOpen(false)}>Cancel</StitchButton>
            <StitchButton
              variant="primary"
              icon="send"
              disabled={!bulkEmailSubject.trim() || !bulkEmailBody.trim()}
              onClick={() => {
                recordAudit({
                  action: "trader.bulk_email",
                  entity: "trader",
                  entityId: `bulk-${selection.count}`,
                  summary: `Sent bulk email "${bulkEmailSubject.trim()}" to ${selection.count} participants.`,
                  module: "trading",
                });
                toast({
                  title: "Bulk email sent",
                  description: `Delivered to ${selection.count} selected participants.`,
                });
                setBulkEmailSubject("");
                setBulkEmailBody("");
                setBulkEmailOpen(false);
                selection.clear();
              }}
            >
              Send to {selection.count}
            </StitchButton>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Subject</Label>
            <Input
              className="stitch-input"
              value={bulkEmailSubject}
              onChange={(e) => setBulkEmailSubject(e.target.value)}
              placeholder="Important compliance or payout schedule update…"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Message</Label>
            <Textarea
              className="stitch-input min-h-28"
              value={bulkEmailBody}
              onChange={(e) => setBulkEmailBody(e.target.value)}
              placeholder="Write your message to selected participants…"
            />
          </div>
        </div>
      </StitchSheet>
    </div>
  );
}

/* ── Row Kebab Menu ─────────────────────────────────────────── */

function ParticipantRowMenu({
  participant,
  canManage,
  canMessage,
  canImpersonate,
  onInspectCompliance,
  onManageTags,
  onPayoutHold,
  onRequestKyc,
  onProvisionAccount,
  onBlacklist,
  onSuspend,
  onReactivate,
  onReset,
  onMessage,
  onImpersonate,
}: {
  participant: EnrichedParticipant;
  canManage: boolean;
  canMessage: boolean;
  canImpersonate: boolean;
  onInspectCompliance: () => void;
  onManageTags: () => void;
  onPayoutHold: () => void;
  onRequestKyc: () => void;
  onProvisionAccount: () => void;
  onBlacklist: () => void;
  onSuspend: () => void;
  onReactivate: () => void;
  onReset: () => void;
  onMessage: () => void;
  onImpersonate: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const { openPanel } = useDetailOverlay();
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const { trader, effectiveStatus } = participant;
  const suspended = effectiveStatus === "suspended" || effectiveStatus === "breached";

  const items: { label: string; action: () => void; danger?: boolean }[] = [
    { label: "View Full 360° Profile", action: () => openPanel("trader-detail", { id: trader.id }) },
    { label: "Compliance & Risk Snapshot", action: onInspectCompliance },
    { label: "Open Profile in New Tab", action: () => openViewInNewTab("trader-detail", { id: trader.id }) },
    ...(canManage
      ? [
          { label: "Tags & Allocation Cap", action: onManageTags },
          {
            label: participant.payoutHold ? "Release / Edit Payout Hold" : "Place Payout Hold",
            action: onPayoutHold,
          },
          { label: "Request KYC Verification", action: onRequestKyc },
          { label: "Provision Account", action: onProvisionAccount },
          { label: "Reset Password", action: onReset },
        ]
      : []),
    ...(canMessage ? [{ label: "Message Participant", action: onMessage }] : []),
    ...(canImpersonate ? [{ label: "View as Participant", action: onImpersonate, danger: true }] : []),
    ...(canManage
      ? [
          suspended
            ? { label: "Reactivate Access", action: onReactivate }
            : { label: "Suspend Access", action: onSuspend, danger: true },
          {
            label: participant.blacklisted ? "Remove Blacklist" : "Blacklist Participant",
            action: onBlacklist,
            danger: !participant.blacklisted,
          },
        ]
      : []),
  ];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`Actions for ${trader.name}`}
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {open ? (
        <div className="absolute end-0 top-9 z-40 w-52 overflow-hidden rounded-xl bg-card py-1 shadow-xl ring-1 ring-border">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              onClick={() => {
                setOpen(false);
                it.action();
              }}
              className={cn(
                "flex w-full items-center px-3 py-2 text-start text-xs font-medium transition-colors hover:bg-muted/60",
                it.danger ? "text-destructive" : "text-foreground/85 hover:text-foreground",
              )}
            >
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
