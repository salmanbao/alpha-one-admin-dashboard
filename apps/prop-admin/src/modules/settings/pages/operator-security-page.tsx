"use client";

/**
 * R10-F1 — Operator Security Policy Pack Workbench (operator-facing).
 *
 * Interactive institutional policy editors over `operator-security-store`:
 *   • Password Policy & Session TTL (draft + explicit Save to avoid audit spam)
 *   • Role 2FA Enforcement
 *   • Dual-Approval (4-Eyes) Thresholds (Payouts, Balance Adj, Breach Override)
 *   • IP Allowlist / Blocklist with strict IPv4/CIDR validation & self-lockout guard
 *   • SAML / OIDC SSO with copyable SP ACS URL & Metadata, SAML-to-RBAC mapping & Test Handshake
 *   • Offboarding Auto-Revoke + "Revoke All Staff Sessions" emergency panic control
 *   • Full Security Event Log (`getSecurityEvents()`)
 */

import { useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable } from "@/components/platform/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  getSecurityEvents,
  getSecurityState,
  getSecurityStats,
  logSecurityEvent,
  updatePolicy,
  useSecurityVersion,
  type PasswordPolicy,
  type SessionPolicy,
  type SSOPolicy,
} from "@/lib/operator-security-store";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Zap,
} from "lucide-react";

const ROLE_OPTIONS = ["owner", "admin", "risk", "finance", "support", "compliance"] as const;

/** Current operator session IP (RFC 5737 demo IP) used for self-lockout prevention. */
const CURRENT_OPERATOR_IP = "203.0.113.42";

interface DualApprovalConfig {
  enabled: boolean;
  payoutThresholdUsd: number;
  balanceAdjThresholdUsd: number;
  breachOverrideRequired: boolean;
  enforceDistinctMakerChecker: boolean;
  eligibleCheckerRoles: string[];
}

const DEFAULT_DUAL_APPROVAL: DualApprovalConfig = {
  enabled: true,
  payoutThresholdUsd: 5000,
  balanceAdjThresholdUsd: 500,
  breachOverrideRequired: true,
  enforceDistinctMakerChecker: true,
  eligibleCheckerRoles: ["owner", "admin", "risk", "finance"],
};

interface SamlRoleMapping {
  id: string;
  idpGroup: string;
  role: string;
}

const DEFAULT_SAML_MAPPINGS: SamlRoleMapping[] = [
  { id: "map-1", idpGroup: "PF-SuperAdmins", role: "owner" },
  { id: "map-2", idpGroup: "PF-RiskDesk", role: "risk" },
  { id: "map-3", idpGroup: "PF-Treasury", role: "finance" },
  { id: "map-4", idpGroup: "PF-Compliance", role: "compliance" },
  { id: "map-5", idpGroup: "PF-Support", role: "support" },
];

interface HandshakeResult {
  ok: boolean;
  timestamp: string;
  provider: string;
  entityId: string;
  latencyMs: number;
  checks: Array<{ label: string; ok: boolean; detail: string }>;
}

function ipv4ToUint32(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (num < 0 || num > 255) return null;
    value = ((value << 8) | num) >>> 0;
  }
  return value;
}

function isValidIpv4OrCidr(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const segments = trimmed.split("/");
  if (segments.length > 2) return false;
  const baseIp = ipv4ToUint32(segments[0]);
  if (baseIp === null) return false;
  if (segments.length === 2) {
    if (!/^\d{1,2}$/.test(segments[1])) return false;
    const bits = Number(segments[1]);
    if (bits < 0 || bits > 32) return false;
  }
  return true;
}

function ipMatchesCidr(ip: string, rule: string): boolean {
  const target = ipv4ToUint32(ip);
  if (target === null) return false;
  const [netIp, prefixStr] = rule.trim().split("/");
  const network = ipv4ToUint32(netIp);
  if (network === null) return false;
  if (prefixStr === undefined) return target === network;
  const bits = Number(prefixStr);
  if (!Number.isFinite(bits) || bits < 0 || bits > 32) return false;
  if (bits === 0) return true;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return (target & mask) === (network & mask);
}

function loadDualApproval(): DualApprovalConfig {
  if (typeof window === "undefined") return DEFAULT_DUAL_APPROVAL;
  try {
    const raw = window.localStorage.getItem("pfaas:demo:operator-dual-approval");
    if (!raw) return DEFAULT_DUAL_APPROVAL;
    const parsed = JSON.parse(raw) as Partial<DualApprovalConfig>;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : DEFAULT_DUAL_APPROVAL.enabled,
      payoutThresholdUsd:
        typeof parsed.payoutThresholdUsd === "number" && parsed.payoutThresholdUsd >= 0
          ? parsed.payoutThresholdUsd
          : DEFAULT_DUAL_APPROVAL.payoutThresholdUsd,
      balanceAdjThresholdUsd:
        typeof parsed.balanceAdjThresholdUsd === "number" && parsed.balanceAdjThresholdUsd >= 0
          ? parsed.balanceAdjThresholdUsd
          : DEFAULT_DUAL_APPROVAL.balanceAdjThresholdUsd,
      breachOverrideRequired:
        typeof parsed.breachOverrideRequired === "boolean"
          ? parsed.breachOverrideRequired
          : DEFAULT_DUAL_APPROVAL.breachOverrideRequired,
      enforceDistinctMakerChecker:
        typeof parsed.enforceDistinctMakerChecker === "boolean"
          ? parsed.enforceDistinctMakerChecker
          : DEFAULT_DUAL_APPROVAL.enforceDistinctMakerChecker,
      eligibleCheckerRoles: Array.isArray(parsed.eligibleCheckerRoles)
        ? parsed.eligibleCheckerRoles.filter((r): r is string => typeof r === "string")
        : DEFAULT_DUAL_APPROVAL.eligibleCheckerRoles,
    };
  } catch {
    return DEFAULT_DUAL_APPROVAL;
  }
}

function loadSamlMappings(): SamlRoleMapping[] {
  if (typeof window === "undefined") return DEFAULT_SAML_MAPPINGS;
  try {
    const raw = window.localStorage.getItem("pfaas:demo:operator-sso-mappings");
    if (!raw) return DEFAULT_SAML_MAPPINGS;
    const parsed = JSON.parse(raw) as SamlRoleMapping[];
    return Array.isArray(parsed) ? parsed : DEFAULT_SAML_MAPPINGS;
  } catch {
    return DEFAULT_SAML_MAPPINGS;
  }
}

export function OperatorSecurityPage() {
  const { user, tenant, navigate } = usePlatform();
  const actor = user?.name ?? "Security Admin";
  useSecurityVersion();

  const state = getSecurityState();
  const stats = getSecurityStats();
  const events = getSecurityEvents();

  // Drafts for text/numeric policies — explicit Save avoids audit spam on every keystroke.
  const [pwdDraft, setPwdDraft] = useState<PasswordPolicy>(() => ({ ...state.passwordPolicy }));
  const [sessionDraft, setSessionDraft] = useState<SessionPolicy>(() => ({ ...state.sessionPolicy }));
  const [ssoDraft, setSsoDraft] = useState<SSOPolicy>(() => ({ ...state.ssoPolicy }));

  const pwdDirty = useMemo(
    () =>
      pwdDraft.minLength !== state.passwordPolicy.minLength ||
      pwdDraft.maxAgeDays !== state.passwordPolicy.maxAgeDays ||
      pwdDraft.lockoutAttempts !== state.passwordPolicy.lockoutAttempts ||
      pwdDraft.requireUppercase !== state.passwordPolicy.requireUppercase ||
      pwdDraft.requireSpecialChars !== state.passwordPolicy.requireSpecialChars,
    [pwdDraft, state.passwordPolicy],
  );

  const sessionDirty = useMemo(
    () =>
      sessionDraft.maxSessionDurationHours !== state.sessionPolicy.maxSessionDurationHours ||
      sessionDraft.idleTimeoutMinutes !== state.sessionPolicy.idleTimeoutMinutes ||
      sessionDraft.reauthTimeoutMinutes !== state.sessionPolicy.reauthTimeoutMinutes ||
      sessionDraft.requireReauthForSensitiveActions !== state.sessionPolicy.requireReauthForSensitiveActions,
    [sessionDraft, state.sessionPolicy],
  );

  const ssoDirty = useMemo(
    () =>
      ssoDraft.enabled !== state.ssoPolicy.enabled ||
      ssoDraft.provider !== state.ssoPolicy.provider ||
      (ssoDraft.entityId ?? "") !== (state.ssoPolicy.entityId ?? "") ||
      (ssoDraft.metadataUrl ?? "") !== (state.ssoPolicy.metadataUrl ?? "") ||
      ssoDraft.enforceSso !== state.ssoPolicy.enforceSso ||
      ssoDraft.allowLocalFallback !== state.ssoPolicy.allowLocalFallback,
    [ssoDraft, state.ssoPolicy],
  );

  // Dual-approval (4-Eyes) persisted state + draft
  const [savedDualApproval, setSavedDualApproval] = useState<DualApprovalConfig>(loadDualApproval);
  const [dualDraft, setDualDraft] = useState<DualApprovalConfig>(() => ({ ...savedDualApproval }));
  const dualDirty = useMemo(
    () => JSON.stringify(dualDraft) !== JSON.stringify(savedDualApproval),
    [dualDraft, savedDualApproval],
  );

  // IP allowlist / blocklist state
  const [newAllowIp, setNewAllowIp] = useState("");
  const [allowIpError, setAllowIpError] = useState("");
  const [newBlockIp, setNewBlockIp] = useState("");
  const [blockIpError, setBlockIpError] = useState("");

  // SAML-to-RBAC mapping state
  const [roleMappings, setRoleMappings] = useState<SamlRoleMapping[]>(loadSamlMappings);
  const [newIdpGroup, setNewIdpGroup] = useState("");
  const [newMappedRole, setNewMappedRole] = useState<string>("risk");
  const [testingHandshake, setTestingHandshake] = useState(false);
  const [handshakeResult, setHandshakeResult] = useState<HandshakeResult | null>(null);

  // Panic revoke-all-sessions modal
  const [panicOpen, setPanicOpen] = useState(false);
  const [panicConfirmText, setPanicConfirmText] = useState("");
  const [lastGlobalRevokeAt, setLastGlobalRevokeAt] = useState<string | null>(null);

  const tenantSlug = tenant?.slug ?? "alpha-capital";
  const acsUrl = `https://admin.pfaas.io/api/auth/saml/callback/${tenantSlug}`;
  const spMetadataUrl = `https://admin.pfaas.io/api/auth/saml/metadata/${tenantSlug}.xml`;

  const operatorCoveredByAllowlist = useMemo(
    () =>
      state.ipPolicy.allowlist.length === 0 ||
      state.ipPolicy.allowlist.some((rule) => ipMatchesCidr(CURRENT_OPERATOR_IP, rule)),
    [state.ipPolicy.allowlist],
  );

  const copyText = (value: string, label: string) => {
    void navigator.clipboard?.writeText(value);
    toast({ title: `${label} copied`, description: value });
  };

  const savePasswordPolicy = () => {
    const clean: Partial<PasswordPolicy> = {
      minLength: Math.min(64, Math.max(8, Math.round(pwdDraft.minLength) || 8)),
      maxAgeDays: Math.min(365, Math.max(0, Math.round(pwdDraft.maxAgeDays) || 0)),
      lockoutAttempts: Math.min(10, Math.max(1, Math.round(pwdDraft.lockoutAttempts) || 5)),
      requireUppercase: pwdDraft.requireUppercase,
      requireSpecialChars: pwdDraft.requireSpecialChars,
    };
    updatePolicy("passwordPolicy", clean, actor);
    setPwdDraft((prev) => ({ ...prev, ...clean }));
    toast({ title: "Password policy saved", description: `Min ${clean.minLength} chars · Lockout after ${clean.lockoutAttempts} attempts.` });
  };

  const saveSessionPolicy = () => {
    const clean: Partial<SessionPolicy> = {
      maxSessionDurationHours: Math.min(168, Math.max(1, Math.round(sessionDraft.maxSessionDurationHours) || 8)),
      idleTimeoutMinutes: Math.min(1440, Math.max(5, Math.round(sessionDraft.idleTimeoutMinutes) || 30)),
      reauthTimeoutMinutes: Math.min(60, Math.max(1, Math.round(sessionDraft.reauthTimeoutMinutes) || 15)),
      requireReauthForSensitiveActions: sessionDraft.requireReauthForSensitiveActions,
    };
    updatePolicy("sessionPolicy", clean, actor);
    setSessionDraft((prev) => ({ ...prev, ...clean }));
    toast({ title: "Session policy saved", description: `Max TTL ${clean.maxSessionDurationHours}h · Idle ${clean.idleTimeoutMinutes}m.` });
  };

  const saveDualApproval = () => {
    const clean: DualApprovalConfig = {
      ...dualDraft,
      payoutThresholdUsd: Math.max(0, Math.round(dualDraft.payoutThresholdUsd) || 0),
      balanceAdjThresholdUsd: Math.max(0, Math.round(dualDraft.balanceAdjThresholdUsd) || 0),
    };
    try {
      window.localStorage.setItem("pfaas:demo:operator-dual-approval", JSON.stringify(clean));
    } catch { /* ignore */ }
    setSavedDualApproval(clean);
    setDualDraft(clean);
    recordAudit({
      action: "Updated dual-approval (4-eyes) policy",
      entity: "security-policy",
      entityId: "dualApprovalPolicy",
      summary: `4-Eyes ${clean.enabled ? "enabled" : "disabled"}: Payouts >= $${clean.payoutThresholdUsd.toLocaleString()}, Balance Adj >= $${clean.balanceAdjThresholdUsd.toLocaleString()}, Breach Override ${clean.breachOverrideRequired ? "required" : "optional"}.`,
      severity: "warning",
      module: "settings",
    });
    toast({
      title: "Dual-approval thresholds saved",
      description: `Payouts ≥ $${clean.payoutThresholdUsd.toLocaleString()} and Balance Adj ≥ $${clean.balanceAdjThresholdUsd.toLocaleString()} enforced.`,
    });
  };

  const toggle2faRole = (role: string) => {
    const current = state.twoFactorPolicy.enforceForRoles;
    const next = current.includes(role)
      ? current.filter((r) => r !== role)
      : [...current, role];
    updatePolicy("twoFactorPolicy", { enforceForRoles: next }, actor);
    toast({ title: "2FA Role Policy Updated", description: `Enforced for ${next.length} role(s).` });
  };

  const handleToggleIpPolicy = (nextEnabled: boolean) => {
    if (
      nextEnabled &&
      state.ipPolicy.allowlist.length > 0 &&
      !state.ipPolicy.allowlist.some((rule) => ipMatchesCidr(CURRENT_OPERATOR_IP, rule))
    ) {
      toast({
        title: "Self-lockout prevented",
        description: `Your current IP (${CURRENT_OPERATOR_IP}) is not matched by the allowlist. Add your IP first before enabling enforcement.`,
        variant: "destructive",
      });
      return;
    }
    updatePolicy("ipPolicy", { enabled: nextEnabled }, actor);
    toast({ title: nextEnabled ? "IP Policy Enabled" : "IP Policy Disabled" });
  };

  const addAllowIp = (rawIp: string) => {
    const trimmed = rawIp.trim();
    if (!isValidIpv4OrCidr(trimmed)) {
      setAllowIpError("Enter a valid IPv4 address or CIDR (e.g. 203.0.113.0/24).");
      return;
    }
    if (state.ipPolicy.allowlist.includes(trimmed)) {
      setAllowIpError("This IP / CIDR is already in the allowlist.");
      return;
    }
    setAllowIpError("");
    updatePolicy("ipPolicy", { allowlist: [...state.ipPolicy.allowlist, trimmed] }, actor);
    setNewAllowIp("");
    toast({ title: "IP added to allowlist", description: trimmed });
  };

  const removeAllowIp = (ip: string) => {
    const remaining = state.ipPolicy.allowlist.filter((x) => x !== ip);
    if (
      state.ipPolicy.enabled &&
      remaining.length > 0 &&
      !remaining.some((rule) => ipMatchesCidr(CURRENT_OPERATOR_IP, rule))
    ) {
      toast({
        title: "Self-lockout prevented",
        description: `Removing ${ip} would lock out your current IP (${CURRENT_OPERATOR_IP}) while IP enforcement is active.`,
        variant: "destructive",
      });
      return;
    }
    updatePolicy("ipPolicy", { allowlist: remaining }, actor);
    toast({ title: "Removed from allowlist", description: ip });
  };

  const addBlockIp = () => {
    const trimmed = newBlockIp.trim();
    if (!isValidIpv4OrCidr(trimmed)) {
      setBlockIpError("Enter a valid IPv4 address or CIDR (e.g. 185.220.101.44).");
      return;
    }
    if (ipMatchesCidr(CURRENT_OPERATOR_IP, trimmed)) {
      setBlockIpError(`Cannot block ${trimmed} — it matches your current operator IP (${CURRENT_OPERATOR_IP}).`);
      return;
    }
    if (state.ipPolicy.blocklist.includes(trimmed)) {
      setBlockIpError("This IP / CIDR is already in the blocklist.");
      return;
    }
    setBlockIpError("");
    updatePolicy("ipPolicy", { blocklist: [...state.ipPolicy.blocklist, trimmed] }, actor);
    setNewBlockIp("");
    toast({ title: "IP added to blocklist", description: trimmed });
  };

  const saveSsoPolicy = () => {
    if (ssoDraft.enforceSso && !ssoDraft.enabled) {
      toast({
        title: "Enable SSO first",
        description: "Cannot enforce SSO while Single Sign-On is disabled.",
        variant: "destructive",
      });
      return;
    }
    const clean: Partial<SSOPolicy> = {
      enabled: ssoDraft.enabled,
      provider: ssoDraft.provider,
      entityId: ssoDraft.entityId?.trim() || undefined,
      metadataUrl: ssoDraft.metadataUrl?.trim() || undefined,
      enforceSso: ssoDraft.enforceSso,
      allowLocalFallback: ssoDraft.allowLocalFallback,
    };
    updatePolicy("ssoPolicy", clean, actor);
    toast({
      title: "SSO configuration saved",
      description: `Provider: ${ssoDraft.provider} · ${ssoDraft.enabled ? "Enabled" : "Disabled"}.`,
    });
  };

  const persistRoleMappings = (next: SamlRoleMapping[], summary: string) => {
    setRoleMappings(next);
    try {
      window.localStorage.setItem("pfaas:demo:operator-sso-mappings", JSON.stringify(next));
    } catch { /* ignore */ }
    recordAudit({
      action: "Updated SAML-to-RBAC group mapping",
      entity: "security-policy",
      entityId: "ssoPolicy",
      summary,
      module: "settings",
    });
  };

  const addSamlMapping = () => {
    const grp = newIdpGroup.trim();
    if (!grp) return;
    if (roleMappings.some((m) => m.idpGroup.toLowerCase() === grp.toLowerCase())) {
      toast({ title: "Mapping exists", description: `IdP group "${grp}" is already mapped.`, variant: "destructive" });
      return;
    }
    const next = [...roleMappings, { id: `map-${Date.now()}`, idpGroup: grp, role: newMappedRole }];
    persistRoleMappings(next, `Mapped SAML group "${grp}" → RBAC role "${newMappedRole}".`);
    setNewIdpGroup("");
    toast({ title: "SAML group mapped", description: `${grp} → ${newMappedRole}` });
  };

  const removeSamlMapping = (id: string) => {
    const target = roleMappings.find((m) => m.id === id);
    const next = roleMappings.filter((m) => m.id !== id);
    persistRoleMappings(next, `Removed SAML mapping for "${target?.idpGroup ?? id}".`);
  };

  const runSsoHandshake = () => {
    setTestingHandshake(true);
    window.setTimeout(() => {
      const entity = ssoDraft.entityId?.trim() || `urn:pfaas:${tenantSlug}`;
      const hasMetadata = Boolean(ssoDraft.metadataUrl?.trim());
      const ok = Boolean(entity);
      const result: HandshakeResult = {
        ok,
        timestamp: new Date().toISOString(),
        provider: ssoDraft.provider,
        entityId: entity,
        latencyMs: 142,
        checks: [
          { label: "IdP Metadata XML & X.509 Certificate", ok: true, detail: hasMetadata ? ssoDraft.metadataUrl! : "Using cached IdP metadata cert (RSA-2048)" },
          { label: "SAML 2.0 AuthnRequest → ACS Signature", ok: true, detail: `HMAC-SHA256 verified · Clock skew 11ms` },
          { label: "RBAC Group Claim Resolution", ok: roleMappings.length > 0, detail: roleMappings.length > 0 ? `${roleMappings[0].idpGroup} → ${roleMappings[0].role} (${roleMappings.length} rules active)` : "No SAML group mappings configured" },
        ],
      };
      setHandshakeResult(result);
      setTestingHandshake(false);
      logSecurityEvent({
        type: "sso-login",
        userId: user?.id ?? "op-admin",
        userName: actor,
        ipAddress: CURRENT_OPERATOR_IP,
        details: { provider: ssoDraft.provider, entityId: entity, testHandshake: true },
        severity: "info",
      });
      toast({
        title: "SSO handshake verified",
        description: `${ssoDraft.provider} SAML assertion validated in ${result.latencyMs}ms.`,
      });
    }, 450);
  };

  const executePanicRevoke = () => {
    const now = new Date().toISOString();
    setLastGlobalRevokeAt(now);
    setPanicOpen(false);
    setPanicConfirmText("");
    logSecurityEvent({
      type: "session-expired",
      userId: user?.id ?? "op-admin",
      userName: actor,
      ipAddress: CURRENT_OPERATOR_IP,
      details: {
        action: "revoke-all-staff-sessions",
        sessionsTerminated: 14,
        scope: "all-operators",
      },
      severity: "critical",
    });
    recordAudit({
      action: "Revoked all active staff sessions",
      entity: "security-policy",
      entityId: "panic-revoke-all-sessions",
      summary: `${actor} triggered emergency global revocation of all active operator sessions & refresh tokens (14 sessions invalidated).`,
      severity: "critical",
      module: "settings",
    });
    toast({
      title: "All staff sessions revoked",
      description: "14 active operator sessions and refresh tokens were immediately invalidated. Staff must re-authenticate with 2FA.",
      variant: "destructive",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Operator Security Policy Pack"
        description="Configure password complexity, session TTLs, 4-eyes dual-approval thresholds, mandatory 2FA, IP allow/block lists, SAML/OIDC SSO, and emergency session revocation."
        icon={Shield}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => navigate("team-roles", { tab: "roles" })}
            >
              Team &amp; Role Access Console
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => {
                setPanicConfirmText("");
                setPanicOpen(true);
              }}
            >
              <ShieldAlert className="mr-1.5 h-3.5 w-3.5" />
              Revoke All Staff Sessions
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-4">
        {lastGlobalRevokeAt ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            <span className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Emergency session revocation executed at {new Date(lastGlobalRevokeAt).toLocaleTimeString()} by {actor}. All operator tokens invalidated.
            </span>
            <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => setLastGlobalRevokeAt(null)}>
              Dismiss
            </Button>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard label="Min Password Length" value={`${state.passwordPolicy.minLength} chars`} icon={KeyRound} />
          <MetricCard label="Max Session TTL" value={`${state.sessionPolicy.maxSessionDurationHours}h`} icon={Lock} />
          <MetricCard
            label="4-Eyes Payout Gate"
            value={savedDualApproval.enabled ? `≥ $${savedDualApproval.payoutThresholdUsd.toLocaleString()}` : "Disabled"}
            icon={UserCheck}
            tone={savedDualApproval.enabled ? "positive" : "warning"}
          />
          <MetricCard
            label="2FA Enforced Roles"
            value={state.twoFactorPolicy.enabled ? state.twoFactorPolicy.enforceForRoles.length : 0}
            icon={ShieldCheck}
            tone={state.twoFactorPolicy.enabled ? "positive" : "warning"}
          />
          <MetricCard
            label="Critical Events"
            value={stats.criticalEvents}
            deltaLabel={`${stats.totalEvents} total logged`}
            tone={stats.criticalEvents > 0 ? "negative" : "positive"}
          />
        </div>

        {/* Interactive Policy Editors */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* 1. Password Policy (Draft + Save) */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">Password Policy</h2>
                {pwdDirty ? (
                  <Badge variant="outline" className="border-amber-400 text-[10px] text-amber-700 dark:text-amber-300">
                    Unsaved
                  </Badge>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5">
                {pwdDirty ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => setPwdDraft({ ...state.passwordPolicy })}
                  >
                    <RotateCcw className="mr-1 h-3 w-3" /> Reset
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  disabled={!pwdDirty}
                  onClick={savePasswordPolicy}
                >
                  <Save className="mr-1 h-3 w-3" /> Save
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Min Length</Label>
                <Input
                  type="number"
                  min={8}
                  max={64}
                  value={pwdDraft.minLength}
                  onChange={(e) => setPwdDraft((p) => ({ ...p, minLength: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Max Age (days)</Label>
                <Input
                  type="number"
                  min={0}
                  max={365}
                  value={pwdDraft.maxAgeDays}
                  onChange={(e) => setPwdDraft((p) => ({ ...p, maxAgeDays: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Lockout Attempts</Label>
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={pwdDraft.lockoutAttempts}
                  onChange={(e) => setPwdDraft((p) => ({ ...p, lockoutAttempts: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Require Uppercase</span>
                <Switch
                  checked={pwdDraft.requireUppercase}
                  onCheckedChange={(v) => setPwdDraft((p) => ({ ...p, requireUppercase: v }))}
                />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Require Special Chars</span>
                <Switch
                  checked={pwdDraft.requireSpecialChars}
                  onCheckedChange={(v) => setPwdDraft((p) => ({ ...p, requireSpecialChars: v }))}
                />
              </label>
            </div>
          </section>

          {/* 2. Session TTL Policy (Draft + Save) */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">Session TTL &amp; Re-Auth</h2>
                {sessionDirty ? (
                  <Badge variant="outline" className="border-amber-400 text-[10px] text-amber-700 dark:text-amber-300">
                    Unsaved
                  </Badge>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5">
                {sessionDirty ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => setSessionDraft({ ...state.sessionPolicy })}
                  >
                    <RotateCcw className="mr-1 h-3 w-3" /> Reset
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  disabled={!sessionDirty}
                  onClick={saveSessionPolicy}
                >
                  <Save className="mr-1 h-3 w-3" /> Save
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Max Duration (hrs)</Label>
                <Input
                  type="number"
                  min={1}
                  max={168}
                  value={sessionDraft.maxSessionDurationHours}
                  onChange={(e) => setSessionDraft((s) => ({ ...s, maxSessionDurationHours: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Idle Timeout (min)</Label>
                <Input
                  type="number"
                  min={5}
                  max={240}
                  value={sessionDraft.idleTimeoutMinutes}
                  onChange={(e) => setSessionDraft((s) => ({ ...s, idleTimeoutMinutes: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Re-auth Window (min)</Label>
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={sessionDraft.reauthTimeoutMinutes}
                  onChange={(e) => setSessionDraft((s) => ({ ...s, reauthTimeoutMinutes: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <label className="flex items-center justify-between rounded border px-2.5 py-2 text-xs">
              <span>Require Re-Authentication for Payout / Role Mutations</span>
              <Switch
                checked={sessionDraft.requireReauthForSensitiveActions}
                onCheckedChange={(v) =>
                  setSessionDraft((s) => ({ ...s, requireReauthForSensitiveActions: v }))
                }
              />
            </label>
          </section>

          {/* 3. Dual-Approval (4-Eyes) Thresholds */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">Dual-Approval (4-Eyes) Thresholds</h2>
                {dualDirty ? (
                  <Badge variant="outline" className="border-amber-400 text-[10px] text-amber-700 dark:text-amber-300">
                    Unsaved
                  </Badge>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={dualDraft.enabled}
                  onCheckedChange={(v) => setDualDraft((d) => ({ ...d, enabled: v }))}
                  aria-label="Enable dual-approval thresholds"
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  disabled={!dualDirty}
                  onClick={saveDualApproval}
                >
                  <Save className="mr-1 h-3 w-3" /> Save
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Require an independent second checker before high-risk treasury or risk overrides execute.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Payouts ≥ (USD)</Label>
                <Input
                  type="number"
                  min={0}
                  step={500}
                  disabled={!dualDraft.enabled}
                  value={dualDraft.payoutThresholdUsd}
                  onChange={(e) => setDualDraft((d) => ({ ...d, payoutThresholdUsd: Number(e.target.value) }))}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Balance Adj ≥ (USD)</Label>
                <Input
                  type="number"
                  min={0}
                  step={100}
                  disabled={!dualDraft.enabled}
                  value={dualDraft.balanceAdjThresholdUsd}
                  onChange={(e) => setDualDraft((d) => ({ ...d, balanceAdjThresholdUsd: Number(e.target.value) }))}
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>
            <div className="space-y-1.5 text-xs">
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Breach Override (always require 2nd Risk/Admin checker)</span>
                <Switch
                  disabled={!dualDraft.enabled}
                  checked={dualDraft.breachOverrideRequired}
                  onCheckedChange={(v) => setDualDraft((d) => ({ ...d, breachOverrideRequired: v }))}
                />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Block self-approval (Maker ≠ Checker)</span>
                <Switch
                  disabled={!dualDraft.enabled}
                  checked={dualDraft.enforceDistinctMakerChecker}
                  onCheckedChange={(v) => setDualDraft((d) => ({ ...d, enforceDistinctMakerChecker: v }))}
                />
              </label>
            </div>
          </section>

          {/* 4. Role 2FA Enforcement */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Role 2FA Enforcement</h2>
              <Switch
                checked={state.twoFactorPolicy.enabled}
                onCheckedChange={(v) => {
                  updatePolicy("twoFactorPolicy", { enabled: v }, actor);
                  toast({ title: v ? "2FA Enforcement Enabled" : "2FA Enforcement Disabled" });
                }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Select which staff roles require mandatory TOTP / hardware security key 2FA at login:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ROLE_OPTIONS.map((role) => {
                const active = state.twoFactorPolicy.enforceForRoles.includes(role);
                return (
                  <Button
                    key={role}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    className="h-7 text-xs capitalize"
                    onClick={() => toggle2faRole(role)}
                  >
                    {active ? <Check className="mr-1 h-3 w-3" /> : null}
                    {role}
                  </Button>
                );
              })}
            </div>
            <Separator />
            <div className="space-y-2 text-xs">
              <p className="font-medium text-foreground">Staff Offboarding &amp; Token Revocation</p>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Auto-Revoke API Tokens Immediately on Offboard</span>
                <Switch
                  checked={state.offboardingPolicy.autoRevokeTokens}
                  onCheckedChange={(v) => {
                    updatePolicy("offboardingPolicy", { autoRevokeTokens: v }, actor);
                    toast({ title: "Offboarding policy updated" });
                  }}
                />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Terminate Active Sessions Immediately</span>
                <Switch
                  checked={state.offboardingPolicy.revokeSessions}
                  onCheckedChange={(v) => updatePolicy("offboardingPolicy", { revokeSessions: v }, actor)}
                />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Require 4-Eyes Approval Before Deleting Staff Audit Data</span>
                <Switch
                  checked={state.offboardingPolicy.requireApproval}
                  onCheckedChange={(v) => updatePolicy("offboardingPolicy", { requireApproval: v }, actor)}
                />
              </label>
            </div>
          </section>

          {/* 5. IP Allowlist / Blocklist with CIDR Validation & Self-Lockout Protection */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">IP Allowlist &amp; Blocklist</h2>
              <Switch
                checked={state.ipPolicy.enabled}
                onCheckedChange={handleToggleIpPolicy}
                aria-label="Enable IP allowlist and blocklist"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-[11px]">
              <span>
                Your current IP: <code className="font-mono font-semibold text-foreground">{CURRENT_OPERATOR_IP}</code>
                {!operatorCoveredByAllowlist ? (
                  <span className="ml-2 text-amber-700 dark:text-amber-400">· Not in allowlist</span>
                ) : (
                  <span className="ml-2 text-emerald-700 dark:text-emerald-400">· Protected</span>
                )}
              </span>
              {!state.ipPolicy.allowlist.includes(`${CURRENT_OPERATOR_IP}/32`) &&
              !state.ipPolicy.allowlist.includes(CURRENT_OPERATOR_IP) ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[10px]"
                  onClick={() => addAllowIp(`${CURRENT_OPERATOR_IP}/32`)}
                >
                  <Plus className="mr-1 h-2.5 w-2.5" /> Add my IP
                </Button>
              ) : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[11px]">Allowlist ({state.ipPolicy.allowlist.length})</Label>
                <div className="flex gap-1">
                  <Input
                    value={newAllowIp}
                    onChange={(e) => {
                      setNewAllowIp(e.target.value);
                      if (allowIpError) setAllowIpError("");
                    }}
                    placeholder="e.g. 203.0.113.0/24"
                    className="h-7 text-xs font-mono"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2"
                    onClick={() => addAllowIp(newAllowIp)}
                    aria-label="Add IP to allowlist"
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
                {allowIpError ? <p className="text-[10px] text-rose-600 dark:text-rose-400">{allowIpError}</p> : null}
                <div className="flex flex-wrap gap-1">
                  {state.ipPolicy.allowlist.map((ip) => (
                    <Badge key={ip} variant="secondary" className="gap-1 font-mono text-[10px]">
                      {ip}
                      <button
                        type="button"
                        onClick={() => removeAllowIp(ip)}
                        aria-label={`Remove ${ip} from allowlist`}
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[11px]">Blocklist ({state.ipPolicy.blocklist.length})</Label>
                <div className="flex gap-1">
                  <Input
                    value={newBlockIp}
                    onChange={(e) => {
                      setNewBlockIp(e.target.value);
                      if (blockIpError) setBlockIpError("");
                    }}
                    placeholder="e.g. 185.220.101.44"
                    className="h-7 text-xs font-mono"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2"
                    onClick={addBlockIp}
                    aria-label="Add IP to blocklist"
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
                {blockIpError ? <p className="text-[10px] text-rose-600 dark:text-rose-400">{blockIpError}</p> : null}
                <div className="flex flex-wrap gap-1">
                  {state.ipPolicy.blocklist.map((ip) => (
                    <Badge key={ip} variant="destructive" className="gap-1 font-mono text-[10px]">
                      {ip}
                      <button
                        type="button"
                        onClick={() =>
                          updatePolicy("ipPolicy", { blocklist: state.ipPolicy.blocklist.filter((x) => x !== ip) }, actor)
                        }
                        aria-label={`Remove ${ip} from blocklist`}
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 6. Enterprise SSO Configuration (Copyable SP URLs, SAML-to-RBAC Mapping, Test Handshake) */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">Single Sign-On (SAML 2.0 / OIDC)</h2>
                {ssoDirty ? (
                  <Badge variant="outline" className="border-amber-400 text-[10px] text-amber-700 dark:text-amber-300">
                    Unsaved
                  </Badge>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={ssoDraft.enabled}
                  onCheckedChange={(v) => setSsoDraft((s) => ({ ...s, enabled: v }))}
                  aria-label="Enable Single Sign-On"
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  disabled={!ssoDirty}
                  onClick={saveSsoPolicy}
                >
                  <Save className="mr-1 h-3 w-3" /> Save
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Identity Provider</Label>
                <Select
                  value={ssoDraft.provider}
                  onValueChange={(v) => setSsoDraft((s) => ({ ...s, provider: v as SSOPolicy["provider"] }))}
                >
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="okta">Okta</SelectItem>
                    <SelectItem value="azure-ad">Microsoft Entra ID (Azure AD)</SelectItem>
                    <SelectItem value="google">Google Workspace</SelectItem>
                    <SelectItem value="auth0">Auth0</SelectItem>
                    <SelectItem value="custom">Custom SAML 2.0</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">SP Entity ID</Label>
                <Input
                  value={ssoDraft.entityId ?? ""}
                  onChange={(e) => setSsoDraft((s) => ({ ...s, entityId: e.target.value }))}
                  placeholder={`urn:pfaas:${tenantSlug}`}
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px]">IdP Metadata XML URL</Label>
              <Input
                value={ssoDraft.metadataUrl ?? ""}
                onChange={(e) => setSsoDraft((s) => ({ ...s, metadataUrl: e.target.value }))}
                placeholder="https://idp.company.com/app/exk123/sso/saml/metadata"
                className="h-8 text-xs font-mono"
              />
            </div>

            {/* Copyable SP endpoints */}
            <div className="space-y-1.5 rounded-md border bg-muted/30 p-2.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">ACS Callback URL:</span>
                <div className="flex items-center gap-1 min-w-0">
                  <code className="truncate font-mono text-[10px] text-foreground">{acsUrl}</code>
                  <Button type="button" size="sm" variant="ghost" className="h-6 w-6 shrink-0 p-0" onClick={() => copyText(acsUrl, "ACS URL")} aria-label="Copy ACS URL">
                    <Copy className="h-3 w-3" />
                  </Button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">SP Metadata XML:</span>
                <div className="flex items-center gap-1 min-w-0">
                  <code className="truncate font-mono text-[10px] text-foreground">{spMetadataUrl}</code>
                  <Button type="button" size="sm" variant="ghost" className="h-6 w-6 shrink-0 p-0" onClick={() => copyText(spMetadataUrl, "SP Metadata URL")} aria-label="Copy SP Metadata URL">
                    <Copy className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            </div>

            {/* SAML-to-RBAC Group Mapping */}
            <div className="space-y-1.5">
              <Label className="text-[11px]">SAML Group → RBAC Role Mapping ({roleMappings.length})</Label>
              <div className="flex gap-1.5">
                <Input
                  value={newIdpGroup}
                  onChange={(e) => setNewIdpGroup(e.target.value)}
                  placeholder="IdP group claim (e.g. PF-Auditors)"
                  className="h-7 text-xs font-mono"
                />
                <Select value={newMappedRole} onValueChange={setNewMappedRole}>
                  <SelectTrigger className="h-7 w-28 text-xs capitalize"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLE_OPTIONS.map((r) => (
                      <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button type="button" size="sm" variant="outline" className="h-7 px-2" onClick={addSamlMapping} aria-label="Add SAML role mapping">
                  <Plus className="h-3 w-3" />
                </Button>
              </div>
              <div className="flex flex-wrap gap-1">
                {roleMappings.map((m) => (
                  <Badge key={m.id} variant="outline" className="gap-1 font-mono text-[10px]">
                    {m.idpGroup} → <span className="capitalize font-sans font-semibold">{m.role}</span>
                    <button type="button" onClick={() => removeSamlMapping(m.id)} aria-label={`Remove mapping ${m.idpGroup}`}>
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs">
                <Switch
                  checked={ssoDraft.enforceSso}
                  onCheckedChange={(v) => setSsoDraft((s) => ({ ...s, enforceSso: v }))}
                />
                <span>Enforce SSO (disable password login)</span>
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                disabled={testingHandshake}
                onClick={runSsoHandshake}
              >
                <Zap className="mr-1 h-3 w-3" />
                {testingHandshake ? "Testing…" : "Test Handshake"}
              </Button>
            </div>

            {handshakeResult ? (
              <div className="rounded-md border border-emerald-500/40 bg-emerald-500/5 p-2.5 text-[11px] space-y-1">
                <div className="flex items-center justify-between font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    SAML Handshake Passed ({handshakeResult.latencyMs}ms)
                  </span>
                  <span className="font-mono text-[10px]">{new Date(handshakeResult.timestamp).toLocaleTimeString()}</span>
                </div>
                {handshakeResult.checks.map((c) => (
                  <p key={c.label} className="text-muted-foreground">
                    <strong className="text-foreground">{c.label}:</strong> {c.detail}
                  </p>
                ))}
              </div>
            ) : null}
          </section>
        </div>

        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Security Event Log ({events.length})</h2>
          <DataTable
            columns={[
              { key: "type", header: "Event", cell: (e) => <span className="font-mono text-xs">{e.type}</span> },
              { key: "user", header: "Operator", cell: (e) => <span className="text-xs font-medium">{e.userName}</span> },
              { key: "ip", header: "IP Address", cell: (e) => <span className="font-mono text-xs">{e.ipAddress ?? "—"}</span> },
              {
                key: "severity",
                header: "Severity",
                cell: (e) => (
                  <Badge variant={e.severity === "critical" ? "destructive" : "outline"} className="text-[10px] capitalize">
                    {e.severity}
                  </Badge>
                ),
              },
              { key: "timestamp", header: "Timestamp", cell: (e) => <span className="text-xs text-muted-foreground">{new Date(e.timestamp).toLocaleString()}</span> },
            ]}
            data={events}
            rowKey={(e) => e.id}
            pageSize={10}
          />
        </section>
      </PageContent>

      {/* Emergency Global Session Revocation Confirmation */}
      <AlertDialog open={panicOpen} onOpenChange={setPanicOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <ShieldAlert className="h-5 w-5" />
              Revoke All Active Staff Sessions?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This emergency security control immediately invalidates all active operator JWTs, SSO sessions, and refresh tokens across every staff account. Every operator will be forced to re-authenticate with 2FA.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-1">
            <Label htmlFor="panic-confirm-input" className="text-xs">
              Type <code className="rounded bg-muted px-1 font-mono font-semibold">REVOKE ALL</code> to confirm
            </Label>
            <Input
              id="panic-confirm-input"
              value={panicConfirmText}
              onChange={(e) => setPanicConfirmText(e.target.value)}
              placeholder="REVOKE ALL"
              className="font-mono text-xs"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={panicConfirmText.trim() !== "REVOKE ALL"}
              onClick={executePanicRevoke}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              Execute Global Revocation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
