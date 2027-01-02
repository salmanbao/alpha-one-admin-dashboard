"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Download,
  FlaskConical,
  Globe2,
  Lock,
  Pencil,
  Plus,
  Search,
  Settings2,
  ShieldAlert,
  Sliders,
  Trash2,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { createFirmExposureStore } from "@/lib/exposure-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  addNewsEmbargo,
  deleteNewsEmbargo,
  readPlatformMarketCalendarBroadcasts,
  setNewsEmbargoesActive,
  updateNewsEmbargo,
  useTraderDeskStore,
  type NewsEmbargoEvent,
  type PlatformCalendarBroadcast,
} from "@/lib/platform/trader-desk-store";
import { useRiskHubOpsState } from "../risk-hub-ops-store";
import {
  AVAILABLE_CHALLENGE_TIERS,
  DEFAULT_NEWS_DESK_POLICY,
  buildNewsEmbargoCsvRows,
  evaluateNewsEmbargoSchedule,
  simulateTradeAgainstEmbargoes,
  validateNewsEmbargoInput,
  type NewsDeskPolicyConfig,
  type NewsWindowState,
} from "../news-embargo-logic";
import {
  appendNewsActivityLog,
  resetNewsDeskPolicy,
  updateNewsDeskPolicy,
  useNewsEmbargoOpsState,
} from "../news-embargo-ops-store";

type ArmedFilter = "all" | "armed" | "disarmed";

function formatShortTimeUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(11, 16) + "Z";
}

function windowStateBadge(state: NewsWindowState): {
  label: string;
  tone: "danger" | "warning" | "info" | "muted";
} {
  switch (state) {
    case "active_window":
      return { label: "Active Window", tone: "danger" };
    case "imminent":
      return { label: "Imminent (<=6h)", tone: "warning" };
    case "elapsed":
      return { label: "Elapsed", tone: "muted" };
    case "upcoming":
    default:
      return { label: "Upcoming", tone: "info" };
  }
}

function verdictBadge(
  verdict: "compliant" | "exempt" | "auto_deduct" | "hard_breach",
): { label: string; tone: "success" | "info" | "warning" | "danger" } {
  switch (verdict) {
    case "hard_breach":
      return { label: "Hard Breach", tone: "danger" };
    case "auto_deduct":
      return { label: "Auto-Deduct Profit", tone: "warning" };
    case "exempt":
      return { label: "Exempt", tone: "info" };
    case "compliant":
    default:
      return { label: "Compliant", tone: "success" };
  }
}

export function NewsEmbargoControlPage() {
  const { user, tenant, navigate } = usePlatform();
  const store = useTraderDeskStore();
  const ops = useNewsEmbargoOpsState();
  const riskHubOps = useRiskHubOpsState();

  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";
  const globalNewsLockActive = riskHubOps.emergency.newsEmbargoLock;

  const [broadcasts, setBroadcasts] = useState<PlatformCalendarBroadcast[]>([]);
  useEffect(() => {
    setBroadcasts(readPlatformMarketCalendarBroadcasts());
  }, []);

  const exposure = useMemo(
    () => createFirmExposureStore({ includeSimulatedAccounts: true }),
    [tenant.id],
  );

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [currencyFilter, setCurrencyFilter] = useState("all");
  const [enforcementFilter, setEnforcementFilter] = useState("all");
  const [armedFilter, setArmedFilter] = useState<ArmedFilter>("all");

  // Dry-Run Simulator State
  const [simSymbol, setSimSymbol] = useState("XAUUSD");
  const [simFillUtc, setSimFillUtc] = useState("2026-12-18T13:30:45Z");
  const [simTier, setSimTier] = useState("2-Step Funded");
  const [simPosAgeMin, setSimPosAgeMin] = useState("1");
  const [simIsEval, setSimIsEval] = useState(false);
  const [simHasAddon, setSimHasAddon] = useState(false);

  // Create/Edit Dialog State
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftCurrency, setDraftCurrency] = useState("USD");
  const [draftImpact, setDraftImpact] = useState<"high" | "medium">("high");
  const [draftUtc, setDraftUtc] = useState("2026-12-22T13:30:00Z");
  const [draftWindow, setDraftWindow] = useState<"2" | "5">("2");
  const [draftEnforcement, setDraftEnforcement] = useState<"auto_deduct" | "hard_breach">("auto_deduct");
  const [draftLevEnabled, setDraftLevEnabled] = useState(true);
  const [draftLevRatio, setDraftLevRatio] = useState("1:30");
  const [draftTiers, setDraftTiers] = useState<string[]>(["2-Step Funded", "Instant Funding"]);
  const [editorError, setEditorError] = useState<string | null>(null);

  // Delete & Policy Dialogs
  const [deleteTarget, setDeleteTarget] = useState<NewsEmbargoEvent | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<NewsDeskPolicyConfig>(ops.policy);

  const enrichedAll = useMemo(
    () => evaluateNewsEmbargoSchedule(store.newsEmbargoes, ops.policy, exposure),
    [store.newsEmbargoes, ops.policy, exposure],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedAll.filter((ev) => {
      if (currencyFilter !== "all" && ev.currency !== currencyFilter) return false;
      if (enforcementFilter !== "all" && ev.enforcement !== enforcementFilter) return false;
      if (armedFilter === "armed" && !ev.active) return false;
      if (armedFilter === "disarmed" && ev.active) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.currency.toLowerCase().includes(q) ||
        ev.affectedTiers.some((t) => t.toLowerCase().includes(q)) ||
        ev.affectedSymbols.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [enrichedAll, searchQuery, currencyFilter, enforcementFilter, armedFilter]);

  const filteredIds = useMemo(() => filtered.map((e) => e.id), [filtered]);
  const selection = useRowSelection("news-embargo-control", filteredIds);
  const allVisibleSelected = selection.isAllSelected(filteredIds);

  const simResult = useMemo(
    () =>
      simulateTradeAgainstEmbargoes(
        {
          symbol: simSymbol,
          fillUtc: simFillUtc,
          tier: simTier,
          hasNewsAddon: simHasAddon,
          isEvaluationPhase: simIsEval,
          positionAgeMinutes: Number(simPosAgeMin) || 0,
        },
        store.newsEmbargoes,
        ops.policy,
        globalNewsLockActive,
      ),
    [simSymbol, simFillUtc, simTier, simHasAddon, simIsEval, simPosAgeMin, store.newsEmbargoes, ops.policy, globalNewsLockActive],
  );

  const activeCount = enrichedAll.filter((e) => e.active).length;
  const imminentCount = enrichedAll.filter(
    (e) => e.active && (e.windowState === "imminent" || e.windowState === "active_window"),
  ).length;
  const leverageDropCount = enrichedAll.filter(
    (e) => e.active && e.preNewsLeverageDrop,
  ).length;
  const hardBreachCount = enrichedAll.filter(
    (e) => e.active && e.enforcement === "hard_breach",
  ).length;
  const overlapCount = enrichedAll.filter(
    (e) => e.active && e.overlappingEventIds.length > 0,
  ).length;
  const totalExposedNotional = enrichedAll
    .filter((e) => e.active && e.windowState !== "elapsed")
    .reduce((sum, e) => sum + e.exposedGrossNotionalUsd, 0);

  const uniqueCurrencies = useMemo(
    () => [...new Set(enrichedAll.map((e) => e.currency))].sort(),
    [enrichedAll],
  );

  const openCreateDialog = () => {
    setEditingId(null);
    setDraftTitle("");
    setDraftCurrency("USD");
    setDraftImpact("high");
    setDraftUtc("2026-12-22T13:30:00Z");
    setDraftWindow("2");
    setDraftEnforcement("auto_deduct");
    setDraftLevEnabled(true);
    setDraftLevRatio("1:30");
    setDraftTiers(["2-Step Funded", "Instant Funding"]);
    setEditorError(null);
    setEditorOpen(true);
  };

  const openEditDialog = (ev: NewsEmbargoEvent) => {
    setEditingId(ev.id);
    setDraftTitle(ev.title);
    setDraftCurrency(ev.currency);
    setDraftImpact(ev.impact);
    setDraftUtc(ev.scheduledUtc);
    setDraftWindow(ev.windowMinutes === 5 ? "5" : "2");
    setDraftEnforcement(ev.enforcement);
    setDraftLevEnabled(ev.preNewsLeverageDrop);
    setDraftLevRatio(ev.reducedLeverage);
    setDraftTiers([...ev.affectedTiers]);
    setEditorError(null);
    setEditorOpen(true);
  };

  const toggleDraftTier = (tier: string) => {
    setDraftTiers((prev) =>
      prev.includes(tier) ? prev.filter((t) => t !== tier) : [...prev, tier],
    );
  };

  const handleSaveEmbargo = () => {
    if (!canConfigure) return;
    const err = validateNewsEmbargoInput({
      title: draftTitle,
      scheduledUtc: draftUtc,
      affectedTiers: draftTiers,
    });
    if (err) {
      setEditorError(err);
      return;
    }

    const payload: Omit<NewsEmbargoEvent, "id"> = {
      title: draftTitle.trim(),
      currency: draftCurrency,
      impact: draftImpact,
      scheduledUtc: new Date(Date.parse(draftUtc)).toISOString(),
      windowMinutes: draftWindow === "5" ? 5 : 2,
      enforcement: draftEnforcement,
      affectedTiers: draftTiers,
      preNewsLeverageDrop: draftLevEnabled,
      reducedLeverage: draftLevRatio,
      active: true,
    };

    if (editingId) {
      updateNewsEmbargo(editingId, payload);
      appendNewsActivityLog(
        "event_updated",
        `Edited ${payload.title} (${payload.currency}) ±${payload.windowMinutes}m ${payload.enforcement}`,
        actorLabel,
      );
      toast({
        title: "Embargo Updated",
        description: `${payload.title} (${payload.currency}) updated.`,
      });
    } else {
      addNewsEmbargo(payload);
      appendNewsActivityLog(
        "event_scheduled",
        `Scheduled ${payload.title} (${payload.currency}) ±${payload.windowMinutes}m ${payload.enforcement}`,
        actorLabel,
      );
      toast({
        title: "News Embargo Scheduled",
        description: `${payload.title} (${payload.currency}) armed.`,
      });
    }
    setEditorOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!canConfigure || !deleteTarget) return;
    deleteNewsEmbargo(deleteTarget.id, actorLabel);
    appendNewsActivityLog(
      "event_deleted",
      `Deleted ${deleteTarget.title} (${deleteTarget.id})`,
      actorLabel,
    );
    toast({
      title: "Embargo Removed",
      description: `${deleteTarget.title} removed from schedule.`,
    });
    setDeleteTarget(null);
  };

  const handleImportBroadcast = (b: PlatformCalendarBroadcast) => {
    if (!canConfigure) return;
    addNewsEmbargo({
      title: b.title,
      currency: b.currency,
      impact: "high",
      scheduledUtc: b.scheduledUtc,
      windowMinutes: 5,
      enforcement: "auto_deduct",
      affectedTiers: ["All Funded Tiers"],
      preNewsLeverageDrop: true,
      reducedLeverage: "1:30",
      active: true,
    });
    appendNewsActivityLog(
      "broadcast_imported",
      `Imported platform broadcast: ${b.title} (${b.currency})`,
      actorLabel,
    );
    toast({
      title: "Platform Broadcast Imported",
      description: `${b.title} (${b.currency}) added to your local embargo schedule.`,
    });
  };

  const handleBulkActive = (active: boolean) => {
    if (!canConfigure || selection.count === 0) return;
    const ids = [...selection.selectedIds];
    setNewsEmbargoesActive(ids, active, actorLabel);
    appendNewsActivityLog(
      active ? "bulk_armed" : "bulk_disarmed",
      `${active ? "Armed" : "Disarmed"} ${ids.length} embargo event(s)`,
      actorLabel,
    );
    toast({
      title: active ? `Armed ${ids.length} event(s)` : `Disarmed ${ids.length} event(s)`,
      description: "Embargo schedule updated.",
    });
    selection.clear();
  };

  const handleExportCsv = () => {
    const rows = buildNewsEmbargoCsvRows(filtered, ops.policy);
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`news-embargo-schedule-${tenant.slug}-${stamp}.csv`, rows);
    toast({
      title: "Schedule exported",
      description: `Downloaded ${rows.length} embargo event row(s).`,
    });
  };

  const openPolicyDialog = () => {
    setDraftPolicy({ ...ops.policy });
    setPolicyOpen(true);
  };

  const handleSavePolicy = () => {
    if (!canConfigure) return;
    updateNewsDeskPolicy(
      {
        preNewsLeverageLeadMin: Math.max(0, Number(draftPolicy.preNewsLeverageLeadMin) || 15),
        postNewsLeverageRestoreMin: Math.max(0, Number(draftPolicy.postNewsLeverageRestoreMin) || 5),
        exemptEvaluationPhases: draftPolicy.exemptEvaluationPhases,
        exemptNewsAddonHolders: draftPolicy.exemptNewsAddonHolders,
        allowExistingPositionsOlderThanMin: Math.max(
          0,
          Number(draftPolicy.allowExistingPositionsOlderThanMin) || 0,
        ),
        blockPendingOrdersInWindow: draftPolicy.blockPendingOrdersInWindow,
        autoNotifyTradersLeadMin: Math.max(0, Number(draftPolicy.autoNotifyTradersLeadMin) || 30),
      },
      actorLabel,
    );
    setPolicyOpen(false);
    toast({
      title: "Bridge policy updated",
      description: "Lead/restore windows and exemptions applied across schedule.",
    });
  };

  const handleResetPolicy = () => {
    if (!canConfigure) return;
    resetNewsDeskPolicy(actorLabel);
    setDraftPolicy({ ...DEFAULT_NEWS_DESK_POLICY });
    toast({
      title: "Policy reset",
      description: "Institutional news-desk defaults restored.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="News Embargo Calendar & Volatility Leverage Controller"
        description={`Red-folder event governance for ${tenant.branding.name} — instrument basket exposure, leverage lead/restore windows, dry-run violation simulator, and bulk controls.`}
        icon={CalendarClock}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={openPolicyDialog}
              className="h-8 gap-1.5 text-xs"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Bridge Policy
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              onClick={openCreateDialog}
              disabled={!canConfigure}
              className="h-8 gap-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Embargo Event
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => navigate("risk-hub")}
              className="h-8 gap-1 text-xs"
            >
              Risk Hub
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canConfigure ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Read-only mode: <span className="font-mono">risk.configure</span> permission is
              required to schedule, edit, arm, or delete news embargo windows or update bridge
              policy rules.
            </span>
          </div>
        ) : null}

        {globalNewsLockActive ? (
          <div className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Global News Embargo Lock Active (Risk Hub Override)
                </p>
                <p className="text-muted-foreground">
                  All Evaluation, Add-On, and aged-position exemptions are currently overridden
                  firm-wide. Set by {riskHubOps.emergency.updatedBy}.
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => navigate("risk-hub")}>
              Manage in Risk Hub
            </Button>
          </div>
        ) : null}

        {/* 4-Card Live KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Red-Folder Embargoes"
            value={activeCount}
            deltaLabel={`${enrichedAll.length} total · ${imminentCount} imminent/active`}
            tone={imminentCount > 0 ? "warning" : "positive"}
            icon={CalendarClock}
          />
          <MetricCard
            label="Exposed Book Notional"
            value={formatCurrency(totalExposedNotional, tenant.currency)}
            deltaLabel={`${leverageDropCount} event(s) with pre-news leverage drop`}
            tone="info"
            icon={Sliders}
          />
          <MetricCard
            label="Hard-Breach / Overlaps"
            value={`${hardBreachCount} / ${overlapCount}`}
            deltaLabel={overlapCount > 0 ? "Overlapping blackout windows detected" : "No window conflicts"}
            tone={hardBreachCount > 0 || overlapCount > 0 ? "warning" : "positive"}
            icon={ShieldAlert}
          />
          <MetricCard
            label="Platform Calendar Sync"
            value={broadcasts.length > 0 ? `${broadcasts.length} live` : "Synced"}
            deltaLabel={`Eval exempt: ${ops.policy.exemptEvaluationPhases ? "ON" : "OFF"} · Add-On exempt: ${ops.policy.exemptNewsAddonHolders ? "ON" : "OFF"}`}
            tone="positive"
            icon={Globe2}
          />
        </div>

        {/* Platform Super Admin Broadcasts */}
        {broadcasts.length > 0 ? (
          <Card className="border-primary/30 bg-primary/5">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Globe2 className="h-4 w-4 text-primary" />
                Platform Super Admin Market Calendar Broadcasts ({broadcasts.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Inherited global releases pushed from Platform Super Admin — import directly to enforce locally.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {broadcasts.map((b) => {
                const alreadyImported = store.newsEmbargoes.some(
                  (ev) =>
                    ev.title.toLowerCase() === b.title.toLowerCase() &&
                    ev.scheduledUtc.slice(0, 10) === b.scheduledUtc.slice(0, 10),
                );
                return (
                  <div
                    key={b.id}
                    className="flex items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="font-mono font-semibold">{b.currency}</span>
                    <span>
                      {b.title} ({b.scheduledUtc.slice(0, 10)})
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-[10px]"
                      disabled={!canConfigure || alreadyImported}
                      onClick={() => handleImportBroadcast(b)}
                    >
                      {alreadyImported ? "Imported" : "Import to Schedule"}
                    </Button>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}

        {/* 2-Column Governance Strip */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Dry-Run Trade Violation Simulator */}
          <Card className="lg:col-span-7">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <FlaskConical className="h-4 w-4 text-primary" />
                    Dry-Run Trade Violation Simulator
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Test any hypothetical execution against armed windows and global exemptions.
                  </CardDescription>
                </div>
                <StatusBadge tone={verdictBadge(simResult.verdict).tone}>
                  {verdictBadge(simResult.verdict).label}
                </StatusBadge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="sim-sym" className="text-[11px]">Symbol</Label>
                  <Input
                    id="sim-sym"
                    value={simSymbol}
                    onChange={(e) => setSimSymbol(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="sim-utc" className="text-[11px]">Fill Timestamp (UTC)</Label>
                  <Input
                    id="sim-utc"
                    value={simFillUtc}
                    onChange={(e) => setSimFillUtc(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sim-age" className="text-[11px]">Pos. Age (min)</Label>
                  <Input
                    id="sim-age"
                    type="number"
                    min="0"
                    value={simPosAgeMin}
                    onChange={(e) => setSimPosAgeMin(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div className="w-44 space-y-1">
                  <Label className="text-[11px]">Account Tier</Label>
                  <Select value={simTier} onValueChange={setSimTier}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AVAILABLE_CHALLENGE_TIERS.map((tier) => (
                        <SelectItem key={tier} value={tier}>
                          {tier}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <label className="mt-4 flex items-center gap-2 text-xs">
                  <Switch checked={simIsEval} onCheckedChange={setSimIsEval} />
                  <span>Evaluation Phase</span>
                </label>
                <label className="mt-4 flex items-center gap-2 text-xs">
                  <Switch checked={simHasAddon} onCheckedChange={setSimHasAddon} />
                  <span>News Add-On</span>
                </label>
              </div>
              <div className="rounded-md border bg-muted/30 p-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="font-medium text-foreground">{simResult.reason}</span>
                  {simResult.deltaSeconds !== null ? (
                    <Badge variant="outline" className="font-mono text-[10px]">
                      Δ {simResult.deltaSeconds}s
                    </Badge>
                  ) : null}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Active Bridge Policy Summary */}
          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
              <div>
                <CardTitle className="text-sm">Global Bridge News Policy</CardTitle>
                <CardDescription className="text-xs">
                  Default timing, exemptions, and order-entry guardrails.
                </CardDescription>
              </div>
              <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={openPolicyDialog}>
                Edit
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md border bg-muted/20 p-2">
                  <span className="block text-[10.5px] text-muted-foreground">Leverage Lead / Restore</span>
                  <span className="font-mono font-semibold">
                    -{ops.policy.preNewsLeverageLeadMin}m / +{ops.policy.postNewsLeverageRestoreMin}m
                  </span>
                </div>
                <div className="rounded-md border bg-muted/20 p-2">
                  <span className="block text-[10.5px] text-muted-foreground">Aged-Position Exemption</span>
                  <span className="font-mono font-semibold">
                    &gt;= {ops.policy.allowExistingPositionsOlderThanMin}m prior
                  </span>
                </div>
                <div className="rounded-md border bg-muted/20 p-2">
                  <span className="block text-[10.5px] text-muted-foreground">Block Pending Orders</span>
                  <span className="font-semibold">
                    {ops.policy.blockPendingOrdersInWindow ? "Enabled" : "Disabled"}
                  </span>
                </div>
                <div className="rounded-md border bg-muted/20 p-2">
                  <span className="block text-[10.5px] text-muted-foreground">Trader Alert Lead</span>
                  <span className="font-mono font-semibold">
                    T-{ops.policy.autoNotifyTradersLeadMin}m
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 border-t pt-2.5 text-[11px]">
                <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("pre-payout-audit")}>
                  Pre-Payout Audit <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("execution-forensics")}>
                  Forensics <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("near-breach-radar")}>
                  Near-Breach <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("pre-trade-restrictions")}>
                  Pre-Trade Rules <ArrowUpRight className="h-3 w-3" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Red-Folder Schedule Card */}
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <CardTitle className="text-base">Red-Folder Economic Embargo Schedule</CardTitle>
                <CardDescription className="text-xs">
                  Manage affected instrument baskets, blackout windows, enforcement severity, and leverage step-downs.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48">
                  <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search release, symbol…"
                    className="h-8 ps-8 text-xs"
                    aria-label="Search news embargoes"
                  />
                </div>
                <Select value={currencyFilter} onValueChange={setCurrencyFilter}>
                  <SelectTrigger className="h-8 w-28 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All CCY</SelectItem>
                    {uniqueCurrencies.map((ccy) => (
                      <SelectItem key={ccy} value={ccy}>{ccy}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={enforcementFilter} onValueChange={setEnforcementFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Modes</SelectItem>
                    <SelectItem value="auto_deduct">Auto-Deduct</SelectItem>
                    <SelectItem value="hard_breach">Hard Breach</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={armedFilter} onValueChange={(v) => setArmedFilter(v as ArmedFilter)}>
                  <SelectTrigger className="h-8 w-28 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="armed">Armed</SelectItem>
                    <SelectItem value="disarmed">Disarmed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {selection.count > 0 ? (
              <BulkActionsBar
                count={selection.count}
                total={filtered.length}
                onClear={selection.clear}
              >
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canConfigure}
                  onClick={() => handleBulkActive(true)}
                  className="h-7 text-xs"
                >
                  Arm Selected
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!canConfigure}
                  onClick={() => handleBulkActive(false)}
                  className="h-7 text-xs"
                >
                  Disarm Selected
                </Button>
              </BulkActionsBar>
            ) : null}
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-2.5">
                      <Checkbox
                        checked={allVisibleSelected}
                        onCheckedChange={() => selection.toggleAll(filteredIds)}
                        aria-label="Select all visible embargoes"
                      />
                    </th>
                    <th className="px-3 py-2.5">Release, Window &amp; Basket</th>
                    <th className="px-3 py-2.5 text-end">Book Exposure</th>
                    <th className="px-3 py-2.5">Window</th>
                    <th className="px-3 py-2.5">Enforcement</th>
                    <th className="px-3 py-2.5">Leverage Drop</th>
                    <th className="px-3 py-2.5 text-end">Armed / Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No news embargo events match your filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((ev) => {
                      const stateMeta = windowStateBadge(ev.windowState);
                      return (
                        <tr key={ev.id} className="hover:bg-muted/20">
                          <td className="px-3 py-3">
                            <Checkbox
                              checked={selection.isSelected(ev.id)}
                              onCheckedChange={() => selection.toggle(ev.id)}
                              aria-label={`Select ${ev.title}`}
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className="border-rose-500/40 font-mono text-[10px] text-rose-700 dark:text-rose-400"
                              >
                                {ev.currency}
                              </Badge>
                              <span className="font-semibold text-foreground">{ev.title}</span>
                              <StatusBadge tone={stateMeta.tone}>{stateMeta.label}</StatusBadge>
                              {ev.overlappingEventIds.length > 0 ? (
                                <StatusBadge tone="warning">
                                  Overlap ({ev.overlappingEventIds.length})
                                </StatusBadge>
                              ) : null}
                            </div>
                            <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                              {ev.scheduledUtc.slice(0, 10)} · Blackout{" "}
                              {formatShortTimeUtc(ev.windowStartUtc)}–{formatShortTimeUtc(ev.windowEndUtc)} · Tiers:{" "}
                              {ev.affectedTiers.join(", ")}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {ev.affectedSymbols.map((sym) => (
                                <Badge key={sym} variant="secondary" className="px-1.5 py-0 font-mono text-[9.5px]">
                                  {sym}
                                </Badge>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-end font-mono tabular-nums">
                            <div className="font-semibold">
                              {formatCurrency(ev.exposedGrossNotionalUsd, tenant.currency)}
                            </div>
                            <div className="text-[10.5px] text-muted-foreground">
                              {ev.exposedPositionCount} open pos
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-1">
                              <Button
                                size="sm"
                                disabled={!canConfigure}
                                variant={ev.windowMinutes === 2 ? "default" : "outline"}
                                className="h-7 px-2 font-mono text-[11px]"
                                onClick={() => updateNewsEmbargo(ev.id, { windowMinutes: 2 })}
                              >
                                ±2m
                              </Button>
                              <Button
                                size="sm"
                                disabled={!canConfigure}
                                variant={ev.windowMinutes === 5 ? "default" : "outline"}
                                className="h-7 px-2 font-mono text-[11px]"
                                onClick={() => updateNewsEmbargo(ev.id, { windowMinutes: 5 })}
                              >
                                ±5m
                              </Button>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <Select
                              value={ev.enforcement}
                              disabled={!canConfigure}
                              onValueChange={(v) => {
                                updateNewsEmbargo(ev.id, {
                                  enforcement: v as "auto_deduct" | "hard_breach",
                                });
                                toast({
                                  title: `Enforcement Updated · ${ev.title}`,
                                  description: `Set to ${v === "hard_breach" ? "Hard Breach" : "Auto-Deduct Profit"}.`,
                                });
                              }}
                            >
                              <SelectTrigger className="h-8 w-36 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="auto_deduct">Auto-Deduct Profit</SelectItem>
                                <SelectItem value="hard_breach">Hard Breach</SelectItem>
                              </SelectContent>
                            </Select>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <Switch
                                checked={ev.preNewsLeverageDrop}
                                disabled={!canConfigure}
                                onCheckedChange={(checked) =>
                                  updateNewsEmbargo(ev.id, { preNewsLeverageDrop: checked })
                                }
                              />
                              <div className="font-mono text-[10.5px] text-muted-foreground">
                                <div>
                                  {ev.preNewsLeverageDrop ? `1:100 -> ${ev.reducedLeverage}` : "Disabled"}
                                </div>
                                {ev.leverageStartUtc && ev.leverageEndUtc ? (
                                  <div>
                                    {formatShortTimeUtc(ev.leverageStartUtc)}–{formatShortTimeUtc(ev.leverageEndUtc)}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-end">
                            <div className="flex items-center justify-end gap-1.5">
                              <Switch
                                checked={ev.active}
                                disabled={!canConfigure}
                                onCheckedChange={(checked) => {
                                  updateNewsEmbargo(ev.id, { active: checked });
                                  toast({
                                    title: checked ? "Embargo Armed" : "Embargo Disarmed",
                                    description: `${ev.title} (${ev.currency})`,
                                  });
                                }}
                              />
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={!canConfigure}
                                className="h-7 w-7 p-0"
                                aria-label={`Edit ${ev.title}`}
                                onClick={() => openEditDialog(ev)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={!canConfigure}
                                className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                                aria-label={`Delete ${ev.title}`}
                                onClick={() => setDeleteTarget(ev)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {ops.activityLog.length > 0 ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Recent News Governance Activity</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y text-xs">
                {ops.activityLog.slice(0, 8).map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-0.5 px-4 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <Badge variant="outline" className="me-1.5 px-1.5 py-0 font-mono text-[10px]">
                        {item.action}
                      </Badge>
                      <span>{item.detail}</span>
                    </div>
                    <span className="font-mono text-[10.5px] text-muted-foreground">
                      {item.actor} · {new Date(item.atIso).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}
      </PageContent>

      {/* Create / Edit Embargo Dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit News Embargo Event" : "Schedule Red-Folder News Embargo"}
            </DialogTitle>
            <DialogDescription>
              Define blackout window, enforcement mode, affected tiers, and pre-news leverage drop.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label htmlFor="news-title" className="text-xs">Economic Release Title</Label>
              <Input
                id="news-title"
                placeholder="e.g., US Core PCE Price Index"
                value={draftTitle}
                onChange={(e) => {
                  setDraftTitle(e.target.value);
                  if (editorError) setEditorError(null);
                }}
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Currency</Label>
                <Select value={draftCurrency} onValueChange={setDraftCurrency}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["USD", "EUR", "GBP", "JPY", "XAU", "CAD", "AUD", "CHF"].map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Impact</Label>
                <Select
                  value={draftImpact}
                  onValueChange={(v) => setDraftImpact(v as "high" | "medium")}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High (Red Folder)</SelectItem>
                    <SelectItem value="medium">Medium (Orange)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Window</Label>
                <Select value={draftWindow} onValueChange={(v) => setDraftWindow(v as "2" | "5")}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2">±2 Minutes</SelectItem>
                    <SelectItem value="5">±5 Minutes</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="news-utc" className="text-xs">Release Timestamp (ISO UTC)</Label>
                <Input
                  id="news-utc"
                  value={draftUtc}
                  onChange={(e) => {
                    setDraftUtc(e.target.value);
                    if (editorError) setEditorError(null);
                  }}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Enforcement</Label>
                <Select
                  value={draftEnforcement}
                  onValueChange={(v) => setDraftEnforcement(v as "auto_deduct" | "hard_breach")}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto_deduct">Auto-Deduct Profit</SelectItem>
                    <SelectItem value="hard_breach">Hard Breach</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border bg-muted/20 p-2.5">
              <label className="flex items-center gap-2 text-xs">
                <Switch checked={draftLevEnabled} onCheckedChange={setDraftLevEnabled} />
                <span>Enable Pre-News Leverage Drop</span>
              </label>
              <Select
                value={draftLevRatio}
                onValueChange={setDraftLevRatio}
                disabled={!draftLevEnabled}
              >
                <SelectTrigger className="h-8 w-24 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1:10">1:10</SelectItem>
                  <SelectItem value="1:20">1:20</SelectItem>
                  <SelectItem value="1:30">1:30</SelectItem>
                  <SelectItem value="1:50">1:50</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Affected Challenge Tiers</Label>
              <div className="flex flex-wrap gap-1.5">
                {AVAILABLE_CHALLENGE_TIERS.map((tier) => {
                  const active = draftTiers.includes(tier);
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => toggleDraftTier(tier)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tier}
                    </button>
                  );
                })}
              </div>
            </div>
            {editorError ? (
              <p className="text-xs text-destructive">{editorError}</p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditorOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveEmbargo} disabled={!canConfigure}>
              {editingId ? "Save Changes" : "Schedule Embargo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete News Embargo Event</DialogTitle>
            <DialogDescription>
              Remove{" "}
              <span className="font-semibold text-foreground">{deleteTarget?.title}</span> (
              {deleteTarget?.currency}) from the embargo schedule?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete}>
              Delete Event
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bridge Policy Dialog */}
      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Global News-Desk Bridge Policy</DialogTitle>
            <DialogDescription>
              Configure leverage step-down timing, exemptions, and order-entry rules across all
              embargo windows.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="np-lead" className="text-xs">Leverage Lead (min before)</Label>
                <Input
                  id="np-lead"
                  type="number"
                  value={draftPolicy.preNewsLeverageLeadMin}
                  onChange={(e) => setDraftPolicy({ ...draftPolicy, preNewsLeverageLeadMin: Number(e.target.value) })}
                  disabled={!canConfigure}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="np-rest" className="text-xs">Leverage Restore (min after)</Label>
                <Input
                  id="np-rest"
                  type="number"
                  value={draftPolicy.postNewsLeverageRestoreMin}
                  onChange={(e) => setDraftPolicy({ ...draftPolicy, postNewsLeverageRestoreMin: Number(e.target.value) })}
                  disabled={!canConfigure}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="np-age" className="text-xs">Existing Position Exemption (min)</Label>
                <Input
                  id="np-age"
                  type="number"
                  value={draftPolicy.allowExistingPositionsOlderThanMin}
                  onChange={(e) =>
                    setDraftPolicy({
                      ...draftPolicy,
                      allowExistingPositionsOlderThanMin: Number(e.target.value),
                    })
                  }
                  disabled={!canConfigure}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="np-notify" className="text-xs">Trader Notify Lead (min)</Label>
                <Input
                  id="np-notify"
                  type="number"
                  value={draftPolicy.autoNotifyTradersLeadMin}
                  onChange={(e) =>
                    setDraftPolicy({
                      ...draftPolicy,
                      autoNotifyTradersLeadMin: Number(e.target.value),
                    })
                  }
                  disabled={!canConfigure}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
              <div className="flex items-center justify-between text-xs">
                <div>
                  <p className="font-medium">Exempt Evaluation Phases</p>
                  <p className="text-[11px] text-muted-foreground">Allow news trading during Phase 1 &amp; Phase 2 evaluations.</p>
                </div>
                <Switch
                  checked={draftPolicy.exemptEvaluationPhases}
                  disabled={!canConfigure}
                  onCheckedChange={(v) => setDraftPolicy({ ...draftPolicy, exemptEvaluationPhases: v })}
                />
              </div>
              <div className="flex items-center justify-between border-t pt-2.5 text-xs">
                <div>
                  <p className="font-medium">Exempt News Add-On Holders</p>
                  <p className="text-[11px] text-muted-foreground">Bypass blackout deductions for accounts with paid news add-on.</p>
                </div>
                <Switch
                  checked={draftPolicy.exemptNewsAddonHolders}
                  disabled={!canConfigure}
                  onCheckedChange={(v) => setDraftPolicy({ ...draftPolicy, exemptNewsAddonHolders: v })}
                />
              </div>
              <div className="flex items-center justify-between border-t pt-2.5 text-xs">
                <div>
                  <p className="font-medium">Block Pending Orders in Window</p>
                  <p className="text-[11px] text-muted-foreground">Reject limit/stop placements inside active blackout windows.</p>
                </div>
                <Switch
                  checked={draftPolicy.blockPendingOrdersInWindow}
                  disabled={!canConfigure}
                  onCheckedChange={(v) => setDraftPolicy({ ...draftPolicy, blockPendingOrdersInWindow: v })}
                />
              </div>
            </div>
          </div>
          <DialogFooter className="flex flex-wrap justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={handleResetPolicy} disabled={!canConfigure}>
              Reset to Defaults
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setPolicyOpen(false)}>
                Close
              </Button>
              <Button onClick={handleSavePolicy} disabled={!canConfigure}>
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
