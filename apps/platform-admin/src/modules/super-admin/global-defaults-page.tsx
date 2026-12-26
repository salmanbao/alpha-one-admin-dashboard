"use client";

import { useEffect, useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { updatePlatformGovernance } from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
import {
  Save,
  RotateCcw,
  Target,
  Settings2,
  Lock,
  Unlock,
  Search,
  Download,
  Sparkles,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

interface DefaultSetting {
  id: string;
  category: string;
  name: string;
  value: string;
  type: "text" | "number" | "toggle" | "select";
  options?: string[];
  isToggle?: boolean;
  toggleValue?: boolean;
  lockedByDefault?: boolean;
  description: string;
}

/** CRITICAL: Preserve exact localStorage key & shape read by create-tenant-page.tsx & challenge-catalog.ts. */
const STORAGE_KEY = "pfaas:platform-admin:global-defaults";

const defaults: DefaultSetting[] = [
  { id: "d1", category: "Tenant", name: "Default plan", value: "scale", type: "select", options: ["starter", "growth", "scale", "enterprise"], description: "Plan assigned to new tenants by default." },
  { id: "d2", category: "Tenant", name: "Default currency", value: "USD", type: "select", options: ["USD", "EUR", "GBP", "AED", "JPY"], description: "Currency assigned to new tenants." },
  { id: "d3", category: "Tenant", name: "Default timezone", value: "UTC", type: "text", description: "Timezone for new tenants." },
  { id: "d4", category: "Trading", name: "Default leverage", value: "1:100", type: "text", description: "Default leverage for new trading accounts." },
  { id: "d5", category: "Trading", name: "Default platform", value: "MT5", type: "select", options: ["MT5", "MT4", "cTrader", "TradeLocker", "Rithmic", "Tradovate", "CQG", "DAS Trader", "Sterling Trader", "DXTrade", "Bybit Institutional"], description: "Default execution platform for new firms." },
  { id: "d6", category: "Risk", name: "Daily drawdown limit", value: "5", type: "number", description: "Default daily drawdown percentage." },
  { id: "d7", category: "Risk", name: "Max drawdown limit", value: "10", type: "number", description: "Default max drawdown percentage." },
  { id: "d8", category: "Finance", name: "Min payout amount", value: "50", type: "number", description: "Minimum withdrawal request amount." },
  { id: "d9", category: "Finance", name: "Auto-approval threshold", value: "1000", type: "number", description: "Payouts below this amount can be auto-approved." },
  { id: "d10", category: "Security", name: "Session timeout (hours)", value: "24", type: "number", description: "How long before inactive sessions expire." },
  { id: "d11", category: "Security", name: "Require 2FA for admins", value: "", type: "toggle", isToggle: true, toggleValue: true, lockedByDefault: true, description: "Require TOTP for all admin logins." },
  { id: "d12", category: "Security", name: "IP allowlist enabled", value: "", type: "toggle", isToggle: true, toggleValue: false, description: "Restrict admin access to allowlisted IPs." },
  { id: "d13", category: "Notifications", name: "Default email sender", value: "noreply@pfaas.io", type: "text", description: "From-address for system emails." },
  { id: "d14", category: "Notifications", name: "Quiet hours default", value: "22:00-07:00", type: "text", description: "Default quiet-hours window for notifications." },
];

/** Editable value shape: text/number/select share `value`; toggles use `toggle`; `locked` blocks tenant overrides. */
type SettingValues = Record<string, { value: string; toggle: boolean; locked: boolean }>;

const initialValues: SettingValues = Object.fromEntries(
  defaults.map((d) => [
    d.id,
    { value: d.value, toggle: d.toggleValue ?? false, locked: d.lockedByDefault ?? false },
  ]),
);

function mergeStoredValues(raw: unknown): SettingValues {
  if (!raw || typeof raw !== "object") return initialValues;
  const record = raw as Record<string, Partial<SettingValues[string]>>;
  return Object.fromEntries(
    defaults.map((d) => {
      const base = initialValues[d.id];
      const override = record[d.id];
      return [
        d.id,
        {
          value: typeof override?.value === "string" ? override.value : base.value,
          toggle: typeof override?.toggle === "boolean" ? override.toggle : base.toggle,
          locked: typeof override?.locked === "boolean" ? override.locked : base.locked,
        },
      ];
    }),
  );
}

interface PendingCommit {
  mode: "save" | "factory_reset";
  title: string;
  consequence: string;
  nextValues: SettingValues;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  summaryLines: string[];
}

export function GlobalDefaultsPage() {
  const { user, pushNotification, navigate } = usePlatform();
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const [values, setValues] = useState<SettingValues>(initialValues);
  const [saved, setSaved] = useState<SettingValues>(initialValues);
  const [categoryFilter, setCategoryFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [pendingCommit, setPendingCommit] = useState<PendingCommit | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const merged = mergeStoredValues(JSON.parse(raw));
        setValues(merged);
        setSaved(merged);
      }
    } catch {
      /* ignore malformed storage */
    }
  }, []);

  const categories = useMemo(() => Array.from(new Set(defaults.map((d) => d.category))), []);

  const changedIds = useMemo(
    () =>
      defaults
        .filter(
          (d) =>
            values[d.id].value !== saved[d.id].value ||
            values[d.id].toggle !== saved[d.id].toggle ||
            values[d.id].locked !== saved[d.id].locked,
        )
        .map((d) => d.id),
    [values, saved],
  );
  const dirty = changedIds.length > 0;
  const changedCount = changedIds.length;
  const differsFromFactory = useMemo(
    () => JSON.stringify(saved) !== JSON.stringify(initialValues),
    [saved],
  );
  const customizedFromFactoryCount = useMemo(
    () =>
      defaults.filter(
        (d) =>
          saved[d.id].value !== initialValues[d.id].value ||
          saved[d.id].toggle !== initialValues[d.id].toggle ||
          saved[d.id].locked !== initialValues[d.id].locked,
      ).length,
    [saved],
  );
  const lockedCount = useMemo(
    () => defaults.filter((d) => values[d.id].locked).length,
    [values],
  );

  const visibleDefaults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return defaults.filter((d) => {
      if (categoryFilter !== "All" && d.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, searchQuery]);

  const visibleCategories = useMemo(
    () => categories.filter((c) => visibleDefaults.some((d) => d.category === c)),
    [categories, visibleDefaults],
  );

  const setValue = (id: string, patch: Partial<SettingValues[string]>) => {
    if (isReadOnly) return;
    setValues((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const persistValues = (next: SettingValues) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore storage quota */
    }
    const rawPlan = next.d1?.value ?? "scale";
    const defaultPlan: "starter" | "growth" | "scale" | "enterprise" =
      rawPlan === "starter" || rawPlan === "growth" || rawPlan === "scale" || rawPlan === "enterprise"
        ? rawPlan
        : "scale";
    updatePlatformGovernance((g) => ({
      ...g,
      globalDefaults: {
        requireAdmin2fa: next.d11?.toggle ?? true,
        maxDailyDrawdownPct: Number(next.d6?.value) || 5,
        minPayoutUsd: Number(next.d8?.value) || 50,
        defaultPlan,
      },
    }));
  };

  const formatEntry = (d: DefaultSetting, state: SettingValues[string]) =>
    `${d.isToggle ? (state.toggle ? "on" : "off") : state.value} (${state.locked ? "locked" : "overridable"})`;

  const requestSave = () => {
    if (isReadOnly || !dirty) return;
    const beforeState: Record<string, unknown> = {};
    const afterState: Record<string, unknown> = {};
    const summaryLines: string[] = [];
    for (const d of defaults) {
      if (!changedIds.includes(d.id)) continue;
      beforeState[d.name] = formatEntry(d, saved[d.id]);
      afterState[d.name] = formatEntry(d, values[d.id]);
      const before = d.isToggle ? (saved[d.id].toggle ? "on" : "off") : saved[d.id].value;
      const after = d.isToggle ? (values[d.id].toggle ? "on" : "off") : values[d.id].value;
      const lockNote =
        values[d.id].locked !== saved[d.id].locked
          ? ` [${values[d.id].locked ? "locked" : "overridable"}]`
          : "";
      summaryLines.push(`${d.name}: ${before} to ${after}${lockNote}`);
    }
    setPendingCommit({
      mode: "save",
      title: `Save ${summaryLines.length} global default${summaryLines.length === 1 ? "" : "s"}`,
      consequence:
        "Persists updated defaults for newly onboarded tenants and updates live risk-default checks in Challenge Programs.",
      nextValues: values,
      beforeState,
      afterState,
      summaryLines,
    });
  };

  const requestFactoryReset = () => {
    if (isReadOnly || !differsFromFactory) return;
    const beforeState: Record<string, unknown> = {};
    const afterState: Record<string, unknown> = {};
    const summaryLines: string[] = [];
    for (const d of defaults) {
      const s = saved[d.id];
      const f = initialValues[d.id];
      if (s.value !== f.value || s.toggle !== f.toggle || s.locked !== f.locked) {
        beforeState[d.name] = formatEntry(d, s);
        afterState[d.name] = formatEntry(d, f);
        summaryLines.push(`${d.name} reset to factory default`);
      }
    }
    setPendingCommit({
      mode: "factory_reset",
      title: "Restore all global defaults to factory values",
      consequence:
        "Overwrites all customized platform defaults back to canonical baseline values across future tenant provisioning.",
      nextValues: initialValues,
      beforeState,
      afterState,
      summaryLines,
    });
  };

  const handleExecuteCommit = (reason: string) => {
    if (!pendingCommit) return;
    setValues(pendingCommit.nextValues);
    setSaved(pendingCommit.nextValues);
    persistValues(pendingCommit.nextValues);

    if (pendingCommit.mode === "factory_reset") {
      recordAudit({
        actor: user?.name ?? "Platform Admin",
        action: "global_defaults.factory_reset",
        target: "global_defaults",
        severity: "warning",
        detail: `Restored all global defaults to platform factory values · Reason: ${reason}`,
      });
      toast({
        title: "Factory defaults restored",
        description: "All platform defaults reset to baseline configuration.",
      });
    } else {
      recordAudit({
        actor: user?.name ?? "Platform Admin",
        action: "global_defaults.updated",
        target: "global_defaults",
        severity: "info",
        detail: `Updated ${pendingCommit.summaryLines.length} platform default${pendingCommit.summaryLines.length === 1 ? "" : "s"} — ${pendingCommit.summaryLines.join("; ")} · Reason: ${reason}`,
      });
      pushNotification({
        title: "Global defaults saved",
        message: `${pendingCommit.summaryLines.length} default${pendingCommit.summaryLines.length === 1 ? "" : "s"} updated — applies to new tenants only.`,
        severity: "success",
        module: "super-admin",
      });
      toast({
        title: "Defaults saved",
        description: `${pendingCommit.summaryLines.length} change${pendingCommit.summaryLines.length === 1 ? "" : "s"} persisted and recorded in the audit log.`,
      });
    }
    setPendingCommit(null);
  };

  const handleDiscard = () => {
    setValues(saved);
    toast({
      title: "Changes discarded",
      description: "Defaults restored to the last saved state.",
    });
  };

  const handleExport = () => {
    exportToCsv(
      defaults,
      [
        { key: "id", header: "ID", value: (d) => d.id },
        { key: "category", header: "Category", value: (d) => d.category },
        { key: "name", header: "Setting Name", value: (d) => d.name },
        {
          key: "value",
          header: "Current Value",
          value: (d) => (d.isToggle ? (values[d.id].toggle ? "true" : "false") : values[d.id].value),
        },
        { key: "locked", header: "Lock Policy", value: (d) => (values[d.id].locked ? "Locked" : "Overridable") },
        { key: "description", header: "Description", value: (d) => d.description },
      ],
      `global-defaults-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  dirty
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    dirty ? "bg-amber-600 dark:bg-amber-400" : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {dirty
                  ? `${changedCount} unsaved default change${changedCount === 1 ? "" : "s"}`
                  : "Platform defaults persisted"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
              <span className="font-mono text-[11px] text-muted-foreground">
                Key: {STORAGE_KEY}
              </span>
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Global Defaults
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Platform-wide default settings applied to new tenants and risk drift checks. Lock any setting to prohibit tenant overrides.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("challenge-programs")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Target className="h-3.5 w-3.5" /> Challenge Programs
            </Button>
            {differsFromFactory && !dirty ? (
              <Button
                variant="outline"
                size="sm"
                disabled={isReadOnly}
                onClick={requestFactoryReset}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Factory defaults
              </Button>
            ) : null}
            {dirty ? (
              <Button
                variant="outline"
                size="sm"
                disabled={isReadOnly}
                onClick={handleDiscard}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Discard
              </Button>
            ) : null}
            <Button
              size="sm"
              onClick={requestSave}
              disabled={isReadOnly || !dirty}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" /> Save defaults
              {dirty ? ` (${changedCount})` : ""}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Global defaults metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Defaults</span>
              <Settings2 className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {defaults.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              Across {categories.length} policy categories
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Locked Policies</span>
              <Lock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {lockedCount} / {defaults.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Non-overridable by prop firms
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Customized vs Factory</span>
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {customizedFromFactoryCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Active deviations from baseline
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pending Draft Edits</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {changedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Requires reason + 2FA to commit
            </p>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/20 bg-amber-50/30 p-3 text-xs text-muted-foreground dark:bg-amber-950/10">
          <div>
            <p className="font-medium text-foreground">Platform defaults vs tenant overrides</p>
            <p className="mt-0.5">
              These values feed new tenant onboarding (<code>create-tenant-page</code>) and Challenge Program risk drift checks (<code>d6</code>/<code>d7</code>). Lock any setting to prevent tenants from overriding it.
            </p>
          </div>
          <span className="shrink-0 font-medium tabular-nums text-foreground">
            {lockedCount} of {defaults.length} locked
          </span>
        </div>

        {/* Search & Category Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {["All", ...categories].map((cat) => (
              <Button
                key={cat}
                size="sm"
                variant={categoryFilter === cat ? "default" : "outline"}
                onClick={() => setCategoryFilter(cat)}
                className="h-7 px-2.5 text-xs"
              >
                {cat}
              </Button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings…"
              className="h-8 ps-8 text-xs"
            />
          </div>
        </div>

        {visibleCategories.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No settings match &ldquo;{searchQuery}&rdquo;.
            </CardContent>
          </Card>
        ) : (
          visibleCategories.map((cat) => (
            <Card key={cat}>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">{cat}</span>
              </CardHeader>
              <CardContent className="space-y-3">
                {visibleDefaults
                  .filter((d) => d.category === cat)
                  .map((d) => {
                    const current = values[d.id];
                    const isLocked = current.locked;
                    return (
                      <div
                        key={d.id}
                        className="flex flex-wrap items-center gap-3 border-b pb-3 last:border-0 last:pb-0"
                      >
                        <div className="min-w-[200px] flex-1">
                          <Label className="text-sm font-medium">{d.name}</Label>
                          <p className="text-xs text-muted-foreground">{d.description}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {d.isToggle ? (
                            <Switch
                              checked={current.toggle}
                              disabled={isReadOnly}
                              onCheckedChange={(c) => setValue(d.id, { toggle: c })}
                              aria-label={d.name}
                            />
                          ) : d.type === "select" ? (
                            <Select
                              value={current.value}
                              disabled={isReadOnly}
                              onValueChange={(v) => setValue(d.id, { value: v })}
                            >
                              <SelectTrigger className="h-8 w-36 text-xs" aria-label={d.name}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {d.options?.map((o) => (
                                  <SelectItem key={o} value={o}>
                                    {o}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input
                              className="h-8 w-36 text-xs tabular-nums"
                              disabled={isReadOnly}
                              value={current.value}
                              onChange={(e) => setValue(d.id, { value: e.target.value })}
                              aria-label={d.name}
                              type={d.type === "number" ? "number" : "text"}
                            />
                          )}
                          <Button
                            type="button"
                            size="sm"
                            disabled={isReadOnly}
                            variant={isLocked ? "secondary" : "ghost"}
                            className={cn(
                              "h-8 w-28 justify-center gap-1.5 text-xs",
                              isLocked ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground",
                            )}
                            onClick={() => setValue(d.id, { locked: !isLocked })}
                            title={
                              isLocked
                                ? "Locked — tenants cannot override this default. Click to allow overrides."
                                : "Overridable — tenants may customize this value. Click to lock."
                            }
                          >
                            {isLocked ? (
                              <>
                                <Lock className="h-3.5 w-3.5" /> Locked
                              </>
                            ) : (
                              <>
                                <Unlock className="h-3.5 w-3.5" /> Overridable
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
              </CardContent>
            </Card>
          ))
        )}
      </PageContent>

      <SensitiveActionDialog
        open={pendingCommit !== null}
        onOpenChange={(open) => {
          if (!open) setPendingCommit(null);
        }}
        actionKey="global_defaults.update"
        title={pendingCommit?.title ?? "Update global defaults"}
        consequence={pendingCommit?.consequence ?? "Persists global platform default values."}
        blastRadius={pendingCommit?.summaryLines ?? ["Applies to future tenant onboarding"]}
        approvalPayload={{ nextDefaults: pendingCommit?.nextValues }}
        beforeState={pendingCommit?.beforeState}
        afterState={pendingCommit?.afterState}
        requireReason
        onExecute={handleExecuteCommit}
      />
    </Page>
  );
}
