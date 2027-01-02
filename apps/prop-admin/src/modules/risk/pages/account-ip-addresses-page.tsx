"use client";

/**
 * Account IP Addresses Page — IP Forensics & Multi-Account Linkage Desk
 * (`?view=account-ip-addresses`).
 *
 * Replaces toast-only stubs and duplicate search bars with:
 * - Cross-trader vs. same-trader shared-IP linkage clustering
 * - KYC-country vs. login-IP geo-mismatch detection (passing-service risk)
 * - Dedicated VPS allowlisting & flagged pre-payout review postures
 * - Live two-way sync with `kyc-blacklist-store` (`type: "ip_address"`)
 * - Persisted manual IP records, bulk actions, RBAC gating (`risk.configure`),
 *   and one-click Risk Case escalation
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  Globe,
  Lock,
  MapPin,
  Network,
  Plus,
  RotateCcw,
  Search,
  Server,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { buildIpRecords, type TriState } from "@/lib/ip-records";
import {
  addBlacklistEntry,
  getKycBlacklistState,
  removeBlacklistEntry,
  useKycBlacklistVersion,
} from "@/lib/kyc-blacklist-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import { createRiskCase } from "../risk-case-store";
import {
  DEFAULT_IP_SURVEILLANCE_POLICY,
  buildAccountIpReport,
  buildAccountIpsCsvRows,
  filterAndSortAccountIps,
  networkClassLabel,
  postureLabel,
  validateIpActionNote,
  validateIpPolicy,
  validateManualIpInput,
  type AccountIpEnrichedRecord,
  type IpNetworkClass,
  type IpOverlapFilter,
  type IpPosture,
  type IpRiskTier,
  type IpSortKey,
  type IpSurveillancePolicy,
} from "../account-ip-addresses-logic";
import {
  addManualIpRecord,
  attachIpRiskCase,
  clearIpPosture,
  removeManualIpRecord,
  resetIpSurveillancePolicy,
  setIpPosture,
  updateIpSurveillancePolicy,
  useAccountIpOpsState,
} from "../account-ip-addresses-ops-store";

function tierTone(
  tier: IpRiskTier,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (tier) {
    case "critical":
      return "danger";
    case "high":
      return "warning";
    case "medium":
      return "info";
    case "low":
    default:
      return "success";
  }
}

function networkTone(
  nc: IpNetworkClass,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (nc) {
    case "vpn_proxy":
      return "danger";
    case "vps_hosting":
      return "warning";
    case "mobile":
      return "info";
    case "residential":
    default:
      return "muted";
  }
}

function postureTone(
  p: IpPosture,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (p) {
    case "blacklisted":
      return "danger";
    case "flagged_review":
      return "warning";
    case "allowlisted_vps":
      return "success";
    case "normal":
    default:
      return "muted";
  }
}

function phaseLabel(phase: string): string {
  if (phase === "funded") return "Funded";
  if (phase === "phase-2") return "Phase 2";
  if (phase === "phase-1") return "Phase 1";
  return phase;
}

export function AccountIpAddressesPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const blacklistVersion = useKycBlacklistVersion();
  const ops = useAccountIpOpsState();

  const baseRecords = useMemo(() => buildIpRecords(tid), [tid]);
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);

  const tenantManualRecords = useMemo(
    () => ops.manualRecords.filter((m) => m.tenantId === tid),
    [ops.manualRecords, tid],
  );

  const blacklistEntries = useMemo(() => {
    void blacklistVersion;
    return getKycBlacklistState().entries;
  }, [blacklistVersion]);

  const blacklistedIps = useMemo(() => {
    const s = new Set<string>();
    for (const e of blacklistEntries) {
      if (e.type === "ip_address") s.add(e.value.trim().toLowerCase());
    }
    return s;
  }, [blacklistEntries]);

  const report = useMemo(
    () =>
      buildAccountIpReport({
        baseRecords,
        manualRecords: tenantManualRecords,
        accounts,
        traders,
        blacklistedIps,
        overridesByIp: ops.overridesByIp,
        policy: ops.policy,
      }),
    [
      baseRecords,
      tenantManualRecords,
      accounts,
      traders,
      blacklistedIps,
      ops.overridesByIp,
      ops.policy,
    ],
  );

  const uniqueCountries = useMemo(() => {
    const s = new Set<string>();
    for (const r of report.records) s.add(r.country);
    return Array.from(s).sort();
  }, [report.records]);

  // Unified filters & sort
  const [search, setSearch] = useState("");
  const [countryFilter, setCountryFilter] = useState("all");
  const [networkFilter, setNetworkFilter] = useState<"all" | IpNetworkClass>("all");
  const [overlapFilter, setOverlapFilter] = useState<IpOverlapFilter>("all");
  const [postureFilter, setPostureFilter] = useState<"all" | IpPosture>("all");
  const [tierFilter, setTierFilter] = useState<"all" | IpRiskTier>("all");
  const [geoMismatchOnly, setGeoMismatchOnly] = useState(false);
  const [sortKey, setSortKey] = useState<IpSortKey>("risk_desc");

  const filtered = useMemo(
    () =>
      filterAndSortAccountIps(report.records, {
        search,
        country: countryFilter,
        networkClass: networkFilter,
        overlap: overlapFilter,
        geoMismatchOnly,
        posture: postureFilter,
        riskTier: tierFilter,
        sortKey,
      }),
    [
      report.records,
      search,
      countryFilter,
      networkFilter,
      overlapFilter,
      geoMismatchOnly,
      postureFilter,
      tierFilter,
      sortKey,
    ],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    countryFilter !== "all" ||
    networkFilter !== "all" ||
    overlapFilter !== "all" ||
    postureFilter !== "all" ||
    tierFilter !== "all" ||
    geoMismatchOnly ||
    sortKey !== "risk_desc";

  function clearFilters() {
    setSearch("");
    setCountryFilter("all");
    setNetworkFilter("all");
    setOverlapFilter("all");
    setPostureFilter("all");
    setTierFilter("all");
    setGeoMismatchOnly(false);
    setSortKey("risk_desc");
  }

  // Selection for bulk actions (DataTable uses string[])
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedRecords = useMemo(
    () => filtered.filter((r) => selectedIdSet.has(r.id)),
    [filtered, selectedIdSet],
  );

  // Dialog states
  const [inspectId, setInspectId] = useState<string | null>(null);

  const [postureTargets, setPostureTargets] = useState<string[]>([]); // normalized unique IP strings
  const [postureChoice, setPostureChoice] = useState<
    "allowlisted_vps" | "flagged_review" | "blacklisted"
  >("flagged_review");
  const [postureNote, setPostureNote] = useState("");
  const [postureError, setPostureError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [formAccountId, setFormAccountId] = useState("");
  const [formIp, setFormIp] = useState("");
  const [formCity, setFormCity] = useState("");
  const [formCountry, setFormCountry] = useState("");
  const [formLat, setFormLat] = useState("");
  const [formLng, setFormLng] = useState("");
  const [formIsProxy, setFormIsProxy] = useState<TriState>("unknown");
  const [formIsHosting, setFormIsHosting] = useState<TriState>("unknown");
  const [formIsMobile, setFormIsMobile] = useState<TriState>("unknown");
  const [formNote, setFormNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyDraft, setPolicyDraft] = useState<IpSurveillancePolicy>(ops.policy);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const inspectedRecord = useMemo(
    () => report.records.find((r) => r.id === inspectId) ?? null,
    [report.records, inspectId],
  );

  function openPostureDialog(
    ips: string[],
    defaultAction: "allowlisted_vps" | "flagged_review" | "blacklisted",
    existingNote = "",
  ) {
    const uniqueIps = Array.from(new Set(ips.map((ip) => ip.trim()).filter(Boolean)));
    if (uniqueIps.length === 0) return;
    setPostureTargets(uniqueIps);
    setPostureChoice(defaultAction);
    setPostureNote(existingNote);
    setPostureError(null);
  }

  function removeIpFromKycBlacklist(ip: string) {
    const matches = getKycBlacklistState().entries.filter(
      (e) =>
        e.type === "ip_address" &&
        e.value.trim().toLowerCase() === ip.trim().toLowerCase(),
    );
    for (const m of matches) {
      removeBlacklistEntry(m.id);
    }
  }

  function handleSavePosture() {
    if (!canConfigure || postureTargets.length === 0) return;
    const err = validateIpActionNote(postureNote);
    if (err) {
      setPostureError(err);
      return;
    }
    const cleanNote = postureNote.trim();

    for (const ip of postureTargets) {
      if (postureChoice === "blacklisted") {
        // Sync directly with kyc-blacklist-store
        addBlacklistEntry({
          type: "ip_address",
          value: ip,
          reason: cleanNote,
          actor,
        });
      } else {
        removeIpFromKycBlacklist(ip);
      }
      setIpPosture({
        ipAddress: ip,
        posture: postureChoice,
        note: cleanNote,
        actor,
      });
    }

    toast({
      title: `Updated ${postureTargets.length} IP${postureTargets.length === 1 ? "" : "s"}`,
      description:
        postureChoice === "blacklisted"
          ? "Blacklisted and synced live with KYC Blacklist."
          : `Set posture to ${postureLabel(postureChoice)} with audit rationale.`,
    });
    setPostureTargets([]);
    setPostureNote("");
    setPostureError(null);
    setSelectedIds([]);
  }

  function handleResetPosture(ip: string) {
    if (!canConfigure) return;
    removeIpFromKycBlacklist(ip);
    clearIpPosture(ip, actor);
    setPostureTargets([]);
    setPostureNote("");
    setPostureError(null);
    toast({
      title: "IP posture cleared",
      description: `${ip} restored to Normal and removed from KYC IP blacklist.`,
    });
  }

  function handleEscalateToCase(record: AccountIpEnrichedRecord) {
    if (!canConfigure) return;
    if (record.escalatedCaseId) {
      navigate("risk-cases");
      return;
    }
    const created = createRiskCase(tid, {
      severity:
        record.riskTier === "critical" || record.sharedDistinctTradersCount >= 2
          ? "critical"
          : "high",
      traderId: record.traderId,
      traderName: record.traderName,
      signal:
        record.sharedDistinctTradersCount >= 2
          ? "Cross-trader shared IP cluster"
          : record.isGeoMismatch
            ? "IP vs KYC country mismatch"
            : "Suspicious proxy / datacenter IP",
      signalDetail: `IP ${record.ipAddress} (${record.asn} ${record.ispOrg}) on ${record.accountLogin}. Signals: ${record.signals.join("; ") || "Manual review"}.`,
    });
    attachIpRiskCase(record.ipAddress, created.id, actor);
    toast({
      title: "Escalated to Risk Case",
      description: `Created ${created.id} for IP ${record.ipAddress}.`,
    });
  }

  function openAddDialog() {
    setFormAccountId("");
    setFormIp("");
    setFormCity("");
    setFormCountry("");
    setFormLat("");
    setFormLng("");
    setFormIsProxy("unknown");
    setFormIsHosting("unknown");
    setFormIsMobile("unknown");
    setFormNote("");
    setFormError(null);
    setAddOpen(true);
  }

  function handleAddManualIp() {
    if (!canConfigure) return;
    const err = validateManualIpInput({
      accountId: formAccountId,
      ipAddress: formIp,
      city: formCity,
      country: formCountry,
      latitude: formLat,
      longitude: formLng,
    });
    if (err) {
      setFormError(err);
      return;
    }
    const entry = addManualIpRecord(
      {
        tenantId: tid,
        accountId: formAccountId,
        ipAddress: formIp.trim(),
        city: formCity.trim(),
        country: formCountry.trim(),
        latitude: formLat.trim() ? Number(formLat) : 0,
        longitude: formLng.trim() ? Number(formLng) : 0,
        isProxy: formIsProxy,
        isHosting: formIsHosting,
        isMobile: formIsMobile,
        note: formNote.trim(),
        addedBy: actor,
      },
      actor,
    );
    setAddOpen(false);
    toast({
      title: "Manual IP saved",
      description: `${entry.ipAddress} persisted and added to linkage clustering.`,
    });
  }

  function handleDeleteManualIp(record: AccountIpEnrichedRecord) {
    if (!canConfigure || !record.isManual) return;
    removeManualIpRecord(record.id, actor);
    setSelectedIds((prev) => prev.filter((id) => id !== record.id));
    if (inspectId === record.id) setInspectId(null);
    toast({
      title: "Manual IP removed",
      description: `${record.ipAddress} deleted from manual entries.`,
    });
  }

  function openPolicyDialog() {
    setPolicyDraft(ops.policy);
    setPolicyError(null);
    setPolicyOpen(true);
  }

  function handleSavePolicy() {
    if (!canConfigure) return;
    const err = validateIpPolicy(policyDraft);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateIpSurveillancePolicy(policyDraft, actor);
    setPolicyOpen(false);
    setPolicyError(null);
    toast({
      title: "IP policy updated",
      description: `Geo-mismatch ${policyDraft.flagGeoMismatch ? "ON" : "OFF"} · High ≥${policyDraft.highScoreThreshold} · Critical ≥${policyDraft.criticalScoreThreshold}.`,
    });
  }

  function handleResetPolicy() {
    if (!canConfigure) return;
    resetIpSurveillancePolicy(actor);
    setPolicyDraft(DEFAULT_IP_SURVEILLANCE_POLICY);
    setPolicyError(null);
    toast({
      title: "IP policy reset",
      description: "Restored default IP surveillance thresholds.",
    });
  }

  function handleExportCsv() {
    const rows = buildAccountIpsCsvRows(filtered);
    exportToCsv(`account-ip-addresses-${tid}.csv`, rows);
    toast({
      title: "Exported CSV",
      description: `${rows.length} IP record(s) exported.`,
    });
  }

  const columns: Column<AccountIpEnrichedRecord>[] = [
    {
      key: "trader",
      header: "Account & Trader",
      cell: (r) => (
        <div className="space-y-0.5">
          <button
            type="button"
            className="block text-left font-mono text-xs font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
            onClick={(e) => {
              e.stopPropagation();
              navigate("trader-detail", { id: r.traderId });
            }}
          >
            {r.accountLogin}
          </button>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>{r.traderName}</span>
            <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
              {phaseLabel(r.phase)}
            </Badge>
            {r.isManual ? (
              <Badge variant="secondary" className="px-1 py-0 text-[9px]">
                Manual
              </Badge>
            ) : null}
          </div>
        </div>
      ),
      sortValue: (r) => r.accountLogin,
    },
    {
      key: "ip",
      header: "IP & Network",
      cell: (r) => (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-semibold">{r.ipAddress}</span>
            <StatusBadge tone={networkTone(r.networkClass)}>
              {networkClassLabel(r.networkClass)}
            </StatusBadge>
          </div>
          <div className="max-w-[200px] truncate text-[10px] text-muted-foreground">
            {r.asn} · {r.ispOrg}
          </div>
        </div>
      ),
      sortValue: (r) => r.ipAddress,
    },
    {
      key: "geo",
      header: "Geo & KYC Match",
      cell: (r) => (
        <div className="space-y-0.5 text-xs">
          <div className="font-medium">
            {r.city}, {r.country}
          </div>
          {r.isGeoMismatch ? (
            <div className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-3 w-3" />
              Geo-Mismatch (KYC: {r.kycCountryCode})
            </div>
          ) : (
            <div className="text-[10px] text-muted-foreground">
              Matches KYC ({r.kycCountryCode})
            </div>
          )}
        </div>
      ),
      sortValue: (r) => (r.isGeoMismatch ? 1 : 0),
    },
    {
      key: "overlap",
      header: "Linkage / Overlap",
      cell: (r) =>
        r.sharedDistinctTradersCount >= 2 ? (
          <StatusBadge tone="danger">
            Cross-Trader ({r.sharedDistinctTradersCount} / {r.sharedAccountsCount} accts)
          </StatusBadge>
        ) : r.sharedAccountsCount >= 2 ? (
          <StatusBadge tone="info">
            Same-Trader ({r.sharedAccountsCount} accts)
          </StatusBadge>
        ) : (
          <StatusBadge tone="muted">Unique</StatusBadge>
        ),
      sortValue: (r) => r.sharedDistinctTradersCount * 10 + r.sharedAccountsCount,
    },
    {
      key: "risk",
      header: "Risk & Posture",
      cell: (r) => (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-semibold tabular-nums">
              {r.riskScore}/100
            </span>
            <StatusBadge tone={tierTone(r.riskTier)}>{r.riskTier}</StatusBadge>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {r.posture !== "normal" ? (
              <StatusBadge tone={postureTone(r.posture)}>
                {postureLabel(r.posture)}
              </StatusBadge>
            ) : null}
            {r.escalatedCaseId ? (
              <button
                type="button"
                className="inline-flex items-center gap-0.5 font-mono text-[10px] text-amber-700 hover:underline dark:text-amber-400"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("risk-cases");
                }}
              >
                <ShieldAlert className="h-3 w-3" />
                {r.escalatedCaseId}
              </button>
            ) : null}
          </div>
        </div>
      ),
      sortValue: (r) => r.riskScore,
    },
    {
      key: "actions",
      header: "Actions",
      numeric: true,
      cell: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setInspectId(r.id);
            }}
          >
            <Eye className="h-3.5 w-3.5" />
            Inspect
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            disabled={!canConfigure}
            onClick={(e) => {
              e.stopPropagation();
              openPostureDialog(
                [r.ipAddress],
                r.posture === "allowlisted_vps"
                  ? "allowlisted_vps"
                  : r.riskTier === "critical"
                    ? "blacklisted"
                    : "flagged_review",
                r.postureNote ?? "",
              );
            }}
          >
            <Ban className="h-3.5 w-3.5" />
            Action
          </Button>
          <Button
            size="sm"
            variant={r.escalatedCaseId ? "secondary" : "ghost"}
            className="h-7 gap-1 px-2 text-xs"
            disabled={!canConfigure && !r.escalatedCaseId}
            onClick={(e) => {
              e.stopPropagation();
              handleEscalateToCase(r);
            }}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {r.escalatedCaseId ? "Case" : "Escalate"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Account IP Addresses"
        description="Forensic IP linkage desk with cross-trader overlap clustering, KYC geo-mismatch alerts, VPS allowlisting, and live IP blacklisting."
        icon={Network}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={openPolicyDialog}
            >
              <Settings2 className="h-3.5 w-3.5" />
              IP Policy
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={!canConfigure}
              onClick={openAddDialog}
            >
              <Plus className="h-3.5 w-3.5" />
              Add IP Record
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={() => navigate("risk-hub")}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Risk Hub
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canConfigure ? (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Read-only access — <strong>risk.configure</strong> permission is required
              to add manual IPs, allowlist VPS addresses, blacklist IPs, or update IP
              surveillance policy.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Monitored IPs"
            value={report.totalRecords}
            icon={Network}
            deltaLabel={`${report.uniqueAccountsCount} accounts · ${report.uniqueIpsCount} unique IPs`}
          />
          <MetricCard
            label="Cross-Trader Shared"
            value={report.crossTraderSharedIpsCount}
            icon={Users}
            tone={report.crossTraderSharedIpsCount > 0 ? "negative" : "positive"}
            deltaLabel="Distinct traders sharing same IP"
          />
          <MetricCard
            label="KYC Geo-Mismatches"
            value={report.geoMismatchCount}
            icon={Globe}
            tone={report.geoMismatchCount > 0 ? "warning" : "positive"}
            deltaLabel="Login country ≠ KYC country"
          />
          <MetricCard
            label="Proxy / Datacenter"
            value={report.proxyOrHostingCount}
            icon={Server}
            tone={report.proxyOrHostingCount > 0 ? "warning" : "default"}
            deltaLabel={`${report.allowlistedCount} verified VPS allowlisted`}
          />
          <MetricCard
            label="Blacklisted IPs"
            value={report.blacklistedCount}
            icon={Ban}
            tone={report.blacklistedCount > 0 ? "negative" : "default"}
            deltaLabel={`${report.highOrCriticalCount} high/critical records · KYC synced`}
          />
        </div>

        {/* Connected Desks Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Separator orientation="vertical" className="h-4" />
          {[
            { id: "vpn-proxy-detection-dashboard", label: "VPN / Proxy Detection" },
            { id: "correlation-clusters", label: "Correlation Clusters" },
            { id: "risk-unprofitable-countries", label: "Unprofitable Countries" },
            { id: "copy-trading-events", label: "Copy Trading Events" },
            { id: "kyc-risk", label: "KYC Risk & Blacklist" },
            { id: "risk-cases", label: "Risk Cases" },
          ].map((desk) => (
            <Button
              key={desk.id}
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate(desk.id)}
            >
              {desk.label}
              <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
            </Button>
          ))}
        </div>

        {/* Single Unified Filter & Sort Bar */}
        <div className="space-y-3 rounded-lg border bg-card p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Filter className="h-3.5 w-3.5" />
              <span>
                Showing <strong className="text-foreground">{filtered.length}</strong> of{" "}
                <strong className="text-foreground">{report.totalRecords}</strong> IP
                records
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={geoMismatchOnly ? "secondary" : "outline"}
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setGeoMismatchOnly((v) => !v)}
              >
                <MapPin className="h-3 w-3" />
                Geo-Mismatch Only
              </Button>
              {hasActiveFilters ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 gap-1 px-2 text-xs"
                  onClick={clearFilters}
                >
                  <X className="h-3.5 w-3.5" /> Clear Filters
                </Button>
              ) : null}
            </div>
          </div>

          <div className="grid gap-2 md:grid-cols-3 lg:grid-cols-7">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search account, trader, IP, ASN, ISP, city…"
                className="h-8 pl-8 text-xs"
              />
            </div>

            <Select
              value={networkFilter}
              onValueChange={(v) => setNetworkFilter(v as "all" | IpNetworkClass)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Network" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Networks</SelectItem>
                <SelectItem value="vpn_proxy">VPN / Proxy</SelectItem>
                <SelectItem value="vps_hosting">VPS / Hosting</SelectItem>
                <SelectItem value="mobile">Mobile</SelectItem>
                <SelectItem value="residential">Residential</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={overlapFilter}
              onValueChange={(v) => setOverlapFilter(v as IpOverlapFilter)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Overlap" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Overlap</SelectItem>
                <SelectItem value="cross_trader">Cross-Trader Shared</SelectItem>
                <SelectItem value="same_trader">Same-Trader Multi</SelectItem>
                <SelectItem value="unique">Unique IP</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={postureFilter}
              onValueChange={(v) => setPostureFilter(v as "all" | IpPosture)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Posture" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Postures</SelectItem>
                <SelectItem value="normal">Normal</SelectItem>
                <SelectItem value="allowlisted_vps">Allowlisted VPS</SelectItem>
                <SelectItem value="flagged_review">Flagged Review</SelectItem>
                <SelectItem value="blacklisted">Blacklisted</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={tierFilter}
              onValueChange={(v) => setTierFilter(v as "all" | IpRiskTier)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Risk Tier" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Risk Tiers</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectContent>
            </Select>

            <Select value={countryFilter} onValueChange={setCountryFilter}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Country" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Countries</SelectItem>
                {uniqueCountries.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Sort by:</span>
              <Select
                value={sortKey}
                onValueChange={(v) => setSortKey(v as IpSortKey)}
              >
                <SelectTrigger className="h-7 w-[190px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="risk_desc">Highest Risk Score</SelectItem>
                  <SelectItem value="shared_desc">Most Shared Traders</SelectItem>
                  <SelectItem value="recent">Most Recent Event</SelectItem>
                  <SelectItem value="ip_asc">IP Address (A → Z)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {selectedRecords.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="text-xs">
                  {selectedRecords.length} selected
                </Badge>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-xs"
                  disabled={!canConfigure}
                  onClick={() =>
                    openPostureDialog(
                      selectedRecords.map((r) => r.ipAddress),
                      "allowlisted_vps",
                    )
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Allowlist Selected (VPS)
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-7 gap-1 px-2 text-xs"
                  disabled={!canConfigure}
                  onClick={() =>
                    openPostureDialog(
                      selectedRecords.map((r) => r.ipAddress),
                      "blacklisted",
                    )
                  }
                >
                  <Ban className="h-3.5 w-3.5" />
                  Blacklist Selected (KYC)
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => setSelectedIds([])}
                >
                  Clear
                </Button>
              </div>
            ) : null}
          </div>
        </div>

        {/* DataTable — NO duplicate searchableText */}
        <div className="rounded-lg border bg-card">
          <DataTable
            columns={columns}
            data={filtered}
            rowKey={(r) => r.id}
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onRowClick={(r) => setInspectId(r.id)}
            pageSize={12}
            emptyTitle="No IP records match your filters"
            emptyDescription="Adjust filters or add a manual IP record for investigation."
          />
        </div>
      </PageContent>

      {/* Dialog 1: Forensic IP Inspector */}
      <Dialog
        open={inspectedRecord !== null}
        onOpenChange={(open) => {
          if (!open) setInspectId(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          {inspectedRecord ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span className="font-mono">{inspectedRecord.ipAddress}</span>
                  <StatusBadge tone={networkTone(inspectedRecord.networkClass)}>
                    {networkClassLabel(inspectedRecord.networkClass)}
                  </StatusBadge>
                  <StatusBadge tone={tierTone(inspectedRecord.riskTier)}>
                    {inspectedRecord.riskScore}/100 ({inspectedRecord.riskTier})
                  </StatusBadge>
                  {inspectedRecord.posture !== "normal" ? (
                    <StatusBadge tone={postureTone(inspectedRecord.posture)}>
                      {postureLabel(inspectedRecord.posture)}
                    </StatusBadge>
                  ) : null}
                </DialogTitle>
                <DialogDescription>
                  {inspectedRecord.asn} · {inspectedRecord.ispOrg} —{" "}
                  {inspectedRecord.city}, {inspectedRecord.country}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {inspectedRecord.signals.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {inspectedRecord.signals.map((sig) => (
                      <Badge key={sig} variant="outline" className="text-[11px]">
                        {sig}
                      </Badge>
                    ))}
                  </div>
                ) : null}

                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Login Country
                    </dt>
                    <dd className="font-medium">
                      {inspectedRecord.city}, {inspectedRecord.country}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      KYC Registered Country
                    </dt>
                    <dd
                      className={cn(
                        "font-medium",
                        inspectedRecord.isGeoMismatch
                          ? "text-rose-600 dark:text-rose-400"
                          : "",
                      )}
                    >
                      {inspectedRecord.kycCountryName} ({inspectedRecord.kycCountryCode})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Coordinates
                    </dt>
                    <dd className="tabular-nums text-muted-foreground">
                      {inspectedRecord.latitude.toFixed(3)},{" "}
                      {inspectedRecord.longitude.toFixed(3)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Proxy / Hosting / Mobile
                    </dt>
                    <dd className="font-medium uppercase">
                      {inspectedRecord.isProxy} / {inspectedRecord.isHosting} /{" "}
                      {inspectedRecord.isMobile}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Source
                    </dt>
                    <dd className="font-medium">
                      {inspectedRecord.isManual ? "Manual Entry" : "Telemetry Feed"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Recorded
                    </dt>
                    <dd className="text-muted-foreground">
                      {new Date(inspectedRecord.createdAt).toLocaleString()}
                    </dd>
                  </div>
                </dl>

                <Separator />

                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Accounts Sharing This IP ({inspectedRecord.linkedAccounts.length} ·{" "}
                    {inspectedRecord.sharedDistinctTradersCount} distinct trader
                    {inspectedRecord.sharedDistinctTradersCount === 1 ? "" : "s"})
                  </h4>
                  <div className="divide-y rounded-md border">
                    {inspectedRecord.linkedAccounts.map((acc) => (
                      <div
                        key={acc.accountId}
                        className="flex items-center justify-between px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="font-mono font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                            onClick={() => {
                              setInspectId(null);
                              navigate("trader-detail", { id: acc.traderId });
                            }}
                          >
                            {acc.accountLogin}
                          </button>
                          <span className="text-muted-foreground">{acc.traderName}</span>
                        </div>
                        <Badge variant="outline" className="text-[10px]">
                          {phaseLabel(acc.phase)}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>

                {inspectedRecord.postureNote ? (
                  <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
                    <div className="font-medium">
                      Posture Rationale ({inspectedRecord.postureActor ?? "Operator"})
                    </div>
                    <p className="mt-0.5 text-muted-foreground">
                      {inspectedRecord.postureNote}
                    </p>
                  </div>
                ) : null}
              </div>

              <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
                <div>
                  {inspectedRecord.isManual ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      className="gap-1.5"
                      disabled={!canConfigure}
                      onClick={() => handleDeleteManualIp(inspectedRecord)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Manual Record
                    </Button>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    disabled={!canConfigure && !inspectedRecord.escalatedCaseId}
                    onClick={() => handleEscalateToCase(inspectedRecord)}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {inspectedRecord.escalatedCaseId ? "Open Case" : "Escalate"}
                  </Button>
                  <Button
                    size="sm"
                    className="gap-1.5"
                    disabled={!canConfigure}
                    onClick={() => {
                      const target = inspectedRecord;
                      setInspectId(null);
                      openPostureDialog(
                        [target.ipAddress],
                        target.riskTier === "critical"
                          ? "blacklisted"
                          : target.posture === "allowlisted_vps"
                            ? "allowlisted_vps"
                            : "flagged_review",
                        target.postureNote ?? "",
                      );
                    }}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Manage Posture
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 2: IP Posture & KYC Blacklist Sync */}
      <Dialog
        open={postureTargets.length > 0}
        onOpenChange={(open) => {
          if (!open) {
            setPostureTargets([]);
            setPostureError(null);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Update Posture — {postureTargets.length} IP
              {postureTargets.length === 1 ? "" : "s"}
            </DialogTitle>
            <DialogDescription className="font-mono text-xs">
              {postureTargets.slice(0, 4).join(", ")}
              {postureTargets.length > 4
                ? ` +${postureTargets.length - 4} more`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ip-posture-select">Compliance Action</Label>
              <Select
                value={postureChoice}
                onValueChange={(v) =>
                  setPostureChoice(
                    v as "allowlisted_vps" | "flagged_review" | "blacklisted",
                  )
                }
              >
                <SelectTrigger id="ip-posture-select" className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="allowlisted_vps">
                    Allowlist Verified VPS / Travel IP
                  </SelectItem>
                  <SelectItem value="flagged_review">
                    Flag for Pre-Payout Review
                  </SelectItem>
                  <SelectItem value="blacklisted">
                    Blacklist IP (Sync KYC Blacklist)
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {postureChoice === "blacklisted"
                  ? "Adds IP directly to kyc-blacklist-store (type: ip_address) so future signups & payouts are blocked."
                  : postureChoice === "allowlisted_vps"
                    ? "Suppresses hosting/geo false positives for verified dedicated VPS or approved travel."
                    : "Retains risk score and flags for manual verification during payout audits."}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ip-posture-note">
                Audit Rationale (min 8 characters)
              </Label>
              <Textarea
                id="ip-posture-note"
                value={postureNote}
                onChange={(e) => {
                  setPostureNote(e.target.value);
                  if (postureError) setPostureError(null);
                }}
                placeholder="Document VPS receipt verification, passing-service link, or travel ticket…"
                rows={3}
              />
              {postureError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {postureError}
                </p>
              ) : null}
            </div>
          </div>

          <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
            <div>
              {postureTargets.length === 1 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1.5"
                  onClick={() => handleResetPosture(postureTargets[0])}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset to Normal
                </Button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPostureTargets([])}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant={postureChoice === "blacklisted" ? "destructive" : "default"}
                onClick={handleSavePosture}
              >
                Apply Posture
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Add Manual IP Record */}
      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) setFormError(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Manual IP Record</DialogTitle>
            <DialogDescription>
              Log a verified login, VPS, or investigative IP record persisted to this
              tenant&apos;s IP linkage graph.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="add-ip-account">Account</Label>
              <Select value={formAccountId} onValueChange={setFormAccountId}>
                <SelectTrigger id="add-ip-account" className="text-xs">
                  <SelectValue placeholder="Select trading account…" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.login} — {a.traderName} ({phaseLabel(a.phase)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="add-ip-addr">IP Address (IPv4 / IPv6)</Label>
              <Input
                id="add-ip-addr"
                value={formIp}
                onChange={(e) => setFormIp(e.target.value)}
                placeholder="203.0.113.42"
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-ip-city">City</Label>
              <Input
                id="add-ip-city"
                value={formCity}
                onChange={(e) => setFormCity(e.target.value)}
                placeholder="London"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="add-ip-country">Country (Name or ISO Code)</Label>
              <Input
                id="add-ip-country"
                value={formCountry}
                onChange={(e) => setFormCountry(e.target.value)}
                placeholder="United Kingdom or GB"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="add-ip-lat">Latitude (optional)</Label>
              <Input
                id="add-ip-lat"
                type="number"
                step="0.0001"
                value={formLat}
                onChange={(e) => setFormLat(e.target.value)}
                placeholder="51.5074"
                className="text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-ip-lng">Longitude (optional)</Label>
              <Input
                id="add-ip-lng"
                type="number"
                step="0.0001"
                value={formLng}
                onChange={(e) => setFormLng(e.target.value)}
                placeholder="-0.1278"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Is Proxy</Label>
              <Select
                value={formIsProxy}
                onValueChange={(v) => setFormIsProxy(v as TriState)}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unknown">Unknown</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Is Hosting / VPS</Label>
              <Select
                value={formIsHosting}
                onValueChange={(v) => setFormIsHosting(v as TriState)}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unknown">Unknown</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Is Mobile</Label>
              <Select
                value={formIsMobile}
                onValueChange={(v) => setFormIsMobile(v as TriState)}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unknown">Unknown</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="add-ip-note">Investigative Note (optional)</Label>
              <Textarea
                id="add-ip-note"
                value={formNote}
                onChange={(e) => setFormNote(e.target.value)}
                placeholder="Source header, broker MT5 journal log, or trader VPS receipt…"
                rows={2}
              />
            </div>
          </div>

          {formError ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">{formError}</p>
          ) : null}

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleAddManualIp}>
              Save IP Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 4: IP Surveillance Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>IP Surveillance Policy</DialogTitle>
            <DialogDescription>
              Tune geo-mismatch, hosting, same-trader overlap, and risk-tier thresholds.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label className="text-xs font-medium">Flag KYC Geo-Mismatches</Label>
                  <p className="text-[11px] text-muted-foreground">
                    Add +25 risk when IP country differs from registered KYC country.
                  </p>
                </div>
                <Switch
                  disabled={!canConfigure}
                  checked={policyDraft.flagGeoMismatch}
                  onCheckedChange={(checked) =>
                    setPolicyDraft((prev) => ({ ...prev, flagGeoMismatch: checked }))
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label className="text-xs font-medium">
                    Flag Datacenter / VPS Hosting
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Add +22 risk on non-allowlisted cloud/VPS ASNs.
                  </p>
                </div>
                <Switch
                  disabled={!canConfigure}
                  checked={policyDraft.flagDatacenterHosting}
                  onCheckedChange={(checked) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      flagDatacenterHosting: checked,
                    }))
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label className="text-xs font-medium">
                    Allow Same-Trader Multi-Account IP
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Do not penalize a single trader managing multiple accounts from home.
                  </p>
                </div>
                <Switch
                  disabled={!canConfigure}
                  checked={policyDraft.allowSameTraderMultiAccount}
                  onCheckedChange={(checked) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      allowSameTraderMultiAccount: checked,
                    }))
                  }
                />
              </div>
            </div>

            <Separator />

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ip-high-thresh">High Risk Threshold</Label>
                <Input
                  id="ip-high-thresh"
                  type="number"
                  min={20}
                  max={80}
                  step={5}
                  disabled={!canConfigure}
                  value={policyDraft.highScoreThreshold}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      highScoreThreshold: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ip-crit-thresh">Critical Risk Threshold</Label>
                <Input
                  id="ip-crit-thresh"
                  type="number"
                  min={30}
                  max={99}
                  step={5}
                  disabled={!canConfigure}
                  value={policyDraft.criticalScoreThreshold}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      criticalScoreThreshold: Number(e.target.value),
                    }))
                  }
                />
              </div>
            </div>

            {policyError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{policyError}</p>
            ) : null}
          </div>

          <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canConfigure}
              onClick={handleResetPolicy}
            >
              Reset Defaults
            </Button>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setPolicyOpen(false)}>
                Close
              </Button>
              <Button size="sm" disabled={!canConfigure} onClick={handleSavePolicy}>
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
