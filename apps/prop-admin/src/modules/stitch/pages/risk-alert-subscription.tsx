"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type ChannelType = "Webhook" | "Slack" | "Email" | "SMS";

interface AlertSubscription {
  id: string;
  name: string;
  sevBadge?: string;
  description: string;
  channel: ChannelType;
  events: string[];
  eventCategory: "Breach" | "Drawdown" | "Score" | "Trading";
  cadence: string;
  target: string;
  targetMeta: string;
  active: boolean;
  creator: string;
  creatorMeta: string;
}

interface ExclusionOverride {
  id: string;
  account: string;
  trader: string;
  note: string;
}

const INITIAL_SUBSCRIPTIONS: AlertSubscription[] = [
  {
    id: "SUB-101",
    name: "Tier-1 Critical Breach Hotline",
    sevBadge: "SEV-1",
    description: "Instant bridge kill-switch router for catastrophic trader drawdowns",
    channel: "Webhook",
    events: ["Breach Opened", "Drawdown Critical"],
    eventCategory: "Breach",
    cadence: "Real-time",
    target: "https://api.ops.terra-inst.internal/v1/bridge-killswitch",
    targetMeta: "POST • Mutual TLS Signed",
    active: true,
    creator: "Morgan Vance",
    creatorMeta: "Lead Ops • 14h ago",
  },
  {
    id: "SUB-102",
    name: "London Surveillance Desk (Slack)",
    description: "Real-time alert relay for operational desk shift duty managers",
    channel: "Slack",
    events: ["Breach Opened", "Score >15 pts", "+1 more"],
    eventCategory: "Score",
    cadence: "Real-time",
    target: "#risk-surveillance-ldn",
    targetMeta: "14 desk members • LDN",
    active: true,
    creator: "Alex Chen",
    creatorMeta: "Surveillance • 2d ago",
  },
  {
    id: "SUB-103",
    name: "Daily Executive Drawdown Digest",
    description: "Summarized portfolio drawdown metrics and account high-water mark breaches",
    channel: "Email",
    events: ["Daily Loss >80%", "Drawdown Warning"],
    eventCategory: "Drawdown",
    cadence: "07:00 UTC Daily",
    target: "C-Suite Risk Committee",
    targetMeta: "5 recipients (cro@, ops@, cfo@...)",
    active: true,
    creator: "Sarah Jenkins",
    creatorMeta: "CRO • 3w ago",
  },
  {
    id: "SUB-104",
    name: "News Trading Spike Alerts",
    description: "Telemetric ingest of high-frequency tick spikes during scheduled red-tier macro releases",
    channel: "Webhook",
    events: ["News Window Violation", "HF Tick Spike"],
    eventCategory: "Trading",
    cadence: "Real-time",
    target: "PagerDuty / Datadog Cluster",
    targetMeta: "Payload: JSONv2 • P1 Escalation",
    active: true,
    creator: "Platform Ops",
    creatorMeta: "System • 1mo ago",
  },
  {
    id: "SUB-105",
    name: "Weekend Trading Guard SMS",
    description: "Urgent SMS wake-up dispatched if unauthorized weekend holding violates server settings",
    channel: "SMS",
    events: ["Weekend Trade Detected", "Force Close"],
    eventCategory: "Trading",
    cadence: "Real-time",
    target: "3 On-Call Leads",
    targetMeta: "+44 7700 900*** (Twilio SMS Tier-1)",
    active: false,
    creator: "Morgan Vance",
    creatorMeta: "Lead Ops • Muted by Policy",
  },
  {
    id: "SUB-106",
    name: "Copy & Inverse Trading Surveillance",
    description: "Heuristic detection for prohibited synchronized mirror accounts and latency arbitrage rings",
    channel: "Slack",
    events: ["Copy Trading Detected", "Inverse Positions"],
    eventCategory: "Trading",
    cadence: "Real-time",
    target: "#algorithmic-surveillance",
    targetMeta: "8 surveillance analysts",
    active: true,
    creator: "Elena Rostova",
    creatorMeta: "Quant Surveillance • 5d ago",
  },
  {
    id: "SUB-107",
    name: "Weekly Compliance & Audit Rollup",
    description: "Complete audit trails of all opened breaches, operator overrides, and false-positive dismissals",
    channel: "Email",
    events: ["Breach Resolved", "False Positive Flagged"],
    eventCategory: "Breach",
    cadence: "Weekly (Mon 08:00 UTC)",
    target: "Regulatory Compliance Group",
    targetMeta: "compliance-audit@terra... (8 members)",
    active: true,
    creator: "Desk Lead",
    creatorMeta: "Governance • 2mo ago",
  },
];

const TRIGGER_OPTIONS = [
  "Breach Opened (Sev 1-3)",
  "Breach Resolved & Settlement",
  "Drawdown Warning (>80% limit)",
  "Drawdown Critical Auto-Kill",
  "Risk Score Surge (>15 pts)",
  "VPN / Proxy Mask Detected",
  "Copy Trading Event Flagged",
  "Weekend Holding Alert",
];

const INITIAL_OVERRIDES: ExclusionOverride[] = [
  {
    id: "OVR-1",
    account: "#MT5-882049",
    trader: "Elena Althaus",
    note: "Mute HFT clustering for approved scalping strategy until May 22",
  },
  {
    id: "OVR-2",
    account: "#DX-902144",
    trader: "Liam O'Connor",
    note: "Snooze margin warnings during FOMC window (4h remaining)",
  },
];

export function RiskAlertSubscriptionStitchPage() {
  const { navigate } = usePlatform();

  const [subscriptions, setSubscriptions] = React.useState<AlertSubscription[]>(INITIAL_SUBSCRIPTIONS);
  const [search, setSearch] = React.useState("");
  const [channelFilter, setChannelFilter] = React.useState("all");
  const [eventFilter, setEventFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [pageSize, setPageSize] = React.useState(10);
  const [page, setPage] = React.useState(1);

  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);
  const [so2, setSo2] = React.useState(false);

  // Add / Edit drawer state (so0)
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [subName, setSubName] = React.useState("London Desk Critical Drawdown & Breach Hotline");
  const [subChannel, setSubChannel] = React.useState<ChannelType>("Webhook");
  const [subTarget, setSubTarget] = React.useState(
    "https://api.ops.terra-inst.internal/v1/bridge-killswitch",
  );
  const [subMutualTls, setSubMutualTls] = React.useState(true);
  const [subTriggers, setSubTriggers] = React.useState<string[]>([
    "Breach Opened (Sev 1-3)",
    "Breach Resolved & Settlement",
    "Drawdown Warning (>80% limit)",
    "Drawdown Critical Auto-Kill",
    "VPN / Proxy Mask Detected",
  ]);
  const [subCadence, setSubCadence] = React.useState("Real-time");
  const [subRateLimit, setSubRateLimit] = React.useState(true);
  const [subMinSeverity, setSubMinSeverity] = React.useState(
    "Severity 1 (Critical) & Severity 2 (High)",
  );
  const [subFleet, setSubFleet] = React.useState("All Evaluation & Funded Accounts");
  const [subGeo, setSubGeo] = React.useState("All Jurisdictions");
  const [subArmed, setSubArmed] = React.useState(true);

  // Delete modal state (so1)
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [deleteReason, setDeleteReason] = React.useState(
    "Decommissioning legacy webhook v1 in favor of upgraded LDN-GW-02 mTLS streaming cluster.",
  );
  const [deleteAck, setDeleteAck] = React.useState(true);

  // Module ingress preferences drawer state (so2)
  const [sev1Channels, setSev1Channels] = React.useState({
    sound: true,
    push: true,
    email: true,
    sms: true,
  });
  const [sev1Sla, setSev1Sla] = React.useState("Immediate (< 30s)");
  const [sev2Channels, setSev2Channels] = React.useState({
    banner: true,
    push: true,
    email: true,
    sms: false,
  });
  const [sev3LogOnly, setSev3LogOnly] = React.useState(true);
  const [audioTone, setAudioTone] = React.useState("klaxon");
  const [audioStatusMsg, setAudioStatusMsg] = React.useState<string | null>(null);
  const [autoFreezeCascades, setAutoFreezeCascades] = React.useState(true);
  const [muteHeartbeat, setMuteHeartbeat] = React.useState(true);
  const [overrides, setOverrides] = React.useState<ExclusionOverride[]>(INITIAL_OVERRIDES);
  const [showAddOverride, setShowAddOverride] = React.useState(false);
  const [newOverrideAccount, setNewOverrideAccount] = React.useState("");
  const [newOverrideTrader, setNewOverrideTrader] = React.useState("");
  const [newOverrideNote, setNewOverrideNote] = React.useState("");
  const [webhookStatusMsg, setWebhookStatusMsg] = React.useState<string | null>(null);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(so2, () => setSo2(false));

  const filteredSubs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptions.filter((sub) => {
      if (channelFilter !== "all" && sub.channel !== channelFilter) return false;
      if (eventFilter !== "all" && sub.eventCategory !== eventFilter) return false;
      if (statusFilter === "active" && !sub.active) return false;
      if (statusFilter === "paused" && sub.active) return false;
      if (!q) return true;
      return (
        sub.name.toLowerCase().includes(q) ||
        sub.target.toLowerCase().includes(q) ||
        sub.description.toLowerCase().includes(q) ||
        sub.events.some((e) => e.toLowerCase().includes(q))
      );
    });
  }, [subscriptions, search, channelFilter, eventFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredSubs.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedSubs = filteredSubs.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const activeCount = subscriptions.filter((s) => s.active).length;
  const pausedCount = subscriptions.length - activeCount;
  const activePct = subscriptions.length
    ? Math.round((activeCount / subscriptions.length) * 100)
    : 0;
  const mutedPct = 100 - activePct;

  const deletingSub =
    subscriptions.find((s) => s.id === deletingId) ?? subscriptions[0] ?? INITIAL_SUBSCRIPTIONS[0];

  const openAddDrawer = () => {
    setEditingId(null);
    setSubName("");
    setSubChannel("Webhook");
    setSubTarget("https://api.ops.terra-inst.internal/v2/risk-hook");
    setSubTriggers(["Breach Opened (Sev 1-3)", "Drawdown Critical Auto-Kill"]);
    setSubCadence("Real-time");
    setSubArmed(true);
    setSo0(true);
  };

  const openEditDrawer = (sub: AlertSubscription) => {
    setEditingId(sub.id);
    setSubName(sub.name);
    setSubChannel(sub.channel);
    setSubTarget(sub.target);
    setSubTriggers(
      sub.events.length
        ? sub.events.map((e) => TRIGGER_OPTIONS.find((opt) => opt.includes(e)) ?? e)
        : ["Breach Opened (Sev 1-3)"],
    );
    setSubCadence(sub.cadence.includes("Hourly") ? "Hourly" : sub.cadence.includes("Daily") ? "Daily" : "Real-time");
    setSubArmed(sub.active);
    setSo0(true);
  };

  const handleToggleRow = (sub: AlertSubscription) => {
    const nextActive = !sub.active;
    setSubscriptions((prev) =>
      prev.map((s) => (s.id === sub.id ? { ...s, active: nextActive } : s)),
    );
    recordAudit({
      action: nextActive ? "Resume Alert Subscription" : "Pause Alert Subscription",
      entity: "RiskAlertSubscription",
      entityId: sub.id,
      summary: `${nextActive ? "Armed" : "Paused"} subscription "${sub.name}" (${sub.channel})`,
      module: "risk",
    });
    toast({
      title: nextActive ? "Subscription armed" : "Subscription paused",
      description: `${sub.name} is now ${nextActive ? "actively dispatching" : "muted"}.`,
    });
  };

  const handleBulkToggle = (makeActive: boolean) => {
    const targetIds = selectedIds.length > 0 ? selectedIds : filteredSubs.map((s) => s.id);
    if (targetIds.length === 0) return;
    setSubscriptions((prev) =>
      prev.map((s) => (targetIds.includes(s.id) ? { ...s, active: makeActive } : s)),
    );
    recordAudit({
      action: makeActive ? "Bulk Resume Alert Subscriptions" : "Bulk Pause Alert Subscriptions",
      entity: "RiskAlertSubscription",
      summary: `${makeActive ? "Resumed" : "Paused"} ${targetIds.length} alert subscription(s)`,
      module: "risk",
    });
    toast({
      title: makeActive ? `Resumed ${targetIds.length} route(s)` : `Paused ${targetIds.length} route(s)`,
      description: selectedIds.length
        ? "Applied to checked subscriptions."
        : "Applied to currently visible subscriptions.",
    });
  };

  const handleTestAllWebhooks = () => {
    const webhookCount = subscriptions.filter((s) => s.channel === "Webhook" && s.active).length;
    recordAudit({
      action: "Test All Risk Webhooks",
      entity: "RiskAlertSubscription",
      summary: `Executed mTLS handshake ping across ${webhookCount} active webhook subscription(s)`,
      module: "risk",
    });
    toast({
      title: `Tested ${webhookCount} active webhook route(s)`,
      description: "All mTLS endpoints returned HTTP 204 ACK (< 14ms).",
    });
  };

  const handleTestSingleDispatch = (sub: AlertSubscription) => {
    recordAudit({
      action: "Test Alert Dispatch",
      entity: "RiskAlertSubscription",
      entityId: sub.id,
      summary: `Sent test payload to ${sub.channel} target ${sub.target}`,
      module: "risk",
    });
    toast({
      title: `Test dispatch sent (${sub.channel})`,
      description: `${sub.name} -> ${sub.target} acknowledged in 9ms.`,
    });
  };

  const handleSaveSubscription = () => {
    if (!subName.trim() || !subTarget.trim()) {
      toast({
        title: "Required fields missing",
        description: "Provide both a subscription name and destination endpoint.",
        variant: "destructive",
      });
      return;
    }
    const cadenceLabel =
      subCadence === "Hourly"
        ? "Hourly Digest"
        : subCadence === "Daily"
          ? "07:00 UTC Daily"
          : "Real-time";
    const eventBadges = subTriggers.slice(0, 2).map((t) => t.split(" (")[0]);
    if (subTriggers.length > 2) {
      eventBadges.push(`+${subTriggers.length - 2} more`);
    }

    if (editingId) {
      setSubscriptions((prev) =>
        prev.map((s) =>
          s.id === editingId
            ? {
                ...s,
                name: subName.trim(),
                channel: subChannel,
                target: subTarget.trim(),
                cadence: cadenceLabel,
                events: eventBadges,
                active: subArmed,
              }
            : s,
        ),
      );
      recordAudit({
        action: "Update Alert Subscription",
        entity: "RiskAlertSubscription",
        entityId: editingId,
        summary: `Updated "${subName.trim()}" (${subChannel} -> ${subTarget.trim()})`,
        module: "risk",
      });
      toast({
        title: "Subscription updated",
        description: `${subName.trim()} saved and ${subArmed ? "armed" : "saved paused"}.`,
      });
    } else {
      const newSub: AlertSubscription = {
        id: `SUB-${110 + subscriptions.length}`,
        name: subName.trim(),
        description: `${subFleet} · ${subMinSeverity}`,
        channel: subChannel,
        events: eventBadges.length ? eventBadges : ["Breach Opened"],
        eventCategory: "Breach",
        cadence: cadenceLabel,
        target: subTarget.trim(),
        targetMeta: subMutualTls ? "POST • Mutual TLS Signed" : `${subChannel} Router`,
        active: subArmed,
        creator: "Morgan Vance",
        creatorMeta: "Lead Ops • Just now",
      };
      setSubscriptions((prev) => [newSub, ...prev]);
      recordAudit({
        action: "Create Alert Subscription",
        entity: "RiskAlertSubscription",
        entityId: newSub.id,
        summary: `Created "${newSub.name}" (${newSub.channel} -> ${newSub.target})`,
        module: "risk",
      });
      toast({
        title: "Subscription created & armed",
        description: `${newSub.name} added to live alert router.`,
      });
    }
    setSo0(false);
  };

  const handleConfirmDelete = () => {
    if (!deleteReason.trim() || !deleteAck) {
      toast({
        title: "Audit confirmation required",
        description: "Provide an audit reason and confirm impact acknowledgement.",
        variant: "destructive",
      });
      return;
    }
    if (!deletingSub) return;
    setSubscriptions((prev) => prev.filter((s) => s.id !== deletingSub.id));
    setSelectedIds((prev) => prev.filter((id) => id !== deletingSub.id));
    recordAudit({
      action: "Delete Alert Subscription",
      entity: "RiskAlertSubscription",
      entityId: deletingSub.id,
      summary: `Deleted "${deletingSub.name}". Reason: ${deleteReason.trim()}`,
      severity: "warning",
      module: "risk",
    });
    setSo1(false);
    toast({
      title: "Alert subscription deleted",
      description: `${deletingSub.name} removed and logged to SEC 17a-4 audit ledger.`,
    });
  };

  const handleExportRoster = () => {
    exportToCsv(
      filteredSubs.map((s) => ({
        id: s.id,
        name: s.name,
        channel: s.channel,
        cadence: s.cadence,
        target: s.target,
        status: s.active ? "Active" : "Paused",
        events: s.events.join(" | "),
        creator: s.creator,
      })),
      [
        { key: "id", label: "ID" },
        { key: "name", label: "Subscription" },
        { key: "channel", label: "Channel" },
        { key: "cadence", label: "Cadence" },
        { key: "target", label: "Target" },
        { key: "status", label: "Status" },
        { key: "events", label: "Events" },
        { key: "creator", label: "Owner" },
      ],
      "risk-alert-subscriptions",
    );
    toast({ title: "Roster exported", description: `Downloaded ${filteredSubs.length} subscriptions as CSV.` });
  };

  const allVisibleSelected =
    pagedSubs.length > 0 && pagedSubs.every((s) => selectedIds.includes(s.id));

  const renderChannelBadge = (channel: ChannelType) => {
    if (channel === "Webhook") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-primary-fixed text-primary-foreground-fixed shadow-xs">
          <PortalIcon name="webhook" className="text-[14px]" />
          <span>Webhook</span>
        </span>
      );
    }
    if (channel === "Slack") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#ede7f6] text-[#4a148c] shadow-xs">
          <PortalIcon name="forum" className="text-[14px]" />
          <span>Slack</span>
        </span>
      );
    }
    if (channel === "SMS") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#fff8e1] text-[#b78103] shadow-xs">
          <PortalIcon name="sms" className="text-[14px]" />
          <span>SMS</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-secondary-container text-on-secondary-container shadow-xs">
        <PortalIcon name="mail" className="text-[14px]" />
        <span>Email</span>
      </span>
    );
  };

  return (
    <>
      <div className="flex flex-col w-full space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-on-surface-variant font-medium">
            <button
              className="hover:text-primary transition-colors cursor-pointer uppercase font-medium"
              type="button"
              onClick={() => navigate("overview")}
            >
              OPERATIONS CORE
            </button>
            <span>/</span>
            <button
              className="hover:text-primary transition-colors cursor-pointer uppercase font-medium"
              type="button"
              onClick={() => setSo2(true)}
            >
              RISK SURVEILLANCE
            </button>
            <span>/</span>
            <span className="text-on-surface font-semibold tracking-wide">ALERT SUBSCRIPTIONS</span>
          </div>
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-surface-container-high text-on-surface-variant text-[11px] font-mono tracking-tight self-start sm:self-auto shadow-sm">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
            </span>
            <span className="font-bold text-on-surface">DISPATCH ENGINE</span>
            <span className="text-outline">{"//"}</span>
            <span>HIGH-VELOCITY ALERT ROUTER</span>
            <span className="text-outline">•</span>
            <span className="text-primary font-semibold">ZERO-DROP QUEUE (0.34ms)</span>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-2">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 shadow-sm">
              <PortalIcon name="notifications_active" className="text-primary text-[26px]" />
            </div>
            <div>
              <h1 className="font-headline font-bold text-2xl lg:text-3xl text-on-surface tracking-tight leading-snug">
                Risk Alert Subscriptions
              </h1>
              <p className="text-sm text-on-surface-variant mt-1 leading-relaxed max-w-2xl font-body">
                Manage breach, drawdown, and risk-score alerts — route real-time telemetry and
                digest reports across designated team channels with guaranteed delivery.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto shrink-0">
            <button
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold tracking-wide transition-all shadow-sm active:scale-95"
              id="test-webhooks-btn"
              type="button"
              onClick={handleTestAllWebhooks}
            >
              <PortalIcon name="send" className="text-[16px] text-tertiary" />
              <span>Test All Webhooks</span>
            </button>
            <div className="inline-flex rounded-xl bg-surface-container p-0.5 shadow-sm">
              <button
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg hover:bg-surface-container-high text-on-surface text-xs font-medium transition-colors"
                id="bulk-pause-btn"
                type="button"
                onClick={() => handleBulkToggle(false)}
              >
                <PortalIcon name="pause_circle" className="text-[15px] text-muted-foreground" />
                <span>Bulk Pause</span>
              </button>
              <button
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg hover:bg-surface-container-high text-on-surface text-xs font-medium transition-colors"
                id="bulk-resume-btn"
                type="button"
                onClick={() => handleBulkToggle(true)}
              >
                <PortalIcon name="play_circle" className="text-[15px] text-primary" />
                <span>Bulk Resume</span>
              </button>
            </div>
            <button
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-[#365b41] text-primary-foreground text-xs font-semibold tracking-wide transition-all shadow-md active:scale-95"
              type="button"
              onClick={openAddDrawer}
            >
              <PortalIcon name="add_alert" className="text-[17px]" />
              <span>+ Add Subscription</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-all shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-on-surface-variant text-xs font-medium">
              <span className="uppercase tracking-wider font-semibold text-[11px]">
                Total Subscriptions
              </span>
              <PortalIcon name="rss_feed" className="text-[18px] text-muted-foreground" />
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <div>
                <div className="font-headline font-bold text-2xl text-on-surface tracking-tight">
                  {subscriptions.length}{" "}
                  <span className="text-xs font-body font-normal text-on-surface-variant">
                    Subscriptions
                  </span>
                </div>
                <div className="text-xs text-on-surface-variant mt-1 font-body">
                  Across 4 routing channels
                </div>
              </div>
              <div className="text-end">
                <svg className="w-16 h-7 text-primary" fill="none" viewBox="0 0 60 20">
                  <path
                    d="M2 16 L12 14 L22 15 L32 8 L42 10 L52 4 L58 5"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                  ></path>
                  <path
                    d="M2 16 L12 14 L22 15 L32 8 L42 10 L52 4 L58 5 V 20 H 2 Z"
                    fill="currentColor"
                    fillOpacity="0.08"
                  ></path>
                </svg>
              </div>
            </div>
            <div className="mt-3 pt-3 flex items-center justify-between text-[11px] text-on-surface-variant">
              <span>
                Webhook ({subscriptions.filter((s) => s.channel === "Webhook").length}), Slack (
                {subscriptions.filter((s) => s.channel === "Slack").length}), Email (
                {subscriptions.filter((s) => s.channel === "Email").length}), SMS (
                {subscriptions.filter((s) => s.channel === "SMS").length})
              </span>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-all shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-on-surface-variant text-xs font-medium">
              <span className="uppercase tracking-wider font-semibold text-[11px]">
                Active Dispatch
              </span>
              <PortalIcon name="verified" className="text-[18px] text-primary" />
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <div>
                <div className="font-headline font-bold text-2xl text-on-surface tracking-tight">
                  {activeCount}{" "}
                  <span className="text-xs font-body text-primary font-semibold">Active</span>
                </div>
                <div className="text-xs text-on-surface-variant mt-1 font-body">
                  99.98% delivery success rate
                </div>
              </div>
              <div className="relative w-8 h-8 flex items-center justify-center">
                <svg className="w-8 h-8 -rotate-90 text-primary" viewBox="0 0 36 36">
                  <path
                    className="text-surface-container-highest"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3.5}
                  ></path>
                  <path
                    className="text-primary"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="currentColor"
                    strokeDasharray={`${activePct}, 100`}
                    strokeLinecap="round"
                    strokeWidth={3.5}
                  ></path>
                </svg>
                <span className="text-[9px] font-bold text-on-surface absolute">{activePct}%</span>
              </div>
            </div>
            <div className="mt-3 pt-3 flex items-center justify-between text-[11px] text-primary font-medium">
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>Zero dropped telemetry
                events
              </span>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-all shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-on-surface-variant text-xs font-medium">
              <span className="uppercase tracking-wider font-semibold text-[11px]">
                Paused / Muted
              </span>
              <PortalIcon name="pause_circle_outline" className="text-[18px] text-tertiary" />
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <div>
                <div className="font-headline font-bold text-2xl text-on-surface tracking-tight">
                  {pausedCount}{" "}
                  <span className="text-xs font-body text-tertiary font-semibold">Paused</span>
                </div>
                <div className="text-xs text-on-surface-variant mt-1 font-body">
                  Scheduled mute &amp; test drains
                </div>
              </div>
              <div className="text-end">
                <span className="inline-block px-2 py-1 rounded bg-secondary-container text-on-secondary-container text-[10px] font-mono font-bold">
                  {mutedPct}% Muted
                </span>
              </div>
            </div>
            <div className="mt-3 pt-3 flex items-center justify-between text-[11px] text-on-surface-variant">
              <span>{overrides.length} active suppression rule(s)</span>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-all shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-on-surface-variant text-xs font-medium">
              <span className="uppercase tracking-wider font-semibold text-[11px]">
                Notifications (24h)
              </span>
              <PortalIcon name="mark_email_read" className="text-[18px] text-muted-foreground" />
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <div>
                <div className="font-headline font-bold text-2xl text-on-surface tracking-tight">
                  3,482{" "}
                  <span className="text-xs font-body font-normal text-on-surface-variant">
                    Sent
                  </span>
                </div>
                <div className="text-xs text-on-surface-variant mt-1 font-body">
                  +14% vs yesterday · Avg 142ms
                </div>
              </div>
              <span className="inline-flex items-center text-xs font-bold text-primary">
                <PortalIcon name="arrow_upward" className="text-[14px]" />
                14.2%
              </span>
            </div>
            <div className="mt-3 pt-3 flex items-center justify-between text-[11px] text-on-surface-variant">
              <span className="font-mono">Peak: 480 msg/min @ 13:30 UTC</span>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative min-w-[240px] flex-1 max-w-sm">
              <PortalIcon
                name="search"
                className="absolute start-3 top-1/2 -translate-y-1/2 text-[17px] text-outline"
              />
              <input
                className="w-full bg-surface-container rounded-xl ps-9 pe-3 py-2 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/40 font-body transition-all"
                id="filter-search"
                placeholder="Search by subscription, recipient, webhook URL..."
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="relative">
              <select
                className="appearance-none bg-surface-container text-on-surface text-xs rounded-xl px-3 py-2 pe-8 focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer font-medium"
                id="channel-filter"
                value={channelFilter}
                onChange={(e) => {
                  setChannelFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Channels (Email, Slack, Webhook, SMS)</option>
                <option value="Webhook">Webhook</option>
                <option value="Slack">Slack</option>
                <option value="Email">Email</option>
                <option value="SMS">SMS</option>
              </select>
              <PortalIcon
                name="expand_more"
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-outline pointer-events-none"
              />
            </div>
            <div className="relative">
              <select
                className="appearance-none bg-surface-container text-on-surface text-xs rounded-xl px-3 py-2 pe-8 focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer font-medium"
                id="event-filter"
                value={eventFilter}
                onChange={(e) => {
                  setEventFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Event Types (Breaches, Drawdown, Score...)</option>
                <option value="Breach">Breach Opened / Resolved</option>
                <option value="Drawdown">Drawdown Alerts</option>
                <option value="Score">Risk Score Changes</option>
                <option value="Trading">News / Algorithmic Violations</option>
              </select>
              <PortalIcon
                name="expand_more"
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-outline pointer-events-none"
              />
            </div>
            <div className="relative">
              <select
                className="appearance-none bg-surface-container text-on-surface text-xs rounded-xl px-3 py-2 pe-8 focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer font-medium"
                id="status-filter"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Statuses (Active, Paused)</option>
                <option value="active">Active Only</option>
                <option value="paused">Paused Only</option>
              </select>
              <PortalIcon
                name="expand_more"
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-outline pointer-events-none"
              />
            </div>
            <button
              className="text-xs font-semibold text-primary hover:text-primary-fixed-variant px-2 py-1 transition-colors"
              id="clear-filters-btn"
              type="button"
              onClick={() => {
                setSearch("");
                setChannelFilter("all");
                setEventFilter("all");
                setStatusFilter("all");
                setPage(1);
              }}
            >
              Clear Filters
            </button>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 lg:pt-0">
            <span className="text-xs text-on-surface-variant font-medium">
              Displaying{" "}
              <span className="font-bold text-on-surface" id="visible-count">
                {filteredSubs.length}
              </span>{" "}
              of {subscriptions.length} subscriptions
            </span>
            <button
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors shadow-sm"
              type="button"
              onClick={handleExportRoster}
            >
              <PortalIcon name="file_download" className="text-[16px] text-muted-foreground" />
              <span>Export Roster</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-surface-container-low shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse" id="subscriptions-table">
              <thead>
                <tr className="bg-surface-container-high/60 text-on-surface-variant text-[11px] font-bold uppercase tracking-wider select-none">
                  <th className="py-3 px-4 w-10 text-center">
                    <input
                      aria-label="Select all visible subscriptions"
                      checked={allVisibleSelected}
                      className="w-4 h-4 rounded text-primary focus:ring-primary/40 cursor-pointer accent-[#4a7c59]"
                      id="select-all"
                      type="checkbox"
                      onChange={() => {
                        if (allVisibleSelected) {
                          setSelectedIds((prev) =>
                            prev.filter((id) => !pagedSubs.some((s) => s.id === id)),
                          );
                        } else {
                          setSelectedIds((prev) => [
                            ...new Set([...prev, ...pagedSubs.map((s) => s.id)]),
                          ]);
                        }
                      }}
                    />
                  </th>
                  <th className="py-3 px-4 min-w-[230px]">Subscription &amp; Scope</th>
                  <th className="py-3 px-4 min-w-[120px]">Channel</th>
                  <th className="py-3 px-4 min-w-[210px]">Event Subscriptions</th>
                  <th className="py-3 px-4 min-w-[120px]">Cadence</th>
                  <th className="py-3 px-4 min-w-[200px]">Recipients / Target</th>
                  <th className="py-3 px-4 min-w-[90px] text-center">Active</th>
                  <th className="py-3 px-4 min-w-[140px]">Creator / Timestamp</th>
                  <th className="py-3 px-4 w-28 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-highest text-xs text-on-surface font-body">
                {pagedSubs.length === 0 ? (
                  <tr>
                    <td className="py-10 text-center text-on-surface-variant" colSpan={9}>
                      No alert subscriptions match the active filters.
                    </td>
                  </tr>
                ) : (
                  pagedSubs.map((sub) => (
                    <tr
                      key={sub.id}
                      className={`hover:bg-surface-container/60 transition-colors group ${
                        sub.active ? "" : "opacity-85"
                      }`}
                    >
                      <td className="py-3.5 px-4 text-center">
                        <input
                          aria-label={`Select ${sub.name}`}
                          checked={selectedIds.includes(sub.id)}
                          className="row-checkbox w-4 h-4 rounded text-primary focus:ring-primary/40 cursor-pointer accent-[#4a7c59]"
                          type="checkbox"
                          onChange={() =>
                            setSelectedIds((prev) =>
                              prev.includes(sub.id)
                                ? prev.filter((id) => id !== sub.id)
                                : [...prev, sub.id],
                            )
                          }
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-on-surface leading-snug group-hover:text-primary transition-colors flex items-center gap-1.5">
                          <span>{sub.name}</span>
                          {sub.sevBadge && (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-mono bg-error-container text-destructive-foreground-container font-semibold">
                              {sub.sevBadge}
                            </span>
                          )}
                          {!sub.active && (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-mono bg-secondary-container text-on-secondary-container font-semibold">
                              PAUSED
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-on-surface-variant mt-0.5 leading-tight">
                          {sub.description}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">{renderChannelBadge(sub.channel)}</td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {sub.events.map((ev, i) => (
                            <span
                              key={ev}
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                i === 0 && sub.sevBadge
                                  ? "bg-error-container text-destructive-foreground-container"
                                  : "bg-surface-container-high text-on-surface"
                              }`}
                            >
                              {ev}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-mono ${
                            sub.active ? "font-semibold text-primary" : "text-on-surface-variant"
                          }`}
                        >
                          {sub.cadence === "Real-time" ? (
                            <span
                              className={`w-2 h-2 rounded-full ${
                                sub.active ? "bg-primary animate-pulse" : "bg-outline"
                              }`}
                            ></span>
                          ) : (
                            <PortalIcon name="schedule" className="text-[14px]" />
                          )}
                          <span>{sub.cadence}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-mono text-[11px] text-on-surface truncate max-w-[200px]" title={sub.target}>
                          {sub.target}
                        </div>
                        <div className="text-[10px] text-on-surface-variant font-mono">
                          {sub.targetMeta}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          aria-checked={sub.active}
                          aria-label={`Toggle ${sub.name}`}
                          className={`toggle-switch relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                            sub.active ? "bg-primary" : "bg-border"
                          }`}
                          role="switch"
                          type="button"
                          onClick={() => handleToggleRow(sub)}
                        >
                          <span
                            className={`${
                              sub.active ? "translate-x-4" : "translate-x-0.5"
                            } pointer-events-none inline-block h-4 w-4 transform rounded-full bg-surface-container-lowest shadow-sm ring-0 transition duration-200 ease-in-out mt-0.5`}
                          ></span>
                        </button>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-on-surface">{sub.creator}</div>
                        <div className="text-[11px] text-on-surface-variant font-mono">
                          {sub.creatorMeta}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-end">
                        <div className="inline-flex items-center gap-1">
                          <button
                            className="p-1 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-primary transition-colors"
                            title="Test Dispatch"
                            type="button"
                            onClick={() => handleTestSingleDispatch(sub)}
                          >
                            <PortalIcon name="play_arrow" className="text-[18px]" />
                          </button>
                          <button
                            className="p-1 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors"
                            title="Edit Configuration"
                            type="button"
                            onClick={() => openEditDrawer(sub)}
                          >
                            <PortalIcon name="tune" className="text-[18px]" />
                          </button>
                          <button
                            className="p-1 rounded-lg hover:bg-error-container text-on-surface-variant hover:text-error transition-colors"
                            title="Delete"
                            type="button"
                            onClick={() => {
                              setDeletingId(sub.id);
                              setSo1(true);
                            }}
                          >
                            <PortalIcon name="delete" className="text-[18px]" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="p-4 bg-surface-container/40 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-on-surface-variant font-medium">
            <div className="flex items-center gap-3">
              <span>
                Showing{" "}
                <strong className="text-on-surface">
                  {filteredSubs.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}
                </strong>{" "}
                to{" "}
                <strong className="text-on-surface">
                  {Math.min(currentPage * pageSize, filteredSubs.length)}
                </strong>{" "}
                of <strong className="text-on-surface">{filteredSubs.length}</strong> subscriptions
              </span>
              <span className="text-outline">•</span>
              <div className="flex items-center gap-1.5">
                <span>Show:</span>
                <select
                  className="bg-surface-container rounded-lg px-2 py-1 text-xs text-on-surface focus:outline-none"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                >
                  <option value={10}>10 per page</option>
                  <option value={25}>25 per page</option>
                  <option value={50}>50 per page</option>
                </select>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs disabled:opacity-50 transition-colors"
                disabled={currentPage <= 1}
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  className={`w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center ${
                    p === currentPage
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-surface-container text-on-surface"
                  }`}
                  type="button"
                  onClick={() => setPage(p)}
                >
                  {p}
                </button>
              ))}
              <button
                className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs disabled:opacity-50 transition-colors"
                disabled={currentPage >= totalPages}
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-low shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed">
                <PortalIcon name="hub" className="text-[18px]" />
              </div>
              <div>
                <div className="text-xs font-bold text-on-surface tracking-wide uppercase">
                  Dispatcher Connectivity Mesh
                </div>
                <div className="text-[11px] text-on-surface-variant font-mono">
                  Cluster: LDN-GATEWAY-POD-04 • Egress IP: 194.61.12.80
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                <div>
                  <div className="text-[11px] font-bold text-on-surface">Slack Webhook</div>
                  <div className="text-[10px] text-primary">Operational • 12ms</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                <div>
                  <div className="text-[11px] font-bold text-on-surface">SMTP Relay</div>
                  <div className="text-[10px] text-primary">Operational • 45ms</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                <div>
                  <div className="text-[11px] font-bold text-on-surface">Twilio SMS</div>
                  <div className="text-[10px] text-primary">Operational • 88ms</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                <div>
                  <div className="text-[11px] font-bold text-on-surface">Internal MQ Bus</div>
                  <div className="text-[10px] text-primary">Nominal • 0.4ms</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between text-[11px] text-on-surface-variant pt-2 pb-6 px-1 gap-2 font-mono">
          <div className="flex items-center gap-2">
            <PortalIcon name="verified_user" className="text-[14px] text-muted-foreground" />
            <span>
              SEC Rule 17a-4 / MiFID II RTS 25 compliant immutable audit trace enabled for all event
              routes.
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span>Active Session Nonce: #9182A-TERRA</span>
            <span>•</span>
            <span className="text-primary font-bold">Encrypted via TLS 1.3 ChaCha20</span>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px] transition-opacity"
          id="add-subscription-drawer-wrapper"
        >
          <div className="relative w-full max-w-[620px] h-full bg-[#faf6f0] border-s border-border shadow-2xl flex flex-col overflow-hidden">
            <div className="px-6 py-5 border-b border-border/60 bg-surface-container-low flex flex-col gap-1.5 shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                    {"Surveillance Routing // Notification Subscription"}
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-surface-container-highest text-on-surface-variant font-bold">
                    {editingId ?? "#SUB-CONFIG-NEW"}
                  </span>
                </div>
                <button
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container-highest transition-colors cursor-pointer"
                  title="Close Drawer"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div>
                <h2 className="font-headline font-bold text-2xl text-on-surface tracking-tight leading-snug">
                  {editingId ? "Edit Alert Subscription" : "Add Alert Subscription"}
                </h2>
                <p className="text-xs text-on-surface-variant mt-1 leading-relaxed font-body">
                  Configure notification routing, automated triggers, recipient channels, and
                  delivery cadence for institutional risk telemetry.
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface">
                    Subscription Name &amp; Scope <span className="text-error">*</span>
                  </label>
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-mono font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                    <span>PRODUCTION ROUTER (LDN-GW-01)</span>
                  </div>
                </div>
                <input
                  className="w-full bg-surface-container rounded-xl px-3.5 py-2.5 text-xs text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                  placeholder="e.g. Asia Desk Critical Drawdown Alert"
                  type="text"
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                />
              </div>

              <div className="space-y-3">
                <label className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                  Channel Selector
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: "Webhook", label: "Webhook", icon: "webhook", sub: "Low Latency (<15ms)" },
                      { id: "Slack", label: "Slack Channel", icon: "forum", sub: "#channel broadcast" },
                      { id: "Email", label: "Email Digest", icon: "mail", sub: "HTML table reports" },
                      { id: "SMS", label: "SMS (Twilio)", icon: "sms", sub: "Emergency on-call" },
                    ] as const
                  ).map((ch) => {
                    const selected = subChannel === ch.id;
                    return (
                      <button
                        key={ch.id}
                        className={`p-3 rounded-xl text-left cursor-pointer flex flex-col justify-between transition-all ${
                          selected
                            ? "border-2 border-primary bg-primary-fixed/20"
                            : "border border-border bg-surface-container-low hover:bg-surface-container"
                        }`}
                        type="button"
                        onClick={() => setSubChannel(ch.id)}
                      >
                        <div className="flex items-center justify-between w-full">
                          <div className="flex items-center gap-2">
                            <PortalIcon name={ch.icon} className="text-primary text-[18px]" />
                            <span className="text-xs font-bold text-on-surface">{ch.label}</span>
                          </div>
                          {selected ? (
                            <PortalIcon name="check_circle" className="text-primary text-[16px]" />
                          ) : (
                            <span className="w-4 h-4 rounded-full border border-border"></span>
                          )}
                        </div>
                        <div className="mt-2">
                          <span className="text-[10px] text-on-surface-variant font-mono">
                            {ch.sub}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="p-3.5 rounded-xl bg-surface-container space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-on-surface uppercase tracking-wide">
                        Target {subChannel} Endpoint / Recipient <span className="text-error">*</span>
                      </label>
                      <button
                        className="inline-flex items-center gap-1 text-[11px] text-primary hover:text-primary-fixed-variant font-bold"
                        type="button"
                        onClick={() =>
                          toast({
                            title: `${subChannel} endpoint verified`,
                            description: `${subTarget || "Endpoint"} responded in 11ms.`,
                          })
                        }
                      >
                        <PortalIcon name="bolt" className="text-[13px]" />
                        <span>Test Endpoint</span>
                      </button>
                    </div>
                    <input
                      className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                      type="text"
                      value={subTarget}
                      onChange={(e) => setSubTarget(e.target.value)}
                    />
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-border/40">
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-on-surface">
                        Mutual TLS / Payload HMAC-SHA256
                      </span>
                      <span className="text-[10px] text-on-surface-variant">
                        Signs telemetry payloads with HSM key cluster
                      </span>
                    </div>
                    <button
                      aria-checked={subMutualTls}
                      className={`toggle-switch relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none ${
                        subMutualTls ? "bg-primary" : "bg-border"
                      }`}
                      role="switch"
                      type="button"
                      onClick={() => setSubMutualTls((v) => !v)}
                    >
                      <span
                        className={`${
                          subMutualTls ? "translate-x-4" : "translate-x-0.5"
                        } inline-block h-4 w-4 transform rounded-full bg-surface-container-lowest shadow-sm mt-0.5 transition-transform`}
                      ></span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                    Event Triggers
                  </label>
                  <span className="text-[11px] text-on-surface-variant">
                    {subTriggers.length} selected
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {TRIGGER_OPTIONS.map((opt) => {
                    const checked = subTriggers.includes(opt);
                    return (
                      <label
                        key={opt}
                        className="flex items-center gap-2 p-2 rounded-lg bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors"
                      >
                        <input
                          checked={checked}
                          className="w-4 h-4 rounded text-primary focus:ring-primary/40 cursor-pointer accent-[#4a7c59]"
                          type="checkbox"
                          onChange={() =>
                            setSubTriggers((prev) =>
                              prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt],
                            )
                          }
                        />
                        <span className="font-medium text-on-surface leading-tight">{opt}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <label className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                  Cadence &amp; Throttling
                </label>
                <div className="space-y-2">
                  {[
                    {
                      id: "Real-time",
                      title: "Real-time (Instant streaming)",
                      desc: "Dispatched in <2ms via internal high-velocity message queue",
                    },
                    {
                      id: "Hourly",
                      title: "Hourly Aggregated Digest",
                      desc: "Groups all events within a rolling 60-minute window",
                    },
                    {
                      id: "Daily",
                      title: "Daily Morning Rollup (07:00 UTC)",
                      desc: "Executive shift transition and risk oversight bundle",
                    },
                  ].map((cad) => (
                    <label
                      key={cad.id}
                      className={`flex items-start gap-3 p-3 rounded-xl cursor-pointer transition-colors ${
                        subCadence === cad.id
                          ? "border-2 border-primary bg-primary-fixed/20"
                          : "border border-border bg-surface-container-low hover:bg-surface-container"
                      }`}
                    >
                      <input
                        checked={subCadence === cad.id}
                        className="mt-0.5 accent-[#4a7c59]"
                        name="cadence"
                        type="radio"
                        onChange={() => setSubCadence(cad.id)}
                      />
                      <div>
                        <div className="text-xs font-bold text-on-surface">{cad.title}</div>
                        <div className="text-[11px] text-on-surface-variant mt-0.5">{cad.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>

                <div className="p-3 rounded-xl bg-surface-container flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-on-surface">
                      Rate limit duplicate alerts
                    </span>
                    <span className="text-[10px] text-on-surface-variant">
                      Max 1 alert per account every 5 minutes
                    </span>
                  </div>
                  <button
                    aria-checked={subRateLimit}
                    className={`toggle-switch relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none ${
                      subRateLimit ? "bg-primary" : "bg-border"
                    }`}
                    role="switch"
                    type="button"
                    onClick={() => setSubRateLimit((v) => !v)}
                  >
                    <span
                      className={`${
                        subRateLimit ? "translate-x-4" : "translate-x-0.5"
                      } inline-block h-4 w-4 transform rounded-full bg-surface-container-lowest shadow-sm mt-0.5 transition-transform`}
                    ></span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                    Filtering Criteria
                  </label>
                  <span className="text-[10px] font-mono font-semibold text-primary">
                    3 FILTERS ACTIVE
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 p-3 rounded-xl bg-surface-container-low border border-border/60">
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-on-surface-variant">
                      Minimum Severity Level
                    </span>
                    <select
                      className="w-full bg-surface-container text-xs rounded-lg px-3 py-2 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                      value={subMinSeverity}
                      onChange={(e) => setSubMinSeverity(e.target.value)}
                    >
                      <option>Severity 1 (Critical) &amp; Severity 2 (High)</option>
                      <option>Severity 1 (Critical) Only</option>
                      <option>All Severities (Sev 1, 2, 3)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-on-surface-variant">
                      Target Fleet Filter
                    </span>
                    <select
                      className="w-full bg-surface-container text-xs rounded-lg px-3 py-2 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                      value={subFleet}
                      onChange={(e) => setSubFleet(e.target.value)}
                    >
                      <option>All Evaluation &amp; Funded Accounts</option>
                      <option>Funded Accounts Only (Production)</option>
                      <option>Challenge Phase 1 &amp; Phase 2 Only</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-on-surface-variant">
                      Geo / Country Filter
                    </span>
                    <select
                      className="w-full bg-surface-container text-xs rounded-lg px-3 py-2 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                      value={subGeo}
                      onChange={(e) => setSubGeo(e.target.value)}
                    >
                      <option>All Jurisdictions</option>
                      <option>Restricted &amp; Monitored Jurisdictions Only</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-surface-container space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-on-surface">
                        Subscription Active &amp; Armed
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-primary text-primary-foreground uppercase">
                        {subArmed ? "Armed" : "Paused"}
                      </span>
                    </div>
                    <span className="text-[10px] text-on-surface-variant mt-0.5">
                      Live dispatch upon saving configuration
                    </span>
                  </div>
                  <button
                    aria-checked={subArmed}
                    className={`toggle-switch relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none ${
                      subArmed ? "bg-primary" : "bg-border"
                    }`}
                    role="switch"
                    type="button"
                    onClick={() => setSubArmed((v) => !v)}
                  >
                    <span
                      className={`${
                        subArmed ? "translate-x-4" : "translate-x-0.5"
                      } inline-block h-4 w-4 transform rounded-full bg-surface-container-lowest shadow-sm mt-0.5 transition-transform`}
                    ></span>
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t border-border/60 bg-surface-container-low px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              <div className="text-[11px] font-mono text-on-surface-variant font-semibold self-start sm:self-auto">
                OPERATOR: MORGAN VANCE · HSM VERIFIED
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  className="px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs transition-colors"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  Cancel
                </button>
                <button
                  className="px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs transition-colors flex items-center gap-1.5"
                  type="button"
                  onClick={() =>
                    toast({
                      title: "Test alert dispatched",
                      description: `Dry-run payload sent to ${subTarget || "endpoint"}.`,
                    })
                  }
                >
                  <PortalIcon name="play_arrow" className="text-[15px] text-primary" />
                  <span>Test Dispatch</span>
                </button>
                <button
                  className="px-4 py-2 rounded-xl bg-primary hover:bg-[#365b41] text-primary-foreground font-semibold text-xs tracking-wide transition-all shadow-sm active:scale-95 flex items-center gap-1.5"
                  type="button"
                  onClick={handleSaveSubscription}
                >
                  <PortalIcon name="save" className="text-[16px]" />
                  <span>Save &amp; Arm Subscription</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && deletingSub && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-[2px]"
          id="delete-subscription-modal"
        >
          <div className="w-full max-w-[540px] rounded-2xl bg-white border border-stone-200 shadow-2xl overflow-hidden">
            <div className="p-6 pb-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="p-3 rounded-xl bg-red-50 text-red-600 border border-red-200/60 inline-flex items-center justify-center shrink-0">
                    <PortalIcon name="delete_forever" className="text-[24px]" />
                  </div>
                  <div>
                    <div className="font-mono text-[11px] text-stone-500 uppercase tracking-wider font-semibold">
                      {"SURVEILLANCE ROUTING // IRREVERSIBLE DISPATCH DELETION"}
                    </div>
                    <h2 className="font-semibold text-xl text-stone-950 font-['Nunito_Sans'] mt-0.5">
                      Delete Alert Subscription?
                    </h2>
                  </div>
                </div>
                <span className="font-mono text-[10px] bg-stone-100 text-stone-600 px-2 py-0.5 rounded border border-stone-200 shrink-0 font-medium">
                  #{deletingSub.id}
                </span>
              </div>
              <p className="text-sm text-stone-600 mt-3 leading-relaxed">
                Are you sure you want to delete{" "}
                <strong className="text-stone-900 font-semibold">
                  &quot;{deletingSub.name}&quot;
                </strong>
                ? Target recipients and automated dispatch hooks will cease receiving telemetry.
              </p>
              <div className="mt-4 bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-stone-200/70">
                  <div className="flex items-center gap-1.5 font-semibold text-stone-900">
                    <span>{deletingSub.name}</span>
                  </div>
                  <span className="font-mono text-stone-500 text-[11px]">
                    {deletingSub.active ? "Active" : "Paused"} ({deletingSub.channel})
                  </span>
                </div>
                <div className="font-mono text-[11px] text-stone-700 break-all flex items-start gap-1.5">
                  <PortalIcon name="webhook" className="text-[14px] text-stone-500 mt-0.5 shrink-0" />
                  <span>{deletingSub.target}</span>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-stone-700" htmlFor="delete-audit-reason">
                    Audit Reason &amp; Justification <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    className="w-full text-xs text-stone-800 bg-stone-50 border border-stone-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 leading-relaxed font-body transition-colors"
                    id="delete-audit-reason"
                    rows={2}
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                  />
                </div>
                <label className="flex items-start gap-2.5 cursor-pointer pt-0.5 select-none">
                  <input
                    checked={deleteAck}
                    className="mt-0.5 w-4 h-4 rounded text-red-600 accent-red-600 focus:ring-red-500/30 cursor-pointer"
                    type="checkbox"
                    onChange={(e) => setDeleteAck(e.target.checked)}
                  />
                  <span className="text-xs text-stone-600 leading-snug">
                    I understand this halts critical breach routing and cannot be undone without
                    re-registering the channel.
                  </span>
                </label>
              </div>
            </div>
            <div className="bg-stone-50 border-t border-stone-200 px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="font-mono text-[10px] text-stone-500 tracking-tight flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                <span>OPERATOR: MORGAN VANCE · HSM: VERIFIED (ED25519)</span>
              </div>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  className="border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 px-3.5 py-2 rounded-lg font-medium text-xs transition-colors shadow-xs"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  Cancel
                </button>
                <button
                  className="bg-red-600 hover:bg-red-700 text-white font-medium px-4 py-2 rounded-lg text-xs shadow-sm flex items-center gap-1.5 transition-colors active:scale-95"
                  type="button"
                  onClick={handleConfirmDelete}
                >
                  <PortalIcon name="delete" className="text-[16px]" />
                  <span>Confirm &amp; Delete Subscription</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so2 && (
        <>
          <div className="fixed inset-0 bg-[#2e3230]/60 backdrop-blur-sm z-50 transition-opacity duration-300" />
          <aside
            className="fixed top-0 end-0 h-screen w-full max-w-[560px] bg-surface-container-lowest z-50 flex flex-col justify-between shadow-2xl"
            id="slideover-drawer"
          >
            <header className="shrink-0 px-7 pt-6 pb-5 bg-surface-container-lowest shadow-sm relative">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <span className="text-[10px] font-bold tracking-widest uppercase text-muted-foreground">
                      Module Configuration
                    </span>
                    <span className="text-muted-foreground/60">/</span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary-fixed text-primary-foreground-fixed-variant">
                      <PortalIcon name="shield_with_heart" className="text-[13px]" />
                      Risk &amp; Surveillance
                    </span>
                  </div>
                  <h2 className="text-2xl font-headline font-bold text-on-surface tracking-tight">
                    Risk Notification &amp; Ingress Rules
                  </h2>
                  <p className="text-xs text-on-surface-variant leading-relaxed mt-1 pe-6">
                    Configure real-time event tripwires, delivery channels, escalation thresholds,
                    and suppression rules for the Risk &amp; Surveillance kernel.
                  </p>
                </div>
                <button
                  aria-label="Close configuration panel"
                  className="p-2 -me-1.5 -mt-1 rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                  type="button"
                  onClick={() => setSo2(false)}
                >
                  <PortalIcon name="close" className="text-xl" />
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-7 py-6 space-y-8 bg-surface-container-lowest">
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-surface-container-high flex items-center justify-center text-on-surface text-xs font-bold font-mono">
                      01
                    </span>
                    <h3 className="text-sm font-bold text-on-surface tracking-tight uppercase">
                      Event Severity &amp; Ingress Routing
                    </h3>
                  </div>
                  <span className="text-[11px] text-muted-foreground font-medium">Multi-Channel Matrix</span>
                </div>

                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-surface-container-low space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-error shadow-sm"></span>
                        <span className="text-sm font-bold text-on-surface">Critical Breaches</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-error-container text-destructive-foreground-container">
                          SEV-1
                        </span>
                      </div>
                      <span className="text-xs text-on-surface-variant font-mono">{sev1Sla}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {(
                        [
                          ["sound", "In-App Sound"],
                          ["push", "Desktop Push"],
                          ["email", "Email Ops Desk"],
                          ["sms", "SMS Pager"],
                        ] as const
                      ).map(([k, label]) => (
                        <label
                          key={k}
                          className="flex items-center justify-between p-2 rounded-lg bg-surface-container cursor-pointer"
                        >
                          <span className="font-medium text-on-surface">{label}</span>
                          <input
                            checked={sev1Channels[k]}
                            className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                            type="checkbox"
                            onChange={(e) =>
                              setSev1Channels((prev) => ({ ...prev, [k]: e.target.checked }))
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-surface-container-high/60 flex items-center justify-between text-xs">
                      <span className="text-on-surface-variant font-medium">
                        Escalation SLA Horizon:
                      </span>
                      <select
                        className="bg-surface-container px-2.5 py-1 rounded-lg text-xs font-semibold text-on-surface cursor-pointer"
                        value={sev1Sla}
                        onChange={(e) => setSev1Sla(e.target.value)}
                      >
                        <option>Immediate (&lt; 30s)</option>
                        <option>Tier 1 Escalation (&lt; 60s)</option>
                        <option>Floor Supervisor Ping (&lt; 2m)</option>
                      </select>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-surface-container-low space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-tertiary shadow-sm"></span>
                        <span className="text-sm font-bold text-on-surface">
                          High Priority Alerts
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-secondary-container text-on-secondary-container">
                          SEV-2
                        </span>
                      </div>
                      <span className="text-xs text-on-surface-variant font-mono">Within 2m</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {(
                        [
                          ["banner", "In-App Banner"],
                          ["push", "Desktop Push"],
                          ["email", "Email Group"],
                          ["sms", "SMS Pager"],
                        ] as const
                      ).map(([k, label]) => (
                        <label
                          key={k}
                          className="flex items-center justify-between p-2 rounded-lg bg-surface-container cursor-pointer"
                        >
                          <span className="font-medium text-on-surface">{label}</span>
                          <input
                            checked={sev2Channels[k]}
                            className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                            type="checkbox"
                            onChange={(e) =>
                              setSev2Channels((prev) => ({ ...prev, [k]: e.target.checked }))
                            }
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-surface-container-low space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-on-surface">
                        Informational / Routine (SEV-3)
                      </span>
                      <label className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          checked={sev3LogOnly}
                          className="w-4 h-4 accent-primary"
                          type="checkbox"
                          onChange={(e) => setSev3LogOnly(e.target.checked)}
                        />
                        <span>In-App Log Only</span>
                      </label>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-surface-container-high flex items-center justify-center text-on-surface text-xs font-bold font-mono">
                      02
                    </span>
                    <h3 className="text-sm font-bold text-on-surface tracking-tight uppercase">
                      Audio &amp; Dispatch Safeguards
                    </h3>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-surface-container-low space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1.5">
                      High-Priority Siren Tone
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        className="flex-1 bg-surface-container-lowest px-3 py-2 rounded-xl text-xs font-medium text-on-surface border-0 focus:ring-2 focus:ring-primary/20 shadow-sm cursor-pointer"
                        value={audioTone}
                        onChange={(e) => setAudioTone(e.target.value)}
                      >
                        <option value="klaxon">Institutional Klaxon Alpha (High Urgency)</option>
                        <option value="chime">Subtle Chime (Low Ingress Friction)</option>
                        <option value="sonar">Sonar Ping (Subharmonic Strobe)</option>
                      </select>
                      <button
                        className="px-3 py-2 rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 shadow-sm"
                        type="button"
                        onClick={() =>
                          setAudioStatusMsg(
                            `${audioTone.toUpperCase()} synthesized at 840Hz (0.8s blast). Output confirmed.`,
                          )
                        }
                      >
                        <PortalIcon name="volume_up" className="text-[16px] text-primary" />
                        <span>Test Audio</span>
                      </button>
                    </div>
                    {audioStatusMsg && (
                      <div className="text-[11px] text-primary mt-1.5 flex items-center gap-1">
                        <PortalIcon name="graphic_eq" className="text-[13px]" />
                        <span>{audioStatusMsg}</span>
                      </div>
                    )}
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-container flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-on-surface">
                          Auto-Freeze Ingress on Cascades
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-primary text-primary-foreground uppercase">
                          Hard Guard
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant leading-relaxed">
                        Automatically halts new order routing if &gt;3 prop accounts breach within
                        60s.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                      <input
                        checked={autoFreezeCascades}
                        className="sr-only peer"
                        type="checkbox"
                        onChange={(e) => setAutoFreezeCascades(e.target.checked)}
                      />
                      <div className="w-11 h-6 bg-surface-dim rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-surface-container-lowest after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-surface-container-high flex items-center justify-center text-on-surface text-xs font-bold font-mono">
                      03
                    </span>
                    <h3 className="text-sm font-bold text-on-surface tracking-tight uppercase">
                      Noise Suppression &amp; Overrides
                    </h3>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-surface-container-low space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-on-surface">
                        Mute Repetitive Heartbeat Alerts
                      </div>
                      <p className="text-xs text-on-surface-variant">
                        Suppresses duplicate event bursts exceeding 5 events in 10s.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        checked={muteHeartbeat}
                        className="sr-only peer"
                        type="checkbox"
                        onChange={(e) => setMuteHeartbeat(e.target.checked)}
                      />
                      <div className="w-11 h-6 bg-surface-dim rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-surface-container-lowest after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>

                  <div className="pt-3 border-t border-surface-container-high/60 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-on-surface">
                        Active Operator Overrides ({overrides.length})
                      </span>
                      <span className="text-[11px] font-mono text-tertiary font-semibold">
                        Tier 4 Clearance
                      </span>
                    </div>
                    {overrides.map((ov) => (
                      <div
                        key={ov.id}
                        className="p-3 rounded-xl bg-surface-container-lowest shadow-sm flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-primary-fixed text-primary-foreground-fixed-variant">
                              {ov.account}
                            </span>
                            <span className="text-xs font-semibold text-on-surface truncate">
                              {ov.trader}
                            </span>
                          </div>
                          <p className="text-xs text-on-surface-variant leading-snug">{ov.note}</p>
                        </div>
                        <button
                          className="p-1 rounded-lg text-on-surface-variant hover:text-error hover:bg-error-container transition-colors shrink-0"
                          title="Revoke exception"
                          type="button"
                          onClick={() => {
                            setOverrides((prev) => prev.filter((item) => item.id !== ov.id));
                            toast({
                              title: "Exclusion rule revoked",
                              description: `${ov.account} (${ov.trader}) returned to standard monitoring.`,
                            });
                          }}
                        >
                          <PortalIcon name="close" className="text-[16px]" />
                        </button>
                      </div>
                    ))}

                    {showAddOverride ? (
                      <div className="p-3 rounded-xl bg-surface-container space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            className="px-2.5 py-1.5 rounded-lg bg-surface-container-lowest text-xs outline-none"
                            placeholder="Account (e.g. #MT5-991200)"
                            type="text"
                            value={newOverrideAccount}
                            onChange={(e) => setNewOverrideAccount(e.target.value)}
                          />
                          <input
                            className="px-2.5 py-1.5 rounded-lg bg-surface-container-lowest text-xs outline-none"
                            placeholder="Trader Name"
                            type="text"
                            value={newOverrideTrader}
                            onChange={(e) => setNewOverrideTrader(e.target.value)}
                          />
                        </div>
                        <input
                          className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-lowest text-xs outline-none"
                          placeholder="Suppression scope & expiry window..."
                          type="text"
                          value={newOverrideNote}
                          onChange={(e) => setNewOverrideNote(e.target.value)}
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            className="px-3 py-1 rounded-lg text-xs text-muted-foreground"
                            type="button"
                            onClick={() => setShowAddOverride(false)}
                          >
                            Cancel
                          </button>
                          <button
                            className="px-3 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                            type="button"
                            onClick={() => {
                              if (!newOverrideAccount.trim() || !newOverrideNote.trim()) return;
                              setOverrides((prev) => [
                                ...prev,
                                {
                                  id: `OVR-${Date.now()}`,
                                  account: newOverrideAccount.trim(),
                                  trader: newOverrideTrader.trim() || "Desk Approved",
                                  note: newOverrideNote.trim(),
                                },
                              ]);
                              setNewOverrideAccount("");
                              setNewOverrideTrader("");
                              setNewOverrideNote("");
                              setShowAddOverride(false);
                            }}
                          >
                            Add Rule
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        className="w-full py-2.5 rounded-xl border border-dashed border-border hover:bg-surface-container text-xs font-semibold text-primary flex items-center justify-center gap-1.5 transition-colors mt-2"
                        type="button"
                        onClick={() => setShowAddOverride(true)}
                      >
                        <PortalIcon name="add_circle" className="text-[16px]" />
                        Add Temporary Exclusion Rule
                      </button>
                    )}
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-surface-container-high flex items-center justify-center text-on-surface text-xs font-bold font-mono">
                      04
                    </span>
                    <h3 className="text-sm font-bold text-on-surface tracking-tight uppercase">
                      SIEM &amp; Webhook Pipeline
                    </h3>
                  </div>
                  <span className="text-[11px] text-primary font-mono font-semibold">
                    TLS 1.3 Strict
                  </span>
                </div>
                <div className="p-4 rounded-xl bg-surface-container-low space-y-3.5">
                  <div className="p-2.5 rounded-xl bg-surface-container-lowest shadow-sm flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-on-surface truncate">
                      https://siem-ingress.terradesk.internal/v2/hooks/risk-surveillance
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-primary-fixed text-primary-foreground-fixed-variant shrink-0">
                      200 OK (0.34ms)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      className="px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-2 transition-colors shadow-sm"
                      type="button"
                      onClick={() => setWebhookStatusMsg("Handshake ACK 204 received (0.41ms).")}
                    >
                      <PortalIcon name="send" className="text-[16px] text-primary" />
                      <span>Test Webhook Ping</span>
                    </button>
                    {webhookStatusMsg && (
                      <span className="text-xs text-primary font-medium flex items-center gap-1">
                        <PortalIcon name="check" className="text-[15px]" />
                        {webhookStatusMsg}
                      </span>
                    )}
                  </div>
                </div>
              </section>
            </div>

            <footer className="shrink-0 bg-surface-container-low px-7 py-4 flex items-center justify-between shadow-[0_-4px_20px_rgba(46,50,48,0.04)]">
              <button
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors flex items-center gap-1.5"
                type="button"
                onClick={() => {
                  setSev1Channels({ sound: true, push: true, email: true, sms: true });
                  setSev2Channels({ banner: true, push: true, email: true, sms: false });
                  setAutoFreezeCascades(true);
                  setMuteHeartbeat(true);
                  setOverrides(INITIAL_OVERRIDES);
                  toast({ title: "Module defaults restored", description: "Baseline risk ingress rules active." });
                }}
              >
                <PortalIcon name="restart_alt" className="text-[16px]" />
                <span>Reset Module Defaults</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                  type="button"
                  onClick={() => setSo2(false)}
                >
                  Cancel
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 shadow-sm flex items-center gap-2 transition-all"
                  type="button"
                  onClick={() => {
                    recordAudit({
                      action: "Update Risk Ingress Rules",
                      entity: "RiskNotificationPolicy",
                      summary: `Updated SEV-1 SLA (${sev1Sla}), audio (${audioTone}), cascades freeze (${autoFreezeCascades}), ${overrides.length} exclusions`,
                      module: "risk",
                    });
                    setSo2(false);
                    toast({
                      title: "Risk ingress preferences deployed",
                      description: "Updated policies propagated to LDN-GATEWAY-POD-04.",
                    });
                  }}
                >
                  <span>Save &amp; Deploy Preferences</span>
                  <PortalIcon name="check" className="text-[16px]" />
                </button>
              </div>
            </footer>
          </aside>
        </>
      )}
    </>
  );
}
