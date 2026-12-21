"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";

type SeverityTier = "Critical" | "Warning" | "Info" | "Muted";

interface ActionMapping {
  id: string;
  module: "Trading" | "Portfolio" | "Checkout" | "Compliance" | "AI" | "Settings";
  moduleLabel: string;
  action: string;
  defaultTier: SeverityTier;
  tier: SeverityTier;
  justification: string;
}

interface EscalationRule {
  id: string;
  priorityBadge: string;
  priorityClass: string;
  title: string;
  targetModule: string;
  actionTrigger: string;
  severityMatch: string;
  dispatchTarget: string;
  endpointAlias: string;
  cooldownMins: number;
  conditionSummary: string;
  enabled: boolean;
}

interface ResponseChannel {
  id: string;
  name: string;
  status: string;
  icon: string;
  iconBg: string;
  line1Label: string;
  line1Val: string;
  line2: string;
}

const INITIAL_MAPPINGS: ActionMapping[] = [
  { id: "m1", module: "Portfolio", moduleLabel: "Portfolio & Risk", action: "DAILY_DD_BREACH", defaultTier: "Critical", tier: "Critical", justification: "Immediate financial capital loss exposure; liquidates trader desk slots." },
  { id: "m2", module: "Portfolio", moduleLabel: "Portfolio & Risk", action: "MAX_DD_BREACH", defaultTier: "Critical", tier: "Critical", justification: "Maximum account loss envelope triggered. Mandates real-time MT5 account suspension." },
  { id: "m3", module: "Trading", moduleLabel: "Trading & Capital", action: "RISK_RULE_UPDATE", defaultTier: "Warning", tier: "Warning", justification: "Calibration threshold modified by desk risk managers; requires dual sign-off." },
  { id: "m4", module: "Settings", moduleLabel: "Settings & Audit", action: "HSM_KEY_ROTATED", defaultTier: "Critical", tier: "Critical", justification: "Root hardware enclave encryption keys cycled. Level 4 SecOps oversight." },
  { id: "m5", module: "Settings", moduleLabel: "Settings & Audit", action: "CREDENTIALS_ROTATED", defaultTier: "Warning", tier: "Critical", justification: "Elevated from Warning to Critical to enforce zero-trust session termination." },
  { id: "m6", module: "Checkout", moduleLabel: "Checkout & Revenue", action: "PAYOUT_REVERSED", defaultTier: "Warning", tier: "Warning", justification: "Ledger reversal of funded trader profit split. Triggers finance alert." },
  { id: "m7", module: "Compliance", moduleLabel: "Compliance & KYC", action: "AML_SANCTION_HIT", defaultTier: "Critical", tier: "Critical", justification: "OFAC / FinCEN watchlist correlation identified on payout recipient." },
  { id: "m8", module: "AI", moduleLabel: "AI & Intelligence", action: "MODEL_CONFIG_CHANGED", defaultTier: "Info", tier: "Warning", justification: "Predictive trader risk grading weights updated. Supervised run." },
  { id: "m9", module: "Compliance", moduleLabel: "Compliance & KYC", action: "TRADER_SUSPENDED", defaultTier: "Warning", tier: "Warning", justification: "Account lock due to unauthorized geographic IP or spoofing behavior." },
  { id: "m10", module: "Settings", moduleLabel: "Settings & Audit", action: "API_KEY_GENERATED", defaultTier: "Info", tier: "Info", justification: "Scoped institutional read token issued. Automated 90-day expiry attached." },
  { id: "m11", module: "Trading", moduleLabel: "Trading & Capital", action: "BRIDGE_FAILOVER", defaultTier: "Critical", tier: "Critical", justification: "Primary LP FIX drop-copy session migrated to hot standby gateway." },
  { id: "m12", module: "Checkout", moduleLabel: "Checkout & Revenue", action: "PSP_WEBHOOK_RETRY", defaultTier: "Info", tier: "Info", justification: "Stripe settlement webhook queued for automatic exponential retry." },
];

const INITIAL_RULES: EscalationRule[] = [
  {
    id: "RULE-ESC-001",
    priorityBadge: "P1 CRITICAL",
    priorityClass: "bg-error-container text-destructive-foreground-container",
    title: "Daily Drawdown Limit Breach",
    targetModule: "Portfolio & Risk",
    actionTrigger: "DAILY_DD_BREACH",
    severityMatch: ">= Critical (P1)",
    dispatchTarget: "PagerDuty Enterprise",
    endpointAlias: "Prop Desk Commander",
    cooldownMins: 0,
    conditionSummary: "Action == DAILY_DD_BREACH & Severity >= Critical",
    enabled: true,
  },
  {
    id: "RULE-ESC-002",
    priorityBadge: "P1 CRITICAL",
    priorityClass: "bg-error-container text-destructive-foreground-container",
    title: "Secret & Credential Mutation",
    targetModule: "Settings & Audit",
    actionTrigger: "CREDENTIALS_ROTATED",
    severityMatch: ">= Critical (P1)",
    dispatchTarget: "Slack War Room",
    endpointAlias: "#security-war-room",
    cooldownMins: 5,
    conditionSummary: "Action == CREDENTIALS_ROTATED & Source != Vault",
    enabled: true,
  },
  {
    id: "RULE-ESC-003",
    priorityBadge: "P2 WARNING",
    priorityClass: "bg-tertiary-fixed text-on-tertiary-container",
    title: "Payout Clawback & Ledger Reversal",
    targetModule: "Checkout & Revenue",
    actionTrigger: "PAYOUT_REVERSED",
    severityMatch: ">= Warning (P2)",
    dispatchTarget: "SecOps Email",
    endpointAlias: "compliance-officer@terradesk.io",
    cooldownMins: 15,
    conditionSummary: "Action == PAYOUT_REVERSED & Amount > $10,000",
    enabled: true,
  },
  {
    id: "RULE-ESC-004",
    priorityBadge: "P2 WARNING",
    priorityClass: "bg-tertiary-fixed text-on-tertiary-container",
    title: "Risk Threshold Modification",
    targetModule: "Trading & Execution",
    actionTrigger: "RISK_RULE_UPDATE",
    severityMatch: ">= Warning (P2)",
    dispatchTarget: "Slack War Room",
    endpointAlias: "#risk-governance",
    cooldownMins: 10,
    conditionSummary: "Action == RISK_RULE_UPDATE",
    enabled: true,
  },
  {
    id: "RULE-ESC-005",
    priorityBadge: "P3 INFO/SIEM",
    priorityClass: "bg-surface-container-highest text-muted-foreground",
    title: "High-Risk AML Sanction Hit",
    targetModule: "Compliance & KYC",
    actionTrigger: "AML_SANCTION_HIT",
    severityMatch: "All Tiers (P1-P4)",
    dispatchTarget: "SIEM Webhook",
    endpointAlias: "Splunk Cloud",
    cooldownMins: 1,
    conditionSummary: "Action == AML_SANCTION_HIT",
    enabled: true,
  },
];

const INITIAL_CHANNELS: ResponseChannel[] = [
  { id: "ch1", name: "PagerDuty Enterprise", status: "P1 Trigger Ready", icon: "notifications_active", iconBg: "bg-primary-fixed/50 text-primary", line1Label: "Key", line1Val: "pd_live_94102948…", line2: "Service: TerraDesk Prop Ops High-Urgency" },
  { id: "ch2", name: "Slack Security War Room", status: "2 Webhooks Active", icon: "forum", iconBg: "bg-surface-container-highest text-muted-foreground", line1Label: "Channels", line1Val: "#ops-risk, #secops", line2: "URL: hooks.slack.com/services/T0…" },
  { id: "ch3", name: "SecOps & Compliance Email", status: "5 Recipients Bound", icon: "mail", iconBg: "bg-surface-container-highest text-muted-foreground", line1Label: "Lead", line1Val: "compliance-ops@terradesk.io", line2: "Sub: [TerraDesk ALERT: {SEV}]" },
  { id: "ch4", name: "Splunk Cloud SIEM Webhook", status: "mTLS Authenticated", icon: "terminal", iconBg: "bg-tertiary-fixed/40 text-tertiary", line1Label: "Host", line1Val: "siem-collector.terradesk.internal", line2: "Auth: HMAC-SHA256 Validated" },
];

function tierSelectClass(tier: SeverityTier) {
  if (tier === "Critical") return "bg-error-container text-destructive-foreground-container";
  if (tier === "Warning") return "bg-tertiary-fixed text-on-tertiary-container";
  return "bg-surface-container-highest text-on-surface-variant";
}

export function AuditSeverityPolicyStitchPage() {
  const [mappings, setMappings] = React.useState<ActionMapping[]>(INITIAL_MAPPINGS);
  const [rules, setRules] = React.useState<EscalationRule[]>(INITIAL_RULES);
  const [channels, setChannels] = React.useState<ResponseChannel[]>(INITIAL_CHANNELS);

  // Filters & pagination
  const [searchQuery, setSearchQuery] = React.useState("");
  const [moduleFilter, setModuleFilter] = React.useState("all");
  const [page, setPage] = React.useState(1);
  const pageSize = 8;

  // Modals & Drawers
  const [simulateOpen, setSimulateOpen] = React.useState(false);
  const [simPayload, setSimPayload] = React.useState("DAILY_DD_BREACH");
  const [simResult, setSimResult] = React.useState<{
    ruleTitle: string;
    routePath: string;
    latency: string;
  } | null>(null);

  const [ruleSheetOpen, setRuleSheetOpen] = React.useState(false);
  const [editingRuleId, setEditingRuleId] = React.useState<string | null>(null);
  const [ruleModule, setRuleModule] = React.useState("Portfolio & Risk");
  const [ruleTrigger, setRuleTrigger] = React.useState("DAILY_DD_BREACH");
  const [ruleMatch, setRuleMatch] = React.useState(">= Critical (P1)");
  const [ruleTarget, setRuleTarget] = React.useState("PagerDuty Enterprise");
  const [ruleEndpoint, setRuleEndpoint] = React.useState("#ops-incident-war-room");
  const [ruleCooldown, setRuleCooldown] = React.useState(15);

  const [deleteRuleTarget, setDeleteRuleTarget] = React.useState<EscalationRule | null>(null);
  const [deleteReason, setDeleteReason] = React.useState(
    "Decommissioning P1 PagerDuty rule in favor of unified Slack incident router rule #ESC-084 approved by Risk Committee.",
  );
  const [deleteAck, setDeleteAck] = React.useState(true);

  const [editingChannel, setEditingChannel] = React.useState<ResponseChannel | null>(null);
  const [channelVal, setChannelVal] = React.useState("");

  useEscapeKey(Boolean(deleteRuleTarget) || Boolean(editingChannel) || ruleSheetOpen || simulateOpen, () => {
    if (deleteRuleTarget) setDeleteRuleTarget(null);
    else if (editingChannel) setEditingChannel(null);
    else if (ruleSheetOpen) setRuleSheetOpen(false);
    else if (simulateOpen) setSimulateOpen(false);
  });

  const filteredMappings = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mappings.filter((m) => {
      if (moduleFilter !== "all" && m.module !== moduleFilter) return false;
      if (q && !`${m.action} ${m.moduleLabel} ${m.justification}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [mappings, searchQuery, moduleFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMappings.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedMappings = filteredMappings.slice((safePage - 1) * pageSize, safePage * pageSize);

  const criticalCount = 19 + mappings.filter((m) => m.tier === "Critical").length;
  const warningCount = 54 + mappings.filter((m) => m.tier === "Warning").length;
  const activeRuleCount = 137 + rules.filter((r) => r.enabled).length;

  const openRuleModal = (rule: EscalationRule | null) => {
    if (rule) {
      setEditingRuleId(rule.id);
      setRuleModule(rule.targetModule);
      setRuleTrigger(rule.actionTrigger);
      setRuleMatch(rule.severityMatch);
      setRuleTarget(rule.dispatchTarget);
      setRuleEndpoint(rule.endpointAlias);
      setRuleCooldown(rule.cooldownMins);
    } else {
      setEditingRuleId(null);
      setRuleModule("Portfolio & Risk");
      setRuleTrigger("DAILY_DD_BREACH");
      setRuleMatch(">= Critical (P1)");
      setRuleTarget("PagerDuty Enterprise");
      setRuleEndpoint("#ops-incident-war-room");
      setRuleCooldown(15);
    }
    setRuleSheetOpen(true);
  };

  const handleCommitRule = () => {
    if (!ruleEndpoint.trim()) {
      toast({
        title: "Endpoint Alias Required",
        description: "Provide a Slack channel, email, or service alias for this rule.",
        variant: "destructive",
      });
      return;
    }
    const isP1 = ruleMatch.includes("P1");
    const isP2 = ruleMatch.includes("P2");
    const badge = isP1 ? "P1 CRITICAL" : isP2 ? "P2 WARNING" : "P3 INFO/SIEM";
    const pClass = isP1
      ? "bg-error-container text-destructive-foreground-container"
      : isP2
        ? "bg-tertiary-fixed text-on-tertiary-container"
        : "bg-surface-container-highest text-muted-foreground";

    if (editingRuleId) {
      setRules((prev) =>
        prev.map((r) =>
          r.id === editingRuleId
            ? {
                ...r,
                priorityBadge: badge,
                priorityClass: pClass,
                targetModule: ruleModule,
                actionTrigger: ruleTrigger,
                severityMatch: ruleMatch,
                dispatchTarget: ruleTarget,
                endpointAlias: ruleEndpoint.trim(),
                cooldownMins: ruleCooldown,
                conditionSummary: `Action == ${ruleTrigger} & Match ${ruleMatch}`,
              }
            : r,
        ),
      );
      recordAudit("escalation_rule_updated", "EscalationRule", editingRuleId, {
        trigger: ruleTrigger,
        target: ruleTarget,
      });
      toast({ title: `Updated ${editingRuleId}`, description: `Escalation target set to ${ruleTarget}.` });
    } else {
      const nextId = `RULE-ESC-${String(rules.length + 1).padStart(3, "0")}`;
      const created: EscalationRule = {
        id: nextId,
        priorityBadge: badge,
        priorityClass: pClass,
        title: `${ruleTrigger.replace(/_/g, " ")} Escalation`,
        targetModule: ruleModule,
        actionTrigger: ruleTrigger,
        severityMatch: ruleMatch,
        dispatchTarget: ruleTarget,
        endpointAlias: ruleEndpoint.trim(),
        cooldownMins: ruleCooldown,
        conditionSummary: `Action == ${ruleTrigger}`,
        enabled: true,
      };
      setRules((prev) => [created, ...prev]);
      recordAudit("escalation_rule_created", "EscalationRule", nextId, {
        trigger: ruleTrigger,
        target: ruleTarget,
      });
      toast({ title: `Created ${nextId}`, description: `Rule bound to ${ruleTarget} (${ruleEndpoint.trim()}).` });
    }
    setRuleSheetOpen(false);
  };

  const handleConfirmDeleteRule = () => {
    if (!deleteRuleTarget) return;
    if (!deleteAck || !deleteReason.trim()) {
      toast({
        title: "Supervisory Sign-Off Required",
        description: "Confirm desk approval and enter a decommissioning justification.",
        variant: "destructive",
      });
      return;
    }
    setRules((prev) => prev.filter((r) => r.id !== deleteRuleTarget.id));
    recordAudit("escalation_rule_deleted", "EscalationRule", deleteRuleTarget.id, {
      title: deleteRuleTarget.title,
      reason: deleteReason.trim(),
    });
    toast({
      title: `${deleteRuleTarget.id} Removed`,
      description: `${deleteRuleTarget.title} removed from active escalation dispatch.`,
    });
    setDeleteRuleTarget(null);
  };

  const handleSavePolicies = () => {
    recordAudit("severity_policies_saved", "SeverityPolicy", "v4.19", {
      criticalCount,
      warningCount,
      activeRules: rules.filter((r) => r.enabled).length,
    });
    toast({
      title: "Severity Policies Committed",
      description: `Signed policy matrix (${activeRuleCount} rules) anchored to Hardware KMS Vault #LD4-SEV-01.`,
    });
  };

  const handleDownloadProofSig = () => {
    const proof = {
      blockHash: "0x4e29c81092a4c901f4",
      hardwareTimestamp: new Date().toISOString(),
      standard: "SEC Rule 17a-4(f) & FINRA Rule 4511",
      activeEscalationRules: rules.filter((r) => r.enabled).map((r) => r.id),
      mappingsCount: mappings.length,
    };
    const blob = new Blob([JSON.stringify(proof, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "severity-policy-attestation.sig.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordAudit("policy_proof_downloaded", "SeverityPolicy", "proof", {});
    toast({ title: "Proof Downloaded", description: "severity-policy-attestation.sig.json saved." });
  };

  const handleRunSimulation = () => {
    const matched = rules.find((r) => r.actionTrigger === simPayload) ?? rules[0];
    setSimResult({
      ruleTitle: matched ? `${matched.id}: ${matched.title}` : `Policy Match: ${simPayload}`,
      routePath: matched ? `${matched.dispatchTarget} → ${matched.endpointAlias}` : "PagerDuty API → Desk Commander",
      latency: "202 Accepted (0.42ms)",
    });
    recordAudit("severity_rule_simulated", "SeverityPolicy", simPayload, { dryRun: true });
    toast({
      title: "Dry-Run Simulation Passed",
      description: `${simPayload} matched ${matched?.dispatchTarget ?? "PagerDuty"} in 0.42ms.`,
    });
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="w-full bg-surface-container-high px-8 py-2.5 flex flex-wrap items-center justify-between text-[11px] text-on-surface-variant font-medium tracking-tight">
          <div className="flex items-center gap-3 overflow-hidden text-ellipsis whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-primary">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              SEC Rule 17a-4 &amp; FINRA 4511 Enforcement
            </span>
            <span className="text-muted-foreground/60 font-light">·</span>
            <span className="hidden md:inline">Zero-Trust Incident Routing</span>
            <span className="text-muted-foreground/60 font-light hidden md:inline">·</span>
            <span className="hidden lg:inline">PTP IEEE 1588v2 Atomic Clock (±84ns)</span>
            <span className="text-muted-foreground/60 font-light hidden lg:inline">·</span>
            <span className="hidden xl:inline">Hardware KMS Vault #LD4-SEV-01</span>
            <span className="text-muted-foreground/60 font-light hidden xl:inline">·</span>
            <span className="font-mono text-[10px] text-muted-foreground">Merkle Root: 0x8b37…9e41</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed font-bold text-[10px] tracking-wide uppercase shadow-sm">
              Severity Policies Live (v4.19)
            </span>
          </div>
        </div>

        <div className="px-8 py-8 space-y-8 max-w-[1600px] w-full mx-auto">
          <div className="flex flex-col gap-2">
            <nav className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              <span>Operations</span>
              <PortalIcon name="chevron_right" className="text-[14px]" />
              <span>Settings &amp; Audit</span>
              <PortalIcon name="chevron_right" className="text-[14px]" />
              <span className="text-primary font-bold">Severity &amp; Policy Configuration</span>
            </nav>

            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 pt-2">
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-2xl bg-primary-fixed/40 flex items-center justify-center text-primary shadow-sm shrink-0">
                  <PortalIcon name="verified_user" className="text-[32px]" />
                </div>
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="font-headline text-3xl font-bold tracking-tight text-on-surface">
                      Severity &amp; Policy Configuration
                    </h1>
                    <span className="px-2 py-0.5 rounded-md bg-surface-container-highest text-muted-foreground text-[11px] font-bold uppercase tracking-wider">
                      Console View: Level 4
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground leading-relaxed max-w-3xl">
                    Tune operational action severity weights, configure real-time multi-channel escalation rule triggers,
                    and manage incident dispatch endpoints across institutional prop operations.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSimResult(null);
                    setSimulateOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-sm transition-all duration-200 flex items-center gap-2 shadow-sm hover:scale-[1.01] active:scale-[0.99]"
                >
                  <PortalIcon name="bolt" className="text-[18px] text-tertiary" />
                  <span>Simulate Rule Event</span>
                </button>
                <button
                  type="button"
                  onClick={handleSavePolicies}
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/95 text-primary-foreground font-semibold text-sm transition-all duration-200 flex items-center gap-2 shadow-md hover:shadow-lg active:scale-[0.99]"
                >
                  <PortalIcon name="check_circle" className="text-[18px]" />
                  <span>Save Policies</span>
                  <span className="ms-1.5 px-2 py-0.5 rounded-full bg-on-primary/20 text-primary-foreground text-[10px] font-bold uppercase tracking-wider">
                    P-Guard
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Critical Rules</span>
                <span className="w-8 h-8 rounded-lg bg-error-container/60 text-error flex items-center justify-center">
                  <PortalIcon name="emergency" className="text-[18px]" />
                </span>
              </div>
              <div className="my-3">
                <div className="text-2xl font-bold font-headline text-on-surface">{criticalCount} Actions</div>
                <div className="text-xs font-semibold text-primary flex items-center gap-1 mt-1">
                  <PortalIcon name="trending_up" className="text-[14px]" />
                  <span>+3 calibrated this month</span>
                </div>
              </div>
              <div className="pt-2 text-[11px] text-muted-foreground flex items-center justify-between">
                <span className="font-medium">P1 Escalation Dispatch</span>
                <span className="px-2 py-0.5 rounded bg-error-container/40 text-destructive-foreground-container font-bold text-[10px]">
                  Active
                </span>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Warning Rules</span>
                <span className="w-8 h-8 rounded-lg bg-tertiary-fixed/60 text-tertiary flex items-center justify-center">
                  <PortalIcon name="warning" className="text-[18px]" />
                </span>
              </div>
              <div className="my-3">
                <div className="text-2xl font-bold font-headline text-on-surface">{warningCount} Actions</div>
                <div className="text-xs font-semibold text-muted-foreground flex items-center gap-1 mt-1">
                  <PortalIcon name="schedule" className="text-[14px]" />
                  <span>Tier 2 Notifications Bound</span>
                </div>
              </div>
              <div className="pt-2 text-[11px] text-muted-foreground flex items-center justify-between">
                <span className="font-medium">Standard Incident Delay</span>
                <span className="font-mono text-[10px] font-bold text-on-surface">15m Cooldown</span>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Escalation Channels</span>
                <span className="w-8 h-8 rounded-lg bg-primary-fixed/50 text-primary flex items-center justify-center">
                  <PortalIcon name="hub" className="text-[18px]" />
                </span>
              </div>
              <div className="my-3">
                <div className="text-2xl font-bold font-headline text-on-surface">
                  {channels.length} Active Endpoints
                </div>
                <div className="text-xs font-medium text-muted-foreground truncate mt-1">PagerDuty, Slack, SIEM &amp; SecOps</div>
              </div>
              <div className="pt-2 text-[11px] text-muted-foreground flex items-center justify-between">
                <span className="font-medium">Cluster Handshake</span>
                <span className="text-primary font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                  100% Healthy
                </span>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Active Policies</span>
                <span className="w-8 h-8 rounded-lg bg-surface-container-highest text-on-surface flex items-center justify-center">
                  <PortalIcon name="rule_folder" className="text-[18px]" />
                </span>
              </div>
              <div className="my-3">
                <div className="text-2xl font-bold font-headline text-on-surface">{activeRuleCount} Rules Bound</div>
                <div className="text-xs font-semibold text-primary flex items-center gap-1 mt-1">
                  <PortalIcon name="task_alt" className="text-[14px]" />
                  <span>100% Policy Coverage</span>
                </div>
              </div>
              <div className="pt-2 text-[11px] text-muted-foreground flex items-center justify-between">
                <span className="font-medium">Unmapped Vectors</span>
                <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface font-mono font-bold text-[10px]">
                  Zero (0)
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
            <div className="xl:col-span-7 space-y-6">
              <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-primary" />
                      <h2 className="font-headline text-xl font-bold text-on-surface">Action → Severity Mapping</h2>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Map raw platform events and audit mutations to standardized operational severity tiers.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative w-48 md:w-56">
                      <PortalIcon name="search" className="absolute start-3 top-2.5 text-[18px] text-muted-foreground" />
                      <input
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setPage(1);
                        }}
                        className="w-full ps-9 pe-3 py-1.5 bg-surface-container-low rounded-xl text-xs text-on-surface placeholder:text-muted-foreground focus:outline-none focus:bg-surface-container"
                        placeholder="Filter actions..."
                        type="text"
                      />
                    </div>
                    <select
                      value={moduleFilter}
                      onChange={(e) => {
                        setModuleFilter(e.target.value);
                        setPage(1);
                      }}
                      aria-label="Filter mappings by module"
                      className="px-2.5 py-1.5 bg-surface-container-low text-xs font-semibold text-on-surface rounded-xl focus:outline-none cursor-pointer"
                    >
                      <option value="all">All Modules</option>
                      <option value="Trading">Trading &amp; Exec</option>
                      <option value="Portfolio">Portfolio &amp; Risk</option>
                      <option value="Checkout">Checkout &amp; Rev</option>
                      <option value="Compliance">Compliance &amp; KYC</option>
                      <option value="AI">AI &amp; Intel</option>
                      <option value="Settings">Settings &amp; Audit</option>
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-start">
                    <thead>
                      <tr className="bg-surface-container-low text-muted-foreground text-[11px] font-bold uppercase tracking-wider rounded-xl">
                        <th className="py-3 px-4 rounded-s-xl">Module</th>
                        <th className="py-3 px-3">Action Signature</th>
                        <th className="py-3 px-3">Default</th>
                        <th className="py-3 px-3">Configured Tier</th>
                        <th className="py-3 px-4 rounded-e-xl">Audit Justification</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-container-low text-xs">
                      {pagedMappings.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-muted-foreground">
                            No action signatures match your filter.
                          </td>
                        </tr>
                      ) : (
                        pagedMappings.map((row) => (
                          <tr key={row.id} className="hover:bg-surface-container-low/60 transition-colors">
                            <td className="py-3.5 px-4 font-semibold text-on-surface whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-md bg-surface-container-high text-[10px] text-muted-foreground font-bold">
                                {row.moduleLabel}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 font-mono font-bold text-on-surface text-[11px]">{row.action}</td>
                            <td className="py-3.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${tierSelectClass(row.defaultTier)}`}
                              >
                                {row.defaultTier}
                              </span>
                            </td>
                            <td className="py-3.5 px-3">
                              <select
                                value={row.tier}
                                onChange={(e) => {
                                  const nextTier = e.target.value as SeverityTier;
                                  setMappings((prev) =>
                                    prev.map((item) => (item.id === row.id ? { ...item, tier: nextTier } : item)),
                                  );
                                  toast({
                                    title: `${row.action} → ${nextTier}`,
                                    description: "Click Save Policies to sign and commit change.",
                                  });
                                }}
                                aria-label={`Configured tier for ${row.action}`}
                                className={`px-2.5 py-1 rounded-lg font-bold text-xs cursor-pointer focus:outline-none ${tierSelectClass(row.tier)}`}
                              >
                                <option value="Critical">Critical</option>
                                <option value="Warning">Warning</option>
                                <option value="Info">Info</option>
                                <option value="Muted">Muted</option>
                              </select>
                            </td>
                            <td className="py-3.5 px-4 text-muted-foreground leading-tight text-[11px]">{row.justification}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 pt-3 flex items-center justify-between text-xs text-muted-foreground border-t border-surface-container-low">
                  <span className="font-medium">
                    Showing {pagedMappings.length} of {filteredMappings.length} Matching Action Mappings
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface font-semibold text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Previous
                    </button>
                    <span className="px-2 py-1 font-bold text-primary">
                      {safePage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="px-3 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface font-semibold text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="xl:col-span-5 space-y-6">
              <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm">
                <div className="flex items-center justify-between pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-tertiary" />
                      <h2 className="font-headline text-lg font-bold text-on-surface">
                        Automated Escalation Rule Chains
                      </h2>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Conditioned trigger rules dispatching to incident responders.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openRuleModal(null)}
                    className="px-3 py-1.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-primary font-bold text-xs transition-colors flex items-center gap-1 shadow-sm"
                  >
                    <PortalIcon name="add" className="text-[16px]" />
                    <span>Add Rule</span>
                  </button>
                </div>

                <div className="space-y-3.5">
                  {rules.map((rule) => (
                    <div
                      key={rule.id}
                      className="p-3.5 rounded-xl bg-surface-container-low/70 hover:bg-surface-container-low transition-colors space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${rule.priorityClass}`}>
                            {rule.priorityBadge}
                          </span>
                          <span className="text-xs font-bold text-on-surface">{rule.title}</span>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            checked={rule.enabled}
                            onChange={() => {
                              setRules((prev) =>
                                prev.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)),
                              );
                              toast({
                                title: `${rule.id} ${rule.enabled ? "Paused" : "Armed"}`,
                                description: `${rule.title} dispatch updated.`,
                              });
                            }}
                            aria-label={`Toggle ${rule.title}`}
                            className="sr-only peer"
                            type="checkbox"
                          />
                          <div className="w-8 h-4.5 bg-surface-variant rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-primary" />
                        </label>
                      </div>
                      <div className="text-[11px] font-mono bg-surface-container-lowest/80 p-2 rounded-lg text-muted-foreground space-y-0.5">
                        <div>
                          <span className="text-muted-foreground font-sans font-semibold">IF:</span> {rule.conditionSummary}
                        </div>
                        <div>
                          <span className="text-muted-foreground font-sans font-semibold">TARGET:</span> {rule.dispatchTarget} (
                          {rule.endpointAlias})
                        </div>
                        <div className="flex items-center justify-between pt-1 text-[10px] font-sans">
                          <span className="text-tertiary font-bold flex items-center gap-1">
                            <PortalIcon name="flash_on" className="text-[12px]" />
                            Cooldown: {rule.cooldownMins === 0 ? "0 mins (Immediate)" : `${rule.cooldownMins} mins`}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openRuleModal(rule)}
                              aria-label={`Edit ${rule.id}`}
                              className="p-1 text-muted-foreground hover:text-on-surface"
                            >
                              <PortalIcon name="edit" className="text-[14px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteRuleTarget(rule)}
                              aria-label={`Delete ${rule.id}`}
                              className="p-1 text-muted-foreground hover:text-error"
                            >
                              <PortalIcon name="delete" className="text-[14px]" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm">
                <div className="flex items-center justify-between pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-primary" />
                      <h2 className="font-headline text-lg font-bold text-on-surface">
                        Notification &amp; Incident Response Channels
                      </h2>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Manage authenticated webhooks, integration API keys, and distribution lists.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {channels.map((ch) => (
                    <div
                      key={ch.id}
                      className="p-4 rounded-xl bg-surface-container-low flex flex-col justify-between space-y-3"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${ch.iconBg}`}>
                            <PortalIcon name={ch.icon} className="text-[18px]" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-on-surface">{ch.name}</h3>
                            <div className="flex items-center gap-1.5 text-[10px] text-primary font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                              <span>{ch.status}</span>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingChannel(ch);
                            setChannelVal(ch.line1Val);
                          }}
                          aria-label={`Configure ${ch.name}`}
                          className="p-1 rounded text-muted-foreground hover:text-on-surface"
                        >
                          <PortalIcon name="tune" className="text-[16px]" />
                        </button>
                      </div>
                      <div className="text-[11px] text-muted-foreground space-y-1">
                        <div className="truncate">
                          <span className="font-semibold">{ch.line1Label}:</span>{" "}
                          <code className="font-mono text-[10px]">{ch.line1Val}</code>
                        </div>
                        <div className="truncate text-[10px] text-on-surface-variant">{ch.line2}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-primary shrink-0">
                <PortalIcon name="account_balance" className="text-[20px]" />
              </div>
              <div>
                <div className="font-bold text-on-surface">Cryptographic Policy Immutability Record</div>
                <div className="text-[11px] text-muted-foreground">
                  Enforced under SEC Rule 17a-4(f), FINRA Rule 4511 &amp; SOC 2 Type II audit trail standards.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4 text-[11px]">
              <div className="flex flex-col md:items-end">
                <span className="font-mono text-on-surface font-semibold">BLOCK_HASH: 0x4e29…c901f4</span>
                <span className="text-muted-foreground">Hardware Timestamp: 2025-05-18T14:28:11.849Z UTC</span>
              </div>
              <button
                type="button"
                onClick={handleDownloadProofSig}
                className="px-3 py-1.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-primary font-bold text-xs transition-colors flex items-center gap-1"
              >
                <PortalIcon name="download" className="text-[15px]" />
                <span>Proof (.sig)</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {ruleSheetOpen && (
        <div aria-modal="true" role="dialog" className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest max-w-lg w-full rounded-2xl p-6 shadow-2xl relative space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-primary-fixed/40 text-primary flex items-center justify-center">
                  <PortalIcon name="add_alert" className="text-[18px]" />
                </span>
                <h2 className="font-headline font-bold text-lg text-on-surface">
                  {editingRuleId ? `Edit ${editingRuleId}` : "Configure Escalation Rule"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setRuleSheetOpen(false)}
                aria-label="Close rule sheet"
                className="p-1 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container"
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-on-surface mb-1">Target Module</label>
                <select
                  value={ruleModule}
                  onChange={(e) => setRuleModule(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface font-semibold focus:outline-none"
                >
                  <option>Trading &amp; Execution</option>
                  <option>Portfolio &amp; Risk</option>
                  <option>Checkout &amp; Revenue</option>
                  <option>Compliance &amp; KYC</option>
                  <option>AI &amp; Intelligence</option>
                  <option>Settings &amp; Audit</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-on-surface mb-1">Action Trigger</label>
                <select
                  value={ruleTrigger}
                  onChange={(e) => setRuleTrigger(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low rounded-xl font-mono text-on-surface focus:outline-none"
                >
                  {mappings.map((m) => (
                    <option key={m.action} value={m.action}>
                      {m.action}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-on-surface mb-1">Severity Match</label>
                  <select
                    value={ruleMatch}
                    onChange={(e) => setRuleMatch(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface font-semibold focus:outline-none"
                  >
                    <option value=">= Critical (P1)">&gt;= Critical (P1)</option>
                    <option value=">= Warning (P2)">&gt;= Warning (P2)</option>
                    <option value="All Tiers (P1-P4)">All Tiers (P1-P4)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-on-surface mb-1">Dispatch Target</label>
                  <select
                    value={ruleTarget}
                    onChange={(e) => setRuleTarget(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface font-semibold focus:outline-none"
                  >
                    <option>PagerDuty Enterprise</option>
                    <option>Slack War Room</option>
                    <option>SecOps Email</option>
                    <option>SIEM Webhook</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-on-surface mb-1">Target Endpoint / Recipient Alias</label>
                <input
                  value={ruleEndpoint}
                  onChange={(e) => setRuleEndpoint(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface font-mono focus:outline-none"
                  type="text"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-on-surface mb-1">Cooldown Timer (Minutes)</label>
                  <input
                    value={ruleCooldown}
                    onChange={(e) => setRuleCooldown(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface font-semibold focus:outline-none"
                    min={0}
                    type="number"
                  />
                </div>
                <div>
                  <label className="block font-bold text-on-surface mb-1">Rule State</label>
                  <div className="pt-2 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary" />
                    <span className="font-bold text-primary">Active on Deploy</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 flex items-center justify-between border-t border-surface-container-low">
              <button
                type="button"
                onClick={() =>
                  toast({
                    title: "Test Alert Dispatched",
                    description: `Sent test event (${ruleTrigger}) to ${ruleTarget} (${ruleEndpoint}).`,
                  })
                }
                className="px-4 py-2 rounded-xl bg-surface-container text-on-surface font-semibold text-xs flex items-center gap-1.5 hover:bg-surface-container-high transition-colors"
              >
                <PortalIcon name="send" className="text-[16px] text-tertiary" />
                <span>Test Alert</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRuleSheetOpen(false)}
                  className="px-4 py-2 rounded-xl text-muted-foreground font-semibold text-xs hover:bg-surface-container transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCommitRule}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs hover:bg-primary/95 transition-colors shadow-sm"
                >
                  Save Rule
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {simulateOpen && (
        <div aria-modal="true" role="dialog" className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest max-w-md w-full rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-tertiary-fixed/60 text-tertiary flex items-center justify-center">
                  <PortalIcon name="bolt" className="text-[18px]" />
                </span>
                <h2 className="font-headline font-bold text-lg text-on-surface">Simulate Rule Event</h2>
              </div>
              <button
                type="button"
                onClick={() => setSimulateOpen(false)}
                aria-label="Close simulation modal"
                className="p-1 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container"
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Inject an artificial action mutation event to test the propagation pipeline without modifying audit state
              or dispatching real pager alarms.
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-on-surface mb-1">Simulated Payload</label>
                <select
                  value={simPayload}
                  onChange={(e) => {
                    setSimPayload(e.target.value);
                    setSimResult(null);
                  }}
                  className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface font-semibold focus:outline-none"
                >
                  <option value="DAILY_DD_BREACH">DAILY_DD_BREACH (Critical - P1 Desk Dispatch)</option>
                  <option value="CREDENTIALS_ROTATED">CREDENTIALS_ROTATED (Critical - SecOps Pager)</option>
                  <option value="PAYOUT_REVERSED">PAYOUT_REVERSED (Warning - P2 Finance)</option>
                  <option value="AML_SANCTION_HIT">AML_SANCTION_HIT (SIEM Audit Stream)</option>
                </select>
              </div>
              {simResult && (
                <div className="p-3 rounded-xl bg-surface-container-low font-mono text-[11px] text-muted-foreground space-y-1">
                  <div className="text-primary font-bold font-sans">✓ Simulation Succeeded (dry-run mode)</div>
                  <div>
                    Triggered: <span className="text-on-surface font-semibold">{simResult.ruleTitle}</span>
                  </div>
                  <div>
                    Routing Path: <span className="text-on-surface">{simResult.routePath}</span>
                  </div>
                  <div>
                    Handshake Response: <span className="text-primary">{simResult.latency}</span>
                  </div>
                </div>
              )}
            </div>
            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSimulateOpen(false)}
                className="px-4 py-2 rounded-xl text-muted-foreground font-semibold text-xs hover:bg-surface-container transition-colors"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleRunSimulation}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs hover:bg-primary/95 transition-colors shadow-sm flex items-center gap-1.5"
              >
                <PortalIcon name="play_arrow" className="text-[16px]" />
                <span>Fire Dry-Run</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteRuleTarget && (
        <div aria-modal="true" role="alertdialog" className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-[540px] max-w-full bg-[#faf8f5] rounded-2xl border border-[#e2ded6] shadow-2xl overflow-hidden flex flex-col">
            <div className="p-6 pb-4 flex items-start justify-between border-b border-[#ece7de]">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-error-container/60 text-error flex items-center justify-center shrink-0 shadow-sm">
                  <PortalIcon name="warning" className="text-[24px]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-headline text-lg font-bold text-on-surface leading-snug">
                      Delete Escalation Rule?
                    </h2>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase ${deleteRuleTarget.priorityClass}`}>
                      {deleteRuleTarget.priorityBadge}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                    Confirm removal of automated incident dispatch trigger from the active surveillance matrix.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteRuleTarget(null)}
                aria-label="Close delete confirmation"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs overflow-y-auto max-h-[75vh]">
              <div className="bg-[#fef2f2] border border-[#fecaca] rounded-xl p-4 text-xs text-[#991b1b] flex items-start gap-3 shadow-sm">
                <PortalIcon name="gavel" className="text-[18px] text-[#dc2626] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold text-[11px] uppercase tracking-wider text-[#b91c1c]">
                    Regulatory Notice &amp; Compliance Advisory
                  </div>
                  <p className="leading-relaxed text-[11px]">
                    Removing {deleteRuleTarget.id} will immediately disarm automated {deleteRuleTarget.dispatchTarget}{" "}
                    dispatch for {deleteRuleTarget.title}. Incidents remain logged to the SEC Rule 17a-4 immutable WORM
                    archive.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-[#e8e4dc] space-y-2 font-sans">
                <div className="flex items-center justify-between text-[11px] pb-1 border-b border-[#e2ded6]">
                  <span className="font-bold text-muted-foreground uppercase tracking-wider text-[10px]">Rule Signature Target</span>
                  <span className="font-mono font-bold text-on-surface text-[11px]">
                    {deleteRuleTarget.id} ({deleteRuleTarget.priorityBadge})
                  </span>
                </div>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-muted-foreground font-semibold">Trigger:</span>
                    <span className="font-mono text-on-surface text-end font-medium">
                      {deleteRuleTarget.conditionSummary}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground font-semibold">Destination:</span>
                    <span className="font-semibold text-on-surface">
                      {deleteRuleTarget.dispatchTarget} ({deleteRuleTarget.endpointAlias})
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <div>
                  <label className="block font-bold text-on-surface mb-1.5 text-xs">
                    Mandatory Decommissioning Justification <span className="text-error">*</span>
                  </label>
                  <textarea
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface text-xs leading-relaxed border border-[#ded8cf] focus:outline-none focus:bg-surface-container resize-none"
                    rows={2}
                  />
                </div>
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-surface-container-low/50 border border-[#e8e4dc] cursor-pointer hover:bg-surface-container-low transition-colors">
                  <input
                    checked={deleteAck}
                    onChange={(e) => setDeleteAck(e.target.checked)}
                    className="mt-0.5 rounded text-primary focus:ring-0 cursor-pointer h-4 w-4 accent-[#4a7c59]"
                    type="checkbox"
                  />
                  <span className="text-[11px] leading-snug font-medium text-on-surface">
                    I confirm that desk supervisory approval has been granted for disarming this real-time escalation
                    path.
                  </span>
                </label>
              </div>
            </div>

            <div className="p-5 pt-3 bg-surface-container-low/60 border-t border-[#ece7de] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteRuleTarget(null)}
                className="px-4 py-2.5 rounded-xl border border-outline/30 bg-surface-container-lowest hover:bg-surface-container-high text-on-surface font-semibold text-xs transition-colors shadow-sm"
              >
                Cancel &amp; Retain Rule
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteRule}
                className="px-5 py-2.5 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] text-white font-semibold text-xs transition-all duration-200 shadow-md flex items-center gap-1.5"
              >
                <PortalIcon name="delete" className="text-[15px]" />
                <span>Confirm &amp; Delete Rule</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {editingChannel && (
        <div aria-modal="true" role="dialog" className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest max-w-md w-full rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-base text-on-surface">Configure {editingChannel.name}</h3>
              <button
                type="button"
                onClick={() => setEditingChannel(null)}
                aria-label="Close channel config"
                className="p-1 rounded-lg text-muted-foreground hover:text-on-surface"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <label className="block font-bold text-on-surface">{editingChannel.line1Label}</label>
              <input
                value={channelVal}
                onChange={(e) => setChannelVal(e.target.value)}
                className="w-full px-3 py-2 bg-surface-container-low rounded-xl font-mono text-on-surface focus:outline-none"
                type="text"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingChannel(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-container"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setChannels((prev) =>
                    prev.map((c) => (c.id === editingChannel.id ? { ...c, line1Val: channelVal } : c)),
                  );
                  recordAudit("incident_channel_updated", "ResponseChannel", editingChannel.id, {
                    name: editingChannel.name,
                  });
                  toast({
                    title: `${editingChannel.name} Updated`,
                    description: `Channel target updated to ${channelVal}.`,
                  });
                  setEditingChannel(null);
                }}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
              >
                Save Channel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
