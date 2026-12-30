"use client";

/**
 * Trading Credentials & Terminal Access Vault (`?view=trading-credentials`).
 *
 * Institutional prop-firm credential security & session control desk:
 * - Multi-account fleet vault merged with live Bridge Servers, Manual
 *   Provisioned Accounts, Provisioning Overrides, and Account State locks
 * - RBAC-gated mutations (`getTradingRoleCapabilities`) — read-only roles can
 *   inspect non-secret connection telemetry but cannot reveal/rotate secrets,
 *   revoke sessions, toggle read-only locks, edit IP allowlists, or dispatch
 * - Audited Master Password reveal with 30-second auto-mask countdown timer
 * - Separate Master / Investor password rotation, force-change on next login,
 *   optional active-session kill, and 15-minute burn-after-reading handoff link
 * - Active terminal session monitor with Multi-Country (account-sharing) and
 *   VPN/Proxy detection, per-session & bulk kill, and IPv4/CIDR allowlisting
 * - Metadata-only CSV export (never exports plaintext passwords)
 */

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  Globe,
  KeyRound,
  Link2,
  Lock,
  Mail,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Wifi,
  WifiOff,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantAccounts, getTenantTraders } from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  getManualAccountRecords,
  useManualAccountsVersion,
} from "@/modules/trading/manual-accounts-store";
import {
  getProvisioningOverrides,
  useProvisioningOpsVersion,
} from "@/modules/trading/account-provisioning-store";
import {
  getAccountState,
  useAccountStateVersion,
} from "@/modules/trading/account-state-store";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  MASTER_REVEAL_TTL_SECONDS,
  REVEAL_REASON_PRESETS,
  ROTATION_REASON_PRESETS,
  buildConnectionCardText,
  buildCredentialVaultRows,
  buildServerConfigFile,
  buildVaultAuditCsvRows,
  computeVaultMetrics,
  evaluatePasswordStrength,
  filterAndSortVaultRows,
  generateStrongTradingPassword,
  validateDispatchInput,
  validateIpOrCidr,
  validatePasswordRotationInput,
  validateRevealAuditReason,
  type AccountStateSnapshot,
  type CredentialDeliveryChannel,
  type CredentialVaultQueueTab,
  type CredentialVaultRow,
  type CredentialVaultSortKey,
  type PasswordRotationScope,
  type SessionNetworkClass,
} from "@/modules/trading/trading-credentials-logic";
import {
  bulkDispatchCredentials,
  bulkRotateVaultPasswords,
  dispatchAccountCredentials,
  getTenantCredentialOverrides,
  logCredentialCopy,
  logCredentialReveal,
  revokeTerminalSessions,
  rotateVaultPasswords,
  toggleCredentialReadOnlyLock,
  toggleForcePasswordChange,
  updateAccountIpAllowlist,
  useTradingCredentialsVersion,
} from "@/modules/trading/trading-credentials-store";

function formatShortDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function networkClassBadgeClass(kind: SessionNetworkClass): string {
  switch (kind) {
    case "vpn-proxy":
      return "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300";
    case "vps":
      return "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300";
    case "datacenter":
      return "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    default:
      return "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  }
}

function deliveryStatusBadge(status: CredentialVaultRow["deliveryStatus"]) {
  if (status === "bounced") {
    return (
      <Badge variant="outline" className="border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[10px]">
        Bounced
      </Badge>
    );
  }
  if (status === "pending") {
    return (
      <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px]">
        Pending
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px]">
      Delivered
    </Badge>
  );
}

function getInitialQuerySelection(): { account?: string; login?: string } {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  return {
    account: params.get("account") ?? undefined,
    login: params.get("login") ?? undefined,
  };
}

export function TradingCredentialsPage() {
  const { runtime, navigate } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "platform";
  const actorLabel = runtime.user?.name ?? runtime.user?.email ?? "prop-admin";
  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canMutate = caps.canWriteAccounts;
  const canNotify = caps.canNotifyTraderFromPosition;
  const canExport = caps.canExportAccounts;

  const manualVersion = useManualAccountsVersion();
  const provisioningVersion = useProvisioningOpsVersion();
  const accountStateVersion = useAccountStateVersion();
  const vaultVersion = useTradingCredentialsVersion();

  const allRows = useMemo(() => {
    const accounts = getTenantAccounts(tenantId);
    const traders = getTenantTraders(tenantId);
    const bridgeServers = getBridgeServers();
    const manualRecords = getManualAccountRecords(tenantId);
    const provisioningOverrides = getProvisioningOverrides(tenantId);
    const vaultOverrides = getTenantCredentialOverrides(tenantId);

    const accountStates: Record<string, AccountStateSnapshot | undefined> = {};
    for (const acc of accounts) {
      accountStates[acc.id] = getAccountState(acc.id);
    }

    return buildCredentialVaultRows({
      accounts,
      traders,
      bridgeServers,
      manualRecords,
      provisioningOverrides,
      accountStates,
      vaultOverrides,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, manualVersion, provisioningVersion, accountStateVersion, vaultVersion]);

  const metrics = useMemo(() => computeVaultMetrics(allRows), [allRows]);

  const [tab, setTab] = useState<CredentialVaultQueueTab>("all");
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState<"all" | "MT5" | "MT4" | "DXTrade">("all");
  const [sortBy, setSortBy] = useState<CredentialVaultSortKey>("risk-desc");

  const filteredRows = useMemo(
    () => filterAndSortVaultRows(allRows, { tab, search, platform, sortBy }),
    [allRows, tab, search, platform, sortBy],
  );

  const [selectedAccountId, setSelectedAccountId] = useState<string>(() => {
    const q = getInitialQuerySelection();
    if (q.account) return q.account;
    if (q.login) {
      const hit = allRows.find((r) => r.login === q.login);
      if (hit) return hit.accountId;
    }
    return allRows[0]?.accountId ?? "";
  });

  const selectedRow = useMemo(
    () =>
      filteredRows.find((r) => r.accountId === selectedAccountId) ??
      allRows.find((r) => r.accountId === selectedAccountId) ??
      filteredRows[0] ??
      allRows[0] ??
      null,
    [filteredRows, allRows, selectedAccountId],
  );

  const visibleIds = useMemo(
    () => filteredRows.map((r) => r.accountId),
    [filteredRows],
  );
  const selection = useRowSelection("trading-credentials", visibleIds);
  const selectedVaultRows = useMemo(
    () => allRows.filter((r) => selection.selectedIds.has(r.accountId)),
    [allRows, selection.selectedIds],
  );

  // Auto-mask reveal state (strictly per selected account)
  const [revealedForId, setRevealedForId] = useState<string | null>(null);
  const [revealSecondsLeft, setRevealSecondsLeft] = useState(0);
  const [investorVisible, setInvestorVisible] = useState(false);

  useEffect(() => {
    if (selectedRow?.accountId !== revealedForId) {
      setRevealedForId(null);
      setRevealSecondsLeft(0);
    }
    setInvestorVisible(false);
  }, [selectedRow?.accountId, revealedForId]);

  useEffect(() => {
    if (!revealedForId || revealSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setRevealSecondsLeft((prev) => {
        if (prev <= 1) {
          setRevealedForId(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [revealedForId, revealSecondsLeft]);

  const masterVisible =
    Boolean(selectedRow) &&
    revealedForId === selectedRow?.accountId &&
    revealSecondsLeft > 0;

  // Dialog states
  const [revealDialogOpen, setRevealDialogOpen] = useState(false);
  const [revealReason, setRevealReason] = useState<string>(REVEAL_REASON_PRESETS[0]);
  const [revealError, setRevealError] = useState<string | null>(null);

  const [rotateDialogOpen, setRotateDialogOpen] = useState(false);
  const [rotateScope, setRotateScope] = useState<PasswordRotationScope>("master");
  const [rotateMasterPw, setRotateMasterPw] = useState("");
  const [rotateInvestorPw, setRotateInvestorPw] = useState("");
  const [rotateReason, setRotateReason] = useState<string>(ROTATION_REASON_PRESETS[0]);
  const [rotateForceChange, setRotateForceChange] = useState(true);
  const [rotateKillSessions, setRotateKillSessions] = useState(true);
  const [rotateDispatch, setRotateDispatch] = useState<CredentialDeliveryChannel | "none">(
    "one-time-link",
  );
  const [rotateError, setRotateError] = useState<string | null>(null);

  const [lockDialogOpen, setLockDialogOpen] = useState(false);
  const [lockReason, setLockReason] = useState("");

  const [dispatchDialogOpen, setDispatchDialogOpen] = useState(false);
  const [dispatchChannel, setDispatchChannel] =
    useState<CredentialDeliveryChannel>("one-time-link");
  const [dispatchEmailOverride, setDispatchEmailOverride] = useState("");
  const [dispatchError, setDispatchError] = useState<string | null>(null);

  const [bulkRotateOpen, setBulkRotateOpen] = useState(false);
  const [bulkRotateReason, setBulkRotateReason] = useState<string>(
    ROTATION_REASON_PRESETS[1],
  );
  const [bulkKillSessions, setBulkKillSessions] = useState(true);

  const [bulkDispatchOpen, setBulkDispatchOpen] = useState(false);
  const [bulkDispatchChannel, setBulkDispatchChannel] =
    useState<CredentialDeliveryChannel>("one-time-link");

  const [newAllowIp, setNewAllowIp] = useState("");
  const [allowIpError, setAllowIpError] = useState<string | null>(null);

  const copyWithAudit = async (
    value: string,
    field: "master" | "investor" | "login" | "server" | "handoff-link" | "webterminal-url",
    label: string,
  ) => {
    if (!selectedRow) return;
    if (field === "master" && !canMutate) {
      toast({
        title: "Restricted by RBAC",
        description: "Account write permission is required to copy the master password.",
        variant: "destructive",
      });
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      logCredentialCopy({
        tenantId,
        accountId: selectedRow.accountId,
        login: selectedRow.login,
        actor: actorLabel,
        field,
      });
      toast({ title: `${label} copied`, description: `Audit entry logged for #${selectedRow.login}.` });
    } catch {
      toast({
        title: "Clipboard unavailable",
        description: "Copy manually from the visible field.",
        variant: "destructive",
      });
    }
  };

  const openRotateModal = (row: CredentialVaultRow, presetScope: PasswordRotationScope = "master", presetReason?: string) => {
    setRotateScope(presetScope);
    setRotateMasterPw(generateStrongTradingPassword());
    setRotateInvestorPw(generateStrongTradingPassword());
    setRotateReason(presetReason ?? ROTATION_REASON_PRESETS[0]);
    setRotateForceChange(true);
    setRotateKillSessions(row.activeSessionsCount > 0);
    setRotateDispatch("one-time-link");
    setRotateError(null);
    setRotateDialogOpen(true);
  };

  const handleConfirmReveal = () => {
    if (!selectedRow) return;
    const check = validateRevealAuditReason(revealReason);
    if (!check.valid) {
      setRevealError(check.error);
      return;
    }
    logCredentialReveal({
      tenantId,
      accountId: selectedRow.accountId,
      login: selectedRow.login,
      actor: actorLabel,
      reason: revealReason.trim(),
    });
    setRevealedForId(selectedRow.accountId);
    setRevealSecondsLeft(MASTER_REVEAL_TTL_SECONDS);
    setRevealDialogOpen(false);
    setRevealError(null);
    toast({
      title: "Master password revealed",
      description: `Auto-masking in ${MASTER_REVEAL_TTL_SECONDS}s. Audit log recorded.`,
    });
  };

  const handleConfirmRotate = () => {
    if (!selectedRow) return;
    const check = validatePasswordRotationInput({
      scope: rotateScope,
      masterPassword: rotateMasterPw,
      investorPassword: rotateInvestorPw,
      reason: rotateReason,
    });
    if (!check.valid) {
      setRotateError(check.error);
      return;
    }
    const activeSessionIds = selectedRow.sessions
      .filter((s) => s.active)
      .map((s) => s.id);
    rotateVaultPasswords({
      tenantId,
      accountId: selectedRow.accountId,
      login: selectedRow.login,
      actor: actorLabel,
      scope: rotateScope,
      masterPassword: rotateMasterPw.trim(),
      investorPassword: rotateInvestorPw.trim(),
      reason: rotateReason.trim(),
      forceChangeOnNextLogin: rotateForceChange,
      revokeActiveSessions: rotateKillSessions,
      currentSessionIds: activeSessionIds,
      dispatchChannel: rotateDispatch === "none" ? null : rotateDispatch,
    });
    setRevealedForId(null);
    setRevealSecondsLeft(0);
    setRotateDialogOpen(false);
    setRotateError(null);
    toast({
      title: "Credentials rotated",
      description: `#${selectedRow.login} updated${
        rotateKillSessions && activeSessionIds.length > 0
          ? `, ${activeSessionIds.length} active session(s) terminated`
          : ""
      }.`,
    });
  };

  const handleConfirmLockToggle = () => {
    if (!selectedRow) return;
    const nextLocked = !selectedRow.readOnlyLocked;
    const reason = lockReason.trim() || (nextLocked ? "Pre-payout security review" : "Review cleared — trading restored");
    toggleCredentialReadOnlyLock({
      tenantId,
      accountId: selectedRow.accountId,
      login: selectedRow.login,
      actor: actorLabel,
      locked: nextLocked,
      reason,
    });
    setLockDialogOpen(false);
    setLockReason("");
    toast({
      title: nextLocked ? "Read-only lock enabled" : "Full trading access restored",
      description: `#${selectedRow.login} synced with account-state controls.`,
    });
  };

  const handleConfirmDispatch = () => {
    if (!selectedRow) return;
    const check = validateDispatchInput({
      channel: dispatchChannel,
      emailOverride: dispatchEmailOverride,
    });
    if (!check.valid) {
      setDispatchError(check.error);
      return;
    }
    const link = dispatchAccountCredentials({
      tenantId,
      accountId: selectedRow.accountId,
      login: selectedRow.login,
      actor: actorLabel,
      channel: dispatchChannel,
      emailOverride: dispatchEmailOverride.trim() || undefined,
    });
    setDispatchDialogOpen(false);
    setDispatchError(null);
    toast({
      title:
        dispatchChannel === "one-time-link"
          ? "One-time handoff link created"
          : "Credentials dispatched",
      description: link
        ? `Expires in 15 minutes for #${selectedRow.login}.`
        : `Sent via ${dispatchChannel} for #${selectedRow.login}.`,
    });
  };

  const handleAddAllowIp = () => {
    if (!selectedRow || !canMutate) return;
    const check = validateIpOrCidr(newAllowIp);
    if (!check.valid) {
      setAllowIpError(check.error);
      return;
    }
    const normalized = newAllowIp.trim();
    if (selectedRow.ipAllowlist.includes(normalized)) {
      setAllowIpError("This IP or CIDR rule is already allowlisted.");
      return;
    }
    updateAccountIpAllowlist({
      tenantId,
      accountId: selectedRow.accountId,
      login: selectedRow.login,
      actor: actorLabel,
      ipAllowlist: [...selectedRow.ipAllowlist, normalized],
      enforceIpAllowlist: selectedRow.enforceIpAllowlist,
    });
    setNewAllowIp("");
    setAllowIpError(null);
    toast({ title: "IP added to allowlist", description: normalized });
  };

  const handleExportMetadataCsv = () => {
    const csvRows = buildVaultAuditCsvRows(filteredRows);
    exportToCsv(
      csvRows,
      [
        { key: "accountId", header: "Account ID", value: (r) => r.accountId },
        { key: "login", header: "Login", value: (r) => r.login },
        { key: "traderName", header: "Trader", value: (r) => r.traderName },
        { key: "traderEmail", header: "Email", value: (r) => r.traderEmail },
        { key: "platform", header: "Platform", value: (r) => r.platform },
        { key: "phase", header: "Phase", value: (r) => r.phase },
        { key: "serverName", header: "Server", value: (r) => r.serverName },
        { key: "managerGroup", header: "Manager Group", value: (r) => r.managerGroup },
        { key: "passwordAgeDays", header: "Password Age (d)", value: (r) => r.passwordAgeDays },
        { key: "passwordStrength", header: "Strength", value: (r) => r.passwordStrength },
        { key: "rotationDue", header: "Rotation Due", value: (r) => r.rotationDue },
        { key: "forceChangeOnNextLogin", header: "Force Change Next Login", value: (r) => r.forceChangeOnNextLogin },
        { key: "readOnlyLocked", header: "Read-Only Locked", value: (r) => r.readOnlyLocked },
        { key: "deliveryStatus", header: "Delivery Status", value: (r) => r.deliveryStatus },
        { key: "activeSessionsCount", header: "Active Sessions", value: (r) => r.activeSessionsCount },
        { key: "distinctCountries", header: "Countries", value: (r) => r.distinctCountries },
        { key: "riskLevel", header: "Risk Level", value: (r) => r.riskLevel },
        { key: "alertCodes", header: "Alerts", value: (r) => r.alertCodes },
        { key: "enforceIpAllowlist", header: "Enforce IP Allowlist", value: (r) => r.enforceIpAllowlist },
        { key: "lastRotatedAt", header: "Last Rotated At", value: (r) => r.lastRotatedAt },
      ],
      "trading-credentials-vault-metadata.csv",
    );
    toast({
      title: "Vault metadata exported",
      description: `${csvRows.length} rows exported. Plaintext passwords are excluded.`,
    });
  };

  const tabCounts = useMemo(() => {
    return {
      all: allRows.length,
      alerts: allRows.filter((r) => r.multiCountrySession || r.hasVpnOrProxySession).length,
      "rotation-due": allRows.filter((r) => r.rotationDue).length,
      "read-only": allRows.filter((r) => r.readOnlyLocked).length,
      "delivery-issues": allRows.filter((r) => r.deliveryStatus !== "delivered").length,
      "never-logged-in": allRows.filter((r) => r.neverLoggedIn).length,
    } satisfies Record<CredentialVaultQueueTab, number>;
  }, [allRows]);

  const masterStrength = useMemo(
    () => evaluatePasswordStrength(rotateMasterPw),
    [rotateMasterPw],
  );

  return (
    <Page>
      <PageHeader
        title="Trading Credentials & Access Vault"
        description="Manage MT5, MT4, and DXTrade logins, audited password rotation, active terminal sessions, IP/VPS allowlists, and secure one-time handoff links."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("server-catalog")}
            >
              <Server className="mr-1.5 h-3.5 w-3.5" />
              Servers
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("account-provisioning")}
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Provisioning
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!canExport || filteredRows.length === 0}
              onClick={handleExportMetadataCsv}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export Metadata CSV
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {/* RBAC & Security Audit Guarantee Banner */}
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs",
            canMutate
              ? "border-sky-500/30 bg-sky-500/5 text-foreground"
              : "border-amber-500/40 bg-amber-500/10 text-foreground",
          )}
        >
          <div className="flex items-center gap-2.5">
            {canMutate ? (
              <ShieldCheck className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            ) : (
              <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <span>
              {canMutate ? (
                <>
                  <strong>Vault audit enforcement active.</strong> Every master password reveal (30s auto-mask), copy, rotation, session termination, and read-only lock is persisted and recorded under <strong>{actorLabel}</strong>.
                </>
              ) : (
                <>
                  <strong>Read-only inspection mode.</strong> Your current role lacks <code>account.write</code> permission — secret reveals, rotations, session kills, and IP allowlist edits are locked.
                </>
              )}
            </span>
          </div>
          <Badge variant="outline" className="text-[10px] font-mono">
            Policy: 90d rotation · 15m OTL
          </Badge>
        </div>

        {/* 5-Card Vault KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Active Logins"
            value={metrics.activeLogins}
            deltaLabel={`${metrics.totalActiveSessions} live session(s) / ${metrics.totalAccounts} accounts`}
            icon={Wifi}
          />
          <MetricCard
            label="Rotation Due (>90d)"
            value={metrics.rotationDueCount}
            deltaLabel="Exceeds firm password policy"
            icon={KeyRound}
            tone={metrics.rotationDueCount > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Session Alerts"
            value={metrics.sessionAlertCount}
            deltaLabel="Multi-country / VPN logins"
            icon={ShieldAlert}
            tone={metrics.sessionAlertCount > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Read-Only Locked"
            value={metrics.readOnlyCount}
            deltaLabel="Investor-only / trading disabled"
            icon={Lock}
            tone={metrics.readOnlyCount > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Delivery Issues"
            value={metrics.deliveryIssueCount}
            deltaLabel={`${metrics.neverLoggedInCount} never logged in`}
            icon={Mail}
            tone={metrics.deliveryIssueCount > 0 ? "warning" : "default"}
          />
        </div>

        {/* Triage Tabs + Filters */}
        <Card>
          <CardContent className="space-y-3 pt-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "All Vault" },
                  { id: "alerts", label: "Security Alerts" },
                  { id: "rotation-due", label: "Rotation Due" },
                  { id: "read-only", label: "Read-Only" },
                  { id: "delivery-issues", label: "Delivery Issues" },
                  { id: "never-logged-in", label: "Never Logged In" },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <Button
                    key={item.id}
                    variant={active ? "default" : "outline"}
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                    onClick={() => {
                      setTab(item.id);
                      selection.clear();
                    }}
                  >
                    {item.label}
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                        active
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {tabCounts[item.id]}
                    </span>
                  </Button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search login, trader, email, server, group, or IP..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <Select
                value={platform}
                onValueChange={(v) => setPlatform(v as typeof platform)}
              >
                <SelectTrigger className="h-8 w-[135px] text-xs">
                  <SelectValue placeholder="Platform" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Platforms</SelectItem>
                  <SelectItem value="MT5">MT5</SelectItem>
                  <SelectItem value="MT4">MT4</SelectItem>
                  <SelectItem value="DXTrade">DXTrade</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={sortBy}
                onValueChange={(v) => setSortBy(v as CredentialVaultSortKey)}
              >
                <SelectTrigger className="h-8 w-[170px] text-xs">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="risk-desc">Highest Risk First</SelectItem>
                  <SelectItem value="age-desc">Oldest Password First</SelectItem>
                  <SelectItem value="sessions-desc">Most Active Sessions</SelectItem>
                  <SelectItem value="login-asc">Login # (Ascending)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {selection.count > 0 && (
          <BulkActionsBar
            count={selection.count}
            total={visibleIds.length}
            onClear={selection.clear}
          >
            <Button
              size="sm"
              variant="default"
              disabled={!canMutate}
              onClick={() => setBulkRotateOpen(true)}
            >
              <RotateCw className="mr-1.5 h-3.5 w-3.5" />
              Bulk Rotate Master
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canNotify}
              onClick={() => setBulkDispatchOpen(true)}
            >
              <Send className="mr-1.5 h-3.5 w-3.5" />
              Bulk Resend Credentials
            </Button>
          </BulkActionsBar>
        )}

        {/* Split Workbench */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Panel: Vault Fleet List */}
          <Card className="lg:col-span-5">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">Credentials Vault Fleet</CardTitle>
                  <CardDescription className="text-xs">
                    {filteredRows.length} matching trading login(s)
                  </CardDescription>
                </div>
                {visibleIds.length > 0 && (
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Checkbox
                      checked={selection.isAllSelected(visibleIds)}
                      onCheckedChange={() => selection.toggleAll(visibleIds)}
                    />
                    Select all
                  </label>
                )}
              </div>
            </CardHeader>
            <CardContent className="max-h-[760px] space-y-2 overflow-y-auto pr-2">
              {filteredRows.length === 0 ? (
                <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                  No trading credentials match the active filter.
                </div>
              ) : (
                filteredRows.map((row) => {
                  const isSelected = selectedRow?.accountId === row.accountId;
                  return (
                    <div
                      key={row.accountId}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedAccountId(row.accountId)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedAccountId(row.accountId);
                        }
                      }}
                      className={cn(
                        "rounded-lg border p-3 transition-colors cursor-pointer",
                        isSelected
                          ? "border-primary bg-primary/5 shadow-sm"
                          : "border-border hover:bg-muted/40",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Checkbox
                            className="mt-0.5"
                            checked={selection.isSelected(row.accountId)}
                            onClick={(e) => e.stopPropagation()}
                            onCheckedChange={() => selection.toggle(row.accountId)}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold text-foreground">
                                #{row.login}
                              </span>
                              <Badge variant="secondary" className="text-[10px]">
                                {row.platform}
                              </Badge>
                              {row.riskLevel === "critical" && (
                                <Badge className="bg-rose-600 text-white hover:bg-rose-600 text-[10px]">
                                  Critical
                                </Badge>
                              )}
                              {row.readOnlyLocked && (
                                <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px]">
                                  RO
                                </Badge>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-xs font-medium text-foreground">
                              {row.traderName}
                            </div>
                            <div className="truncate font-mono text-[10px] text-muted-foreground">
                              {row.serverName} · {row.managerGroup}
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right space-y-1">
                          <div>{deliveryStatusBadge(row.deliveryStatus)}</div>
                          <div
                            className={cn(
                              "font-mono text-[10px]",
                              row.rotationDue
                                ? "font-semibold text-amber-600 dark:text-amber-400"
                                : "text-muted-foreground",
                            )}
                          >
                            {row.passwordAgeDays}d age
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-[10px] text-muted-foreground">
                        <span className="flex items-center gap-1">
                          {row.activeSessionsCount > 0 ? (
                            <>
                              <Wifi className="h-3 w-3 text-emerald-500" />
                              {row.activeSessionsCount} active session(s)
                            </>
                          ) : (
                            <>
                              <WifiOff className="h-3 w-3" />
                              {row.neverLoggedIn ? "Never logged in" : "Offline"}
                            </>
                          )}
                        </span>
                        {row.multiCountrySession && (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            {row.distinctCountries.join(" + ")}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Right Panel: Selected Account Credential & Session Inspector */}
          <div className="space-y-4 lg:col-span-7">
            {!selectedRow ? (
              <Card>
                <CardContent className="p-10 text-center text-sm text-muted-foreground">
                  Select a trading login from the vault fleet to inspect credentials, sessions, and audit history.
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Inspector Header + Deep Links */}
                <Card>
                  <CardContent className="space-y-3 pt-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-mono text-lg font-bold text-foreground">
                            Login #{selectedRow.login}
                          </h2>
                          <Badge variant="secondary">{selectedRow.platform}</Badge>
                          <Badge variant="outline" className="capitalize">
                            {selectedRow.phase}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={cn(
                              selectedRow.effectiveAccountStatus === "active"
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                            )}
                          >
                            {selectedRow.effectiveAccountStatus}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {selectedRow.traderName}
                          </span>{" "}
                          · {selectedRow.emailTarget} · ${selectedRow.balance.toLocaleString()} · {selectedRow.leverage}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => navigate("account-workspace")}
                        >
                          Workspace
                          <ExternalLink className="ml-1 h-3 w-3" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => navigate("account-configuration")}
                        >
                          Config
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => navigate("account-ip-addresses")}
                        >
                          IP Forensics
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => navigate("trader-detail")}
                        >
                          Trader
                        </Button>
                      </div>
                    </div>

                    {/* Security Alerts Callout */}
                    {selectedRow.alerts.length > 0 && (
                      <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                        {selectedRow.alerts.map((alert) => (
                          <div
                            key={alert.code}
                            className="flex flex-wrap items-start justify-between gap-2 text-xs"
                          >
                            <div className="flex items-start gap-2">
                              <AlertTriangle
                                className={cn(
                                  "mt-0.5 h-3.5 w-3.5 shrink-0",
                                  alert.severity === "critical"
                                    ? "text-rose-600 dark:text-rose-400"
                                    : alert.severity === "warning"
                                      ? "text-amber-600 dark:text-amber-400"
                                      : "text-sky-600 dark:text-sky-400",
                                )}
                              />
                              <div>
                                <div className="font-semibold text-foreground">
                                  {alert.title}
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {alert.detail}
                                </div>
                              </div>
                            </div>
                            {alert.code === "MULTI_COUNTRY_SESSION" && canMutate && (
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-7 text-[11px]"
                                onClick={() =>
                                  openRotateModal(
                                    selectedRow,
                                    "master",
                                    "Concurrent multi-country session alert — forced credential rotation",
                                  )
                                }
                              >
                                Rotate & Kill Sessions
                              </Button>
                            )}
                            {alert.code === "DELIVERY_BOUNCED" && canNotify && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                onClick={() => {
                                  setDispatchChannel("one-time-link");
                                  setDispatchEmailOverride(selectedRow.emailTarget);
                                  setDispatchError(null);
                                  setDispatchDialogOpen(true);
                                }}
                              >
                                Send One-Time Link
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Master & Investor Credentials Vault Card */}
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <KeyRound className="h-4 w-4 text-primary" />
                          Master & Investor Credentials
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Last rotated {formatShortDateTime(selectedRow.lastRotatedAt)} ({selectedRow.passwordAgeDays}d ago) · Strength:{" "}
                          <span className="font-semibold text-foreground">
                            {selectedRow.passwordStrength.label} ({selectedRow.passwordStrength.score}/100)
                          </span>
                        </CardDescription>
                      </div>
                      <Button
                        size="sm"
                        disabled={!canMutate}
                        onClick={() => openRotateModal(selectedRow, "master")}
                      >
                        <RotateCw className="mr-1.5 h-3.5 w-3.5" />
                        Rotate Passwords
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {/* Master Password Row */}
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            Master (Trading) Password
                          </div>
                          <div className="mt-1 font-mono text-sm font-semibold text-foreground">
                            {masterVisible
                              ? selectedRow.masterPassword
                              : "••••••••••••••••"}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {masterVisible ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 text-xs"
                              onClick={() => {
                                setRevealedForId(null);
                                setRevealSecondsLeft(0);
                              }}
                            >
                              <EyeOff className="mr-1.5 h-3.5 w-3.5" />
                              Mask Now ({revealSecondsLeft}s)
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 text-xs"
                              disabled={!canMutate}
                              onClick={() => {
                                setRevealReason(REVEAL_REASON_PRESETS[0]);
                                setRevealError(null);
                                setRevealDialogOpen(true);
                              }}
                            >
                              <Eye className="mr-1.5 h-3.5 w-3.5" />
                              Reveal (30s)
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs"
                            disabled={!canMutate}
                            onClick={() =>
                              copyWithAudit(
                                selectedRow.masterPassword,
                                "master",
                                "Master password",
                              )
                            }
                          >
                            <Copy className="mr-1.5 h-3.5 w-3.5" />
                            Copy
                          </Button>
                        </div>
                      </div>
                    </div>

                    {/* Investor Password Row */}
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            Investor (Read-Only) Password
                          </div>
                          <div className="mt-1 font-mono text-sm font-semibold text-foreground">
                            {investorVisible
                              ? selectedRow.investorPassword
                              : "••••••••••••••••"}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => setInvestorVisible((v) => !v)}
                          >
                            {investorVisible ? (
                              <EyeOff className="mr-1.5 h-3.5 w-3.5" />
                            ) : (
                              <Eye className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            {investorVisible ? "Hide" : "Show"}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() =>
                              copyWithAudit(
                                selectedRow.investorPassword,
                                "investor",
                                "Investor password",
                              )
                            }
                          >
                            <Copy className="mr-1.5 h-3.5 w-3.5" />
                            Copy
                          </Button>
                        </div>
                      </div>
                    </div>

                    {/* Security Mode Toggles */}
                    <div className="grid gap-3 pt-1 sm:grid-cols-2">
                      <div className="flex items-center justify-between rounded-lg border px-3 py-2.5">
                        <div className="pr-2">
                          <div className="text-xs font-medium text-foreground">
                            Force change on next login
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            Prompts password reset in terminal
                          </div>
                        </div>
                        <Switch
                          disabled={!canMutate}
                          checked={selectedRow.forceChangeOnNextLogin}
                          onCheckedChange={(checked) => {
                            toggleForcePasswordChange({
                              tenantId,
                              accountId: selectedRow.accountId,
                              login: selectedRow.login,
                              actor: actorLabel,
                              enabled: checked,
                            });
                            toast({
                              title: checked
                                ? "Force-change enabled"
                                : "Force-change disabled",
                              description: `Updated for #${selectedRow.login}.`,
                            });
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-lg border px-3 py-2.5">
                        <div className="pr-2">
                          <div className="text-xs font-medium text-foreground">
                            Read-Only / Investor Lock
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {selectedRow.readOnlyLocked
                              ? "Order execution blocked"
                              : "Full trading enabled"}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant={selectedRow.readOnlyLocked ? "outline" : "destructive"}
                          className="h-7 text-[11px]"
                          disabled={!canMutate}
                          onClick={() => {
                            setLockReason("");
                            setLockDialogOpen(true);
                          }}
                        >
                          {selectedRow.readOnlyLocked ? (
                            <>
                              <Unlock className="mr-1 h-3 w-3" />
                              Unlock
                            </>
                          ) : (
                            <>
                              <Lock className="mr-1 h-3 w-3" />
                              Lock RO
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Connection Routing & Secure Handoff Card */}
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <Server className="h-4 w-4 text-primary" />
                          Broker Server Routing & Secure Delivery
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Live bridge server metadata synced with Server Catalog and provisioning overrides
                        </CardDescription>
                      </div>
                      {deliveryStatusBadge(selectedRow.deliveryStatus)}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                      <div className="rounded-md bg-muted/40 p-2.5">
                        <div className="text-[10px] text-muted-foreground">Server</div>
                        <div className="mt-0.5 font-mono font-semibold text-foreground">
                          {selectedRow.serverName}
                        </div>
                      </div>
                      <div className="rounded-md bg-muted/40 p-2.5">
                        <div className="text-[10px] text-muted-foreground">Endpoint</div>
                        <div className="mt-0.5 truncate font-mono font-semibold text-foreground">
                          {selectedRow.serverEndpoint}
                        </div>
                      </div>
                      <div className="rounded-md bg-muted/40 p-2.5">
                        <div className="text-[10px] text-muted-foreground">Region / Ping</div>
                        <div className="mt-0.5 font-semibold text-foreground">
                          {selectedRow.serverRegion} · {selectedRow.serverLatencyMs}ms
                        </div>
                      </div>
                      <div className="rounded-md bg-muted/40 p-2.5">
                        <div className="text-[10px] text-muted-foreground">Execution Book</div>
                        <div className="mt-0.5 truncate font-semibold text-foreground">
                          {selectedRow.executionBook}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2 text-xs">
                      <div>
                        <span className="text-muted-foreground">Manager Group: </span>
                        <span className="font-mono font-medium text-foreground">
                          {selectedRow.managerGroup}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() =>
                            copyWithAudit(
                              selectedRow.serverEndpoint,
                              "server",
                              "Server endpoint",
                            )
                          }
                        >
                          <Copy className="mr-1 h-3 w-3" />
                          Copy Host
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            const cfg = buildServerConfigFile(selectedRow);
                            downloadTextFile(cfg.filename, cfg.content);
                            toast({ title: ".srv profile downloaded", description: cfg.filename });
                          }}
                        >
                          <FileDown className="mr-1 h-3 w-3" />
                          .srv Profile
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            downloadTextFile(
                              `ConnectionCard-${selectedRow.login}.txt`,
                              buildConnectionCardText(selectedRow, false),
                            );
                            toast({
                              title: "Connection card downloaded",
                              description: "Passwords are redacted for safe sharing.",
                            });
                          }}
                        >
                          <FileDown className="mr-1 h-3 w-3" />
                          Safe Card
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() =>
                            copyWithAudit(
                              `https://trade.pfaas.local/?login=${encodeURIComponent(selectedRow.login)}&server=${encodeURIComponent(selectedRow.serverEndpoint)}`,
                              "webterminal-url",
                              "WebTerminal URL",
                            )
                          }
                        >
                          <Globe className="mr-1 h-3 w-3" />
                          WebTerminal URL
                        </Button>
                      </div>
                    </div>

                    {/* One-Time Handoff Link & Dispatch */}
                    <div className="space-y-2 rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs">
                          <div className="font-semibold text-foreground">
                            Credential Delivery ({selectedRow.lastDispatchChannel})
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Last dispatched: {formatShortDateTime(selectedRow.lastDispatchedAt)} · Target: {selectedRow.emailTarget}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            disabled={!canNotify}
                            onClick={() => {
                              dispatchAccountCredentials({
                                tenantId,
                                accountId: selectedRow.accountId,
                                login: selectedRow.login,
                                actor: actorLabel,
                                channel: "one-time-link",
                              });
                              toast({
                                title: "One-time link generated",
                                description: "Valid for 15 minutes (burn after reading).",
                              });
                            }}
                          >
                            <Link2 className="mr-1 h-3 w-3" />
                            Generate 15m Link
                          </Button>
                          <Button
                            size="sm"
                            variant="default"
                            className="h-7 text-[11px]"
                            disabled={!canNotify}
                            onClick={() => {
                              setDispatchChannel("one-time-link");
                              setDispatchEmailOverride(selectedRow.emailTarget);
                              setDispatchError(null);
                              setDispatchDialogOpen(true);
                            }}
                          >
                            <Send className="mr-1 h-3 w-3" />
                            Dispatch
                          </Button>
                        </div>
                      </div>

                      {selectedRow.activeHandoffLink && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-muted/50 px-2.5 py-2 text-[11px]">
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-mono text-foreground">
                              {selectedRow.activeHandoffLink.url}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              Expires {formatShortDateTime(selectedRow.activeHandoffLink.expiresAt)} · Created by {selectedRow.activeHandoffLink.createdBy}
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              copyWithAudit(
                                selectedRow.activeHandoffLink!.url,
                                "handoff-link",
                                "One-time handoff link",
                              )
                            }
                          >
                            <Copy className="mr-1 h-3 w-3" />
                            Copy Link
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Active Terminal Sessions & IP Allowlist */}
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <Wifi className="h-4 w-4 text-primary" />
                          Active Terminal Sessions & IP Allowlist
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Rotating a password may leave existing sockets open — explicitly revoke EA/VPS sessions here
                        </CardDescription>
                      </div>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={!canMutate || selectedRow.activeSessionsCount === 0}
                        onClick={() => {
                          const ids = selectedRow.sessions
                            .filter((s) => s.active)
                            .map((s) => s.id);
                          revokeTerminalSessions({
                            tenantId,
                            accountId: selectedRow.accountId,
                            login: selectedRow.login,
                            actor: actorLabel,
                            sessionIds: ids,
                            reason: "Operator terminated all active terminal sockets",
                          });
                          toast({
                            title: "Sessions terminated",
                            description: `${ids.length} active terminal session(s) killed for #${selectedRow.login}.`,
                          });
                        }}
                      >
                        <WifiOff className="mr-1.5 h-3.5 w-3.5" />
                        Revoke All ({selectedRow.activeSessionsCount})
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {selectedRow.sessions.length === 0 ? (
                      <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                        No terminal sessions recorded for this trading login yet.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {selectedRow.sessions.map((session) => (
                          <div
                            key={session.id}
                            className={cn(
                              "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
                              !session.active && "opacity-60 bg-muted/30",
                            )}
                          >
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-semibold text-foreground">
                                  {session.ip}
                                </span>
                                <Badge
                                  variant="outline"
                                  className={cn("text-[10px]", networkClassBadgeClass(session.networkClass))}
                                >
                                  {session.networkClass}
                                </Badge>
                                <Badge variant="outline" className="text-[10px]">
                                  {session.city}, {session.countryCode}
                                </Badge>
                                {!session.active && (
                                  <Badge variant="secondary" className="text-[10px]">
                                    Revoked
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {session.deviceBuild} · {session.pingMs}ms · {session.ordersPlaced} order(s) · Connected {formatShortDateTime(session.connectedAt)}
                              </div>
                            </div>
                            {session.active && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] text-rose-600 hover:text-rose-700"
                                disabled={!canMutate}
                                onClick={() => {
                                  revokeTerminalSessions({
                                    tenantId,
                                    accountId: selectedRow.accountId,
                                    login: selectedRow.login,
                                    actor: actorLabel,
                                    sessionIds: [session.id],
                                    reason: `Terminated session from ${session.ip} (${session.countryCode})`,
                                  });
                                  toast({
                                    title: "Session revoked",
                                    description: `Disconnected ${session.ip}.`,
                                  });
                                }}
                              >
                                Kill
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Authorized IP / VPS Allowlist */}
                    <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-foreground">
                            Authorized IP / VPS Allowlist
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            Bind this login to trusted residential or dedicated VPS IPs (IPv4 or CIDR)
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-xs">
                          <span className="text-muted-foreground">Strict enforce</span>
                          <Switch
                            disabled={!canMutate}
                            checked={selectedRow.enforceIpAllowlist}
                            onCheckedChange={(checked) => {
                              updateAccountIpAllowlist({
                                tenantId,
                                accountId: selectedRow.accountId,
                                login: selectedRow.login,
                                actor: actorLabel,
                                ipAllowlist: selectedRow.ipAllowlist,
                                enforceIpAllowlist: checked,
                              });
                              toast({
                                title: checked
                                  ? "Strict IP allowlist enabled"
                                  : "Strict IP allowlist disabled",
                                description: `#${selectedRow.login} updated.`,
                              });
                            }}
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {selectedRow.ipAllowlist.length === 0 ? (
                          <span className="text-[11px] text-muted-foreground">
                            No IP restrictions configured.
                          </span>
                        ) : (
                          selectedRow.ipAllowlist.map((ip) => (
                            <Badge
                              key={ip}
                              variant="secondary"
                              className="gap-1.5 font-mono text-[11px]"
                            >
                              {ip}
                              {canMutate && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${ip}`}
                                  className="text-muted-foreground hover:text-destructive"
                                  onClick={() => {
                                    updateAccountIpAllowlist({
                                      tenantId,
                                      accountId: selectedRow.accountId,
                                      login: selectedRow.login,
                                      actor: actorLabel,
                                      ipAllowlist: selectedRow.ipAllowlist.filter(
                                        (x) => x !== ip,
                                      ),
                                      enforceIpAllowlist: selectedRow.enforceIpAllowlist,
                                    });
                                  }}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </Badge>
                          ))
                        )}
                      </div>

                      {canMutate && (
                        <div className="space-y-1">
                          <div className="flex gap-2">
                            <Input
                              value={newAllowIp}
                              onChange={(e) => {
                                setNewAllowIp(e.target.value);
                                if (allowIpError) setAllowIpError(null);
                              }}
                              placeholder="e.g. 185.193.38.10 or 185.193.38.0/24"
                              className="h-8 font-mono text-xs"
                            />
                            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={handleAddAllowIp}>
                              Add IP
                            </Button>
                          </div>
                          {allowIpError && (
                            <p className="text-[11px] text-destructive">{allowIpError}</p>
                          )}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Per-Account Credential Security Audit Log */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                      Credential Security Audit Log
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Chronological record of reveals, copies, rotations, session kills, and delivery events for #{selectedRow.login}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="max-h-[280px] space-y-2 overflow-y-auto pr-2">
                    {selectedRow.auditLog.map((evt) => (
                      <div
                        key={evt.id}
                        className="flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="font-medium text-foreground">{evt.summary}</div>
                          {evt.reason && (
                            <div className="text-[11px] text-muted-foreground">
                              Reason: {evt.reason}
                            </div>
                          )}
                          <div className="text-[10px] text-muted-foreground">
                            {evt.actor} · {formatShortDateTime(evt.at)}
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className={cn(
                            "shrink-0 text-[10px] capitalize",
                            evt.severity === "critical"
                              ? "border-rose-500/40 text-rose-600 dark:text-rose-400"
                              : evt.severity === "warning"
                                ? "border-amber-500/40 text-amber-600 dark:text-amber-400"
                                : "text-muted-foreground",
                          )}
                        >
                          {evt.severity}
                        </Badge>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      </PageContent>

      {/* Audited Master Password Reveal Dialog */}
      <Dialog open={revealDialogOpen} onOpenChange={setRevealDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reveal Master Password — #{selectedRow?.login}</DialogTitle>
            <DialogDescription>
              The password will automatically re-mask after {MASTER_REVEAL_TTL_SECONDS} seconds. An audit reason is mandatory and logged permanently.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="flex flex-wrap gap-1.5">
              {REVEAL_REASON_PRESETS.map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  variant={revealReason === preset ? "default" : "outline"}
                  size="sm"
                  className="h-7 text-[11px]"
                  onClick={() => {
                    setRevealReason(preset);
                    setRevealError(null);
                  }}
                >
                  {preset}
                </Button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reveal-reason" className="text-xs">
                Audit Reason (required, min 5 chars)
              </Label>
              <Textarea
                id="reveal-reason"
                value={revealReason}
                onChange={(e) => {
                  setRevealReason(e.target.value);
                  if (revealError) setRevealError(null);
                }}
                placeholder="Ticket reference or security audit justification..."
                rows={3}
              />
              {revealError && (
                <p className="text-[11px] text-destructive">{revealError}</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevealDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmReveal}>Reveal for 30s</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rotate Password Dialog */}
      <Dialog open={rotateDialogOpen} onOpenChange={setRotateDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Rotate Passwords — #{selectedRow?.login}</DialogTitle>
            <DialogDescription>
              Rotate Master, Investor, or both passwords with optional active-session termination and secure trader delivery.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Rotation Scope</Label>
              <Select
                value={rotateScope}
                onValueChange={(v) => setRotateScope(v as PasswordRotationScope)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="master">Master (Trading) Password only</SelectItem>
                  <SelectItem value="investor">Investor (Read-Only) Password only</SelectItem>
                  <SelectItem value="both">Both Master & Investor Passwords</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {(rotateScope === "master" || rotateScope === "both") && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">New Master Password</Label>
                  <span className="text-[10px] font-medium text-muted-foreground">
                    Strength: {masterStrength.label} ({masterStrength.score}/100)
                  </span>
                </div>
                <div className="flex gap-2">
                  <Input
                    className="font-mono text-xs"
                    value={rotateMasterPw}
                    onChange={(e) => setRotateMasterPw(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setRotateMasterPw(generateStrongTradingPassword())}
                  >
                    Generate
                  </Button>
                </div>
              </div>
            )}

            {(rotateScope === "investor" || rotateScope === "both") && (
              <div className="space-y-1.5">
                <Label className="text-xs">New Investor (Read-Only) Password</Label>
                <div className="flex gap-2">
                  <Input
                    className="font-mono text-xs"
                    value={rotateInvestorPw}
                    onChange={(e) => setRotateInvestorPw(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setRotateInvestorPw(generateStrongTradingPassword())}
                  >
                    Generate
                  </Button>
                </div>
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                Force change on next login
                <Switch
                  checked={rotateForceChange}
                  onCheckedChange={setRotateForceChange}
                />
              </label>
              <label className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                Kill active sessions
                <Switch
                  checked={rotateKillSessions}
                  onCheckedChange={setRotateKillSessions}
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Delivery Channel</Label>
              <Select
                value={rotateDispatch}
                onValueChange={(v) =>
                  setRotateDispatch(v as CredentialDeliveryChannel | "none")
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="one-time-link">One-Time Encrypted Link (15m TTL)</SelectItem>
                  <SelectItem value="portal-inbox">Trader Portal Secure Inbox</SelectItem>
                  <SelectItem value="email">Email Notice</SelectItem>
                  <SelectItem value="none">Silent Rotation (No Notice)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Audit Reason (required, min 5 chars)</Label>
              <Textarea
                value={rotateReason}
                onChange={(e) => {
                  setRotateReason(e.target.value);
                  if (rotateError) setRotateError(null);
                }}
                rows={2}
              />
            </div>

            {rotateError && (
              <p className="text-[11px] font-medium text-destructive">{rotateError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRotateDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmRotate}>Rotate & Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Read-Only / Investor Lock Dialog */}
      <Dialog open={lockDialogOpen} onOpenChange={setLockDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {selectedRow?.readOnlyLocked
                ? `Unlock Trading Access — #${selectedRow?.login}`
                : `Lock Account to Read-Only — #${selectedRow?.login}`}
            </DialogTitle>
            <DialogDescription>
              {selectedRow?.readOnlyLocked
                ? "Restores full order execution and clears the account-state block."
                : "Places the account in Investor-only mode (trader can inspect history, cannot open new orders). Syncs with account-state controls."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Reason (audit-logged)</Label>
            <Textarea
              value={lockReason}
              onChange={(e) => setLockReason(e.target.value)}
              placeholder={
                selectedRow?.readOnlyLocked
                  ? "e.g. Pre-payout audit cleared"
                  : "e.g. Pre-payout verification hold or suspected passing service"
              }
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLockDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={selectedRow?.readOnlyLocked ? "default" : "destructive"}
              onClick={handleConfirmLockToggle}
            >
              {selectedRow?.readOnlyLocked ? "Restore Full Access" : "Enable Read-Only Lock"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dispatch Credentials Dialog */}
      <Dialog open={dispatchDialogOpen} onOpenChange={setDispatchDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dispatch Credentials — #{selectedRow?.login}</DialogTitle>
            <DialogDescription>
              Choose a delivery channel. One-time links expire in 15 minutes and avoid plaintext secrets in email archives.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Channel</Label>
              <Select
                value={dispatchChannel}
                onValueChange={(v) => setDispatchChannel(v as CredentialDeliveryChannel)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="one-time-link">One-Time Encrypted Handoff Link (15m)</SelectItem>
                  <SelectItem value="portal-inbox">Trader Portal Secure Inbox</SelectItem>
                  <SelectItem value="email">Email Delivery</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {dispatchChannel === "email" && (
              <div className="space-y-1.5">
                <Label className="text-xs">Recipient Email Override</Label>
                <Input
                  value={dispatchEmailOverride}
                  onChange={(e) => {
                    setDispatchEmailOverride(e.target.value);
                    if (dispatchError) setDispatchError(null);
                  }}
                  placeholder={selectedRow?.emailTarget}
                />
              </div>
            )}
            {dispatchError && (
              <p className="text-[11px] text-destructive">{dispatchError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDispatchDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmDispatch}>Send Credentials</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Rotate Master Passwords Dialog */}
      <Dialog open={bulkRotateOpen} onOpenChange={setBulkRotateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Bulk Rotate Master Passwords ({selectedVaultRows.length})
            </DialogTitle>
            <DialogDescription>
              Generates unique 14-character institutional passwords, enforces change on next login, and optionally disconnects active terminal sessions.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <label className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
              Revoke all active sessions on selected logins
              <Switch checked={bulkKillSessions} onCheckedChange={setBulkKillSessions} />
            </label>
            <div className="space-y-1.5">
              <Label className="text-xs">Audit Reason</Label>
              <Textarea
                value={bulkRotateReason}
                onChange={(e) => setBulkRotateReason(e.target.value)}
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkRotateOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={bulkRotateReason.trim().length < 5}
              onClick={() => {
                const count = bulkRotateVaultPasswords({
                  tenantId,
                  actor: actorLabel,
                  reason: bulkRotateReason.trim(),
                  revokeActiveSessions: bulkKillSessions,
                  dispatchChannel: "one-time-link",
                  items: selectedVaultRows.map((r) => ({
                    accountId: r.accountId,
                    login: r.login,
                    activeSessionIds: r.sessions.filter((s) => s.active).map((s) => s.id),
                  })),
                });
                setBulkRotateOpen(false);
                selection.clear();
                toast({
                  title: "Bulk rotation complete",
                  description: `${count} trading login(s) rotated with fresh one-time links.`,
                });
              }}
            >
              Rotate {selectedVaultRows.length} Login(s)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Dispatch Credentials Dialog */}
      <Dialog open={bulkDispatchOpen} onOpenChange={setBulkDispatchOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Bulk Resend Credentials ({selectedVaultRows.length})
            </DialogTitle>
            <DialogDescription>
              Re-deliver credentials for all selected logins and clear bounced/pending delivery states.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Delivery Channel</Label>
            <Select
              value={bulkDispatchChannel}
              onValueChange={(v) => setBulkDispatchChannel(v as CredentialDeliveryChannel)}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="one-time-link">One-Time Encrypted Links (15m)</SelectItem>
                <SelectItem value="portal-inbox">Trader Portal Secure Inbox</SelectItem>
                <SelectItem value="email">Email Delivery</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkDispatchOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const count = bulkDispatchCredentials({
                  tenantId,
                  actor: actorLabel,
                  channel: bulkDispatchChannel,
                  items: selectedVaultRows.map((r) => ({
                    accountId: r.accountId,
                    login: r.login,
                  })),
                });
                setBulkDispatchOpen(false);
                selection.clear();
                toast({
                  title: "Credentials dispatched",
                  description: `${count} login(s) delivered via ${bulkDispatchChannel}.`,
                });
              }}
            >
              Dispatch {selectedVaultRows.length} Login(s)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
