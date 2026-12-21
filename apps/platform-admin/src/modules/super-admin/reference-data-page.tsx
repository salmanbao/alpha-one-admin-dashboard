"use client";

import { useState, useEffect, useMemo } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { usePlatform } from "@/lib/platform/platform-context";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/platform/data-table";
import { CURRENCIES } from "@/lib/platform/currency";
import { BookOpen, Globe, DollarSign, Server, Layers, Plus, Edit2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";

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

const currencies: RefEntry[] = CURRENCIES.map((c) => ({
  id: `cur-${c.code}`,
  code: c.code,
  name: c.name,
  category: "Currencies",
  description: `Symbol: ${c.symbol} · Rate: 1 USD = ${(1 / c.rate).toFixed(4)} ${c.code}`,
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

const BASE_ENTRIES: RefEntry[] = [...currencies, ...countries, ...platforms, ...ruleTypes, ...accountTypes];

export function ReferenceDataPage() {
  const { tenant, user } = usePlatform();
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

  const persistEntries = (next: RefEntry[]) => {
    setEntries(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  };

  const openCreate = () => {
    setEditingEntry(null);
    setFormCode("");
    setFormName("");
    setFormCategory("Trading Platforms");
    setFormDescription("");
    setDrawerOpen(true);
  };

  const openEdit = (entry: RefEntry) => {
    setEditingEntry(entry);
    setFormCode(entry.code);
    setFormName(entry.name);
    setFormCategory(entry.category);
    setFormDescription(entry.description);
    setDrawerOpen(true);
  };

  const handleSave = () => {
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
        actor: user.name,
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
        actor: user.name,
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
    const next = entries.filter((item) => item.id !== entry.id);
    persistEntries(next);
    recordAudit({
      actor: user.name,
      action: "reference_data.deleted",
      target: `${entry.category}:${entry.code}`,
      severity: "critical",
      detail: `Deleted global reference entry ${entry.code} (${entry.name}) from ${entry.category}`,
    });
    toast({ title: "Reference entry deleted", description: `Removed ${entry.code} — ${entry.name} from catalog.` });
  };

  const columns: Column<RefEntry>[] = useMemo(
    () => [
      { key: "code", header: "Code", cell: (r) => <span className="font-mono text-xs font-medium">{r.code}</span>, sortValue: (r) => r.code },
      { key: "name", header: "Name", cell: (r) => <span className="text-sm font-medium">{r.name}</span>, sortValue: (r) => r.name },
      { key: "category", header: "Category", cell: (r) => <Badge variant="outline" className="text-[10px]">{r.category}</Badge>, sortValue: (r) => r.category },
      { key: "description", header: "Description", cell: (r) => <span className="text-xs text-muted-foreground">{r.description}</span> },
      {
        key: "actions",
        header: "Actions",
        cell: (r) => (
          <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
            <Button size="sm" variant="ghost" className="text-xs" onClick={() => openEdit(r)}>
              <Edit2 className="me-1 h-3 w-3" />Edit
            </Button>
            <Button size="sm" variant="ghost" className="text-xs text-rose-600 hover:text-rose-600 dark:text-rose-400" onClick={() => setDeleteTarget(r)}>
              <Trash2 className="me-1 h-3 w-3" />Delete
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const countByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of entries) map[e.category] = (map[e.category] ?? 0) + 1;
    return map;
  }, [entries]);

  return (
    <Page>
      <PageHeader
        title="Master Reference Data"
        description="Controlled reference data — currencies, countries, platforms, rule types, account types, status definitions."
        icon={BookOpen}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="gap-1.5 text-[11px] font-semibold">
              <Globe className="h-3 w-3" aria-hidden="true" />
              Global scope — all tenants
            </Badge>
            <span
              className="flex items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1 text-[11px] font-medium"
              title={`Acting tenant: ${tenant.id === "platform" ? "Platform (Super Admin)" : tenant.name}`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: tenant.branding.primaryColor }}
                aria-hidden="true"
              />
              {tenant.id === "platform" ? "Platform" : tenant.name}
            </span>
            <Button size="sm" onClick={openCreate}>
              <Plus className="me-1.5 h-3.5 w-3.5" />
              Add Entry
            </Button>
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading reference data…"
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard label="Currencies" value={countByCategory["Currencies"] ?? 0} icon={DollarSign} />
            <MetricCard label="Countries" value={countByCategory["Countries"] ?? 0} icon={Globe} />
            <MetricCard label="Platforms" value={countByCategory["Trading Platforms"] ?? 0} icon={Server} />
            <MetricCard label="Rule Types" value={countByCategory["Rule Types"] ?? 0} icon={Layers} />
          </div>

          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium tabular-nums">Reference entries ({entries.length})</span>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={columns}
                data={entries}
                rowKey={(r) => r.id}
                onRowClick={(r) => openEdit(r)}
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
            <p className="mt-1">This is an administrative data-governance workspace. Reference data changes affect ALL tenants. Modifications are persisted and written to the platform audit log.</p>
          </div>
        </PageAsyncBoundary>

        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>{editingEntry ? "Edit Reference Entry" : "New Reference Entry"}</SheetTitle>
              <SheetDescription>
                Global reference tables govern validation, pricing, and routing across all prop-firm tenants.
              </SheetDescription>
            </SheetHeader>
            <div className="mt-4 space-y-4">
              <div>
                <Label htmlFor="ref-code" className="text-xs">Code</Label>
                <Input
                  id="ref-code"
                  value={formCode}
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
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. cTrader Institutional"
                  className="mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Category</Label>
                <Select value={formCategory} onValueChange={setFormCategory}>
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
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Operational notes, region, or vendor metadata…"
                  className="mt-1"
                />
              </div>
            </div>
            <SheetFooter className="mt-6">
              <Button variant="outline" onClick={() => setDrawerOpen(false)}>Cancel</Button>
              <Button onClick={handleSave} disabled={!formCode.trim() || !formName.trim()}>
                {editingEntry ? "Save Changes" : "Create Entry"}
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>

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

