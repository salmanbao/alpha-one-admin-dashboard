"use client";

/**
 * API Keys Page — Terra Operations Control Plane.
 *
 * Create, rotate, and revoke API keys with two-operator maker-checker
 * flows (`SensitiveActionDialog` with `beforeState`, `afterState`,
 * `requireReason`, and `tenantId`). Supports `active`, `expired`, and
 * `revoked` statuses cleanly.
 */

import { useState, useMemo } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useApiKeys,
  API_SCOPES,
  RATE_LIMIT_TIERS,
  type ApiKeyMutation,
  type ApiKeyStatus,
  type StoredApiKey,
} from "@/lib/platform/api-key-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Key,
  Plus,
  RefreshCw,
  Copy,
  Eye,
  EyeOff,
  Trash2,
  CheckCircle2,
  Lock,
  Users,
  Activity,
  AlertTriangle,
  Download,
  Sparkles,
  Clock,
} from "lucide-react";

const statusTones: Record<ApiKeyStatus, "success" | "danger" | "warning"> = {
  active: "success",
  revoked: "danger",
  expired: "warning",
};

function scopeBadgeClass(scope: string): string {
  if (scope.startsWith("write:")) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300";
  }
  if (scope.startsWith("read:accounts") || scope.startsWith("read:trades") || scope.startsWith("read:reports")) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  }
  return "border-border bg-muted/60 text-muted-foreground";
}

type KeyAction = { kind: "rotate" | "revoke"; key: StoredApiKey } | null;

export function ApiKeysPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actorName = user?.name ?? "Console operator";

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 300 }), []);

  const apiKeys = useApiKeys();
  const tenants = useTenants();
  const [statusFilter, setStatusFilter] = useState<"all" | ApiKeyStatus>("all");
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({});

  /* ── Create flow: form dialog to 2FA + maker-checker ── */
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTenant, setNewTenant] = useState("");
  const [newScopes, setNewScopes] = useState<string[]>([]);
  const [newTier, setNewTier] = useState<string>("standard");
  const [createFlow, setCreateFlow] = useState<Extract<ApiKeyMutation, { kind: "create" }> | null>(null);

  /* ── Rotate / revoke row actions to maker-checker ── */
  const [keyAction, setKeyAction] = useState<KeyAction>(null);

  const resolveTenantId = (tenantName: string): string | undefined =>
    tenants.find((t) => t.name === tenantName)?.id;

  const filtered = useMemo(() => {
    return apiKeys.filter((key) => statusFilter === "all" || key.status === statusFilter);
  }, [apiKeys, statusFilter]);

  const stats = useMemo(
    () => ({
      total: apiKeys.length,
      active: apiKeys.filter((k) => k.status === "active").length,
      expired: apiKeys.filter((k) => k.status === "expired").length,
      revoked: apiKeys.filter((k) => k.status === "revoked").length,
      tenants: new Set(apiKeys.map((k) => k.tenant)).size,
    }),
    [apiKeys],
  );

  const toggleKeyVisibility = (id: string) => {
    setShowKeys((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const nameOk = newName.trim().length >= 3;
  const createFormOk = nameOk && newTenant !== "" && newScopes.length > 0;

  const openCreate = () => {
    if (isReadOnly) return;
    setNewName("");
    setNewTenant(tenants[0]?.name ?? "");
    setNewScopes([]);
    setNewTier("standard");
    setCreateOpen(true);
  };

  const toggleScope = (scope: string) => {
    setNewScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  const copyKey = async (key: StoredApiKey) => {
    const value = `${key.prefix}${key.id.slice(-4)}`;
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: "Copied", description: `${key.name} key copied to clipboard.` });
    } catch {
      toast({
        title: "Clipboard unavailable",
        description: "Your browser blocked clipboard access — select the key manually.",
      });
    }
  };

  const handleExportCsv = () => {
    recordAudit({
      actor: actorName,
      action: "apikey.exported",
      target: "api-keys",
      severity: "info",
      detail: `Exported ${filtered.length} API key metadata row(s) (secrets masked).`,
    });
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (k) => k.id },
        { key: "name", header: "Name", value: (k) => k.name },
        { key: "tenant", header: "Tenant", value: (k) => k.tenant },
        { key: "prefix", header: "Prefix", value: (k) => k.prefix },
        { key: "scopes", header: "Scopes", value: (k) => k.scopes.join("; ") },
        { key: "rateLimitTier", header: "Rate Tier", value: (k) => k.rateLimitTier },
        { key: "status", header: "Status", value: (k) => k.status },
        { key: "expiresAt", header: "Expires At", value: (k) => k.expiresAt ?? "" },
        { key: "lastUsed", header: "Last Used", value: (k) => k.lastUsed },
      ],
      `api-keys-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<StoredApiKey>[] = [
    {
      key: "name",
      header: "Key Name",
      sortValue: (k) => k.name,
      cell: (k) => (
        <div className="flex items-center gap-2">
          <Key className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{k.name}</p>
            <p className="font-mono text-[10px] text-muted-foreground">{k.id}</p>
          </div>
        </div>
      ),
    },
    {
      key: "tenant",
      header: "Tenant",
      sortValue: (k) => k.tenant,
      cell: (k) => <span className="text-xs">{k.tenant}</span>,
    },
    {
      key: "prefix",
      header: "Masked Key",
      sortValue: (k) => k.prefix,
      cell: (k) => (
        <div className="flex items-center gap-1">
          <code className="rounded bg-muted px-2 py-0.5 font-mono text-[11px]">
            {showKeys[k.id] ? `${k.prefix}${k.id.slice(-4)}` : `${k.prefix.slice(0, 6)}••••••••`}
          </code>
          <Button
            size="icon"
            variant="ghost"
            className="h-6 w-6"
            aria-label={showKeys[k.id] ? "Hide key" : "Show key"}
            onClick={() => toggleKeyVisibility(k.id)}
          >
            {showKeys[k.id] ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-6 w-6"
            aria-label="Copy key"
            onClick={() => copyKey(k)}
          >
            <Copy className="h-3 w-3" />
          </Button>
        </div>
      ),
    },
    {
      key: "scopes",
      header: "Scopes",
      sortValue: (k) => k.scopes.length,
      cell: (k) => (
        <div className="flex max-w-[140px] flex-wrap gap-1">
          {k.scopes.slice(0, 2).map((scope) => (
            <Badge key={scope} variant="outline" className={cn("font-mono text-[9px]", scopeBadgeClass(scope))}>
              {scope}
            </Badge>
          ))}
          {k.scopes.length > 2 && (
            <Badge variant="secondary" className="text-[9px] tabular-nums">
              +{k.scopes.length - 2}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "rateLimitTier",
      header: "Tier",
      sortValue: (k) => k.rateLimitTier,
      cell: (k) => (
        <Badge variant="secondary" className="text-[10px] capitalize">
          {k.rateLimitTier}
        </Badge>
      ),
    },
    {
      key: "lastUsed",
      header: "Last Used",
      sortValue: (k) => k.lastUsed,
      cell: (k) => (
        <div className="text-[11px] tabular-nums text-muted-foreground whitespace-nowrap">
          <p>{new Date(k.lastUsed).toLocaleDateString()}</p>
          {k.expiresAt ? (
            <p className="inline-flex items-center gap-1 text-[10px]">
              <Clock className="h-2.5 w-2.5" aria-hidden="true" />
              Exp {new Date(k.expiresAt).toLocaleDateString()}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (k) => k.status,
      cell: (k) => <StatusBadge tone={statusTones[k.status]}>{k.status}</StatusBadge>,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (k) => (
        <div className="flex flex-wrap items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {!isReadOnly ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-1.5 text-[10px]"
                disabled={k.status !== "active"}
                title={
                  k.status !== "active"
                    ? `${k.status} keys cannot be rotated`
                    : "Rotate — 2FA + second-operator approval"
                }
                onClick={() => setKeyAction({ kind: "rotate", key: k })}
              >
                <RefreshCw className="me-1 h-3 w-3" /> Rotate
              </Button>
              {k.status !== "revoked" && (
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-7 px-1.5 text-[10px]"
                  title="Revoke — 2FA + second-operator approval"
                  onClick={() => setKeyAction({ kind: "revoke", key: k })}
                >
                  Revoke
                </Button>
              )}
              {k.status === "revoked" && (
                <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" disabled aria-label="Revoked">
                  <Lock className="h-3 w-3" />
                </Button>
              )}
            </>
          ) : (
            <span className="text-[10px] text-muted-foreground">View only</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageContent>
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  stats.expired > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stats.expired > 0 ? "bg-amber-600 dark:bg-amber-400" : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {stats.active} active · {stats.expired} expired · {stats.revoked} revoked
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                API Keys &amp; Scoped Credentials
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Two-operator maker-checker lifecycle for tenant API keys, scoped permissions, expiry status, and rate-limit tiers.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("headless-api-governance")}
            >
              <Key className="h-3.5 w-3.5" aria-hidden="true" /> Headless &amp; CRM APIs
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("rate-limits")}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Rate Limits
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("api-analytics")}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" /> API Analytics
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={openCreate}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Create Key
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading API keys…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="API key metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Keys</span>
                <Key className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.total}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Masked prefixes stored only
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active</span>
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
                {stats.active}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {stats.expired} expired awaiting rotation
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Revoked / Expired</span>
                <Trash2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p
                className={cn(
                  "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                  stats.revoked > 0 || stats.expired > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-foreground",
                )}
              >
                {stats.revoked + stats.expired}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {stats.revoked} revoked · {stats.expired} expired
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Tenants Using API</span>
                <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.tenants}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Distinct tenant credential pools
              </p>
            </div>
          </section>

          {/* Status filters including expired */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", label: `All (${stats.total})` },
                { id: "active", label: `Active (${stats.active})` },
                { id: "expired", label: `Expired (${stats.expired})` },
                { id: "revoked", label: `Revoked (${stats.revoked})` },
              ] as const
            ).map((st) => (
              <Button
                key={st.id}
                size="sm"
                variant={statusFilter === st.id ? "default" : "outline"}
                onClick={() => setStatusFilter(st.id)}
                className="h-7 px-3 text-xs tabular-nums"
              >
                {st.label}
              </Button>
            ))}
          </div>

          <DataTable
            columns={columns}
            data={filtered}
            rowKey={(k) => k.id}
            pageSize={10}
            searchableText={(k) => `${k.name} ${k.tenant} ${k.id} ${k.scopes.join(" ")} ${k.status}`}
            emptyTitle="No API keys match your filter."
          />
        </PageAsyncBoundary>
      </PageContent>

      {/* ── Create key form (maker-checker) ───────────────── */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create API key</DialogTitle>
            <DialogDescription>
              Key creation is a two-operator action: 2FA step-up and second-operator approval before the key becomes active (audited).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="key-name" className="text-xs">
                Key name (required)
              </Label>
              <Input
                id="key-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Alpha Capital — Backend service"
                autoFocus
                maxLength={64}
              />
              {newName.trim() !== "" && !nameOk && (
                <p className="text-[11px] text-destructive">At least 3 characters.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="key-tenant" className="text-xs">
                Tenant (required)
              </Label>
              <Select value={newTenant} onValueChange={setNewTenant}>
                <SelectTrigger id="key-tenant">
                  <SelectValue placeholder="Pick a tenant…" />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.name}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Scopes (required — pick at least one)
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {API_SCOPES.map((scope) => (
                  <button
                    key={scope}
                    type="button"
                    onClick={() => toggleScope(scope)}
                    className={cn(
                      "rounded-md border px-2 py-1 font-mono text-[11px] transition-colors",
                      newScopes.includes(scope)
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                        : "text-muted-foreground hover:bg-muted/60",
                    )}
                    aria-pressed={newScopes.includes(scope)}
                  >
                    {scope}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="key-tier" className="text-xs">
                Rate limit tier
              </Label>
              <Select value={newTier} onValueChange={setNewTier}>
                <SelectTrigger id="key-tier">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RATE_LIMIT_TIERS.map((tier) => (
                    <SelectItem key={tier} value={tier}>
                      {tier}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <p className="flex items-start gap-1.5 rounded-md border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              The full secret is shown once after creation — store it in your secrets manager; the console keeps only the masked prefix.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!createFormOk}
              onClick={() => {
                setCreateFlow({
                  kind: "create",
                  name: newName.trim(),
                  tenant: newTenant,
                  scopes: [...newScopes].sort(),
                  rateLimitTier: newTier,
                });
                setCreateOpen(false);
              }}
            >
              <Plus className="me-1 h-4 w-4" /> Continue to 2FA
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Maker-checker: create ─────────────────────────── */}
      {createFlow ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setCreateFlow(null);
          }}
          actionKey="apikey.create"
          title={`Create API key "${createFlow.name}"`}
          consequence={`Issues a new live secret for ${createFlow.tenant}.`}
          blastRadius={[
            `${createFlow.scopes.length} scopes: ${createFlow.scopes.join(", ")}`,
            `Rate limit tier: ${createFlow.rateLimitTier}`,
            "The key can authenticate against the API the moment it is approved",
            "Two-operator approval required — the request expires in 10 minutes",
          ]}
          detail={`API key creation · ${createFlow.tenant}`}
          tenantId={resolveTenantId(createFlow.tenant)}
          twoOperator
          requireReason
          beforeState={{
            key: null,
            tenant: createFlow.tenant,
            status: "none",
          }}
          afterState={{
            name: createFlow.name,
            tenant: createFlow.tenant,
            scopes: createFlow.scopes.join(", "),
            rateLimitTier: createFlow.rateLimitTier,
            status: "active",
          }}
          approvalPayload={createFlow}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title: "Key creation pending approval",
              description: "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}

      {/* ── Maker-checker: rotate / revoke ────────────────── */}
      {keyAction ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setKeyAction(null);
          }}
          actionKey={keyAction.kind === "rotate" ? "apikey.rotate" : "apikey.revoke"}
          title={
            keyAction.kind === "rotate"
              ? `Rotate key "${keyAction.key.name}"`
              : `Revoke key "${keyAction.key.name}"`
          }
          consequence={
            keyAction.kind === "rotate"
              ? "The current secret stops working immediately; a new one is issued."
              : "Every request using this key starts failing immediately."
          }
          blastRadius={
            keyAction.kind === "rotate"
              ? [
                  `Old secret (${keyAction.key.prefix}) invalidated at approval`,
                  `Tenant ${keyAction.key.tenant} must deploy the new secret`,
                  "Integrations using the old secret will 401 until updated",
                  "Two-operator approval required — the request expires in 10 minutes",
                ]
              : [
                  `Key "${keyAction.key.name}" (${keyAction.key.tenant}) can no longer authenticate`,
                  `${keyAction.key.scopes.length} scopes revoked with it`,
                  "This cannot be undone — a new key must be created",
                  "Two-operator approval required — the request expires in 10 minutes",
                ]
          }
          detail={`API key ${keyAction.kind} · ${keyAction.key.id}`}
          tenantId={resolveTenantId(keyAction.key.tenant)}
          twoOperator
          requireReason
          beforeState={{
            id: keyAction.key.id,
            status: keyAction.key.status,
            prefix: keyAction.key.prefix,
            scopes: keyAction.key.scopes.join(", "),
          }}
          afterState={
            keyAction.kind === "rotate"
              ? {
                  id: keyAction.key.id,
                  status: "active",
                  prefix: "sk_*** (rotated on approval)",
                  scopes: keyAction.key.scopes.join(", "),
                }
              : {
                  id: keyAction.key.id,
                  status: "revoked",
                  prefix: keyAction.key.prefix,
                  scopes: "none",
                }
          }
          approvalPayload={{ kind: keyAction.kind, keyId: keyAction.key.id } satisfies ApiKeyMutation}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title: keyAction.kind === "rotate" ? "Key rotation pending approval" : "Key revocation pending approval",
              description: "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}
    </Page>
  );
}
