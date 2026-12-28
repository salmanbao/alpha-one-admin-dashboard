"use client";

import { useState, useEffect, useMemo } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { usePlatform } from "@/lib/platform/platform-context";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CURRENCIES } from "@/lib/platform/currency";
import {
  useConfigEcosystem,
  updateFxReferenceRate,
  type FxReferenceRate,
} from "@/lib/platform/config-ecosystem-store";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Globe,
  DollarSign,
  Server,
  Layers,
  Plus,
  Edit2,
  Trash2,
  Download,
  Sparkles,
  Lock,
  ArrowLeftRight,
} from "lucide-react";

interface RefEntry {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
}

const STORAGE_KEY = "pfaas:platform-admin:reference-data";
const LEGACY_REF_KEY = "pfaas.referenceData.custom";
const CATEGORIES = ["Currencies", "Countries", "Trading Platforms", "Rule Types", "Account Types"] as const;

function formatFxRate(rate: number): string {
  if (!Number.isFinite(rate)) return "—";
  if (rate < 0.001) return rate.toFixed(7);
  if (rate < 0.1) return rate.toFixed(5);
  return rate.toFixed(4);
}

const BASE_CURRENCIES: RefEntry[] = CURRENCIES.map((c) => ({
  id: `cur-${c.code}`,
  code: c.code,
  name: c.name,
  category: "Currencies",
  description: `Symbol: ${c.symbol} · Rate: 1 USD = ${formatFxRate(c.rate)} ${c.code}`,
}));

const countries: RefEntry[] = [
  { id: "ctry-us", code: "US", name: "United States", category: "Countries", description: "North America" },
  { id: "ctry-gb", code: "GB", name: "United Kingdom", category: "Countries", description: "Europe" },
  { id: "ctry-ae", code: "AE", name: "United Arab Emirates", category: "Countries", description: "Middle East" },
  { id: "ctry-sg", code: "SG", name: "Singapore", category: "Countries", description: "Asia" },
  { id: "ctry-de", code: "DE", name: "Germany", category: "Countries", description: "Europe" },
  { id: "ctry-fr", code: "FR", name: "France", category: "Countries", description: "Europe" },
  { id: "ctry-br", code: "BR", name: "Brazil", category: "Countries", description: "South America" },
  { id: "ctry-in", code: "IN", name: "India", category: "Countries", description: "Asia" },
  { id: "ctry-za", code: "ZA", name: "South Africa", category: "Countries", description: "Africa" },
  { id: "ctry-ca", code: "CA", name: "Canada", category: "Countries", description: "North America" },
];

const platforms: RefEntry[] = [
  { id: "plt-mt5", code: "MT5", name: "MetaTrader 5", category: "Trading Platforms", description: "MetaQuotes · FX/CFD/Multi-asset" },
  { id: "plt-mt4", code: "MT4", name: "MetaTrader 4", category: "Trading Platforms", description: "MetaQuotes · Legacy FX" },
  { id: "plt-dx", code: "DXTrade", name: "DXTrade", category: "Trading Platforms", description: "Devexperts · Institutional" },
];

const ruleTypes: RefEntry[] = [
  { id: "rt-dd", code: "daily-drawdown", name: "Daily Drawdown", category: "Rule Types", description: "Daily loss limit (default 5%)" },
  { id: "rt-md", code: "max-drawdown", name: "Max Drawdown", category: "Rule Types", description: "Maximum drawdown limit (default 10%)" },
  { id: "rt-ptm", code: "profit-target-miss", name: "Profit Target Miss", category: "Rule Types", description: "Failed to reach profit target" },
  { id: "rt-tl", code: "time-limit", name: "Time Limit", category: "Rule Types", description: "Challenge time limit exceeded" },
];

const accountTypes: RefEntry[] = [
  { id: "at-challenge", code: "challenge", name: "Challenge Account", category: "Account Types", description: "Evaluation phase account" },
  { id: "at-funded", code: "funded", name: "Funded Account", category: "Account Types", description: "Post-evaluation live account" },
  { id: "at-demo", code: "demo", name: "Demo Account", category: "Account Types", description: "Practice / sandbox account" },
];

const BASE_ENTRIES: RefEntry[] = [...BASE_CURRENCIES, ...countries, ...platforms, ...ruleTypes, ...accountTypes];

export function ReferenceDataPage() {
  const { tenant, user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "operator";

  const { fxRates } = useConfigEcosystem();

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 250 }), []);

  const [entries, setEntries] = useState<RefEntry[]>(BASE_ENTRIES);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<RefEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RefEntry | null>(null);
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState<string>("Trading Platforms");
  const [formDescription, setFormDescription] = useState("");

  // FX override editor + SensitiveActionDialog state (never nested)
  const [fxEditTarget, setFxEditTarget] = useState<FxReferenceRate | null>(null);
  const [fxRateInput, setFxRateInput] = useState("");
  const [pendingFxUpdate, setPendingFxUpdate] = useState<{
    fx: FxReferenceRate;
    nextRate: number;
  } | null>(null);

  useEffect(() => {
    try {
      const saved =
        window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_REF_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setEntries(parsed);
          if (!window.localStorage.getItem(STORAGE_KEY)) {
            window.localStorage.setItem(STORAGE_KEY, saved);
          }
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
  }, []);

  const fxMap = useMemo(() => {
    const map = new Map<string, FxReferenceRate>();
    for (const r of fxRates) map.set(r.code, r);
    return map;
  }, [fxRates]);

  // Keep currency rows synced with authoritative non-inverted FX rates (units per 1 USD).
  const displayEntries = useMemo(() => {
    return entries.map((e) => {
      if (e.category !== "Currencies") return e;
      const override = fxMap.get(e.code);
      if (override) {
        return {
          ...e,
          description: `Symbol: ${override.symbol} · Rate: 1 USD = ${formatFxRate(override.rate)} ${override.code} · ${override.source}`,
        };
      }
      const base = CURRENCIES.find((c) => c.code === e.code);
      if (base) {
        return {
          ...e,
          description: `Symbol: ${base.symbol} · Rate: 1 USD = ${formatFxRate(base.rate)} ${base.code}`,
        };
      }
      return e;
    });
  }, [entries, fxMap]);

  const overrideCount = useMemo(
    () => fxRates.filter((r) => r.source.startsWith("Override")).length,
    [fxRates],
  );

  const persistEntries = (next: RefEntry[]) => {
    setEntries(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  };

  const openCreate = () => {
    if (isReadOnly) return;
    setEditingEntry(null);
    setFormCode("");
    setFormName("");
    setFormCategory("Trading Platforms");
    setFormDescription("");
    setDrawerOpen(true);
  };

  const openEdit = (entry: RefEntry) => {
    if (entry.category === "Currencies" && fxMap.has(entry.code)) {
      if (isReadOnly) return;
      const fx = fxMap.get(entry.code)!;
      setFxEditTarget(fx);
      setFxRateInput(String(fx.rate));
      return;
    }
    setEditingEntry(entry);
    setFormCode(entry.code);
    setFormName(entry.name);
    setFormCategory(entry.category);
    setFormDescription(entry.description);
    setDrawerOpen(true);
  };

  const handleSave = () => {
    if (isReadOnly) return;
    const code = formCode.trim();
    const name = formName.trim();
    if (!code || !name) return;

    if (editingEntry) {
      const next = entries.map((item) =>
        item.id === editingEntry.id
          ? { ...item, code, name, category: formCategory, description: formDescription.trim() }
          : item,
      );
      persistEntries(next);
      recordAudit({
        actor,
        action: "reference_data.updated",
        target: `${formCategory}:${code}`,
        severity: "warning",
        detail: `Updated global reference entry ${code} (${name}) in ${formCategory}`,
      });
      toast({ title: "Reference entry updated", description: `${code} — ${name} saved globally.` });
    } else {
      const created: RefEntry = {
        id: `ref-${Date.now().toString(36)}`,
        code,
        name,
        category: formCategory,
        description: formDescription.trim() || "Custom global entry",
      };
      persistEntries([created, ...entries]);
      recordAudit({
        actor,
        action: "reference_data.created",
        target: `${formCategory}:${code}`,
        severity: "info",
        detail: `Created global reference entry ${code} (${name}) in ${formCategory}`,
      });
      toast({ title: "Reference entry added", description: `${code} — ${name} added to ${formCategory}.` });
    }
    setDrawerOpen(false);
  };

  const handleDelete = (entry: RefEntry) => {
    if (isReadOnly) return;
    const next = entries.filter((item) => item.id !== entry.id);
    persistEntries(next);
    recordAudit({
      actor,
      action: "reference_data.deleted",
      target: `${entry.category}:${entry.code}`,
      severity: "critical",
      detail: `Deleted global reference entry ${entry.code} (${entry.name}) from ${entry.category}`,
    });
    toast({ title: "Reference entry deleted", description: `Removed ${entry.code} — ${entry.name} from catalog.` });
  };

  const openFxEditor = (fx: FxReferenceRate) => {
    if (isReadOnly) return;
    setFxEditTarget(fx);
    setFxRateInput(String(fx.rate));
  };

  const handleStageFxUpdate = () => {
    if (!fxEditTarget) return;
    const parsed = Number(fxRateInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast({
        variant: "destructive",
        title: "Invalid FX rate",
        description: "Enter a positive numeric rate (units per 1 USD).",
      });
      return;
    }
    const target = fxEditTarget;
    setFxEditTarget(null);
    setPendingFxUpdate({ fx: target, nextRate: parsed });
  };

  const handleExportCsv = () => {
    exportToCsv(
      displayEntries,
      [
        { key: "code", header: "Code", value: (r) => r.code },
        { key: "name", header: "Name", value: (r) => r.name },
        { key: "category", header: "Category", value: (r) => r.category },
        { key: "description", header: "Description", value: (r) => r.description },
      ],
      "master-reference-data.csv",
    );
  };

  const columns: Column<RefEntry>[] = useMemo(
    () => [
      {
        key: "code",
        header: "Code",
        sortValue: (r) => r.code,
        cell: (r) => <span className="font-mono text-xs font-medium">{r.code}</span>,
      },
      {
        key: "name",
        header: "Name",
        sortValue: (r) => r.name,
        cell: (r) => <span className="text-sm font-medium">{r.name}</span>,
      },
      {
        key: "category",
        header: "Category",
        sortValue: (r) => r.category,
        cell: (r) => <Badge variant="outline" className="text-[10px]">{r.category}</Badge>,
      },
      {
        key: "description",
        header: "Description",
        sortValue: (r) => r.description,
        cell: (r) => <span className="font-mono text-xs text-muted-foreground tabular-nums">{r.description}</span>,
      },
      {
        key: "actions",
        header: "Actions",
        cell: (r) => (
          <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="ghost"
              className="text-xs"
              disabled={isReadOnly}
              onClick={() => openEdit(r)}
            >
              <Edit2 className="me-1 h-3 w-3" />
              {r.category === "Currencies" && fxMap.has(r.code) ? "Override FX" : "Edit"}
            </Button>
            {r.category !== "Currencies" || !fxMap.has(r.code) ? (
              <Button
                size="sm"
                variant="ghost"
                className="text-xs text-rose-600 hover:text-rose-600 dark:text-rose-400"
                disabled={isReadOnly}
                onClick={() => setDeleteTarget(r)}
              >
                <Trash2 className="me-1 h-3 w-3" />Delete
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [isReadOnly, fxMap],
  );

  const countByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of displayEntries) map[e.category] = (map[e.category] ?? 0) + 1;
    return map;
  }, [displayEntries]);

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
                  overrideCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    overrideCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {overrideCount > 0
                  ? `${overrideCount} FX override${overrideCount === 1 ? "" : "s"} active`
                  : "Global scope — all tenants synced"}
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-0.5 text-[11px] font-medium"
                title={`Acting tenant: ${tenant.id === "platform" ? "Platform (Super Admin)" : tenant.name}`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: tenant.branding.primaryColor }}
                  aria-hidden="true"
                />
                {tenant.id === "platform" ? "Platform" : tenant.name}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Master Reference Data
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Controlled global tables — FX reference rates (units per 1 USD), countries, trading platforms, rule types, and account types.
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
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              size="sm"
              onClick={openCreate}
              disabled={isReadOnly}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Entry
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading reference data…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Reference data summary"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Currencies</span>
                <DollarSign className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {countByCategory["Currencies"] ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {overrideCount} manual FX override{overrideCount === 1 ? "" : "s"}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Countries</span>
                <Globe className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {countByCategory["Countries"] ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                ISO-3166 operational regions
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Trading Platforms</span>
                <Server className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {countByCategory["Trading Platforms"] ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Active bridge adapters
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Rule Types</span>
                <Layers className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {countByCategory["Rule Types"] ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {displayEntries.length} total catalog records
              </p>
            </div>
          </section>

          {/* ══ FX Reference Rate Overrides (persisted via config-ecosystem-store) ══ */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 font-serif text-base">
                    <ArrowLeftRight className="h-4 w-4 text-primary" />
                    FX Reference Rates (Units per 1 USD)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Authoritative conversion rates used across billing and payouts. Manual overrides require confirmation and write to the audit log.
                  </CardDescription>
                </div>
                <Badge variant="outline" className="text-[10px] tabular-nums">
                  Base: 1 USD
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {fxRates.map((fx) => {
                  const isOverride = fx.source.startsWith("Override");
                  return (
                    <div
                      key={fx.code}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors",
                        isOverride ? "border-amber-500/40 bg-amber-500/5" : "border-border/80",
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-sm font-semibold">{fx.code}</span>
                          <span className="text-xs text-muted-foreground truncate">{fx.name}</span>
                          {isOverride ? (
                            <Badge variant="outline" className="border-amber-500/40 text-[9px] text-amber-800 dark:text-amber-300">
                              Override
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 font-mono text-xs font-medium tabular-nums text-foreground">
                          1 USD = {formatFxRate(fx.rate)} {fx.code}
                        </p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground truncate">
                          {fx.source} · {new Date(fx.updatedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 shrink-0 text-xs"
                        disabled={isReadOnly || fx.code === "USD"}
                        onClick={() => openFxEditor(fx)}
                      >
                        <Edit2 className="me-1 h-3 w-3" />
                        Override
                      </Button>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <span className="font-serif text-base font-semibold tabular-nums">
                Reference entries ({displayEntries.length})
              </span>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={columns}
                data={displayEntries}
                rowKey={(r) => r.id}
                onRowClick={(r) => {
                  if (!isReadOnly) openEdit(r);
                }}
                searchableText={(r) => `${r.code} ${r.name} ${r.category} ${r.description}`}
                searchPlaceholder="Search reference data…"
                pageSize={20}
                emptyTitle="No entries"
                emptyDescription="Reference data will appear here."
              />
            </CardContent>
          </Card>

          <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Data governance</p>
            <p className="mt-1">
              This is an administrative data-governance workspace. Reference data changes affect ALL tenants. Modifications are persisted and written to the platform audit log.
            </p>
          </div>
        </PageAsyncBoundary>

        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent size="md">
            <SheetHeader>
              <SheetTitle>{editingEntry ? "Edit Reference Entry" : "New Reference Entry"}</SheetTitle>
              <SheetDescription>
                Global reference tables govern validation, pricing, and routing across all prop-firm tenants.
              </SheetDescription>
            </SheetHeader>
            <SheetBody className="space-y-4">
              {isReadOnly ? (
                <DrawerReadOnlyNotice message="Read-only mode active — creating or editing reference entries is disabled." />
              ) : null}
              <div>
                <Label htmlFor="ref-code" className="text-xs">Code</Label>
                <Input
                  id="ref-code"
                  value={formCode}
                  disabled={isReadOnly}
                  onChange={(e) => setFormCode(e.target.value)}
                  placeholder="e.g. CTRADER or CHF"
                  className="mt-1 font-mono"
                />
              </div>
              <div>
                <Label htmlFor="ref-name" className="text-xs">Display Name</Label>
                <Input
                  id="ref-name"
                  value={formName}
                  disabled={isReadOnly}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. cTrader Institutional"
                  className="mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Category</Label>
                <Select value={formCategory} disabled={isReadOnly} onValueChange={setFormCategory}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="ref-desc" className="text-xs">Description</Label>
                <Textarea
                  id="ref-desc"
                  rows={3}
                  value={formDescription}
                  disabled={isReadOnly}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Operational notes, region, or vendor metadata…"
                  className="mt-1"
                />
              </div>
            </SheetBody>
            <SheetFooter className="sm:justify-between">
              <Button variant="outline" size="sm" onClick={() => setDrawerOpen(false)}>Cancel</Button>
              <Button size="sm" onClick={handleSave} disabled={isReadOnly || !formCode.trim() || !formName.trim()}>
                {editingEntry ? "Save Changes" : "Create Entry"}
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>

        {/* FX Override input dialog (closes before SensitiveActionDialog opens) */}
        <Dialog open={fxEditTarget !== null} onOpenChange={(o) => { if (!o) setFxEditTarget(null); }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-serif">
                Override FX rate — {fxEditTarget?.code}
              </DialogTitle>
              <DialogDescription>
                Specify units of {fxEditTarget?.code} per <strong>1 USD</strong>. Current value: 1 USD = {fxEditTarget ? formatFxRate(fxEditTarget.rate) : "—"} {fxEditTarget?.code}.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-2">
              <Label htmlFor="fx-rate-input" className="text-xs">
                1 USD equals ({fxEditTarget?.code})
              </Label>
              <Input
                id="fx-rate-input"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={fxRateInput}
                onChange={(e) => setFxRateInput(e.target.value)}
                className="font-mono tabular-nums"
              />
              <p className="text-[11px] text-muted-foreground">
                Do not invert the pair. For example, BTC should be near 0.0000105 (units of BTC per 1 USD).
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setFxEditTarget(null)}>Cancel</Button>
              <Button onClick={handleStageFxUpdate} disabled={isReadOnly}>
                Continue to confirmation
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <SensitiveActionDialog
          open={pendingFxUpdate !== null}
          onOpenChange={(o) => { if (!o) setPendingFxUpdate(null); }}
          actionKey="reference_data.fx_update"
          title={pendingFxUpdate ? `Override ${pendingFxUpdate.fx.code} FX reference rate` : "Override FX rate"}
          consequence="Updates the global FX reference rate used for pricing previews and cross-currency reporting across all tenants."
          blastRadius={
            pendingFxUpdate
              ? [
                  `Rate changes from 1 USD = ${formatFxRate(pendingFxUpdate.fx.rate)} ${pendingFxUpdate.fx.code} to 1 USD = ${formatFxRate(pendingFxUpdate.nextRate)} ${pendingFxUpdate.fx.code}`,
                  "Persists in platform config-ecosystem store and records a warning audit event",
                ]
              : undefined
          }
          requireReason
          beforeState={
            pendingFxUpdate
              ? { code: pendingFxUpdate.fx.code, ratePerUsd: pendingFxUpdate.fx.rate, source: pendingFxUpdate.fx.source }
              : undefined
          }
          afterState={
            pendingFxUpdate
              ? { code: pendingFxUpdate.fx.code, ratePerUsd: pendingFxUpdate.nextRate, source: `Override (${actor})` }
              : undefined
          }
          approvalPayload={
            pendingFxUpdate
              ? { code: pendingFxUpdate.fx.code, rate: pendingFxUpdate.nextRate }
              : undefined
          }
          onExecute={(reason) => {
            if (!pendingFxUpdate) return;
            updateFxReferenceRate(pendingFxUpdate.fx.code, pendingFxUpdate.nextRate, actor, reason);
            toast({
              title: "FX rate updated",
              description: `1 USD = ${formatFxRate(pendingFxUpdate.nextRate)} ${pendingFxUpdate.fx.code}.`,
            });
            setPendingFxUpdate(null);
          }}
        />

        <AlertDialog open={deleteTarget !== null} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete reference entry {deleteTarget?.code}?</AlertDialogTitle>
              <AlertDialogDescription>
                Removing {deleteTarget?.name} ({deleteTarget?.category}) affects validation and catalog lookups across all tenants and records a critical entry in the platform audit log.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (!deleteTarget) return;
                  handleDelete(deleteTarget);
                  setDeleteTarget(null);
                }}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Delete entry
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
