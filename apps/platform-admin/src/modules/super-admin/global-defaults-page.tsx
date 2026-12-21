"use client";

import { useEffect, useMemo, useState } from "react";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import { recordAudit } from "@/lib/platform/console-store";
import { Save, RotateCcw, Target, Settings2, Lock, Unlock, Search } from "lucide-react";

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

export function GlobalDefaultsPage() {
  const { user, pushNotification, navigate } = usePlatform();
  const [values, setValues] = useState<SettingValues>(initialValues);
  const [saved, setSaved] = useState<SettingValues>(initialValues);
  const [categoryFilter, setCategoryFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");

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

  const setValue = (id: string, patch: Partial<SettingValues[string]>) =>
    setValues((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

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

  const handleSave = () => {
    const changed = defaults
      .filter((d) => changedIds.includes(d.id))
      .map((d) => {
        const before = d.isToggle ? (saved[d.id].toggle ? "on" : "off") : saved[d.id].value;
        const after = d.isToggle ? (values[d.id].toggle ? "on" : "off") : values[d.id].value;
        const lockNote =
          values[d.id].locked !== saved[d.id].locked
            ? ` [${values[d.id].locked ? "locked" : "overridable"}]`
            : "";
        return `${d.name}: ${before} → ${after}${lockNote}`;
      });
    setSaved(values);
    persistValues(values);
    recordAudit({
      actor: user?.name ?? "Platform Admin",
      action: "console.operator_action",
      target: "global_defaults",
      severity: "info",
      detail: `Updated ${changed.length} platform default${changed.length === 1 ? "" : "s"} — ${changed.join("; ")}`,
    });
    pushNotification({
      title: "Global defaults saved",
      message: `${changed.length} default${changed.length === 1 ? "" : "s"} updated — applies to new tenants only.`,
      severity: "success",
      module: "super-admin",
    });
    toast({
      title: "Defaults saved",
      description: `${changed.length} change${changed.length === 1 ? "" : "s"} persisted and recorded in the audit log.`,
    });
  };

  const handleReset = () => {
    setValues(saved);
    toast({
      title: "Changes discarded",
      description: "Defaults restored to the last saved state.",
    });
  };

  const handleFactoryReset = () => {
    setValues(initialValues);
    setSaved(initialValues);
    persistValues(initialValues);
    recordAudit({
      actor: user?.name ?? "Platform Admin",
      action: "console.operator_action",
      target: "global_defaults",
      severity: "warning",
      detail: "Restored all global defaults to platform factory values",
    });
    toast({
      title: "Factory defaults restored",
      description: "All platform defaults reset to baseline configuration.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Global Defaults"
        description="Platform-wide default settings. Tenants can override these unless marked as locked."
        icon={Settings2}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate("challenge-programs")}>
              <Target className="me-1 h-4 w-4" /> Challenge Programs
            </Button>
            {differsFromFactory && !dirty ? (
              <Button variant="outline" size="sm" onClick={handleFactoryReset}>
                <RotateCcw className="me-1 h-4 w-4" /> Factory defaults
              </Button>
            ) : null}
            {dirty ? (
              <Button variant="outline" size="sm" onClick={handleReset}>
                <RotateCcw className="me-1 h-4 w-4" /> Discard changes
              </Button>
            ) : null}
            <Button size="sm" onClick={handleSave} disabled={!dirty}>
              <Save className="me-1 h-4 w-4" /> Save defaults
              {dirty ? ` (${changedCount})` : ""}
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/20 bg-amber-50/30 p-3 text-xs text-muted-foreground dark:bg-amber-950/10">
          <div>
            <p className="font-medium text-foreground">Platform defaults vs tenant overrides</p>
            <p className="mt-0.5">
              These values apply to new tenants and as fallbacks. Lock any setting to prevent tenants from overriding it.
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
                              onCheckedChange={(c) => setValue(d.id, { toggle: c })}
                              aria-label={d.name}
                            />
                          ) : d.type === "select" ? (
                            <Select
                              value={current.value}
                              onValueChange={(v) => setValue(d.id, { value: v })}
                            >
                              <SelectTrigger className="h-8 w-32 text-xs" aria-label={d.name}>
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
                              className="h-8 w-36 text-xs"
                              value={current.value}
                              onChange={(e) => setValue(d.id, { value: e.target.value })}
                              aria-label={d.name}
                              type={d.type === "number" ? "number" : "text"}
                            />
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant={isLocked ? "secondary" : "ghost"}
                            className={`h-8 w-28 justify-center gap-1.5 text-xs ${
                              isLocked ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"
                            }`}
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
    </Page>
  );
}

