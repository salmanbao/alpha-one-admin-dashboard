"use client";

/**
 * Compliance Reports Page — SOC2/GDPR/PCI/HIPAA compliance reporting & Fleet Sanctions.
 */

import { useState, useMemo, useSyncExternalStore } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  getPlatformGovernanceVersion,
  readPlatformGovernance,
  subscribePlatformGovernance,
  updatePlatformGovernance,
} from "@pfaas/platform-core";
import { recordAudit } from "@/lib/platform/console-store";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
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
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
} from "@/components/platform/drawer-parts";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  listReports,
  listComplianceSchedules,
  generateReport as generateComplianceReport,
  downloadReport,
  runReport,
  addSchedule as addComplianceSchedule,
  updateSchedule as updateComplianceSchedule,
  deleteSchedule as deleteComplianceSchedule,
  toggleSchedule,
  runScheduleNow,
  useComplianceVersion,
  type ComplianceReport,
  type ComplianceSchedule,
  type ReportType,
} from "@/lib/platform/compliance-reports-store";
import { buildPdf, downloadText, sha256Hex } from "./bundle-utils";
import {
  Plus,
  Download,
  Play,
  Calendar,
  Clock,
  CheckCircle2,
  FileText,
  RefreshCw,
  Eye,
  Globe,
  ShieldBan,
  Trash2,
  Search,
  Lock,
  Pencil,
  Sparkles,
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

const FRAMEWORK_BADGE_CLASS: Record<string, string> = {
  soc2: "border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300",
  gdpr: "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:text-amber-300",
  pci: "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:text-rose-300",
  hipaa: "border-sky-600/30 bg-sky-500/10 text-sky-800 dark:border-sky-400/30 dark:text-sky-300",
  custom: "border-border bg-muted text-muted-foreground",
};

const statusTones: Record<string, "success" | "warning" | "info" | "danger"> = {
  completed: "success",
  generating: "info",
  scheduled: "warning",
  failed: "danger",
};

const SECTION_OPTIONS = [
  "Access Controls",
  "Availability",
  "Confidentiality",
  "Security",
  "Data Inventory",
  "Processing Activities",
  "Network Security",
  "Monitoring",
];

function getDefaultPeriod(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const lastDay = new Date(Date.UTC(y, now.getUTCMonth() + 1, 0)).getUTCDate();
  return `${y}-${m}-01 to ${y}-${m}-${String(lastDay).padStart(2, "0")}`;
}

function getNextRunIso(frequency: string): string {
  const d = new Date();
  if (frequency === "Weekly") d.setUTCDate(d.getUTCDate() + 7);
  else if (frequency === "Quarterly") d.setUTCMonth(d.getUTCMonth() + 3);
  else if (frequency === "Annually") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCHours(2, 0, 0, 0);
  return d.toISOString();
}

function validateSanctionIdentity(type: "email" | "ip" | "document", value: string): string | null {
  if (!value) return "Enter a value to block.";
  if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return "Enter a valid email address (e.g. trader@blocked.io).";
  }
  if (type === "ip") {
    const isIpv4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(value) && value.split(".").every((o) => Number(o) >= 0 && Number(o) <= 255);
    const isIpv6 = value.includes(":") && /^[0-9a-fA-F:]+$/.test(value);
    if (!isIpv4 && !isIpv6) return "Enter a valid IPv4 or IPv6 address.";
  }
  if (type === "document" && value.length < 4) {
    return "Document ID or hash must be at least 4 characters.";
  }
  return null;
}

type PendingSensitiveAction =
  | { kind: "unblock_country"; iso: string; name: string }
  | { kind: "remove_identity"; id: string; value: string }
  | { kind: "delete_schedule"; schedule: ComplianceSchedule };

export function ComplianceReportsPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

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
  const [pendingAction, setPendingAction] = useState<PendingSensitiveAction | null>(null);

  const applyCountryBlockToggle = (iso: string, currentlyBlocked: boolean, reason?: string) => {
    const code = iso.toUpperCase();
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
      detail: `${currentlyBlocked ? "Removed" : "Added"} ISO-2 jurisdiction ${code} ${currentlyBlocked ? "from" : "to"} fleet-wide sanctions blacklist.${reason ? ` Reason: ${reason}` : ""}`,
    });
    toast({
      title: currentlyBlocked ? `Jurisdiction ${code} unblocked` : `Jurisdiction ${code} restricted`,
      description: "Propagated live to Prop Admin and Trader Portal eligibility checks.",
    });
  };

  const handleCountryClick = (iso: string, name: string) => {
    if (!canManage) return;
    const code = iso.toUpperCase();
    if (restrictedCountries.includes(code)) {
      setPendingAction({ kind: "unblock_country", iso: code, name });
    } else {
      applyCountryBlockToggle(code, false);
    }
  };

  const addSanctionedIdentity = () => {
    if (!canManage) return;
    const val = newIdentityValue.trim();
    const validationError = validateSanctionIdentity(newIdentityType, val);
    if (validationError) {
      toast({
        title: "Invalid identity format",
        description: validationError,
        variant: "destructive",
      });
      return;
    }
    const isDuplicate = governance.sanctionedIdentities.some(
      (s) => s.type === newIdentityType && s.value.toLowerCase() === val.toLowerCase(),
    );
    if (isDuplicate) {
      toast({
        title: "Duplicate sanctions entry",
        description: `${val} (${newIdentityType}) is already on the fleet blocklist.`,
        variant: "destructive",
      });
      return;
    }
    const reason = newIdentityReason.trim() || "Fleet-wide compliance sanctions match";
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

  const removeSanctionedIdentity = (id: string, value: string, reason?: string) => {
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
      detail: `Removed "${value}" from fleet-wide sanctions blacklist.${reason ? ` Reason: ${reason}` : ""}`,
    });
    toast({
      title: "Sanctions identity removed",
      description: `${value} removed from the fleet-wide blocklist.`,
    });
  };

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  useComplianceVersion();
  const allReports = listReports();
  const allSchedules = listComplianceSchedules();

  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "completed" | "in_progress">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSchedules, setShowSchedules] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  // Report generation dialog
  const [genOpen, setGenOpen] = useState(false);
  const [genType, setGenType] = useState<ReportType>("soc2");
  const [genPeriod, setGenPeriod] = useState(() => getDefaultPeriod());
  const [genSections, setGenSections] = useState<string[]>(["Access Controls", "Security"]);

  // Schedule create/edit dialog
  const [schedOpen, setSchedOpen] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [schedName, setSchedName] = useState("");
  const [schedType, setSchedType] = useState<ReportType>("soc2");
  const [schedFrequency, setSchedFrequency] = useState("Monthly");
  const [schedDelivery, setSchedDelivery] = useState("Email to compliance@");

  const resetScheduleForm = () => {
    setEditingScheduleId(null);
    setSchedName("");
    setSchedType("soc2");
    setSchedFrequency("Monthly");
    setSchedDelivery("Email to compliance@");
  };

  const openCreateSchedule = () => {
    resetScheduleForm();
    setSchedOpen(true);
  };

  const openEditSchedule = (sch: ComplianceSchedule) => {
    setEditingScheduleId(sch.id);
    setSchedName(sch.name);
    setSchedType(sch.type);
    setSchedFrequency(sch.frequency);
    setSchedDelivery(sch.delivery);
    setSchedOpen(true);
  };

  const handleDownloadPdf = (rpt: ComplianceReport) => {
    const logged = downloadReport(rpt.id, user.name);
    const target = logged ?? rpt;
    const digest =
      target.checksum ??
      sha256Hex(`${target.id}|${target.type}|${target.period}|${target.sections.join(",")}`);
    const lines = [
      `Report ID: ${target.id}`,
      `Framework: ${target.type.toUpperCase()}`,
      `Period: ${target.period}`,
      `Status: ${target.status}`,
      `Generated At: ${target.generatedAt ?? "N/A"}`,
      `File Size Estimate: ${target.fileSize ?? "N/A"}`,
      `Schedule: ${target.schedule ?? "Ad-hoc"}`,
      `SHA-256 Digest: ${digest}`,
      `Exported By: ${user.name}`,
      "",
      "INCLUDED CONTROL SECTIONS:",
      ...target.sections.map((sec, idx) => `${idx + 1}. ${sec} — Evidence Verified`),
    ];
    const pdf = buildPdf(target.name, lines);
    const filename = `${target.id}-${target.type}-compliance-report.pdf`;
    downloadText(pdf, filename, "application/pdf");
    toast({
      title: "PDF report downloaded",
      description: `${filename} saved with SHA-256 digest ${digest.slice(0, 12)}….`,
    });
  };

  const handleDownloadJson = (rpt: ComplianceReport) => {
    const logged = downloadReport(rpt.id, user.name);
    const target = logged ?? rpt;
    const digest =
      target.checksum ??
      sha256Hex(`${target.id}|${target.type}|${target.period}|${target.sections.join(",")}`);
    const payload = JSON.stringify(
      {
        ...target,
        checksum: digest,
        exportedBy: user.name,
        exportedAt: new Date().toISOString(),
      },
      null,
      2,
    );
    const filename = `${target.id}-${target.type}-compliance-report.json`;
    downloadText(payload, filename, "application/json");
    toast({
      title: "JSON evidence downloaded",
      description: `${filename} sealed with SHA-256 digest ${digest.slice(0, 12)}….`,
    });
  };

  const handleGenerateReport = () => {
    if (!canManage) return;
    if (!genPeriod.trim()) {
      toast({
        title: "Missing reporting period",
        description: "Enter a date range such as 2026-12-01 to 2026-12-31.",
        variant: "destructive",
      });
      return;
    }
    const created = generateComplianceReport(
      {
        type: genType,
        period: genPeriod.trim(),
        sections: genSections,
      },
      user.name,
    );
    setGenOpen(false);
    setGenPeriod(getDefaultPeriod());
    toast({
      title: "Report generated",
      description: `${created.name} completed (${created.fileSize ?? "ready"}) with SHA-256 checksum.`,
    });
  };

  const handleSaveSchedule = () => {
    if (!canManage) return;
    const name = schedName.trim() || `${schedFrequency} ${schedType.toUpperCase()}`;
    const delivery = schedDelivery.trim() || "Email to compliance@";
    if (editingScheduleId) {
      const updated = updateComplianceSchedule(
        editingScheduleId,
        {
          name,
          type: schedType,
          frequency: schedFrequency,
          delivery,
          nextRun: getNextRunIso(schedFrequency),
        },
        user.name,
      );
      if (updated) {
        toast({
          title: "Schedule updated",
          description: `${updated.name} — ${updated.frequency}, ${updated.delivery}.`,
        });
      }
    } else {
      addComplianceSchedule(
        {
          name,
          type: schedType,
          frequency: schedFrequency,
          nextRun: getNextRunIso(schedFrequency),
          delivery,
        },
        user.name,
      );
      toast({
        title: "Schedule created",
        description: `${name} — ${schedFrequency}, ${delivery}.`,
      });
    }
    setSchedOpen(false);
    resetScheduleForm();
    setShowSchedules(true);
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

  const stats = useMemo(
    () => ({
      total: allReports.length,
      completed: allReports.filter((r) => r.status === "completed").length,
      inProgress: allReports.filter(
        (r) => r.status === "generating" || r.status === "scheduled",
      ).length,
      activeSchedules: allSchedules.filter((s) => s.enabled).length,
    }),
    [allReports, allSchedules],
  );

  const selectedRpt = selectedReportId
    ? allReports.find((r) => r.id === selectedReportId) ?? null
    : null;

  const totalSanctions = restrictedCountries.length + governance.sanctionedIdentities.length;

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
                  stats.inProgress > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stats.inProgress > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {stats.inProgress > 0
                  ? `${stats.inProgress} report${stats.inProgress === 1 ? "" : "s"} scheduled or running`
                  : `${stats.completed} certified report${stats.completed === 1 ? "" : "s"} ready`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Compliance Reports &amp; Sanctions
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Generate SHA-256 sealed SOC 2, GDPR, PCI DSS, and HIPAA attestation artifacts, manage delivery schedules, and govern fleet-wide sanctions lists.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSanctionsSheetOpen(true)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldBan className="h-3.5 w-3.5" />
              Fleet Sanctions ({totalSanctions})
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowSchedules((prev) => !prev)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Calendar className="h-3.5 w-3.5" />
              {showSchedules ? "Hide" : "Show"} Schedules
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
            {canManage ? (
              <Button
                size="sm"
                onClick={() => setGenOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Generate Report
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading compliance reports…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Compliance metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
                statusFilter === "all" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Reports</span>
                <FileText className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.total}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                SOC 2 · GDPR · PCI · HIPAA · Custom
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((s) => (s === "completed" ? "all" : "completed"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
                statusFilter === "completed"
                  ? "border-primary ring-1 ring-primary/30"
                  : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Completed</span>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.completed}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Ready for PDF / JSON download
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((s) => (s === "in_progress" ? "all" : "in_progress"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
                statusFilter === "in_progress"
                  ? "border-primary ring-1 ring-primary/30"
                  : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">In Progress</span>
                <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.inProgress}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Generating or scheduled runs
              </p>
            </button>

            <button
              type="button"
              onClick={() => setShowSchedules((prev) => !prev)}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
                showSchedules ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Schedules</span>
                <Calendar className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.activeSchedules}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {allSchedules.length} total configured
              </p>
            </button>
          </section>

          {/* Fleet Sanctions & Restricted Countries Summary Card */}
          <Card className="min-w-0">
            <CardHeader className="flex flex-col gap-2 pb-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Globe className="h-4 w-4 shrink-0 text-primary" />
                  Fleet Sanctions &amp; Restricted Jurisdictions
                </h2>
                <p className="text-xs text-muted-foreground">
                  Live platform-wide sanctions policy enforced across every Prop Admin desk and Trader Portal checkout/KYC flow.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setSanctionsSheetOpen(true)}>
                <ShieldBan className="me-1.5 h-3.5 w-3.5" />
                {canManage ? "Manage Blacklist" : "Inspect Blacklist"}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="me-1 text-xs font-medium text-muted-foreground">
                  Restricted Countries:
                </span>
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
                <span className="me-1 text-xs font-medium text-muted-foreground">
                  Fleet-Banned Identities ({governance.sanctionedIdentities.length}):
                </span>
                {governance.sanctionedIdentities.length === 0 ? (
                  <span className="text-xs text-muted-foreground">None blocked</span>
                ) : (
                  governance.sanctionedIdentities.slice(0, 5).map((s) => (
                    <Badge key={s.id} variant="outline" className="font-mono text-[10px]">
                      {s.type}: {s.value}
                    </Badge>
                  ))
                )}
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
              {[
                { id: "all", label: "All" },
                { id: "soc2", label: "SOC 2" },
                { id: "gdpr", label: "GDPR" },
                { id: "pci", label: "PCI DSS" },
                { id: "hipaa", label: "HIPAA" },
                { id: "custom", label: "Custom" },
              ].map((pill) => (
                <Button
                  key={pill.id}
                  size="sm"
                  variant={typeFilter === pill.id ? "default" : "outline"}
                  onClick={() => setTypeFilter(pill.id)}
                  className="h-8 text-xs"
                >
                  {pill.label}
                </Button>
              ))}
            </div>
          </div>

          {/* Reports table */}
          <Card className="min-w-0">
            <CardHeader className="pb-2">
              <h2 className="text-base font-semibold">Reports</h2>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px]">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Name</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Type</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Period</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Sections</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Generated</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Size</th>
                      <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Status</th>
                      <th className="px-4 py-3 text-end text-xs font-medium text-muted-foreground">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
                          No compliance reports match the current filters.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((rpt) => (
                        <tr key={rpt.id} className="transition-colors hover:bg-muted/30">
                          <td className="px-4 py-3 text-sm font-medium">{rpt.name}</td>
                          <td className="px-4 py-3">
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] uppercase",
                                FRAMEWORK_BADGE_CLASS[rpt.type] ?? FRAMEWORK_BADGE_CLASS.custom,
                              )}
                            >
                              {rpt.type}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                            {rpt.period}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex max-w-[240px] flex-wrap gap-1">
                              {rpt.sections.slice(0, 2).map((sec) => (
                                <Badge key={sec} variant="secondary" className="text-[10px]">
                                  {sec}
                                </Badge>
                              ))}
                              {rpt.sections.length > 2 ? (
                                <Badge variant="secondary" className="text-[10px]">
                                  +{rpt.sections.length - 2}
                                </Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                            {rpt.generatedAt ? new Date(rpt.generatedAt).toLocaleDateString() : "—"}
                          </td>
                          <td className="px-4 py-3 text-sm tabular-nums whitespace-nowrap">
                            {rpt.fileSize ?? "—"}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge tone={statusTones[rpt.status] ?? "info"}>
                              {rpt.status}
                            </StatusBadge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 gap-1 px-2 text-xs"
                                onClick={() => setSelectedReportId(rpt.id)}
                              >
                                <Eye className="h-3 w-3" /> View
                              </Button>
                              {rpt.status === "completed" ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-xs"
                                  onClick={() => handleDownloadPdf(rpt)}
                                >
                                  <Download className="h-3 w-3" /> PDF
                                </Button>
                              ) : null}
                              {rpt.status !== "completed" && canManage ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 gap-1 px-2 text-xs"
                                  onClick={() => {
                                    const updated = runReport(rpt.id, user.name);
                                    if (updated) {
                                      toast({
                                        title: "Report completed",
                                        description: `${updated.name} generated with SHA-256 checksum.`,
                                      });
                                    }
                                  }}
                                >
                                  <Play className="h-3 w-3" /> Run Now
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Schedules */}
          {showSchedules ? (
            <Card className="min-w-0">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Scheduled Reports</h2>
                  {canManage ? (
                    <Button size="sm" onClick={openCreateSchedule}>
                      <Plus className="me-1 h-3.5 w-3.5" /> Add Schedule
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px]">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Name</th>
                        <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Type</th>
                        <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Frequency</th>
                        <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Next Run</th>
                        <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Delivery</th>
                        <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">Status</th>
                        {canManage ? (
                          <th className="px-4 py-3 text-end text-xs font-medium text-muted-foreground">Actions</th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {allSchedules.length === 0 ? (
                        <tr>
                          <td
                            colSpan={canManage ? 7 : 6}
                            className="px-4 py-8 text-center text-sm text-muted-foreground"
                          >
                            No automated compliance schedules configured yet.
                          </td>
                        </tr>
                      ) : (
                        allSchedules.map((sch) => (
                          <tr key={sch.id} className="transition-colors hover:bg-muted/30">
                            <td className="px-4 py-3 text-sm font-medium">{sch.name}</td>
                            <td className="px-4 py-3">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] uppercase",
                                  FRAMEWORK_BADGE_CLASS[sch.type] ?? FRAMEWORK_BADGE_CLASS.custom,
                                )}
                              >
                                {sch.type}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 text-sm">{sch.frequency}</td>
                            <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                              {new Date(sch.nextRun).toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-xs text-muted-foreground">{sch.delivery}</td>
                            <td className="px-4 py-3">
                              <StatusBadge tone={sch.enabled ? "success" : "warning"}>
                                {sch.enabled ? "enabled" : "disabled"}
                              </StatusBadge>
                            </td>
                            {canManage ? (
                              <td className="px-4 py-3">
                                <div className="flex items-center justify-end gap-1">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-xs"
                                    onClick={() => {
                                      const next = toggleSchedule(sch.id, user.name);
                                      if (next) {
                                        toast({
                                          title: next.enabled
                                            ? "Schedule enabled"
                                            : "Schedule disabled",
                                          description: `${next.name} ${next.enabled ? "enabled" : "disabled"}.`,
                                        });
                                      }
                                    }}
                                  >
                                    {sch.enabled ? "Disable" : "Enable"}
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7"
                                    aria-label={`Edit ${sch.name}`}
                                    onClick={() => openEditSchedule(sch)}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="outline"
                                    className="h-7 w-7"
                                    aria-label={`Run ${sch.name} now`}
                                    onClick={() => {
                                      const generated = runScheduleNow(sch.id, user.name);
                                      if (generated) {
                                        toast({
                                          title: "Out-of-cycle report generated",
                                          description: `${generated.name} materialized and next run advanced.`,
                                        });
                                      }
                                    }}
                                  >
                                    <Play className="h-3 w-3" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                    aria-label={`Delete ${sch.name}`}
                                    onClick={() => setPendingAction({ kind: "delete_schedule", schedule: sch })}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </td>
                            ) : null}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </PageAsyncBoundary>

        {/* Report Detail Sheet */}
        <Sheet
          open={selectedRpt !== null}
          onOpenChange={(open) => {
            if (!open) setSelectedReportId(null);
          }}
        >
          <SheetContent size="lg">
            {selectedRpt ? (
              <>
                <SheetHeader>
                  <SheetTitle className="flex flex-wrap items-center gap-2">
                    <span>{selectedRpt.name}</span>
                  </SheetTitle>
                  <SheetDescription>
                    Attestation metadata, included control domains, and downloadable SHA-256 artifacts.
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/20 p-3 text-xs sm:grid-cols-2">
                    <div>
                      <p className="text-muted-foreground">Framework</p>
                      <Badge
                        variant="outline"
                        className={cn(
                          "mt-1 text-[10px] uppercase",
                          FRAMEWORK_BADGE_CLASS[selectedRpt.type] ?? FRAMEWORK_BADGE_CLASS.custom,
                        )}
                      >
                        {selectedRpt.type}
                      </Badge>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Status</p>
                      <div className="mt-1">
                        <StatusBadge tone={statusTones[selectedRpt.status] ?? "info"}>
                          {selectedRpt.status}
                        </StatusBadge>
                      </div>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Period</p>
                      <p className="mt-0.5 tabular-nums">{selectedRpt.period}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">File Size</p>
                      <p className="mt-0.5 tabular-nums">{selectedRpt.fileSize ?? "—"}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-muted-foreground">Generated At</p>
                      <p className="mt-0.5 tabular-nums">
                        {selectedRpt.generatedAt
                          ? new Date(selectedRpt.generatedAt).toLocaleString()
                          : "Not yet generated"}
                      </p>
                    </div>
                    {selectedRpt.checksum ? (
                      <div className="sm:col-span-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-muted-foreground">SHA-256 Checksum</p>
                          <DrawerCopyButton
                            value={selectedRpt.checksum}
                            label="Copy hash"
                            toastTitle="SHA-256 checksum copied"
                            variant="ghost"
                            className="h-6 px-1.5 text-[10px]"
                          />
                        </div>
                        <p className="mt-0.5 break-all font-mono text-[11px]">
                          {selectedRpt.checksum}
                        </p>
                      </div>
                    ) : null}
                  </div>

                  <Separator />

                  <div>
                    <p className="mb-2 text-xs font-medium text-muted-foreground">
                      Included Control Sections ({selectedRpt.sections.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedRpt.sections.map((sec) => (
                        <Badge key={sec} variant="secondary" className="text-xs">
                          {sec}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </SheetBody>

                <SheetFooter className="flex-wrap sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setSelectedReportId(null)}>
                    Close
                  </Button>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedRpt.status === "completed" ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDownloadJson(selectedRpt)}
                        >
                          <Download className="me-1.5 h-3.5 w-3.5" />
                          Download JSON
                        </Button>
                        <Button size="sm" onClick={() => handleDownloadPdf(selectedRpt)}>
                          <Download className="me-1.5 h-3.5 w-3.5" />
                          Download PDF
                        </Button>
                      </>
                    ) : canManage ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          const updated = runReport(selectedRpt.id, user.name);
                          if (updated) {
                            toast({
                              title: "Report completed",
                              description: `${updated.name} generated with SHA-256 checksum.`,
                            });
                          }
                        }}
                      >
                        <RefreshCw className="me-1.5 h-3.5 w-3.5" />
                        Run &amp; Complete
                      </Button>
                    ) : null}
                  </div>
                </SheetFooter>
              </>
            ) : null}
          </SheetContent>
        </Sheet>

        {/* Generate report dialog */}
        <Dialog open={genOpen} onOpenChange={setGenOpen}>
          <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Generate compliance report</DialogTitle>
              <DialogDescription>
                Pick the regulatory framework, reporting period, and sections to include. The report is sealed with a SHA-256 checksum immediately.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="gen-type">Framework</Label>
                <Select value={genType} onValueChange={(v) => setGenType(v as ReportType)}>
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
                  placeholder="YYYY-MM-DD to YYYY-MM-DD"
                />
              </div>
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">Sections</legend>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {SECTION_OPTIONS.map((sec) => (
                    <label key={sec} className="flex cursor-pointer items-center gap-1.5 text-xs">
                      <Checkbox
                        checked={genSections.includes(sec)}
                        onCheckedChange={(v) =>
                          setGenSections((prev) =>
                            v === true
                              ? prev.includes(sec)
                                ? prev
                                : [...prev, sec]
                              : prev.filter((s) => s !== sec),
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
              <Button variant="outline" onClick={() => setGenOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleGenerateReport} disabled={genSections.length === 0 || !canManage}>
                <Play className="me-1 h-4 w-4" /> Generate
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Create / Edit schedule dialog */}
        <Dialog
          open={schedOpen}
          onOpenChange={(open) => {
            setSchedOpen(open);
            if (!open) resetScheduleForm();
          }}
        >
          <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editingScheduleId ? "Edit report schedule" : "Schedule automated report"}
              </DialogTitle>
              <DialogDescription>
                The report regenerates on this cadence and is delivered automatically.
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
                <Select value={schedType} onValueChange={(v) => setSchedType(v as ReportType)}>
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
              <Button
                variant="outline"
                onClick={() => {
                  setSchedOpen(false);
                  resetScheduleForm();
                }}
              >
                Cancel
              </Button>
              <Button onClick={handleSaveSchedule} disabled={!canManage}>
                <Calendar className="me-1 h-4 w-4" />
                {editingScheduleId ? "Save Changes" : "Create Schedule"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Fleet Sanctions & Jurisdiction Blacklist Drawer */}
        <Sheet open={sanctionsSheetOpen} onOpenChange={setSanctionsSheetOpen}>
          <SheetContent size="lg">
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2">
                <ShieldBan className="h-4 w-4 text-destructive" />
                Fleet Sanctions &amp; Restricted Countries
              </SheetTitle>
              <SheetDescription>
                Changes propagate immediately to Prop Admin KYC/payout checks and Trader Portal registration/checkout via shared governance state.
              </SheetDescription>
            </SheetHeader>
            <SheetBody className="space-y-6">
              {!canManage ? (
                <DrawerReadOnlyNotice message="Your role has read-only access to the fleet sanctions policy. Only Super Admins or Security Officers can modify restricted jurisdictions or banned identities." />
              ) : null}
              <div className="space-y-2.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Restricted ISO-2 Jurisdictions ({restrictedCountries.length} blocked)
                </Label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {SANCTIONABLE_COUNTRIES.map((c) => {
                    const checked = restrictedCountries.includes(c.iso);
                    return (
                      <label
                        key={c.iso}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs",
                          canManage ? "cursor-pointer hover:bg-muted/40" : "opacity-80",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <Checkbox
                            checked={checked}
                            disabled={!canManage}
                            onCheckedChange={() => {
                              if (canManage) handleCountryClick(c.iso, c.name);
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
                  {canManage
                    ? "Add Fleet-Banned Identity (Email / IP / Document Hash)"
                    : "Fleet-Banned Identities"}
                </Label>
                {canManage ? (
                  <>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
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
                        className="h-9 text-xs sm:col-span-2"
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
                    <div className="flex flex-wrap gap-2">
                      <Input
                        className="h-9 min-w-[180px] flex-1 text-xs"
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
                    <p className="py-3 text-center text-xs text-muted-foreground">
                      No fleet-banned identities configured.
                    </p>
                  ) : (
                    governance.sanctionedIdentities.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-start justify-between gap-2 rounded-md border p-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="destructive" className="text-[10px]">
                              {entry.type}
                            </Badge>
                            <span className="truncate font-mono font-medium">{entry.value}</span>
                          </div>
                          <p className="text-muted-foreground">{entry.reason}</p>
                          <p className="text-[10px] text-muted-foreground tabular-nums">
                            Added by {entry.addedBy} · {entry.addedAt.slice(0, 10)}
                          </p>
                        </div>
                        {canManage ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                            aria-label={`Remove ${entry.value}`}
                            onClick={() =>
                              setPendingAction({
                                kind: "remove_identity",
                                id: entry.id,
                                value: entry.value,
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </SheetBody>
            <SheetFooter className="sm:justify-between">
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {restrictedCountries.length} jurisdictions · {governance.sanctionedIdentities.length} identities blocked
              </span>
              <Button variant="outline" size="sm" onClick={() => setSanctionsSheetOpen(false)}>
                Close
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>

        {/* Sensitive Action Confirmation Dialog */}
        <SensitiveActionDialog
          open={pendingAction !== null}
          onOpenChange={(open) => {
            if (!open) setPendingAction(null);
          }}
          actionKey={
            pendingAction?.kind === "unblock_country"
              ? "compliance.country_unblocked"
              : pendingAction?.kind === "remove_identity"
                ? "compliance.sanction_identity_removed"
                : "compliance.schedule_delete"
          }
          title={
            pendingAction?.kind === "unblock_country"
              ? `Unblock jurisdiction ${pendingAction.name} (${pendingAction.iso})`
              : pendingAction?.kind === "remove_identity"
                ? `Remove sanctioned identity ${pendingAction.value}`
                : pendingAction?.kind === "delete_schedule"
                  ? `Delete schedule "${pendingAction.schedule.name}"`
                  : "Confirm sensitive action"
          }
          consequence={
            pendingAction?.kind === "unblock_country"
              ? "Removing this country from the fleet sanctions list immediately permits registration and checkout across all tenants."
              : pendingAction?.kind === "remove_identity"
                ? "Removing this identity lifts the platform-wide block across every Prop Admin desk and Trader Portal flow."
                : "Automated recurring generation for this compliance report will stop immediately."
          }
          requireReason
          onExecute={(reason) => {
            if (!pendingAction) return;
            if (pendingAction.kind === "unblock_country") {
              applyCountryBlockToggle(pendingAction.iso, true, reason);
            } else if (pendingAction.kind === "remove_identity") {
              removeSanctionedIdentity(pendingAction.id, pendingAction.value, reason);
            } else if (pendingAction.kind === "delete_schedule") {
              deleteComplianceSchedule(pendingAction.schedule.id, user.name);
              toast({
                title: "Schedule deleted",
                description: `${pendingAction.schedule.name} removed.`,
              });
            }
            setPendingAction(null);
          }}
        />
      </PageContent>
    </Page>
  );
}
