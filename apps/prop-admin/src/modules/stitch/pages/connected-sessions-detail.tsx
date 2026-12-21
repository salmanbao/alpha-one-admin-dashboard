"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type SessionCategory = "payouts" | "security" | "trading" | "governance";

interface TimelineEvent {
  id: string;
  time: string;
  title: string;
  badge: string;
  badgeIcon: string;
  badgeClass: string;
  dotIcon: string;
  dotClass: string;
  entityLabel: string;
  entityTargetView: string;
  detailText: string;
  sigText: string;
  category: SessionCategory;
}

const BASE_EVENTS: TimelineEvent[] = [
  {
    id: "evt-1",
    time: "14:38:12 UTC",
    title: "Approved Payout Request",
    badge: "Success · 2-Person Signed",
    badgeIcon: "verified",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed-variant",
    dotIcon: "payments",
    dotClass: "bg-primary-container text-primary-foreground-container",
    entityLabel: "#PO-94182",
    entityTargetView: "payouts-pending",
    detailText: "($24,500.00 USD to Elena Althaus)",
    sigText: "Sig: 0x9fca...33b1 · Dual-Keyed L5",
    category: "payouts",
  },
  {
    id: "evt-2",
    time: "14:15:04 UTC",
    title: "Rotated MT5 Bridge Dispatcher API Key",
    badge: "Success · Hardware Sealed",
    badgeIcon: "lock",
    badgeClass: "bg-secondary-container text-on-secondary-container",
    dotIcon: "key",
    dotClass: "bg-secondary-container text-on-secondary-container",
    entityLabel: "#TOK-FIX-44-DISPATCH",
    entityTargetView: "token-management",
    detailText: "(ECDSA P-384 / Equinix Vault)",
    sigText: "KMS ID: arn:tdk:kms:ld4:094812",
    category: "security",
  },
  {
    id: "evt-3",
    time: "13:52:40 UTC",
    title: "Rebalanced Tenant Risk Margin Threshold",
    badge: "Success",
    badgeIcon: "check",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed-variant",
    dotIcon: "tune",
    dotClass: "bg-tertiary-fixed text-on-tertiary-fixed",
    entityLabel: "Alpha Capital Media",
    entityTargetView: "risk-rule-engine",
    detailText: "(tnt_core_root_001) Updated threshold 4.5% → 4.0% drawdown limit",
    sigText: "Engine: RiskGateway-LD4-A",
    category: "trading",
  },
  {
    id: "evt-4",
    time: "13:20:18 UTC",
    title: "Dismissed False-Positive PEP Compliance Flag",
    badge: "Success · Cleared",
    badgeIcon: "done_all",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed-variant",
    dotIcon: "verified",
    dotClass: "bg-surface-container-high text-on-surface-variant",
    entityLabel: "#KYC-94182",
    entityTargetView: "kyc-record-detail",
    detailText: "(Elena Althaus) · Ref: WorldCheck One Match 0.41 (Rejected)",
    sigText: "Officer ID: mvance-L5-uk",
    category: "governance",
  },
  {
    id: "evt-5",
    time: "12:04:55 UTC",
    title: "Broadcasted Global Dashboard Layout Preset",
    badge: "Success · Enforced",
    badgeIcon: "view_quilt",
    badgeClass: "bg-surface-container-high text-on-surface",
    dotIcon: "view_quilt",
    dotClass: "bg-primary-container text-primary-foreground-container",
    entityLabel: "Default Enterprise Sovereign",
    entityTargetView: "dashboard-template-library",
    detailText: "(8 Tenants)",
    sigText: "Target: Cluster Mesh Sync",
    category: "governance",
  },
  {
    id: "evt-6",
    time: "10:45:11 UTC",
    title: "Executed Simulated Disaster Recovery Failover",
    badge: "Success · 0.42ms Latency",
    badgeIcon: "speed",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed-variant",
    dotIcon: "alt_route",
    dotClass: "bg-secondary-container text-on-secondary-container",
    entityLabel: "Node LD4 → NY4 Bridge Mesh",
    entityTargetView: "system-health",
    detailText: "Zero dropped packets across FIX order feed",
    sigText: "Test ID: #DR-SIM-20250518-01",
    category: "trading",
  },
  {
    id: "evt-7",
    time: "08:12:00 UTC",
    title: "Completed Morning Desk Sign-off",
    badge: "Success",
    badgeIcon: "check",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed-variant",
    dotIcon: "fact_check",
    dotClass: "bg-primary-container text-primary-foreground-container",
    entityLabel: "Checklist #CHK-2025-0518",
    entityTargetView: "compliance-workspace",
    detailText: "London Market Open Capital Reserve Verification",
    sigText: "Desk: LD4 Sovereign Institutional",
    category: "governance",
  },
  {
    id: "evt-8",
    time: "06:14:02 UTC",
    title: "Hardware MFA Session Established",
    badge: "Verified",
    badgeIcon: "shield",
    badgeClass: "bg-primary text-primary-foreground",
    dotIcon: "login",
    dotClass: "bg-primary-fixed text-primary-foreground-fixed-variant",
    entityLabel: "YubiKey 5C NFC (#9482104)",
    entityTargetView: "operator-security",
    detailText: "FIDO2 / WebAuthn Tier 3 Physical Presence Verified",
    sigText: "Handshake: SHA-384 / Curve25519",
    category: "security",
  },
];

const OLDER_EVENTS: TimelineEvent[] = [
  {
    id: "evt-9",
    time: "05:50:19 UTC",
    title: "Audited MT5 Bridge Feed Latency Metrics",
    badge: "Success",
    badgeIcon: "check",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed-variant",
    dotIcon: "monitoring",
    dotClass: "bg-surface-container-high text-on-surface",
    entityLabel: "Bridge-LD4-Primary",
    entityTargetView: "bridge-sync-log",
    detailText: "Mean RTT 0.39ms verified prior to European open",
    sigText: "Sig: 0x11bc...880a · Automated Check",
    category: "trading",
  },
  {
    id: "evt-10",
    time: "05:12:44 UTC",
    title: "Reviewed Pending Task Triage Queue",
    badge: "Verified",
    badgeIcon: "verified",
    badgeClass: "bg-secondary-container text-on-secondary-container",
    dotIcon: "assignment",
    dotClass: "bg-secondary-container text-on-secondary-container",
    entityLabel: "TASK-94182",
    entityTargetView: "pending-task-detail",
    detailText: "Prioritized Tier-1 Phase 2 Funded sign-offs",
    sigText: "Officer ID: mvance-L5-uk",
    category: "governance",
  },
];

const MERKLE_BLOCKS = [
  { block: "BLOCK 01", time: "06:14:02 UTC", op: "MFA_HANDSHAKE_ESTABLISHED", prev: "0x00000000000000000000", leaf: "0x7f4e9182ab30419c81b2...31ec8" },
  { block: "BLOCK 02", time: "08:12:00 UTC", op: "DESK_SIGN_OFF_VERIFIED", prev: "0x7f4e9182ab30419c81b2...31ec8", leaf: "0x4a7c5988bd7201fa49c3...201ae" },
  { block: "BLOCK 03", time: "10:45:11 UTC", op: "DISASTER_RECOVERY_SIM", prev: "0x4a7c5988bd7201fa49c3...201ae", leaf: "0x9f1a2877e810cd448201...99bb1" },
  { block: "BLOCK 04", time: "12:04:55 UTC", op: "GLOBAL_DASHBOARD_PRESET", prev: "0x9f1a2877e810cd448201...99bb1", leaf: "0x3d7b88a911a84f09d201...e304f" },
  { block: "BLOCK 05", time: "13:20:18 UTC", op: "PEP_COMPLIANCE_CLEARANCE", prev: "0x3d7b88a911a84f09d201...e304f", leaf: "0x8f2d91a38c4144be71a2...7c041" },
  { block: "BLOCK 06", time: "14:38:12 UTC", op: "PAYOUT_APPROVAL_SIGNED", prev: "0x8f2d91a38c4144be71a2...7c041", leaf: "0x8e2b419a7c02b94182f0...94182f (ROOT)" },
];

export function ConnectedSessionsDetailStitchPage() {
  const { navigate } = usePlatform();
  const [wormModalOpen, setWormModalOpen] = React.useState(false);
  const [revokeModalOpen, setRevokeModalOpen] = React.useState(false);
  const [sessionStatus, setSessionStatus] = React.useState<"Active" | "Revoked">("Active");

  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");
  const [showOlder, setShowOlder] = React.useState(false);

  const [revokeReason, setRevokeReason] = React.useState("handover");
  const [auditNote, setAuditNote] = React.useState(
    "Session revoked at conclusion of London LD4 trading desk shift handover to NY4 team.",
  );
  const [confirmChecked, setConfirmChecked] = React.useState(true);

  useEscapeKey(wormModalOpen || revokeModalOpen, () => {
    if (revokeModalOpen) setRevokeModalOpen(false);
    else if (wormModalOpen) setWormModalOpen(false);
  });

  const allEvents = React.useMemo(
    () => (showOlder ? [...BASE_EVENTS, ...OLDER_EVENTS] : BASE_EVENTS),
    [showOlder],
  );

  const filteredEvents = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEvents.filter((ev) => {
      if (categoryFilter !== "all" && ev.category !== categoryFilter) return false;
      if (q) {
        const hay = `${ev.title} ${ev.entityLabel} ${ev.detailText} ${ev.sigText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allEvents, categoryFilter, search]);

  const handleCopy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* noop */
    }
    toast({ title: `${label} copied`, description: text.slice(0, 56) + (text.length > 56 ? "..." : "") });
  };

  const handleExportAuditCsv = () => {
    exportToCsv(
      "connected-session-sess_9418a02bc8912.csv",
      filteredEvents.map((e) => ({
        SessionID: "sess_9418a02bc8912",
        TimestampUTC: e.time,
        Category: e.category,
        Action: e.title,
        Entity: e.entityLabel,
        Detail: e.detailText,
        Signature: e.sigText,
      })),
    );
  };

  const handleDownloadWormProof = () => {
    const proof = {
      sessionId: "sess_9418a02bc8912",
      operator: "Marcus Vance (L5)",
      device: "Apple Mac Pro M3 Max",
      merkleRoot: "0x8e2b419a7c02b94182f094182f",
      algorithm: "ECDSA P-384 / SHA-384",
      blocks: MERKLE_BLOCKS,
    };
    const blob = new Blob([JSON.stringify(proof, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "worm-proof-sess_9418a02bc8912.sig.json";
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "WORM Proof downloaded", description: "Cryptographic signature chain saved (.sig.json)." });
  };

  const handleConfirmRevoke = () => {
    if (!confirmChecked || !auditNote.trim()) {
      toast({
        title: "Confirmation required",
        description: "Provide an audit note and confirm session revocation before terminating.",
        variant: "destructive",
      });
      return;
    }
    setSessionStatus("Revoked");
    setRevokeModalOpen(false);
    recordAudit({
      action: "Revoked active operator session",
      entity: "operator-session",
      entityId: "sess_9418a02bc8912",
      summary: `Reason: ${revokeReason} · ${auditNote}`,
    });
    toast({
      title: "Session sess_9418a02bc8912 revoked",
      description: "JWT pushed to cluster CRL and WebSocket channels terminated.",
    });
  };

  const uaString =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.6422.142 Safari/537.36";

  return (
    <>
      <div className="flex flex-col w-full pb-16 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 py-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-variant font-medium">
            <button
              type="button"
              onClick={() => navigate("operator-security")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors cursor-pointer"
            >
              <PortalIcon name="arrow_back" className="text-[15px]" />
              <span>Back to Active Sessions</span>
            </button>
            <span className="text-muted-foreground/60">/</span>
            <button type="button" onClick={() => navigate("settings")} className="hover:text-primary transition-colors cursor-pointer">
              Platform Governance
            </button>
            <span className="text-muted-foreground/60">/</span>
            <button type="button" onClick={() => navigate("team-members")} className="hover:text-primary transition-colors cursor-pointer">
              Platform Staff
            </button>
            <span className="text-muted-foreground/60">/</span>
            <button type="button" onClick={() => navigate("profile")} className="hover:text-primary transition-colors font-semibold text-on-surface cursor-pointer">
              Marcus Vance
            </button>
            <span className="text-muted-foreground/60">/</span>
            <span>Active Sessions</span>
            <span className="text-muted-foreground/60">/</span>
            <span className="text-on-surface font-semibold">Apple Mac Pro M3 Max</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container text-[11px] font-mono text-on-surface-variant">
              <span className="text-muted-foreground font-sans font-medium uppercase tracking-wider text-[10px]">Session ID:</span>
              <span className="text-on-surface font-semibold">sess_9418a02bc8912</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container text-[11px] text-on-surface-variant">
              <PortalIcon name="lan" className="text-[14px] text-primary" />
              <span className="font-mono text-on-surface">LD4-EDGE-GATEWAY-01</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary-fixed text-[11px] text-primary-foreground-fixed-variant font-medium">
              <PortalIcon name="verified_user" className="text-[14px]" />
              <span>Dual-Custody HSM (L5)</span>
            </div>
          </div>
        </div>

        <section className="bg-surface-container-lowest rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
            <div className="flex items-start sm:items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-surface-container-low flex items-center justify-center shrink-0 shadow-inner">
                <PortalIcon name="desktop_mac" className="text-primary text-[32px]" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="font-headline font-semibold text-2xl sm:text-3xl text-on-surface tracking-tight">
                    Apple Mac Pro M3 Max
                  </h1>
                  {sessionStatus === "Active" ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-xs font-bold tracking-tight">
                      <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                      Current Active Session
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error-container text-destructive-foreground-container text-xs font-bold tracking-tight">
                      <span className="w-2 h-2 rounded-full bg-error"></span>
                      Revoked &amp; CRL Enforced
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container text-xs font-semibold">
                    <PortalIcon name="shield" className="text-[14px]" />
                    Enterprise Sovereign Tier
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-on-surface-variant">
                  <span>macOS Sonoma 14.5 (23F79)</span>
                  <span className="text-muted-foreground/60">•</span>
                  <span>
                    Operator: <strong className="text-on-surface">Marcus Vance</strong> (Principal Platform Admin · L5)
                  </span>
                  <span className="text-muted-foreground/60">•</span>
                  <span className="inline-flex items-center gap-1 text-tertiary">
                    <PortalIcon name="key" className="text-[14px]" />
                    Hardware Key Protected (YubiKey 5C NFC)
                  </span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold shadow-sm transition-all cursor-pointer"
                type="button"
                onClick={handleExportAuditCsv}
              >
                <PortalIcon name="download" className="text-[16px] text-on-surface-variant" />
                <span>Export Audit (.csv)</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold shadow-sm transition-all cursor-pointer"
                type="button"
                onClick={() => setWormModalOpen(true)}
              >
                <PortalIcon name="fingerprint" className="text-[16px] text-tertiary" />
                <span>WORM Proof (.sig)</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-error-container hover:bg-error hover:text-destructive-foreground text-destructive-foreground-container text-xs font-semibold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
                id="open-revoke-dialog"
                type="button"
                disabled={sessionStatus === "Revoked"}
                onClick={() => setRevokeModalOpen(true)}
              >
                <PortalIcon name="no_accounts" className="text-[17px]" />
                <span>{sessionStatus === "Revoked" ? "Session Revoked" : "Revoke Session Immediately"}</span>
              </button>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Session Started</span>
              <div className="w-7 h-7 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                <PortalIcon name="schedule" className="text-[16px]" />
              </div>
            </div>
            <div>
              <div className="font-headline font-semibold text-lg text-on-surface">May 18, 2025 · 06:14 UTC</div>
              <div className="flex items-center gap-1.5 mt-1 text-xs text-on-surface-variant">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <span>8 hrs 26 mins · Continuous Heartbeat</span>
              </div>
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Last Recorded Activity</span>
              <div className="w-7 h-7 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                <PortalIcon name="update" className="text-[16px]" />
              </div>
            </div>
            <div>
              <div className="font-headline font-semibold text-lg text-on-surface">Just now (14:40:19 UTC)</div>
              <div className="flex items-center gap-1.5 mt-1 text-xs text-on-surface-variant font-mono">
                <span>PTP IEEE 1588v2 drift: &lt;12µs</span>
              </div>
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Ingress IP Address</span>
              <div className="w-7 h-7 rounded-lg bg-surface-container flex items-center justify-center text-tertiary">
                <PortalIcon name="dns" className="text-[16px]" />
              </div>
            </div>
            <div>
              <div className="font-headline font-semibold text-lg text-on-surface font-mono">84.115.19.42</div>
              <div className="flex items-center gap-1.5 mt-1 text-xs text-on-surface-variant">
                <PortalIcon name="verified" className="text-[13px] text-primary" />
                <span>Equinix LD4 Dedicated Cross-Connect</span>
              </div>
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Session Mutations</span>
              <div className="w-7 h-7 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                <PortalIcon name="swap_horiz" className="text-[16px]" />
              </div>
            </div>
            <div>
              <div className="font-headline font-semibold text-lg text-on-surface">142 Actions Executed</div>
              <div className="flex items-center gap-1.5 mt-1 text-xs text-primary font-medium">
                <PortalIcon name="check_circle" className="text-[14px]" />
                <span>100% Success Rate · 0 Policy Breaches</span>
              </div>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-6 items-start">
          <section className="bg-surface-container-lowest rounded-xl p-6 sm:p-7 shadow-sm space-y-6">
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="font-headline font-semibold text-xl text-on-surface tracking-tight">Session Activity Timeline</h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Chronological immutable log of every operator query, mutation, and administrative decision executed during this session.
                  </p>
                </div>
                <span className="inline-flex self-start sm:self-auto px-2.5 py-1 rounded-full bg-surface-container text-[11px] font-semibold text-on-surface-variant">
                  Showing {filteredEvents.length} of 142 actions
                </span>
              </div>
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <div className="relative w-full sm:flex-1">
                  <PortalIcon name="search" className="absolute start-3 top-2.5 text-[17px] text-on-surface-variant" />
                  <input
                    className="w-full bg-surface-container-low ps-9 pe-3 py-2 rounded-xl text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container transition-all"
                    id="action-filter-input"
                    placeholder="Search entity ID, mutation type, or record..."
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <select
                    className="w-full sm:w-auto bg-surface-container-low px-3 py-2 rounded-xl text-xs text-on-surface focus:outline-none cursor-pointer"
                    id="action-category-select"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    <option value="all">All Categories</option>
                    <option value="payouts">Payout Approvals</option>
                    <option value="security">Auth &amp; Security</option>
                    <option value="trading">Trading Rules &amp; Risk</option>
                    <option value="governance">Tenant Governance</option>
                  </select>
                  <button
                    className="shrink-0 p-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface-variant transition-colors cursor-pointer"
                    title="Refresh Log Stream"
                    type="button"
                    onClick={() => toast({ title: "Telemetry synced", description: "Session timeline synchronized with LD4 WORM cluster." })}
                  >
                    <PortalIcon name="refresh" className="text-[17px]" />
                  </button>
                </div>
              </div>
            </div>

            <div className="relative ps-6 space-y-6 before:content-[''] before:absolute before:start-[11px] before:top-3 before:bottom-3 before:w-0.5 before:bg-surface-container-high">
              {filteredEvents.length === 0 ? (
                <div className="p-6 text-center text-xs text-on-surface-variant bg-surface-container-low rounded-xl">
                  No timeline actions match the current search or category filter.
                </div>
              ) : (
                filteredEvents.map((ev) => (
                  <div key={ev.id} className="relative flex items-start gap-4">
                    <div className={`absolute -start-[30px] top-1 w-6 h-6 rounded-full flex items-center justify-center ring-4 ring-surface-container-lowest ${ev.dotClass}`}>
                      <PortalIcon name={ev.dotIcon} className="text-[13px]" />
                    </div>
                    <div className="w-full bg-surface-container-low/70 hover:bg-surface-container-low rounded-xl p-4 transition-colors space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-on-surface">{ev.time}</span>
                          <span className="text-muted-foreground/60">•</span>
                          <span className="text-xs font-bold text-on-surface">{ev.title}</span>
                        </div>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${ev.badgeClass}`}>
                          <PortalIcon name={ev.badgeIcon} className="text-[12px]" />
                          {ev.badge}
                        </span>
                      </div>
                      <div className="text-xs text-on-surface-variant flex flex-wrap items-center gap-2">
                        <span>Entity:</span>
                        <button
                          type="button"
                          onClick={() => navigate(ev.entityTargetView)}
                          className="font-mono font-semibold text-primary hover:underline bg-surface-container px-2 py-0.5 rounded cursor-pointer"
                        >
                          {ev.entityLabel}
                        </button>
                        <span className="text-on-surface">{ev.detailText}</span>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-muted-foreground font-mono">{ev.sigText}</span>
                        <button
                          type="button"
                          onClick={() => navigate(ev.entityTargetView)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-foreground-fixed-variant cursor-pointer"
                        >
                          <span>View Record</span>
                          <PortalIcon name="north_east" className="text-[13px]" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 bg-surface-container-low/40 rounded-xl p-4">
              <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                <PortalIcon name="history" className="text-[16px] text-primary" />
                <span>Showing {filteredEvents.length} timeline events</span>
              </div>
              <button
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors cursor-pointer"
                type="button"
                onClick={() => {
                  setShowOlder((prev) => !prev);
                  toast({ title: showOlder ? "Collapsed older events" : "Loaded earlier handover logs" });
                }}
              >
                <span>{showOlder ? "Show fewer events" : "Load older session events (134 remaining)"}</span>
                <PortalIcon name={showOlder ? "expand_less" : "expand_more"} className="text-[14px]" />
              </button>
            </div>
          </section>

          <div className="space-y-6">
            <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-primary">
                    <PortalIcon name="location_on" className="text-[18px]" />
                  </div>
                  <div>
                    <h3 className="font-headline font-semibold text-base text-on-surface">Geographic &amp; Network Ingress</h3>
                    <p className="text-[11px] text-on-surface-variant">Real-time low-level routing telemetry</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[11px] font-semibold">
                  Direct Fiber
                </span>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-start justify-between py-1.5 bg-surface-container-low/50 px-3 rounded-lg">
                  <span className="text-on-surface-variant">Data Centre</span>
                  <span className="font-semibold text-on-surface text-end">Equinix LD4 · Slough, UK</span>
                </div>
                <div className="flex items-start justify-between py-1.5 bg-surface-container-low/50 px-3 rounded-lg">
                  <span className="text-on-surface-variant">ISP / Transit</span>
                  <span className="font-semibold text-on-surface text-end">AS1299 Telia / Arelion Direct</span>
                </div>
                <div className="flex items-start justify-between py-1.5 bg-surface-container-low/50 px-3 rounded-lg">
                  <span className="text-on-surface-variant">Ingress Port &amp; VLAN</span>
                  <span className="font-mono text-primary font-semibold text-end">eth0.4092 (VLAN 409)</span>
                </div>
                <div className="flex items-start justify-between py-1.5 bg-surface-container-low/50 px-3 rounded-lg">
                  <span className="text-on-surface-variant">VPN / Proxy Score</span>
                  <span className="font-semibold text-primary text-end">0.00 Risk · Clean Datacenter</span>
                </div>
              </div>
            </section>

            <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-primary">
                    <PortalIcon name="memory" className="text-[18px]" />
                  </div>
                  <div>
                    <h3 className="font-headline font-semibold text-base text-on-surface">Hardware &amp; Fingerprint</h3>
                    <p className="text-[11px] text-on-surface-variant">Cryptographic client attestation</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-semibold">
                  T2/M3 Enclave
                </span>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-start justify-between py-1.5 bg-surface-container-low/50 px-3 rounded-lg">
                  <span className="text-on-surface-variant">Device Model</span>
                  <span className="font-semibold text-on-surface text-end">Mac14,8 (16c CPU / 40c GPU)</span>
                </div>
                <div className="flex items-start justify-between py-1.5 bg-surface-container-low/50 px-3 rounded-lg">
                  <span className="text-on-surface-variant">Timezone &amp; Locale</span>
                  <span className="font-semibold text-on-surface text-end">Europe/London (BST) · en-GB</span>
                </div>
                <div className="flex items-start justify-between py-1.5 bg-surface-container-low/50 px-3 rounded-lg">
                  <span className="text-on-surface-variant">Enclave Attestation</span>
                  <span className="font-semibold text-primary text-end">Touch ID / Secure Enclave</span>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-on-surface-variant font-medium">User Agent String:</span>
                  <button
                    className="inline-flex items-center gap-1 text-primary hover:text-primary-foreground-fixed-variant font-semibold cursor-pointer"
                    id="copy-ua-btn"
                    type="button"
                    onClick={() => handleCopy("User Agent", uaString)}
                  >
                    <PortalIcon name="content_copy" className="text-[13px]" />
                    <span>Copy</span>
                  </button>
                </div>
                <div className="bg-surface-container-low p-2.5 rounded-lg font-mono text-[11px] text-on-surface-variant break-all select-all">
                  {uaString}
                </div>
              </div>
            </section>

            <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-tertiary">
                    <PortalIcon name="lock_reset" className="text-[18px]" />
                  </div>
                  <div>
                    <h3 className="font-headline font-semibold text-base text-on-surface">Cryptographic Provenance</h3>
                    <p className="text-[11px] text-on-surface-variant">SEC Rule 17a-4 compliance chain</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed text-[11px] font-semibold">
                  WORM Locked
                </span>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-on-surface-variant font-medium">Session Merkle Leaf Hash:</span>
                  <button
                    className="inline-flex items-center gap-1 text-primary hover:text-primary-foreground-fixed-variant font-semibold cursor-pointer"
                    id="copy-hash-btn"
                    type="button"
                    onClick={() => handleCopy("Merkle Root Hash", "0x8e2b419a7c02b94182f094182f")}
                  >
                    <PortalIcon name="content_copy" className="text-[13px]" />
                    <span>Copy Hash</span>
                  </button>
                </div>
                <div className="bg-surface-container-low p-2.5 rounded-lg flex items-center justify-between font-mono text-[11px] text-on-surface">
                  <span>0x8e2b419a7c02...94182f</span>
                  <PortalIcon name="verified" className="text-[15px] text-primary" />
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>

      {wormModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          id="worm-proof-modal"
          onClick={() => setWormModalOpen(false)}
        >
          <div
            className="bg-surface-container-lowest max-w-4xl w-full rounded-2xl shadow-xl border border-surface-container-high my-8 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 sm:p-7 border-b border-surface-container-high bg-surface-container-low/40 flex items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-primary-fixed text-primary-foreground-fixed-variant flex items-center justify-center shrink-0 shadow-sm">
                  <PortalIcon name="fingerprint" className="text-[26px]" />
                </div>
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-bold">
                    <PortalIcon name="verified" className="text-[12px]" />
                    SEC 17a-4 / FINRA 4511 VERIFIED
                  </span>
                  <h2 className="font-headline font-semibold text-xl sm:text-2xl text-on-surface tracking-tight">
                    Cryptographic WORM Proof &amp; Merkle Root
                  </h2>
                  <p className="text-xs text-on-surface-variant">
                    Tamper-evident verification receipt for session <span className="font-mono font-semibold text-on-surface">sess_9418a02bc8912</span>.
                  </p>
                </div>
              </div>
              <button
                className="p-2 rounded-xl text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
                title="Close modal"
                type="button"
                onClick={() => setWormModalOpen(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="p-6 sm:p-7 space-y-5 max-h-[calc(85vh-160px)] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-surface-container-low space-y-1">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">Merkle Leaf Root</span>
                  <div className="font-mono font-bold text-on-surface truncate">0x8e2b419a7c...94182f</div>
                  <button
                    type="button"
                    onClick={() => handleCopy("Merkle Root", "0x8e2b419a7c02b94182f094182f")}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary cursor-pointer"
                  >
                    <PortalIcon name="content_copy" className="text-[12px]" />
                    <span>Copy Hash</span>
                  </button>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low space-y-1">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">Signature Algorithm</span>
                  <div className="font-semibold text-on-surface">ECDSA P-384 / SHA-384</div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low space-y-1">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">Key Management Node</span>
                  <div className="font-semibold text-on-surface">LD4-CloudHSM-01</div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low space-y-1">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">Timestamp Authority</span>
                  <div className="font-semibold text-on-surface">PTP IEEE 1588v2</div>
                </div>
              </div>
              <div className="bg-inverse-surface rounded-xl p-4 font-mono text-[11px] leading-relaxed text-inverse-on-surface overflow-x-auto space-y-2">
                {MERKLE_BLOCKS.map((b) => (
                  <div key={b.block} className="p-1.5 rounded bg-inverse-on-surface/5">
                    <span className="text-inverse-primary font-bold">[{b.block}]</span>{" "}
                    <span className="text-tertiary-fixed">{b.time}</span> · {b.op} · Leaf: {b.leaf}
                  </div>
                ))}
              </div>
            </div>
            <div className="p-5 sm:px-7 border-t border-surface-container-high bg-surface-container-low/40 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors cursor-pointer"
                  type="button"
                  onClick={handleDownloadWormProof}
                >
                  <PortalIcon name="fingerprint" className="text-[16px] text-tertiary" />
                  <span>Download WORM Proof (.sig)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      "OpenSSL Verify Command",
                      "openssl dgst -sha384 -verify ld4-hsm.pub -signature worm-proof-sess_9418a02bc8912.sig.json",
                    )
                  }
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
                >
                  <PortalIcon name="terminal" className="text-[15px]" />
                  <span>Copy OpenSSL Verify CLI</span>
                </button>
              </div>
              <button
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                type="button"
                onClick={() => setWormModalOpen(false)}
              >
                Done &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}

      {revokeModalOpen && (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          id="revoke-modal"
          role="dialog"
          onClick={() => setRevokeModalOpen(false)}
        >
          <div
            className="bg-surface-container-lowest max-w-xl w-full rounded-2xl p-6 sm:p-7 shadow-xl space-y-5 border border-border/30 my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error-container text-destructive-foreground-container text-[11px] font-bold tracking-wide uppercase">
                <PortalIcon name="warning" className="text-[15px] text-error" />
                <span>SECURITY INTERVENTION · ACTIVE SESSION TERMINATION</span>
              </div>
              <h3 className="font-headline font-semibold text-2xl text-on-surface">Revoke Connected Session?</h3>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                This will immediately terminate the authenticated session token, sever active WebSocket telemetry channels, and invalidate hardware enclave bindings for this workstation.
              </p>
            </div>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-on-surface" htmlFor="revocation-reason">
                  Reason for Revocation <span className="text-error">*</span>
                </label>
                <select
                  className="w-full bg-surface-container-low px-3 py-2 rounded-xl text-xs text-on-surface border border-border/40 focus:outline-none cursor-pointer"
                  id="revocation-reason"
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                >
                  <option value="handover">Scheduled workstation handover / shift rotation</option>
                  <option value="security_concern">Suspected credential compromise or anomaly</option>
                  <option value="maintenance">Emergency workstation maintenance</option>
                  <option value="policy_audit">Routine institutional security audit</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-on-surface" htmlFor="audit-note">
                  Operator Audit Note <span className="text-error">*</span>
                </label>
                <textarea
                  className="w-full bg-surface-container-low p-3 rounded-xl text-xs text-on-surface border border-border/40 focus:outline-none resize-none"
                  id="audit-note"
                  rows={2}
                  value={auditNote}
                  onChange={(e) => setAuditNote(e.target.value)}
                />
              </div>
              <label className="flex items-start gap-2.5 pt-0.5 cursor-pointer select-none text-[11.5px] text-on-surface-variant">
                <input
                  checked={confirmChecked}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                  className="mt-0.5 rounded accent-error cursor-pointer"
                  id="confirm-checkbox"
                  type="checkbox"
                />
                <span>I confirm this termination action and understand all active telemetry pipelines on this workstation will be halted immediately.</span>
              </label>
              <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-3 border-t border-border/20">
                <button
                  className="w-full sm:w-auto px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors cursor-pointer"
                  type="button"
                  onClick={() => setRevokeModalOpen(false)}
                >
                  Cancel &amp; Keep Session Active
                </button>
                <button
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-error hover:bg-on-error-container text-destructive-foreground text-xs font-semibold shadow-sm transition-all cursor-pointer"
                  type="button"
                  onClick={handleConfirmRevoke}
                >
                  <PortalIcon name="power_settings_new" className="text-[16px]" />
                  <span>Terminate &amp; Revoke Session</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
