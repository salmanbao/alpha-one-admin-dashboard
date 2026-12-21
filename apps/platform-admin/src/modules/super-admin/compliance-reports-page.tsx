"use client";

/**
 * Compliance Reports Page — SOC2/GDPR compliance reporting (M23).
 *
 * Stitch screen: (new)
 * Tier 1 — Report generator, schedule builder, export actions.
 */

import { useState, useMemo, useSyncExternalStore } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import {
  getPlatformGovernanceVersion,
  readPlatformGovernance,
  subscribePlatformGovernance,
  updatePlatformGovernance,
} from "@pfaas/platform-core";
import { recordAudit } from "@/lib/platform/console-store";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { toast } from "@/hooks/use-toast";
import {
  listReports,
  listComplianceSchedules,
  generateReport as generateComplianceReport,
  downloadReport,
  runReport,
  addSchedule as addComplianceSchedule,
  toggleSchedule,
  runScheduleNow,
  useComplianceVersion,
  type ReportType,
} from "@/lib/platform/compliance-reports-store";
import {
  FileCheck,
  Plus,
  Download,
  Play,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Shield,
  Activity,
  RefreshCw,
  Eye,
  Send,
  Globe,
  ShieldBan,
  Trash2,
  Search,
} from "lucide-react";

const SANCTIONABLE_COUNTRIES: Array<{ iso: string; name: string }> = [
  { iso: "IR", name: "Iran" },
  { iso: "KP", name: "North Korea" },
  { iso: "SY", name: "Syria" },
  { iso: "CU", name: "Cuba" },
  { iso: "RU", name: "Russia" },
  { iso: "BY", name: "Belarus" },
  { iso: "VE", name: "Venezuela" },
  { iso: "MM", name: "Myanmar" },
  { iso: "AF", name: "Afghanistan" },
  { iso: "SD", name: "Sudan" },
  { iso: "YE", name: "Yemen" },
  { iso: "LY", name: "Libya" },
];

function normalizeSanctionedCodes(raw: unknown[]): string[] {
  return raw
    .map((entry) => {
      if (typeof entry === "string") return entry.trim().toUpperCase();
      if (entry && typeof entry === "object" && "iso" in entry) {
        return String((entry as { iso?: unknown }).iso ?? "").trim().toUpperCase();
      }
      return "";
    })
    .filter((c) => c.length === 2);
}

const typeColors: Record<string, string> = {
  soc2: "#4a7c59",
  gdpr: "#705c30",
  pci: "#b83230",
  hipaa: "#6b6358",
  custom: "#74796e",
};

const statusTones: Record<string, "success" | "warning" | "info" | "danger"> = {
  completed: "success",
  generating: "info",
  scheduled: "warning",
  failed: "danger",
};

export function ComplianceReportsPage() {
  const { user, navigate } = usePlatform();
  void navigate;
  const canManageCompliance = can(["*", "platform.security.manage", "platform.audit.*"], user);
  const govVersion = useSyncExternalStore(
    subscribePlatformGovernance,
    getPlatformGovernanceVersion,
    () => 0,
  );
  const governance = useMemo(() => {
    void govVersion;
    return readPlatformGovernance();
  }, [govVersion]);
  const restrictedCountries = useMemo(
    () => normalizeSanctionedCodes(governance.sanctionedCountries as unknown[]),
    [governance.sanctionedCountries],
  );
  const [sanctionsSheetOpen, setSanctionsSheetOpen] = useState(false);
  const [newIdentityType, setNewIdentityType] = useState<"email" | "ip" | "document">("email");
  const [newIdentityValue, setNewIdentityValue] = useState("");
  const [newIdentityReason, setNewIdentityReason] = useState("");

  const toggleRestrictedCountry = (iso: string) => {
    const code = iso.toUpperCase();
    const currentlyBlocked = restrictedCountries.includes(code);
    const next = currentlyBlocked
      ? restrictedCountries.filter((c) => c !== code)
      : [...restrictedCountries, code];
    updatePlatformGovernance((g) => ({
      ...g,
      sanctionedCountries: next,
    }));
    recordAudit({
      actor: user.name,
      action: currentlyBlocked ? "compliance.country_unblocked" : "compliance.country_blocked",
      target: code,
      severity: "warning",
      detail: `${currentlyBlocked ? "Removed" : "Added"} ISO-2 jurisdiction ${code} ${currentlyBlocked ? "from" : "to"} fleet-wide sanctions blacklist.`,
    });
    toast({
      title: currentlyBlocked ? `Jurisdiction ${code} unblocked` : `Jurisdiction ${code} restricted`,
      description: "Propagated live to Prop Admin and Trader Portal eligibility checks.",
    });
  };

  const addSanctionedIdentity = () => {
    const val = newIdentityValue.trim();
    const reason = newIdentityReason.trim() || "Fleet-wide compliance sanctions match";
    if (!val) return;
    const entry = {
      id: `sanc-${Date.now().toString(36)}`,
      value: val,
      type: newIdentityType,
      reason,
      addedBy: user.name,
      addedAt: new Date().toISOString(),
    };
    updatePlatformGovernance((g) => ({
      ...g,
      sanctionedCountries: normalizeSanctionedCodes(g.sanctionedCountries as unknown[]),
      sanctionedIdentities: [entry, ...g.sanctionedIdentities],
    }));
    recordAudit({
      actor: user.name,
      action: "compliance.sanction_identity_added",
      target: val,
      severity: "critical",
      detail: `Added fleet-banned ${newIdentityType} "${val}" — ${reason}`,
    });
    setNewIdentityValue("");
    setNewIdentityReason("");
    toast({
      title: "Fleet sanctions identity added",
      description: `${val} (${newIdentityType}) is now blocked across all prop firms and Trader Portal.`,
    });
  };

  const removeSanctionedIdentity = (id: string, value: string) => {
    updatePlatformGovernance((g) => ({
      ...g,
      sanctionedCountries: normalizeSanctionedCodes(g.sanctionedCountries as unknown[]),
      sanctionedIdentities: g.sanctionedIdentities.filter((s) => s.id !== id),
    }));
    recordAudit({
      actor: user.name,
      action: "compliance.sanction_identity_removed",
      target: value,
      severity: "warning",
      detail: `Removed "${value}" from fleet-wide sanctions blacklist.`,
    });
    toast({
      title: "Sanctions identity removed",
      description: `${value} removed from the fleet-wide blocklist.`,
    });
  };
  // Async seam (frontend-first): hydrate via the mock layer so the
  // loading skeleton + error/retry states are exercised; the persisted
  // compliance store is authoritative once loaded.
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 500 }), []);
  useComplianceVersion();
  const allReports = listReports();
  const allSchedules = listComplianceSchedules();
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "completed" | "in_progress">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSchedules, setShowSchedules] = useState(false);
  const [selectedReport, setSelectedReport] = useState<string | null>(null);

  // Report generation + schedule creation (finding #10) — real forms
  // writing to the persisted compliance store.
  const [genOpen, setGenOpen] = useState(false);
  const [schedOpen, setSchedOpen] = useState(false);
  const [genType, setGenType] = useState("soc2");
  const [genPeriod, setGenPeriod] = useState("2026-10-01 to 2026-10-31");
  const [genSections, setGenSections] = useState<string[]>(["Access Controls", "Security"]);
  const [schedName, setSchedName] = useState("");
  const [schedType, setSchedType] = useState("soc2");
  const [schedFrequency, setSchedFrequency] = useState("Monthly");
  const [schedDelivery, setSchedDelivery] = useState("Email to compliance@");

  const SECTION_OPTIONS = ["Access Controls", "Availability", "Confidentiality", "Security", "Data Inventory", "Processing Activities", "Network Security", "Monitoring"];

  const generateReport = () => {
    const typeName = genType === "soc2" ? "SOC2" : genType === "gdpr" ? "GDPR" : genType === "pci" ? "PCI DSS" : genType === "hipaa" ? "HIPAA" : "Custom";
    generateComplianceReport({
      type: genType as ReportType,
      period: genPeriod,
      sections: genSections,
    });
    setGenOpen(false);
    toast({ title: "Report generation started", description: `${typeName} for ${genPeriod} — ${genSections.length} sections queued.` });
  };

  const addSchedule = () => {
    const name = schedName.trim() || `${schedFrequency} ${schedType.toUpperCase()}`;
    // Deterministic next-run per frequency (fixed fixture dates).
    const nextRunByFreq: Record<string, string> = {
      Weekly: "2026-11-08T02:00:00Z",
      Monthly: "2026-12-01T02:00:00Z",
      Quarterly: "2027-01-01T02:00:00Z",
      Annually: "2027-01-01T02:00:00Z",
    };
    addComplianceSchedule({
      name,
      type: schedType as ReportType,
      frequency: schedFrequency,
      nextRun: nextRunByFreq[schedFrequency] ?? "2026-12-01T02:00:00Z",
      delivery: schedDelivery,
    });
    setSchedOpen(false);
    setSchedName("");
    setShowSchedules(true);
    toast({ title: "Schedule created", description: `${name} — ${schedFrequency}, ${schedDelivery}.` });
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allReports.filter((rpt) => {
      const matchesType = typeFilter === "all" || rpt.type === typeFilter;
      const matchesStatus =
        statusFilter === "all"
          ? true
          : statusFilter === "completed"
            ? rpt.status === "completed"
            : rpt.status === "generating" || rpt.status === "scheduled";
      const matchesSearch =
        !q ||
        rpt.name.toLowerCase().includes(q) ||
        rpt.period.toLowerCase().includes(q) ||
        rpt.sections.some((s) => s.toLowerCase().includes(q));
      return matchesType && matchesStatus && matchesSearch;
    });
  }, [allReports, typeFilter, statusFilter, searchQuery]);

  const stats = useMemo(() => ({
    total: allReports.length,
    completed: allReports.filter((r) => r.status === "completed").length,
    generating: allReports.filter((r) => r.status === "generating").length,
    scheduled: allReports.filter((r) => r.status === "scheduled").length,
    activeSchedules: allSchedules.filter((s) => s.enabled).length,
  }), [allReports, allSchedules]);

  const selectedRpt = allReports.find((r) => r.id === selectedReport);

  return (
    <Page>
      <PageHeader
        title="Compliance Reports"
        description="Generate and schedule SOC2, GDPR, and custom compliance reports."
        icon={FileCheck}
        actions={
          <>
            {!canManageCompliance ? (
              <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
                Read-only review
              </Badge>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => setSanctionsSheetOpen(true)}>
              <ShieldBan className="me-1 h-4 w-4" /> Fleet Sanctions ({restrictedCountries.length + governance.sanctionedIdentities.length})
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShowSchedules(!showSchedules)}>
              <Calendar className="me-1 h-4 w-4" /> {showSchedules ? "Hide" : "Show"} Schedules
            </Button>
            {canManageCompliance ? (
              <Button size="sm" onClick={() => setGenOpen(true)}>
                <Plus className="me-1 h-4 w-4" /> Generate Report
              </Button>
            ) : null}
          </>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading compliance reports…"
        >
        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Total Reports"
            value={stats.total}
            icon={FileText}
            onClick={() => setStatusFilter("all")}
            className={statusFilter === "all" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="Completed"
            value={stats.completed}
            icon={CheckCircle2}
            tone="positive"
            onClick={() => setStatusFilter((s) => (s === "completed" ? "all" : "completed"))}
            className={statusFilter === "completed" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="In Progress"
            value={stats.generating + stats.scheduled}
            icon={Clock}
            tone="warning"
            onClick={() => setStatusFilter((s) => (s === "in_progress" ? "all" : "in_progress"))}
            className={statusFilter === "in_progress" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="Active Schedules"
            value={stats.activeSchedules}
            icon={Calendar}
            onClick={() => setShowSchedules((prev) => !prev)}
            className={showSchedules ? "ring-1 ring-primary/40" : undefined}
          />
        </div>

        {/* Fleet Sanctions & Restricted Countries Summary Card */}
        <Card>
          <CardHeader className="pb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Globe className="h-4 w-4 text-primary" /> Fleet Sanctions &amp; Restricted Jurisdictions
              </h2>
              <p className="text-xs text-muted-foreground">
                Live platform-wide sanctions policy enforced across every Prop Admin desk and Trader Portal checkout/KYC flow.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setSanctionsSheetOpen(true)}>
              <ShieldBan className="me-1.5 h-3.5 w-3.5" /> {canManageCompliance ? "Manage Blacklist" : "Inspect Blacklist"}
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground me-1">Restricted Countries:</span>
              {restrictedCountries.length === 0 ? (
                <span className="text-xs text-muted-foreground">None restricted</span>
              ) : (
                restrictedCountries.map((iso) => (
                  <Badge key={iso} variant="destructive" className="font-mono text-[10px]">
                    {iso}
                  </Badge>
                ))
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground me-1">
                Fleet-Banned Identities ({governance.sanctionedIdentities.length}):
              </span>
              {governance.sanctionedIdentities.slice(0, 5).map((s) => (
                <Badge key={s.id} variant="outline" className="font-mono text-[10px]">
                  {s.type}: {s.value}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search report name, period, or section…"
              className="ps-8"
              aria-label="Search compliance reports"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant={typeFilter === "all" ? "default" : "outline"} onClick={() => setTypeFilter("all")}>All</Button>
            <Button size="sm" variant={typeFilter === "soc2" ? "default" : "outline"} onClick={() => setTypeFilter("soc2")}>SOC 2</Button>
            <Button size="sm" variant={typeFilter === "gdpr" ? "default" : "outline"} onClick={() => setTypeFilter("gdpr")}>GDPR</Button>
            <Button size="sm" variant={typeFilter === "pci" ? "default" : "outline"} onClick={() => setTypeFilter("pci")}>PCI DSS</Button>
            <Button size="sm" variant={typeFilter === "custom" ? "default" : "outline"} onClick={() => setTypeFilter("custom")}>Custom</Button>
          </div>
        </div>

        {/* Reports table */}
        <Card>
          <CardHeader className="pb-2">
            <h2 className="text-base font-semibold">Reports</h2>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Name</th>
                    <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Type</th>
                    <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Period</th>
                    <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Sections</th>
                    <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Generated</th>
                    <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Size</th>
                    <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
                        No compliance reports match the current filters.
                      </td>
                    </tr>
                  ) : filtered.map((rpt) => (
                    <tr key={rpt.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-medium text-sm">{rpt.name}</td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="text-[10px] uppercase" style={{ borderColor: typeColors[rpt.type], color: typeColors[rpt.type] }}>
                          {rpt.type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">{rpt.period}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1 max-w-[250px]">
                          {rpt.sections.slice(0, 2).map((sec) => (
                            <Badge key={sec} variant="secondary" className="text-[10px]">{sec}</Badge>
                          ))}
                          {rpt.sections.length > 2 && (
                            <Badge variant="secondary" className="text-[10px]">+{rpt.sections.length - 2}</Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                        {rpt.generatedAt ? new Date(rpt.generatedAt).toLocaleDateString() : "—"}
                      </td>
                      <td className="px-4 py-3 text-sm tabular-nums">{rpt.fileSize ?? "—"}</td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={statusTones[rpt.status]}>{rpt.status}</StatusBadge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setSelectedReport(rpt.id)}>
                            <Eye className="h-3 w-3" /> View
                          </Button>
                          {rpt.status === "completed" && (
                            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => { downloadReport(rpt.id); toast({ title: "Download started", description: `${rpt.name} PDF download initiated.` }); }}>
                              <Download className="h-3 w-3" /> Download
                            </Button>
                          )}
                          {rpt.status === "scheduled" && canManageCompliance && (
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { runReport(rpt.id); toast({ title: "Report queued", description: `Triggering ${rpt.name} generation.` }); }}>
                              <Play className="h-3 w-3" /> Run Now
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Schedules */}
        {showSchedules && (
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">Scheduled Reports</h2>
                {canManageCompliance ? (
                  <Button size="sm" onClick={() => setSchedOpen(true)}>
                    <Plus className="me-1 h-3 w-3" /> Add Schedule
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Name</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Type</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Frequency</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Next Run</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Delivery</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Status</th>
                      {canManageCompliance ? (
                        <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Actions</th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {allSchedules.map((sch) => (
                      <tr key={sch.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3 font-medium text-sm">{sch.name}</td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="text-[10px] uppercase" style={{ borderColor: typeColors[sch.type], color: typeColors[sch.type] }}>
                            {sch.type}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-sm">{sch.frequency}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">{new Date(sch.nextRun).toLocaleString()}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{sch.delivery}</td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={sch.enabled ? "success" : "warning"}>{sch.enabled ? "enabled" : "disabled"}</StatusBadge>
                        </td>
                        {canManageCompliance ? (
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { const next = toggleSchedule(sch.id); if (next) toast({ title: next.enabled ? "Schedule enabled" : "Schedule disabled", description: `${next.name} ${next.enabled ? "enabled" : "disabled"}.` }); }}>
                                {sch.enabled ? "Disable" : "Enable"}
                              </Button>
                              <Button size="sm" variant="outline" className="h-7 px-2 text-xs" aria-label={`Run ${sch.name} now`} onClick={() => { runScheduleNow(sch.id); toast({ title: "Report queued", description: `Triggering ${sch.name} report generation.` }); }}>
                                <Play className="h-3 w-3" />
                              </Button>
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Report detail */}
        {selectedRpt && (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">{selectedRpt.name}</h2>
                <Button size="sm" variant="ghost" onClick={() => setSelectedReport(null)}>Close</Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Type</p>
                    <Badge variant="outline" className="text-[11px] uppercase" style={{ borderColor: typeColors[selectedRpt.type], color: typeColors[selectedRpt.type] }}>
                      {selectedRpt.type}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Period</p>
                    <p className="text-sm tabular-nums">{selectedRpt.period}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Status</p>
                    <StatusBadge tone={statusTones[selectedRpt.status]}>{selectedRpt.status}</StatusBadge>
                  </div>
                </div>
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Generated</p>
                    <p className="text-sm tabular-nums">{selectedRpt.generatedAt ? new Date(selectedRpt.generatedAt).toLocaleString() : "Not yet generated"}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">File Size</p>
                    <p className="text-sm tabular-nums">{selectedRpt.fileSize ?? "—"}</p>
                  </div>
                </div>
              </div>
              <Separator className="my-4" />
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2">Sections</p>
                <div className="flex flex-wrap gap-2">
                  {selectedRpt.sections.map((sec) => (
                    <Badge key={sec} variant="secondary">{sec}</Badge>
                  ))}
                </div>
              </div>
              <Separator className="my-4" />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setSelectedReport(null)}>Close</Button>
                {selectedRpt.status === "completed" && (
                  <Button onClick={() => { downloadReport(selectedRpt.id); toast({ title: "Download started", description: `${selectedRpt.name} PDF download initiated.` }); }}>
                    <Download className="me-1 h-4 w-4" /> Download PDF
                  </Button>
                )}
                {selectedRpt.status !== "completed" && canManageCompliance && (
                  <Button onClick={() => { runReport(selectedRpt.id); toast({ title: "Report queued", description: `Triggering regeneration of ${selectedRpt.name}.` }); }}>
                    <RefreshCw className="me-1 h-4 w-4" /> Regenerate
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}
        </PageAsyncBoundary>

        {/* Generate report form (finding #10) — type, period, sections */}
        <Dialog open={genOpen} onOpenChange={setGenOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Generate compliance report</DialogTitle>
              <DialogDescription>
                Pick the regulatory framework, reporting period, and sections to include. The
                report is queued immediately and appears in the list above.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="gen-type">Framework</Label>
                <Select value={genType} onValueChange={setGenType}>
                  <SelectTrigger id="gen-type" aria-label="Report framework">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="soc2">SOC 2 Type II</SelectItem>
                    <SelectItem value="gdpr">GDPR Data Processing</SelectItem>
                    <SelectItem value="pci">PCI DSS</SelectItem>
                    <SelectItem value="hipaa">HIPAA</SelectItem>
                    <SelectItem value="custom">Custom audit</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gen-period">Reporting period</Label>
                <Input
                  id="gen-period"
                  value={genPeriod}
                  onChange={(e) => setGenPeriod(e.target.value)}
                  placeholder="2026-10-01 to 2026-10-31"
                />
              </div>
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">Sections</legend>
                <div className="grid grid-cols-2 gap-1.5">
                  {SECTION_OPTIONS.map((sec) => (
                    <label key={sec} className="flex items-center gap-1.5 text-xs cursor-pointer">
                      <Checkbox
                        checked={genSections.includes(sec)}
                        onCheckedChange={(v) =>
                          setGenSections((prev) =>
                            v === true ? (prev.includes(sec) ? prev : [...prev, sec]) : prev.filter((s) => s !== sec),
                          )
                        }
                      />
                      {sec}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setGenOpen(false)}>Cancel</Button>
              <Button onClick={generateReport} disabled={genSections.length === 0}>
                <Play className="me-1 h-4 w-4" /> Generate
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add schedule form (finding #10) — name, framework, frequency, delivery */}
        <Dialog open={schedOpen} onOpenChange={setSchedOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Schedule automated report</DialogTitle>
              <DialogDescription>
                The report regenerates on this cadence and is delivered automatically — no
                manual trigger needed.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="sched-name">Schedule name</Label>
                <Input
                  id="sched-name"
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  placeholder="Monthly PCI DSS"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sched-type">Framework</Label>
                <Select value={schedType} onValueChange={setSchedType}>
                  <SelectTrigger id="sched-type" aria-label="Schedule framework">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="soc2">SOC 2 Type II</SelectItem>
                    <SelectItem value="gdpr">GDPR Data Processing</SelectItem>
                    <SelectItem value="pci">PCI DSS</SelectItem>
                    <SelectItem value="hipaa">HIPAA</SelectItem>
                    <SelectItem value="custom">Custom audit</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sched-freq">Frequency</Label>
                <Select value={schedFrequency} onValueChange={setSchedFrequency}>
                  <SelectTrigger id="sched-freq" aria-label="Schedule frequency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Weekly">Weekly</SelectItem>
                    <SelectItem value="Monthly">Monthly</SelectItem>
                    <SelectItem value="Quarterly">Quarterly</SelectItem>
                    <SelectItem value="Annually">Annually</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sched-delivery">Delivery</Label>
                <Input
                  id="sched-delivery"
                  value={schedDelivery}
                  onChange={(e) => setSchedDelivery(e.target.value)}
                  placeholder="Email to compliance@"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSchedOpen(false)}>Cancel</Button>
              <Button onClick={addSchedule}>
                <Calendar className="me-1 h-4 w-4" /> Create Schedule
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Fleet Sanctions & Jurisdiction Blacklist Drawer */}
        <Sheet open={sanctionsSheetOpen} onOpenChange={setSanctionsSheetOpen}>
          <SheetContent className="sm:max-w-lg overflow-y-auto">
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2">
                <ShieldBan className="h-4 w-4 text-destructive" /> Fleet Sanctions &amp; Restricted Countries
              </SheetTitle>
              <SheetDescription>
                Changes propagate immediately to Prop Admin KYC/payout checks and Trader Portal registration/checkout via shared governance state.
              </SheetDescription>
            </SheetHeader>
            <div className="mt-5 space-y-6">
              {!canManageCompliance ? (
                <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                  Your role has read-only access to the fleet sanctions policy. Only Super Admins or Security Officers can modify restricted jurisdictions or banned identities.
                </div>
              ) : null}
              <div className="space-y-2.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Restricted ISO-2 Jurisdictions ({restrictedCountries.length} blocked)
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {SANCTIONABLE_COUNTRIES.map((c) => {
                    const checked = restrictedCountries.includes(c.iso);
                    return (
                      <label
                        key={c.iso}
                        className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs ${canManageCompliance ? "cursor-pointer hover:bg-muted/40" : "opacity-80"}`}
                      >
                        <span className="flex items-center gap-2">
                          <Checkbox
                            checked={checked}
                            disabled={!canManageCompliance}
                            onCheckedChange={() => {
                              if (canManageCompliance) toggleRestrictedCountry(c.iso);
                            }}
                          />
                          <span className="font-medium">{c.name}</span>
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground">{c.iso}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <Label className="text-xs font-medium text-muted-foreground">
                  {canManageCompliance
                    ? "Add Fleet-Banned Identity (Email / IP / Document Hash)"
                    : "Fleet-Banned Identities"}
                </Label>
                {canManageCompliance ? (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      <Select
                        value={newIdentityType}
                        onValueChange={(v) => setNewIdentityType(v as "email" | "ip" | "document")}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="email">Email</SelectItem>
                          <SelectItem value="ip">IP Address</SelectItem>
                          <SelectItem value="document">Doc Hash / ID</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        className="col-span-2 h-9 text-xs"
                        value={newIdentityValue}
                        onChange={(e) => setNewIdentityValue(e.target.value)}
                        placeholder={
                          newIdentityType === "email"
                            ? "trader@blocked.io"
                            : newIdentityType === "ip"
                              ? "198.51.100.42"
                              : "DOC-SHA256-991A"
                        }
                      />
                    </div>
                    <div className="flex gap-2">
                      <Input
                        className="h-9 text-xs"
                        value={newIdentityReason}
                        onChange={(e) => setNewIdentityReason(e.target.value)}
                        placeholder="Reason (e.g. OFAC SDN match, serial chargeback ring)"
                      />
                      <Button
                        size="sm"
                        variant="destructive"
                        className="shrink-0"
                        disabled={!newIdentityValue.trim()}
                        onClick={addSanctionedIdentity}
                      >
                        <Plus className="me-1 h-3.5 w-3.5" /> Block
                      </Button>
                    </div>
                  </>
                ) : null}

                <div className="space-y-2 pt-1">
                  {governance.sanctionedIdentities.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-3 text-center">
                      No fleet-banned identities configured.
                    </p>
                  ) : (
                    governance.sanctionedIdentities.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-start justify-between gap-2 rounded-md border p-2.5 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Badge variant="destructive" className="text-[10px]">
                              {entry.type}
                            </Badge>
                            <span className="font-mono font-medium truncate">{entry.value}</span>
                          </div>
                          <p className="text-muted-foreground">{entry.reason}</p>
                          <p className="text-[10px] text-muted-foreground tabular-nums">
                            Added by {entry.addedBy} · {entry.addedAt.slice(0, 10)}
                          </p>
                        </div>
                        {canManageCompliance ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                            aria-label={`Remove ${entry.value}`}
                            onClick={() => removeSanctionedIdentity(entry.id, entry.value)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </PageContent>
    </Page>
  );
}
