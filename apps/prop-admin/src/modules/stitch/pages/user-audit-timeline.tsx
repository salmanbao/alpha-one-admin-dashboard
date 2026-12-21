"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

interface AuditTimelineEvent {
  id: string;
  tenant: string;
  action: string;
  severity: "CRITICAL" | "WARNING" | "AUDIT / COMPLIANCE" | "INFO";
  timestamp: string;
  relativeTime: string;
  target: string;
  summary: string;
  impersonated?: boolean;
  metadata?: string;
}

const TIMELINE_EVENTS: AuditTimelineEvent[] = [
  {
    id: "EVT-9401",
    tenant: "Platform Core Fabric",
    action: "emergency.killswitch.armed",
    severity: "CRITICAL",
    timestamp: "Today 14:52:16.892 UTC",
    relativeTime: "41m ago",
    target: "Global Fleet Emergency Tripwire (All 8 Tenants)",
    summary:
      "Pre-emptive risk detachment in response to sudden FX liquidity vacuum during central bank flash rate hike across 1,842 accounts.",
    metadata: 'diff: - "kill_switch_state": "DISARMED" | + "kill_switch_state": "ARMED_ACTIVE" (18 nodes)',
  },
  {
    id: "EVT-9398",
    tenant: "Alpha Capital Media",
    action: "permission.granted",
    severity: "WARNING",
    timestamp: "Today 13:45:39.114 UTC",
    relativeTime: "1h 48m ago",
    target: "Desk Risk Officers (Alpha Fleet) — drawdown.override_limit",
    summary:
      "Approved emergency drawdown limit extension to accommodate NFP volatility surge for institutional high-volume scalper group.",
    metadata: "payload: { scope: 'drawdown.override_limit', ttlSeconds: 14400, signedBy: 'SN-89410-L4' }",
  },
  {
    id: "EVT-9370",
    tenant: "Vanguard Prop Fleet",
    action: "impersonation.session.initiated",
    severity: "AUDIT / COMPLIANCE",
    timestamp: "Yesterday 18:22:04.501 UTC",
    relativeTime: "20h ago",
    target: "Julian Thorne (Tenant Desk Lead) · Ticket #SUP-9941",
    summary:
      "Disputed daily high-water mark drawdown breach. Directly audited live position fill slippage in trader console.",
    impersonated: true,
    metadata: "sessionId: #IMP-88219-VAN | duration: 18m 42s | replayHash: SHA256:4a81b2",
  },
  {
    id: "EVT-9312",
    tenant: "Osprey Sovereign",
    action: "risk_policy.updated",
    severity: "INFO",
    timestamp: "May 17, 2025 · 11:14:02 UTC",
    relativeTime: "2d ago",
    target: "Phase 1 Evaluation Rules (Challenge Stage)",
    summary:
      "Tightened maximum daily loss calculation mode from Balance-based to Equity-trailing mode per Q2 institutional governance guidelines.",
    metadata: "version: v4.8.1 -> v4.9.0 | daily_loss_mode: 'EQUITY_TRAILING'",
  },
  {
    id: "EVT-9284",
    tenant: "Apex Wave Prop",
    action: "role.revoked",
    severity: "WARNING",
    timestamp: "May 16, 2025 · 09:30:18 UTC",
    relativeTime: "3d ago",
    target: "External Audit Specialist (derek.c@deloitte-risk.partner)",
    summary:
      "Revoked read-only compliance inspection token following conclusion of quarterly statutory MiFID II reporting audit.",
    metadata: "certificate: #REV-90142-APEX | tokensInvalidated: 3",
  },
];

function downloadJson(filename: string, obj: unknown) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function UserAuditTimelineStitchPage() {
  const { navigate } = usePlatform();
  const [search, setSearch] = React.useState("");
  const [dateRange, setDateRange] = React.useState("Date Range: Last 30 Days");
  const [tenantScope, setTenantScope] = React.useState("Tenant Scope: All (8)");
  const [actionFilter, setActionFilter] = React.useState("Action: All Actions (9)");
  const [severityFilter, setSeverityFilter] = React.useState("Severity: All Levels");
  const [includeImpersonated, setIncludeImpersonated] = React.useState(true);
  const [expandedEventIds, setExpandedEventIds] = React.useState<string[]>([]);
  const [quarantined, setQuarantined] = React.useState(false);
  const [copiedHash, setCopiedHash] = React.useState(false);

  const [impOpen, setImpOpen] = React.useState(false);
  const [activeReplayId, setActiveReplayId] = React.useState<string | null>(null);
  const [hashOpen, setHashOpen] = React.useState(false);

  const [so0, setSo0] = React.useState(false);
  const [packageFormat, setPackageFormat] = React.useState<"bundle" | "pdf" | "csv">("bundle");
  const [inclusions, setInclusions] = React.useState<boolean[]>([true, true, true, true]);
  const [regProfile, setRegProfile] = React.useState("sec");

  const [so1, setSo1] = React.useState(false);
  const [incidentEventId, setIncidentEventId] = React.useState<string | null>(null);
  const [freezeScope, setFreezeScope] = React.useState<"full" | "trading" | "readonly">("full");
  const [quarantineReason, setQuarantineReason] = React.useState("");
  const [chkPolicy, setChkPolicy] = React.useState(false);
  const [chkExposure, setChkExposure] = React.useState(false);

  useEscapeKey(impOpen, () => setImpOpen(false));
  useEscapeKey(hashOpen, () => setHashOpen(false));
  useEscapeKey(so0 && !hashOpen, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const filteredEvents = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return TIMELINE_EVENTS.filter((evt) => {
      if (!includeImpersonated && evt.impersonated) return false;
      if (tenantScope !== "Tenant Scope: All (8)" && evt.tenant !== tenantScope) return false;
      if (actionFilter === "emergency.killswitch.*" && !evt.action.startsWith("emergency.killswitch")) return false;
      if (actionFilter === "permission.granted / revoked" && !evt.action.startsWith("permission.")) return false;
      if (actionFilter === "impersonation.session.*" && !evt.action.startsWith("impersonation.")) return false;
      if (actionFilter === "risk_policy.updated" && evt.action !== "risk_policy.updated") return false;
      if (actionFilter === "role.revoked" && evt.action !== "role.revoked") return false;
      if (severityFilter === "Critical Only" && evt.severity !== "CRITICAL") return false;
      if (severityFilter === "Warning & Above" && evt.severity !== "CRITICAL" && evt.severity !== "WARNING") {
        return false;
      }
      if (severityFilter === "Audit & Compliance" && evt.severity !== "AUDIT / COMPLIANCE") return false;
      if (severityFilter === "Info" && evt.severity !== "INFO") return false;
      if (!q) return true;
      return `${evt.id} ${evt.tenant} ${evt.action} ${evt.target} ${evt.summary}`.toLowerCase().includes(q);
    });
  }, [search, tenantScope, actionFilter, severityFilter, includeImpersonated]);

  const toggleExpand = (id: string) => {
    setExpandedEventIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDownloadProof = (evt: AuditTimelineEvent) => {
    downloadJson(`${evt.id.toLowerCase()}-worm-proof.json`, {
      ...evt,
      actor: "Elena Althaus (CRO · L4)",
      merkleRoot: "0x9f4a218d84b291c4e01a89c91e0400941828812c3f80c98e1a90c1f4e91823ab",
      hsmKey: "SafeNet Luna FIPS 140-3 #SN-89410-L4",
    });
    recordAudit({
      action: `Exported event proof ${evt.id}`,
      entity: "audit",
      entityId: evt.id,
      summary: `Exported cryptographic WORM proof receipt for ${evt.action}.`,
    });
    toast({ title: "Proof exported", description: `Saved ${evt.id} JSON attestation.` });
  };

  const handleGenerateDossier = () => {
    if (packageFormat === "csv") {
      exportToCsv(
        filteredEvents,
        [
          { key: "id", header: "Event ID", value: (e) => e.id },
          { key: "tenant", header: "Tenant", value: (e) => e.tenant },
          { key: "action", header: "Action", value: (e) => e.action },
          { key: "severity", header: "Severity", value: (e) => e.severity },
          { key: "timestamp", header: "Timestamp", value: (e) => e.timestamp },
          { key: "target", header: "Target", value: (e) => e.target },
        ],
        "elena-althaus-forensic-ledger.csv",
      );
    } else {
      downloadJson(`elena-althaus-dossier-${packageFormat}.json`, {
        subject: "Elena Althaus (usr_ea_094812)",
        regulatoryProfile: regProfile,
        format: packageFormat,
        includedEvidenceCount: inclusions.filter(Boolean).length,
        events: filteredEvents,
      });
    }
    recordAudit({
      action: `Exported certified dossier (${packageFormat.toUpperCase()})`,
      entity: "audit-dossier",
      entityId: "usr_ea_094812",
      summary: `Generated ${packageFormat} dossier under ${regProfile.toUpperCase()} clock profile.`,
    });
    toast({
      title: "Certified dossier downloaded",
      description: `Exported ${filteredEvents.length} events in ${packageFormat.toUpperCase()} format.`,
    });
    setSo0(false);
  };

  const handleConfirmQuarantine = () => {
    if (!quarantineReason.trim() || !chkPolicy || !chkExposure) {
      toast({
        title: "Compliance fields incomplete",
        description: "Enter incident justification and confirm both FINRA Rule 4511 checkboxes.",
        variant: "destructive",
      });
      return;
    }
    setQuarantined(true);
    setSo1(false);
    recordAudit({
      action: "Enforced operator quarantine & session freeze",
      entity: "staff",
      entityId: "usr_ea_094812",
      summary: `Scope=${freezeScope}${incidentEventId ? ` · Trigger=${incidentEventId}` : ""} · Reason=${quarantineReason}`,
    });
    toast({
      title: "Account quarantine enforced",
      description: `Elena Althaus placed in ${freezeScope.toUpperCase()} custody and WORM tombstone anchored.`,
      variant: "destructive",
    });
  };

  const merkleHash = "0x9f4a218d84b291c4e01a89c91e0400941828812c3f80c98e1a90c1f4e91823ab";

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 py-6 space-y-8 max-w-[1720px] mx-auto w-full">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 text-xs text-on-surface-variant font-medium flex-wrap">
                <button
                  type="button"
                  onClick={() => navigate("team-members")}
                  className="hover:text-primary transition-colors flex items-center gap-1.5 font-semibold text-primary"
                >
                  <PortalIcon name="arrow_back" className="text-[16px]" />
                  Back to Platform Staff
                </button>
                <span className="opacity-40">/</span>
                <span>Platform Governance</span>
                <span className="opacity-40">/</span>
                <span>Staff Directory</span>
                <span className="opacity-40">/</span>
                <span className="text-on-surface font-semibold">Elena Althaus</span>
                <span className="opacity-40">/</span>
                <span className="text-primary font-bold">Activity Timeline</span>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase rounded-md bg-surface-container-highest text-on-surface-variant flex items-center gap-1.5 shadow-sm">
                  <PortalIcon name="lan" className="text-[13px] text-primary" />
                  Cross-Tenant Audit Scope · All 8 Prop Tenants + Platform Core
                </span>
                <span className="px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase rounded-md bg-surface-container-high text-primary flex items-center gap-1 shadow-sm">
                  <PortalIcon name="verified" className="text-[13px]" />
                  SEC Rule 17a-4 Immutable WORM Attested
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => setImpOpen(true)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-surface-container-low text-on-surface hover:bg-surface-container transition-all flex items-center gap-2 shadow-sm"
                id="openImpersonationModal"
              >
                <PortalIcon name="theater_comedy" className="text-[18px] text-tertiary" />
                <span>Impersonation Trail</span>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-tertiary-fixed text-on-tertiary-container font-bold">
                  3 Active
                </span>
              </button>
              <button
                type="button"
                onClick={() => setHashOpen(true)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-surface-container-low text-on-surface hover:bg-surface-container transition-all flex items-center gap-1.5 shadow-sm"
              >
                <PortalIcon name="fingerprint" className="text-[18px] text-primary" />
                <span>Audit Manifest (.sig)</span>
              </button>
              <button
                type="button"
                onClick={() => setSo0(true)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-surface-container-low text-on-surface hover:bg-surface-container transition-all flex items-center gap-1.5 shadow-sm"
              >
                <PortalIcon name="file_download" className="text-[18px]" />
                <span>Export Activity CSV</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIncidentEventId(null);
                  setSo1(true);
                }}
                className="px-3.5 py-2 text-xs font-bold rounded-lg bg-error-container text-destructive-foreground-container hover:bg-error/20 transition-all flex items-center gap-1.5 shadow-sm"
              >
                <PortalIcon name="warning" className="text-[18px]" />
                <span>Create Security Incident</span>
              </button>
            </div>
          </div>

          <div className="relative overflow-hidden bg-surface-container-lowest rounded-xl p-6 shadow-sm">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="flex items-start md:items-center gap-5">
                <div className="w-16 h-16 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-headline text-2xl font-bold shadow-md">
                  EA
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h1 className="text-2xl font-headline font-bold text-on-surface tracking-tight">Elena Althaus</h1>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold flex items-center gap-1 ${
                        quarantined
                          ? "bg-error-container text-destructive-foreground-container"
                          : "bg-primary-fixed text-primary-foreground-fixed-variant"
                      }`}
                    >
                      <PortalIcon name={quarantined ? "gavel" : "check_circle"} className="text-[14px]" />
                      {quarantined ? "Quarantined · Cold Custody" : "Active · Security Cleared"}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-surface-container-high text-on-surface-variant font-mono">
                      e.althaus@terradesk.internal
                    </span>
                  </div>
                  <div className="text-xs text-on-surface-variant flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-on-surface">Platform Super-Admin &amp; Risk Sentinel</span>
                    <span className="opacity-40">•</span>
                    <span>Enclave: SAFE-NET-FIPS-09</span>
                    <span className="opacity-40">•</span>
                    <span>Last Key Auth: 2m ago (Frankfurt LD4)</span>
                  </div>
                </div>
              </div>
              <div className="flex lg:flex-col items-end gap-2 shrink-0 bg-surface-container-low px-4 py-3 rounded-lg">
                <div className="flex items-center gap-2 text-xs font-bold text-primary">
                  <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                  Real-time WORM Streaming
                </div>
                <div className="text-[11px] font-mono text-on-surface-variant">
                  Hash Rate: <span className="font-bold text-on-surface">1,480 ops/s</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm flex flex-col gap-3">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-4 relative">
                <PortalIcon
                  name="search"
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]"
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full ps-9 pe-3 py-2 text-xs bg-surface-container-low rounded-lg text-on-surface placeholder:text-on-surface-variant outline-none focus:ring-1 focus:ring-primary"
                  placeholder="Search actions, reason, IP, hash, tenant..."
                  type="text"
                />
              </div>
              <div className="lg:col-span-2">
                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value)}
                  className="w-full bg-surface-container-low text-xs font-semibold text-on-surface py-2 px-3 rounded-lg outline-none"
                >
                  <option>Date Range: Last 30 Days</option>
                  <option>Last 24 Hours</option>
                  <option>Last 7 Days</option>
                  <option>Last 90 Days</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  value={tenantScope}
                  onChange={(e) => setTenantScope(e.target.value)}
                  className="w-full bg-surface-container-low text-xs font-semibold text-on-surface py-2 px-3 rounded-lg outline-none"
                >
                  <option>Tenant Scope: All (8)</option>
                  <option>Platform Core Fabric</option>
                  <option>Alpha Capital Media</option>
                  <option>Vanguard Prop Fleet</option>
                  <option>Osprey Sovereign</option>
                  <option>Apex Wave Prop</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                  className="w-full bg-surface-container-low text-xs font-semibold text-on-surface py-2 px-3 rounded-lg outline-none"
                >
                  <option>Action: All Actions (9)</option>
                  <option>emergency.killswitch.*</option>
                  <option>permission.granted / revoked</option>
                  <option>impersonation.session.*</option>
                  <option>risk_policy.updated</option>
                  <option>role.revoked</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                  className="w-full bg-surface-container-low text-xs font-semibold text-on-surface py-2 px-3 rounded-lg outline-none"
                >
                  <option>Severity: All Levels</option>
                  <option>Critical Only</option>
                  <option>Warning &amp; Above</option>
                  <option>Audit &amp; Compliance</option>
                  <option>Info</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none text-on-surface font-semibold">
                <input
                  checked={includeImpersonated}
                  onChange={(e) => setIncludeImpersonated(e.target.checked)}
                  className="w-4 h-4 rounded accent-primary cursor-pointer"
                  type="checkbox"
                />
                <span>Include Impersonated Actions</span>
              </label>
              <span className="font-mono text-[11px] text-on-surface-variant">
                Showing <strong className="text-on-surface">{filteredEvents.length}</strong> of 384 events ({dateRange})
              </span>
            </div>
          </div>

          <div className="space-y-5">
            {filteredEvents.map((evt) => {
              const expanded = expandedEventIds.includes(evt.id);
              return (
                <div key={evt.id} className="bg-surface-container-lowest rounded-xl p-6 shadow-sm space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-1 text-xs font-bold rounded-md bg-surface-container text-on-surface font-mono">
                        {evt.tenant}
                      </span>
                      <span className="px-2.5 py-1 text-xs font-mono font-bold rounded-md bg-error-container/30 text-on-surface">
                        {evt.action}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-black uppercase rounded tracking-wider ${
                          evt.severity === "CRITICAL"
                            ? "bg-error text-destructive-foreground"
                            : evt.severity === "WARNING"
                              ? "bg-tertiary-fixed text-on-tertiary-container"
                              : "bg-secondary-container text-on-secondary-container"
                        }`}
                      >
                        {evt.severity}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-on-surface-variant flex items-center gap-1.5">
                      <PortalIcon name="schedule" className="text-[14px]" />
                      <span>{evt.timestamp}</span>
                      <span className="opacity-40">•</span>
                      <span className="text-on-surface font-semibold">{evt.relativeTime}</span>
                    </div>
                  </div>
                  <div className="text-xs text-on-surface-variant">
                    <strong className="text-on-surface">Target:</strong> {evt.target}
                  </div>
                  <p className="bg-surface-container-low p-3.5 rounded-lg text-xs leading-relaxed text-on-surface">
                    {evt.summary}
                  </p>
                  {expanded && evt.metadata && (
                    <div className="p-3 rounded-lg bg-surface-container font-mono text-[11px] text-on-surface">
                      {evt.metadata}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          setIncidentEventId(evt.id);
                          setSo1(true);
                        }}
                        className="px-3 py-1.5 text-xs font-bold rounded-lg bg-tertiary-fixed text-on-tertiary-container hover:opacity-90 flex items-center gap-1.5"
                      >
                        <PortalIcon name="report_problem" className="text-[16px]" />
                        Create Incident from {evt.id}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("profile")}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface"
                      >
                        View Actor Profile
                      </button>
                      {evt.impersonated && (
                        <button
                          type="button"
                          onClick={() => setImpOpen(true)}
                          className="px-3 py-1.5 text-xs font-bold rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high flex items-center gap-1.5"
                        >
                          <PortalIcon name="visibility" className="text-[15px] text-tertiary" />
                          View Impersonation Trail
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => toggleExpand(evt.id)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-surface-container-low hover:bg-surface-container text-primary"
                      >
                        {expanded ? "Hide Payload Diff" : "View Full Envelope"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setHashOpen(true)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface font-mono"
                      >
                        Inspect WORM Seal
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadProof(evt)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-surface-container-low hover:bg-surface-container text-primary font-mono"
                      >
                        Export Proof (.json)
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm space-y-4">
            <div className="p-3.5 bg-surface-container-low rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold text-on-surface uppercase tracking-wider shrink-0">
                  Active Merkle Root Leaf:
                </span>
                <span className="text-xs font-mono text-primary font-semibold truncate" id="merkleRootHash">
                  {merkleHash}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(merkleHash).catch(() => {});
                  setCopiedHash(true);
                  toast({ title: "Merkle hash copied", description: "SHA-256 WORM root copied to clipboard." });
                  window.setTimeout(() => setCopiedHash(false), 2000);
                }}
                className="shrink-0 px-3 py-1 text-xs font-semibold rounded bg-surface-container hover:bg-surface-container-high text-on-surface flex items-center gap-1.5"
                id="copyHashBtn"
              >
                <PortalIcon name="content_copy" className="text-[15px]" />
                <span>{copiedHash ? "Copied ✓" : "Copy Hash"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {impOpen && (
        <div className="fixed inset-0 bg-on-surface/40 backdrop-blur-sm z-50 flex justify-end" id="impersonationDrawer">
          <div className="w-full max-w-xl bg-surface-container-lowest h-full shadow-2xl p-6 overflow-y-auto flex flex-col justify-between">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PortalIcon name="theater_comedy" className="text-tertiary text-[24px]" />
                  <div>
                    <h3 className="text-lg font-headline font-bold text-on-surface">Impersonation Session Ledger</h3>
                    <p className="text-xs text-on-surface-variant font-mono">
                      Actor: Elena Althaus (3 Historical Sessions)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close impersonation ledger"
                  onClick={() => setImpOpen(false)}
                  className="p-2 rounded-lg hover:bg-surface-container text-on-surface-variant"
                >
                  <PortalIcon name="close" />
                </button>
              </div>
              <div className="space-y-4">
                {[
                  {
                    id: "IMP-88219-VAN",
                    tenant: "Vanguard Prop Fleet",
                    ts: "Yesterday 18:22:04 UTC",
                    identity: "Julian Thorne (Desk Lead)",
                    note: "Ticket #SUP-9941: Audited live position fill slippage.",
                    dur: "18m 42s",
                  },
                  {
                    id: "IMP-87102-ACM",
                    tenant: "Alpha Capital Media",
                    ts: "May 12, 2025 · 14:02 UTC",
                    identity: "Sarah Jenkins (Risk Admin)",
                    note: "Quarterly risk parameter sanity inspection during deployment.",
                    dur: "34m 10s",
                  },
                  {
                    id: "IMP-85094-OSP",
                    tenant: "Osprey Sovereign",
                    ts: "Apr 29, 2025 · 08:15 UTC",
                    identity: "Michael Rossi (Lead Trader Support)",
                    note: "Assisted reconciliation of delayed payout ledger sync.",
                    dur: "11m 05s",
                  },
                ].map((sess) => (
                  <div key={sess.id} className="p-4 rounded-xl bg-surface-container-low space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-tertiary">{sess.tenant}</span>
                      <span className="font-mono text-on-surface-variant">{sess.ts}</span>
                    </div>
                    <div className="text-xs font-semibold text-on-surface">Assumed Identity: {sess.identity}</div>
                    <div className="text-xs text-muted-foreground leading-relaxed">{sess.note}</div>
                    {activeReplayId === sess.id && (
                      <div className="p-2.5 rounded-lg bg-inverse-surface text-inverse-on-surface font-mono text-[11px]">
                        Replay telemetry loaded :: Session #{sess.id} :: 1080p stream verified (SHA-256 intact).
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-2 text-[11px] font-mono text-on-surface-variant">
                      <span>Duration: {sess.dur}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveReplayId(sess.id);
                          toast({ title: "Replay initialized", description: `Loaded telemetry for ${sess.id}.` });
                        }}
                        className="text-primary font-bold hover:underline"
                      >
                        Replay Session Video
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="pt-6 border-t border-surface-container flex items-center justify-between">
              <span className="text-xs text-on-surface-variant">All impersonations require active HSM token</span>
              <button
                type="button"
                onClick={() => setImpOpen(false)}
                className="px-4 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg"
              >
                Close Ledger
              </button>
            </div>
          </div>
        </div>
      )}

      {so0 && (
        <div
          className="fixed inset-0 top-16 start-72 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-black/60 backdrop-blur-sm"
          id="dossier-modal"
        >
          <div className="relative w-full max-w-2xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 sm:p-7 text-on-surface my-auto">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed-variant shrink-0">
                <PortalIcon name="verified" className="text-[24px]" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="font-headline text-xl font-bold text-on-surface tracking-tight">
                  Export Certified Audit Dossier — Elena Althaus
                </h2>
                <p className="text-xs text-on-surface-variant mt-1">
                  Generate an immutable, cryptographically sealed regulatory audit package.
                </p>
              </div>
              <button
                aria-label="Close dossier modal"
                className="p-1 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container"
                type="button"
                onClick={() => setSo0(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { id: "bundle" as const, title: "Cryptographic Bundle", ext: ".ZIP + .SIG" },
                  { id: "pdf" as const, title: "Executive PDF Report", ext: ".PDF ONLY" },
                  { id: "csv" as const, title: "Forensic CSV Ledger", ext: ".CSV · RFC 4180" },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex flex-col p-3 rounded-xl cursor-pointer transition-all ${
                      packageFormat === opt.id
                        ? "bg-primary-fixed/40 ring-1 ring-primary"
                        : "bg-surface-container-low hover:bg-surface-container"
                    }`}
                  >
                    <input
                      checked={packageFormat === opt.id}
                      onChange={() => setPackageFormat(opt.id)}
                      className="sr-only"
                      name="package-format"
                      type="radio"
                    />
                    <span className="text-xs font-bold">{opt.title}</span>
                    <span className="text-[10px] font-mono text-primary font-bold mt-1">{opt.ext}</span>
                  </label>
                ))}
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-on-surface uppercase tracking-wider">
                    Evidence Inclusions
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const allOn = inclusions.every(Boolean);
                      setInclusions([!allOn, !allOn, !allOn, !allOn]);
                    }}
                    className="text-[11px] text-primary font-semibold hover:underline"
                  >
                    {inclusions.every(Boolean) ? "Unselect All" : "Select All (4)"}
                  </button>
                </div>
                <div className="space-y-2 bg-surface-container-low p-3 rounded-xl text-xs">
                  {[
                    "Include Full Payload State Mutation Diffs",
                    "Include Session Geolocation & IP Network Fingerprints",
                    "Include Cryptographic Proof Receipts & WORM Anchors",
                    "Include Linked Trading Account Execution Logs",
                  ].map((label, idx) => (
                    <label key={label} className="flex items-center gap-3 cursor-pointer">
                      <input
                        checked={inclusions[idx]}
                        onChange={(e) =>
                          setInclusions((prev) => prev.map((v, i) => (i === idx ? e.target.checked : v)))
                        }
                        className="w-4 h-4 accent-primary"
                        type="checkbox"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <select
                value={regProfile}
                onChange={(e) => setRegProfile(e.target.value)}
                className="w-full bg-surface-container-low text-on-surface text-xs rounded-xl px-3.5 py-2.5 font-medium"
              >
                <option value="sec">SEC Rule 17a-4 &amp; FINRA Rule 4511</option>
                <option value="mifid">MiFID II RTS 25 (EU Clock Synchronization)</option>
                <option value="finma">FINMA Circular 2018/3</option>
              </select>
            </div>

            <div className="mt-6 pt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                className="px-4 py-2.5 rounded-xl bg-surface-container text-xs font-bold"
                type="button"
                onClick={() => setSo0(false)}
              >
                Cancel
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs font-bold flex items-center gap-1.5"
                  type="button"
                  onClick={() => setHashOpen(true)}
                >
                  <PortalIcon name="fingerprint" className="text-[16px]" />
                  <span>Inspect SHA-256 Hashes</span>
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-md flex items-center gap-2"
                  type="button"
                  onClick={handleGenerateDossier}
                >
                  <PortalIcon name="download" className="text-[18px]" />
                  <span>Generate &amp; Download Dossier</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {hashOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/45" id="hash-popover">
          <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-xl max-w-lg w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-base text-on-surface">
                CloudHSM Verification Fingerprints
              </h3>
              <button
                aria-label="Close fingerprints"
                className="text-muted-foreground hover:text-on-surface"
                type="button"
                onClick={() => setHashOpen(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="bg-surface-container-low p-3 rounded-lg font-mono text-[11px] space-y-2 text-on-surface-variant">
              <div>
                <span className="text-muted-foreground">BUNDLE_SHA256:</span>
                <div className="text-on-surface break-all">
                  e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
                </div>
              </div>
              <div>
                <span className="text-muted-foreground">WORM_ROOT_MERKLE:</span>
                <div className="text-on-surface break-all">{merkleHash}</div>
              </div>
              <div>
                <span className="text-muted-foreground">SIGNING_CERT_SERIAL:</span>
                <div className="text-primary font-bold">HSM-SEC-CLOUDTRAIL-V2-00942-AFF8</div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  downloadJson("elena-althaus-audit-manifest.sig.json", {
                    signer: "HSM-SEC-CLOUDTRAIL-V2-00942-AFF8",
                    merkleRoot: merkleHash,
                    verifiedAt: new Date().toISOString(),
                  });
                  toast({ title: "Manifest downloaded", description: "Saved .sig.json verification file." });
                }}
                className="px-4 py-1.5 rounded-lg bg-surface-container text-xs font-semibold text-on-surface"
              >
                Download .sig
              </button>
              <button
                className="px-4 py-1.5 rounded-lg bg-primary text-xs font-semibold text-primary-foreground"
                type="button"
                onClick={() => setHashOpen(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 backdrop-blur-sm bg-inverse-surface/60 overflow-y-auto">
          <div
            aria-labelledby="dialog-title-quarantine"
            aria-modal="true"
            className="relative w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 sm:p-7 space-y-6"
            role="alertdialog"
          >
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-error-container text-error flex items-center justify-center flex-shrink-0">
                <PortalIcon name="gavel" className="text-[26px]" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-error-container text-destructive-foreground-container mb-1.5">
                  Destructive Operational Freeze {incidentEventId ? `· ${incidentEventId}` : ""}
                </span>
                <h2 className="font-headline text-xl font-bold text-on-surface" id="dialog-title-quarantine">
                  Quarantine &amp; Freeze Elena Althaus?
                </h2>
                <p className="text-xs text-on-surface-variant mt-1">
                  Revokes active sessions, suspends trading permissions, and places accounts in cold custody.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { id: "full" as const, title: "Full Lockout", sub: "All Systems" },
                  { id: "trading" as const, title: "Execution Freeze", sub: "Order Entry Halted" },
                  { id: "readonly" as const, title: "Observation Only", sub: "Passive Telemetry" },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex flex-col p-3 rounded-xl cursor-pointer ${
                      freezeScope === opt.id ? "bg-primary-container text-primary-foreground-container" : "bg-surface-container"
                    }`}
                  >
                    <input
                      checked={freezeScope === opt.id}
                      onChange={() => setFreezeScope(opt.id)}
                      className="sr-only"
                      name="freeze_scope"
                      type="radio"
                    />
                    <span className="text-xs font-bold">{opt.title}</span>
                    <span className="text-[10px] opacity-80 mt-0.5">{opt.sub}</span>
                  </label>
                ))}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-on-surface uppercase tracking-wider" htmlFor="quarantine-reason">
                  Justification / Incident Reference <span className="text-error">*</span>
                </label>
                <textarea
                  value={quarantineReason}
                  onChange={(e) => setQuarantineReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container text-xs text-on-surface resize-none"
                  id="quarantine-reason"
                  placeholder="Mandatory FINRA Rule 4511 compliance memo..."
                  rows={3}
                />
              </div>

              <div className="space-y-2.5">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    checked={chkPolicy}
                    onChange={(e) => setChkPolicy(e.target.checked)}
                    className="mt-0.5 accent-primary h-4 w-4"
                    type="checkbox"
                  />
                  <span className="text-xs text-on-surface-variant">
                    Confirm freeze pursuant to Firm Risk Policy Section 4.2 and notify Chief Compliance Officer.
                  </span>
                </label>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    checked={chkExposure}
                    onChange={(e) => setChkExposure(e.target.checked)}
                    className="mt-0.5 accent-primary h-4 w-4"
                    type="checkbox"
                  />
                  <span className="text-xs text-on-surface-variant">
                    Acknowledge forced cold risk containment across linked MT5/DXTrade accounts.
                  </span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-surface-container hover:bg-surface-container-high"
                type="button"
                onClick={() => setSo1(false)}
              >
                Cancel &amp; Dismiss
              </button>
              <button
                className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-error text-destructive-foreground hover:bg-error/90 flex items-center gap-2 shadow-sm"
                id="confirm-freeze-btn"
                type="button"
                onClick={handleConfirmQuarantine}
              >
                <PortalIcon name="verified_user" className="text-[18px]" />
                <span>Confirm &amp; Enforce Quarantine</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
