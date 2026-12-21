"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type ReportType =
  | "SOC 2 Type II"
  | "PCI-DSS SAQ-D"
  | "AML / BSA Audit"
  | "GDPR Art. 30 ROPA"
  | "MiFID II RTS 25"
  | "Multi-Module Custom";

type ReportStatus =
  | "Ready (WORM Sealed)"
  | "Generating"
  | "Enclave Verified"
  | "Archived";

type ExportFormat = "PDF Bundle" | "CSV Archive" | "Excel (.xlsx)" | "Parquet Lake";

interface ComplianceReport {
  id: string;
  title: string;
  standard: ReportType;
  period: string;
  modules: string[];
  artifactLabel: string;
  formatCategory: "PDF" | "CSV" | "Parquet" | "Excel";
  sizeMb: string;
  icon: string;
  iconColorClass: string;
  requesterInitials: string;
  requesterName: string;
  requesterRole: string;
  status: ReportStatus;
  progress?: number;
  generatedAgo: string;
  generatedUtc: string;
  merkleRoot: string;
  enclaveSig: string;
}

const INITIAL_REPORTS: ComplianceReport[] = [
  {
    id: "REP-2025-SOC2-Q2",
    title: "SOC 2 Type II Security & Availability Bundle",
    standard: "SOC 2 Type II",
    period: "Jan 01, 2025 – Mar 31, 2025",
    modules: ["Audit Log", "Change Diffs", "KYC", "Checkout", "Risk"],
    artifactLabel: "PDF + Sig",
    formatCategory: "PDF",
    sizeMb: "18.6 MB",
    icon: "picture_as_pdf",
    iconColorClass: "text-error",
    requesterInitials: "MV",
    requesterName: "Marcus Vance",
    requesterRole: "CRO (Internal)",
    status: "Ready (WORM Sealed)",
    generatedAgo: "14m ago",
    generatedUtc: "14:28:01 UTC",
    merkleRoot: "0x8fa4c210e9b3119c",
    enclaveSig: "ed25519:sig_soc2_q2_99a41f0b",
  },
  {
    id: "REP-2025-AML-M04",
    title: "AML / BSA Monthly Inspection Package",
    standard: "AML / BSA Audit",
    period: "Apr 01, 2025 – Apr 30, 2025",
    modules: ["KYC Trails", "AML Hits", "SARs"],
    artifactLabel: "CSV Tarball",
    formatCategory: "CSV",
    sizeMb: "42.1 MB",
    icon: "folder_zip",
    iconColorClass: "text-tertiary",
    requesterInitials: "EA",
    requesterName: "Elena Althaus",
    requesterRole: "Ops Risk Lead",
    status: "Ready (WORM Sealed)",
    generatedAgo: "3h ago",
    generatedUtc: "11:12:44 UTC",
    merkleRoot: "0x5c31a802d714f22a",
    enclaveSig: "ed25519:sig_aml_m04_72c019e4",
  },
  {
    id: "REP-2025-MIFID-RTS25",
    title: "MiFID II RTS 25 Clock Sync & Drop Copy",
    standard: "MiFID II RTS 25",
    period: "May 01, 2025 – May 15, 2025",
    modules: ["Clock Skew", "FIX Drops", "Orders"],
    artifactLabel: "Parquet Lake",
    formatCategory: "Parquet",
    sizeMb: "114.8 MB",
    icon: "database",
    iconColorClass: "text-primary",
    requesterInitials: "SYS",
    requesterName: "Enclave Daemon",
    requesterRole: "Cron Schedule #04",
    status: "Generating",
    progress: 82,
    generatedAgo: "Processing...",
    generatedUtc: "Started 34s ago",
    merkleRoot: "0xPending-Sealing...",
    enclaveSig: "pending-hsm-attestation",
  },
  {
    id: "REP-2025-PCIDSS-V4",
    title: "PCI-DSS v4.0 SAQ-D Payment Processor Audit",
    standard: "PCI-DSS SAQ-D",
    period: "Q1 2025 Final Retrospective",
    modules: ["Checkout", "PSP Tokens", "Webhooks"],
    artifactLabel: "PDF SAQ",
    formatCategory: "PDF",
    sizeMb: "9.4 MB",
    icon: "picture_as_pdf",
    iconColorClass: "text-error",
    requesterInitials: "SEC",
    requesterName: "SecEnclave-01",
    requesterRole: "Automated Audit",
    status: "Ready (WORM Sealed)",
    generatedAgo: "1 day ago",
    generatedUtc: "May 17 09:14 UTC",
    merkleRoot: "0x3b81f009c2e410d7",
    enclaveSig: "ed25519:sig_pcidss_v4_3a01f9c2",
  },
  {
    id: "REP-2025-GDPR-ART30",
    title: "GDPR Article 30 Records of Processing",
    standard: "GDPR Art. 30 ROPA",
    period: "Rolling 365 Days",
    modules: ["User Actions", "CRM Mutex", "Tickets"],
    artifactLabel: "Excel (.xlsx)",
    formatCategory: "Excel",
    sizeMb: "6.2 MB",
    icon: "table_chart",
    iconColorClass: "text-primary",
    requesterInitials: "MV",
    requesterName: "Morgan Vance",
    requesterRole: "Managing Director",
    status: "Ready (WORM Sealed)",
    generatedAgo: "2 days ago",
    generatedUtc: "May 16 16:40 UTC",
    merkleRoot: "0x7a12e554b1800c91",
    enclaveSig: "ed25519:sig_gdpr_art30_81b442de",
  },
  {
    id: "REP-2025-DELOITTE-AUD",
    title: "Multi-Module Institutional Audit Export",
    standard: "Multi-Module Custom",
    period: "Oct 01, 2024 – Mar 31, 2025",
    modules: ["All 7 Modules", "Raw Wire Logs"],
    artifactLabel: "GPG Encrypted",
    formatCategory: "Parquet",
    sizeMb: "218 MB",
    icon: "lock_clock",
    iconColorClass: "text-tertiary",
    requesterInitials: "DT",
    requesterName: "deloitte-audit@sec",
    requesterRole: "External Assessor",
    status: "Enclave Verified",
    generatedAgo: "4 days ago",
    generatedUtc: "May 14 20:01 UTC",
    merkleRoot: "0x9f4a21c09e124182",
    enclaveSig: "ed25519:sig_deloitte_ext_09f4a812",
  },
  {
    id: "REP-2025-SOC2-Q1",
    title: "SOC 2 Type II Q1 Attestation",
    standard: "SOC 2 Type II",
    period: "Oct 01, 2024 – Dec 31, 2024",
    modules: ["Audit Log", "Change Diffs", "Risk"],
    artifactLabel: "PDF + Sig",
    formatCategory: "PDF",
    sizeMb: "16.4 MB",
    icon: "picture_as_pdf",
    iconColorClass: "text-error",
    requesterInitials: "MV",
    requesterName: "Marcus Vance",
    requesterRole: "CRO (Internal)",
    status: "Archived",
    generatedAgo: "42 days ago",
    generatedUtc: "Apr 06 10:02 UTC",
    merkleRoot: "0x1d90b337a0489e11",
    enclaveSig: "ed25519:sig_soc2_q1_1d90b337",
  },
  {
    id: "REP-2025-FINCEN-SAR",
    title: "FinCEN / BSA Sanctions Sweep Dossier",
    standard: "AML / BSA Audit",
    period: "Jan 01, 2025 – Mar 31, 2025",
    modules: ["KYC Trails", "AML Hits", "Sanction Logs"],
    artifactLabel: "CSV Tarball",
    formatCategory: "CSV",
    sizeMb: "29.7 MB",
    icon: "folder_zip",
    iconColorClass: "text-tertiary",
    requesterInitials: "EA",
    requesterName: "Elena Althaus",
    requesterRole: "Ops Risk Lead",
    status: "Ready (WORM Sealed)",
    generatedAgo: "19 days ago",
    generatedUtc: "Apr 29 18:15 UTC",
    merkleRoot: "0x4e7c9012b6a150f3",
    enclaveSig: "ed25519:sig_fincen_sar_4e7c9012",
  },
];

const MODULE_OPTIONS = [
  { id: "Audit Log", label: "Audit Log", desc: "Admin changes, login trails & auth" },
  { id: "Change History", label: "Change History", desc: "Config diffs, rule switches & triggers" },
  { id: "KYC & AML Verifications", label: "KYC & AML Verifications", desc: "Dossiers, identity checks & reviewer notes" },
  { id: "Checkout & PSP Settlements", label: "Checkout & PSP Settlements", desc: "Fee ledgers, gateway responses & hashes" },
  { id: "Risk Engine Breaches", label: "Risk Engine Breaches", desc: "Daily drawdown limits & rule calibrations" },
  { id: "Support & SLA Logs", label: "Support & SLA Logs", desc: "Escalations, trader comms & tickets" },
  { id: "CRM Activity & External Mutex Events", label: "CRM Activity & External Mutex Events", desc: "Optional: marketing tracking, campaign attribution" },
];

const FRAMEWORK_TO_STANDARD: Record<string, ReportType> = {
  "SOC 2 Type II Compliance Bundle (Security & Availability)": "SOC 2 Type II",
  "MiFID II RTS 25 Clock Synchronization & Transaction Trail": "MiFID II RTS 25",
  "PCI-DSS v4.0 SAQ-D Payment Processor Enclave Audit": "PCI-DSS SAQ-D",
  "AML / BSA Annual FinCEN Inspection Package": "AML / BSA Audit",
  "GDPR Article 30 Records of Processing Activities (ROPA)": "GDPR Art. 30 ROPA",
  "Custom Multi-Module Institutional Audit Export": "Multi-Module Custom",
};

function downloadJsonOrText(filename: string, content: string, mime = "application/json") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AuditComplianceReportStitchPage() {
  const { navigate } = usePlatform();
  const [reports, setReports] = React.useState<ComplianceReport[]>(INITIAL_REPORTS);

  // Filter & pagination state
  const [searchQuery, setSearchQuery] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("All Report Types");
  const [statusFilter, setStatusFilter] = React.useState("All Statuses");
  const [formatFilter, setFormatFilter] = React.useState("All Formats");
  const [dateRangeLabel, setDateRangeLabel] = React.useState<"90d" | "30d" | "365d">("90d");
  const [pageSize, setPageSize] = React.useState(10);
  const [currentPage, setCurrentPage] = React.useState(1);

  // Modals / Drawers
  const [generateOpen, setGenerateOpen] = React.useState(false);
  const [proofReport, setProofReport] = React.useState<ComplianceReport | null>(null);

  // Generator form state
  const [framework, setFramework] = React.useState("SOC 2 Type II Compliance Bundle (Security & Availability)");
  const [horizonPreset, setHorizonPreset] = React.useState<"MTD" | "Q1 2025" | "Q2 2025" | "YTD">("Q1 2025");
  const [startDate, setStartDate] = React.useState("2025-01-01");
  const [endDate, setEndDate] = React.useState("2025-03-31");
  const [selectedModules, setSelectedModules] = React.useState<string[]>([
    "Audit Log",
    "Change History",
    "KYC & AML Verifications",
    "Checkout & PSP Settlements",
    "Risk Engine Breaches",
    "Support & SLA Logs",
  ]);
  const [exportFormat, setExportFormat] = React.useState<ExportFormat>("PDF Bundle");
  const [auditorEmails, setAuditorEmails] = React.useState(
    "sec-compliance@deloitte-risk.com, compliance@alpha-media.com",
  );
  const [signHsm, setSignHsm] = React.useState(true);
  const [includeWireLogs, setIncludeWireLogs] = React.useState(true);
  const [redactPii, setRedactPii] = React.useState(false);

  useEscapeKey(generateOpen || Boolean(proofReport), () => {
    if (proofReport) setProofReport(null);
    else if (generateOpen) setGenerateOpen(false);
  });

  const filteredReports = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (q) {
        const hay = `${r.id} ${r.title} ${r.standard} ${r.requesterName} ${r.modules.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (typeFilter !== "All Report Types" && r.standard !== typeFilter) return false;
      if (statusFilter !== "All Statuses") {
        if (statusFilter === "Generating" && r.status !== "Generating") return false;
        if (statusFilter === "Ready (WORM Sealed)" && r.status !== "Ready (WORM Sealed)") return false;
        if (statusFilter === "Enclave Verified" && r.status !== "Enclave Verified") return false;
        if (statusFilter === "Archived" && r.status !== "Archived") return false;
      }
      if (formatFilter !== "All Formats" && r.formatCategory !== formatFilter) return false;
      return true;
    });
  }, [reports, searchQuery, typeFilter, statusFilter, formatFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredReports.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedReports = filteredReports.slice((safePage - 1) * pageSize, safePage * pageSize);

  const pendingCount = reports.filter((r) => r.status === "Generating").length;
  const totalBundleCount = 140 + reports.length;
  const latestReady = reports.find((r) => r.status === "Ready (WORM Sealed)" || r.status === "Enclave Verified");

  const applyHorizonPreset = (preset: "MTD" | "Q1 2025" | "Q2 2025" | "YTD") => {
    setHorizonPreset(preset);
    if (preset === "MTD") {
      setStartDate("2025-05-01");
      setEndDate("2025-05-18");
    } else if (preset === "Q1 2025") {
      setStartDate("2025-01-01");
      setEndDate("2025-03-31");
    } else if (preset === "Q2 2025") {
      setStartDate("2025-04-01");
      setEndDate("2025-05-18");
    } else {
      setStartDate("2025-01-01");
      setEndDate("2025-05-18");
    }
  };

  const toggleModule = (modId: string) => {
    setSelectedModules((prev) =>
      prev.includes(modId) ? prev.filter((m) => m !== modId) : [...prev, modId],
    );
  };

  const openPresetGenerator = (preset: "soc2" | "fincen" | "mifid") => {
    if (preset === "soc2") {
      setFramework("SOC 2 Type II Compliance Bundle (Security & Availability)");
      setSelectedModules(MODULE_OPTIONS.map((m) => m.id));
      setExportFormat("PDF Bundle");
    } else if (preset === "fincen") {
      setFramework("AML / BSA Annual FinCEN Inspection Package");
      setSelectedModules(["Audit Log", "KYC & AML Verifications", "Risk Engine Breaches"]);
      setExportFormat("CSV Archive");
    } else {
      setFramework("MiFID II RTS 25 Clock Synchronization & Transaction Trail");
      setSelectedModules(["Audit Log", "Change History", "Risk Engine Breaches"]);
      setExportFormat("Parquet Lake");
    }
    setGenerateOpen(true);
  };

  const handleFetchBundle = (report: ComplianceReport) => {
    const payload = JSON.stringify(
      {
        reportId: report.id,
        standard: report.standard,
        period: report.period,
        modules: report.modules,
        status: report.status,
        merkleRoot: report.merkleRoot,
        enclaveSignature: report.enclaveSig,
        exportedAt: new Date().toISOString(),
        wormCompliance: "SEC 17a-4 & FINRA 4511 Sealed",
      },
      null,
      2,
    );
    downloadJsonOrText(`${report.id.toLowerCase()}-bundle.json`, payload);
    recordAudit("compliance_report_fetched", "ComplianceReport", report.id, {
      standard: report.standard,
      format: report.artifactLabel,
    });
    toast({
      title: `Fetched ${report.id}`,
      description: `${report.artifactLabel} (${report.sizeMb}) downloaded with Ed25519 signature manifest.`,
    });
  };

  const handleRegenerate = (report: ComplianceReport) => {
    const newHash = `0x${Math.random().toString(16).slice(2, 18)}`;
    setReports((prev) =>
      prev.map((r) =>
        r.id === report.id
          ? {
              ...r,
              status: "Ready (WORM Sealed)",
              generatedAgo: "Just now",
              generatedUtc: new Date().toISOString().slice(11, 19) + " UTC",
              merkleRoot: newHash,
            }
          : r,
      ),
    );
    recordAudit("compliance_report_regenerated", "ComplianceReport", report.id, { merkleRoot: newHash });
    toast({
      title: "Report Re-sealed",
      description: `${report.id} regenerated and signed under updated Merkle epoch ${newHash.slice(0, 10)}.`,
    });
  };

  const handleAbortTask = (report: ComplianceReport) => {
    setReports((prev) =>
      prev.map((r) =>
        r.id === report.id
          ? { ...r, status: "Archived", progress: undefined, generatedAgo: "Aborted", generatedUtc: "Cancelled by operator" }
          : r,
      ),
    );
    recordAudit("compliance_report_aborted", "ComplianceReport", report.id, {});
    toast({
      title: "Compilation Aborted",
      description: `${report.id} generation cancelled and moved to Archived state.`,
    });
  };

  const handleCompleteCompiling = (report: ComplianceReport) => {
    setReports((prev) =>
      prev.map((r) =>
        r.id === report.id
          ? {
              ...r,
              status: "Ready (WORM Sealed)",
              progress: 100,
              generatedAgo: "Just now",
              generatedUtc: new Date().toISOString().slice(11, 19) + " UTC",
              merkleRoot: "0x6d99a204c11f7b02",
              enclaveSig: "ed25519:sig_mifid_rts25_6d99a204",
            }
          : r,
      ),
    );
    recordAudit("compliance_report_sealed", "ComplianceReport", report.id, {});
    toast({
      title: "Enclave Sealing Complete",
      description: `${report.id} is now WORM sealed and ready for regulatory download.`,
    });
  };

  const handleRefreshTable = () => {
    setReports((prev) =>
      prev.map((r) =>
        r.status === "Generating"
          ? {
              ...r,
              status: "Ready (WORM Sealed)",
              progress: 100,
              generatedAgo: "Just now",
              generatedUtc: new Date().toISOString().slice(11, 19) + " UTC",
              merkleRoot: "0x6d99a204c11f7b02",
              enclaveSig: "ed25519:sig_synced_6d99a204",
            }
          : r,
      ),
    );
    toast({
      title: "Enclave Telemetry Refreshed",
      description: "Synchronized latest HSM sealing state across all compliance bundles.",
    });
  };

  const handleBulkManifestExport = () => {
    exportToCsv(
      filteredReports,
      [
        { key: "id", header: "Report ID", value: (r) => r.id },
        { key: "standard", header: "Standard", value: (r) => r.standard },
        { key: "period", header: "Audit Period", value: (r) => r.period },
        { key: "modules", header: "Modules", value: (r) => r.modules.join(" | ") },
        { key: "artifact", header: "Artifact", value: (r) => `${r.artifactLabel} (${r.sizeMb})` },
        { key: "requester", header: "Requester", value: (r) => r.requesterName },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "merkleRoot", header: "Merkle Root", value: (r) => r.merkleRoot },
      ],
      "compliance-reports-manifest.csv",
    );
    recordAudit("compliance_manifest_exported", "ComplianceReport", "bulk", { count: filteredReports.length });
  };

  const handleDownloadRootProof = () => {
    const rootProof = JSON.stringify(
      {
        epoch: "#EPOCH-2025-05-18",
        rootMerkle: "0x9f4a21c09e124182c",
        hardwareRootSig: "e9d2a81f04c92003fb2",
        nodeId: "LD4-VAULT-REP-01",
        compliance: ["SEC Rule 17a-4(f)", "FINRA Rule 4511", "SOC 2 Type II"],
        verifiedAt: new Date().toISOString(),
      },
      null,
      2,
    );
    downloadJsonOrText("root-cryptographic-attestation.sig.json", rootProof);
    recordAudit("root_proof_downloaded", "ComplianceReport", "EPOCH-2025-05-18", {});
    toast({
      title: "Root Proof Downloaded",
      description: "Hardware Ed25519 root attestation exported as root-cryptographic-attestation.sig.json.",
    });
  };

  const handleGenerateAndSeal = () => {
    if (selectedModules.length === 0) {
      toast({
        title: "Select at least one module",
        description: "A compliance bundle must include one or more operational modules.",
        variant: "destructive",
      });
      return;
    }
    const standard = FRAMEWORK_TO_STANDARD[framework] ?? "Multi-Module Custom";
    const formatMeta: Record<
      ExportFormat,
      { label: string; cat: ComplianceReport["formatCategory"]; icon: string; color: string }
    > = {
      "PDF Bundle": { label: "PDF + Sig", cat: "PDF", icon: "picture_as_pdf", color: "text-error" },
      "CSV Archive": { label: "CSV Tarball", cat: "CSV", icon: "folder_zip", color: "text-tertiary" },
      "Excel (.xlsx)": { label: "Excel (.xlsx)", cat: "Excel", icon: "table_chart", color: "text-primary" },
      "Parquet Lake": { label: "Parquet Lake", cat: "Parquet", icon: "database", color: "text-primary" },
    };
    const meta = formatMeta[exportFormat];
    const newId = `REP-2025-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const newMerkle = `0x${Math.random().toString(16).slice(2, 18)}`;
    const newReport: ComplianceReport = {
      id: newId,
      title: framework,
      standard,
      period: `${startDate} – ${endDate}`,
      modules: selectedModules.map((m) => m.split(" ")[0]),
      artifactLabel: meta.label,
      formatCategory: meta.cat,
      sizeMb: `${(selectedModules.length * 3.1 + (includeWireLogs ? 4.2 : 0)).toFixed(1)} MB`,
      icon: meta.icon,
      iconColorClass: meta.color,
      requesterInitials: "OP",
      requesterName: "Compliance Desk",
      requesterRole: redactPii ? "Redacted External" : "Internal WORM",
      status: signHsm ? "Ready (WORM Sealed)" : "Enclave Verified",
      generatedAgo: "Just now",
      generatedUtc: new Date().toISOString().slice(11, 19) + " UTC",
      merkleRoot: newMerkle,
      enclaveSig: `ed25519:sig_${newId.toLowerCase()}`,
    };
    setReports((prev) => [newReport, ...prev]);
    setGenerateOpen(false);
    setCurrentPage(1);
    recordAudit("compliance_report_generated", "ComplianceReport", newId, {
      standard,
      modules: selectedModules,
      format: exportFormat,
      recipients: auditorEmails,
    });
    toast({
      title: `Generated ${newId}`,
      description: `${standard} bundle sealed (${meta.label}) and queued for ${auditorEmails.split(",")[0] || "internal vault"}.`,
    });
  };

  return (
    <>
      <div className="flex flex-col w-full font-body text-on-surface">
        <div className="bg-surface-container-high px-8 py-2.5 flex flex-wrap items-center justify-between text-[11px] text-on-surface-variant font-mono tracking-tight gap-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-primary/15 text-primary font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
              SEC 17a-4 &amp; FINRA 4511
            </span>
            <span className="text-muted-foreground/60">/</span>
            <span className="font-medium text-on-surface">WORM Cryptographic Seal Active</span>
            <span className="text-muted-foreground/60">/</span>
            <span>IEEE 1588v2 Clock (±38ns)</span>
            <span className="text-muted-foreground/60">/</span>
            <span>
              HSM Enclave: <span className="font-semibold text-on-surface">#VAULT-REP-09</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-outline">Root Merkle:</span>
            <span className="px-2 py-0.5 rounded bg-surface-container font-mono text-[10px] text-primary font-semibold">
              0x9f4a...4182c
            </span>
            <span className="inline-flex items-center gap-1 text-primary font-semibold">
              <PortalIcon name="verified" className="text-[14px]" />
              SYNCHRONIZED
            </span>
          </div>
        </div>

        <div className="px-8 py-8 space-y-8 max-w-[1700px] w-full mx-auto">
          <section className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
            <div className="space-y-2 max-w-3xl">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow-sm">
                  <PortalIcon name="verified_user" className="text-[24px]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="font-headline font-bold text-2xl tracking-tight text-on-surface">
                      Compliance Reports
                    </h1>
                    <span className="px-2.5 py-0.5 rounded-full bg-surface-container-highest text-muted-foreground text-[11px] font-bold tracking-wide uppercase">
                      Regulatory Audit Suite v4.20
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Operations <span className="text-muted-foreground/60 mx-1">›</span> Settings &amp; Audit{" "}
                    <span className="text-muted-foreground/60 mx-1">›</span>{" "}
                    <span className="text-primary font-medium">Compliance Reports</span>
                  </p>
                </div>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                Generate cryptographically signed, immutable multi-module audit bundles (SOC 2 Type II, MiFID II RTS
                25, PCI-DSS SAQ-D, AML/CFT) aggregating core operational trails, ledger state diffs, KYC dossiers, and
                payout flows for external regulatory oversight.
              </p>
            </div>
            <div className="flex items-center gap-3 self-start xl:self-center">
              <button
                type="button"
                onClick={() => navigate("audit-retention")}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-variant text-on-surface text-sm font-semibold transition-all"
              >
                <PortalIcon name="calendar_clock" className="text-[18px] text-muted-foreground" />
                <span>Audit Schedule Rules</span>
              </button>
              <button
                type="button"
                onClick={() => setGenerateOpen(true)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold shadow-sm transition-all transform active:scale-[0.98]"
              >
                <PortalIcon name="post_add" className="text-[20px]" />
                <span>+ Generate Report</span>
              </button>
            </div>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Generated (30d)</span>
                <span className="p-1.5 rounded-lg bg-primary/10 text-primary">
                  <PortalIcon name="inventory_2" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-on-surface">{totalBundleCount}</span>
                  <span className="text-xs font-semibold text-muted-foreground">Bundles</span>
                </div>
                <div className="flex items-center justify-between mt-3 text-xs">
                  <span className="inline-flex items-center gap-1 text-primary font-semibold">
                    <PortalIcon name="trending_up" className="text-[14px]" />
                    +12.4% vs prev
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold text-[10px]">
                    100% WORM Sealed
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Pending / In-Flight</span>
                <span className="p-1.5 rounded-lg bg-tertiary-container/30 text-tertiary">
                  <PortalIcon name="sync" className={`text-[18px] ${pendingCount > 0 ? "animate-spin" : ""}`} />
                </span>
              </div>
              <div className="mt-4">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-on-surface">{pendingCount}</span>
                  <span className="text-xs font-semibold text-muted-foreground">Processing</span>
                </div>
                <div className="flex items-center justify-between mt-3 text-xs">
                  <span className="text-on-surface-variant text-[11px]">
                    {pendingCount > 0 ? `${pendingCount} Compiling · Enclave Sign` : "All queues flushed"}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-tertiary/15 text-tertiary font-bold text-[10px]">
                    {pendingCount > 0 ? "Active Ingestion" : "Idle"}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Last Generated</span>
                <span className="p-1.5 rounded-lg bg-surface-container text-muted-foreground">
                  <PortalIcon name="history" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-2xl text-on-surface">
                    {latestReady?.generatedAgo ?? "14 mins ago"}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-3 text-xs">
                  <span className="text-on-surface-variant truncate max-w-[140px] text-[11px]">
                    {latestReady?.id ?? "REP-2025-SOC2-Q2"}
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground font-semibold bg-surface-container px-1.5 py-0.5 rounded">
                    {latestReady ? `${latestReady.merkleRoot.slice(0, 6)}...${latestReady.merkleRoot.slice(-4)}` : "0x8fa4...119c"}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Avg Generation Time</span>
                <span className="p-1.5 rounded-lg bg-primary/10 text-primary">
                  <PortalIcon name="bolt" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-on-surface">18.4s</span>
                  <span className="text-xs font-semibold text-muted-foreground">p95 &lt; 24s</span>
                </div>
                <div className="flex items-center justify-between mt-3 text-xs">
                  <span className="text-on-surface-variant text-[11px]">1.2M rows/sec stream</span>
                  <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed font-bold text-[10px]">
                    Parquet FastPath
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className="bg-surface-container-low p-4 rounded-2xl flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <div className="relative min-w-[240px] flex-1 sm:flex-initial">
                <PortalIcon name="search" className="absolute start-3 top-2.5 text-muted-foreground text-[18px]" />
                <input
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full ps-9 pe-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                  placeholder="Search report ID, title, auditor..."
                  type="text"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by report type"
                className="px-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface font-medium focus:outline-none shadow-sm cursor-pointer"
              >
                <option value="All Report Types">All Report Types</option>
                <option value="SOC 2 Type II">SOC 2 Type II</option>
                <option value="PCI-DSS SAQ-D">PCI-DSS SAQ-D</option>
                <option value="AML / BSA Audit">AML / BSA Audit</option>
                <option value="GDPR Art. 30 ROPA">GDPR Art. 30 ROPA</option>
                <option value="MiFID II RTS 25">MiFID II RTS 25</option>
                <option value="Multi-Module Custom">Multi-Module Custom</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by status"
                className="px-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface font-medium focus:outline-none shadow-sm cursor-pointer"
              >
                <option value="All Statuses">All Statuses</option>
                <option value="Ready (WORM Sealed)">Ready (WORM Sealed)</option>
                <option value="Generating">Generating / Compiling</option>
                <option value="Enclave Verified">Enclave Verified</option>
                <option value="Archived">Archived</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  setDateRangeLabel((prev) => (prev === "90d" ? "30d" : prev === "30d" ? "365d" : "90d"))
                }
                className="flex items-center gap-2 px-3 py-2 bg-surface-container-lowest hover:bg-surface-container rounded-xl text-xs text-on-surface shadow-sm font-medium transition-colors"
              >
                <PortalIcon name="date_range" className="text-[16px] text-muted-foreground" />
                <span>
                  {dateRangeLabel === "90d"
                    ? "Last 90 Days (Feb 18 – May 18, 2025)"
                    : dateRangeLabel === "30d"
                      ? "Last 30 Days (Apr 18 – May 18, 2025)"
                      : "Rolling 365 Days (WORM Full Horizon)"}
                </span>
              </button>
              <select
                value={formatFilter}
                onChange={(e) => {
                  setFormatFilter(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by export format"
                className="px-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface font-medium focus:outline-none shadow-sm cursor-pointer"
              >
                <option value="All Formats">All Formats (PDF, CSV, XLSX, Parquet)</option>
                <option value="PDF">PDF + Hash Signature</option>
                <option value="CSV">CSV Archive (.tar.gz)</option>
                <option value="Parquet">Parquet Lake Dump</option>
                <option value="Excel">Excel Formatted (.xlsx)</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setTypeFilter("All Report Types");
                  setStatusFilter("All Statuses");
                  setFormatFilter("All Formats");
                  setDateRangeLabel("90d");
                  setCurrentPage(1);
                }}
                className="px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-on-surface flex items-center gap-1 rounded-lg hover:bg-surface-container transition-colors"
              >
                <PortalIcon name="restart_alt" className="text-[16px]" />
                Reset
              </button>
            </div>
            <div className="flex items-center justify-between lg:justify-end gap-3 text-xs text-muted-foreground pt-2 lg:pt-0">
              <span className="px-2.5 py-1 rounded-full bg-surface-container font-semibold text-on-surface">
                Showing {filteredReports.length} of {reports.length} Active Reports
              </span>
            </div>
          </section>

          <section className="bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden">
            <div className="px-6 py-4.5 bg-surface-container-low/60 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <h2 className="font-headline font-bold text-base text-on-surface">
                  Generated Regulatory &amp; Audit Reports
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold text-xs">
                  {filteredReports.length} Matching
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRefreshTable}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-all"
                  title="Refresh Table"
                  aria-label="Refresh Table"
                >
                  <PortalIcon name="refresh" className="text-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={handleBulkManifestExport}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-all"
                  title="Download Bulk Manifest"
                  aria-label="Download Bulk Manifest"
                >
                  <PortalIcon name="download_for_offline" className="text-[18px]" />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs text-on-surface">
                <thead className="bg-surface-container-high/50 text-muted-foreground uppercase font-bold text-[10px] tracking-wider select-none">
                  <tr>
                    <th className="py-3.5 px-6">Report ID</th>
                    <th className="py-3.5 px-4">Standard / Type</th>
                    <th className="py-3.5 px-4">Audit Period</th>
                    <th className="py-3.5 px-4">Modules Bound</th>
                    <th className="py-3.5 px-4">Artifact &amp; Size</th>
                    <th className="py-3.5 px-4">Requester</th>
                    <th className="py-3.5 px-4">Status &amp; Verification</th>
                    <th className="py-3.5 px-4">Generated</th>
                    <th className="py-3.5 px-6 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {pagedReports.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-xs text-muted-foreground">
                        No compliance bundles match your current filter criteria. Click Reset to view all bundles.
                      </td>
                    </tr>
                  ) : (
                    pagedReports.map((report) => (
                      <tr key={report.id} className="hover:bg-surface-container-low/50 transition-colors group">
                        <td className="py-4 px-6 font-mono font-semibold text-primary">{report.id}</td>
                        <td className="py-4 px-4">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-primary-fixed text-primary-foreground-fixed font-bold text-[11px]">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                            {report.standard}
                          </span>
                        </td>
                        <td className="py-4 px-4 text-on-surface-variant font-medium">{report.period}</td>
                        <td className="py-4 px-4">
                          <div className="flex flex-wrap gap-1 max-w-[190px]">
                            {report.modules.slice(0, 3).map((mod) => (
                              <span
                                key={mod}
                                className="px-1.5 py-0.5 rounded bg-surface-container text-[10px] font-semibold text-muted-foreground"
                              >
                                {mod}
                              </span>
                            ))}
                            {report.modules.length > 3 && (
                              <span className="px-1.5 py-0.5 rounded bg-surface-container text-[10px] font-semibold text-muted-foreground">
                                +{report.modules.length - 3} more
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-1.5">
                            <PortalIcon name={report.icon} className={`text-[16px] ${report.iconColorClass}`} />
                            <span className="font-semibold text-on-surface">{report.artifactLabel}</span>
                            <span className="text-muted-foreground text-[11px]">({report.sizeMb})</span>
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center text-[10px] font-bold text-primary-foreground">
                              {report.requesterInitials}
                            </div>
                            <div>
                              <span className="font-semibold block text-on-surface leading-tight">
                                {report.requesterName}
                              </span>
                              <span className="text-[10px] text-muted-foreground">{report.requesterRole}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          {report.status === "Generating" ? (
                            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-tertiary/15 text-tertiary font-bold text-[11px]">
                              <span className="w-2 h-2 rounded-full bg-tertiary animate-pulse" />
                              Generating {report.progress ?? 82}%
                            </div>
                          ) : report.status === "Archived" ? (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-container-highest text-muted-foreground font-bold text-[11px]">
                              Archived
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-bold text-[11px]">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                              {report.status}
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-4">
                          <span className="font-medium text-on-surface block">{report.generatedAgo}</span>
                          <span className="text-[10px] text-muted-foreground font-mono">{report.generatedUtc}</span>
                        </td>
                        <td className="py-4 px-6 text-end">
                          {report.status === "Generating" ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCompleteCompiling(report)}
                                className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-[11px] font-semibold transition-colors"
                              >
                                Finalize Seal
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAbortTask(report)}
                                className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground hover:text-error transition-colors"
                                title="Abort Task"
                                aria-label={`Abort ${report.id}`}
                              >
                                <PortalIcon name="cancel" className="text-[18px]" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleFetchBundle(report)}
                                className="px-2.5 py-1.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold flex items-center gap-1 text-[11px] transition-all"
                              >
                                <PortalIcon name="download" className="text-[14px]" />
                                Fetch
                              </button>
                              <button
                                type="button"
                                onClick={() => setProofReport(report)}
                                className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground hover:text-on-surface transition-colors"
                                title="Inspect Hash Proof"
                                aria-label={`Inspect hash proof for ${report.id}`}
                              >
                                <PortalIcon name="verified" className="text-[18px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRegenerate(report)}
                                className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground hover:text-on-surface transition-colors"
                                title="Regenerate"
                                aria-label={`Regenerate ${report.id}`}
                              >
                                <PortalIcon name="refresh" className="text-[18px]" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-4 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span>Rows per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  aria-label="Rows per page"
                  className="bg-surface-container-lowest rounded-lg px-2 py-1 text-xs text-on-surface font-semibold focus:outline-none"
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
                <span className="ms-2">
                  {filteredReports.length === 0
                    ? "0 items"
                    : `${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, filteredReports.length)} of ${filteredReports.length} items`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg bg-surface-container-lowest text-on-surface hover:bg-surface-container disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label="Previous page"
                >
                  <PortalIcon name="chevron_left" className="text-[16px]" />
                </button>
                {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-7 h-7 rounded-lg font-semibold flex items-center justify-center ${
                      pageNum === safePage
                        ? "bg-primary text-primary-foreground font-bold"
                        : "hover:bg-surface-container text-on-surface"
                    }`}
                  >
                    {pageNum}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg bg-surface-container-lowest hover:bg-surface-container text-on-surface disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label="Next page"
                >
                  <PortalIcon name="chevron_right" className="text-[16px]" />
                </button>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-surface-container-low p-6 rounded-2xl flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2.5">
                    <span className="p-2 rounded-xl bg-primary/10 text-primary">
                      <PortalIcon name="account_balance" className="text-[20px]" />
                    </span>
                    <div>
                      <h3 className="font-headline font-bold text-base text-on-surface">
                        SEC Rule 17a-4 &amp; FINRA 4511 Archival Seal
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Append-only WORM Merkle DAG tree verified across 3 distributed hardware enclaves
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed font-bold text-[11px]">
                    Audit Grade: AAA
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">
                  <div className="bg-surface-container-lowest p-4 rounded-xl">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Merkle Epoch</span>
                    <div className="font-mono text-sm font-bold text-on-surface mt-1">#EPOCH-2025-05-18</div>
                    <p className="text-[11px] text-primary mt-1 flex items-center gap-1 font-semibold">
                      <PortalIcon name="check_circle" className="text-[12px]" />
                      All blocks validated
                    </p>
                  </div>
                  <div className="bg-surface-container-lowest p-4 rounded-xl">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Retention Mandate</span>
                    <div className="font-mono text-sm font-bold text-on-surface mt-1">7 Years (Immutable)</div>
                    <p className="text-[11px] text-muted-foreground mt-1">Expiry earliest: May 2032</p>
                  </div>
                  <div className="bg-surface-container-lowest p-4 rounded-xl">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Root Enclave Node</span>
                    <div className="font-mono text-sm font-bold text-on-surface mt-1">LD4-VAULT-REP-01</div>
                    <p className="text-[11px] text-muted-foreground mt-1">Equinix Slough HSM Enclave</p>
                  </div>
                </div>
              </div>
              <div className="mt-6 pt-4 flex flex-wrap items-center justify-between text-xs text-on-surface-variant gap-3">
                <div className="flex items-center gap-2">
                  <PortalIcon name="lock_clock" className="text-[18px] text-primary" />
                  <span>
                    Ed25519 Hardware Signature Root:{" "}
                    <span className="font-mono text-[11px] font-bold text-on-surface">e9d2...03fb2</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadRootProof}
                  className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
                >
                  Download Cryptographic Root Proof
                  <PortalIcon name="arrow_forward" className="text-[14px]" />
                </button>
              </div>
            </div>

            <div className="bg-surface-container-low p-6 rounded-2xl flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 mb-4">
                  <span className="p-2 rounded-xl bg-tertiary-container/30 text-tertiary">
                    <PortalIcon name="assignment_turned_in" className="text-[20px]" />
                  </span>
                  <div>
                    <h3 className="font-headline font-bold text-base text-on-surface">Auditor Quick Bundles</h3>
                    <p className="text-xs text-muted-foreground">Pre-calibrated regulatory export packs</p>
                  </div>
                </div>
                <div className="space-y-2.5 mt-3">
                  <button
                    type="button"
                    onClick={() => openPresetGenerator("soc2")}
                    className="w-full text-start p-3 bg-surface-container-lowest rounded-xl flex items-center justify-between hover:bg-surface-variant/40 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-3">
                      <PortalIcon name="folder_zip" className="text-[20px] text-primary group-hover:scale-110 transition-transform" />
                      <div>
                        <div className="text-xs font-bold text-on-surface">SOC 2 Annual Certification Pack</div>
                        <div className="text-[11px] text-muted-foreground">Pre-fills 7 modules &amp; signed hashes</div>
                      </div>
                    </div>
                    <PortalIcon name="play_circle" className="text-[18px] text-muted-foreground group-hover:text-primary transition-colors" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openPresetGenerator("fincen")}
                    className="w-full text-start p-3 bg-surface-container-lowest rounded-xl flex items-center justify-between hover:bg-surface-variant/40 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-3">
                      <PortalIcon name="policy" className="text-[20px] text-tertiary group-hover:scale-110 transition-transform" />
                      <div>
                        <div className="text-xs font-bold text-on-surface">FinCEN / BSA Sanction Package</div>
                        <div className="text-[11px] text-muted-foreground">KYC audit log + risk rule triggers</div>
                      </div>
                    </div>
                    <PortalIcon name="play_circle" className="text-[18px] text-muted-foreground group-hover:text-tertiary transition-colors" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openPresetGenerator("mifid")}
                    className="w-full text-start p-3 bg-surface-container-lowest rounded-xl flex items-center justify-between hover:bg-surface-variant/40 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-3">
                      <PortalIcon name="schedule" className="text-[20px] text-muted-foreground group-hover:scale-110 transition-transform" />
                      <div>
                        <div className="text-xs font-bold text-on-surface">MiFID II Clock Synchronization</div>
                        <div className="text-[11px] text-muted-foreground">Sub-millisecond FIX &amp; drop-copy logs</div>
                      </div>
                    </div>
                    <PortalIcon name="play_circle" className="text-[18px] text-muted-foreground group-hover:text-primary transition-colors" />
                  </button>
                </div>
              </div>
              <div className="mt-4 pt-3 text-center">
                <button
                  type="button"
                  onClick={() => navigate("audit-retention")}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Manage All Audit Presets →
                </button>
              </div>
            </div>
          </section>

          <footer className="p-6 rounded-2xl bg-surface-container text-xs text-on-surface-variant space-y-2">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <PortalIcon name="verified" className="text-[18px] text-primary" />
                <span className="font-bold text-on-surface">
                  Institutional Audit Attestation (SEC Rule 17a-4(f) &amp; SOC 2 Type II)
                </span>
              </div>
              <div className="font-mono text-[11px] text-muted-foreground">
                Node ID: <span className="text-on-surface font-semibold">ALPHA-CAPITAL-PROD-01</span> · Cluster:{" "}
                <span className="text-on-surface font-semibold">WORM-EU-CENTRAL</span>
              </div>
            </div>
            <p className="leading-relaxed text-muted-foreground text-[11px]">
              All generated compliance bundles are cryptographically signed with institutional root keys inside
              dedicated FIPS 140-2 Level 3 hardware security modules (HSMs). Documents are sealed using tamper-evident
              Write Once Read Many (WORM) storage with guaranteed retention periods of seven (7) years in compliance with
              FINRA Rule 4511 and SEC Rule 17a-4.
            </p>
          </footer>
        </div>
      </div>

      {generateOpen && (
        <div
          aria-labelledby="slide-over-title"
          aria-modal="true"
          className="fixed inset-0 z-50 overflow-hidden"
          role="dialog"
        >
          <div
            className="absolute inset-0 bg-inverse-surface/40 backdrop-blur-sm transition-opacity"
            onClick={() => setGenerateOpen(false)}
          />
          <div className="pointer-events-none fixed inset-y-0 end-0 flex max-w-full ps-10">
            <div className="pointer-events-auto w-screen max-w-2xl bg-surface-container-lowest shadow-2xl flex flex-col justify-between">
              <div className="px-8 py-6 bg-surface-container-low flex items-start justify-between">
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-primary-foreground">
                    <PortalIcon name="post_add" className="text-[22px]" />
                  </div>
                  <div>
                    <h2 className="font-headline font-bold text-lg text-on-surface" id="slide-over-title">
                      Generate Compliance Report
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Configure date range, audit modules, and cryptographic sealing options.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGenerateOpen(false)}
                  aria-label="Close report generator"
                  className="p-2 rounded-xl text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Regulatory Framework / Standard
                  </label>
                  <select
                    value={framework}
                    onChange={(e) => setFramework(e.target.value)}
                    className="w-full px-4 py-2.5 bg-surface-container-low rounded-xl text-sm font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm cursor-pointer"
                  >
                    {Object.keys(FRAMEWORK_TO_STANDARD).map((fw) => (
                      <option key={fw} value={fw}>
                        {fw}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Audit Date Horizon</label>
                    <div className="flex items-center gap-1.5">
                      {(["MTD", "Q1 2025", "Q2 2025", "YTD"] as const).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => applyHorizonPreset(preset)}
                          className={`px-2 py-0.5 rounded text-[11px] transition-colors ${
                            horizonPreset === preset
                              ? "bg-primary-fixed font-bold text-primary-foreground-fixed"
                              : "bg-surface-container font-semibold text-muted-foreground hover:bg-surface-container-high"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[11px] text-muted-foreground font-medium block mb-1">Start Date</span>
                      <input
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full px-3.5 py-2 bg-surface-container-low rounded-xl text-xs font-mono font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                        type="date"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] text-muted-foreground font-medium block mb-1">End Date</span>
                      <input
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full px-3.5 py-2 bg-surface-container-low rounded-xl text-xs font-mono font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                        type="date"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Operational Modules Included
                    </label>
                    <span className="text-[11px] text-primary font-semibold">
                      {selectedModules.length} of {MODULE_OPTIONS.length} Selected
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {MODULE_OPTIONS.map((mod, idx) => {
                      const checked = selectedModules.includes(mod.id);
                      return (
                        <label
                          key={mod.id}
                          className={`flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors ${
                            idx === MODULE_OPTIONS.length - 1 ? "sm:col-span-2" : ""
                          }`}
                        >
                          <input
                            checked={checked}
                            onChange={() => toggleModule(mod.id)}
                            className="mt-0.5 rounded text-primary focus:ring-primary h-4 w-4 accent-[#4a7c59]"
                            type="checkbox"
                          />
                          <div className="text-xs">
                            <span className="font-bold block text-on-surface">{mod.label}</span>
                            <span className="text-muted-foreground text-[11px]">{mod.desc}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Export Format &amp; Compression
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: "PDF Bundle", icon: "picture_as_pdf" },
                        { id: "CSV Archive", icon: "folder_zip" },
                        { id: "Excel (.xlsx)", icon: "table_view" },
                        { id: "Parquet Lake", icon: "database" },
                      ] as const
                    ).map((fmt) => {
                      const active = exportFormat === fmt.id;
                      return (
                        <label
                          key={fmt.id}
                          className={`p-3 rounded-xl text-xs flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                            active
                              ? "bg-primary/10 text-primary font-bold ring-1 ring-primary/30"
                              : "bg-surface-container-low hover:bg-surface-container text-on-surface font-semibold"
                          }`}
                        >
                          <input
                            checked={active}
                            onChange={() => setExportFormat(fmt.id)}
                            className="sr-only"
                            name="format"
                            type="radio"
                          />
                          <PortalIcon name={fmt.icon} className="text-[20px]" />
                          <span>{fmt.id}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Authorized Auditor Notification
                  </label>
                  <input
                    value={auditorEmails}
                    onChange={(e) => setAuditorEmails(e.target.value)}
                    className="w-full px-4 py-2.5 bg-surface-container-low rounded-xl text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                    type="text"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    A cryptographically signed download challenge token will be dispatched to authorized auditor keys.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-surface-container space-y-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                    Cryptographic Sealing Controls
                  </span>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      checked={signHsm}
                      onChange={(e) => setSignHsm(e.target.checked)}
                      className="rounded text-primary focus:ring-primary h-4 w-4 accent-[#4a7c59]"
                      type="checkbox"
                    />
                    <div className="text-xs">
                      <span className="font-semibold text-on-surface">
                        Sign with Platform HSM Private Key (Ed25519 WORM Proof)
                      </span>
                      <span className="block text-muted-foreground text-[11px]">
                        Guarantees tamper-evidence and legal admissibility
                      </span>
                    </div>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      checked={includeWireLogs}
                      onChange={(e) => setIncludeWireLogs(e.target.checked)}
                      className="rounded text-primary focus:ring-primary h-4 w-4 accent-[#4a7c59]"
                      type="checkbox"
                    />
                    <div className="text-xs">
                      <span className="font-semibold text-on-surface">
                        Include raw wire JSON payloads and FIX drop-copy logs
                      </span>
                      <span className="block text-muted-foreground text-[11px]">
                        Appends binary packet captures for complete trade reconstruction
                      </span>
                    </div>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      checked={redactPii}
                      onChange={(e) => setRedactPii(e.target.checked)}
                      className="rounded text-primary focus:ring-primary h-4 w-4 accent-[#4a7c59]"
                      type="checkbox"
                    />
                    <div className="text-xs">
                      <span className="font-semibold text-on-surface">
                        Redact PII (Trader tax IDs &amp; raw ID card images)
                      </span>
                      <span className="block text-muted-foreground text-[11px]">
                        Recommended when dispatching to external third-party reviewers
                      </span>
                    </div>
                  </label>
                </div>

                <div className="p-3.5 rounded-xl bg-primary/10 flex items-center justify-between text-xs text-primary font-medium">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="query_stats" className="text-[18px]" />
                    <span>
                      Estimated size: ~{(selectedModules.length * 3.1 + (includeWireLogs ? 4.2 : 0)).toFixed(1)} MB · ~
                      {(selectedModules.length * 23800).toLocaleString()} events
                    </span>
                  </div>
                  <span className="font-bold">Est. Run: {Math.max(4, selectedModules.length * 2)}s</span>
                </div>
              </div>

              <div className="px-8 py-4 bg-surface-container-low flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setGenerateOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                >
                  Cancel
                </button>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      recordAudit("compliance_preset_saved", "CompliancePreset", framework, {
                        modules: selectedModules,
                        exportFormat,
                      });
                      toast({
                        title: "Preset Saved",
                        description: `${FRAMEWORK_TO_STANDARD[framework] ?? "Custom"} configuration saved to Auditor Quick Bundles.`,
                      });
                    }}
                    className="px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-variant text-on-surface text-xs font-semibold transition-colors"
                  >
                    Save as Preset
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateAndSeal}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold shadow-sm transition-all"
                  >
                    <PortalIcon name="bolt" className="text-[16px]" />
                    Generate &amp; Seal Report
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {proofReport && (
        <div
          aria-modal="true"
          role="dialog"
          className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <PortalIcon name="verified" className="text-[22px]" />
                </div>
                <div>
                  <h3 className="font-headline font-bold text-base text-on-surface">
                    Cryptographic Proof · {proofReport.id}
                  </h3>
                  <p className="text-xs text-muted-foreground">{proofReport.title}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProofReport(null)}
                aria-label="Close hash proof modal"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-surface-container-low space-y-2.5 text-xs">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">Merkle Root Leaf</span>
                <code className="font-mono font-bold text-primary break-all">{proofReport.merkleRoot}</code>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                  Ed25519 Hardware Enclave Signature
                </span>
                <code className="font-mono text-on-surface break-all">{proofReport.enclaveSig}</code>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">Timestamp</span>
                  <span className="font-mono text-on-surface">{proofReport.generatedUtc}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">HSM Node</span>
                  <span className="font-mono text-on-surface">LD4-VAULT-REP-01</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`${proofReport.merkleRoot} | ${proofReport.enclaveSig}`);
                  toast({ title: "Proof Copied", description: `Merkle proof for ${proofReport.id} copied.` });
                }}
                className="px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-1.5"
              >
                <PortalIcon name="content_copy" className="text-[15px]" />
                Copy Proof
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setProofReport(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-container"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadJsonOrText(
                      `${proofReport.id.toLowerCase()}.sig.json`,
                      JSON.stringify(
                        {
                          id: proofReport.id,
                          merkleRoot: proofReport.merkleRoot,
                          enclaveSignature: proofReport.enclaveSig,
                          verifiedAt: new Date().toISOString(),
                        },
                        null,
                        2,
                      ),
                    );
                    toast({ title: "Signature Exported", description: `${proofReport.id.toLowerCase()}.sig.json downloaded.` });
                  }}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5"
                >
                  <PortalIcon name="download" className="text-[15px]" />
                  Download .sig
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
