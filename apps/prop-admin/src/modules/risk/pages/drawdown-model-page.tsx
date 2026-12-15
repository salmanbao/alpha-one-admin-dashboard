"use client";

/**
 * R10-B1 — Drawdown Model (operator-facing).
 *
 * Operator view over `drawdown-model-store`:
 *   • Configuration list with interactive Add / Edit Drawdown Config modal
 *     (`addDrawdownConfig` / `updateDrawdownConfig`) and Enable/Disable toggle.
 *   • Interactive "What-If" Drawdown Stress-Tester comparing Static, EOD
 *     Trailing, and Intraday Equity Trailing models side-by-side.
 */

import { useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable } from "@/components/platform/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
import { Pencil, Plus, ShieldAlert } from "lucide-react";
import {
  addDrawdownConfig,
  getDrawdownConfigs,
  getDrawdownStats,
  updateDrawdownConfig,
  useDrawdownVersion,
  type DrawdownConfig,
  type DrawdownType,
  type ResetMethod,
} from "@/lib/drawdown-model-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";
import { DrawdownStressTester } from "@/modules/risk/components/drawdown-stress-tester";

interface ConfigFormState {
  name: string;
  description: string;
  drawdownType: DrawdownType;
  maxDrawdownPct: number;
  dailyDrawdownPct: number;
  resetTime: string;
  resetTimezone: string;
  resetMethod: ResetMethod;
  watermarkSource: "equity" | "balance";
  recalculationIntervalHours: number;
  enabled: boolean;
}

const DEFAULT_FORM: ConfigFormState = {
  name: "",
  description: "",
  drawdownType: "trailing",
  maxDrawdownPct: 10,
  dailyDrawdownPct: 5,
  resetTime: "00:00",
  resetTimezone: "UTC",
  resetMethod: "utc",
  watermarkSource: "equity",
  recalculationIntervalHours: 4,
  enabled: true,
};

export function DrawdownModelPage() {
  const { runtime } = usePlatform();
  const actor = runtime.user?.name ?? "Risk Operator";
  useDrawdownVersion(); // re-render on any mutation

  const configs = getDrawdownConfigs();
  const stats = getDrawdownStats();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ConfigFormState>(DEFAULT_FORM);

  const openAdd = () => {
    setEditingId(null);
    setForm(DEFAULT_FORM);
    setDialogOpen(true);
  };

  const openEdit = (cfg: DrawdownConfig) => {
    setEditingId(cfg.id);
    setForm({
      name: cfg.name,
      description: cfg.description,
      drawdownType: cfg.drawdownType,
      maxDrawdownPct: cfg.maxDrawdownPct,
      dailyDrawdownPct: cfg.dailyDrawdownPct,
      resetTime: cfg.resetTime,
      resetTimezone: cfg.resetTimezone,
      resetMethod: cfg.resetMethod,
      watermarkSource: cfg.watermarkSource,
      recalculationIntervalHours: cfg.recalculationIntervalHours ?? 4,
      enabled: cfg.enabled,
    });
    setDialogOpen(true);
  };

  const handleSave = () => {
    if (!form.name.trim()) {
      toast({
        title: "Name required",
        description: "Provide a name for the drawdown configuration.",
        variant: "destructive",
      });
      return;
    }
    const payload: Omit<DrawdownConfig, "id"> = {
      name: form.name.trim(),
      description: form.description.trim() || `${form.drawdownType} drawdown model`,
      drawdownType: form.drawdownType,
      maxDrawdownPct: Math.min(100, Math.max(1, Number(form.maxDrawdownPct) || 10)),
      dailyDrawdownPct: Math.min(100, Math.max(1, Number(form.dailyDrawdownPct) || 5)),
      resetTime: /^([01]\d|2[0-3]):([0-5]\d)$/.test(form.resetTime) ? form.resetTime : "00:00",
      resetTimezone: form.resetTimezone || "UTC",
      resetMethod: form.resetMethod,
      watermarkSource: form.watermarkSource,
      recalculationIntervalHours:
        form.drawdownType === "trailing"
          ? Math.max(1, Number(form.recalculationIntervalHours) || 1)
          : undefined,
      enabled: form.enabled,
      appliesToPrograms: [],
    };

    if (editingId) {
      updateDrawdownConfig(editingId, payload, actor);
      toast({
        title: "Drawdown config updated",
        description: `${payload.name} (${payload.drawdownType} · ${payload.maxDrawdownPct}% max / ${payload.dailyDrawdownPct}% daily).`,
      });
    } else {
      addDrawdownConfig(payload, actor);
      toast({
        title: "Drawdown config created",
        description: `${payload.name} saved and logged to audit history.`,
      });
    }
    setDialogOpen(false);
  };

  const toggleEnabled = (cfg: DrawdownConfig) => {
    updateDrawdownConfig(cfg.id, { enabled: !cfg.enabled }, actor);
    toast({
      title: cfg.enabled ? "Config disabled" : "Config enabled",
      description: `${cfg.name} is now ${cfg.enabled ? "inactive" : "active"}.`,
    });
  };

  const primaryEnabled = configs.find((c) => c.enabled) ?? configs[0];

  return (
    <Page>
      <PageHeader
        title="Drawdown Model"
        description="Configurable static/trailing drawdown with timezone-aware daily loss reset and live What-If stress testing."
        icon={ShieldAlert}
        actions={
          <Button size="sm" onClick={openAdd} className="gap-1.5">
            <Plus className="h-4 w-4" /> Add Drawdown Config
          </Button>
        }
      />
      <PageContent className="space-y-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <MetricCard label="Configs" value={configs.length} />
          <MetricCard label="Enabled" value={configs.filter((c) => c.enabled).length} tone="positive" />
          <MetricCard label="Trailing" value={stats.trailingConfigs} />
          <MetricCard label="Static" value={stats.staticConfigs} />
          <MetricCard label="Watermarks" value={stats.totalWatermarks} />
          <MetricCard label="Avg DD %" value={`${stats.averageDrawdownPct.toFixed(1)}%`} />
        </div>

        <section className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Drawdown Configurations</h2>
              <p className="text-xs text-muted-foreground">
                Click Edit to tune drawdown percentages, watermark source, or daily reset timezone.
              </p>
            </div>
          </div>
          <DataTable
            columns={[
              {
                key: "name",
                header: "Name",
                cell: (c) => (
                  <div>
                    <p className="font-medium text-foreground">{c.name}</p>
                    <p className="text-[11px] text-muted-foreground">{c.description}</p>
                  </div>
                ),
              },
              {
                key: "type",
                header: "Type",
                cell: (c) => (
                  <Badge variant="outline" className="capitalize text-[11px]">
                    {c.drawdownType} ({c.watermarkSource})
                  </Badge>
                ),
              },
              {
                key: "max",
                header: "Max DD %",
                cell: (c) => <span className="font-mono text-xs font-semibold">{c.maxDrawdownPct}%</span>,
              },
              {
                key: "daily",
                header: "Daily %",
                cell: (c) => <span className="font-mono text-xs font-semibold">{c.dailyDrawdownPct}%</span>,
              },
              {
                key: "reset",
                header: "Daily Reset",
                cell: (c) => (
                  <span className="font-mono text-xs">
                    {c.resetTime} {c.resetTimezone} ({c.resetMethod})
                  </span>
                ),
              },
              {
                key: "enabled",
                header: "Active",
                cell: (c) => (
                  <Switch
                    checked={c.enabled}
                    aria-label={`Toggle ${c.name}`}
                    onCheckedChange={() => toggleEnabled(c)}
                  />
                ),
              },
              {
                key: "actions",
                header: "",
                cell: (c) => (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={() => openEdit(c)}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                ),
              },
            ]}
            data={configs}
            rowKey={(c) => c.id}
            pageSize={8}
          />
        </section>

        {/* Interactive What-If Drawdown Stress-Tester */}
        <DrawdownStressTester
          initialStartingBalance={100_000}
          initialDailyLossPct={primaryEnabled?.dailyDrawdownPct ?? 5}
          initialMaxDrawdownPct={primaryEnabled?.maxDrawdownPct ?? 10}
          initialProfitTargetPct={10}
        />
      </PageContent>

      {/* Add / Edit Drawdown Config Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit Drawdown Configuration" : "Add Drawdown Configuration"}
            </DialogTitle>
            <DialogDescription>
              Define static or trailing drawdown limits, watermark basis, and timezone-aware daily
              loss reset schedule.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="dd-name" className="text-xs font-semibold">
                Configuration Name
              </Label>
              <Input
                id="dd-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Intraday Equity Trailing (Pro)"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dd-desc" className="text-xs font-semibold">
                Description
              </Label>
              <Textarea
                id="dd-desc"
                rows={2}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Explain watermark behavior and reset cutoffs for operators."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Drawdown Type</Label>
                <Select
                  value={form.drawdownType}
                  onValueChange={(v) => setForm((f) => ({ ...f, drawdownType: v as DrawdownType }))}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="static">Static Balance</SelectItem>
                    <SelectItem value="trailing">Trailing Watermark</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Watermark Source</Label>
                <Select
                  value={form.watermarkSource}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, watermarkSource: v as "equity" | "balance" }))
                  }
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="balance">Balance (EOD / Closed)</SelectItem>
                    <SelectItem value="equity">Equity (Intraday Floating)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dd-max" className="text-xs font-semibold">
                  Max Drawdown (%)
                </Label>
                <Input
                  id="dd-max"
                  type="number"
                  min={1}
                  max={50}
                  value={form.maxDrawdownPct}
                  onChange={(e) => setForm((f) => ({ ...f, maxDrawdownPct: Number(e.target.value) }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dd-daily" className="text-xs font-semibold">
                  Daily Loss Limit (%)
                </Label>
                <Input
                  id="dd-daily"
                  type="number"
                  min={1}
                  max={25}
                  value={form.dailyDrawdownPct}
                  onChange={(e) => setForm((f) => ({ ...f, dailyDrawdownPct: Number(e.target.value) }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dd-time" className="text-xs font-semibold">
                  Reset Time (24h)
                </Label>
                <Input
                  id="dd-time"
                  value={form.resetTime}
                  onChange={(e) => setForm((f) => ({ ...f, resetTime: e.target.value }))}
                  placeholder="00:00"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Reset Timezone</Label>
                <Select
                  value={form.resetTimezone}
                  onValueChange={(v) => setForm((f) => ({ ...f, resetTimezone: v }))}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UTC">UTC</SelectItem>
                    <SelectItem value="America/New_York">America/New_York</SelectItem>
                    <SelectItem value="Europe/London">Europe/London</SelectItem>
                    <SelectItem value="Europe/Cyprus">Europe/Cyprus (Server)</SelectItem>
                    <SelectItem value="Asia/Dubai">Asia/Dubai</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Reset Method</Label>
                <Select
                  value={form.resetMethod}
                  onValueChange={(v) => setForm((f) => ({ ...f, resetMethod: v as ResetMethod }))}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="utc">UTC Midnight</SelectItem>
                    <SelectItem value="broker">Broker Server</SelectItem>
                    <SelectItem value="local">Tenant Local</SelectItem>
                    <SelectItem value="custom">Custom Window</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <label className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2 text-xs font-medium">
              Enable immediately for active programs
              <Switch
                checked={form.enabled}
                onCheckedChange={(v) => setForm((f) => ({ ...f, enabled: v === true }))}
              />
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave}>
              {editingId ? "Save Changes" : "Create Config"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
