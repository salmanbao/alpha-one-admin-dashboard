"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  computeSaltedAuditHash,
  getFraudConsortiumVersion,
  matchFraudConsortiumIdentifier,
  publishCrossAppEvent,
  readFraudConsortium,
  subscribeFraudConsortium,
  writeFraudConsortium,
  type FraudConsortiumSignal,
  type FraudSignalCategory,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Copy,
  Download,
  Fingerprint,
  Lock,
  Plus,
  Radar,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { cn } from "@/lib/utils";

const CATEGORY_OPTIONS: Array<{ value: FraudSignalCategory; label: string }> = [
  { value: "chargeback_abuser", label: "Friendly-Fraud Chargeback Ring" },
  { value: "kyc_forgery", label: "Synthetic / Forged KYC Document" },
  { value: "hft_latency_arb", label: "HFT / Latency Arbitrage Cluster" },
  { value: "payout_wallet_cluster", label: "Shared Payout Wallet Cluster" },
  { value: "multi_account_hedging", label: "Cross-Firm Mirrored Hedging" },
];

export function FraudConsortiumPage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  const consortiumTenants = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const version = useSyncExternalStore(
    subscribeFraudConsortium,
    getFraudConsortiumVersion,
    () => 0,
  );
  const state = useMemo(() => {
    void version;
    return readFraudConsortium();
  }, [version]);

  // Publish new salted hash signal
  const [rawIdentifier, setRawIdentifier] = useState("");
  const [idType, setIdType] = useState<"email" | "wallet" | "kyc_doc" | "device_fp">("email");
  const [category, setCategory] = useState<FraudSignalCategory>("chargeback_abuser");
  const [severity, setSeverity] = useState<"high" | "critical">("critical");
  const [notes, setNotes] = useState("");

  // Live lookup tester
  const [lookupInput, setLookupInput] = useState("chargeback.ring@proton.me");
  const lookupHit = useMemo(
    () => matchFraudConsortiumIdentifier(lookupInput, state),
    [lookupInput, state],
  );

  // Registry filters & revoke dialog
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [revokeTarget, setRevokeTarget] = useState<FraudConsortiumSignal | null>(null);

  const criticalCount = useMemo(
    () => state.signals.filter((s) => s.severity === "critical").length,
    [state.signals],
  );

  const optedInCount = useMemo(
    () => consortiumTenants.filter((t) => state.optedInTenantIds.includes(t.id)).length,
    [consortiumTenants, state.optedInTenantIds],
  );

  const filteredSignals = useMemo(
    () =>
      state.signals.filter((sig) => {
        if (categoryFilter !== "all" && sig.category !== categoryFilter) return false;
        if (severityFilter !== "all" && sig.severity !== severityFilter) return false;
        return true;
      }),
    [state.signals, categoryFilter, severityFilter],
  );

  const toggleTenantOptIn = (tenantId: string, tenantName: string) => {
    if (!canManage) return;
    const opted = state.optedInTenantIds.includes(tenantId);
    const nextIds = opted
      ? state.optedInTenantIds.filter((id) => id !== tenantId)
      : [...state.optedInTenantIds, tenantId];
    writeFraudConsortium({ ...state, optedInTenantIds: nextIds });
    recordAudit({
      actor: user.name,
      action: opted
        ? "fraud_consortium.tenant_opted_out"
        : "fraud_consortium.tenant_opted_in",
      target: tenantId,
      tenantId,
      severity: opted ? "warning" : "info",
      detail: `${tenantName} ${opted ? "opted out of" : "enrolled in"} the Fraud Consortium salted-hash shield.`,
    });
    publishCrossAppEvent({
      type: "risk.rule-updated",
      source: "platform-admin",
      tenantId,
      actor: user.name,
      severity: opted ? "warning" : "info",
      title: opted
        ? "Fraud Consortium Screening Paused"
        : "Fraud Consortium Screening Enabled",
      detail: `${tenantName} ${opted ? "no longer participates in" : "now participates in"} cross-firm salted hash screening.`,
    });
    toast({
      title: opted ? "Tenant Opted Out of Consortium" : "Tenant Enrolled in Fraud Consortium",
      description: `Updated privacy-preserving shield governance for ${tenantName}.`,
    });
  };

  const handlePublishSignal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (!rawIdentifier.trim()) {
      toast({
        title: "Identifier required",
        description:
          "Enter an email, wallet address, KYC document ID, or device fingerprint to hash.",
        variant: "destructive",
      });
      return;
    }
    const digest = computeSaltedAuditHash(rawIdentifier);
    const existing = state.signals.find((s) => s.hash === digest);
    const safeNote =
      notes.trim() || "Confirmed cross-firm abuse vector sealed via salted SHA-256 hash.";

    if (existing) {
      const updatedSignals = state.signals.map((s) =>
        s.hash === digest
          ? {
              ...s,
              confirmedIncidents: s.confirmedIncidents + 1,
              severity: s.severity === "critical" || severity === "critical" ? ("critical" as const) : ("high" as const),
              notes: notes.trim() ? `${s.notes} | ${notes.trim()}` : s.notes,
            }
          : s,
      );
      writeFraudConsortium({ ...state, signals: updatedSignals });
      recordAudit({
        actor: user.name,
        action: "fraud_consortium.signal_incremented",
        target: existing.id,
        severity: "warning",
        detail: `Duplicate hash matched ${existing.id}; incremented confirmedIncidents to ${existing.confirmedIncidents + 1}.`,
      });
      setRawIdentifier("");
      setNotes("");
      toast({
        title: `Matched Existing Signal ${existing.id}`,
        description: `Incremented confirmed incidents to ${existing.confirmedIncidents + 1} instead of overwriting.`,
      });
      return;
    }

    const created: FraudConsortiumSignal = {
      id: `FC-${Date.now().toString(36).toUpperCase().slice(-4)}`,
      hash: digest,
      identifierType: idType,
      category,
      severity,
      reportedByTenantId: "platform",
      reportedByTenantLabel: "PFaaS Fleet Risk Desk",
      confirmedIncidents: 1,
      createdAt: new Date().toISOString(),
      notes: safeNote,
    };
    writeFraudConsortium({
      ...state,
      signals: [created, ...state.signals],
    });
    emitLifecycle({
      entity: { kind: "consortium", id: created.id },
      name: "consortium.signal-published",
      actor: "platform-admin",
      payload: {
        idType,
        category,
        optedInCount,
        actorName: user.name,
      },
      key: created.id,
    });
    publishCrossAppEvent({
      type: "consortium.flagged",
      source: "platform-admin",
      tenantId: "platform",
      actor: user.name,
      severity: "critical",
      title: `Consortium Alert Broadcast · ${created.id}`,
      detail: `New ${severity.toUpperCase()} ${category.replace(/_/g, " ")} hash synced to Prop Admin KYC screens.`,
      targetView: "kyc-overview",
    });
    recordAudit({
      actor: user.name,
      action: "fraud_consortium.publish_signal",
      target: created.id,
      severity: "warning",
      detail: `Hashed ${idType} (${digest.slice(0, 14)}...) and broadcast to ${optedInCount} opted-in tenants.`,
    });
    setRawIdentifier("");
    setNotes("");
    toast({
      title: `Salted Hash ${created.id} Broadcast`,
      description: `Raw PII discarded; salted digest synced to ${optedInCount} opted-in Prop Firm Admin KYC desks.`,
    });
  };

  const handleCopyDigest = async (hash: string, id: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      toast({
        title: `Copied digest for ${id}`,
        description: `${hash.slice(0, 20)}… copied to clipboard.`,
      });
    } catch {
      toast({
        title: "Clipboard unavailable",
        description: "Copy the salted digest directly from the signal row.",
        variant: "destructive",
      });
    }
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredSignals,
      [
        { key: "id", header: "Signal ID", value: (s) => s.id },
        { key: "hash", header: "Salted Hash", value: (s) => s.hash },
        { key: "identifierType", header: "Identifier Type", value: (s) => s.identifierType },
        { key: "category", header: "Category", value: (s) => s.category },
        { key: "severity", header: "Severity", value: (s) => s.severity },
        { key: "incidents", header: "Confirmed Incidents", value: (s) => s.confirmedIncidents },
        { key: "origin", header: "Originating Firm", value: (s) => s.reportedByTenantLabel },
        { key: "createdAt", header: "Created At (UTC)", value: (s) => s.createdAt },
        { key: "notes", header: "Forensic Note", value: (s) => s.notes },
      ],
      `fraud-consortium-signals-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<FraudConsortiumSignal>[] = useMemo(
    () => [
      {
        key: "id",
        header: "Signal ID & Hash",
        cell: (sig) => (
          <div className="min-w-0 max-w-[260px]">
            <div className="font-mono text-xs font-semibold text-foreground">{sig.id}</div>
            <div className="truncate font-mono text-[10.5px] text-muted-foreground" title={sig.hash}>
              {sig.hash}
            </div>
          </div>
        ),
        sortValue: (sig) => sig.id,
      },
      {
        key: "category",
        header: "Type / Category",
        cell: (sig) => (
          <div className="flex flex-col items-start gap-1">
            <StatusBadge tone={sig.severity === "critical" ? "danger" : "warning"}>
              {sig.severity}
            </StatusBadge>
            <span className="whitespace-normal text-[11px] text-muted-foreground">
              {sig.identifierType} · {sig.category.replace(/_/g, " ")}
            </span>
          </div>
        ),
        sortValue: (sig) => sig.category,
      },
      {
        key: "origin",
        header: "Origin & Incidents",
        cell: (sig) => (
          <div className="min-w-0">
            <div className="text-xs font-medium text-foreground">
              {sig.reportedByTenantLabel}
            </div>
            <div className="font-mono text-[10.5px] tabular-nums text-muted-foreground">
              {sig.confirmedIncidents} confirmed incident{sig.confirmedIncidents === 1 ? "" : "s"}
            </div>
          </div>
        ),
        sortValue: (sig) => sig.confirmedIncidents,
      },
      {
        key: "notes",
        header: "Forensic Note",
        cell: (sig) => (
          <p className="max-w-[300px] whitespace-normal text-xs text-muted-foreground">
            {sig.notes}
          </p>
        ),
      },
      {
        key: "actions",
        header: "",
        cell: (sig) => (
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => handleCopyDigest(sig.hash, sig.id)}
            >
              <Copy className="me-1 h-3.5 w-3.5" />
              Copy Digest
            </Button>
            {canManage ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs text-rose-700 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-400"
                onClick={() => setRevokeTarget(sig)}
              >
                <Archive className="me-1 h-3.5 w-3.5" />
                Revoke
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [canManage],
  );

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  criticalCount > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    criticalCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {criticalCount} critical signal{criticalCount === 1 ? "" : "s"} active
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Cross-Tenant Fraud &amp; Abuse Consortium
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Privacy-preserving salted SHA-256 hash intelligence network protecting opted-in prop firms from friendly-fraud rings, KYC forgers, and cross-firm arbitrage clusters.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("abuse-signals")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Abuse Signals
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("systemic-symbol-radar")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Radar className="h-3.5 w-3.5" />
              Symbol Radar
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Fraud consortium metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Opted-In Prop Firms</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {optedInCount} / {consortiumTenants.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              GDPR/PII-safe salted SHA-256 only
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Active Salted Hash Signals
              </span>
              <Fingerprint className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {state.signals.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Synced live to Prop Admin KYC screening
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setSeverityFilter((prev) => (prev === "critical" ? "all" : "critical"))
            }
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Critical Signals</span>
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {criticalCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Auto-flagged at KYC &amp; checkout · click to filter
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Raw PII Stored</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              0 Bytes
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              One-way salted cryptographic digests
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Publish + Lookup + Opt-In ══ */}
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="min-w-0 lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Plus className="h-4 w-4 text-primary" />
                Hash &amp; Broadcast Confirmed Fraud Signal
              </CardTitle>
              <CardDescription>
                Raw identifiers are hashed locally and discarded. Duplicate hashes increment the existing signal&apos;s incident count.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePublishSignal} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <Label htmlFor="fc-raw" className="text-xs">
                    Raw Identifier (Hashed Before Storage)
                  </Label>
                  <Input
                    id="fc-raw"
                    value={rawIdentifier}
                    onChange={(e) => setRawIdentifier(e.target.value)}
                    placeholder="e.g. fraudster@mail.io or TRC-20 wallet"
                    className="h-9 font-mono text-xs"
                    disabled={!canManage}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Identifier Type</Label>
                    <Select
                      value={idType}
                      onValueChange={(v) =>
                        setIdType(v as "email" | "wallet" | "kyc_doc" | "device_fp")
                      }
                      disabled={!canManage}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="email">Email Address</SelectItem>
                        <SelectItem value="wallet">Crypto Payout Wallet</SelectItem>
                        <SelectItem value="kyc_doc">KYC Document ID</SelectItem>
                        <SelectItem value="device_fp">Device Fingerprint</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Severity</Label>
                    <Select
                      value={severity}
                      onValueChange={(v) => setSeverity(v as "high" | "critical")}
                      disabled={!canManage}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="critical">Critical</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Abuse Category</Label>
                  <Select
                    value={category}
                    onValueChange={(v) => setCategory(v as FraudSignalCategory)}
                    disabled={!canManage}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORY_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fc-notes" className="text-xs">
                    Forensic Summary (Non-PII)
                  </Label>
                  <Input
                    id="fc-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Disputed 3 Visa evaluations after max-DD breach"
                    className="h-9 text-xs"
                    disabled={!canManage}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={!canManage}>
                  Seal Salted Hash &amp; Broadcast to Opted-In Firms
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="min-w-0 space-y-5 lg:col-span-7">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Search className="h-4 w-4 text-primary" />
                  Live Salted Hash Lookup Tester
                </CardTitle>
                <CardDescription>
                  Verify instant cryptographic matching (try <code>chargeback.ring@proton.me</code> or{" "}
                  <code>PASS-UK-99812044</code>).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <Input
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  className="h-9 font-mono text-xs"
                  aria-label="Test identifier lookup"
                />
                {lookupHit ? (
                  <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-destructive">
                    <div className="font-semibold">
                      MATCH FOUND · {lookupHit.id} (
                      {lookupHit.category.replace(/_/g, " ").toUpperCase()})
                    </div>
                    <div className="mt-1 break-all font-mono text-[10.5px]">
                      Digest: {lookupHit.hash}
                    </div>
                    <div className="mt-1 text-[11px]">{lookupHit.notes}</div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-emerald-600/35 bg-emerald-500/5 p-3 text-emerald-700 dark:text-emerald-400">
                    Clean — no matching salted hash in consortium registry.
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Tenant Opt-In Consent Governance</CardTitle>
                <CardDescription>
                  Live tenant directory synced from Tenant Store. Only opted-in firms contribute and receive screening matches.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2.5 text-xs sm:grid-cols-2">
                {consortiumTenants.map((t) => {
                  const enabled = state.optedInTenantIds.includes(t.id);
                  return (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-3"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-foreground">{t.name}</div>
                        <div className="truncate font-mono text-[10.5px] text-muted-foreground">
                          {t.id}
                        </div>
                      </div>
                      <Switch
                        checked={enabled}
                        disabled={!canManage}
                        aria-label={`Toggle Fraud Consortium enrollment for ${t.name}`}
                        onCheckedChange={() => toggleTenantOptIn(t.id, t.name)}
                      />
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* ══ ZONE 4: Salted Registry DataTable ══ */}
        <Card>
          <CardHeader className="gap-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base">Salted Cryptographic Signal Registry</CardTitle>
              <Badge variant="outline" className="w-fit font-mono text-[10.5px] tabular-nums">
                {filteredSignals.length} of {state.signals.length} signals
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="h-8 w-52 text-xs" aria-label="Filter by category">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {CATEGORY_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={severityFilter} onValueChange={setSeverityFilter}>
                <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by severity">
                  <SelectValue placeholder="All Severities" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Severities</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable
              columns={columns}
              data={filteredSignals}
              rowKey={(s) => s.id}
              searchableText={(s) =>
                `${s.id} ${s.hash} ${s.category} ${s.reportedByTenantLabel} ${s.notes}`
              }
              searchPlaceholder="Search signal ID, hash, origin, or note…"
              pageSize={10}
              emptyTitle="No consortium signals match"
              emptyDescription="Adjust the category or severity filter to view all salted hashes."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Revoke / Archive Signal Dialog */}
      <SensitiveActionDialog
        open={revokeTarget !== null}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        actionKey="fraud_consortium.signal_revoked"
        title={`Revoke Signal ${revokeTarget?.id ?? ""}`}
        consequence="Removes this salted hash from active consortium screening across all opted-in prop firms. This cannot be undone without re-hashing the raw identifier."
        blastRadius={[
          `${optedInCount} opted-in firm KYC desks stop flagging this digest`,
          `Confirmed incidents lost from live match: ${revokeTarget?.confirmedIncidents ?? 0}`,
          "Revocation reason is recorded in Platform Audit",
        ]}
        requireReason
        onExecute={(reason) => {
          if (!revokeTarget) return;
          writeFraudConsortium({
            ...state,
            signals: state.signals.filter((s) => s.id !== revokeTarget.id),
          });
          emitLifecycle({
            entity: { kind: "consortium", id: revokeTarget.id },
            name: "consortium.signal-published",
            actor: "platform-admin",
            payload: { revoked: true, reason, actorName: user.name },
            key: `${revokeTarget.id}-revoked`,
          });
          publishCrossAppEvent({
            type: "risk.rule-updated",
            source: "platform-admin",
            tenantId: "platform",
            actor: user.name,
            severity: "warning",
            title: `Consortium Signal Revoked · ${revokeTarget.id}`,
            detail: `Removed salted hash from active screening. Reason: ${reason}`,
          });
          recordAudit({
            actor: user.name,
            action: "fraud_consortium.signal_revoked",
            target: revokeTarget.id,
            severity: "warning",
            detail: `Revoked ${revokeTarget.id} (${revokeTarget.category}) — reason: ${reason}`,
          });
          toast({
            title: `Revoked signal ${revokeTarget.id}`,
            description: "Removed salted digest from active consortium registry.",
          });
          setRevokeTarget(null);
        }}
      />
    </Page>
  );
}
