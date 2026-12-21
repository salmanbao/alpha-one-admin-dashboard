"use client";

/**
 * Tax & Currency Page — Tax rules and multi-currency configuration (M13 Settings).
 *
 * Stitch screen: (new)
 * Tier 3 — Currency registry, tax rates by region, rounding/precision settings.
 *
 * P0-4: exchange rate saves, currency enable/disable, tax-rule edits persist under
 * pfaas:platform-admin:tax-currency. Acceptance test: action → reload → state + audit row + toast agree.
 */

import { useState, useMemo } from "react";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Percent,
  Globe,
  Plus,
  Save,
  ArrowLeftRight,
  Landmark,
  RefreshCw,
} from "lucide-react";
import {
  useTaxCurrency,
  saveExchangeRate,
  addCurrency,
  refreshExchangeRates,
  toggleCurrency,
  addTaxRule,
  saveTaxRule,
  toggleTaxRule,
  type Currency,
  type TaxRule,
} from "@/lib/platform/tax-currency-store";

export function TaxCurrencyPage() {
  const data = useTaxCurrency();
  const [editingRate, setEditingRate] = useState<string | null>(null);
  const [rateDraft, setRateDraft] = useState("");
  const [taxSearch, setTaxSearch] = useState("");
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

  const filteredTaxRules = useMemo(() => {
    return data.taxRules.filter(
      (r) => taxSearch === "" || r.region.toLowerCase().includes(taxSearch.toLowerCase()) || r.type.toLowerCase().includes(taxSearch.toLowerCase())
    );
  }, [data.taxRules, taxSearch]);

  const stats = useMemo(() => ({
    enabledCurrencies: data.currencies.filter((c) => c.enabled).length,
    totalCurrencies: data.currencies.length,
    activeTaxRules: data.taxRules.filter((t) => t.status === "active").length,
    regions: new Set(data.taxRules.map((t) => t.region)).size,
  }), [data]);

  const saveRate = (code: string) => {
    const rate = Number(rateDraft);
    const result = saveExchangeRate(code, rate);
    toast({ title: result.title, description: result.description });
    setEditingRate(null);
    setRateDraft("");
  };

  const handleRefreshRates = () => {
    setRefreshingRates(true);
    setTimeout(() => {
      const result = refreshExchangeRates();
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
    const res = addCurrency({
      code: newCode,
      name: newName,
      symbol: newSymbol,
      rate: Number(newRate),
      precision: Number(newPrecision),
    });
    toast({ title: res.title, description: res.description, variant: res.ok ? "default" : "destructive" });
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
        toast({ title: "Validation failed", description: "Enter a valid region and rate (0–100%).", variant: "destructive" });
        return;
      }
      const res = saveTaxRule({
        ...editingRule,
        region: ruleRegion.trim(),
        type: ruleType,
        rate: Number(numericRate.toFixed(2)),
        inclusive: ruleInclusive,
        appliesTo: ruleAppliesTo,
      });
      toast({ title: res.title, description: res.description });
      setRuleSheetOpen(false);
    } else {
      const res = addTaxRule({
        region: ruleRegion,
        type: ruleType,
        rate: numericRate,
        inclusive: ruleInclusive,
        appliesTo: ruleAppliesTo,
      });
      toast({ title: res.title, description: res.description, variant: res.ok ? "default" : "destructive" });
      if (res.ok) setRuleSheetOpen(false);
    }
  };

  const toggleCurrencyEnabled = (cur: Currency) => {
    const result = toggleCurrency(cur.code, !cur.enabled);
    toast({ title: result.title, description: result.description });
  };

  const toggleTaxRuleStatus = (rule: TaxRule) => {
    const next: "active" | "disabled" = rule.status === "active" ? "disabled" : "active";
    const result = toggleTaxRule(rule.id, next);
    toast({ title: result.title, description: result.description });
  };

  return (
    <Page>
      <PageHeader
        title="Tax & Currency"
        description="Currency registry, exchange rates against USD, and regional tax rules."
        icon={Percent}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleRefreshRates} disabled={refreshingRates}>
              <RefreshCw className={cn("me-1 h-4 w-4", refreshingRates && "animate-spin")} />
              {refreshingRates ? "Syncing…" : "Refresh Rates"}
            </Button>
            <Button size="sm" onClick={openAddRule}>
              <Plus className="me-1 h-4 w-4" /> Add Tax Rule
            </Button>
          </>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={false}
          error={undefined}
          onRetry={() => undefined}
          hasData={true}
          loadingLabel="Loading tax & currency settings…"
        >
        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Enabled Currencies" value={stats.enabledCurrencies} icon={Globe} tone="positive" />
          <MetricCard label="Available Currencies" value={stats.totalCurrencies} icon={ArrowLeftRight} />
          <MetricCard label="Active Tax Rules" value={stats.activeTaxRules} icon={Percent} />
          <MetricCard label="Tax Regions" value={stats.regions} icon={Landmark} />
        </div>

        {/* Currencies */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">Currencies</h2>
                {data.lastSyncedAt ? (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    Synced {new Date(data.lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                ) : null}
              </div>
              <Button size="sm" variant="outline" onClick={openAddCurrency}>
                <Plus className="me-1 h-3 w-3" /> Add Currency
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Code</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Name</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Symbol</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rate (vs USD)</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Precision</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.currencies.map((cur) => (
                    <tr key={cur.code} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="font-bold">{cur.code}</Badge>
                          {cur.isDefault && <Badge className="text-[9px]">Default</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm">{cur.name}</td>
                      <td className="px-4 py-3 text-sm font-mono">{cur.symbol}</td>
                      <td className="px-4 py-3">
                        {editingRate === cur.code ? (
                          <div className="flex items-center gap-1">
                            <Input
                              type="number"
                              step="0.0001"
                              value={rateDraft}
                              onChange={(e) => setRateDraft(e.target.value)}
                              aria-label={`Edit rate for ${cur.code}`}
                              className="h-7 w-28 text-xs tabular-nums"
                            />
                            <Button size="sm" className="h-7 px-2 text-[10px]" aria-label={`Save rate for ${cur.code}`} onClick={() => saveRate(cur.code)}>
                              <Save className="h-3 w-3" />
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => setEditingRate(null)}>✕</Button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="text-sm font-mono tabular-nums hover:underline"
                            onClick={() => { setEditingRate(cur.code); setRateDraft(String(cur.rate)); }}
                          >
                            {cur.rate}
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm tabular-nums">{cur.precision} dp</td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={cur.enabled ? "success" : "warning"}>{cur.enabled ? "enabled" : "disabled"}</StatusBadge>
                      </td>
                      <td className="px-4 py-3">
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" disabled={cur.isDefault} onClick={() => toggleCurrencyEnabled(cur)}>
                          {cur.enabled ? "Disable" : "Enable"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Tax rules */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Tax Rules</h2>
              <div className="relative w-64">
                <Input
                  placeholder="Search region or type..."
                  value={taxSearch}
                  onChange={(e) => setTaxSearch(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Region</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Type</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rate</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pricing</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Applies To</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredTaxRules.map((rule) => (
                    <tr key={rule.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 text-sm font-medium">{rule.region}</td>
                      <td className="px-4 py-3"><Badge variant="outline" className="text-[10px]">{rule.type}</Badge></td>
                      <td className="px-4 py-3 text-sm font-bold tabular-nums">{rule.rate}%</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{rule.inclusive ? "Tax inclusive" : "Tax exclusive"}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{rule.appliesTo}</td>
                      <td className="px-4 py-3"><StatusBadge tone={rule.status === "active" ? "success" : "warning"}>{rule.status}</StatusBadge></td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => openEditRule(rule)}>
                            Edit
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => toggleTaxRuleStatus(rule)}>
                            {rule.status === "active" ? "Disable" : "Enable"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredTaxRules.length === 0 && (
                <div className="flex flex-col items-center justify-center p-8 text-center">
                  <Percent className="h-8 w-8 text-muted-foreground" />
                  <p className="mt-2 font-medium">No tax rules found</p>
                  <p className="text-sm text-muted-foreground">Try adjusting your search or create a new rule.</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Summary note */}
        <Card>
          <CardContent className="pt-6 text-xs text-muted-foreground">
            Taxes are applied at checkout based on the customer&apos;s billing country. Exchange rates refresh hourly; historical
            rates are pinned at invoice time for reconciliation. Changes to tax rules require <strong className="text-foreground">Billing: Manage</strong> permission and are written to the audit log.
          </CardContent>
        </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* Add Currency Sheet */}
      <Sheet open={currencySheetOpen} onOpenChange={setCurrencySheetOpen}>
        <SheetContent className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Add Currency</SheetTitle>
            <SheetDescription>Register a new settlement or invoicing currency pegged against USD.</SheetDescription>
          </SheetHeader>
          <form onSubmit={handleCreateCurrency} className="mt-6 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cur-code">ISO Code</Label>
                <Input
                  id="cur-code"
                  placeholder="CHF"
                  maxLength={3}
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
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
                  className="tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cur-precision">Decimal Places</Label>
                <Select value={newPrecision} onValueChange={setNewPrecision}>
                  <SelectTrigger id="cur-precision"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">0 dp (JPY)</SelectItem>
                    <SelectItem value="2">2 dp (Standard)</SelectItem>
                    <SelectItem value="3">3 dp</SelectItem>
                    <SelectItem value="4">4 dp</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <SheetFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setCurrencySheetOpen(false)}>Cancel</Button>
              <Button type="submit">Add Currency</Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* Add / Edit Tax Rule Sheet */}
      <Sheet open={ruleSheetOpen} onOpenChange={setRuleSheetOpen}>
        <SheetContent className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{editingRule ? `Edit Tax Rule · ${editingRule.region}` : "Add Tax Rule"}</SheetTitle>
            <SheetDescription>Configure regional tax rate, pricing treatment, and billing applicability.</SheetDescription>
          </SheetHeader>
          <form onSubmit={handleSaveRuleForm} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rule-region">Jurisdiction / Region</Label>
              <Input
                id="rule-region"
                placeholder="Canada (ON)"
                value={ruleRegion}
                onChange={(e) => setRuleRegion(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rule-type">Tax Type</Label>
                <Select value={ruleType} onValueChange={setRuleType}>
                  <SelectTrigger id="rule-type"><SelectValue /></SelectTrigger>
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
                  className="tabular-nums"
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rule-applies">Applies To</Label>
              <Select value={ruleAppliesTo} onValueChange={setRuleAppliesTo}>
                <SelectTrigger id="rule-applies"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="All subscription plans">All subscription plans</SelectItem>
                  <SelectItem value="Enterprise plans only">Enterprise plans only</SelectItem>
                  <SelectItem value="Usage & API overages">Usage & API overages</SelectItem>
                  <SelectItem value="Setup & onboarding fees">Setup & onboarding fees</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Tax-inclusive pricing</p>
                <p className="text-xs text-muted-foreground">Include tax inside list prices instead of adding at checkout.</p>
              </div>
              <Switch checked={ruleInclusive} onCheckedChange={setRuleInclusive} aria-label="Tax-inclusive pricing" />
            </div>
            <SheetFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setRuleSheetOpen(false)}>Cancel</Button>
              <Button type="submit">{editingRule ? "Save Rule" : "Create Rule"}</Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
    </Page>
  );
}