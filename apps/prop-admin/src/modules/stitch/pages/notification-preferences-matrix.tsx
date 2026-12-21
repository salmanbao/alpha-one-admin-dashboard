"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

type ChannelKey = "email" | "sms" | "push" | "inapp";

interface MatrixRule {
  id: string;
  section: string;
  title: string;
  badge?: string;
  badgeTone?: "error" | "tertiary" | "primary";
  desc: string;
  lockedChannels: Partial<Record<ChannelKey, boolean>>;
  defaults: Record<ChannelKey, boolean>;
}

const MATRIX_RULES: MatrixRule[] = [
  {
    id: "drawdown_breach",
    section: "1. Risk & Trade Surveillance",
    title: "Max Daily Drawdown Breach",
    badge: "≥5% Critical",
    badgeTone: "error",
    desc: "High severity margin erosion threshold triggered across master account.",
    lockedChannels: { email: true, inapp: true },
    defaults: { email: true, sms: true, push: true, inapp: true },
  },
  {
    id: "trailing_stopout",
    section: "1. Risk & Trade Surveillance",
    title: "Trailing Stop-Out & Liquidation Event",
    desc: "Automated liquidation engine execution and desk margin closeouts.",
    lockedChannels: {},
    defaults: { email: true, sms: true, push: true, inapp: true },
  },
  {
    id: "copy_cluster",
    section: "1. Risk & Trade Surveillance",
    title: "Copy Trading Cluster Detection",
    desc: "High cross-account order synchronization exceeding >95% coefficient.",
    lockedChannels: {},
    defaults: { email: true, sms: false, push: true, inapp: true },
  },
  {
    id: "weekend_exposure",
    section: "1. Risk & Trade Surveillance",
    title: "Weekend Trade Exposure Warning",
    desc: "Friday session close proximity buffer alert for unhedged open contracts.",
    lockedChannels: {},
    defaults: { email: true, sms: false, push: false, inapp: true },
  },
  {
    id: "fix_failover",
    section: "2. Trading Engine & Platform Connectivity",
    title: "FIX 4.4 Bridge Disconnect / Gateway Failover",
    badge: "T0 Core",
    badgeTone: "error",
    desc: "Primary liquidity venue socket drop requiring hot standby transition.",
    lockedChannels: { email: true, inapp: true },
    defaults: { email: true, sms: true, push: true, inapp: true },
  },
  {
    id: "bridge_latency",
    section: "2. Trading Engine & Platform Connectivity",
    title: "Bridge Latency Degradation",
    desc: ">25ms round-trip anomaly detected on LD4 cross-connect.",
    lockedChannels: {},
    defaults: { email: true, sms: false, push: true, inapp: true },
  },
  {
    id: "large_payout",
    section: "3. Payouts & Treasury Operations",
    title: "Large Payout Approval Escalation",
    badge: "≥$20,000 Threshold",
    badgeTone: "tertiary",
    desc: "High-value trader profit withdrawal requiring multi-sig Platform Admin authorization.",
    lockedChannels: {},
    defaults: { email: true, sms: true, push: true, inapp: true },
  },
  {
    id: "payout_batch",
    section: "3. Payouts & Treasury Operations",
    title: "Payout Batch Settlement Completed",
    desc: "Automated clearing batch confirmation across ACH, SEPA, and Crypto rails.",
    lockedChannels: {},
    defaults: { email: true, sms: false, push: true, inapp: true },
  },
  {
    id: "sanction_match",
    section: "4. KYC / AML & Regulatory Compliance",
    title: "Sanction / PEP Direct Match Flag",
    badge: "#KYC-AML",
    badgeTone: "error",
    desc: "OFAC / EU Sanctions List fuzzy or deterministic match on account holder.",
    lockedChannels: { email: true, inapp: true },
    defaults: { email: true, sms: true, push: true, inapp: true },
  },
  {
    id: "aml_escalation",
    section: "4. KYC / AML & Regulatory Compliance",
    title: "AML Case Escalation to Desk Head",
    desc: "Suspicious activity workflow requiring formal internal escalation decision.",
    lockedChannels: {},
    defaults: { email: true, sms: true, push: true, inapp: true },
  },
  {
    id: "unrecognized_asn",
    section: "5. Security, IAM & Hardware Keys",
    title: "New Login from Unrecognized Device / ASN",
    badge: "IAM Critical",
    badgeTone: "error",
    desc: "Session authentication from unseen IP prefix, GeoIP mismatch, or new user-agent.",
    lockedChannels: { email: true, inapp: true },
    defaults: { email: true, sms: true, push: true, inapp: true },
  },
  {
    id: "yubikey_rotation",
    section: "5. Security, IAM & Hardware Keys",
    title: "Hardware Security Key Rotation / Binding",
    badge: "FIPS YubiKey",
    badgeTone: "primary",
    desc: "Addition, de-registration, or counter discrepancy on physical WebAuthn tokens.",
    lockedChannels: { email: true, inapp: true },
    defaults: { email: true, sms: true, push: true, inapp: true },
  },
  {
    id: "impersonation_init",
    section: "5. Security, IAM & Hardware Keys",
    title: "Super-Admin Tenant Impersonation Session Initialized",
    desc: "Read-only shadow session launched by Principal Admin with statutory audit ticket.",
    lockedChannels: {},
    defaults: { email: true, sms: false, push: true, inapp: true },
  },
];

function buildDefaultState() {
  const map: Record<string, Record<ChannelKey, boolean>> = {};
  for (const r of MATRIX_RULES) map[r.id] = { ...r.defaults };
  return map;
}

export function NotificationPreferencesMatrixStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false);
  const [so2, setSo2] = React.useState(false);
  const [so3, setSo3] = React.useState(false);

  const [savedMatrix, setSavedMatrix] = React.useState<Record<string, Record<ChannelKey, boolean>>>(buildDefaultState);
  const [matrix, setMatrix] = React.useState<Record<string, Record<ChannelKey, boolean>>>(buildDefaultState);

  const [savedQuietHours, setSavedQuietHours] = React.useState({ enabled: true, start: "22:00", end: "06:00" });
  const [quietEnabled, setQuietEnabled] = React.useState(true);
  const [quietStart, setQuietStart] = React.useState("22:00");
  const [quietEnd, setQuietEnd] = React.useState("06:00");

  const [savedCaps, setSavedCaps] = React.useState({ hourly: 40, daily: 250, dailyDigest: true, weeklyRollup: true });
  const [hourlyCap, setHourlyCap] = React.useState(40);
  const [dailyCap, setDailyCap] = React.useState(250);
  const [dailyDigest, setDailyDigest] = React.useState(true);
  const [weeklyRollup, setWeeklyRollup] = React.useState(true);
  const [lastSavedAt, setLastSavedAt] = React.useState("Today at 13:42 UTC by Marcus Vance");

  // Reset modal (so0)
  const [resetReason, setResetReason] = React.useState("maintenance");
  const [resetAck, setResetAck] = React.useState(true);

  // SMTP Diagnostic Probe modal (so2)
  const [smtpTarget, setSmtpTarget] = React.useState("m.vance@terradesk-institutional.internal");
  const [smtpSeverity, setSmtpSeverity] = React.useState<"info" | "warning" | "critical">("critical");
  const [includeHeaders, setIncludeHeaders] = React.useState(true);
  const [smtpTraceId, setSmtpTraceId] = React.useState("tr_probe_01JWM948A27B");
  const [smtpLatency, setSmtpLatency] = React.useState("210.4");

  // Multi-rail Test Ping modal (so3)
  const [pingChannel, setPingChannel] = React.useState<ChannelKey>("email");
  const [pingSeverity, setPingSeverity] = React.useState<"sev3" | "sev2" | "sev1">("sev3");
  const [pingTrace, setPingTrace] = React.useState("tx-8812c-04");
  const [pingAckMs, setPingAckMs] = React.useState("142ms");

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so2, () => setSo2(false));
  useEscapeKey(so3, () => setSo3(false));

  const unsavedCount = React.useMemo(() => {
    let diff = 0;
    for (const rule of MATRIX_RULES) {
      for (const ch of ["email", "sms", "push", "inapp"] as ChannelKey[]) {
        if (matrix[rule.id]?.[ch] !== savedMatrix[rule.id]?.[ch]) diff++;
      }
    }
    if (quietEnabled !== savedQuietHours.enabled) diff++;
    if (quietStart !== savedQuietHours.start) diff++;
    if (quietEnd !== savedQuietHours.end) diff++;
    if (hourlyCap !== savedCaps.hourly) diff++;
    if (dailyCap !== savedCaps.daily) diff++;
    if (dailyDigest !== savedCaps.dailyDigest) diff++;
    if (weeklyRollup !== savedCaps.weeklyRollup) diff++;
    return diff;
  }, [matrix, savedMatrix, quietEnabled, quietStart, quietEnd, savedQuietHours, hourlyCap, dailyCap, dailyDigest, weeklyRollup, savedCaps]);

  const toggleRuleChannel = (ruleId: string, ch: ChannelKey) => {
    setMatrix((prev) => ({
      ...prev,
      [ruleId]: { ...prev[ruleId], [ch]: !prev[ruleId]?.[ch] },
    }));
  };

  const handleSaveChanges = () => {
    setSavedMatrix(JSON.parse(JSON.stringify(matrix)));
    setSavedQuietHours({ enabled: quietEnabled, start: quietStart, end: quietEnd });
    setSavedCaps({ hourly: hourlyCap, daily: dailyCap, dailyDigest, weeklyRollup });
    const nowTime = new Date().toISOString().slice(11, 16);
    setLastSavedAt(`Today at ${nowTime} UTC by Marcus Vance`);
    recordAudit({
      action: "Saved notification preferences matrix",
      entity: "notification-matrix",
      summary: `Saved ${MATRIX_RULES.length} routing rules, quiet hours ${quietEnabled ? `${quietStart}-${quietEnd} UTC` : "disabled"}, caps ${hourlyCap}/hr`,
    });
    toast({ title: "Notification preferences saved", description: "Rules synced to gateway enclave." });
  };

  const handleDiscardChanges = () => {
    setMatrix(JSON.parse(JSON.stringify(savedMatrix)));
    setQuietEnabled(savedQuietHours.enabled);
    setQuietStart(savedQuietHours.start);
    setQuietEnd(savedQuietHours.end);
    setHourlyCap(savedCaps.hourly);
    setDailyCap(savedCaps.daily);
    setDailyDigest(savedCaps.dailyDigest);
    setWeeklyRollup(savedCaps.weeklyRollup);
    toast({ title: "Draft changes discarded", description: "Restored last committed notification matrix." });
  };

  const handleExportJson = () => {
    const payload = {
      quietHours: { enabled: quietEnabled, startUtc: quietStart, endUtc: quietEnd },
      volumetricCaps: { hourlyCap, dailyCap },
      digests: { dailyDigest, weeklyRollup },
      matrix,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "notification-preferences-matrix.json";
    a.click();
    URL.revokeObjectURL(url);
    recordAudit({
      action: "Exported notification preferences JSON",
      entity: "notification-matrix",
      summary: "Downloaded notification-preferences-matrix.json",
    });
    toast({ title: "Preferences exported", description: "notification-preferences-matrix.json saved." });
  };

  const handleConfirmResetDefaults = () => {
    if (!resetAck) return;
    const base = buildDefaultState();
    setMatrix(base);
    setSavedMatrix(base);
    setQuietEnabled(true);
    setQuietStart("23:00");
    setQuietEnd("07:00");
    setSavedQuietHours({ enabled: true, start: "23:00", end: "07:00" });
    setHourlyCap(30);
    setDailyCap(250);
    setDailyDigest(true);
    setWeeklyRollup(true);
    setSavedCaps({ hourly: 30, daily: 250, dailyDigest: true, weeklyRollup: true });
    setSo0(false);
    recordAudit({
      action: "Reset notification matrix to factory defaults",
      entity: "notification-matrix",
      severity: "warning",
      summary: `Reset matrix via reason "${resetReason}" (Quiet 23:00-07:00 UTC, Cap 30/hr)`,
    });
    toast({ title: "Matrix reset to factory baseline", description: "Quiet hours 23:00–07:00 UTC and 30/hr throttle restored." });
  };

  const handleRerunSmtpProbe = () => {
    const ms = (165 + Math.random() * 90).toFixed(1);
    const trace = `tr_probe_${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    setSmtpLatency(ms);
    setSmtpTraceId(trace);
    toast({ title: "SMTP probe reconciled", description: `Delivered to ${smtpTarget} in ${ms}ms (${trace}).` });
  };

  const handleCopySmtpTrace = async () => {
    const tracePayload = JSON.stringify(
      {
        trace_id: smtpTraceId,
        recipient: smtpTarget,
        severity: smtpSeverity,
        include_raw_headers: includeHeaders,
        channel: "smtp_dedicated_relay",
        round_trip_ms: Number(smtpLatency),
      },
      null,
      2,
    );
    try {
      await navigator.clipboard?.writeText(tracePayload);
    } catch {
      // ignore
    }
    toast({ title: "Diagnostic trace copied", description: `${smtpTraceId} JSON copied to clipboard.` });
  };

  const handleSendTestPing = () => {
    const ms = `${Math.floor(42 + Math.random() * 140)}ms`;
    const trace = `tx-${Math.random().toString(16).slice(2, 7)}-${pingChannel}`;
    setPingAckMs(ms);
    setPingTrace(trace);
    recordAudit({
      action: "Dispatched channel diagnostic ping",
      entity: "notification-channel",
      entityId: pingChannel,
      summary: `Verified ${pingChannel.toUpperCase()} (${pingSeverity.toUpperCase()}) loopback in ${ms}`,
    });
    toast({ title: `${pingChannel.toUpperCase()} diagnostic ping ACK`, description: `Delivered (${pingSeverity.toUpperCase()}) in ${ms} · Trace ${trace}` });
  };

  const sections = Array.from(new Set(MATRIX_RULES.map((r) => r.section)));

  return (
    <>
      <div className="flex flex-col w-full space-y-8 pb-24">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-xs text-on-surface-variant font-medium">
              <button type="button" onClick={() => navigate("profile")} className="hover:text-primary cursor-pointer transition-colors">
                Profile
              </button>
              <span className="text-muted-foreground/60 text-[10px]">/</span>
              <button type="button" onClick={() => navigate("settings")} className="hover:text-primary cursor-pointer transition-colors">
                Settings
              </button>
              <span className="text-muted-foreground/60 text-[10px]">/</span>
              <span className="text-on-surface font-semibold">Notification Preferences Matrix</span>
            </div>
            <span className="text-[11px] font-mono tracking-wider uppercase text-muted-foreground font-semibold">
              SCOPE: Operator Settings · Principal Platform Admin (L5)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-xs text-on-surface-variant font-medium shadow-sm">
              <PortalIcon name="enhanced_encryption" className="text-[15px] text-primary" fill />
              <span className="font-mono text-[11px]">ED25519 Encrypted Preferences</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-xs font-semibold shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
              <span>Auto-Synced to Notification Gateway</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 pb-2">
          <div className="max-w-3xl space-y-2">
            <h1 className="font-headline text-3xl md:text-4xl text-on-surface font-bold tracking-tight">Notification Preferences Matrix</h1>
            <p className="text-muted-foreground text-base leading-relaxed">
              Manage granular multi-channel notification dispatch rules across trading, risk breaches, KYC/AML, billing, and platform security. Enforce
              quiet hour blackout windows and statutory compliance guarantees.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0 self-start lg:self-center flex-wrap">
            <button
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-sm font-semibold transition-all shadow-sm cursor-pointer"
              type="button"
              onClick={() => setSo0(true)}
            >
              <PortalIcon name="restart_alt" className="text-[18px] text-muted-foreground" />
              <span>Reset to Defaults</span>
            </button>
            <button
              onClick={handleExportJson}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-sm font-semibold transition-all shadow-sm cursor-pointer"
              type="button"
            >
              <PortalIcon name="data_object" className="text-[18px] text-muted-foreground" />
              <span>Export Preferences (.json)</span>
            </button>
            <button
              onClick={handleSaveChanges}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground text-sm font-semibold transition-all shadow-sm cursor-pointer"
              type="button"
            >
              <PortalIcon name="save" className="text-[18px]" />
              <span>Save Changes</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {[
            {
              key: "email" as const,
              icon: "mail",
              title: "Email Delivery",
              badge: "Verified & Active",
              target: "m.vance@terradesk.internal",
              meta: "Amazon SES Dedicated IP · 99.98% delivery rate",
              hasSmtpProbe: true,
            },
            {
              key: "sms" as const,
              icon: "sms",
              title: "SMS Routing",
              badge: "Verified & Active",
              target: "+44 7700 •••••2 (Encrypted)",
              meta: "Twilio Direct Carrier Route · E.164 Compliant",
            },
            {
              key: "push" as const,
              icon: "notification_important",
              title: "Push Notifications",
              badge: "APNs & WebPush Active",
              target: "Mac Pro M3, iPhone 15 Pro (2)",
              meta: "P256DH Encrypted · Instant Wake",
            },
            {
              key: "inapp" as const,
              icon: "dashboard_customize",
              title: "In-App Center",
              badge: "Always Connected",
              target: "TerraDesk Ops & Sovereign Shell",
              meta: "WebSocket Heartbeat · 0.8ms LD4 latency",
            },
          ].map((card) => (
            <div
              key={card.key}
              className="p-6 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.05)] flex flex-col justify-between space-y-4 hover:shadow-md transition-shadow"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-primary">
                    <PortalIcon name={card.icon} className="text-[22px]" />
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-primary-fixed text-primary-foreground-fixed-variant">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                    {card.badge}
                  </span>
                </div>
                <div>
                  <h2 className="text-sm font-bold text-on-surface font-headline">{card.title}</h2>
                  <p className="text-xs font-mono text-on-surface-variant mt-0.5 truncate">{card.target}</p>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{card.meta}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPingChannel(card.key);
                    setSo3(true);
                  }}
                  className="flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors cursor-pointer"
                >
                  <PortalIcon name="send" className="text-[16px] text-muted-foreground" />
                  <span>Test Channel</span>
                </button>
                {card.hasSmtpProbe && (
                  <button
                    type="button"
                    onClick={() => setSo2(true)}
                    title="Detailed SMTP Relay Probe"
                    className="py-2 px-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-muted-foreground hover:text-primary text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <PortalIcon name="network_check" className="text-[16px]" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="p-6 md:p-8 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.05)] space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 bg-surface-container-low/50 -m-6 md:-m-8 p-6 md:p-8 rounded-t-2xl">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2">
                <PortalIcon name="bedtime" className="text-tertiary text-xl" />
                <h2 className="font-headline font-bold text-lg md:text-xl text-on-surface">Quiet Hours Blackout Window</h2>
              </div>
              <p className="text-xs md:text-sm text-muted-foreground leading-relaxed">
                Mute non-urgent notifications during scheduled rest windows. Critical security breaches and disaster recovery alerts bypass this filter
                automatically.
              </p>
            </div>
            <div className="flex items-center gap-3 self-start lg:self-center shrink-0 bg-surface-container-lowest px-4 py-2.5 rounded-xl shadow-sm">
              <span className="text-xs font-bold text-on-surface">Enable Quiet Hours</span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  checked={quietEnabled}
                  onChange={(e) => setQuietEnabled(e.target.checked)}
                  className="sr-only peer"
                  type="checkbox"
                />
                <div className="w-11 h-6 bg-surface-variant rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-surface-container-lowest after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
              </label>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-muted-foreground" htmlFor="quiet-start">
                Start Time (UTC)
              </label>
              <div className="flex items-center gap-2.5 px-3.5 py-2 bg-surface-container rounded-xl text-on-surface">
                <PortalIcon name="schedule" className="text-[18px] text-muted-foreground" />
                <input
                  id="quiet-start"
                  type="time"
                  value={quietStart}
                  onChange={(e) => setQuietStart(e.target.value)}
                  disabled={!quietEnabled}
                  className="bg-transparent font-mono text-sm font-semibold focus:outline-none disabled:opacity-50"
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-muted-foreground" htmlFor="quiet-end">
                End Time (UTC)
              </label>
              <div className="flex items-center gap-2.5 px-3.5 py-2 bg-surface-container rounded-xl text-on-surface">
                <PortalIcon name="alarm_on" className="text-[18px] text-muted-foreground" />
                <input
                  id="quiet-end"
                  type="time"
                  value={quietEnd}
                  onChange={(e) => setQuietEnd(e.target.value)}
                  disabled={!quietEnabled}
                  className="bg-transparent font-mono text-sm font-semibold focus:outline-none disabled:opacity-50"
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-muted-foreground">Current Anchor Zone</label>
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-surface-container rounded-xl text-on-surface">
                <PortalIcon name="public" className="text-[18px] text-muted-foreground" />
                <span className="text-xs text-on-surface font-medium truncate">System Timezone: UTC (London / Europe BST +01:00)</span>
              </div>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start md:items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-tertiary/10 text-tertiary flex items-center justify-center shrink-0">
                <PortalIcon name="security" className="text-lg" fill />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-on-surface">Critical Breach Override</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-tertiary-fixed text-on-tertiary-fixed">STATUTORY ENFORCED</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Always dispatch Tier-1 Risk Breaches, Drawdown Violations, and HSM Tamper alerts during quiet hours.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0 ps-11 md:ps-0">
              <label className="relative inline-flex items-center cursor-not-allowed opacity-90">
                <input checked readOnly className="sr-only peer" disabled type="checkbox" />
                <div className="w-11 h-6 bg-primary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-surface-container-lowest after:rounded-full after:h-5 after:w-5"></div>
              </label>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.05)] overflow-hidden">
          <div className="p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-container-low/40">
            <div className="space-y-1">
              <h2 className="font-headline font-bold text-xl text-on-surface">Dispatch Event Matrix</h2>
              <p className="text-xs md:text-sm text-muted-foreground">
                Configure rule routing per category. System-locked events are mandated by Tier-1 regulatory audits.
              </p>
            </div>
            <span className="text-xs text-on-surface-variant flex items-center gap-1.5">
              <PortalIcon name="lock" className="text-[16px] text-outline" />
              Locked by Governance
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-surface-container text-muted-foreground text-xs uppercase font-bold tracking-wider">
                  <th className="py-3.5 px-6 md:px-8 w-2/5">Event Category &amp; Rule</th>
                  <th className="py-3.5 px-4 text-center w-[15%]">Email</th>
                  <th className="py-3.5 px-4 text-center w-[15%]">SMS</th>
                  <th className="py-3.5 px-4 text-center w-[15%]">Push</th>
                  <th className="py-3.5 px-6 md:px-8 text-center w-[15%]">In-App</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {sections.map((section) => (
                  <React.Fragment key={section}>
                    <tr className="bg-surface-container-high/60">
                      <td className="py-3 px-6 md:px-8 font-bold text-xs uppercase tracking-wider text-primary" colSpan={5}>
                        {section}
                      </td>
                    </tr>
                    {MATRIX_RULES.filter((r) => r.section === section).map((rule) => (
                      <tr key={rule.id} className="hover:bg-surface-container-low/60 transition-colors">
                        <td className="py-4 px-6 md:px-8">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-on-surface text-sm">{rule.title}</span>
                            {rule.badge && (
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  rule.badgeTone === "error"
                                    ? "bg-error-container text-error"
                                    : rule.badgeTone === "tertiary"
                                      ? "bg-tertiary-fixed text-on-tertiary-fixed"
                                      : "bg-primary-fixed text-primary-foreground-fixed-variant"
                                }`}
                              >
                                {rule.badge}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">{rule.desc}</p>
                        </td>
                        {(["email", "sms", "push", "inapp"] as ChannelKey[]).map((ch) => {
                          const locked = Boolean(rule.lockedChannels[ch]);
                          const checked = Boolean(matrix[rule.id]?.[ch]);
                          return (
                            <td key={ch} className="py-4 px-4 text-center">
                              {locked ? (
                                <div className="inline-flex items-center justify-center gap-1" title="Required by statutory compliance">
                                  <label className="relative inline-flex items-center cursor-not-allowed opacity-90">
                                    <input checked readOnly disabled className="sr-only peer" type="checkbox" />
                                    <div className="w-9 h-5 bg-primary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4"></div>
                                  </label>
                                  <PortalIcon name="lock" className="text-[14px] text-outline" />
                                </div>
                              ) : (
                                <label className="relative inline-flex items-center cursor-pointer">
                                  <input
                                    checked={checked}
                                    onChange={() => toggleRuleChannel(rule.id, ch)}
                                    className="sr-only peer"
                                    type="checkbox"
                                  />
                                  <div className="w-9 h-5 bg-surface-variant rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                                </label>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 md:p-8 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.05)] space-y-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <PortalIcon name="speed" className="text-primary text-xl" />
                <h2 className="font-headline font-bold text-lg text-on-surface">Frequency &amp; Volumetric Caps</h2>
              </div>
              <p className="text-xs md:text-sm text-muted-foreground">Prevent alert fatigue during market volatility windows by batching high-frequency telemetry.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-surface-container-low space-y-2">
                <label className="text-xs font-semibold text-muted-foreground block" htmlFor="cap-hourly">
                  Max Non-Urgent Alert Rate / Hour
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id="cap-hourly"
                    value={hourlyCap}
                    onChange={(e) => setHourlyCap(Math.max(1, Number(e.target.value) || 1))}
                    className="w-20 px-3 py-1.5 rounded-lg bg-surface font-mono font-bold text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
                    type="number"
                  />
                  <span className="text-xs text-on-surface-variant font-medium">notifications</span>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-surface-container-low space-y-2">
                <label className="text-xs font-semibold text-muted-foreground block" htmlFor="cap-daily">
                  Max Cumulative / 24-Hour Cycle
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id="cap-daily"
                    value={dailyCap}
                    onChange={(e) => setDailyCap(Math.max(1, Number(e.target.value) || 1))}
                    className="w-20 px-3 py-1.5 rounded-lg bg-surface font-mono font-bold text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
                    type="number"
                  />
                  <span className="text-xs text-on-surface-variant font-medium">notifications</span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-6 md:p-8 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.05)] space-y-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <PortalIcon name="analytics" className="text-primary text-xl" />
                <h2 className="font-headline font-bold text-lg text-on-surface">Executive Summaries &amp; Digests</h2>
              </div>
              <p className="text-xs md:text-sm text-muted-foreground">Consolidated analytical reports dispatched directly to verified administrative channels.</p>
            </div>
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-surface-container-low flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-sm font-bold text-on-surface block">Daily Executive Digest Email</span>
                  <p className="text-xs text-muted-foreground leading-relaxed">Dispatched daily at 07:00 UTC. Pass/fail ratios &amp; payout reconciliation balance.</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input checked={dailyDigest} onChange={(e) => setDailyDigest(e.target.checked)} className="sr-only peer" type="checkbox" />
                  <div className="w-11 h-6 bg-surface-variant rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                </label>
              </div>
              <div className="p-4 rounded-xl bg-surface-container-low flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-sm font-bold text-on-surface block">Weekly Platform Health Rollup</span>
                  <p className="text-xs text-muted-foreground leading-relaxed">Dispatched Mondays at 06:00 UTC. SLA uptime &amp; LD4/NY4 latency summary.</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input checked={weeklyRollup} onChange={(e) => setWeeklyRollup(e.target.checked)} className="sr-only peer" type="checkbox" />
                  <div className="w-11 h-6 bg-surface-variant rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 -mx-8 -mb-8 z-40 bg-surface-container-lowest/95 backdrop-blur-md py-4 px-8 shadow-[0_-4px_20px_rgba(46,50,48,0.06)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold shadow-sm ${
                unsavedCount > 0 ? "bg-tertiary-fixed text-on-tertiary-fixed" : "bg-primary/10 text-primary"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${unsavedCount > 0 ? "bg-tertiary animate-pulse" : "bg-primary"}`}></span>
              <span>{unsavedCount > 0 ? `${unsavedCount} unsaved change${unsavedCount === 1 ? "" : "s"}` : "All changes saved"}</span>
            </div>
            <span className="text-xs text-muted-foreground hidden sm:inline-block">Last saved: {lastSavedAt}</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handleDiscardChanges}
              disabled={unsavedCount === 0}
              className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high disabled:opacity-40 text-on-surface text-xs font-semibold transition-all cursor-pointer"
              type="button"
            >
              Discard Changes
            </button>
            <button
              onClick={handleSaveChanges}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground text-xs font-bold transition-all shadow-sm cursor-pointer"
              type="button"
            >
              <PortalIcon name="check_circle" className="text-[16px]" />
              <span>Save Preferences ✓</span>
            </button>
          </div>
        </div>
      </div>

      {so0 && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6">
          <div
            aria-labelledby="alert-dialog-title"
            aria-modal="true"
            className="relative w-full max-w-[550px] bg-surface-container-lowest rounded-2xl shadow-2xl p-7 flex flex-col gap-6 text-on-surface"
            role="alertdialog"
          >
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-tertiary-fixed flex items-center justify-center shrink-0 text-on-tertiary-fixed shadow-sm">
                <PortalIcon name="restore_page" className="text-2xl" fill />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[10px] font-bold tracking-wider uppercase text-on-tertiary-container bg-tertiary-container/30 px-2 py-0.5 rounded-full">
                  System Configuration · Governance Override
                </span>
                <h2 className="font-headline font-semibold text-xl tracking-tight text-on-surface leading-snug mt-1" id="alert-dialog-title">
                  Reset Notification Matrix to System Defaults?
                </h2>
                <p className="text-xs text-on-surface-variant leading-relaxed mt-1">
                  Restores routing rules, volumetric caps (30/hr, 250/day), and quiet hours (23:00–07:00 UTC) while preserving SEC 17a-4 compliance locks.
                </p>
              </div>
            </div>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-on-surface tracking-wide" htmlFor="audit-reason">
                  Reason for Baseline Reset <span className="text-error">*</span>
                </label>
                <select
                  value={resetReason}
                  onChange={(e) => setResetReason(e.target.value)}
                  className="w-full bg-surface-container-low text-on-surface text-xs font-medium rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-sm cursor-pointer"
                  id="audit-reason"
                >
                  <option value="maintenance">Scheduled maintenance / periodic policy audit</option>
                  <option value="misconfigured">Clear misconfigured dispatch rules</option>
                  <option value="transition">Operator transition</option>
                  <option value="directive">Compliance officer directive</option>
                </select>
              </div>
              <label className="flex items-start gap-3 p-2.5 rounded-xl bg-surface-container-low/70 cursor-pointer hover:bg-surface-container transition-colors">
                <input
                  checked={resetAck}
                  onChange={(e) => setResetAck(e.target.checked)}
                  className="mt-0.5 rounded h-4 w-4 accent-primary cursor-pointer"
                  type="checkbox"
                />
                <span className="text-xs text-on-surface select-none leading-relaxed">
                  I confirm the operational impact and understand this resets delivery preferences across all <span className="font-semibold">4 channels</span>.
                </span>
              </label>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
                type="button"
                onClick={() => setSo0(false)}
              >
                Cancel
              </button>
              <button
                disabled={!resetAck}
                className="px-5 py-2.5 rounded-xl text-xs font-bold tracking-tight text-white bg-tertiary hover:opacity-90 disabled:opacity-40 shadow-md transition-all flex items-center gap-2 cursor-pointer"
                type="button"
                onClick={handleConfirmResetDefaults}
              >
                <span>Confirm &amp; Reset to Default Matrix</span>
                <PortalIcon name="restart_alt" className="text-[15px]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {so2 && (
        <div className="fixed inset-0 start-72 top-16 bg-on-surface/40 backdrop-blur-md z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-4xl bg-surface-container-lowest rounded-xl shadow-[0_12px_48px_rgba(46,50,48,0.18)] my-auto overflow-hidden">
            <div className="h-1.5 w-full bg-gradient-to-r from-primary via-primary-container to-tertiary"></div>
            <div className="px-8 pt-7 pb-5 bg-surface-container-lowest flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="inline-flex w-fit items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-[11px] font-bold">
                  ACTIVE DIAGNOSTIC PROBE · TLS 1.3 STRICT
                </span>
                <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight">
                  Dispatch Channel Diagnostic Test — Primary SMTP Gateway
                </h2>
              </div>
              <button
                aria-label="Close dialog"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer"
                type="button"
                onClick={() => setSo2(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="px-8 py-6 bg-surface space-y-6">
              <div className="grid grid-cols-12 gap-5">
                <div className="col-span-12 md:col-span-7 flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-on-surface">Recipient / Test Destination</label>
                  <div className="relative flex items-center">
                    <PortalIcon name="alternate_email" className="absolute start-3.5 text-on-surface-variant text-[18px]" />
                    <input
                      value={smtpTarget}
                      onChange={(e) => setSmtpTarget(e.target.value)}
                      className="w-full bg-surface-container-lowest ps-11 pe-28 py-2.5 rounded-xl text-xs text-on-surface font-semibold focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                      type="text"
                    />
                    <div className="absolute end-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSmtpTarget("ops-oncall@terradesk-institutional.internal")}
                        className="px-2 py-1 rounded-lg text-[10px] font-semibold text-muted-foreground hover:bg-surface-container cursor-pointer"
                      >
                        Alt Ops
                      </button>
                      <button
                        type="button"
                        onClick={() => setSmtpTarget("webhook://siem.terradesk.internal/ingest")}
                        className="px-2 py-1 rounded-lg text-[10px] font-semibold text-muted-foreground hover:bg-surface-container cursor-pointer"
                      >
                        Webhook
                      </button>
                    </div>
                  </div>
                </div>
                <div className="col-span-12 md:col-span-5 flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-on-surface">Synthetic Alert Severity Level</label>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-surface-container text-xs">
                    {(
                      [
                        { id: "info", label: "Info Probe" },
                        { id: "warning", label: "Warning Sim" },
                        { id: "critical", label: "Critical" },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSmtpSeverity(s.id)}
                        className={`py-2 text-center rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          smtpSeverity === s.id
                            ? s.id === "critical"
                              ? "bg-error-container text-destructive-foreground-container shadow-xs"
                              : "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:bg-surface-container-high"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="col-span-12">
                  <label className="flex items-center gap-3 p-3 rounded-xl bg-surface-container-lowest shadow-xs cursor-pointer">
                    <input
                      checked={includeHeaders}
                      onChange={(e) => setIncludeHeaders(e.target.checked)}
                      className="w-4 h-4 rounded accent-primary cursor-pointer"
                      type="checkbox"
                    />
                    <span className="text-xs font-bold text-on-surface">
                      Include Raw Diagnostic Headers (X-Terra-Trace-ID &amp; Ed25519 signature)
                    </span>
                  </label>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-surface-container-low font-mono text-xs text-on-surface">
                <div>{`"trace_id": "${smtpTraceId}", "severity": "${smtpSeverity}", "round_trip_ms": ${smtpLatency}`}</div>
              </div>
            </div>
            <div className="px-8 py-5 bg-surface-container-lowest flex items-center justify-between flex-wrap gap-3">
              <span className="text-xs text-muted-foreground font-mono">AUD-2025-0419-SES</span>
              <div className="flex items-center gap-3">
                <button
                  className="px-5 py-2.5 rounded-xl bg-surface-container text-xs font-bold text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
                  type="button"
                  onClick={() => setSo2(false)}
                >
                  Close
                </button>
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container-low text-xs font-bold text-on-surface hover:bg-surface-container-high flex items-center gap-2 cursor-pointer"
                  type="button"
                  onClick={handleCopySmtpTrace}
                >
                  <PortalIcon name="content_copy" className="text-[16px]" />
                  <span>Copy Diagnostic Trace (.json)</span>
                </button>
                <button
                  onClick={handleRerunSmtpProbe}
                  className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 shadow-sm flex items-center gap-2 cursor-pointer"
                  type="button"
                >
                  <PortalIcon name="sync" className="text-[18px]" />
                  <span>Dispatch Probe Again</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so3 && (
        <div className="fixed inset-0 top-16 start-72 z-50 flex items-center justify-center p-4 sm:p-6 bg-inverse-surface/60 backdrop-blur-sm">
          <div
            aria-labelledby="modal-headline"
            aria-modal="true"
            className="relative w-full max-w-[640px] bg-surface-container-lowest rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[calc(100vh-6rem)]"
            role="dialog"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-primary via-primary-container to-tertiary"></div>
            <div className="p-6 pb-4 flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-on-primary-container text-primary text-[10px] font-bold uppercase">
                  CHANNEL DIAGNOSTICS &amp; TEST PING
                </span>
                <h2 className="text-xl font-headline font-semibold text-on-surface tracking-tight" id="modal-headline">
                  Dispatch Test Diagnostic Ping
                </h2>
              </div>
              <button
                aria-label="Close dialog"
                className="p-1.5 rounded-xl text-on-surface-variant hover:bg-surface-container cursor-pointer"
                type="button"
                onClick={() => setSo3(false)}
              >
                <PortalIcon name="close" className="text-xl" />
              </button>
            </div>
            <div className="px-6 py-2 overflow-y-auto space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: "email", label: "Email Rail", sub: "SES Relay", icon: "mail" },
                    { id: "sms", label: "SMS Ingress", sub: "Twilio E.164", icon: "sms" },
                    { id: "push", label: "APNs Push", sub: "iOS + macOS", icon: "notifications_active" },
                    { id: "inapp", label: "In-App Bus", sub: "WS Stream", icon: "hub" },
                  ] as const
                ).map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setPingChannel(ch.id)}
                    className={`flex flex-col items-start p-3 rounded-xl text-left transition-all cursor-pointer ${
                      pingChannel === ch.id ? "bg-surface-container ring-2 ring-primary shadow-sm" : "bg-surface-container-low hover:bg-surface-container"
                    }`}
                  >
                    <PortalIcon name={ch.icon} className={`text-base mb-2 ${pingChannel === ch.id ? "text-primary" : "text-muted-foreground"}`} />
                    <span className="text-xs font-bold text-on-surface">{ch.label}</span>
                    <span className="text-[10px] text-on-surface-variant font-mono">{ch.sub}</span>
                  </button>
                ))}
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-on-surface uppercase tracking-wider">Diagnostic Payload Severity</label>
                {(
                  [
                    { id: "sev3", label: "Informational Heartbeat", tag: "SEV-3" },
                    { id: "sev2", label: "Simulated Margin Warning", tag: "SEV-2" },
                    { id: "sev1", label: "Mock Kill-Switch Breached Tripwire", tag: "SEV-1 Critical" },
                  ] as const
                ).map((sev) => (
                  <label
                    key={sev.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <input
                        checked={pingSeverity === sev.id}
                        onChange={() => setPingSeverity(sev.id)}
                        className="accent-primary h-4 w-4 cursor-pointer"
                        name="payload_severity"
                        type="radio"
                      />
                      <span className="text-xs font-bold text-on-surface">{sev.label}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-surface-container text-primary">{sev.tag}</span>
                  </label>
                ))}
              </div>
              <div className="p-4 rounded-xl bg-surface-container-high space-y-2 text-xs font-mono">
                <div className="flex justify-between">
                  <span className="font-bold uppercase">Trace: {pingTrace}</span>
                  <span className="text-primary font-bold">ACK {pingAckMs}</span>
                </div>
                <div>250 2.0.0 Ok · Channel {pingChannel.toUpperCase()} verified cleanly.</div>
              </div>
            </div>
            <div className="p-6 pt-4 bg-surface-container-lowest flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
              <button
                onClick={() => {
                  setSo3(false);
                  navigate("audit-log");
                }}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 cursor-pointer"
                type="button"
              >
                <PortalIcon name="analytics" className="text-[16px] text-muted-foreground" />
                <span>View Gateway Telemetry Logs</span>
              </button>
              <div className="w-full sm:w-auto flex items-center gap-2.5 justify-end">
                <button
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                  type="button"
                  onClick={() => setSo3(false)}
                >
                  Close
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  type="button"
                  onClick={handleSendTestPing}
                >
                  <span>Send Test Diagnostic Ping</span>
                  <PortalIcon name="bolt" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
