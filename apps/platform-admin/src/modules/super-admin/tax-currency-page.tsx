"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Calculator,
  Download,
  Globe,
  Landmark,
  Lock,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { PageAsyncBoundary } from "@/components/platform/guards";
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
import { Switch } from "@/components/ui/switch";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { can } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  addCurrency,
  addTaxRule,
  deleteTaxRule,
  refreshExchangeRates,
  saveExchangeRate,
  saveTaxRule,
  toggleCurrency,
  toggleTaxRule,
  useTaxCurrency,
  type Currency,
  type TaxRule,
} from "@/lib/platform/tax-currency-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type PendingSensitiveAction =
  | { kind: "disable_currency"; currency: Currency }
  | { kind: "disable_rule"; rule: TaxRule }
  | { kind: "delete_rule"; rule: TaxRule }
  | { kind: "save_rule"; nextRule: TaxRule; prevRule: TaxRule };

export function TaxCurrencyPage() {
  const { user, navigate } = usePlatform();
  const data = useTaxCurrency();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const [editingRate, setEditingRate] = useState<string | null>(null);
  const [rateDraft, setRateDraft] = useState("");
  const [refreshingRates, setRefreshingRates] = useState(false);

  // Add Currency drawer state
  const [currencySheetOpen, setCurrencySheetOpen] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newSymbol, setNewSymbol] = useState("");
  const [newRate, setNewRate] = useState("1.00");
  const [newPrecision, setNewPrecision] = useState("2");

  // Add / Edit Tax Rule drawer state
  const [ruleSheetOpen, setRuleSheetOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<TaxRule | null>(null);
  const [ruleRegion, setRuleRegion] = useState("");
  const [ruleType, setRuleType] = useState("VAT");
  const [ruleRate, setRuleRate] = useState("15");
  const [ruleInclusive, setRuleInclusive] = useState(true);
  const [ruleAppliesTo, setRuleAppliesTo] = useState("All subscription plans");

  // Interactive Checkout Tax Preview state
  const [previewAmountUsd, setPreviewAmountUsd] = useState("1900");
  const [previewCurrencyCode, setPreviewCurrencyCode] = useState("EUR");
  const [previewRuleId, setPreviewRuleId] = useState("none");

  // Sensitive action dialog state
  const [pendingSensitive, setPendingSensitive] = useState<PendingSensitiveAction | null>(null);

  const stats = useMemo(
    () => ({
      enabledCurrencies: data.currencies.filter((c) => c.enabled).length,
      totalCurrencies: data.currencies.length,
      activeTaxRules: data.taxRules.filter((t) => t.status === "active").length,
      regions: new Set(data.taxRules.map((t) => t.region)).size,
    }),
    [data],
  );

  const previewCurrency = useMemo(
    () =>
      data.currencies.find((c) => c.code === previewCurrencyCode) ??
      data.currencies.find((c) => c.isDefault) ??
      data.currencies[0],
    [data.currencies, previewCurrencyCode],
  );

  const previewRule = useMemo(
    () =>
      previewRuleId !== "none"
        ? data.taxRules.find((r) => r.id === previewRuleId) ?? null
        : null,
    [data.taxRules, previewRuleId],
  );

  const previewCalc = useMemo(() => {
    const baseUsd = Math.max(0, Number(previewAmountUsd) || 0);
    const convertedBase = baseUsd * (previewCurrency?.rate ?? 1);
    const taxRate = previewRule ? previewRule.rate / 100 : 0;
    if (!previewRule) {
      return { baseLocal: convertedBase, taxLocal: 0, totalLocal: convertedBase };
    }
    if (previewRule.inclusive) {
      const net = convertedBase / (1 + taxRate);
      return {
        baseLocal: net,
        taxLocal: convertedBase - net,
        totalLocal: convertedBase,
      };
    }
    const tax = convertedBase * taxRate;
    return {
      baseLocal: convertedBase,
      taxLocal: tax,
      totalLocal: convertedBase + tax,
    };
  }, [previewAmountUsd, previewCurrency, previewRule]);

  const formatLocal = (value: number, cur?: Currency) => {
    if (!cur) return `$${value.toFixed(2)}`;
    return `${cur.symbol}${value.toLocaleString(undefined, {
      minimumFractionDigits: cur.precision,
      maximumFractionDigits: cur.precision,
    })}`;
  };

  const saveRate = (code: string) => {
    const rate = Number(rateDraft);
    const result = saveExchangeRate(code, rate, user.name);
    toast({
      title: result.title,
      description: result.description,
      variant: result.ok ? "default" : "destructive",
    });
    if (result.ok) {
      setEditingRate(null);
      setRateDraft("");
    }
  };

  const handleRefreshRates = () => {
    if (!canManage) return;
    setRefreshingRates(true);
    setTimeout(() => {
      const result = refreshExchangeRates(user.name);
      toast({ title: result.title, description: result.description });
      setRefreshingRates(false);
    }, 220);
  };

  const openAddCurrency = () => {
    setNewCode("");
    setNewName("");
    setNewSymbol("");
    setNewRate("1.00");
    setNewPrecision("2");
    setCurrencySheetOpen(true);
  };

  const handleCreateCurrency = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addCurrency(
      {
        code: newCode,
        name: newName,
        symbol: newSymbol,
        rate: Number(newRate),
        precision: Number(newPrecision),
      },
      user.name,
    );
    toast({
      title: res.title,
      description: res.description,
      variant: res.ok ? "default" : "destructive",
    });
    if (res.ok) setCurrencySheetOpen(false);
  };

  const openAddRule = () => {
    setEditingRule(null);
    setRuleRegion("");
    setRuleType("VAT");
    setRuleRate("15");
    setRuleInclusive(true);
    setRuleAppliesTo("All subscription plans");
    setRuleSheetOpen(true);
  };

  const openEditRule = (rule: TaxRule) => {
    setEditingRule(rule);
    setRuleRegion(rule.region);
    setRuleType(rule.type);
    setRuleRate(String(rule.rate));
    setRuleInclusive(rule.inclusive);
    setRuleAppliesTo(rule.appliesTo);
    setRuleSheetOpen(true);
  };

  const handleSaveRuleForm = (e: React.FormEvent) => {
    e.preventDefault();
    const numericRate = Number(ruleRate);
    if (editingRule) {
      if (!ruleRegion.trim() || !Number.isFinite(numericRate) || numericRate < 0 || numericRate > 100) {
        toast({
          title: "Validation failed",
          description: "Enter a valid region and rate (0–100%).",
          variant: "destructive",
        });
        return;
      }
      const nextRule: TaxRule = {
        ...editingRule,
        region: ruleRegion.trim(),
        type: ruleType,
        rate: Number(numericRate.toFixed(2)),
        inclusive: ruleInclusive,
        appliesTo: ruleAppliesTo,
      };
      setRuleSheetOpen(false);
      setPendingSensitive({ kind: "save_rule", nextRule, prevRule: editingRule });
    } else {
      const res = addTaxRule(
        {
          region: ruleRegion,
          type: ruleType,
          rate: numericRate,
          inclusive: ruleInclusive,
          appliesTo: ruleAppliesTo,
        },
        user.name,
      );
      toast({
        title: res.title,
        description: res.description,
        variant: res.ok ? "default" : "destructive",
      });
      if (res.ok) setRuleSheetOpen(false);
    }
  };

  const handleExportCurrencies = () => {
    exportToCsv(
      data.currencies,
      [
        { key: "code", header: "Code", value: (c) => c.code },
        { key: "name", header: "Name", value: (c) => c.name },
        { key: "symbol", header: "Symbol", value: (c) => c.symbol },
        { key: "rate", header: "Rate vs USD", value: (c) => c.rate },
        { key: "precision", header: "Precision (dp)", value: (c) => c.precision },
        { key: "enabled", header: "Enabled", value: (c) => (c.enabled ? "yes" : "no") },
        { key: "default", header: "Base Currency", value: (c) => (c.isDefault ? "yes" : "no") },
      ],
      `currency-registry-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (data.currencies.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "tax.currencies_exported",
      target: "tax-currency",
      severity: "info",
      detail: `Exported ${data.currencies.length} currencies to CSV.`,
    });
  };

  const handleExportRules = () => {
    exportToCsv(
      data.taxRules,
      [
        { key: "id", header: "Rule ID", value: (r) => r.id },
        { key: "region", header: "Region", value: (r) => r.region },
        { key: "type", header: "Type", value: (r) => r.type },
        { key: "rate", header: "Rate (%)", value: (r) => r.rate },
        { key: "pricing", header: "Pricing", value: (r) => (r.inclusive ? "inclusive" : "exclusive") },
        { key: "appliesTo", header: "Applies To", value: (r) => r.appliesTo },
        { key: "status", header: "Status", value: (r) => r.status },
      ],
      `tax-rules-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (data.taxRules.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "tax.rules_exported",
      target: "tax-currency",
      severity: "info",
      detail: `Exported ${data.taxRules.length} tax rules to CSV.`,
    });
  };

  const currencyColumns: Column<Currency>[] = useMemo(
    () => [
      {
        key: "code",
        header: "Code",
        sortValue: (c) => c.code,
        cell: (cur) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="font-mono font-semibold">
              {cur.code}
            </Badge>
            {cur.isDefault ? (
              <Badge className="gap-1 text-[10px]">
                <Lock className="h-2.5 w-2.5" /> Base Peg
              </Badge>
            ) : null}
          </div>
        ),
      },
      {
        key: "name",
        header: "Name",
        sortValue: (c) => c.name,
        cell: (cur) => <span className="text-sm text-foreground">{cur.name}</span>,
      },
      {
        key: "symbol",
        header: "Symbol",
        sortValue: (c) => c.symbol,
        cell: (cur) => <span className="font-mono text-sm">{cur.symbol}</span>,
      },
      {
        key: "rate",
        header: "Rate (vs USD)",
        numeric: true,
        sortValue: (c) => c.rate,
        cell: (cur) => {
          if (cur.isDefault) {
            return (
              <span className="inline-flex items-center gap-1 font-mono text-sm tabular-nums text-muted-foreground">
                <Lock className="h-3 w-3" /> 1.0000
              </span>
            );
          }
          if (editingRate === cur.code && canManage) {
            return (
              <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                <Input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={rateDraft}
                  onChange={(e) => setRateDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      saveRate(cur.code);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      setEditingRate(null);
                      setRateDraft("");
                    }
                  }}
                  aria-label={`Edit rate for ${cur.code}`}
                  className="h-7 w-24 font-mono text-xs tabular-nums"
                  autoFocus
                />
                <Button
                  size="sm"
                  className="h-7 px-2"
                  aria-label={`Save rate for ${cur.code}`}
                  onClick={() => saveRate(cur.code)}
                >
                  <Save className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2"
                  aria-label="Cancel rate edit"
                  onClick={() => {
                    setEditingRate(null);
                    setRateDraft("");
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          }
          if (!canManage) {
            return <span className="font-mono text-sm tabular-nums">{cur.rate}</span>;
          }
          return (
            <button
              type="button"
              className="font-mono text-sm tabular-nums text-primary hover:underline"
              onClick={(e) => {
                e.stopPropagation();
                setEditingRate(cur.code);
                setRateDraft(String(cur.rate));
              }}
            >
              {cur.rate}
            </button>
          );
        },
      },
      {
        key: "precision",
        header: "Precision",
        numeric: true,
        sortValue: (c) => c.precision,
        cell: (cur) => <span className="font-mono text-xs tabular-nums">{cur.precision} dp</span>,
      },
      {
        key: "status",
        header: "Status",
        sortValue: (c) => (c.enabled ? "enabled" : "disabled"),
        cell: (cur) => (
          <StatusBadge tone={cur.enabled ? "success" : "warning"}>
            {cur.enabled ? "enabled" : "disabled"}
          </StatusBadge>
        ),
      },
      {
        key: "actions",
        header: "Actions",
        cell: (cur) => (
          <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs whitespace-nowrap"
              disabled={!canManage || cur.isDefault}
              onClick={() => {
                if (cur.enabled) {
                  setPendingSensitive({ kind: "disable_currency", currency: cur });
                } else {
                  const res = toggleCurrency(cur.code, true, user.name);
                  toast({
                    title: res.title,
                    description: res.description,
                    variant: res.ok ? "default" : "destructive",
                  });
                }
              }}
            >
              {cur.isDefault ? "Locked" : cur.enabled ? "Disable" : "Enable"}
            </Button>
          </div>
        ),
      },
    ],
    [editingRate, rateDraft, canManage, user.name],
  );

  const taxRuleColumns: Column<TaxRule>[] = useMemo(
    () => [
      {
        key: "region",
        header: "Region",
        sortValue: (r) => r.region,
        cell: (r) => <span className="text-sm font-medium text-foreground">{r.region}</span>,
      },
      {
        key: "type",
        header: "Type",
        sortValue: (r) => r.type,
        cell: (r) => (
          <Badge variant="outline" className="text-[10px]">
            {r.type}
          </Badge>
        ),
      },
      {
        key: "rate",
        header: "Rate",
        numeric: true,
        sortValue: (r) => r.rate,
        cell: (r) => <span className="font-mono text-sm font-semibold tabular-nums">{r.rate}%</span>,
      },
      {
        key: "inclusive",
        header: "Pricing",
        sortValue: (r) => (r.inclusive ? "inclusive" : "exclusive"),
        cell: (r) => (
          <span className="text-xs text-muted-foreground">
            {r.inclusive ? "Tax inclusive" : "Tax exclusive"}
          </span>
        ),
      },
      {
        key: "appliesTo",
        header: "Applies To",
        sortValue: (r) => r.appliesTo,
        cell: (r) => <span className="text-xs text-muted-foreground">{r.appliesTo}</span>,
      },
      {
        key: "status",
        header: "Status",
        sortValue: (r) => r.status,
        cell: (r) => (
          <StatusBadge tone={r.status === "active" ? "success" : "warning"}>{r.status}</StatusBadge>
        ),
      },
      {
        key: "actions",
        header: "Actions",
        cell: (r) => (
          <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={!canManage}
              onClick={() => openEditRule(r)}
              aria-label={`Edit ${r.region} ${r.type}`}
            >
              <Pencil className="me-1 h-3 w-3" /> Edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={!canManage}
              onClick={() => {
                if (r.status === "active") {
                  setPendingSensitive({ kind: "disable_rule", rule: r });
                } else {
                  const res = toggleTaxRule(r.id, "active", user.name);
                  toast({
                    title: res.title,
                    description: res.description,
                    variant: res.ok ? "default" : "destructive",
                  });
                }
              }}
            >
              {r.status === "active" ? "Disable" : "Enable"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-destructive hover:text-destructive"
              disabled={!canManage}
              aria-label={`Delete ${r.region} ${r.type}`}
              onClick={() => setPendingSensitive({ kind: "delete_rule", rule: r })}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    [canManage, user.name],
  );

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        <PageAsyncBoundary
          loading={false}
          error={undefined}
          onRetry={() => undefined}
          hasData={true}
          loadingLabel="Loading tax & currency settings…"
        >
          {/* Editorial Command Header */}
          <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                >
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                  />
                  {stats.enabledCurrencies} enabled currencies · {stats.activeTaxRules} active rules
                </span>
                {data.lastSyncedAt ? (
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    Synced{" "}
                    {new Date(data.lastSyncedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                ) : null}
                {!canManage ? (
                  <Badge variant="outline" className="gap-1 text-[10px]">
                    <Lock className="h-3 w-3" /> Read-only
                  </Badge>
                ) : null}
              </div>

              <div>
                <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                  Tax &amp; Currency Registry
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Manage invoicing currencies pegged against USD, regional VAT/GST rules, and checkout tax calculation previews. Disabling currencies or modifying active tax rules requires 2FA.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={handleRefreshRates}
                disabled={refreshingRates || !canManage}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", refreshingRates && "animate-spin")} />
                {refreshingRates ? "Syncing…" : "Refresh Rates"}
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
              {canManage ? (
                <Button
                  size="sm"
                  onClick={openAddRule}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Tax Rule
                </Button>
              ) : null}
            </div>
          </header>

          {/* 4-Column Executive KPI Strip */}
          <section
            aria-label="Tax and currency metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Enabled Currencies</span>
                <Globe className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.enabledCurrencies}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">USD base peg locked at 1.0000</p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Registered Currencies</span>
                <ArrowLeftRight className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.totalCurrencies}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Available for checkout &amp; invoicing</p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Tax Rules</span>
                <Percent className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.activeTaxRules}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {data.taxRules.length} total configured rules
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Tax Jurisdictions</span>
                <Landmark className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.regions}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Distinct billing regions covered</p>
            </div>
          </section>

          {/* Interactive Checkout Tax Preview */}
          <Card className="border-border/80">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Calculator className="h-4 w-4 text-primary" />
                Checkout Tax Preview
              </CardTitle>
              <CardDescription>
                Simulate invoice conversion and inclusive/exclusive tax calculation using live store rates.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
                <div className="space-y-1.5 lg:col-span-3">
                  <Label htmlFor="preview-amount">List Amount (USD)</Label>
                  <Input
                    id="preview-amount"
                    type="number"
                    min={0}
                    step={10}
                    value={previewAmountUsd}
                    onChange={(e) => setPreviewAmountUsd(e.target.value)}
                    className="h-9 font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5 lg:col-span-3">
                  <Label htmlFor="preview-currency">Billing Currency</Label>
                  <Select value={previewCurrencyCode} onValueChange={setPreviewCurrencyCode}>
                    <SelectTrigger id="preview-currency" className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {data.currencies.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.code} — {c.name} ({c.rate})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 lg:col-span-3">
                  <Label htmlFor="preview-rule">Tax Jurisdiction</Label>
                  <Select value={previewRuleId} onValueChange={setPreviewRuleId}>
                    <SelectTrigger id="preview-rule" className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No tax (0% exempt)</SelectItem>
                      {data.taxRules.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.region} · {r.type} {r.rate}% ({r.inclusive ? "incl." : "excl."})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3 text-xs lg:col-span-3 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatLocal(previewCalc.baseLocal, previewCurrency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      Tax {previewRule ? `(${previewRule.rate}%)` : "(0%)"}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatLocal(previewCalc.taxLocal, previewCurrency)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t pt-1 font-semibold text-foreground">
                    <span>Total Billed</span>
                    <span className="font-mono tabular-nums">
                      {formatLocal(previewCalc.totalLocal, previewCurrency)}
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Currencies Table */}
          <Card className="border-border/80">
            <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <CardTitle className="text-base">Currencies</CardTitle>
                <CardDescription>
                  Click an exchange rate to edit inline (Enter to save, Escape to cancel). Base USD peg is locked.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleExportCurrencies}
                  className="h-8 gap-1.5 text-xs whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </Button>
                {canManage ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={openAddCurrency}
                    className="h-8 gap-1.5 text-xs whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Currency
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={currencyColumns}
                data={data.currencies}
                rowKey={(c) => c.code}
                pageSize={10}
                searchableText={(c) => `${c.code} ${c.name} ${c.symbol}`}
                emptyTitle="No currencies registered"
                emptyDescription="Add a settlement currency to begin invoicing."
              />
            </CardContent>
          </Card>

          {/* Tax Rules Table */}
          <Card className="border-border/80">
            <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <CardTitle className="text-base">Regional Tax Rules</CardTitle>
                <CardDescription>
                  Duplicate region and tax type combinations are blocked automatically.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleExportRules}
                  className="h-8 gap-1.5 text-xs whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={taxRuleColumns}
                data={data.taxRules}
                rowKey={(r) => r.id}
                pageSize={15}
                searchableText={(r) => `${r.region} ${r.type} ${r.appliesTo} ${r.status}`}
                emptyTitle="No tax rules found"
                emptyDescription="Try adjusting your search or create a new tax rule."
              />
            </CardContent>
          </Card>

          {/* Governance note */}
          <Card className="border-border/80 bg-muted/30">
            <CardContent className="p-4 text-xs text-muted-foreground">
              Taxes apply at checkout based on each tenant&apos;s billing jurisdiction. Historical FX rates are pinned at invoice issuance for reconciliation. Disabling currencies or editing, disabling, or deleting tax rules requires <strong className="text-foreground">Billing: Manage</strong> permission and 2FA verification.
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* Add Currency Sheet */}
      <Sheet open={currencySheetOpen} onOpenChange={setCurrencySheetOpen}>
        <SheetContent size="md">
          <SheetHeader>
            <SheetTitle>Add Currency</SheetTitle>
            <SheetDescription>
              Register a new settlement or invoicing currency pegged against USD.
            </SheetDescription>
          </SheetHeader>
          <form onSubmit={handleCreateCurrency} className="flex min-h-0 flex-1 flex-col">
            <SheetBody className="space-y-4">
              {!canManage ? (
                <DrawerReadOnlyNotice message="Read-only access — adding currencies requires billing management permission." />
              ) : null}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cur-code">ISO Code</Label>
                  <Input
                    id="cur-code"
                    placeholder="CHF"
                    maxLength={3}
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                    disabled={!canManage}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cur-symbol">Symbol</Label>
                  <Input
                    id="cur-symbol"
                    placeholder="CHF"
                    value={newSymbol}
                    onChange={(e) => setNewSymbol(e.target.value)}
                    disabled={!canManage}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cur-name">Currency Name</Label>
                <Input
                  id="cur-name"
                  placeholder="Swiss Franc"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  disabled={!canManage}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cur-rate">Rate vs USD</Label>
                  <Input
                    id="cur-rate"
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={newRate}
                    onChange={(e) => setNewRate(e.target.value)}
                    className="font-mono tabular-nums"
                    disabled={!canManage}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cur-precision">Decimal Places</Label>
                  <Select value={newPrecision} onValueChange={setNewPrecision} disabled={!canManage}>
                    <SelectTrigger id="cur-precision">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">0 dp (JPY)</SelectItem>
                      <SelectItem value="2">2 dp (Standard)</SelectItem>
                      <SelectItem value="3">3 dp</SelectItem>
                      <SelectItem value="4">4 dp</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </SheetBody>
            <SheetFooter className="sm:justify-between">
              <Button type="button" variant="outline" size="sm" onClick={() => setCurrencySheetOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!canManage}>
                Add Currency
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* Add / Edit Tax Rule Sheet */}
      <Sheet open={ruleSheetOpen} onOpenChange={setRuleSheetOpen}>
        <SheetContent size="md">
          <SheetHeader>
            <SheetTitle>
              {editingRule ? `Edit Tax Rule · ${editingRule.region}` : "Add Tax Rule"}
            </SheetTitle>
            <SheetDescription>
              Configure regional tax rate, pricing treatment, and billing applicability.
            </SheetDescription>
          </SheetHeader>
          <form onSubmit={handleSaveRuleForm} className="flex min-h-0 flex-1 flex-col">
            <SheetBody className="space-y-4">
              {!canManage ? (
                <DrawerReadOnlyNotice message="Read-only access — creating or editing tax rules requires billing management permission." />
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="rule-region">Jurisdiction / Region</Label>
                <Input
                  id="rule-region"
                  placeholder="Canada (ON)"
                  value={ruleRegion}
                  onChange={(e) => setRuleRegion(e.target.value)}
                  disabled={!canManage}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="rule-type">Tax Type</Label>
                  <Select value={ruleType} onValueChange={setRuleType} disabled={!canManage}>
                    <SelectTrigger id="rule-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="VAT">VAT</SelectItem>
                      <SelectItem value="Sales Tax">Sales Tax</SelectItem>
                      <SelectItem value="GST">GST</SelectItem>
                      <SelectItem value="HST">HST</SelectItem>
                      <SelectItem value="Withholding">Withholding</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rule-rate">Rate (%)</Label>
                  <Input
                    id="rule-rate"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={ruleRate}
                    onChange={(e) => setRuleRate(e.target.value)}
                    className="font-mono tabular-nums"
                    disabled={!canManage}
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rule-applies">Applies To</Label>
                <Select value={ruleAppliesTo} onValueChange={setRuleAppliesTo} disabled={!canManage}>
                  <SelectTrigger id="rule-applies">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All subscription plans">All subscription plans</SelectItem>
                    <SelectItem value="Enterprise plans only">Enterprise plans only</SelectItem>
                    <SelectItem value="Usage & API overages">Usage &amp; API overages</SelectItem>
                    <SelectItem value="Setup & onboarding fees">Setup &amp; onboarding fees</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">Tax-inclusive pricing</p>
                  <p className="text-xs text-muted-foreground">
                    Include tax inside list prices instead of adding at checkout.
                  </p>
                </div>
                <Switch
                  checked={ruleInclusive}
                  onCheckedChange={setRuleInclusive}
                  disabled={!canManage}
                  aria-label="Tax-inclusive pricing"
                />
              </div>
            </SheetBody>
            <SheetFooter className="sm:justify-between">
              <Button type="button" variant="outline" size="sm" onClick={() => setRuleSheetOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!canManage}>
                {editingRule ? "Verify 2FA & Save" : "Create Rule"}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* Sensitive Action Confirmation */}
      <SensitiveActionDialog
        open={pendingSensitive !== null}
        onOpenChange={(open) => {
          if (!open) setPendingSensitive(null);
        }}
        actionKey={
          pendingSensitive?.kind === "disable_currency"
            ? "tax.currency_disable"
            : pendingSensitive?.kind === "disable_rule"
              ? "tax.rule_disable"
              : pendingSensitive?.kind === "delete_rule"
                ? "tax.rule_delete"
                : "tax.rule_update"
        }
        title={
          pendingSensitive?.kind === "disable_currency"
            ? `Disable ${pendingSensitive.currency.code}`
            : pendingSensitive?.kind === "disable_rule"
              ? `Disable ${pendingSensitive.rule.region} (${pendingSensitive.rule.type})`
              : pendingSensitive?.kind === "delete_rule"
                ? `Delete ${pendingSensitive.rule.region} (${pendingSensitive.rule.type})`
                : pendingSensitive?.kind === "save_rule"
                  ? `Update ${pendingSensitive.nextRule.region} (${pendingSensitive.nextRule.type})`
                  : "Confirm Tax & Currency Change"
        }
        consequence={
          pendingSensitive?.kind === "disable_currency"
            ? `${pendingSensitive.currency.code} will no longer be offered on new invoices or checkout sessions.`
            : pendingSensitive?.kind === "disable_rule"
              ? `Tax collection for ${pendingSensitive.rule.region} will pause immediately on future invoices.`
              : pendingSensitive?.kind === "delete_rule"
                ? `Permanently removes ${pendingSensitive.rule.region} ${pendingSensitive.rule.type} (${pendingSensitive.rule.rate}%) from the tax schedule.`
                : pendingSensitive?.kind === "save_rule"
                  ? `Updates live tax calculation to ${pendingSensitive.nextRule.rate}% (${pendingSensitive.nextRule.inclusive ? "inclusive" : "exclusive"}).`
                  : "Protected billing configuration change."
        }
        requireReason
        beforeState={
          pendingSensitive?.kind === "save_rule"
            ? {
                region: pendingSensitive.prevRule.region,
                type: pendingSensitive.prevRule.type,
                rate: pendingSensitive.prevRule.rate,
                inclusive: pendingSensitive.prevRule.inclusive,
              }
            : undefined
        }
        afterState={
          pendingSensitive?.kind === "save_rule"
            ? {
                region: pendingSensitive.nextRule.region,
                type: pendingSensitive.nextRule.type,
                rate: pendingSensitive.nextRule.rate,
                inclusive: pendingSensitive.nextRule.inclusive,
              }
            : undefined
        }
        onExecute={() => {
          if (!pendingSensitive) return;
          let res: { ok: boolean; title: string; description: string };
          if (pendingSensitive.kind === "disable_currency") {
            res = toggleCurrency(pendingSensitive.currency.code, false, user.name);
          } else if (pendingSensitive.kind === "disable_rule") {
            res = toggleTaxRule(pendingSensitive.rule.id, "disabled", user.name);
          } else if (pendingSensitive.kind === "delete_rule") {
            res = deleteTaxRule(pendingSensitive.rule.id, user.name);
          } else {
            res = saveTaxRule(pendingSensitive.nextRule, user.name);
          }
          toast({
            title: res.title,
            description: res.description,
            variant: res.ok ? "default" : "destructive",
          });
          if (!res.ok) throw new Error(res.description);
        }}
      />
    </Page>
  );
}
