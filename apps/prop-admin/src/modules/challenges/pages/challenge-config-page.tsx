"use client";

import * as React from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  FlaskConical,
  GitBranch,
  History,
  Layers,
  Lock,
  RotateCcw,
  Save,
  Settings2,
  Shield,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import {
  CONFIG_PRESET_PROFILES,
  DRY_RUN_SCENARIOS,
  buildConfigExportJson,
  computeConfigRiskPosture,
  diffChallengeGlobalConfigs,
  runCalibratedCohortSimulation,
  runConfigDryRun,
  validateChallengeGlobalConfig,
  type ChallengeGlobalConfig,
  type CohortSimInput,
  type ConfigCurrency,
  type CopyTradingPolicy,
  type DailyLossBasis,
  type DryRunScenarioId,
  type HardBreachAction,
  type KycGateStage,
  type ResetTimezone,
  type SimDrawdownModel,
} from "@/modules/challenges/challenge-config-logic";
import {
  rollbackChallengeGlobalConfig,
  saveChallengeGlobalConfig,
  useChallengeConfigState,
} from "@/modules/challenges/challenge-config-store";

export function ChallengeConfigPage() {
  const { navigate, user } = usePlatform();
  const canUpdate = hasPermission(user, "challenge.update");
  const actor = user?.name || "Admin";

  const store = useChallengeConfigState();
  const [draft, setDraft] = React.useState<ChallengeGlobalConfig>(() => ({ ...store.activeConfig }));
  const [saveDialogOpen, setSaveDialogOpen] = React.useState(false);
  const [saveReason, setSaveReason] = React.useState("");
  const [dryRunOpen, setDryRunOpen] = React.useState(false);
  const [dryRunScenario, setDryRunScenario] = React.useState<DryRunScenarioId>("soft_warning");
  const [dryRunSize, setDryRunSize] = React.useState<number>(100000);
  const [simOpen, setSimOpen] = React.useState(false);
  const [simInput, setSimInput] = React.useState<CohortSimInput>({
    profitTargetPct: 8,
    dailyDrawdownPct: 5,
    maxDrawdownPct: 10,
    timeLimitDays: 30,
    cohortSize: 250,
    drawdownModel: "static",
    entryFeeUsd: 549,
    fundedPayoutRatePct: 38,
    avgFundedPayoutUsd: 3200,
    affiliateDragPct: 12,
    pspDragPct: 3.5,
  });

  // Sync draft when store activeConfig changes from rollback / save
  const activeJson = JSON.stringify(store.activeConfig);
  React.useEffect(() => {
    setDraft(JSON.parse(activeJson) as ChallengeGlobalConfig);
  }, [activeJson]);

  const diffs = React.useMemo(
    () => diffChallengeGlobalConfigs(store.activeConfig, draft),
    [store.activeConfig, draft],
  );
  const errors = React.useMemo(() => validateChallengeGlobalConfig(draft), [draft]);
  const posture = React.useMemo(() => computeConfigRiskPosture(draft), [draft]);
  const highImpactDiffs = diffs.filter((d) => d.riskImpact === "high").length;

  const currentVersion = store.versions[0]?.versionNumber ?? 1;

  const dryRunResult = React.useMemo(
    () => runConfigDryRun(draft, dryRunScenario, dryRunSize),
    [draft, dryRunScenario, dryRunSize],
  );

  const simOutput = React.useMemo(() => runCalibratedCohortSimulation(simInput), [simInput]);
  const maxBucket = Math.max(1, ...simOutput.distribution.map((b) => b.count));

  const patch = <K extends keyof ChallengeGlobalConfig>(
    key: K,
    value: ChallengeGlobalConfig[K],
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleLoadPreset = (presetId: string) => {
    const preset = CONFIG_PRESET_PROFILES.find((p) => p.id === presetId);
    if (!preset) return;
    setDraft({ ...preset.config });
    toast({
      title: `Loaded "${preset.label}" profile`,
      description: "Review the highlighted changes before saving to production.",
    });
  };

  const handleDiscard = () => {
    setDraft({ ...store.activeConfig });
    toast({ title: "Discarded unsaved edits" });
  };

  const handleConfirmSave = () => {
    if (!canUpdate) return;
    if (errors.length > 0) {
      toast({
        title: "Invalid configuration",
        description: errors[0],
        variant: "destructive",
      });
      return;
    }
    const saved = saveChallengeGlobalConfig(draft, saveReason, actor);
    setSaveDialogOpen(false);
    setSaveReason("");
    toast({
      title: `Saved configuration v${saved.versionNumber}`,
      description: `${saved.changeCount} field change(s) applied and recorded in audit trail.`,
    });
  };

  const handleRollback = (versionId: string, versionNumber: number) => {
    if (!canUpdate) return;
    const saved = rollbackChallengeGlobalConfig(
      versionId,
      `Manual rollback to v${versionNumber} from Version History`,
      actor,
    );
    if (saved) {
      toast({
        title: `Rolled back to v${versionNumber}`,
        description: `Published as active snapshot v${saved.versionNumber}.`,
      });
    }
  };

  const handleExportJson = () => {
    const json = buildConfigExportJson(draft, currentVersion);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `challenge-global-config-v${currentVersion}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({ title: "Configuration exported", description: `Exported snapshot v${currentVersion}.` });
  };

  return (
    <Page>
      <PageHeader
        title="Challenge Configuration"
        description="Firm-wide risk guardrails, daily reset clock, pricing defaults, promotion automation, and cohort rule simulator."
        icon={Settings2}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setDryRunOpen(true)}>
              <FlaskConical className="mr-1.5 h-3.5 w-3.5" />
              Dry-Run Sandbox
            </Button>
            <Button variant="outline" size="sm" onClick={() => setSimOpen(true)}>
              <Activity className="mr-1.5 h-3.5 w-3.5" />
              Rule Simulator
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportJson}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export JSON
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("challenge-types")}>
              <Layers className="mr-1.5 h-3.5 w-3.5" />
              Manage Types
            </Button>
            <Button
              size="sm"
              disabled={!canUpdate || diffs.length === 0 || errors.length > 0}
              onClick={() => {
                setSaveReason("");
                setSaveDialogOpen(true);
              }}
            >
              <Save className="mr-1.5 h-3.5 w-3.5" />
              Save Changes{diffs.length > 0 ? ` (${diffs.length})` : ""}
            </Button>
          </>
        }
      />

      <PageContent className="space-y-6">
        {!canUpdate ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              <strong>Read-only view:</strong> Your role lacks <code>challenge.update</code> permission. You can run dry-runs and simulations, but saving changes is disabled.
            </span>
          </div>
        ) : null}

        {/* Validation Errors */}
        {errors.length > 0 ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive">
            <p className="font-semibold">Fix validation issues before saving:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Unsaved Diff Banner */}
        {diffs.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <span className="font-semibold text-foreground">
                {diffs.length} unsaved change{diffs.length === 1 ? "" : "s"} in draft
              </span>
              {highImpactDiffs > 0 ? (
                <StatusBadge tone="danger">{highImpactDiffs} high-impact</StatusBadge>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={handleDiscard}>
                Discard
              </Button>
              <Button
                size="sm"
                className="h-7 text-xs"
                disabled={!canUpdate || errors.length > 0}
                onClick={() => setSaveDialogOpen(true)}
              >
                Review Diff &amp; Save
              </Button>
            </div>
          </div>
        ) : null}

        {/* Profile Presets Bar */}
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2 p-4">
            <span className="mr-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Firm Risk Profiles
            </span>
            {CONFIG_PRESET_PROFILES.map((profile) => (
              <Button
                key={profile.id}
                type="button"
                size="sm"
                variant="outline"
                disabled={!canUpdate}
                className="h-8 text-xs"
                onClick={() => handleLoadPreset(profile.id)}
              >
                {profile.label}
                <Badge variant="secondary" className="ml-1.5 px-1.5 py-0 text-[10px]">
                  {profile.badge}
                </Badge>
              </Button>
            ))}
          </CardContent>
        </Card>

        {/* Live Posture KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Risk Posture"
            value={`${posture.label} (${posture.score}/100)`}
            deltaLabel={posture.highlights[0] ?? "Standard guardrails"}
            icon={Shield}
            tone={
              posture.label === "Conservative"
                ? "positive"
                : posture.label === "Aggressive"
                  ? "warning"
                  : "info"
            }
          />
          <MetricCard
            label="Daily Reset Clock"
            value={`${draft.dailyResetTime} ${draft.dailyResetTimezone}`}
            deltaLabel={`Basis: ${draft.dailyLossBasis.replace(/_/g, " ")} · Grace ${draft.weekendRolloverGraceMins}m`}
            icon={Clock}
            tone="default"
          />
          <MetricCard
            label="Max Trader Allocation"
            value={formatCurrency(draft.maxTotalFundedCapitalPerTraderUsd)}
            deltaLabel={`Max ${draft.maxConcurrentActiveEvalsPerTrader} concurrent active evals`}
            icon={DollarSign}
            tone="info"
          />
          <MetricCard
            label="Config Version"
            value={`v${currentVersion}`}
            deltaLabel={diffs.length > 0 ? `${diffs.length} unsaved change(s)` : "In sync with production"}
            icon={History}
            tone={diffs.length > 0 ? "warning" : "positive"}
          />
        </div>

        {/* Tabbed Control Plane */}
        <Tabs defaultValue="risk" className="space-y-4">
          <TabsList className="flex flex-wrap justify-start">
            <TabsTrigger value="risk">Risk &amp; Drawdown Engine</TabsTrigger>
            <TabsTrigger value="pricing">Pricing, Retries &amp; Extensions</TabsTrigger>
            <TabsTrigger value="promotion">Promotion &amp; Compliance</TabsTrigger>
            <TabsTrigger value="history">Version History ({store.versions.length})</TabsTrigger>
          </TabsList>

          {/* TAB 1: Risk & Drawdown Engine */}
          <TabsContent value="risk" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Daily Reset &amp; Drawdown Calculation</CardTitle>
                  <CardDescription>
                    Controls the exact server clock and equity/balance snapshot used to compute daily loss limits.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="cc-tz" className="text-xs">Reset Timezone</Label>
                      <Select
                        disabled={!canUpdate}
                        value={draft.dailyResetTimezone}
                        onValueChange={(v) => patch("dailyResetTimezone", v as ResetTimezone)}
                      >
                        <SelectTrigger id="cc-tz">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="America/New_York">America/New_York (5pm NY)</SelectItem>
                          <SelectItem value="UTC">UTC</SelectItem>
                          <SelectItem value="Europe/London">Europe/London</SelectItem>
                          <SelectItem value="EET">EET (Broker Server Midnight)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cc-time" className="text-xs">Daily Reset Time (HH:MM)</Label>
                      <Input
                        id="cc-time"
                        disabled={!canUpdate}
                        value={draft.dailyResetTime}
                        onChange={(e) => patch("dailyResetTime", e.target.value)}
                        placeholder="17:00"
                        className="font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="cc-basis" className="text-xs">Daily Loss Calculation Basis</Label>
                    <Select
                      disabled={!canUpdate}
                      value={draft.dailyLossBasis}
                      onValueChange={(v) => patch("dailyLossBasis", v as DailyLossBasis)}
                    >
                      <SelectTrigger id="cc-basis">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="higher_of_balance_or_equity">Higher of Start-of-Day Balance or Equity</SelectItem>
                        <SelectItem value="balance">Balance Only (Realized)</SelectItem>
                        <SelectItem value="equity">Floating Equity Only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="cc-grace" className="text-xs">Rollover Spread Grace (mins)</Label>
                      <Input
                        id="cc-grace"
                        type="number"
                        disabled={!canUpdate}
                        value={draft.weekendRolloverGraceMins}
                        onChange={(e) => patch("weekendRolloverGraceMins", Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cc-warn" className="text-xs">Soft Warning Threshold (%)</Label>
                      <Input
                        id="cc-warn"
                        type="number"
                        disabled={!canUpdate}
                        value={draft.softWarningThresholdPct}
                        onChange={(e) => patch("softWarningThresholdPct", Number(e.target.value) || 80)}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border px-3 py-2.5">
                    <div>
                      <p className="text-xs font-medium">Include Commissions &amp; Overnight Swaps</p>
                      <p className="text-[11px] text-muted-foreground">Deduct fees and swaps when checking daily &amp; max drawdown.</p>
                    </div>
                    <Switch
                      disabled={!canUpdate}
                      checked={draft.includeCommissionsAndSwaps}
                      onCheckedChange={(c) => patch("includeCommissionsAndSwaps", c)}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Breach Automation &amp; Anti-Abuse Limits</CardTitle>
                  <CardDescription>
                    Enforce firm-wide exposure caps, minimum hold times, news embargoes, and cluster checks.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="cc-breach-act" className="text-xs">Hard Breach Automation Action</Label>
                    <Select
                      disabled={!canUpdate}
                      value={draft.hardBreachAction}
                      onValueChange={(v) => patch("hardBreachAction", v as HardBreachAction)}
                    >
                      <SelectTrigger id="cc-breach-act">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto_flatten_and_lock">Auto-Flatten Positions &amp; Lock Account</SelectItem>
                        <SelectItem value="lock_new_orders_only">Close-Only Mode (Block New Orders)</SelectItem>
                        <SelectItem value="flag_for_risk_desk">Flag for Manual Risk Desk Review</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="cc-inact" className="text-xs">Inactivity Breach (days)</Label>
                      <Input
                        id="cc-inact"
                        type="number"
                        disabled={!canUpdate}
                        value={draft.inactivityBreachDays}
                        onChange={(e) => patch("inactivityBreachDays", Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cc-hold" className="text-xs">Min Trade Duration (sec)</Label>
                      <Input
                        id="cc-hold"
                        type="number"
                        disabled={!canUpdate}
                        value={draft.minTradeDurationSeconds}
                        onChange={(e) => patch("minTradeDurationSeconds", Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cc-evals" className="text-xs">Max Concurrent Evals</Label>
                      <Input
                        id="cc-evals"
                        type="number"
                        disabled={!canUpdate}
                        value={draft.maxConcurrentActiveEvalsPerTrader}
                        onChange={(e) => patch("maxConcurrentActiveEvalsPerTrader", Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cc-cap" className="text-xs">Max Funded Capital ($)</Label>
                      <Input
                        id="cc-cap"
                        type="number"
                        step={50000}
                        disabled={!canUpdate}
                        value={draft.maxTotalFundedCapitalPerTraderUsd}
                        onChange={(e) => patch("maxTotalFundedCapitalPerTraderUsd", Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cc-news" className="text-xs">News Embargo (± mins)</Label>
                      <Input
                        id="cc-news"
                        type="number"
                        disabled={!canUpdate}
                        value={draft.newsEmbargoDefaultMins}
                        onChange={(e) => patch("newsEmbargoDefaultMins", Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cc-ip" className="text-xs">IP Cluster Flag Threshold</Label>
                      <Input
                        id="cc-ip"
                        type="number"
                        disabled={!canUpdate}
                        value={draft.ipClusterAutoFlagThreshold}
                        onChange={(e) => patch("ipClusterAutoFlagThreshold", Number(e.target.value) || 0)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="cc-copy" className="text-xs">Copy-Trading Policy</Label>
                    <Select
                      disabled={!canUpdate}
                      value={draft.copyTradingPolicy}
                      onValueChange={(v) => patch("copyTradingPolicy", v as CopyTradingPolicy)}
                    >
                      <SelectTrigger id="cc-copy">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="own_accounts_only">Own Accounts Only</SelectItem>
                        <SelectItem value="allowed">Allowed (Third-Party &amp; Signals)</SelectItem>
                        <SelectItem value="prohibited">Strictly Prohibited</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 2: Pricing, Retries & Extensions */}
          <TabsContent value="pricing" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pricing Defaults, Resets &amp; Time Extensions</CardTitle>
                <CardDescription>
                  Baseline commercial defaults inherited by new challenge programs unless overridden in the wizard.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="cc-cur" className="text-xs">Default Currency</Label>
                    <Select
                      disabled={!canUpdate}
                      value={draft.defaultCurrency}
                      onValueChange={(v) => patch("defaultCurrency", v as ConfigCurrency)}
                    >
                      <SelectTrigger id="cc-cur">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="USD">USD ($)</SelectItem>
                        <SelectItem value="EUR">EUR (€)</SelectItem>
                        <SelectItem value="GBP">GBP (£)</SelectItem>
                        <SelectItem value="AED">AED (د.إ)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cc-retry" className="text-xs">Default Retry Discount (%)</Label>
                    <Input
                      id="cc-retry"
                      type="number"
                      disabled={!canUpdate}
                      value={draft.retryDiscountPct}
                      onChange={(e) => patch("retryDiscountPct", Number(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cc-reset" className="text-xs">Reset Fee (% of Ticket)</Label>
                    <Input
                      id="cc-reset"
                      type="number"
                      disabled={!canUpdate}
                      value={draft.resetFeePctOfOriginal}
                      onChange={(e) => patch("resetFeePctOfOriginal", Number(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cc-tlim" className="text-xs">Default Time Limit (0 = Unlimited)</Label>
                    <Input
                      id="cc-tlim"
                      type="number"
                      disabled={!canUpdate}
                      value={draft.defaultTimeLimitDays}
                      onChange={(e) => patch("defaultTimeLimitDays", Number(e.target.value) || 0)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                    <div>
                      <p className="text-xs font-medium">Multi-Currency Checkout</p>
                      <p className="text-[11px] text-muted-foreground">Display localized pricing at checkout with FX settlement lock.</p>
                    </div>
                    <Switch
                      disabled={!canUpdate}
                      checked={draft.multiCurrencyCheckoutEnabled}
                      onCheckedChange={(c) => patch("multiCurrencyCheckoutEnabled", c)}
                    />
                  </div>

                  <div className="space-y-1.5 rounded-lg border px-4 py-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium">Free Extension on Time-Limited Evals</p>
                        <p className="text-[11px] text-muted-foreground">Auto-extend traders in profit when clock expires.</p>
                      </div>
                      <Switch
                        disabled={!canUpdate}
                        checked={draft.freeExtensionEnabled}
                        onCheckedChange={(c) => patch("freeExtensionEnabled", c)}
                      />
                    </div>
                    {draft.freeExtensionEnabled ? (
                      <div className="grid grid-cols-2 gap-3 pt-2">
                        <div className="space-y-1">
                          <Label className="text-[11px]">Extension Days</Label>
                          <Input
                            type="number"
                            className="h-8"
                            disabled={!canUpdate}
                            value={draft.freeExtensionDays}
                            onChange={(e) => patch("freeExtensionDays", Number(e.target.value) || 0)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Min Profit Required (%)</Label>
                          <Input
                            type="number"
                            className="h-8"
                            disabled={!canUpdate}
                            value={draft.freeExtensionMinProfitPct}
                            onChange={(e) => patch("freeExtensionMinProfitPct", Number(e.target.value) || 0)}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-4 py-3 text-xs">
                  <div className="flex items-center gap-3">
                    <Label htmlFor="cc-ref-num" className="text-xs whitespace-nowrap">
                      Fee Refund Eligible on Payout #
                    </Label>
                    <Input
                      id="cc-ref-num"
                      type="number"
                      min={1}
                      max={6}
                      className="h-8 w-20"
                      disabled={!canUpdate}
                      value={draft.feeRefundAfterPayoutNum}
                      onChange={(e) => patch("feeRefundAfterPayoutNum", Math.max(1, Number(e.target.value) || 1))}
                    />
                  </div>
                  <Button variant="outline" size="sm" onClick={() => navigate("challenge-commercial-policy")}>
                    Open Commercial Policy &amp; Coupons
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: Promotion & Compliance */}
          <TabsContent value="promotion" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Promotion Automation, KYC Gates &amp; SLAs</CardTitle>
                <CardDescription>
                  Define how passed evaluations advance into funded accounts and when compliance checks block provisioning.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                    <div>
                      <p className="text-xs font-medium">Auto-Promote Passed Evaluation Phases</p>
                      <p className="text-[11px] text-muted-foreground">Automatically issue next-phase credentials on passing.</p>
                    </div>
                    <Switch
                      disabled={!canUpdate}
                      checked={draft.autoPromoteEvalToNextPhase}
                      onCheckedChange={(c) => patch("autoPromoteEvalToNextPhase", c)}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                    <div>
                      <p className="text-xs font-medium">Require Flat Positions for Promotion</p>
                      <p className="text-[11px] text-muted-foreground">Hold phase advancement until all open trades are closed.</p>
                    </div>
                    <Switch
                      disabled={!canUpdate}
                      checked={draft.requireFlatPositionsForPromotion}
                      onCheckedChange={(c) => patch("requireFlatPositionsForPromotion", c)}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                    <div>
                      <p className="text-xs font-medium">Require Funded Agreement Signature</p>
                      <p className="text-[11px] text-muted-foreground">E-sign trader agreement before live funded credentials unlock.</p>
                    </div>
                    <Switch
                      disabled={!canUpdate}
                      checked={draft.contractSignRequiredBeforeFunded}
                      onCheckedChange={(c) => patch("contractSignRequiredBeforeFunded", c)}
                    />
                  </div>
                  <div className="space-y-1.5 rounded-lg border px-4 py-3">
                    <Label htmlFor="cc-sla" className="text-xs">Payout Review SLA (hours)</Label>
                    <Input
                      id="cc-sla"
                      type="number"
                      className="h-8 w-32"
                      disabled={!canUpdate}
                      value={draft.payoutReviewSlaHours}
                      onChange={(e) => patch("payoutReviewSlaHours", Number(e.target.value) || 24)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5 max-w-md">
                  <Label htmlFor="cc-kyc" className="text-xs">KYC Verification Enforcement Stage</Label>
                  <Select
                    disabled={!canUpdate}
                    value={draft.kycGateStage}
                    onValueChange={(v) => patch("kycGateStage", v as KycGateStage)}
                  >
                    <SelectTrigger id="cc-kyc">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="before_purchase">Before Evaluation Purchase (Strictest)</SelectItem>
                      <SelectItem value="before_funded_provisioning">Before Funded Account Provisioning (Standard)</SelectItem>
                      <SelectItem value="before_first_payout">Before First Payout Withdrawal (Fastest Onboarding)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button variant="outline" size="sm" onClick={() => navigate("phase-management")}>
                    <GitBranch className="mr-1.5 h-3.5 w-3.5" />
                    Phase Management
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => navigate("challenge-wizard")}>
                    Launch 7-Step Wizard
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: Version History & Rollback */}
          <TabsContent value="history" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Configuration Version History</CardTitle>
                <CardDescription>
                  Every save creates an immutable audit snapshot. Rolling back restores the snapshot as a new version.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y rounded-lg border p-0">
                {store.versions.map((ver, idx) => (
                  <div
                    key={ver.versionId}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-foreground">{ver.label}</span>
                        {idx === 0 ? <StatusBadge tone="success">Active</StatusBadge> : null}
                      </div>
                      <p className="text-muted-foreground">
                        {ver.actor} · {new Date(ver.savedAt).toLocaleString()}
                      </p>
                      <p className="text-foreground/90">{ver.reason}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setDraft({ ...ver.config });
                          toast({ title: `Loaded v${ver.versionNumber} into draft` });
                        }}
                      >
                        Load Draft
                      </Button>
                      {idx > 0 ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          disabled={!canUpdate}
                          onClick={() => handleRollback(ver.versionId, ver.versionNumber)}
                        >
                          <RotateCcw className="mr-1 h-3 w-3" />
                          Rollback
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Save Confirmation & Diff Dialog */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Review Changes &amp; Save Version v{currentVersion + 1}</DialogTitle>
            <DialogDescription>
              {diffs.length} parameter{diffs.length === 1 ? "" : "s"} will be updated firm-wide.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-60 overflow-y-auto rounded-lg border divide-y text-xs">
            {diffs.map((d) => (
              <div key={d.key} className="flex items-center justify-between gap-2 px-3 py-2">
                <div>
                  <p className="font-semibold">{d.label}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {d.before} → <span className="font-semibold text-foreground">{d.after}</span>
                  </p>
                </div>
                <StatusBadge
                  tone={
                    d.riskImpact === "high"
                      ? "danger"
                      : d.riskImpact === "medium"
                        ? "warning"
                        : "info"
                  }
                >
                  {d.riskImpact}
                </StatusBadge>
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cc-save-reason" className="text-xs font-semibold">
              Change Reason (recorded in audit log)
            </Label>
            <Textarea
              id="cc-save-reason"
              rows={2}
              value={saveReason}
              onChange={(e) => setSaveReason(e.target.value)}
              placeholder="e.g., Align daily reset with 5pm NY close and tighten rollover grace."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleConfirmSave}>Save Version v{currentVersion + 1}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Interactive Dry-Run Sandbox Dialog */}
      <Dialog open={dryRunOpen} onOpenChange={setDryRunOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Interactive Dry-Run Sandbox</DialogTitle>
            <DialogDescription>
              Evaluates your live draft configuration (including unsaved edits) against real prop-firm edge cases.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-xs">Scenario</Label>
              <Select
                value={dryRunScenario}
                onValueChange={(v) => setDryRunScenario(v as DryRunScenarioId)}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DRY_RUN_SCENARIOS.map((sc) => (
                    <SelectItem key={sc.id} value={sc.id} className="text-xs">
                      {sc.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Account Size</Label>
              <Select
                value={String(dryRunSize)}
                onValueChange={(v) => setDryRunSize(Number(v))}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="25000">$25,000</SelectItem>
                  <SelectItem value="50000">$50,000</SelectItem>
                  <SelectItem value="100000">$100,000</SelectItem>
                  <SelectItem value="200000">$200,000</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold">{dryRunResult.title}</p>
                <p className="text-xs text-muted-foreground">{dryRunResult.triggeredRule}</p>
              </div>
              <StatusBadge
                tone={
                  dryRunResult.verdict === "PASS"
                    ? "success"
                    : dryRunResult.verdict === "WARN"
                      ? "warning"
                      : "danger"
                }
              >
                {dryRunResult.verdict}
              </StatusBadge>
            </div>
            <div className="space-y-2">
              {dryRunResult.steps.map((st) => (
                <div key={st.label} className="flex items-start gap-2.5 rounded-lg border bg-card p-2.5 text-xs">
                  {st.status === "ok" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  ) : st.status === "warn" ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  )}
                  <div>
                    <p className="font-semibold">{st.label}</p>
                    <p className="text-muted-foreground">{st.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button onClick={() => setDryRunOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Calibrated Cohort Rule & Economics Simulator Dialog */}
      <Dialog open={simOpen} onOpenChange={setSimOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Calibrated Cohort Rule &amp; Unit-Economics Simulator</DialogTitle>
            <DialogDescription>
              Deterministic percentage-point Monte Carlo cohort model using common random numbers for fair model comparison.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <div className="space-y-1">
                <Label className="text-[11px]">Target %</Label>
                <Input
                  type="number"
                  className="h-8 text-xs"
                  value={simInput.profitTargetPct}
                  onChange={(e) => setSimInput((s) => ({ ...s, profitTargetPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Daily DD %</Label>
                <Input
                  type="number"
                  className="h-8 text-xs"
                  value={simInput.dailyDrawdownPct}
                  onChange={(e) => setSimInput((s) => ({ ...s, dailyDrawdownPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Max DD %</Label>
                <Input
                  type="number"
                  className="h-8 text-xs"
                  value={simInput.maxDrawdownPct}
                  onChange={(e) => setSimInput((s) => ({ ...s, maxDrawdownPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Time (days)</Label>
                <Input
                  type="number"
                  className="h-8 text-xs"
                  value={simInput.timeLimitDays}
                  onChange={(e) => setSimInput((s) => ({ ...s, timeLimitDays: Number(e.target.value) || 30 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Cohort</Label>
                <Input
                  type="number"
                  className="h-8 text-xs"
                  value={simInput.cohortSize}
                  onChange={(e) => setSimInput((s) => ({ ...s, cohortSize: Number(e.target.value) || 200 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Drawdown</Label>
                <Select
                  value={simInput.drawdownModel}
                  onValueChange={(v) => setSimInput((s) => ({ ...s, drawdownModel: v as SimDrawdownModel }))}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="static">Static</SelectItem>
                    <SelectItem value="eod_trailing">EOD Trail</SelectItem>
                    <SelectItem value="intraday_trailing">Intraday</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-[10px] font-semibold uppercase text-muted-foreground">Pass Rate</p>
                <p className="mt-1 font-mono text-2xl font-bold">{simOutput.passRatePct}%</p>
                <StatusBadge
                  tone={
                    simOutput.verdict.tone === "positive"
                      ? "success"
                      : simOutput.verdict.tone === "negative"
                        ? "danger"
                        : "warning"
                  }
                >
                  {simOutput.verdict.label}
                </StatusBadge>
                <p className="mt-1 text-[11px] text-muted-foreground">{simOutput.verdict.note}</p>
              </div>
              <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1.5">
                <p className="text-[10px] font-semibold uppercase text-muted-foreground">Failure Mix</p>
                {(
                  [
                    ["Daily DD", simOutput.failures.dailyDrawdown, "bg-rose-500"],
                    ["Max DD", simOutput.failures.maxDrawdown, "bg-amber-500"],
                    ["Time Limit", simOutput.failures.timeLimit, "bg-slate-400"],
                  ] as const
                ).map(([lbl, cnt, cls]) => {
                  const pct = simOutput.failed > 0 ? Math.round((cnt / simOutput.failed) * 100) : 0;
                  return (
                    <div key={lbl}>
                      <div className="flex justify-between text-[11px]">
                        <span>{lbl}</span>
                        <span className="font-mono">{cnt} ({pct}%)</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className={cn("h-full", cls)} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
                <p className="text-[10px] font-semibold uppercase text-muted-foreground">Pacing &amp; Equity</p>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Passed / Failed</span>
                  <span className="font-mono font-semibold">{simOutput.passed} / {simOutput.failed}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Median Days to Pass</span>
                  <span className="font-mono font-semibold">{simOutput.medianDaysToPass || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Median Final Equity</span>
                  <span className="font-mono font-semibold">{simOutput.medianFinalEquityPct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Break-Even Pass Rate</span>
                  <span className="font-mono font-semibold">{simOutput.economics.breakEvenPassRatePct}%</span>
                </div>
              </div>
            </div>

            {/* Histogram */}
            <div className="rounded-lg border p-3">
              <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                Final-Equity Distribution (% of Account)
              </p>
              <div className="mt-2 flex h-24 items-end gap-1.5">
                {simOutput.distribution.map((b) => (
                  <div key={b.from} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-[9px] font-mono text-muted-foreground">{b.count || ""}</span>
                    <div
                      className={cn(
                        "w-full rounded-t",
                        b.to <= 0 ? "bg-rose-500/70" : b.from >= simInput.profitTargetPct - 2 ? "bg-emerald-500/70" : "bg-amber-500/70",
                      )}
                      style={{ height: `${Math.max(2, (b.count / maxBucket) * 76)}px` }}
                    />
                    <span className="text-[9px] font-mono text-muted-foreground">{b.from}%</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Unit Economics */}
            <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold">Unit Economics (per 100 Attempts)</p>
                <StatusBadge tone={simOutput.economics.netMarginPer100 >= 0 ? "success" : "danger"}>
                  {simOutput.economics.marginPct}% Net Margin
                </StatusBadge>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <div className="space-y-1">
                  <Label className="text-[10px]">Ticket ($)</Label>
                  <Input type="number" className="h-7 text-xs" value={simInput.entryFeeUsd} onChange={(e) => setSimInput((s) => ({ ...s, entryFeeUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px]">Payout Rate %</Label>
                  <Input type="number" className="h-7 text-xs" value={simInput.fundedPayoutRatePct} onChange={(e) => setSimInput((s) => ({ ...s, fundedPayoutRatePct: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px]">Avg Payout ($)</Label>
                  <Input type="number" className="h-7 text-xs" value={simInput.avgFundedPayoutUsd} onChange={(e) => setSimInput((s) => ({ ...s, avgFundedPayoutUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px]">Affiliate %</Label>
                  <Input type="number" className="h-7 text-xs" value={simInput.affiliateDragPct} onChange={(e) => setSimInput((s) => ({ ...s, affiliateDragPct: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px]">PSP Fee %</Label>
                  <Input type="number" step={0.5} className="h-7 text-xs" value={simInput.pspDragPct} onChange={(e) => setSimInput((s) => ({ ...s, pspDragPct: Number(e.target.value) || 0 }))} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                <div className="rounded border bg-card p-2">
                  <p className="text-[10px] text-muted-foreground">Gross Intake</p>
                  <p className="font-mono font-bold">{formatCurrency(simOutput.economics.grossFeePer100)}</p>
                </div>
                <div className="rounded border bg-card p-2">
                  <p className="text-[10px] text-muted-foreground">Affil + PSP Drag</p>
                  <p className="font-mono font-bold text-amber-600">-{formatCurrency(simOutput.economics.acquisitionDragPer100)}</p>
                </div>
                <div className="rounded border bg-card p-2">
                  <p className="text-[10px] text-muted-foreground">Est. Payout Cost</p>
                  <p className="font-mono font-bold text-destructive">-{formatCurrency(simOutput.economics.expectedPayoutCostPer100)}</p>
                </div>
                <div className="rounded border bg-card p-2">
                  <p className="text-[10px] text-muted-foreground">Net Margin / 100</p>
                  <p className={cn("font-mono font-bold", simOutput.economics.netMarginPer100 >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
                    {formatCurrency(simOutput.economics.netMarginPer100)}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button onClick={() => setSimOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
