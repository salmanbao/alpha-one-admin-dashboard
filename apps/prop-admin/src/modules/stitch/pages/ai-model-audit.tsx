"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type ChangeType = "System Prompt" | "Model Swap" | "Hyperparameter" | "Budget" | "Feature Toggle";

interface ModelAuditEntry {
  id: string;
  timestamp: string;
  exactTimestamp: string;
  relative: string;
  actor: string;
  actorInitials: string;
  actorRole: string;
  actorBadgeClass: string;
  changeType: ChangeType;
  field: string;
  component: string;
  oldValue: string;
  newValue: string;
  ticket: string;
  reason: string;
  originIp: string;
  sessionNode: string;
  clientSig: string;
  digest: string;
  hsmSlot: string;
  signerKeyId: string;
  diffRemoved: string[];
  diffAdded: string[];
  reversible: boolean;
  rolledBack?: boolean;
}

const INITIAL_ENTRIES: ModelAuditEntry[] = [
  {
    id: "#AUD-882041",
    timestamp: "14:22:09 UTC",
    exactTimestamp: "2024-11-28 14:22:09.184 UTC",
    relative: "12m ago",
    actor: "Marcus Vance",
    actorInitials: "MV",
    actorRole: "CRO / Ops Principal",
    actorBadgeClass: "bg-primary text-primary-foreground",
    changeType: "System Prompt",
    field: "system_prompt_surveillance",
    component: "Prop Suite Real-time Gateway",
    oldValue: "v4.8.2-prod",
    newValue: "v4.9.0-prod",
    ticket: "PROD-AI-9410",
    reason: "Mandate 1.2ms latency threshold detection for cross-venue order books following market volatility spike in NY4/LD4 arbitrage brackets.",
    originIp: "84.115.19.42 [DE]",
    sessionNode: "84.115.19.42 (Frankfurt LD4)",
    clientSig: "TerraDesk-Client/4.2.0 (macOS 14.6.1; x86_64) WebKit · Session sess_ai_0x8f2a71e0c4b91c",
    digest: "sha256:d82490b4112e4782bb1ec098f98c76012aa09bf0082e17c093a890f14b2e847c210d7e4",
    hsmSlot: "HSM-EU-CORE-01 (YubiHSM2 SEC-17A-4)",
    signerKeyId: "pk_worm_ecdsa_p256_2024",
    diffRemoved: ["Flag orders exceeding 2.5ms tick latency differential between London LD4 and New York NY4."],
    diffAdded: [
      "Flag orders exceeding 1.2ms tick latency differential between London LD4 and New York NY4 with strict cross-connect validation.",
      "Automatically append tick payload fingerprint to WORM audit stream.",
    ],
    reversible: true,
  },
  {
    id: "#AUD-882034",
    timestamp: "11:05:42 UTC",
    exactTimestamp: "2024-11-28 11:05:42.092 UTC",
    relative: "3h ago",
    actor: "David Kim",
    actorInitials: "DK",
    actorRole: "Lead ML Engineer",
    actorBadgeClass: "bg-muted-foreground text-on-secondary",
    changeType: "Model Swap",
    field: "foundation_model_primary",
    component: "Support & Risk Routing Mesh",
    oldValue: "claude-3-sonnet",
    newValue: "terra-70b-q4",
    ticket: "AI-COST-104",
    reason: "Cut per-token cost by 62% for routine support & compliance triage tickets.",
    originIp: "195.12.88.102 [UK]",
    sessionNode: "195.12.88.102 (London LD4)",
    clientSig: "TerraDesk-CLI/2.8.1 (Linux x86_64) FIDO2 · Session sess_ai_0x44c19a2",
    digest: "sha256:a77c9012e81b4482cc1ef109a44b29018de39ca1120a11d820c994a119f203b",
    hsmSlot: "HSM-EU-CORE-01 (YubiHSM2 SEC-17A-4)",
    signerKeyId: "pk_worm_ecdsa_p256_2024",
    diffRemoved: ["primary_model = 'claude-3-sonnet-20240229'"],
    diffAdded: ["primary_model = 'terra-llm-70b-q4-vllm'", "fallback_model = 'claude-3-5-sonnet'"],
    reversible: true,
  },
  {
    id: "#AUD-882019",
    timestamp: "08:14:19 UTC",
    exactTimestamp: "2024-11-28 08:14:19.440 UTC",
    relative: "6h ago",
    actor: "Sarah Jenkins",
    actorInitials: "SJ",
    actorRole: "Senior Risk Lead",
    actorBadgeClass: "bg-tertiary text-on-tertiary",
    changeType: "Hyperparameter",
    field: "temperature_risk_anomaly",
    component: "News Bracket Anomaly Detector",
    oldValue: "0.45",
    newValue: "0.20",
    ticket: "RSK-8812",
    reason: "Reduce hallucination in high-speed news bracket reviews around CPI & NFP releases.",
    originIp: "91.204.81.14 [CH]",
    sessionNode: "91.204.81.14 (Zurich ZRH-02)",
    clientSig: "TerraDesk-Client/4.2.0 (macOS 14.5; arm64) · Session sess_ai_0x19d8b3",
    digest: "sha256:c10492e881a309412dd8e4198bc229104fe88aa201b44c910a22e1890ab441f",
    hsmSlot: "HSM-CH-CORE-02 (YubiHSM2 SEC-17A-4)",
    signerKeyId: "pk_worm_ecdsa_p256_2024",
    diffRemoved: ["temperature: 0.45, top_p: 0.92"],
    diffAdded: ["temperature: 0.20, top_p: 0.85"],
    reversible: true,
  },
  {
    id: "#AUD-881990",
    timestamp: "Yesterday 18:40 UTC",
    exactTimestamp: "2024-11-27 18:40:11.812 UTC",
    relative: "20h ago",
    actor: "Marcus Vance",
    actorInitials: "MV",
    actorRole: "CRO / Ops Principal",
    actorBadgeClass: "bg-primary text-primary-foreground",
    changeType: "Budget",
    field: "monthly_budget_cap",
    component: "LLM Gateway Quota Controller",
    oldValue: "$18,000.00",
    newValue: "$23,000.00",
    ticket: "FIN-Q4-220",
    reason: "Q4 High-Vol Scaling & Black Friday Challenge Surge capacity reserve.",
    originIp: "84.115.19.42 [DE]",
    sessionNode: "84.115.19.42 (Frankfurt LD4)",
    clientSig: "TerraDesk-Client/4.2.0 (macOS 14.6.1; x86_64) · Session sess_ai_0x8f2a71",
    digest: "sha256:e4910a22b4c981209ef4182a99c018274bb31f9201a8832c4901e840219c88a",
    hsmSlot: "HSM-EU-CORE-01 (YubiHSM2 SEC-17A-4)",
    signerKeyId: "pk_worm_ecdsa_p256_2024",
    diffRemoved: ["monthly_hard_cap_usd = 18000.00"],
    diffAdded: ["monthly_hard_cap_usd = 23000.00", "soft_alert_threshold_pct = 85"],
    reversible: true,
  },
  {
    id: "#AUD-881962",
    timestamp: "Yesterday 14:10 UTC",
    exactTimestamp: "2024-11-27 14:10:05.331 UTC",
    relative: "24h ago",
    actor: "David Kim",
    actorInitials: "DK",
    actorRole: "Lead ML Engineer",
    actorBadgeClass: "bg-muted-foreground text-on-secondary",
    changeType: "Feature Toggle",
    field: "enable_speculative_decoding",
    component: "Copilot Streaming Runtime",
    oldValue: "false",
    newValue: "true",
    ticket: "PERF-512",
    reason: "Reduce P95 streaming latency on desk chat assistant by 34%.",
    originIp: "195.12.88.102 [UK]",
    sessionNode: "195.12.88.102 (London LD4)",
    clientSig: "TerraDesk-CLI/2.8.1 (Linux x86_64) · Session sess_ai_0x44c19a2",
    digest: "sha256:f88210c449a8120c99e41029a84b71029cc41f0284e1902c48102a98401f22b",
    hsmSlot: "HSM-EU-CORE-01 (YubiHSM2 SEC-17A-4)",
    signerKeyId: "pk_worm_ecdsa_p256_2024",
    diffRemoved: ["enable_speculative_decoding = false"],
    diffAdded: ["enable_speculative_decoding = true", "draft_model = 'terra-1b-draft'"],
    reversible: true,
  },
  {
    id: "#AUD-881911",
    timestamp: "Nov 26, 17:02 UTC",
    exactTimestamp: "2024-11-26 17:02:51.009 UTC",
    relative: "2d ago",
    actor: "Elena Rostova",
    actorInitials: "ER",
    actorRole: "Compliance Desk",
    actorBadgeClass: "bg-primary-container text-primary-foreground-container",
    changeType: "System Prompt",
    field: "system_prompt_kyc_escalation",
    component: "KYC Sanctions Triage Pipeline",
    oldValue: "v2.1.0",
    newValue: "v2.2.0",
    ticket: "COMP-331",
    reason: "Update PEP & sanctions watchlist reference mapping per EU AMLD6 schedule.",
    originIp: "185.220.101.5 [SG]",
    sessionNode: "185.220.101.5 (Singapore SG1)",
    clientSig: "TerraDesk-Client/4.2.0 (Windows 11; x64) · Session sess_ai_0x710b82",
    digest: "sha256:b39104e221c840912aa3948102c88e104b992a014f88102d9301a49201e77c",
    hsmSlot: "HSM-AP-CORE-01 (YubiHSM2 SEC-17A-4)",
    signerKeyId: "pk_worm_ecdsa_p256_2024",
    diffRemoved: ["watchlist_schema = 'EU_AMLD5_PEP'"],
    diffAdded: ["watchlist_schema = 'EU_AMLD6_PEP_2024'", "strict_fuzzy_threshold = 0.88"],
    reversible: true,
  },
  {
    id: "#AUD-881845",
    timestamp: "Nov 25, 13:18 UTC",
    exactTimestamp: "2024-11-25 13:18:40.219 UTC",
    relative: "3d ago",
    actor: "Sarah Jenkins",
    actorInitials: "SJ",
    actorRole: "Senior Risk Lead",
    actorBadgeClass: "bg-tertiary text-on-tertiary",
    changeType: "Hyperparameter",
    field: "max_tokens_breach_summary",
    component: "Breach Post-Mortem Generator",
    oldValue: "1024",
    newValue: "2048",
    ticket: "RSK-8790",
    reason: "Expand reasoning ceiling for multi-leg correlation breach summaries.",
    originIp: "91.204.81.14 [CH]",
    sessionNode: "91.204.81.14 (Zurich ZRH-02)",
    clientSig: "TerraDesk-Client/4.2.0 (macOS 14.5; arm64) · Session sess_ai_0x19d8b3",
    digest: "sha256:91204c88e102a4918c2019b48102d99a1024c88102a948120e94102a8810c21",
    hsmSlot: "HSM-CH-CORE-02 (YubiHSM2 SEC-17A-4)",
    signerKeyId: "pk_worm_ecdsa_p256_2024",
    diffRemoved: ["max_output_tokens = 1024"],
    diffAdded: ["max_output_tokens = 2048"],
    reversible: true,
  },
  {
    id: "#AUD-881802",
    timestamp: "Nov 24, 09:44 UTC",
    exactTimestamp: "2024-11-24 09:44:12.772 UTC",
    relative: "4d ago",
    actor: "David Kim",
    actorInitials: "DK",
    actorRole: "Lead ML Engineer",
    actorBadgeClass: "bg-muted-foreground text-on-secondary",
    changeType: "Model Swap",
    field: "embedding_model_rag",
    component: "Compliance Vector Knowledge Store",
    oldValue: "bge-large-en-v1.5",
    newValue: "text-embedding-3-large",
    ticket: "AI-RAG-219",
    reason: "Improve multi-lingual semantic recall for Arabic and MENA desk onboarding queries.",
    originIp: "195.12.88.102 [UK]",
    sessionNode: "195.12.88.102 (London LD4)",
    clientSig: "TerraDesk-CLI/2.8.1 (Linux x86_64) · Session sess_ai_0x44c19a2",
    digest: "sha256:558102a99c8102e49102b8810c49201a884102e9104b88210c9410288e1029a",
    hsmSlot: "HSM-EU-CORE-01 (YubiHSM2 SEC-17A-4)",
    signerKeyId: "pk_worm_ecdsa_p256_2024",
    diffRemoved: ["embedder = 'bge-large-en-v1.5' (1024-dim)"],
    diffAdded: ["embedder = 'text-embedding-3-large' (3072-dim)"],
    reversible: true,
  },
];

const CHANGE_BADGE: Record<ChangeType, string> = {
  "System Prompt": "bg-primary-fixed text-primary-foreground-fixed",
  "Model Swap": "bg-secondary-fixed text-on-secondary-fixed",
  "Hyperparameter": "bg-tertiary-fixed text-on-tertiary-fixed",
  "Budget": "bg-secondary-container text-on-secondary-container",
  "Feature Toggle": "bg-surface-container-highest text-on-surface",
};

const DATE_WINDOWS = [
  { label: "Oct 29, 2024 – Nov 28, 2024", code: "30D" },
  { label: "Nov 21, 2024 – Nov 28, 2024", code: "7D" },
  { label: "Aug 30, 2024 – Nov 28, 2024", code: "90D" },
];

export function AiModelAuditStitchPage() {
  const { navigate } = usePlatform();
  const [entries, setEntries] = React.useState<ModelAuditEntry[]>(INITIAL_ENTRIES);
  const [search, setSearch] = React.useState("");
  const [operatorFilter, setOperatorFilter] = React.useState("all");
  const [typeFilter, setTypeFilter] = React.useState<string>("all");
  const [dateWindowIdx, setDateWindowIdx] = React.useState(0);
  const [page, setPage] = React.useState(1);

  const [selectedEntry, setSelectedEntry] = React.useState<ModelAuditEntry | null>(null);
  const [certModalEntry, setCertModalEntry] = React.useState<ModelAuditEntry | null>(null);
  const [rollbackTarget, setRollbackTarget] = React.useState<ModelAuditEntry | null>(null);

  const [artifactFormat, setArtifactFormat] = React.useState<"pdf" | "sig_bundle" | "regulatory_archive">("pdf");
  const [rollbackReason, setRollbackReason] = React.useState("Emergency Remediation: Rule Sensitivity Causing False-Positive Throttles");
  const [rollbackMemo, setRollbackMemo] = React.useState(
    "Rollback authorized by CRO Marcus Vance following unexpected 3.4% throttle spike on LD4 news bridge. Re-evaluating latency constraint in sandbox before redeployment.",
  );
  const [secAttested, setSecAttested] = React.useState(true);

  useEscapeKey(Boolean(rollbackTarget || certModalEntry || selectedEntry), () => {
    if (rollbackTarget) setRollbackTarget(null);
    else if (certModalEntry) setCertModalEntry(null);
    else if (selectedEntry) setSelectedEntry(null);
  });

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (operatorFilter !== "all" && item.actor !== operatorFilter) return false;
      if (typeFilter !== "all" && item.changeType !== typeFilter) return false;
      if (q) {
        const hay = `${item.id} ${item.actor} ${item.field} ${item.oldValue} ${item.newValue} ${item.reason} ${item.ticket}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, operatorFilter, typeFilter, search]);

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const countByType = React.useMemo(() => {
    return {
      swaps: entries.filter((e) => e.changeType === "Model Swap").length,
      prompts: entries.filter((e) => e.changeType === "System Prompt").length,
      params: entries.filter((e) => e.changeType === "Hyperparameter").length,
    };
  }, [entries]);

  const handleResetFilters = () => {
    setSearch("");
    setOperatorFilter("all");
    setTypeFilter("all");
    setPage(1);
    toast({ title: "Audit filters reset", description: "Showing all recorded WORM configuration mutations." });
  };

  const handleExportCsv = () => {
    exportToCsv(
      `ai-model-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      filtered.map((e) => ({
        AuditID: e.id,
        TimestampUTC: e.exactTimestamp,
        Actor: e.actor,
        Role: e.actorRole,
        ChangeType: e.changeType,
        Field: e.field,
        OldValue: e.oldValue,
        NewValue: e.newValue,
        Ticket: e.ticket,
        Reason: e.reason,
        OriginIP: e.originIp,
        Digest: e.digest,
      })),
    );
    recordAudit({
      action: "Exported AI model audit ledger CSV",
      entity: "ai-model-audit",
      entityId: "WORM-LEDGER",
      summary: `Exported ${filtered.length} SEC Rule 17a-4 audit entries`,
    });
  };

  const handleCopyDigest = async (digest: string) => {
    try {
      await navigator.clipboard.writeText(digest);
    } catch {
      /* fallback noop */
    }
    toast({ title: "SHA-256 Digest copied", description: digest.slice(0, 44) + "..." });
  };

  const handleDownloadCertificate = (entry: ModelAuditEntry, format: "pdf" | "sig_bundle" | "regulatory_archive") => {
    const ext = format === "pdf" ? "json" : format === "sig_bundle" ? "sig.json" : "archive.json";
    const payload = {
      certificateType: "SEC Rule 17a-4 / FINRA Rule 4511 Cryptographic Proof",
      artifactFormat: format,
      auditId: entry.id,
      timestampUtc: entry.exactTimestamp,
      actor: `${entry.actor} (${entry.actorRole})`,
      targetField: entry.field,
      oldValue: entry.oldValue,
      newValue: entry.newValue,
      digest: entry.digest,
      hsmSlot: entry.hsmSlot,
      signerKeyId: entry.signerKeyId,
      merkleRoot: "0x9f4a2c88d184bf4181a97e41c61838f72",
      retentionYears: 7,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `worm-certificate-${entry.id.replace("#", "").toLowerCase()}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    recordAudit({
      action: "Downloaded WORM compliance certificate",
      entity: "ai-model-audit",
      entityId: entry.id,
      summary: `Generated ${format.toUpperCase()} proof bundle for ${entry.field}`,
    });
    toast({
      title: "Certified bundle downloaded",
      description: `${entry.id} (${format.toUpperCase()}) sealed & exported.`,
    });
    setCertModalEntry(null);
  };

  const handleConfirmRollback = () => {
    if (!rollbackTarget) return;
    if (!secAttested) {
      toast({
        title: "Attestation required",
        description: "Confirm SEC Rule 17a-4 operator authority before committing a model rollback.",
        variant: "destructive",
      });
      return;
    }
    const target = rollbackTarget;
    const rollbackEntry: ModelAuditEntry = {
      id: `#AUD-${882042 + entries.length}`,
      timestamp: "Just now UTC",
      exactTimestamp: new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC",
      relative: "Just now",
      actor: "Marcus Vance",
      actorInitials: "MV",
      actorRole: "CRO / Ops Principal",
      actorBadgeClass: "bg-primary text-primary-foreground",
      changeType: target.changeType,
      field: target.field,
      component: target.component,
      oldValue: target.newValue,
      newValue: target.oldValue,
      ticket: `RBK-${target.ticket}`,
      reason: `${rollbackReason} — ${rollbackMemo.trim() || "Verified operator rollback"}`,
      originIp: "84.115.19.42 [DE]",
      sessionNode: "84.115.19.42 (Frankfurt LD4)",
      clientSig: "TerraDesk-Client/4.2.0 (macOS 14.6.1; x86_64) WebKit · HSM Signed",
      digest: "sha256:99f1c284b0a2147e9812ca918274ef9812c48102a88109c41280e1948102c88",
      hsmSlot: target.hsmSlot,
      signerKeyId: target.signerKeyId,
      diffRemoved: target.diffAdded,
      diffAdded: target.diffRemoved,
      reversible: true,
    };
    setEntries((prev) => [
      rollbackEntry,
      ...prev.map((e) => (e.id === target.id ? { ...e, rolledBack: true } : e)),
    ]);
    recordAudit({
      action: "Rolled back AI configuration",
      entity: "ai-model-audit",
      entityId: target.id,
      summary: `Reverted ${target.field} from ${target.newValue} back to ${target.oldValue} (${rollbackReason})`,
    });
    toast({
      title: `Rolled back ${target.field}`,
      description: `Restored ${target.oldValue} across inference nodes and sealed ${rollbackEntry.id}.`,
    });
    setRollbackTarget(null);
    setSelectedEntry(rollbackEntry);
  };

  const activeWindow = DATE_WINDOWS[dateWindowIdx] ?? DATE_WINDOWS[0];

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="bg-surface-container px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-mono text-[11px] text-on-surface-variant flex-wrap">
            <span className="flex items-center gap-1.5 font-bold text-primary">
              <span className="inline-block w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              IMMUTABLE AUDIT STREAM: SYNCHRONIZED
            </span>
            <span className="text-muted-foreground/60">•</span>
            <span>Engine: ClickHouse WORM Ledger</span>
            <span className="text-muted-foreground/60">•</span>
            <span>Retention: 7-Year Statutory Lock (SEC 17a-4 / FINRA 4511)</span>
            <span className="text-muted-foreground/60">•</span>
            <span className="bg-surface-container-high px-1.5 py-0.5 rounded text-on-surface">Node: LDN-AI-AUDIT-01</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed font-mono text-[10px] font-bold tracking-wider">PROD-CLUSTER-EU</span>
            <span className="font-mono text-[11px] text-on-surface-variant">Epoch: 1732803729</span>
          </div>
        </div>

        <div className="p-6 md:p-8 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant/80">
                <button type="button" onClick={() => navigate("overview")} className="hover:text-primary transition-colors cursor-pointer">
                  Operations
                </button>
                <span className="text-muted-foreground/60">/</span>
                <button type="button" onClick={() => navigate("ai")} className="hover:text-primary transition-colors cursor-pointer">
                  AI &amp; Intelligence
                </button>
                <span className="text-muted-foreground/60">/</span>
                <span className="text-primary font-bold">Model Audit Log</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed">
                  <PortalIcon name="history" className="text-[24px]" />
                </div>
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h1 className="font-headline font-bold text-2xl md:text-3xl text-on-surface tracking-tight">Model Audit Log</h1>
                    <span className="px-2.5 py-0.5 text-xs font-bold font-mono rounded-full bg-secondary-container text-on-secondary-container">v4.2-COMPLIANCE</span>
                  </div>
                  <p className="text-xs md:text-sm text-on-surface-variant max-w-3xl leading-relaxed mt-0.5">
                    Immutable historical ledger of every AI configuration adjustment, foundation model swap, hyperparameter tuning, system prompt revision, and inference budget threshold mutation across tenant clusters.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 self-start lg:self-center">
              <button
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-bold transition-all shadow-sm cursor-pointer"
                id="exportCsvBtn"
                type="button"
                onClick={handleExportCsv}
              >
                <PortalIcon name="download" className="text-[18px] text-primary" />
                <span>Export CSV Ledger</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-sm hover:opacity-95 transition-all cursor-pointer"
                type="button"
                onClick={() => setCertModalEntry(selectedEntry ?? entries[0])}
              >
                <PortalIcon name="verified" className="text-[18px]" />
                <span>Verify Cryptographic Root</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-low p-5 rounded-xl shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between text-on-surface-variant mb-2">
                <span className="text-xs font-semibold">Config Changes (30d)</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-secondary-container text-on-secondary-container">+18.4% MoM</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-3xl font-bold text-on-surface">{134 + entries.length}</span>
                <span className="text-[11px] text-on-surface-variant">events</span>
              </div>
              <p className="text-[11px] text-on-surface-variant mt-2 flex items-center gap-1.5">
                <PortalIcon name="group" className="text-[14px] text-primary" />
                Across 6 administrative operators
              </p>
            </div>
            <div className="bg-surface-container-low p-5 rounded-xl shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between text-on-surface-variant mb-2">
                <span className="text-xs font-semibold">Model Swaps</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed">2 Staged / 6 Prod</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-3xl font-bold text-on-surface">{countByType.swaps + 6}</span>
                <span className="text-[11px] text-on-surface-variant">swaps total</span>
              </div>
              <p className="text-[11px] text-on-surface-variant mt-2 flex items-center gap-1.5 truncate">
                <PortalIcon name="swap_horiz" className="text-[14px] text-primary" />
                Primary: Terra-LLM-70B &amp; Claude 3.5
              </p>
            </div>
            <div className="bg-surface-container-low p-5 rounded-xl shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between text-on-surface-variant mb-2">
                <span className="text-xs font-semibold">Hyperparameter Changes</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed">Temp / Top-P</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-3xl font-bold text-on-surface">{47 + countByType.params}</span>
                <span className="text-[11px] text-on-surface-variant">tunings</span>
              </div>
              <p className="text-[11px] text-on-surface-variant mt-2 flex items-center gap-1.5">
                <PortalIcon name="speed" className="text-[14px] text-tertiary" />
                Latency impact: -12.4ms avg
              </p>
            </div>
            <div className="bg-surface-container-low p-5 rounded-xl shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between text-on-surface-variant mb-2">
                <span className="text-xs font-semibold">Prompt Edits</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-secondary-fixed text-on-secondary-fixed">SEC 17a-4 Sealed</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-3xl font-bold text-on-surface">{83 + countByType.prompts}</span>
                <span className="text-[11px] text-on-surface-variant">revisions</span>
              </div>
              <p className="text-[11px] text-on-surface-variant mt-2 flex items-center gap-1.5">
                <PortalIcon name="lock_clock" className="text-[14px] text-primary" />
                Latest version {entries[0]?.newValue ?? "v4.9.0"} active
              </p>
            </div>
          </div>

          <div className="bg-surface-container-low p-5 rounded-xl shadow-sm space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5">
              <div className="lg:col-span-4 relative">
                <PortalIcon name="search" className="absolute start-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]" />
                <input
                  className="w-full ps-10 pe-4 py-2 rounded-xl bg-surface text-xs text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                  id="auditSearchInput"
                  placeholder="Search by field, actor, or reason..."
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <div className="lg:col-span-3">
                <select
                  className="w-full px-3.5 py-2 rounded-xl bg-surface text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                  id="operatorFilter"
                  value={operatorFilter}
                  onChange={(e) => {
                    setOperatorFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All Operators (ai.configure)</option>
                  <option value="Marcus Vance">Marcus Vance (CRO / Ops Principal)</option>
                  <option value="Sarah Jenkins">Sarah Jenkins (Senior Risk Lead)</option>
                  <option value="David Kim">David Kim (Lead ML Engineer)</option>
                  <option value="Elena Rostova">Elena Rostova (Compliance Desk)</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  className="w-full px-3.5 py-2 rounded-xl bg-surface text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                  id="typeFilter"
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All Types</option>
                  <option value="System Prompt">System Prompt</option>
                  <option value="Model Swap">Model Swap</option>
                  <option value="Hyperparameter">Hyperparameter</option>
                  <option value="Budget">Budget / Quota</option>
                  <option value="Feature Toggle">Feature Toggle</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setDateWindowIdx((prev) => (prev + 1) % DATE_WINDOWS.length)}
                className="lg:col-span-3 flex items-center justify-between px-3.5 py-2 rounded-xl bg-surface text-xs text-on-surface shadow-sm cursor-pointer hover:bg-surface-container transition-colors"
              >
                <div className="flex items-center gap-2 truncate">
                  <PortalIcon name="calendar_today" className="text-[18px] text-tertiary" />
                  <span className="truncate">{activeWindow.label}</span>
                </div>
                <span className="text-[10px] uppercase font-bold text-on-surface-variant ms-1">{activeWindow.code}</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-on-surface-variant font-medium text-[11px]">Active Presets:</span>
                {[
                  { key: "all", label: `All (${entries.length})` },
                  { key: "Model Swap", label: `Model Swaps (${countByType.swaps})` },
                  { key: "System Prompt", label: `Prompts (${countByType.prompts})` },
                  { key: "Hyperparameter", label: `Parameters (${countByType.params})` },
                ].map((chip) => {
                  const active = typeFilter === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => {
                        setTypeFilter(chip.key);
                        setPage(1);
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] transition-colors cursor-pointer ${
                        active
                          ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                          : "bg-surface hover:bg-surface-container text-on-surface-variant"
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
              <button
                className="inline-flex items-center gap-1.5 text-on-surface-variant hover:text-primary transition-colors text-[11px] font-bold cursor-pointer"
                id="resetFiltersBtn"
                type="button"
                onClick={handleResetFilters}
              >
                <PortalIcon name="restart_alt" className="text-[15px]" />
                <span>Reset Filters</span>
              </button>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl shadow-sm overflow-hidden flex flex-col">
            <div className="px-6 py-4 bg-surface-container flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <PortalIcon name="database" className="text-primary text-[20px]" />
                <span className="font-headline font-bold text-base text-on-surface">Audit Entries</span>
                <span className="px-2 py-0.5 rounded-full bg-surface text-on-surface-variant font-mono text-[11px] font-bold">
                  {filtered.length} Events Verified
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-on-surface-variant">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-primary"></span>
                  SHA-256 Merkle Chained
                </span>
                <span className="text-muted-foreground/60">•</span>
                <span>Auto-refresh: 15s</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-surface-container-high/60 text-on-surface-variant uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3.5 px-4 font-label" scope="col">Timestamp (UTC)</th>
                    <th className="py-3.5 px-4 font-label" scope="col">Actor</th>
                    <th className="py-3.5 px-4 font-label" scope="col">Change Type</th>
                    <th className="py-3.5 px-4 font-label" scope="col">Field</th>
                    <th className="py-3.5 px-4 font-label" scope="col">Old Value</th>
                    <th className="py-3.5 px-4 font-label" scope="col">New Value</th>
                    <th className="py-3.5 px-4 font-label" scope="col">Reason / Ticket</th>
                    <th className="py-3.5 px-4 font-label" scope="col">Origin IP</th>
                    <th className="py-3.5 px-4 font-label text-end" scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody className="text-on-surface" id="auditTableBody">
                  {paged.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 px-6 text-center text-on-surface-variant">
                        No configuration audit entries match your filters.
                      </td>
                    </tr>
                  ) : (
                    paged.map((entry, idx) => {
                      const isFirst = idx === 0 && safePage === 1;
                      return (
                        <tr
                          key={entry.id}
                          onClick={() => setSelectedEntry(entry)}
                          className={`${isFirst ? "bg-primary/5 hover:bg-primary/10" : "hover:bg-surface-container/60"} transition-colors cursor-pointer group`}
                        >
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-mono text-[11px] font-bold text-on-surface">{entry.timestamp}</div>
                            <div className="text-[10px] text-on-surface-variant">{entry.relative}</div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <div className={`w-6 h-6 rounded-full font-bold flex items-center justify-center text-[10px] ${entry.actorBadgeClass}`}>
                                {entry.actorInitials}
                              </div>
                              <div>
                                <span className="font-semibold text-on-surface block leading-tight">{entry.actor}</span>
                                <span className="text-[9px] text-on-surface-variant">{entry.actorRole}</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${CHANGE_BADGE[entry.changeType]}`}>
                              {entry.changeType}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-on-surface-variant whitespace-nowrap">
                            {entry.field}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-error line-through max-w-[140px] truncate" title={entry.oldValue}>
                            {entry.oldValue}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-primary font-bold max-w-[140px] truncate" title={entry.newValue}>
                            {entry.newValue}
                          </td>
                          <td className="py-3.5 px-4 max-w-[220px] truncate text-on-surface-variant" title={entry.reason}>
                            <span className="font-semibold text-tertiary">{entry.ticket}:</span> {entry.reason}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[10px] text-on-surface-variant whitespace-nowrap">
                            {entry.originIp}
                          </td>
                          <td className="py-3.5 px-4 text-end whitespace-nowrap">
                            <button
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface hover:bg-surface-container text-primary font-bold text-[11px] shadow-sm cursor-pointer"
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedEntry(entry);
                              }}
                            >
                              <span>{entry.changeType === "System Prompt" ? "View Diff" : "View Detail"}</span>
                              <PortalIcon name="arrow_forward" className="text-[14px]" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="p-4 bg-surface-container flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-on-surface-variant">
              <div>
                Showing <span className="font-bold text-on-surface">{filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}</span> to{" "}
                <span className="font-bold text-on-surface">{Math.min(safePage * pageSize, filtered.length)}</span> of{" "}
                <span className="font-bold text-on-surface">{filtered.length}</span> audit events
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  className="px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-container text-on-surface-variant disabled:opacity-40 font-bold transition-colors cursor-pointer"
                  disabled={safePage <= 1}
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    className={`w-8 h-8 rounded-lg font-bold transition-colors cursor-pointer ${
                      p === safePage ? "bg-primary text-primary-foreground" : "bg-surface hover:bg-surface-container text-on-surface"
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  className="px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-container text-on-surface disabled:opacity-40 font-bold transition-colors cursor-pointer"
                  disabled={safePage >= totalPages}
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-high/60 p-5 rounded-xl shadow-sm text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-tertiary">
              <PortalIcon name="verified_user" className="text-[18px]" />
              <span>SEC Rule 17a-4(f), FINRA Rule 4511 &amp; MiFID II RTS 25 Compliance Guarantee</span>
            </div>
            <p className="text-on-surface-variant leading-relaxed">
              All administrative mutations to machine learning models, system prompts, inference parameters, and quota allocations are cryptographically signed with HSM hardware keys and immutably persisted to Write-Once-Read-Many (WORM) storage. Hash:{" "}
              <span className="font-mono bg-surface px-1 py-0.5 rounded text-on-surface">0x9f4a2c88d184bf4181a97e41c61838f72</span> · Statutory Retention: 7 Years · LD4 Cluster Host:{" "}
              <span className="font-mono bg-surface px-1 py-0.5 rounded text-on-surface">node-worm-ldn-04</span>.
            </p>
          </div>
        </div>
      </div>

      {selectedEntry && (
        <div
          className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-sm z-50 transition-opacity duration-300 flex justify-end"
          id="drawerBackdrop"
          onClick={() => setSelectedEntry(null)}
        >
          <div
            className="w-full max-w-2xl bg-surface-container-low shadow-2xl flex flex-col h-full overflow-hidden"
            id="drawerPanel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 bg-surface-container flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <PortalIcon name="history_edu" className="text-primary text-[22px]" />
                  <h2 className="font-headline font-bold text-xl text-on-surface tracking-tight">Configuration Change Detail</h2>
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-surface text-primary font-bold">{selectedEntry.id}</span>
                </div>
                <p className="text-xs text-on-surface-variant flex items-center gap-1.5 flex-wrap">
                  <span>
                    Logged by <strong>{selectedEntry.actor}</strong> ({selectedEntry.actorRole})
                  </span>
                  <span className="text-muted-foreground/60">•</span>
                  <span>{selectedEntry.relative}</span>
                  <span className="text-muted-foreground/60">•</span>
                  <span className="text-primary font-bold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                    SEC 17a-4 Sealed
                  </span>
                </p>
              </div>
              <button
                aria-label="Close drawer"
                className="w-8 h-8 rounded-lg flex items-center justify-center bg-surface hover:bg-surface-container-high text-on-surface-variant transition-colors cursor-pointer"
                type="button"
                onClick={() => setSelectedEntry(null)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
              <div className="grid grid-cols-2 gap-3 p-4 bg-surface rounded-xl shadow-sm">
                <div>
                  <div className="text-[10px] uppercase font-bold text-on-surface-variant/80">Change Type</div>
                  <div className="mt-1">
                    <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${CHANGE_BADGE[selectedEntry.changeType]}`}>
                      {selectedEntry.changeType} Mutation
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-on-surface-variant/80">Reversibility</div>
                  <div className="mt-1 font-semibold text-primary flex items-center gap-1">
                    <PortalIcon name="check_circle" className="text-[14px]" />
                    {selectedEntry.rolledBack ? "Already Rolled Back" : "Reversible (State cached)"}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10px] uppercase font-bold text-on-surface-variant/80">Target Field</div>
                  <div className="mt-1 font-mono text-xs font-bold text-on-surface">
                    {selectedEntry.field} <span className="font-sans font-normal text-on-surface-variant">({selectedEntry.component})</span>
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-on-surface-variant/80">Exact Timestamp</div>
                  <div className="mt-1 font-mono text-[11px] text-on-surface">{selectedEntry.exactTimestamp}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-on-surface-variant/80">Session &amp; Node</div>
                  <div className="mt-1 font-mono text-[11px] text-on-surface">{selectedEntry.sessionNode}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10px] uppercase font-bold text-on-surface-variant/80">Operator Client Signature</div>
                  <div className="mt-1 font-mono text-[10px] text-on-surface-variant break-all">{selectedEntry.clientSig}</div>
                </div>
                <div className="col-span-2 pt-1">
                  <div className="text-[10px] uppercase font-bold text-on-surface-variant/80">Audit Reason / Jira Reference</div>
                  <div className="mt-1 p-2.5 rounded-lg bg-surface-container text-on-surface leading-relaxed">
                    <strong className="text-tertiary">{selectedEntry.ticket}:</strong> {selectedEntry.reason}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-xs text-on-surface flex items-center gap-1.5">
                    <PortalIcon name="difference" className="text-[16px] text-tertiary" />
                    <span>Unified Configuration Diff ({selectedEntry.oldValue} → {selectedEntry.newValue})</span>
                  </div>
                  <span className="text-[10px] font-mono text-on-surface-variant">diff format: git unified</span>
                </div>
                <div className="bg-surface rounded-xl p-4 font-mono text-[11px] shadow-sm overflow-x-auto space-y-1.5 leading-relaxed">
                  <div className="text-on-surface-variant/60">@@ -41,7 +41,8 @@ {selectedEntry.field}:</div>
                  {selectedEntry.diffRemoved.map((line, i) => (
                    <div key={i} className="bg-error/10 text-error p-1.5 rounded flex items-start gap-2">
                      <span className="font-bold">-</span>
                      <span>{line}</span>
                    </div>
                  ))}
                  {selectedEntry.diffAdded.map((line, i) => (
                    <div key={i} className="bg-primary/10 text-primary p-1.5 rounded flex items-start gap-2">
                      <span className="font-bold">+</span>
                      <span>{line}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-surface space-y-2 shadow-sm">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-on-surface flex items-center gap-1.5">
                    <PortalIcon name="fingerprint" className="text-primary text-[16px]" />
                    Cryptographic Attestation
                  </span>
                  <span className="text-[10px] font-bold text-primary bg-primary-fixed px-2 py-0.5 rounded">VALIDATED</span>
                </div>
                <div className="text-[11px] font-mono text-on-surface-variant space-y-1">
                  <div className="truncate">
                    Digest: <span className="text-on-surface">{selectedEntry.digest}</span>
                  </div>
                  <div className="truncate">
                    HSM Slot: <span className="text-on-surface">{selectedEntry.hsmSlot}</span>
                  </div>
                  <div>
                    Signer Public Key ID: <span className="text-on-surface">{selectedEntry.signerKeyId}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="p-4 bg-surface-container flex flex-wrap items-center justify-between gap-3">
              <button
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface hover:bg-surface-container-high text-xs font-bold text-on-surface transition-colors shadow-sm cursor-pointer"
                type="button"
                onClick={() => setCertModalEntry(selectedEntry)}
              >
                <PortalIcon name="download" className="text-[16px] text-tertiary" />
                <span>Download Certificate</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  className="px-4 py-2 rounded-xl bg-surface hover:bg-surface-container-high text-xs font-bold text-on-surface-variant transition-colors cursor-pointer"
                  type="button"
                  onClick={() => setSelectedEntry(null)}
                >
                  Close
                </button>
                <button
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-error/10 hover:bg-error/20 text-error text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                  type="button"
                  disabled={selectedEntry.rolledBack}
                  onClick={() => setRollbackTarget(selectedEntry)}
                >
                  <PortalIcon name="undo" className="text-[16px]" />
                  <span>{selectedEntry.rolledBack ? "Rolled Back" : `Roll Back to ${selectedEntry.oldValue}`}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {certModalEntry && (
        <div
          className="fixed inset-0 bg-on-surface/40 backdrop-blur-sm z-50 flex items-center justify-center p-6 overflow-y-auto"
          id="certificateModalBackdrop"
          onClick={() => setCertModalEntry(null)}
        >
          <div
            aria-labelledby="certificateModalTitle"
            aria-modal="true"
            className="max-w-[720px] w-full bg-surface-container-lowest rounded-2xl shadow-xl p-7 relative my-auto"
            role="dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-0 start-0 end-0 h-1.5 bg-gradient-to-r from-primary via-primary-container to-tertiary-container rounded-t-2xl"></div>
            <div className="flex items-start justify-between gap-4 mt-1">
              <div className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[11px] font-bold tracking-tight">
                    <PortalIcon name="verified_user" className="text-[15px]" fill />
                    <span>SEC RULE 17A-4 &amp; FINRA RULE 4511</span>
                  </div>
                  <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-bold">CHAIN-OF-CUSTODY // PROOF</span>
                </div>
                <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight leading-tight" id="certificateModalTitle">
                  Cryptographic Proof &amp; Regulatory Audit Certificate
                </h2>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Official immutable proof receipt validating Hardware Security Module (HSM) signature, Merkle tree root inclusion, and Write-Once-Read-Many (WORM) storage tamper-proof guarantee for audit event{" "}
                  <span className="font-mono font-bold text-on-surface">{certModalEntry.id}</span>.
                </p>
              </div>
              <button
                aria-label="Close Certificate Modal"
                className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors flex-shrink-0 cursor-pointer"
                id="closeModalBtnTop"
                type="button"
                onClick={() => setCertModalEntry(null)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="bg-surface-container-low rounded-xl p-5 my-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PortalIcon name="data_object" className="text-[18px] text-primary" />
                  <span className="text-xs font-bold uppercase tracking-wider text-on-surface font-label">Transaction Envelope Details</span>
                </div>
                <div className="bg-primary-fixed text-primary-foreground-fixed-variant font-bold text-xs px-2.5 py-1 rounded-full inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                  <span>VALIDATED &amp; IMMUTABLE</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-y-3 gap-x-4 pt-1">
                <div>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground font-label tracking-wide">Audit Event ID</div>
                  <div className="text-xs font-bold font-mono text-on-surface mt-0.5">{certModalEntry.id}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground font-label tracking-wide">Mutation Type</div>
                  <div className="text-xs font-semibold text-on-surface mt-0.5 truncate">{certModalEntry.changeType}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground font-label tracking-wide">Target Key</div>
                  <div className="text-xs font-mono text-tertiary font-semibold mt-0.5 truncate">{certModalEntry.field}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground font-label tracking-wide">Timestamp UTC</div>
                  <div className="text-xs font-mono text-on-surface mt-0.5">{certModalEntry.exactTimestamp}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground font-label tracking-wide">Operator / Signer</div>
                  <div className="text-xs font-medium text-on-surface mt-0.5 truncate">{certModalEntry.actor}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground font-label tracking-wide">Network Node</div>
                  <div className="text-xs font-mono text-on-surface mt-0.5 truncate">{certModalEntry.sessionNode}</div>
                </div>
              </div>
            </div>
            <div className="space-y-2.5 my-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant font-label flex items-center gap-1.5">
                  <PortalIcon name="key" className="text-[16px] text-tertiary" />
                  Cryptographic Integrity Receipts
                </span>
                <span className="text-[11px] font-mono text-on-surface-variant">FIPS 140-2 Level 3 Hardware Attestation</span>
              </div>
              <div className="bg-surface-container rounded-xl p-4 space-y-3">
                <div>
                  <div className="flex items-center justify-between text-[11px] font-bold text-on-surface-variant mb-1">
                    <span>Merkle Leaf SHA-256 Digest</span>
                    <button
                      className="text-primary hover:text-primary-foreground-fixed-variant inline-flex items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer"
                      id="copyHashBtn"
                      type="button"
                      onClick={() => handleCopyDigest(certModalEntry.digest)}
                    >
                      <PortalIcon name="content_copy" className="text-[13px]" />
                      <span id="copyHashLabel">Copy SHA-256</span>
                    </button>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-lowest font-mono text-[11px] text-on-surface break-all select-all flex items-center justify-between leading-tight">
                    <span>{certModalEntry.digest}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground font-label block">HSM Hardware Slot</span>
                    <div className="text-on-surface font-mono text-[11px] leading-snug">{certModalEntry.hsmSlot}</div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground font-label block">Signing Spec &amp; Key ID</span>
                    <div className="text-on-surface font-mono text-[11px] leading-snug">
                      ECDSA secp256r1 · {certModalEntry.signerKeyId}
                    </div>
                  </div>
                  <div className="col-span-2 flex items-center justify-between pt-1 text-[11px]">
                    <div className="flex items-center gap-1.5 text-on-surface-variant">
                      <PortalIcon name="event_repeat" className="text-[14px] text-primary" />
                      <span>
                        Statutory Retention: <strong>7 Years</strong> (Expires: 2031-11-28 23:59:59 UTC)
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-primary font-semibold">
                      <PortalIcon name="shield" className="text-[14px]" />
                      <span>0 Alterations Detected</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="space-y-2.5 my-4">
              <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant font-label block">
                Select Export Artifact Package
              </label>
              <div className="grid grid-cols-3 gap-3">
                {[
                  {
                    id: "pdf" as const,
                    icon: "picture_as_pdf",
                    title: "Compliance PDF",
                    desc: "Signed executive summary with verification QR code & legal preamble.",
                    ext: ".PDF (A-1a)",
                  },
                  {
                    id: "sig_bundle" as const,
                    icon: "enhanced_encryption",
                    title: "Crypto Bundle",
                    desc: "Machine-verifiable signature bundle with public key and payload.",
                    ext: ".SIG + .JSON",
                  },
                  {
                    id: "regulatory_archive" as const,
                    icon: "folder_zip",
                    title: "FINRA / SEC Form",
                    desc: "Full regulatory archive container ready for statutory submission.",
                    ext: ".TAR.GZ",
                  },
                ].map((opt) => {
                  const active = artifactFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setArtifactFormat(opt.id)}
                      className={`text-left relative rounded-xl p-3.5 cursor-pointer transition-all flex flex-col justify-between ${
                        active ? "bg-primary/10 ring-2 ring-primary" : "bg-surface-container-low hover:bg-surface-container"
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="w-8 h-8 rounded-lg bg-surface-container-lowest flex items-center justify-center text-primary">
                          <PortalIcon name={opt.icon} className="text-[20px]" />
                        </div>
                        <div className="font-headline font-bold text-xs text-on-surface leading-snug pt-1">{opt.title}</div>
                        <div className="text-[10px] text-on-surface-variant leading-tight">{opt.desc}</div>
                      </div>
                      <div className="mt-3 text-[10px] font-mono font-bold text-primary flex items-center justify-between">
                        <span>{opt.ext}</span>
                        <PortalIcon name="check_circle" className={`text-[14px] ${active ? "text-primary" : "text-muted-foreground/60"}`} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="pt-4 mt-5 bg-surface-container-low/50 -mx-7 -mb-7 px-7 py-5 flex items-center justify-between rounded-b-2xl">
              <div className="flex items-center gap-2 text-[11px] text-on-surface-variant">
                <span className="w-2 h-2 rounded-full bg-primary animate-ping"></span>
                <span className="font-medium">HSM Cluster Online</span>
                <span className="text-muted-foreground/60">·</span>
                <span className="font-mono">Merkle Depth: 24</span>
                <span className="text-muted-foreground/60">·</span>
                <span className="text-primary font-bold">Instant PASS</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-sm font-semibold transition-colors cursor-pointer"
                  id="closeModalBtnBottom"
                  type="button"
                  onClick={() => setCertModalEntry(null)}
                >
                  Close
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-bold shadow-md flex items-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                  id="downloadCertifiedBundleBtn"
                  type="button"
                  onClick={() => handleDownloadCertificate(certModalEntry, artifactFormat)}
                >
                  <PortalIcon name="download_for_offline" className="text-[18px]" />
                  <span>Download Certified Bundle</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {rollbackTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-stone-900/60 backdrop-blur-sm overflow-y-auto"
          onClick={() => setRollbackTarget(null)}
        >
          <div
            className="relative w-full max-w-[620px] bg-surface-container-lowest rounded-2xl shadow-2xl p-7 my-auto text-on-surface"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-0 start-0 end-0 h-1.5 bg-gradient-to-r from-error via-tertiary-container to-primary rounded-t-2xl"></div>
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-error/10 text-error flex items-center justify-center shrink-0 shadow-sm">
                <PortalIcon name="history_toggle_off" className="text-[26px]" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded-full bg-error/10 text-error">
                    Model Governance // Prompt &amp; Configuration Rollback
                  </span>
                  <span className="text-[10px] font-mono font-semibold text-on-surface-variant bg-surface-container px-2 py-0.5 rounded">
                    AUDIT ID {rollbackTarget.id}
                  </span>
                </div>
                <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight leading-snug">
                  Roll Back {rollbackTarget.field} to {rollbackTarget.oldValue}?
                </h2>
                <p className="text-xs text-on-surface-variant leading-relaxed mt-1.5">
                  <strong className="text-error font-semibold">Warning:</strong> Rolling back this mutation will invalidate active edge caches, restore{" "}
                  <span className="font-mono font-bold text-on-surface">{rollbackTarget.oldValue}</span>, and trigger a synchronous reload across inference clusters.
                </p>
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-4 my-4 space-y-3 shadow-sm">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-[10px] uppercase font-bold tracking-wider text-on-surface-variant">Current Value</div>
                  <div className="font-semibold text-error mt-0.5 font-mono">{rollbackTarget.newValue}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold tracking-wider text-on-surface-variant">Revert Destination</div>
                  <div className="font-semibold text-primary mt-0.5 font-mono">{rollbackTarget.oldValue}</div>
                </div>
              </div>
              <div className="bg-surface-container-lowest rounded-lg p-3 space-y-1.5 text-xs">
                <div className="text-[10px] uppercase font-bold tracking-wider text-on-surface-variant">Impact Diff Summary</div>
                {rollbackTarget.diffAdded.map((line, i) => (
                  <div key={i} className="text-error font-mono text-[11px] line-through">- {line}</div>
                ))}
                {rollbackTarget.diffRemoved.map((line, i) => (
                  <div key={i} className="text-primary font-mono text-[11px]">+ {line}</div>
                ))}
              </div>
            </div>

            <div className="space-y-3.5 mb-5">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-on-surface mb-2 font-label">
                  Mandatory Operational Justification <span className="text-error">*</span>
                </label>
                <div className="space-y-2">
                  {[
                    "Emergency Remediation: Rule Sensitivity Causing False-Positive Throttles",
                    "Performance Regression Investigation: NOC / Bridge team escalation",
                    "Scheduled AB Test Termination: Statistical power reached threshold",
                  ].map((opt) => (
                    <label
                      key={opt}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-all text-xs"
                    >
                      <input
                        checked={rollbackReason === opt}
                        onChange={() => setRollbackReason(opt)}
                        className="w-4 h-4 text-primary accent-primary"
                        name="rollback_reason"
                        type="radio"
                      />
                      <span className="font-semibold text-on-surface">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface font-label block mb-1" htmlFor="rollback_memo">
                  Justification Memo / Incident Reference
                </label>
                <textarea
                  className="w-full bg-surface-container-low text-xs text-on-surface rounded-xl p-3 focus:outline-none focus:bg-surface-container font-body leading-relaxed resize-none"
                  id="rollback_memo"
                  rows={2}
                  value={rollbackMemo}
                  onChange={(e) => setRollbackMemo(e.target.value)}
                />
              </div>
              <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-high/60 cursor-pointer transition-colors hover:bg-surface-container-high">
                <input
                  checked={secAttested}
                  onChange={(e) => setSecAttested(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded text-primary accent-primary"
                  id="sec_attestation_check"
                  type="checkbox"
                />
                <div className="text-[11px] leading-relaxed text-on-surface">
                  <strong className="font-bold text-on-surface">Operator Attestation:</strong>{" "}
                  <span className="text-on-surface-variant">
                    I confirm Level-5 AI Model Governance authority and understand this rollback is cryptographically sealed to SEC Rule 17a-4 WORM storage.
                  </span>
                </div>
              </label>
            </div>

            <div className="pt-4 border-t border-border/30 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-[10px]">
                <PortalIcon name="key" className="text-[16px] text-tertiary" />
                <div>
                  <div className="font-bold text-on-surface">Auth: Marcus Vance (CRO / Ops Principal)</div>
                  <div className="font-mono text-on-surface-variant">HSM Slot: SEC-17A-4-HSM01</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors cursor-pointer"
                  type="button"
                  onClick={() => setRollbackTarget(null)}
                >
                  Cancel &amp; Keep {rollbackTarget.newValue}
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl bg-error hover:opacity-90 text-destructive-foreground text-xs font-bold shadow-sm flex items-center gap-2 transition-all cursor-pointer"
                  type="button"
                  onClick={handleConfirmRollback}
                >
                  <span>Confirm &amp; Roll Back</span>
                  <PortalIcon name="cached" className="text-[15px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
