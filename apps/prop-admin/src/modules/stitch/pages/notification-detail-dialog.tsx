"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

type ArchetypeKey = "breach" | "payout" | "kyc" | "passed" | "ai" | "price";

interface NotificationSummary {
  id: string;
  eventRef: string;
  title: string;
  meta: string;
  badge: string;
  badgeTone: "error" | "tertiary" | "primary" | "neutral";
  archetype: ArchetypeKey;
  unread: boolean;
}

const INITIAL_NOTIFICATIONS: NotificationSummary[] = [
  {
    id: "notif-1",
    eventRef: "#EVT-2025-94182-DD",
    title: "Max Daily Drawdown Breach: Elena Althaus (#MT5-882049)",
    meta: "RISK & SURVEILLANCE · LD4 FIX Engine Bridge · 2m ago",
    badge: "CRITICAL",
    badgeTone: "error",
    archetype: "breach",
    unread: false,
  },
  {
    id: "notif-2",
    eventRef: "#EVT-2025-94160-PY",
    title: "Payout Approval Required: $14,250.00 to Henrik Vestergaard",
    meta: "TREASURY & CLEARING · Automated Gate Alpha · 14m ago",
    badge: "PENDING ACTION",
    badgeTone: "tertiary",
    archetype: "payout",
    unread: true,
  },
  {
    id: "notif-3",
    eventRef: "#EVT-2025-94112-EV",
    title: "Tier Transition: Liam O'Connor passed Funded Stage 1",
    meta: "PROP EVALUATION · Metrics Engine v2 · 41m ago",
    badge: "SUCCESS",
    badgeTone: "primary",
    archetype: "passed",
    unread: false,
  },
  {
    id: "notif-4",
    eventRef: "#EVT-2025-94088-SY",
    title: "Equinix LD4 Gateway Secondary Fiber Heartbeat Restored",
    meta: "INFRASTRUCTURE · Mesh Overseer · 1h 04m ago",
    badge: "SYSTEM",
    badgeTone: "neutral",
    archetype: "ai",
    unread: false,
  },
];

const ARCHETYPE_TABS: Array<{ key: ArchetypeKey; label: string; icon: string; count?: number }> = [
  { key: "breach", label: "Risk Breach", icon: "warning" },
  { key: "payout", label: "Payout Pending", icon: "payments", count: 2 },
  { key: "kyc", label: "KYC Review", icon: "assignment_ind" },
  { key: "passed", label: "Challenge Passed", icon: "military_tech" },
  { key: "ai", label: "AI Insight", icon: "psychology" },
  { key: "price", label: "Price Alert", icon: "trending_up" },
];

const MUTE_DURATIONS = [
  { id: "1h", label: "1 Hour" },
  { id: "4h", label: "4 Hours" },
  { id: "24h", label: "24 Hours (1 Day)" },
  { id: "session", label: "Until Next Session (00:00 UTC)" },
];

const SNOOZE_WINDOWS = [
  { id: "1h", label: "1 Hour", sub: "Resurfaces today at 15:38 UTC", badge: "+60m" },
  { id: "4h", label: "4 Hours", sub: "Surfaces today at 18:38 UTC (Post-NY Fix)", badge: "+240m", recommended: true },
  { id: "1d", label: "24 Hours (1 Day)", sub: "Surfaces tomorrow at 14:38 UTC", badge: "+1d" },
  { id: "1w", label: "1 Week", sub: "Surfaces next Monday at market open", badge: "+7d" },
];

export function NotificationDetailDialogStitchPage() {
  const { navigate } = usePlatform();
  const [dialogOpen, setDialogOpen] = React.useState(true);
  const [notifications, setNotifications] = React.useState<NotificationSummary[]>(INITIAL_NOTIFICATIONS);
  const [selectedId, setSelectedId] = React.useState<string>("notif-1");
  const [tenantFilter, setTenantFilter] = React.useState<"all" | "critical">("all");
  const [activeArchetype, setActiveArchetype] = React.useState<ArchetypeKey>("breach");
  const [showReplayTrace, setShowReplayTrace] = React.useState(false);
  const [snoozedLabel, setSnoozedLabel] = React.useState<string | null>(null);
  const [mutedLabel, setMutedLabel] = React.useState<string | null>(null);

  const [so0, setSo0] = React.useState(false); // Mute Notification Type sheet
  const [so1, setSo1] = React.useState(false); // Snooze Notification dialog

  // Mute sheet state
  const [muteScope, setMuteScope] = React.useState<"account" | "tenant" | "global">("account");
  const [muteDuration, setMuteDuration] = React.useState<string>("24h");
  const [digestEnabled, setDigestEnabled] = React.useState(false);
  const [muteReason, setMuteReason] = React.useState(
    "Scheduled bridge failover test & maintenance on LD4-MT5-PROD-01 gateway cluster. Suppressing redundant margin alerts until reconciliation.",
  );

  // Snooze dialog state
  const [snoozeWindow, setSnoozeWindow] = React.useState<string>("4h");
  const [snoozeSubsequent, setSnoozeSubsequent] = React.useState(true);
  const [snoozeNote, setSnoozeNote] = React.useState(
    "Trader acknowledged via desk phone; position flattened at LD4. Monitoring margin call response.",
  );

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(dialogOpen && !so0 && !so1, () => setDialogOpen(false));

  const activeNotif = notifications.find((n) => n.id === selectedId) ?? notifications[0] ?? INITIAL_NOTIFICATIONS[0];
  const visibleList = tenantFilter === "critical" ? notifications.filter((n) => n.badgeTone === "error" || n.badgeTone === "tertiary") : notifications;

  const handleToggleUnread = () => {
    const nextUnread = !activeNotif.unread;
    setNotifications((prev) => prev.map((n) => (n.id === activeNotif.id ? { ...n, unread: nextUnread } : n)));
    recordAudit({
      action: nextUnread ? "Marked notification unread" : "Marked notification read",
      entity: "notification",
      entityId: activeNotif.eventRef,
      summary: `${activeNotif.title} flagged as ${nextUnread ? "unread" : "read"}`,
    });
    toast({
      title: nextUnread ? "Marked as unread" : "Marked as read",
      description: `${activeNotif.eventRef} queue flag updated.`,
    });
  };

  const handleDeleteNotification = () => {
    const remaining = notifications.filter((n) => n.id !== activeNotif.id);
    setNotifications(remaining);
    recordAudit({
      action: "Deleted notification",
      entity: "notification",
      entityId: activeNotif.eventRef,
      summary: `Removed ${activeNotif.title} from active queue`,
    });
    toast({ title: "Notification deleted", description: `${activeNotif.eventRef} archived to WORM ledger.` });
    if (remaining.length > 0) {
      setSelectedId(remaining[0].id);
    }
    setDialogOpen(false);
  };

  const handleApplyMute = () => {
    if (!muteReason.trim()) {
      toast({ title: "Audit rationale required", description: "Provide an ISO-27001 reason before applying mute.", variant: "destructive" });
      return;
    }
    const durLabel = MUTE_DURATIONS.find((d) => d.id === muteDuration)?.label ?? "Indefinite";
    setMutedLabel(`${muteScope.toUpperCase()} · ${durLabel}`);
    setSo0(false);
    recordAudit({
      action: "Muted notification type",
      entity: "notification_rule",
      entityId: "#RL-DD50",
      summary: `Scope: ${muteScope}, Duration: ${durLabel}${digestEnabled ? ", Digest enabled" : ""}`,
    });
    toast({ title: "Mute rule activated", description: `Suppressed ${muteScope} alerts for ${durLabel}.` });
  };

  const handleConfirmSnooze = () => {
    const winObj = SNOOZE_WINDOWS.find((w) => w.id === snoozeWindow) ?? SNOOZE_WINDOWS[1];
    setSnoozedLabel(winObj.label);
    setSo1(false);
    recordAudit({
      action: "Snoozed notification",
      entity: "notification",
      entityId: activeNotif.eventRef,
      summary: `Snoozed for ${winObj.label} (subsequent=${snoozeSubsequent ? "yes" : "no"}): ${snoozeNote.slice(0, 80)}`,
    });
    toast({ title: `Snoozed for ${winObj.label}`, description: winObj.sub });
  };

  const currentSnoozeBtnLabel = SNOOZE_WINDOWS.find((w) => w.id === snoozeWindow)?.label ?? "4 Hours";
  const currentMuteDurLabel = MUTE_DURATIONS.find((d) => d.id === muteDuration)?.label ?? "Indefinite";

  return (
    <>
      <div className="flex flex-col w-full relative -mt-4 pb-12">
        <div
          aria-hidden={dialogOpen ? "true" : undefined}
          className={
            dialogOpen
              ? "w-full opacity-40 blur-[2px] pointer-events-none select-none transition-all duration-300"
              : "w-full transition-all duration-300"
          }
        >
          <div className="flex items-center justify-between py-6">
            <div className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-widest font-bold text-muted-foreground font-label">Platform Communications</span>
              <h1 className="text-3xl font-headline font-semibold text-on-surface">Global Notification Center</h1>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setTenantFilter((f) => (f === "all" ? "critical" : "all"))}
                className="px-3.5 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors"
              >
                {tenantFilter === "all" ? `Filter: All Tenants (${notifications.length})` : "Filter: Critical & Pending"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
                  toast({ title: "Queue acknowledged", description: "All visible notifications marked as read." });
                }}
                className="px-3.5 py-1.5 rounded-xl bg-primary text-xs font-semibold text-primary-foreground"
              >
                Mark All Read
              </button>
            </div>
          </div>
          <div className="space-y-3.5 mt-2">
            {visibleList.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.id);
                  setActiveArchetype(item.archetype);
                  setDialogOpen(true);
                }}
                className="w-full text-start p-5 rounded-2xl bg-surface-container-low hover:bg-surface-container shadow-sm flex items-center justify-between transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold ${
                      item.badgeTone === "error"
                        ? "bg-error-container text-error"
                        : item.badgeTone === "tertiary"
                          ? "bg-secondary-container text-muted-foreground"
                          : item.badgeTone === "primary"
                            ? "bg-primary-container text-primary-foreground-container"
                            : "bg-surface-container text-on-surface-variant"
                    }`}
                  >
                    {item.badgeTone === "error" ? (
                      "!"
                    ) : (
                      <PortalIcon name={item.badgeTone === "tertiary" ? "payments" : item.badgeTone === "primary" ? "verified" : "cloud_sync"} className="text-[20px]" />
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-on-surface flex items-center gap-2">
                      <span>{item.title}</span>
                      {item.unread && <span className="w-2 h-2 rounded-full bg-primary" />}
                    </div>
                    <div className="text-xs text-on-surface-variant">{item.meta}</div>
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold px-3 py-1 rounded-full ${
                    item.badgeTone === "error"
                      ? "text-error bg-error-container/60"
                      : item.badgeTone === "tertiary"
                        ? "text-tertiary bg-tertiary-container/40"
                        : item.badgeTone === "primary"
                          ? "text-primary bg-primary-container/40"
                          : "text-on-surface-variant bg-surface-container"
                  }`}
                >
                  {item.badge}
                </span>
              </button>
            ))}
          </div>
        </div>

        {dialogOpen && (
          <div className="fixed inset-0 top-16 start-72 bg-inverse-surface/40 backdrop-blur-md z-50 flex items-center justify-center p-6 sm:p-10 overflow-y-auto">
            <div aria-labelledby="dialog-title" aria-modal="true" className="relative w-full max-w-4xl bg-surface rounded-2xl shadow-[0_12px_44px_rgba(46,50,48,0.18)] flex flex-col overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200" role="dialog">
              <div className="bg-surface-container-low px-7 pt-6 pb-5 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-error-container text-error text-[11px] font-bold tracking-wider uppercase shadow-xs">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-error opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-error"></span>
                      </span>
                      <span>{activeNotif.badge === "CRITICAL" ? "Critical Breach" : activeNotif.badge}</span>
                    </div>
                    <div className="h-3 w-px bg-border/60 mx-0.5"></div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-muted-foreground text-xs font-semibold font-label">
                      <PortalIcon name="security" className="text-[15px] text-primary" />
                      <span>Risk &amp; Surveillance</span>
                      <span className="text-muted-foreground/60">·</span>
                      <span className="text-on-surface-variant font-mono text-[11px]">LD4 FIX Engine Bridge</span>
                    </div>
                    {activeNotif.unread && (
                      <span className="px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed text-[10px] font-bold uppercase">Unread</span>
                    )}
                    {snoozedLabel && (
                      <span className="px-2.5 py-1 rounded-full bg-tertiary-fixed text-on-tertiary-fixed text-[10px] font-bold">Snoozed ({snoozedLabel})</span>
                    )}
                    {mutedLabel && (
                      <span className="px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface text-[10px] font-bold">Muted ({mutedLabel})</span>
                    )}
                  </div>
                  <button aria-label="Close dialog" className="group p-2 rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-all" type="button" onClick={() => setDialogOpen(false)}>
                    <PortalIcon name="close" className="text-[20px] transition-transform group-hover:rotate-90" />
                  </button>
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-headline text-2xl font-semibold text-on-surface tracking-tight leading-snug" id="dialog-title">
                    {activeNotif.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-y-1 gap-x-3 text-xs text-on-surface-variant font-mono">
                    <span className="inline-flex items-center gap-1 font-semibold text-on-surface">
                      <PortalIcon name="fingerprint" className="text-[14px] text-tertiary" />
                      <span>{activeNotif.eventRef}</span>
                    </span>
                    <span className="text-muted-foreground/60">•</span>
                    <span className="inline-flex items-center gap-1">
                      <PortalIcon name="schedule" className="text-[14px]" />
                      <span>2 mins ago (14:38:12 UTC)</span>
                    </span>
                    <span className="text-muted-foreground/60">•</span>
                    <span className="inline-flex items-center gap-1">
                      <PortalIcon name="tag" className="text-[14px]" />
                      <span>Ingress: <span className="text-on-surface font-semibold">0x9f4a...8821</span></span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="px-7 py-6 overflow-y-auto max-h-[675px] space-y-6">
                <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-sm space-y-3.5 text-sm text-on-surface leading-relaxed">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-error-container/60 text-error flex items-center justify-center shrink-0 mt-0.5"><PortalIcon name="emergency_home" className="text-[19px]" /></div>
                    <div className="space-y-2.5">
                      <p className="font-bold text-on-surface text-[15px]">
                        Trader <button type="button" onClick={() => { setDialogOpen(false); navigate("trading-traders"); }} className="text-primary underline decoration-primary/30 underline-offset-4">Elena Althaus</button> has exceeded the configured maximum daily loss threshold of <span className="text-error font-semibold">5.0% (-$5,000.00 baseline)</span>, recording <span className="text-error font-mono font-bold">-$5,820.00 (-5.82%)</span> floating equity drawdown during high-impact market volatility on <span className="font-mono bg-surface-container px-1.5 py-0.5 rounded text-xs text-on-surface font-semibold">XAUUSD</span>.
                      </p>
                      <p className="text-on-surface-variant text-[13.5px]">
                        The automated platform kill-switch protocol <span className="font-mono font-semibold text-on-surface">#RL-DD50</span> was triggered immediately at <span className="font-mono text-xs">14:38:10.142 UTC</span>. All 4 active market positions were flattened across the bridge with minimal slippage (0.12 pips average). Trading permissions on account <span className="font-mono font-semibold text-on-surface">#MT5-882049</span> have been automatically downgraded to <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface font-mono text-xs font-bold tracking-wide">READ_ONLY</span>.
                      </p>
                      <div className="flex items-center gap-2 pt-1 text-xs text-muted-foreground font-medium">
                        <PortalIcon name="policy" className="text-[16px] text-primary" />
                        <span>Regulatory compliance notice: Event mirrored to tamper-evident WORM archive under SEC Rule 17a-4 and FINRA Rule 4511.</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-surface-container-low shadow-sm space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center font-headline font-bold text-lg shadow-sm">EA</div>
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className="font-headline font-semibold text-base text-on-surface">Elena Althaus</span>
                          <span className="px-2 py-0.5 rounded-lg bg-tertiary-container/40 text-on-tertiary-container text-[11px] font-bold">Evaluation Phase 2</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-on-surface-variant font-mono">
                          <span>Login: <strong className="text-on-surface">#MT5-882049</strong></span>
                          <span>•</span>
                          <span>Route: <strong className="text-on-surface">LD4-MT5-PROD-01</strong></span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button className="px-3.5 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-semibold text-xs transition-colors inline-flex items-center gap-1.5 shadow-xs" type="button" onClick={() => { setDialogOpen(false); navigate("trading-traders"); }}>
                        <span>Open Trader Workspace</span>
                        <PortalIcon name="north_east" className="text-[14px]" />
                      </button>
                      <button className="px-3.5 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs transition-colors inline-flex items-center gap-1.5 shadow-xs" type="button" onClick={() => { setDialogOpen(false); navigate("trading-accounts"); }}>
                        <span>Inspect Account Ledger</span>
                        <PortalIcon name="open_in_new" className="text-[14px]" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    <div className="p-3.5 rounded-xl bg-surface-container flex flex-col gap-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Starting Balance</span>
                      <span className="text-base font-bold font-mono text-on-surface">$100,000.00</span>
                      <span className="text-[10px] text-on-surface-variant">Day open equity</span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-error-container/40 flex flex-col gap-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-error">Breach Level</span>
                      <span className="text-base font-bold font-mono text-error">-$5,820.00</span>
                      <span className="text-[10px] font-semibold text-error/80">-5.82% of capital</span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-surface-container flex flex-col gap-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Daily Limit</span>
                      <span className="text-base font-bold font-mono text-on-surface">$5,000.00</span>
                      <span className="text-[10px] text-on-surface-variant">5.00% max allowed</span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-surface-container-high flex flex-col gap-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-tertiary">Breach Excess</span>
                      <span className="text-base font-bold font-mono text-tertiary">+$820.00</span>
                      <span className="text-[10px] text-muted-foreground font-medium">0.82% over threshold</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">Notification Context Archetype</span>
                    <span className="text-[11px] text-primary font-semibold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                      Surveillance Engine Active
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-semibold">
                    {ARCHETYPE_TABS.map((tab) => {
                      const active = activeArchetype === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setActiveArchetype(tab.key)}
                          className={`px-3.5 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                            active
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                          }`}
                        >
                          <PortalIcon name={tab.icon} className="text-[14px]" />
                          <span>{tab.label}</span>
                          {tab.count ? (
                            <span className="px-1.5 py-0.2 rounded-full bg-tertiary-container text-[10px] font-bold text-on-tertiary-container">{tab.count}</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                  <div className="p-4 rounded-2xl bg-surface-container flex flex-wrap items-center gap-3">
                    <button
                      className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs hover:bg-primary/90 transition-all flex items-center gap-1.5 shadow-sm"
                      type="button"
                      onClick={() => {
                        setDialogOpen(false);
                        navigate(
                          activeArchetype === "payout"
                            ? "payouts"
                            : activeArchetype === "kyc"
                              ? "kyc-record-detail"
                              : activeArchetype === "passed"
                                ? "accounts"
                                : activeArchetype === "ai"
                                  ? "ai-insights"
                                  : "risk",
                        );
                      }}
                    >
                      <PortalIcon name="troubleshoot" className="text-[16px]" />
                      <span>
                        {activeArchetype === "payout"
                          ? "Review Pending Payout"
                          : activeArchetype === "kyc"
                            ? "Open KYC Dossier"
                            : activeArchetype === "passed"
                              ? "Inspect Funded Transition"
                              : activeArchetype === "ai"
                                ? "Open AI Telemetry"
                                : activeArchetype === "price"
                                  ? "Inspect Price Threshold"
                                  : "View Breach in Risk Monitor"}
                      </span>
                      <PortalIcon name="north_east" className="text-[14px]" />
                    </button>
                    <button
                      className="px-4 py-2 rounded-xl bg-surface-container-lowest text-on-surface hover:bg-surface-container-high font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-xs"
                      type="button"
                      onClick={() => {
                        setDialogOpen(false);
                        navigate("support-tickets");
                      }}
                    >
                      <PortalIcon name="contact_support" className="text-[16px] text-tertiary" />
                      <span>Create Urgent Support Ticket</span>
                    </button>
                    <button
                      className={`px-4 py-2 rounded-xl font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-xs ${
                        showReplayTrace ? "bg-secondary-container text-on-secondary-container" : "bg-surface-container-lowest text-on-surface hover:bg-surface-container-high"
                      }`}
                      type="button"
                      onClick={() => setShowReplayTrace((v) => !v)}
                    >
                      <PortalIcon name="history" className="text-[16px] text-primary" />
                      <span>{showReplayTrace ? "Hide Trade Sequence" : "Replay Trade Sequence"}</span>
                    </button>
                  </div>

                  {showReplayTrace && (
                    <div className="p-4 rounded-xl bg-inverse-surface text-inverse-on-surface font-mono text-[11px] space-y-1.5">
                      <div className="text-inverse-primary font-bold">EXECUTION SEQUENCE REPLAY · #MT5-882049</div>
                      <div>14:37:54.112 UTC · BUY 5.00 XAUUSD @ 2418.40 (#EX-901839)</div>
                      <div>14:38:04.889 UTC · BUY 5.00 XAUUSD @ 2416.10 (#EX-901841)</div>
                      <div className="text-error-container">14:38:10.142 UTC · KILL_SWITCH #RL-DD50 FIRED · Equity -$5,820.00 (-5.82%)</div>
                      <div className="text-inverse-primary">14:38:10.284 UTC · ALL 4 POSITIONS FLATTENED · Avg Slippage 0.12 pips</div>
                    </div>
                  )}
                </div>

                <div className="p-4.5 rounded-2xl bg-surface-container-low">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 font-label">
                      <PortalIcon name="terminal" className="text-[15px] text-primary" />
                      Technical Telemetry &amp; Ingress Details
                    </span>
                    <span className="text-[11px] font-mono text-on-surface-variant">L1 Cache · FIPS 140-3 Validated</span>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-surface-container">
                      <span className="text-muted-foreground text-[11px] block">Gateway Latency</span>
                      <div className="flex items-center gap-1 mt-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                        <span className="font-mono font-bold text-on-surface">1.4ms</span>
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container">
                      <span className="text-muted-foreground text-[11px] block">Execution Ticket</span>
                      <span className="font-mono font-semibold text-on-surface mt-0.5 block truncate">#EX-901842-FLAT</span>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container">
                      <span className="text-muted-foreground text-[11px] block">Realized Net Loss</span>
                      <span className="font-mono font-bold text-error mt-0.5 block">-$4,120.00</span>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container">
                      <span className="text-muted-foreground text-[11px] block">Liquidation Node</span>
                      <span className="font-mono font-semibold text-on-surface mt-0.5 block truncate">Equinix LD4-Fiber-01</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-low px-7 py-4.5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button className="px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-xs" type="button" onClick={() => setSo1(true)}>
                    <PortalIcon name="schedule" className="text-[16px]" />
                    <span>Snooze...</span>
                  </button>
                  <button className="px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-xs" type="button" onClick={() => setSo0(true)}>
                    <PortalIcon name="notifications_off" className="text-[16px]" />
                    <span>Mute this type</span>
                  </button>
                  <button className="px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-xs" type="button" onClick={handleToggleUnread}>
                    <PortalIcon name="mark_email_unread" className="text-[16px]" />
                    <span>{activeNotif.unread ? "Mark as read" : "Mark as unread"}</span>
                  </button>
                </div>
                <div className="flex items-center gap-2.5">
                  <button className="px-3.5 py-2 rounded-xl bg-error-container/60 hover:bg-error-container text-error font-semibold text-xs transition-colors flex items-center gap-1.5" type="button" onClick={handleDeleteNotification}>
                    <PortalIcon name="delete" className="text-[16px]" />
                    <span>Delete notification</span>
                  </button>
                  <button className="px-4.5 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs hover:bg-primary/95 transition-all flex items-center gap-2 shadow-sm" type="button" onClick={() => { setDialogOpen(false); navigate("trading-accounts"); }}>
                    <span>Open Related Entity</span>
                    <PortalIcon name="arrow_forward" className="text-[16px]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {so0 && (
        <div className="fixed inset-y-0 end-0 z-50 flex ps-10 max-w-full">
          <div className="w-screen max-w-lg bg-surface shadow-2xl flex flex-col justify-between overflow-hidden">
            <div className="p-6 bg-surface-container-low">
              <div className="flex items-start justify-between">
                <div className="space-y-1.5 pe-4">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-widest uppercase bg-tertiary-container text-on-tertiary-container">
                    <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                    Alert Stream Rule Management
                  </span>
                  <h2 className="text-xl font-headline font-bold text-on-surface tracking-tight">Mute Notification Type</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Configure fine-grained suppression rules for notification type <span className="font-semibold text-on-surface">&apos;Daily Drawdown Breach&apos;</span> across trader instances or platform scopes.
                  </p>
                </div>
                <button className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors cursor-pointer" title="Close Panel" type="button" onClick={() => setSo0(false)}>
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="bg-surface-container-low rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Target Ingress Stream</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-error-container text-destructive-foreground-container">
                    <PortalIcon name="security" className="text-[12px]" />
                    Critical Risk &amp; Surveillance
                  </span>
                </div>
                <div>
                  <div className="font-headline font-semibold text-sm text-on-surface">Max Daily Drawdown Breach (kill-switch)</div>
                  <div className="flex items-center gap-2 mt-1 font-mono text-[11px] text-tertiary">
                    <span>rule_code: #RL-DD50</span>
                    <span>·</span>
                    <span>FIX 4.4 Ingress</span>
                  </div>
                </div>
                <div className="pt-2 flex items-center justify-between text-[11px] text-on-surface-variant bg-surface-container-lowest/80 px-3 py-2 rounded-lg">
                  <span className="text-muted-foreground">Source Event Reference:</span>
                  <span className="font-mono font-medium text-on-surface">{activeNotif.eventRef}</span>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface">Suppression Boundary (Scope)</label>
                  <span className="text-[11px] text-muted-foreground">Select hierarchy level</span>
                </div>
                <div className="space-y-2 text-xs">
                  <label className="relative flex items-start gap-3 p-3.5 rounded-xl bg-surface-container-low cursor-pointer transition-all hover:bg-surface-container">
                    <input checked={muteScope === "account"} onChange={() => setMuteScope("account")} className="mt-0.5 text-primary accent-primary focus:ring-primary w-4 h-4 cursor-pointer" name="mute_scope" type="radio" />
                    <div className="flex-1">
                      <div className="flex items-center justify-between font-semibold text-on-surface">
                        <span>This Trader Only</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed">Active Target</span>
                      </div>
                      <div className="text-muted-foreground mt-0.5">Elena Althaus · MT5 Account #MT5-882049</div>
                    </div>
                  </label>
                  <label className="relative flex items-start gap-3 p-3.5 rounded-xl bg-surface-container-low cursor-pointer transition-all hover:bg-surface-container">
                    <input checked={muteScope === "tenant"} onChange={() => setMuteScope("tenant")} className="mt-0.5 text-primary accent-primary focus:ring-primary w-4 h-4 cursor-pointer" name="mute_scope" type="radio" />
                    <div className="flex-1">
                      <div className="font-semibold text-on-surface">Tenant-wide Application</div>
                      <div className="text-muted-foreground mt-0.5">Alpha Capital Media — All 1,420 Active Trading Accounts</div>
                    </div>
                  </label>
                  <label className="relative flex items-start gap-3 p-3.5 rounded-xl bg-surface-container-low cursor-pointer transition-all hover:bg-surface-container">
                    <input checked={muteScope === "global"} onChange={() => setMuteScope("global")} className="mt-0.5 text-primary accent-primary focus:ring-primary w-4 h-4 cursor-pointer" name="mute_scope" type="radio" />
                    <div className="flex-1">
                      <div className="flex items-center gap-1.5 font-semibold text-on-surface">
                        <span>Global Platform Scope</span>
                        <PortalIcon name="lock" className="text-[13px] text-tertiary" />
                      </div>
                      <div className="text-muted-foreground mt-0.5">All 8 Platform Tenants (Super-Admin authorization required)</div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="text-xs font-bold uppercase tracking-wider text-on-surface">Mute Duration Window</label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {MUTE_DURATIONS.map((dur) => {
                    const selected = muteDuration === dur.id;
                    return (
                      <button
                        key={dur.id}
                        type="button"
                        onClick={() => setMuteDuration(dur.id)}
                        className={`py-2.5 px-3 rounded-lg text-left transition-colors truncate flex items-center justify-between ${
                          selected
                            ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                            : "bg-surface-container text-on-surface-variant font-medium hover:bg-surface-container-high"
                        }`}
                      >
                        <span className="truncate">{dur.label}</span>
                        {selected && <PortalIcon name="check" className="text-[15px] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setMuteDuration("indefinite")}
                  className={`w-full py-2 px-3 rounded-lg text-[11px] font-medium text-center transition-colors ${
                    muteDuration === "indefinite"
                      ? "bg-primary text-primary-foreground font-semibold"
                      : "bg-surface-container-low text-muted-foreground hover:bg-surface-container"
                  }`}
                >
                  Indefinite / Until Manually Unmuted
                </button>
              </div>

              <div className="space-y-2.5">
                <label className="text-xs font-bold uppercase tracking-wider text-on-surface">Secondary Routing &amp; Telemetry</label>
                <div className="space-y-2 bg-surface-container-low p-3 rounded-xl">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input defaultChecked className="mt-0.5 w-4 h-4 rounded text-primary accent-primary focus:ring-0 opacity-70" disabled type="checkbox" />
                    <div className="text-xs">
                      <span className="font-semibold text-on-surface">Compliance SIEM &amp; WORM Audit Ingress</span>
                      <span className="block text-[10px] text-tertiary">Mandatory by SEC Rule 17a-4 / FINRA non-repudiation protocol</span>
                    </div>
                  </label>
                  <div className="h-px bg-surface-container"></div>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input checked={digestEnabled} onChange={(e) => setDigestEnabled(e.target.checked)} className="mt-0.5 w-4 h-4 rounded text-primary accent-primary focus:ring-primary" type="checkbox" />
                    <div className="text-xs">
                      <span className="font-medium text-on-surface">Route suppressed alerts to Operator Digest email</span>
                      <span className="block text-[10px] text-muted-foreground">Hourly batch summary instead of live bell broadcast</span>
                    </div>
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface" htmlFor="audit-reason">
                    Regulatory Audit Reason <span className="text-error">*</span>
                  </label>
                  <span className="text-[10px] font-mono text-muted-foreground">ISO-27001 LOGGED</span>
                </div>
                <textarea
                  className="w-full bg-surface-container text-xs rounded-xl p-3 text-on-surface placeholder-tsc focus:outline-none focus:ring-2 focus:ring-primary font-normal resize-none leading-relaxed"
                  id="audit-reason"
                  rows={3}
                  value={muteReason}
                  onChange={(e) => setMuteReason(e.target.value)}
                />
                <p className="text-[10px] text-muted-foreground leading-tight">This rationale will be signed with your cryptographic key Marcus Vance (PPA-091) and committed to the immutability stream.</p>
              </div>
            </div>

            <div className="p-6 bg-surface-container-low space-y-4">
              <div className="p-3 bg-surface-container rounded-xl flex items-start gap-2.5 text-xs text-on-surface-variant">
                <PortalIcon name="info" className="text-[16px] text-tertiary shrink-0 mt-0.5" />
                <span className="text-[11px] leading-snug">
                  Muting this type will suppress push notifications, desktop modals, and audio rings for <strong className="text-on-surface">{currentMuteDurLabel}</strong>.
                </span>
              </div>
              <div className="flex items-center justify-end gap-3 pt-1">
                <button className="px-5 py-2.5 rounded-xl bg-surface-container-high text-xs font-bold text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer" type="button" onClick={() => setSo0(false)}>Cancel</button>
                <button className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-md hover:bg-[#3d6749] transition-all cursor-pointer" type="button" onClick={handleApplyMute}>
                  <PortalIcon name="notifications_off" className="text-[16px]" />
                  <span>Apply Mute Rule</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div className="fixed inset-0 top-16 start-72 z-50 flex items-center justify-center p-4 bg-inverse-surface/35 backdrop-blur-xs">
          <div className="w-full max-w-md bg-surface rounded-xl shadow-xl p-6 relative flex flex-col pointer-events-auto">
            <div className="flex items-start gap-3.5 mb-5">
              <div className="w-11 h-11 rounded-xl bg-secondary-container flex items-center justify-center text-primary flex-shrink-0"><PortalIcon name="snooze" className="text-[24px]" /></div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-tertiary font-label">Surveillance Override</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-medium">EVT-94182</span>
                </div>
                <h3 className="text-lg font-headline font-bold text-on-surface mt-0.5 tracking-tight">Snooze this notification?</h3>
                <p className="text-xs text-muted-foreground leading-relaxed mt-1">Choose how long to suppress active audio and modal alerts for this breach. The incident record remains permanently signed in FINRA Rule 4511 WORM ledgers.</p>
              </div>
            </div>

            <div className="space-y-3 mb-5">
              <label className="block text-xs font-bold text-on-surface font-label uppercase tracking-wide">Suppression Window</label>
              <div className="grid grid-cols-1 gap-2">
                {SNOOZE_WINDOWS.map((win) => {
                  const selected = snoozeWindow === win.id;
                  return (
                    <label
                      key={win.id}
                      className={`group relative flex items-center justify-between px-3.5 py-2.5 rounded-xl cursor-pointer transition-colors ${
                        selected ? "bg-surface-container-high shadow-sm" : "bg-surface-container-low hover:bg-surface-container"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          checked={selected}
                          onChange={() => setSnoozeWindow(win.id)}
                          className="text-primary focus:ring-primary focus:ring-offset-0 w-4 h-4 bg-surface-container accent-primary"
                          name="snooze_duration"
                          type="radio"
                        />
                        <div>
                          <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                            <span>{win.label}</span>
                            {win.recommended && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-primary text-primary-foreground font-label uppercase font-bold tracking-wider">Recommended</span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground">{win.sub}</div>
                        </div>
                      </div>
                      <span className={`text-[11px] font-mono px-2 py-0.5 rounded-md ${selected ? "text-primary font-bold bg-primary-fixed/60" : "text-tertiary bg-surface-container font-medium"}`}>{win.badge}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="p-3 bg-surface-container-low rounded-xl mb-4">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input checked={snoozeSubsequent} onChange={(e) => setSnoozeSubsequent(e.target.checked)} className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-primary focus:ring-offset-0 accent-primary" type="checkbox" />
                <div className="text-xs text-on-surface leading-tight">
                  <span className="font-semibold">Also snooze subsequent drawdown breaches</span>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Applies to Account #MT5-882049 until this temporary override expires.</div>
                </div>
              </label>
            </div>

            <div className="space-y-1.5 mb-5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-on-surface font-label uppercase tracking-wide">Operator Justification Note</label>
                <span className="text-[10px] text-muted-foreground font-mono">FINRA Rule 4511</span>
              </div>
              <textarea
                className="w-full bg-surface-container px-3.5 py-2 rounded-xl text-xs text-on-surface leading-relaxed placeholder-tsc focus:outline-none focus:ring-1 focus:ring-primary resize-none font-body shadow-inner"
                rows={3}
                maxLength={500}
                value={snoozeNote}
                onChange={(e) => setSnoozeNote(e.target.value)}
              />
              <div className="flex items-center justify-between text-[11px] text-muted-foreground px-0.5">
                <span className="flex items-center gap-1"><PortalIcon name="lock" className="text-[13px] text-primary" /> Appended to officer sign-off</span>
                <span>{snoozeNote.length} / 500 chars</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors cursor-pointer" type="button" onClick={() => setSo1(false)}>Cancel</button>
              <button className="px-5 py-2.5 rounded-xl bg-primary hover:bg-[#3d6749] text-xs font-bold text-primary-foreground transition-all shadow-sm flex items-center gap-2 cursor-pointer active:scale-95" id="confirm-snooze-btn" type="button" onClick={handleConfirmSnooze}>
                <PortalIcon name="snooze" className="text-[17px]" />
                <span id="snooze-btn-label">Snooze for {currentSnoozeBtnLabel}</span>
              </button>
            </div>

            <div className="mt-4 pt-3 text-center">
              <p className="text-[10.5px] text-muted-foreground flex items-center justify-center gap-1">
                <PortalIcon name="info" className="text-[13px] text-tertiary" />
                <span>Snoozed notifications can be managed anytime in <button type="button" onClick={() => { setSo1(false); setDialogOpen(false); navigate("notifications-archived"); }} className="text-on-surface font-semibold underline">Archived &amp; Snoozed</button> tab.</span>
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
