"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";

interface ModuleOverride {
  id: string;
  name: string;
  icon: string;
  iconClass: string;
  horizonDays: number;
  footprintTb: string;
  trigger: string;
  status: "Active" | "Overridden";
}

interface ExportSchedule {
  id: string;
  initials: string;
  badgeClass: string;
  recipient: string;
  frequency: "Daily" | "Weekly" | "Monthly";
  frequencyDetail: string;
  dayOfWeek: string;
  triggerTime: string;
  scope: string;
  modules: string[];
  severities: string[];
  actorFilter: string;
  format: "Parquet" | "JSON" | "CSV";
  compression: string;
  endpointUrl: string;
  attachMerkleProof: boolean;
  nextRunRelative: string;
  nextRunDate: string;
  status: "Active" | "Paused";
  activeSince: string;
}

const INITIAL_MODULES: ModuleOverride[] = [
  { id: "trading", name: "Trading & Execution", icon: "candlestick_chart", iconClass: "text-primary", horizonDays: 2555, footprintTb: "18.4 TB", trigger: "Immediate WORM Seal", status: "Active" },
  { id: "risk", name: "Portfolio & Risk", icon: "shield_with_heart", iconClass: "text-primary", horizonDays: 2555, footprintTb: "8.2 TB", trigger: "7-Year Lock", status: "Active" },
  { id: "checkout", name: "Checkout & Payments", icon: "account_balance_wallet", iconClass: "text-tertiary", horizonDays: 1825, footprintTb: "5.1 TB", trigger: "Glacier Transition", status: "Overridden" },
  { id: "kyc", name: "KYC & AML Verification", icon: "verified_user", iconClass: "text-primary", horizonDays: 3650, footprintTb: "4.6 TB", trigger: "Strict AML Lock", status: "Overridden" },
  { id: "ai", name: "AI Ingestion & Prompts", icon: "neurology", iconClass: "text-muted-foreground", horizonDays: 730, footprintTb: "3.2 TB", trigger: "Auto-Purge Raw", status: "Overridden" },
  { id: "support", name: "Support & Helpdesk", icon: "support_agent", iconClass: "text-primary", horizonDays: 1095, footprintTb: "2.3 TB", trigger: "Anonymized Archive", status: "Active" },
];

const INITIAL_SCHEDULES: ExportSchedule[] = [
  {
    id: "SCH-AUD-001",
    initials: "CO",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed",
    recipient: "compliance-ops@terradesk.io",
    frequency: "Weekly",
    frequencyDetail: "Weekly (Mon 00:00 UTC)",
    dayOfWeek: "Monday",
    triggerTime: "00:00 UTC",
    scope: "Severity: High, Critical · Risk",
    modules: ["Portfolio & Risk", "Checkout & Revenue", "KYC & AML"],
    severities: ["High Severity", "Critical"],
    actorFilter: "*",
    format: "Parquet",
    compression: "Snappy / GZIP (AES-256 encrypted archive)",
    endpointUrl: "https://vault.compliance.terradesk.io/v2/sec-stream",
    attachMerkleProof: true,
    nextRunRelative: "in 18 hours",
    nextRunDate: "May 19 00:00 UTC",
    status: "Active",
    activeSince: "2024-06-12 (48 runs, 0 fails)",
  },
  {
    id: "SCH-AUD-002",
    initials: "MV",
    badgeClass: "bg-secondary-fixed text-on-secondary-fixed",
    recipient: "marcus.vance@alphamedia.de",
    frequency: "Daily",
    frequencyDetail: "Daily (23:59 UTC)",
    dayOfWeek: "Monday",
    triggerTime: "23:59 UTC",
    scope: "Trading, Checkout · All Levels",
    modules: ["Trading & Execution", "Checkout & Revenue"],
    severities: ["Informational", "Notice", "Warning", "High Severity", "Critical"],
    actorFilter: "*",
    format: "CSV",
    compression: "Snappy / GZIP (AES-256 encrypted archive)",
    endpointUrl: "https://vault.compliance.terradesk.io/v2/daily-ledger",
    attachMerkleProof: true,
    nextRunRelative: "in 9 hours",
    nextRunDate: "May 18 23:59 UTC",
    status: "Active",
    activeSince: "2024-08-01 (290 runs, 0 fails)",
  },
  {
    id: "SCH-AUD-003",
    initials: "FI",
    badgeClass: "bg-tertiary-fixed text-on-tertiary-fixed",
    recipient: "regulatory-reporting@finra-audit.org",
    frequency: "Monthly",
    frequencyDetail: "Monthly (1st of month)",
    dayOfWeek: "Monday",
    triggerTime: "00:00 UTC",
    scope: "SEC 17a-4 Ledger Diff & WORM Cert",
    modules: ["Trading & Execution", "Portfolio & Risk", "Checkout & Revenue"],
    severities: ["High Severity", "Critical"],
    actorFilter: "sys_*",
    format: "JSON",
    compression: "Zstandard (Level 19 - Maximum Density)",
    endpointUrl: "https://finra-gateway.terradesk.io/v1/worm",
    attachMerkleProof: true,
    nextRunRelative: "in 13 days",
    nextRunDate: "Jun 01 00:00 UTC",
    status: "Active",
    activeSince: "2024-01-01 (16 runs, 0 fails)",
  },
  {
    id: "SCH-AUD-004",
    initials: "DE",
    badgeClass: "bg-surface-container-highest text-on-surface",
    recipient: "sec-compliance@deloitte-audit.com",
    frequency: "Monthly",
    frequencyDetail: "Monthly (15th of month)",
    dayOfWeek: "Monday",
    triggerTime: "00:00 UTC",
    scope: "Complete KYC & AML Verification Trail",
    modules: ["KYC & AML"],
    severities: ["Warning", "High Severity", "Critical"],
    actorFilter: "kyc_*",
    format: "Parquet",
    compression: "Snappy / GZIP (AES-256 encrypted archive)",
    endpointUrl: "https://assessor.deloitte-audit.com/ingest/kyc",
    attachMerkleProof: true,
    nextRunRelative: "in 27 days",
    nextRunDate: "Jun 15 00:00 UTC",
    status: "Active",
    activeSince: "2024-04-15 (13 runs, 0 fails)",
  },
  {
    id: "SCH-AUD-005",
    initials: "SO",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed",
    recipient: "security-operations@terradesk.io",
    frequency: "Daily",
    frequencyDetail: "Daily (06:00 UTC)",
    dayOfWeek: "Monday",
    triggerTime: "06:00 UTC",
    scope: "Auth, API Keys, Credential Rotations",
    modules: ["Portfolio & Risk", "AI & Prompt Ingestion"],
    severities: ["Warning", "High Severity", "Critical"],
    actorFilter: "user_*",
    format: "JSON",
    compression: "Raw Stream with ChaCha20-Poly1305",
    endpointUrl: "https://siem.terradesk.io/v2/secops",
    attachMerkleProof: true,
    nextRunRelative: "in 15 hours",
    nextRunDate: "May 19 06:00 UTC",
    status: "Active",
    activeSince: "2024-09-10 (251 runs, 0 fails)",
  },
  {
    id: "SCH-AUD-006",
    initials: "TX",
    badgeClass: "bg-surface-container text-on-surface-variant",
    recipient: "tax-accounting@alphamedia.de",
    frequency: "Weekly",
    frequencyDetail: "Weekly (Sun 23:00 UTC)",
    dayOfWeek: "Sunday",
    triggerTime: "23:00 UTC",
    scope: "Accounting, Payout Reversals",
    modules: ["Checkout & Revenue"],
    severities: ["Notice", "Warning", "High Severity"],
    actorFilter: "payout_*",
    format: "CSV",
    compression: "Snappy / GZIP (AES-256 encrypted archive)",
    endpointUrl: "https://erp.alphamedia.de/tax/import",
    attachMerkleProof: false,
    nextRunRelative: "in 8 hours",
    nextRunDate: "May 18 23:00 UTC",
    status: "Paused",
    activeSince: "2024-11-01 (27 runs, 0 fails)",
  },
];

const MONTHLY_TREND = [
  { month: "Jun", tb: 21.4, px: 38 },
  { month: "Jul", tb: 23.8, px: 42 },
  { month: "Aug", tb: 25.1, px: 44 },
  { month: "Sep", tb: 27.6, px: 48 },
  { month: "Oct", tb: 29.9, px: 52 },
  { month: "Nov", tb: 31.4, px: 55 },
  { month: "Dec", tb: 33.0, px: 59 },
  { month: "Jan", tb: 34.8, px: 64 },
  { month: "Feb", tb: 36.1, px: 68 },
  { month: "Mar", tb: 37.2, px: 72 },
  { month: "Apr", tb: 38.0, px: 78 },
  { month: "May", tb: 38.8, px: 84 },
];

const TARGET_MODULE_CHOICES = [
  "Trading & Execution",
  "Portfolio & Risk",
  "Checkout & Revenue",
  "KYC & AML",
  "AI & Prompt Ingestion",
  "Support",
];

const SEVERITY_CHOICES = ["Informational", "Notice", "Warning", "High Severity", "Critical"];

export function AuditRetentionStitchPage() {
  const [purgeStrategy, setPurgeStrategy] = React.useState("Soft-Delete (WORM Cold Archival)");
  const [cloudDestination, setCloudDestination] = React.useState(
    "Amazon S3 Glacier Vault (eu-west-1 / Enclave-Locked)",
  );
  const [modules, setModules] = React.useState<ModuleOverride[]>(INITIAL_MODULES);
  const [selectedMonth, setSelectedMonth] = React.useState(MONTHLY_TREND[MONTHLY_TREND.length - 1]);
  const [tiersOptimized, setTiersOptimized] = React.useState(false);

  // Automated schedules state
  const [schedules, setSchedules] = React.useState<ExportSchedule[]>(INITIAL_SCHEDULES);
  const [scheduleSearch, setScheduleSearch] = React.useState("");

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = React.useState<ExportSchedule | null>(null);
  const [complianceAck, setComplianceAck] = React.useState(false);
  const [justificationText, setJustificationText] = React.useState(
    "Migrated to real-time Kafka SIEM event sink. Confirmed with Lead Compliance Officer Elena Althaus.",
  );

  // Create / Edit Schedule Drawer state
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [editingScheduleId, setEditingScheduleId] = React.useState<string | null>(null);
  const [formRecipient, setFormRecipient] = React.useState("compliance-ops@terradesk.io");
  const [formFrequency, setFormFrequency] = React.useState<"Daily" | "Weekly" | "Monthly">("Weekly");
  const [formDayOfWeek, setFormDayOfWeek] = React.useState("Monday");
  const [formTriggerTime, setFormTriggerTime] = React.useState("00:00 UTC");
  const [formModules, setFormModules] = React.useState<string[]>([
    "Portfolio & Risk",
    "Checkout & Revenue",
    "KYC & AML",
  ]);
  const [formSeverities, setFormSeverities] = React.useState<string[]>(["High Severity", "Critical"]);
  const [formActorFilter, setFormActorFilter] = React.useState("");
  const [formFormat, setFormFormat] = React.useState<"Parquet" | "JSON" | "CSV">("Parquet");
  const [formCompression, setFormCompression] = React.useState("Snappy / GZIP (AES-256 encrypted archive)");
  const [formEndpointUrl, setFormEndpointUrl] = React.useState("https://vault.compliance.terradesk.io/v2/sec-stream");
  const [formAttachProof, setFormAttachProof] = React.useState(true);
  const [testPayloadStatus, setTestPayloadStatus] = React.useState<string | null>(null);

  useEscapeKey(Boolean(deleteTarget) || drawerOpen, () => {
    if (deleteTarget) setDeleteTarget(null);
    else if (drawerOpen) setDrawerOpen(false);
  });

  const activeCount = schedules.filter((s) => s.status === "Active").length;

  const filteredSchedules = React.useMemo(() => {
    const q = scheduleSearch.trim().toLowerCase();
    if (!q) return schedules;
    return schedules.filter((s) =>
      `${s.id} ${s.recipient} ${s.scope} ${s.format} ${s.frequencyDetail}`.toLowerCase().includes(q),
    );
  }, [schedules, scheduleSearch]);

  const handleManualSnapshot = () => {
    const snapshot = {
      cluster: "LD4-COLD-01",
      snapshotId: `SNAP-WORM-${Date.now().toString().slice(-6)}`,
      totalRecords: 41842910,
      purgeStrategy,
      cloudDestination,
      modules: modules.map((m) => ({ name: m.name, horizonDays: m.horizonDays, footprint: m.footprintTb })),
      capturedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${snapshot.snapshotId.toLowerCase()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    recordAudit("manual_cold_snapshot", "RetentionVault", snapshot.snapshotId, { destination: cloudDestination });
    toast({
      title: "Cold Snapshot Triggered",
      description: `${snapshot.snapshotId} sealed to ${cloudDestination.split(" (")[0]} and manifest downloaded.`,
    });
  };

  const handleSaveConfig = () => {
    recordAudit("retention_config_saved", "RetentionPolicy", "global", {
      purgeStrategy,
      cloudDestination,
      overridesCount: modules.filter((m) => m.status === "Overridden").length,
    });
    toast({
      title: "Retention Policy Saved",
      description: `Hardware WORM policy synced to ${cloudDestination.split(" (")[0]}.`,
    });
  };

  const handleModuleHorizonBump = (modId: string) => {
    setModules((prev) =>
      prev.map((m) =>
        m.id === modId
          ? {
              ...m,
              horizonDays: m.horizonDays + 365,
              status: "Overridden",
            }
          : m,
      ),
    );
    toast({
      title: "Horizon Extended (+365d)",
      description: "Click Save Configuration to commit statutory override to KMS Vault.",
    });
  };

  const handleOptimizeTiers = () => {
    setTiersOptimized(true);
    recordAudit("storage_tiers_optimized", "RetentionVault", "LD4-COLD-01", { estimatedSavings: "$384.20/mo" });
    toast({
      title: "Cold Tier Migration Queued",
      description: "14.2M records older than 1y queued for Glacier compaction — saving $384.20/mo.",
    });
  };

  const openScheduleDrawer = (sched: ExportSchedule | null) => {
    setTestPayloadStatus(null);
    if (sched) {
      setEditingScheduleId(sched.id);
      setFormRecipient(sched.recipient);
      setFormFrequency(sched.frequency);
      setFormDayOfWeek(sched.dayOfWeek);
      setFormTriggerTime(sched.triggerTime);
      setFormModules(sched.modules);
      setFormSeverities(sched.severities);
      setFormActorFilter(sched.actorFilter);
      setFormFormat(sched.format);
      setFormCompression(sched.compression);
      setFormEndpointUrl(sched.endpointUrl);
      setFormAttachProof(sched.attachMerkleProof);
    } else {
      setEditingScheduleId(null);
      setFormRecipient("");
      setFormFrequency("Weekly");
      setFormDayOfWeek("Monday");
      setFormTriggerTime("00:00 UTC");
      setFormModules(["Portfolio & Risk", "KYC & AML"]);
      setFormSeverities(["High Severity", "Critical"]);
      setFormActorFilter("*");
      setFormFormat("Parquet");
      setFormCompression("Snappy / GZIP (AES-256 encrypted archive)");
      setFormEndpointUrl("https://vault.compliance.terradesk.io/v2/sec-stream");
      setFormAttachProof(true);
    }
    setDrawerOpen(true);
  };

  const handleSaveSchedule = () => {
    const cleanRecipient = formRecipient.trim();
    if (!cleanRecipient) {
      toast({
        title: "Recipient Email Required",
        description: "Enter at least one authorized compliance email address.",
        variant: "destructive",
      });
      return;
    }

    const freqDetail =
      formFrequency === "Daily"
        ? `Daily (${formTriggerTime})`
        : formFrequency === "Weekly"
          ? `Weekly (${formDayOfWeek.slice(0, 3)} ${formTriggerTime})`
          : `Monthly (1st ${formTriggerTime})`;
    const scopeStr = `${formModules.slice(0, 2).join(", ") || "All"} · ${formSeverities.slice(-1)[0] ?? "All Levels"}`;

    if (editingScheduleId) {
      setSchedules((prev) =>
        prev.map((s) =>
          s.id === editingScheduleId
            ? {
                ...s,
                recipient: cleanRecipient,
                frequency: formFrequency,
                frequencyDetail: freqDetail,
                dayOfWeek: formDayOfWeek,
                triggerTime: formTriggerTime,
                scope: scopeStr,
                modules: formModules,
                severities: formSeverities,
                actorFilter: formActorFilter || "*",
                format: formFormat,
                compression: formCompression,
                endpointUrl: formEndpointUrl,
                attachMerkleProof: formAttachProof,
              }
            : s,
        ),
      );
      recordAudit("export_schedule_updated", "ExportSchedule", editingScheduleId, { recipient: cleanRecipient });
      toast({ title: `Updated ${editingScheduleId}`, description: `Schedule synced for ${cleanRecipient}.` });
    } else {
      const nextNum = String(schedules.length + 1).padStart(3, "0");
      const newId = `SCH-AUD-${nextNum}`;
      const initials = cleanRecipient.slice(0, 2).toUpperCase();
      const created: ExportSchedule = {
        id: newId,
        initials,
        badgeClass: "bg-primary-fixed text-primary-foreground-fixed",
        recipient: cleanRecipient,
        frequency: formFrequency,
        frequencyDetail: freqDetail,
        dayOfWeek: formDayOfWeek,
        triggerTime: formTriggerTime,
        scope: scopeStr,
        modules: formModules,
        severities: formSeverities,
        actorFilter: formActorFilter || "*",
        format: formFormat,
        compression: formCompression,
        endpointUrl: formEndpointUrl,
        attachMerkleProof: formAttachProof,
        nextRunRelative: "in 24 hours",
        nextRunDate: `Tomorrow ${formTriggerTime}`,
        status: "Active",
        activeSince: `${new Date().toISOString().slice(0, 10)} (0 runs)`,
      };
      setSchedules((prev) => [created, ...prev]);
      recordAudit("export_schedule_created", "ExportSchedule", newId, { recipient: cleanRecipient, format: formFormat });
      toast({ title: `Created ${newId}`, description: `Automated ${formFormat} pipeline active for ${cleanRecipient}.` });
    }
    setDrawerOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (!complianceAck || !justificationText.trim()) {
      toast({
        title: "Compliance Attestation Required",
        description: "Check the regulatory confirmation box and provide a decommission justification.",
        variant: "destructive",
      });
      return;
    }
    setSchedules((prev) => prev.filter((s) => s.id !== deleteTarget.id));
    recordAudit("export_schedule_deleted", "ExportSchedule", deleteTarget.id, {
      recipient: deleteTarget.recipient,
      reason: justificationText.trim(),
    });
    toast({
      title: `Schedule ${deleteTarget.id} Deleted`,
      description: `Pipeline stopped for ${deleteTarget.recipient}. Historical archives remain WORM locked.`,
    });
    setDeleteTarget(null);
  };

  return (
    <>
      <div className="flex flex-col w-full pb-16 space-y-6">
        <div className="flex flex-col space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-label text-on-surface-variant">
              <span>Operations</span>
              <PortalIcon name="chevron_right" className="text-[13px] text-muted-foreground" />
              <span>Settings &amp; Audit</span>
              <PortalIcon name="chevron_right" className="text-[13px] text-muted-foreground" />
              <span className="text-on-surface font-semibold">Retention &amp; Export Scheduling</span>
            </div>
            <div className="flex items-center gap-4 text-xs font-label">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                <span>
                  Archival Sync: <strong className="text-on-surface font-semibold">1.14ms</strong>
                </span>
              </div>
              <div className="h-3 w-px bg-surface-container-highest" />
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <PortalIcon name="cloud_done" className="text-[14px] text-primary" />
                <span>
                  Storage Quota: <strong className="text-on-surface font-semibold">68.4% Nominal</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 rounded-lg bg-surface-container-low text-[11px] font-label text-on-surface-variant">
            <div className="flex items-center gap-2 truncate">
              <span className="inline-flex items-center justify-center w-2 h-2 rounded-full bg-primary" />
              <span className="font-bold tracking-wider text-primary uppercase text-[10px]">
                SEC RULE 17A-4 &amp; FINRA 4511
              </span>
              <span className="text-muted-foreground">·</span>
              <span className="tracking-wide text-muted-foreground truncate">
                WORM RETENTION ARCHITECTURE · AUTOMATED PRUNING · ENCLAVE ATTESTATION VERIFIED
              </span>
            </div>
            <div className="flex items-center gap-2 ps-4 flex-shrink-0 font-mono text-[10px] text-muted-foreground">
              <span className="px-1.5 py-0.5 rounded bg-surface-container font-medium text-on-surface-variant">
                CLUSTER: LD4-COLD-01
              </span>
              <span className="text-primary font-semibold flex items-center gap-1">
                <PortalIcon name="verified" className="text-[12px]" />
                IMMUTABLE
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-2">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-primary-fixed/40 text-primary flex items-center justify-center flex-shrink-0 shadow-sm mt-0.5">
              <PortalIcon name="hard_drive_2" className="text-[28px]" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-headline font-bold text-on-surface tracking-tight">
                  Retention &amp; Export Scheduling
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[11px] font-bold font-label tracking-wide uppercase">
                  WORM Vault Active
                </span>
              </div>
              <p className="text-sm text-muted-foreground font-body mt-1 max-w-2xl leading-relaxed">
                Configure compliance data retention horizons, cryptographic WORM archival policies, and recurring
                multi-cloud audit export pipelines.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
            <button
              type="button"
              onClick={handleManualSnapshot}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold font-label transition-colors shadow-sm"
            >
              <PortalIcon name="download_for_offline" className="text-[16px] text-muted-foreground" />
              <span>Manual Cold Snapshot</span>
            </button>
            <button
              type="button"
              onClick={handleSaveConfig}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-bold font-label shadow-sm transition-all"
            >
              <PortalIcon name="verified_user" className="text-[16px]" />
              <span>Save Configuration</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">Total Audit Records</span>
              <span className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-primary">
                <PortalIcon name="receipt_long" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-headline font-bold text-on-surface tracking-tight">41,842,910</div>
              <div className="flex items-center gap-2 mt-1.5 text-xs font-label">
                <span className="inline-flex items-center text-primary font-bold">
                  <PortalIcon name="trending_up" className="text-[14px]" />
                  +6.8% MoM
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="text-on-surface-variant truncate">Indexed in WORM vault</span>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">
                Records Older Than 1y
              </span>
              <span className="w-8 h-8 rounded-lg bg-tertiary-fixed flex items-center justify-center text-tertiary">
                <PortalIcon name="history" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-headline font-bold text-on-surface tracking-tight">14,290,140</div>
              <div className="flex items-center gap-2 mt-1.5 text-xs font-label">
                <span className="px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant text-[10px] font-bold">
                  {tiersOptimized ? "Compaction Queued" : "Eligible for Cold Storage"}
                </span>
                <span className="text-muted-foreground font-medium">34.1% of total</span>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">Scheduled Exports</span>
              <span className="w-8 h-8 rounded-lg bg-primary-fixed/40 flex items-center justify-center text-primary">
                <PortalIcon name="schedule_send" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-headline font-bold text-on-surface tracking-tight">
                {activeCount} Active Pipelines
              </div>
              <div className="flex items-center gap-2 mt-1.5 text-xs font-label">
                <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-bold">
                  All nominal
                </span>
                <span className="text-muted-foreground font-medium">0 failing · 100% SLA</span>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">
                Last Automated Export
              </span>
              <span className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-muted-foreground">
                <PortalIcon name="done_all" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3">
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-headline font-bold text-on-surface tracking-tight">28 mins ago</span>
                <span className="font-mono text-[11px] text-muted-foreground">0x8f2d...419b</span>
              </div>
              <div className="flex items-center gap-1.5 mt-1.5 text-xs font-label text-on-surface-variant truncate">
                <PortalIcon name="send" className="text-[14px] text-primary" />
                <span className="truncate">
                  Recipient: <strong className="font-semibold text-on-surface">FINRA / SecOps Audit Trail</strong>
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 p-6 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-base font-headline font-bold text-on-surface">
                    Retention Policy &amp; Archival Governance
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-bold font-label uppercase">
                    SEC Rule 17a-4 Compliant
                  </span>
                </div>
                <p className="text-xs text-muted-foreground font-body mt-0.5">
                  Define statutory hold durations, hardware-enforced deletion triggers, and enclave KMS bindings.
                </p>
              </div>
              <PortalIcon name="policy" className="text-muted-foreground text-[20px]" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-on-surface font-label">Default Statutory Horizon</label>
                  <span className="text-[11px] text-primary font-semibold font-label">7 Years (FINRA)</span>
                </div>
                <div className="relative flex items-center">
                  <input
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs font-semibold text-on-surface pe-10 focus:outline-none cursor-default"
                    readOnly
                    type="text"
                    value="2,555 days (7 Years Minimum)"
                  />
                  <PortalIcon name="lock" className="absolute end-3 text-[18px] text-muted-foreground" />
                </div>
                <p className="text-[11px] text-muted-foreground font-body">
                  Cryptographically enforced non-erasable and non-rewritable minimum.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-on-surface font-label">
                  Purge Strategy &amp; Cryptographic Action
                </label>
                <div className="relative">
                  <select
                    value={purgeStrategy}
                    onChange={(e) => setPurgeStrategy(e.target.value)}
                    aria-label="Purge Strategy"
                    className="w-full appearance-none px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs font-semibold text-on-surface pe-10 focus:outline-none cursor-pointer"
                  >
                    <option>Soft-Delete (WORM Cold Archival)</option>
                    <option>Hard-Delete (Cryptographic Shredding)</option>
                  </select>
                  <PortalIcon name="expand_more" className="absolute end-3 top-2.5 text-[18px] text-muted-foreground pointer-events-none" />
                </div>
                <p className="text-[11px] text-muted-foreground font-body">
                  Preserves tamper-evident Merkle roots for verification.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-on-surface font-label">Archive Cloud Destination</label>
                <div className="relative">
                  <select
                    value={cloudDestination}
                    onChange={(e) => setCloudDestination(e.target.value)}
                    aria-label="Archive Cloud Destination"
                    className="w-full appearance-none px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs font-semibold text-on-surface pe-10 focus:outline-none cursor-pointer"
                  >
                    <option>Amazon S3 Glacier Vault (eu-west-1 / Enclave-Locked)</option>
                    <option>Google Cloud Storage Coldline (Immutable Bucket)</option>
                    <option>Azure Immutable Blob Storage (Hot/Cold Tier)</option>
                    <option>Local Encrypted Hardware Vault (Frankfurt NAS)</option>
                  </select>
                  <PortalIcon name="expand_more" className="absolute end-3 top-2.5 text-[18px] text-muted-foreground pointer-events-none" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-on-surface font-label">KMS Vault Key ID (WORM Signing)</label>
                <div className="flex items-center px-3.5 py-2.5 rounded-xl bg-surface-container-low">
                  <span className="font-mono text-[11px] text-on-surface truncate flex-1">
                    arn:aws:kms:eu-west-1:941820491:key/audit-worm-2025
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText("arn:aws:kms:eu-west-1:941820491:key/audit-worm-2025");
                      toast({ title: "Key ARN Copied", description: "KMS Vault Key ARN copied to clipboard." });
                    }}
                    className="text-muted-foreground hover:text-primary transition-colors ms-2"
                    title="Copy Key ARN"
                    aria-label="Copy Key ARN"
                  >
                    <PortalIcon name="content_copy" className="text-[16px]" />
                  </button>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-container-low flex items-start gap-3">
              <PortalIcon name="security_update_good" className="text-primary text-[18px] mt-0.5" />
              <div className="text-xs text-on-surface-variant leading-relaxed">
                <strong className="font-semibold text-on-surface">WORM Preservation Guarantee:</strong> Soft-delete
                migrates purged records into compressed Glacier storage while retaining immutable SHA-256 Merkle proofs
                across all tenant partitions. Early expungement requests are rejected by cloud hardware lock.
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">
                  Per-Module Retention Overrides
                </span>
                <span className="text-xs text-muted-foreground font-label">{modules.length} Modules Configured (Click Horizon to Extend)</span>
              </div>
              <div className="overflow-hidden rounded-xl bg-surface-container-low">
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="bg-surface-container text-muted-foreground font-bold font-label uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3.5">Module Name</th>
                        <th className="py-2.5 px-3">Horizon</th>
                        <th className="py-2.5 px-3">Footprint</th>
                        <th className="py-2.5 px-3">Trigger</th>
                        <th className="py-2.5 px-3 text-end">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y-0 text-on-surface font-body">
                      {modules.map((mod) => (
                        <tr key={mod.id} className="hover:bg-surface-container transition-colors">
                          <td className="py-2.5 px-3.5 font-medium flex items-center gap-2">
                            <PortalIcon name={mod.icon} className={`text-[16px] ${mod.iconClass}`} />
                            <span>{mod.name}</span>
                          </td>
                          <td className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleModuleHorizonBump(mod.id)}
                              title="Extend retention horizon by 1 year"
                              className="inline-flex items-center gap-1 bg-surface-container-lowest hover:bg-primary/10 px-2 py-1 rounded-md transition-colors"
                            >
                              <span className="font-mono font-semibold text-[11px]">{mod.horizonDays}</span>
                              <span className="text-[10px] text-muted-foreground">d</span>
                            </button>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-on-surface-variant">{mod.footprintTb}</td>
                          <td className="py-2.5 px-3 text-muted-foreground text-[11px]">{mod.trigger}</td>
                          <td className="py-2.5 px-3 text-end">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                mod.status === "Active"
                                  ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                                  : "bg-secondary-fixed text-on-secondary-fixed-variant"
                              }`}
                            >
                              {mod.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 p-6 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between space-y-6">
            <div>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-headline font-bold text-on-surface">Storage &amp; Growth Trajectory</h2>
                  <p className="text-xs text-muted-foreground font-body mt-0.5">ClickHouse Cloud Cluster + S3 Glacier Vault</p>
                </div>
                <span className="px-2 py-1 rounded bg-surface-container-low font-mono text-[11px] text-on-surface-variant font-semibold">
                  Tier 1
                </span>
              </div>

              <div className="mt-5 p-4 rounded-xl bg-surface-container-low space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-bold font-label text-on-surface">
                    {tiersOptimized ? "34.1 TB Used (Optimized)" : "38.8 TB Used"}
                  </span>
                  <span className="text-xs font-mono text-muted-foreground">
                    50.0 TB Quota ({tiersOptimized ? "68.2%" : "77.6%"})
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-surface-container-highest overflow-hidden flex">
                  <div className="h-full bg-primary" style={{ width: "16.5%" }} title="Hot NVMe: 6.4 TB" />
                  <div
                    className="h-full bg-primary-container"
                    style={{ width: tiersOptimized ? "26.6%" : "36.6%" }}
                    title="Warm SSD: 14.2 TB"
                  />
                  <div
                    className="h-full bg-tertiary-container"
                    style={{ width: tiersOptimized ? "25.1%" : "24.5%" }}
                    title="Cold Glacier: 18.2 TB"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-label text-muted-foreground pt-1">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-primary" />
                    <span>Hot (Live)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-primary-container" />
                    <span>Warm (Vector)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-tertiary-container" />
                    <span>Cold (Glacier)</span>
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">
                    Monthly Ingestion Trend ({selectedMonth.month}: {selectedMonth.tb} TB)
                  </span>
                  <span className="text-[11px] font-mono text-primary font-semibold">Avg +3.1 TB/mo</span>
                </div>
                <div className="h-24 pt-4 flex items-end justify-between gap-1.5 px-2">
                  {MONTHLY_TREND.map((item) => {
                    const isSelected = selectedMonth.month === item.month;
                    return (
                      <button
                        key={item.month}
                        type="button"
                        onClick={() => setSelectedMonth(item)}
                        aria-label={`${item.month}: ${item.tb} TB`}
                        className="flex-1 flex flex-col items-center gap-1 group relative cursor-pointer"
                      >
                        <div
                          className={`w-full rounded-t transition-all ${
                            isSelected ? "bg-primary shadow-sm" : "bg-primary/45 group-hover:bg-primary/80"
                          }`}
                          style={{ height: `${item.px}px` }}
                        />
                        <span
                          className={`text-[9px] font-mono ${
                            isSelected ? "font-bold text-primary" : "text-muted-foreground"
                          }`}
                        >
                          {item.month}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 space-y-2">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-low text-xs">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="bolt" className="text-[16px] text-primary" />
                    <span className="font-medium text-on-surface">Hot NVMe (ClickHouse Live, 90d)</span>
                  </div>
                  <div className="text-end">
                    <span className="font-mono font-bold text-on-surface">6.4 TB</span>
                    <span className="text-muted-foreground text-[11px] ms-1">(16.5%)</span>
                  </div>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-low text-xs">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="filter_drama" className="text-[16px] text-primary" />
                    <span className="font-medium text-on-surface">Warm SSD (Vector Ingest, 365d)</span>
                  </div>
                  <div className="text-end">
                    <span className="font-mono font-bold text-on-surface">
                      {tiersOptimized ? "9.5 TB" : "14.2 TB"}
                    </span>
                    <span className="text-muted-foreground text-[11px] ms-1">
                      ({tiersOptimized ? "27.8%" : "36.6%"})
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-low text-xs">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="ac_unit" className="text-[16px] text-tertiary" />
                    <span className="font-medium text-on-surface">Cold Glacier Vault (WORM Immutable)</span>
                  </div>
                  <div className="text-end">
                    <span className="font-mono font-bold text-on-surface">18.2 TB</span>
                    <span className="text-muted-foreground text-[11px] ms-1">(46.9%)</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 flex items-center justify-between bg-surface-container-low p-3.5 rounded-xl">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-label block">
                  Estimated Monthly Storage Fee
                </span>
                <span className="text-lg font-headline font-bold text-on-surface">
                  {tiersOptimized ? "$1,458.30" : "$1,842.50"}{" "}
                  <span className="text-xs font-normal text-muted-foreground">/ mo</span>
                </span>
              </div>
              <button
                type="button"
                onClick={handleOptimizeTiers}
                disabled={tiersOptimized}
                className="px-3 py-1.5 rounded-lg bg-surface-container text-xs font-bold font-label text-on-surface hover:bg-surface-container-high disabled:opacity-60 transition-colors"
              >
                {tiersOptimized ? "Tiers Optimized ✓" : "Optimize Tiers"}
              </button>
            </div>
          </div>
        </div>

        <div className="p-6 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-headline font-bold text-on-surface">
                  Automated Compliance &amp; Audit Exports
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-bold font-label">
                  {activeCount} Active
                </span>
              </div>
              <p className="text-xs text-muted-foreground font-body mt-0.5">
                Periodic encrypted delivery of audit journals and transaction streams directly to compliance officers,
                external auditors, and regulatory bodies.
              </p>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              <div className="relative">
                <PortalIcon name="search" className="absolute start-3 top-2.5 text-[16px] text-muted-foreground pointer-events-none" />
                <input
                  value={scheduleSearch}
                  onChange={(e) => setScheduleSearch(e.target.value)}
                  className="ps-9 pe-3 py-2 rounded-lg bg-surface-container-low text-xs text-on-surface placeholder:text-muted-foreground focus:outline-none w-56"
                  placeholder="Search schedules..."
                  type="text"
                />
              </div>
              <button
                type="button"
                onClick={() => openScheduleDrawer(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-bold font-label shadow-sm transition-colors"
              >
                <PortalIcon name="add" className="text-[16px]" />
                <span>New Export Schedule</span>
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl bg-surface-container-low">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-surface-container text-muted-foreground font-bold font-label uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Schedule ID</th>
                    <th className="py-3 px-4">Recipient</th>
                    <th className="py-3 px-4">Frequency</th>
                    <th className="py-3 px-4">Scope &amp; Filter</th>
                    <th className="py-3 px-4">Format</th>
                    <th className="py-3 px-4">Next Run</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y-0 text-on-surface font-body">
                  {filteredSchedules.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-muted-foreground">
                        No scheduled export pipelines match &ldquo;{scheduleSearch}&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    filteredSchedules.map((sched) => (
                      <tr key={sched.id} className="hover:bg-surface-container transition-colors">
                        <td
                          className={`py-3 px-4 font-mono font-semibold ${
                            sched.status === "Active" ? "text-primary" : "text-muted-foreground"
                          }`}
                        >
                          {sched.id}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[10px] ${sched.badgeClass}`}
                            >
                              {sched.initials}
                            </div>
                            <span className={`font-medium ${sched.status === "Paused" ? "text-muted-foreground" : ""}`}>
                              {sched.recipient}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-surface-container font-medium text-[11px]">
                            {sched.frequencyDetail}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-[10px] font-medium">
                            {sched.scope}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono text-[11px] font-semibold text-muted-foreground">{sched.format}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`font-medium ${sched.status === "Paused" ? "text-muted-foreground" : "text-on-surface"}`}>
                            {sched.nextRunRelative}
                          </span>
                          <span className="text-muted-foreground text-[11px] block">{sched.nextRunDate}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              sched.status === "Active"
                                ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                                : "bg-surface-container-highest text-muted-foreground"
                            }`}
                          >
                            {sched.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-end">
                          <div className="flex items-center justify-end gap-1 text-muted-foreground">
                            <button
                              type="button"
                              onClick={() => {
                                exportToCsv(
                                  [
                                    {
                                      scheduleId: sched.id,
                                      recipient: sched.recipient,
                                      scope: sched.scope,
                                      format: sched.format,
                                      endpoint: sched.endpointUrl,
                                      dispatchedAt: new Date().toISOString(),
                                    },
                                  ],
                                  [
                                    { key: "scheduleId", header: "Schedule ID", value: (r) => r.scheduleId },
                                    { key: "recipient", header: "Recipient", value: (r) => r.recipient },
                                    { key: "scope", header: "Scope", value: (r) => r.scope },
                                    { key: "format", header: "Format", value: (r) => r.format },
                                    { key: "endpoint", header: "Endpoint", value: (r) => r.endpoint },
                                    { key: "dispatchedAt", header: "Dispatched At", value: (r) => r.dispatchedAt },
                                  ],
                                  `${sched.id.toLowerCase()}-instant-export.csv`,
                                );
                                recordAudit("instant_export_triggered", "ExportSchedule", sched.id, {
                                  recipient: sched.recipient,
                                });
                              }}
                              className="p-1 rounded hover:text-primary hover:bg-surface-container-highest transition-colors"
                              title="Trigger Instant Export"
                              aria-label={`Trigger instant export for ${sched.id}`}
                            >
                              <PortalIcon name="bolt" className="text-[16px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openScheduleDrawer(sched)}
                              className="p-1 rounded hover:text-on-surface hover:bg-surface-container-highest transition-colors"
                              title="Edit Schedule"
                              aria-label={`Edit ${sched.id}`}
                            >
                              <PortalIcon name="edit" className="text-[16px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const nextStatus = sched.status === "Active" ? "Paused" : "Active";
                                setSchedules((prev) =>
                                  prev.map((item) => (item.id === sched.id ? { ...item, status: nextStatus } : item)),
                                );
                                recordAudit("export_schedule_toggled", "ExportSchedule", sched.id, { status: nextStatus });
                                toast({
                                  title: `${sched.id} ${nextStatus}`,
                                  description: `Delivery to ${sched.recipient} is now ${nextStatus.toLowerCase()}.`,
                                });
                              }}
                              className="p-1 rounded hover:text-primary hover:bg-surface-container-highest transition-colors"
                              title={sched.status === "Active" ? "Pause Schedule" : "Resume Schedule"}
                              aria-label={`${sched.status === "Active" ? "Pause" : "Resume"} ${sched.id}`}
                            >
                              <PortalIcon name={sched.status === "Active" ? "pause" : "play_arrow"} className="text-[16px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setComplianceAck(false);
                                setDeleteTarget(sched);
                              }}
                              className="p-1 rounded hover:text-error hover:bg-surface-container-highest transition-colors"
                              title="Delete Schedule"
                              aria-label={`Delete ${sched.id}`}
                            >
                              <PortalIcon name="delete" className="text-[16px]" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-low flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs font-label">
          <div className="flex items-start gap-3 max-w-3xl">
            <PortalIcon name="verified" className="text-primary text-[20px] flex-shrink-0 mt-0.5" />
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              <strong className="text-on-surface font-semibold">
                SEC Rule 17a-4(f) &amp; FINRA Rule 4511 WORM Retention Standard
              </strong>{" "}
              — All data destruction schedules enforce hardware-level Write Once Read Many write-locks. Early deletion
              is cryptographically prevented across all configured cold storage enclaves.
            </p>
          </div>
          <div className="flex items-center gap-4 flex-shrink-0 text-[11px] text-muted-foreground font-mono">
            <span>
              Merkle Root: <strong className="text-on-surface font-normal">0x7c49...b19e</strong>
            </span>
            <span className="text-surface-container-highest">|</span>
            <span className="flex items-center gap-1 text-primary">
              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
              Sig: Level-4 Verified
            </span>
          </div>
        </div>
      </div>

      {deleteTarget && (
        <div
          aria-modal="true"
          role="alertdialog"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-[520px] bg-surface-container-lowest rounded-2xl shadow-[0_24px_48px_rgba(46,50,48,0.22)] overflow-hidden">
            <div className="px-7 pt-7 pb-4 bg-surface-container-low/70 flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-error-container/60 flex items-center justify-center flex-shrink-0 text-error shadow-sm">
                <PortalIcon name="warning" className="text-[26px]" />
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-headline font-bold text-on-surface tracking-tight leading-snug">
                    Delete Export Pipeline Schedule?
                  </h2>
                  <button
                    type="button"
                    aria-label="Close dialog"
                    onClick={() => setDeleteTarget(null)}
                    className="text-muted-foreground hover:text-on-surface p-1 rounded-lg hover:bg-surface-container transition-colors"
                  >
                    <PortalIcon name="close" className="text-[20px]" />
                  </button>
                </div>
                <p className="text-xs text-muted-foreground font-medium mt-1 leading-relaxed">
                  Permanently delete automated export schedule{" "}
                  <span className="font-mono font-semibold text-on-surface">{deleteTarget.id}</span> (
                  <span className="text-on-surface-variant font-medium">{deleteTarget.recipient}</span>)
                </p>
              </div>
            </div>

            <div className="p-7 space-y-5">
              <div className="bg-error-container/40 p-4 rounded-xl flex items-start gap-3">
                <PortalIcon name="gavel" className="text-error text-[20px] mt-0.5 flex-shrink-0" />
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  <strong className="text-error font-bold block mb-0.5">Regulatory Notice:</strong> Deleting this
                  scheduled export pipeline will immediately halt automated delivery to compliance officers. Historical
                  exports previously dispatched remain preserved in immutable WORM cold storage.
                </p>
              </div>

              <div className="bg-surface-container-low p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between pb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground font-label">
                    Pipeline Architecture Snapshot
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed-variant">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                    {deleteTarget.status}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="bg-surface-container-lowest p-2.5 rounded-lg">
                    <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider block mb-0.5">
                      Schedule ID
                    </span>
                    <span className="font-mono font-bold text-on-surface">{deleteTarget.id}</span>
                  </div>
                  <div className="bg-surface-container-lowest p-2.5 rounded-lg">
                    <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider block mb-0.5">
                      Data Format
                    </span>
                    <span className="font-medium text-on-surface">{deleteTarget.format}</span>
                  </div>
                  <div className="col-span-2 bg-surface-container-lowest p-2.5 rounded-lg">
                    <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider block mb-0.5">
                      Primary Recipient Sink
                    </span>
                    <span className="font-medium text-on-surface font-mono text-[11px]">{deleteTarget.recipient}</span>
                  </div>
                  <div className="bg-surface-container-lowest p-2.5 rounded-lg">
                    <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider block mb-0.5">
                      Cadence
                    </span>
                    <span className="font-medium text-on-surface">{deleteTarget.frequencyDetail}</span>
                  </div>
                  <div className="bg-surface-container-lowest p-2.5 rounded-lg">
                    <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider block mb-0.5">
                      Active Since
                    </span>
                    <span className="font-medium text-on-surface">{deleteTarget.activeSince}</span>
                  </div>
                </div>
              </div>

              <label className="flex items-start gap-3 p-3 rounded-xl hover:bg-surface-container-low transition-colors cursor-pointer group select-none">
                <input
                  checked={complianceAck}
                  onChange={(e) => setComplianceAck(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                  type="checkbox"
                />
                <span className="text-xs text-on-surface font-medium leading-snug">
                  I confirm that regulatory notice requirements for modifying this compliance stream have been
                  satisfied.
                </span>
              </label>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">
                    Decommission Justification Reason <span className="text-error">*</span>
                  </label>
                  <span className="text-[10px] text-muted-foreground">Logged to SEC 17a-4 Audit Trail</span>
                </div>
                <textarea
                  value={justificationText}
                  onChange={(e) => setJustificationText(e.target.value)}
                  className="w-full bg-surface-container-low text-on-surface text-xs font-medium rounded-xl p-3 focus:outline-none focus:bg-surface-container-lowest transition-all resize-none leading-relaxed"
                  rows={3}
                />
              </div>
            </div>

            <div className="px-7 py-4 bg-surface-container-low/60 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface bg-surface-container hover:bg-surface-container-high transition-colors"
              >
                Cancel &amp; Keep Schedule
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="bg-error hover:bg-on-error-container text-destructive-foreground font-semibold rounded-xl px-5 py-2.5 text-xs shadow-sm flex items-center gap-1.5 transition-all"
              >
                <span>Permanently Delete Schedule</span>
                <PortalIcon name="delete" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {drawerOpen && (
        <>
          <div
            className="fixed inset-0 bg-inverse-surface/35 backdrop-blur-[2px] z-50 transition-opacity"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            aria-modal="true"
            role="dialog"
            className="fixed top-0 end-0 h-full w-[95vw] sm:w-[600px] bg-surface-bright z-50 shadow-2xl flex flex-col justify-between overflow-hidden"
          >
            <div className="p-6 bg-surface-container-low shrink-0 border-b border-border/30 relative">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5 pe-6">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary-fixed text-primary-foreground-fixed-variant font-label">
                      {editingScheduleId ? `${editingScheduleId} (Edit Mode)` : "New Export Schedule"}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide bg-tertiary-fixed text-on-tertiary-fixed font-label flex items-center gap-1">
                      <PortalIcon name="verified" className="text-[13px]" />
                      WORM Certified
                    </span>
                  </div>
                  <h2 className="font-headline text-xl font-bold text-on-surface tracking-tight">
                    Configure Compliance Export Schedule
                  </h2>
                  <p className="text-xs text-on-surface-variant font-body leading-relaxed">
                    Schedule recurring encrypted delivery of audit journals and transaction streams directly to
                    compliance officers, external auditors, or regulatory repositories.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close schedule drawer"
                  className="w-8 h-8 rounded-xl bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0"
                >
                  <PortalIcon name="close" className="text-lg" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <section className="space-y-2">
                <label className="block text-xs font-bold text-on-surface font-label uppercase tracking-wider">
                  Recipient Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 start-0 ps-3.5 flex items-center pointer-events-none text-muted-foreground">
                    <PortalIcon name="alternate_email" className="text-[18px]" />
                  </div>
                  <input
                    value={formRecipient}
                    onChange={(e) => setFormRecipient(e.target.value)}
                    className="w-full bg-surface-container-low text-on-surface text-xs rounded-xl ps-10 pe-4 py-2.5 font-medium placeholder-tsc focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                    placeholder="e.g. auditor@regulator.gov"
                    type="email"
                  />
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-label mt-1">
                  <PortalIcon name="lock" className="text-[14px] text-primary" />
                  <span>Multiple emails can be comma-separated. PGP public key encryption enforced.</span>
                </div>
              </section>

              <section className="space-y-3 p-4 bg-surface-container-low rounded-2xl">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-on-surface font-label uppercase tracking-wider">
                    Frequency &amp; Trigger Timing
                  </label>
                  <span className="text-[11px] font-semibold text-primary font-label">UTC Synced</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(["Daily", "Weekly", "Monthly"] as const).map((freq) => (
                    <button
                      key={freq}
                      type="button"
                      onClick={() => setFormFrequency(freq)}
                      className={`text-center py-2 px-3 rounded-xl text-xs font-semibold transition-all ${
                        formFrequency === freq
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "bg-surface text-muted-foreground hover:bg-surface-container"
                      }`}
                    >
                      {freq}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground font-label">Day of Week</label>
                    <select
                      value={formDayOfWeek}
                      onChange={(e) => setFormDayOfWeek(e.target.value)}
                      className="w-full bg-surface text-on-surface text-xs rounded-xl px-3 py-2 font-medium focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                    >
                      {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Sunday"].map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground font-label">Trigger Time (UTC)</label>
                    <input
                      value={formTriggerTime}
                      onChange={(e) => setFormTriggerTime(e.target.value)}
                      className="w-full bg-surface text-on-surface text-xs rounded-xl px-3 py-2 font-medium focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                      type="text"
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-on-surface font-label uppercase tracking-wider mb-2">
                    Target Modules (Ledger Partitions)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {TARGET_MODULE_CHOICES.map((mod) => {
                      const active = formModules.includes(mod);
                      return (
                        <button
                          key={mod}
                          type="button"
                          onClick={() =>
                            setFormModules((prev) =>
                              prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod],
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            active
                              ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                              : "bg-surface-container text-muted-foreground hover:bg-surface-container-high"
                          }`}
                        >
                          {active && <PortalIcon name="check" className="text-[14px]" />}
                          {mod}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-on-surface font-label uppercase tracking-wider mb-2">
                    Event Severity Level
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {SEVERITY_CHOICES.map((sev) => {
                      const active = formSeverities.includes(sev);
                      return (
                        <button
                          key={sev}
                          type="button"
                          onClick={() =>
                            setFormSeverities((prev) =>
                              prev.includes(sev) ? prev.filter((s) => s !== sev) : [...prev, sev],
                            )
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                            active
                              ? sev === "Critical"
                                ? "bg-error-container text-destructive-foreground-container"
                                : "bg-tertiary-fixed text-on-tertiary-fixed"
                              : "bg-surface-container text-muted-foreground"
                          }`}
                        >
                          {sev}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-on-surface font-label uppercase tracking-wider">
                    Entity / Actor Filter Expression
                  </label>
                  <input
                    value={formActorFilter}
                    onChange={(e) => setFormActorFilter(e.target.value)}
                    className="w-full bg-surface-container-low text-on-surface text-xs rounded-xl px-3.5 py-2 font-mono placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                    placeholder="e.g. user_*, rule_*, * (All)"
                    type="text"
                  />
                </div>
              </section>

              <section className="space-y-3.5 p-4 bg-surface-container-low rounded-2xl">
                <h4 className="text-xs font-bold text-on-surface font-label uppercase tracking-wider flex items-center gap-1.5">
                  <PortalIcon name="enhanced_encryption" className="text-[18px] text-primary" />
                  Export Delivery &amp; Cryptographic Packaging
                </h4>
                <div className="space-y-2">
                  <label className="text-[11px] font-semibold text-muted-foreground font-label">Serialization Format</label>
                  <div className="space-y-2">
                    {(
                      [
                        { id: "Parquet", title: "Apache Parquet (Columnar / Analytics)", desc: "Recommended for Athena, Databricks, and SEC pipelines." },
                        { id: "JSON", title: "Canonical JSON (RFC 8785)", desc: "Deterministically sorted key pairs ideal for verification." },
                        { id: "CSV", title: "CSV (Financial / Spreadsheet)", desc: "Standard tabular dump suitable for manual review." },
                      ] as const
                    ).map((opt) => (
                      <label key={opt.id} className="flex items-start gap-2.5 p-2.5 bg-surface rounded-xl cursor-pointer">
                        <input
                          checked={formFormat === opt.id}
                          onChange={() => setFormFormat(opt.id)}
                          className="mt-0.5 text-primary focus:ring-primary"
                          name="export-format"
                          type="radio"
                        />
                        <div className="text-xs">
                          <span className="font-bold text-on-surface block">{opt.title}</span>
                          <span className="text-[11px] text-muted-foreground">{opt.desc}</span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-muted-foreground font-label">
                    Compression &amp; Cipher Layer
                  </label>
                  <select
                    value={formCompression}
                    onChange={(e) => setFormCompression(e.target.value)}
                    className="w-full bg-surface text-on-surface text-xs rounded-xl px-3 py-2 font-medium focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                  >
                    <option>Snappy / GZIP (AES-256 encrypted archive)</option>
                    <option>Zstandard (Level 19 - Maximum Density)</option>
                    <option>Raw Stream with ChaCha20-Poly1305</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-muted-foreground font-label">
                      Destination Rail &amp; Endpoint URL
                    </label>
                    <span className="text-[10px] font-bold text-primary">mTLS 1.3 Active</span>
                  </div>
                  <input
                    value={formEndpointUrl}
                    onChange={(e) => setFormEndpointUrl(e.target.value)}
                    className="w-full bg-surface text-on-surface text-xs rounded-xl px-3 py-2 font-mono font-medium focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                    type="text"
                  />
                </div>

                <div className="p-3 bg-surface rounded-xl flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-on-surface">Attach Cryptographic Merkle Proof</p>
                    <p className="text-[11px] text-muted-foreground leading-snug">
                      Include SHA-256 leaf proofs and hardware enclave signature in ZIP bundle.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      checked={formAttachProof}
                      onChange={(e) => setFormAttachProof(e.target.checked)}
                      className="sr-only peer"
                      type="checkbox"
                    />
                    <div className="w-10 h-6 bg-surface-container-highest rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary" />
                  </label>
                </div>

                {testPayloadStatus && (
                  <div className="p-3 rounded-xl bg-primary/10 text-primary text-xs font-mono">
                    {testPayloadStatus}
                  </div>
                )}
              </section>
            </div>

            <div className="p-5 bg-surface-container-low shrink-0 border-t border-border/30 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-2 text-xs font-bold text-muted-foreground hover:text-on-surface transition-colors font-label"
              >
                Cancel
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setTestPayloadStatus(
                      `202 Accepted · Dry-run ${formFormat} packet signed & verified against ${formEndpointUrl}`,
                    );
                    toast({
                      title: "Test Payload Delivered",
                      description: `Verified mTLS 1.3 handshake with ${formEndpointUrl}.`,
                    });
                  }}
                  className="px-3.5 py-2 bg-surface text-on-surface text-xs font-semibold rounded-xl hover:bg-surface-container-high transition-colors shadow-sm flex items-center gap-1.5 font-label"
                >
                  <PortalIcon name="play_arrow" className="text-[16px]" />
                  Test Payload
                </button>
                <button
                  type="button"
                  onClick={handleSaveSchedule}
                  className="px-5 py-2.5 bg-primary text-primary-foreground text-xs font-semibold rounded-xl shadow-sm hover:opacity-95 active:scale-95 transition-all flex items-center gap-1.5 font-label"
                >
                  <span>Save &amp; Activate Export Schedule</span>
                  <PortalIcon name="check" className="text-[16px]" />
                </button>
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
