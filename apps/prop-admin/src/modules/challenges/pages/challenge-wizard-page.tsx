"use client";

import * as React from "react";
import { z } from "zod";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  DollarSign,
  Download,
  Eye,
  Layers,
  Lock,
  Plus,
  Rocket,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import { DrawdownStressTester } from "@/modules/risk/components/drawdown-stress-tester";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  publishChallengeTemplate,
  usePublishedChallengeTemplates,
} from "@/modules/challenges/challenge-templates-store";
import {
  ALL_ASSET_CLASSES,
  ALL_PLATFORMS,
  CHALLENGE_BLUEPRINTS,
  STANDARD_ADDON_PRESETS,
  WIZARD_STEPS,
  applyChallengeTypePreset,
  auditWizardReadiness,
  buildWizardBlueprintJson,
  calculateCheckoutPreview,
  cloneBlueprintDraft,
  computeScalingLadder,
  computeWizardUnitEconomics,
  createDefaultWizardDraft,
  draftFromPublishedTemplate,
  toPublishTemplatePayload,
  validateWizardStep,
  type AddOnCategory,
  type AddOnPricingMode,
  type AssetClassKey,
  type BridgeServerLite,
  type ChallengeProgramType,
  type ChallengeWizardDraft,
  type DrawdownBasis,
  type DrawdownModelKey,
  type TradingPlatformKey,
  type WizardPhaseRow,
  type WizardSizeRow,
} from "@/modules/challenges/challenge-wizard-logic";

const DRAFT_SLOT = "challenge-wizard-draft";

const draftSchema: z.ZodType<ChallengeWizardDraft> = z.object({
  name: z.string(),
  description: z.string(),
  type: z.enum(["1-step", "2-step", "3-step", "instant"]),
  drawdownModel: z.enum(["static", "eod_trailing", "intraday_trailing"]),
  drawdownBasis: z.enum(["balance", "equity"]),
  platforms: z.array(z.enum(["MT5", "cTrader", "TradeLocker", "DXTrade", "Match-Trader"])),
  assetClasses: z.array(z.enum(["FX", "Metals", "Indices", "Crypto", "Energy"])),
  targetBridgeId: z.string(),
  maxAllocationCapUsd: z.number(),
  feeRefundableOnFirstPayout: z.boolean(),
  sizes: z.array(
    z.object({
      id: z.string(),
      size: z.number(),
      price: z.number(),
      split: z.number(),
      resetFeeUsd: z.number(),
    }),
  ),
  phases: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      target: z.number(),
      daily: z.number(),
      overall: z.number(),
      minDays: z.number(),
      timeLimited: z.boolean(),
      maxCalendarDays: z.number(),
    }),
  ),
  inactivityLimitDays: z.number(),
  fundedStage: z.object({
    profitSplitPct: z.number(),
    payoutFrequency: z.string(),
    firstWithdrawalDelay: z.string(),
    minPayoutUsd: z.number(),
    firstPayoutCapPct: z.number(),
    minProfitableDaysForPayout: z.number(),
    leverage: z.string(),
    maxLotSize: z.number(),
    allowWeekendHolding: z.boolean(),
    allowNewsTrading: z.boolean(),
    newsEmbargoMins: z.number(),
    allowEaCopy: z.boolean(),
    consistencyRule: z.boolean(),
    consistencyMaxDayPct: z.number(),
    stopLossRequired: z.boolean(),
    prohibitHftMartingale: z.boolean(),
  }),
  scalingPlan: z.object({
    enabled: z.boolean(),
    increaseSplitOnScale: z.boolean(),
    triggerPayouts: z.number(),
    scalePctPerStep: z.number(),
    maxScaleAmount: z.number(),
    maxProfitSplitPct: z.number(),
  }),
  addOns: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      price: z.number(),
      pricingMode: z.enum(["flat_usd", "pct_of_fee"]),
      attachRatePct: z.number(),
      category: z.enum(["payout", "rules", "split", "protection"]),
    }),
  ),
});

function formatDrawdownModel(model: DrawdownModelKey): string {
  switch (model) {
    case "static":
      return "Static Drawdown";
    case "eod_trailing":
      return "EOD Trailing";
    case "intraday_trailing":
      return "Intraday Equity Trailing";
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function ChallengeWizardPage() {
  const { navigate, user } = usePlatform();
  const canCreate = hasPermission(user, "challenge.create");
  const publishedTemplates = usePublishedChallengeTemplates();

  const [draft, setDraft] = React.useState<ChallengeWizardDraft>(() =>
    loadDemoState(DRAFT_SLOT, draftSchema, createDefaultWizardDraft()),
  );
  const [activeBlueprintId, setActiveBlueprintId] = React.useState<string>("ftmo-2step-standard");
  const [step, setStep] = React.useState<number>(0);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [previewSizeId, setPreviewSizeId] = React.useState<string>("");
  const [previewAddOnIds, setPreviewAddOnIds] = React.useState<string[]>([]);
  const [scalingPreviewBaseSize, setScalingPreviewBaseSize] = React.useState<number>(100000);
  const [stepAnnouncement, setStepAnnouncement] = React.useState("");
  const [draftSavedAt, setDraftSavedAt] = React.useState<string | null>(null);

  const stepBodyRef = React.useRef<HTMLDivElement>(null);
  const firstRenderRef = React.useRef(true);

  const bridgeServers = React.useMemo<BridgeServerLite[]>(() => {
    try {
      return getBridgeServers().map((s) => ({
        id: s.id,
        name: s.name,
        platform: s.platform,
        status: s.status,
      }));
    } catch {
      return [];
    }
  }, []);

  React.useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    stepBodyRef.current?.focus();
    setStepAnnouncement(`Step ${step + 1} of ${WIZARD_STEPS.length}: ${WIZARD_STEPS[step]}`);
  }, [step]);

  // Keep preview size valid when tiers change
  React.useEffect(() => {
    if (!draft.sizes.some((s) => s.id === previewSizeId)) {
      setPreviewSizeId(draft.sizes[0]?.id ?? "");
    }
    if (draft.sizes.length > 0 && !draft.sizes.some((s) => s.size === scalingPreviewBaseSize)) {
      const mid = draft.sizes[Math.min(draft.sizes.length - 1, Math.floor(draft.sizes.length / 2))];
      setScalingPreviewBaseSize(mid.size);
    }
  }, [draft.sizes, previewSizeId, scalingPreviewBaseSize]);

  const economics = React.useMemo(() => computeWizardUnitEconomics(draft), [draft]);
  const readiness = React.useMemo(
    () => auditWizardReadiness(draft, bridgeServers),
    [draft, bridgeServers],
  );
  const stepErrors = React.useMemo(() => validateWizardStep(step, draft), [step, draft]);
  const scalingLadder = React.useMemo(
    () => computeScalingLadder(draft, scalingPreviewBaseSize),
    [draft, scalingPreviewBaseSize],
  );
  const previewResult = React.useMemo(
    () => calculateCheckoutPreview(draft, previewSizeId, previewAddOnIds),
    [draft, previewSizeId, previewAddOnIds],
  );

  const blockerCount = readiness.filter((r) => r.severity === "blocker").length;
  const warningCount = readiness.filter((r) => r.severity === "warning").length;

  const issuesByStep = React.useMemo(() => {
    const map = new Map<number, { blockers: number; warnings: number }>();
    for (const issue of readiness) {
      const cur = map.get(issue.step) ?? { blockers: 0, warnings: 0 };
      if (issue.severity === "blocker") cur.blockers++;
      if (issue.severity === "warning") cur.warnings++;
      map.set(issue.step, cur);
    }
    return map;
  }, [readiness]);

  const updateDraft = (updater: (prev: ChallengeWizardDraft) => ChallengeWizardDraft) => {
    setDraft(updater);
  };

  const handleLoadBlueprint = (blueprintId: string) => {
    const preset = CHALLENGE_BLUEPRINTS.find((b) => b.id === blueprintId);
    if (!preset) return;
    setDraft(cloneBlueprintDraft(blueprintId));
    setActiveBlueprintId(blueprintId);
    setStep(0);
    setPreviewAddOnIds([]);
    toast({
      title: `Loaded "${preset.label}" blueprint`,
      description: preset.tagline,
    });
  };

  const handleCloneTemplate = (templateId: string) => {
    const tpl = publishedTemplates.find((t) => t.id === templateId);
    if (!tpl) return;
    setDraft(draftFromPublishedTemplate(tpl));
    setActiveBlueprintId("");
    setStep(0);
    setPreviewAddOnIds([]);
    toast({
      title: `Cloned "${tpl.name}"`,
      description: "Loaded into the wizard as an editable copy.",
    });
  };

  const handleSaveDraft = () => {
    saveDemoState(DRAFT_SLOT, draft);
    const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setDraftSavedAt(stamp);
    toast({
      title: "Draft saved",
      description: `Challenge wizard draft persisted locally at ${stamp}.`,
    });
  };

  const handleResetDraft = () => {
    const fresh = createDefaultWizardDraft();
    setDraft(fresh);
    setActiveBlueprintId("ftmo-2step-standard");
    saveDemoState(DRAFT_SLOT, fresh);
    setDraftSavedAt(null);
    setStep(0);
    setPreviewAddOnIds([]);
    toast({
      title: "Draft reset",
      description: "Restored the default 2-Step Standard blueprint.",
    });
  };

  const handleExportJson = () => {
    const json = buildWizardBlueprintJson(draft, economics);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    const slug = (draft.name || "challenge-blueprint")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    anchor.download = `${slug || "challenge-blueprint"}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    toast({
      title: "Blueprint JSON exported",
      description: "Includes program configuration and actuarial simulation snapshot.",
    });
  };

  const handlePublish = () => {
    if (!canCreate) {
      toast({
        title: "Permission denied",
        description: "Your role does not include challenge.create permission.",
        variant: "destructive",
      });
      return;
    }
    if (blockerCount > 0) {
      toast({
        title: "Cannot publish yet",
        description: `Resolve ${blockerCount} blocker${blockerCount === 1 ? "" : "s"} in the readiness checklist first.`,
        variant: "destructive",
      });
      return;
    }
    const payload = toPublishTemplatePayload(draft, user?.name || "Admin");
    const saved = publishChallengeTemplate(payload);
    saveDemoState(DRAFT_SLOT, createDefaultWizardDraft());
    recordAudit({
      action: "Challenge template launched via wizard",
      entity: "challenge-template",
      entityId: saved.id,
      summary: `${saved.name} · ${saved.type} · ${saved.sizes.length} tiers · est. ${economics.netMarginPct}% margin`,
      severity: "info",
      module: "challenges",
    });
    toast({
      title: "Challenge program published",
      description: `"${saved.name}" is now live in the catalog and synced to Trader Portal.`,
    });
    navigate("challenges");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "ArrowRight" && step < WIZARD_STEPS.length - 1 && stepErrors.length === 0) {
      e.preventDefault();
      setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1));
    } else if (e.key === "ArrowLeft" && step > 0) {
      e.preventDefault();
      setStep((s) => Math.max(0, s - 1));
    }
  };

  const togglePlatform = (platform: TradingPlatformKey) => {
    updateDraft((prev) => {
      const exists = prev.platforms.includes(platform);
      return {
        ...prev,
        platforms: exists
          ? prev.platforms.filter((p) => p !== platform)
          : [...prev.platforms, platform],
      };
    });
  };

  const toggleAssetClass = (asset: AssetClassKey) => {
    updateDraft((prev) => {
      const exists = prev.assetClasses.includes(asset);
      return {
        ...prev,
        assetClasses: exists
          ? prev.assetClasses.filter((a) => a !== asset)
          : [...prev.assetClasses, asset],
      };
    });
  };

  const updateSizeRow = (id: string, patch: Partial<WizardSizeRow>) => {
    updateDraft((prev) => ({
      ...prev,
      sizes: prev.sizes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const addSizeRow = () => {
    const maxExisting = Math.max(0, ...draft.sizes.map((s) => s.size));
    const nextSize = maxExisting > 0 ? maxExisting * 2 : 10000;
    const estPrice = Math.max(49, Math.round((nextSize / 10000) * 55));
    updateDraft((prev) => ({
      ...prev,
      sizes: [
        ...prev.sizes,
        {
          id: makeId("sz"),
          size: nextSize,
          price: estPrice,
          split: prev.fundedStage.profitSplitPct,
          resetFeeUsd: Math.round(estPrice * 0.8),
        },
      ],
    }));
  };

  const updatePhaseRow = (id: string, patch: Partial<WizardPhaseRow>) => {
    updateDraft((prev) => ({
      ...prev,
      phases: prev.phases.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const addPresetAddOn = (preset: Omit<(typeof STANDARD_ADDON_PRESETS)[number], "id">) => {
    const exists = draft.addOns.some(
      (a) => a.name.trim().toLowerCase() === preset.name.trim().toLowerCase(),
    );
    if (exists) {
      toast({
        title: "Add-on already added",
        description: `"${preset.name}" is already in this program.`,
      });
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      addOns: [...prev.addOns, { ...preset, id: makeId("ao") }],
    }));
  };

  const primaryPhase = draft.phases[0] ?? {
    target: 8,
    daily: 5,
    overall: 10,
  };
  const largestSize = Math.max(10000, ...draft.sizes.map((s) => s.size));

  const marginTone: "positive" | "warning" | "negative" =
    economics.netMarginPct < 0
      ? "negative"
      : economics.netMarginPct < 20
        ? "warning"
        : "positive";

  const readinessTone: "positive" | "warning" | "negative" =
    blockerCount > 0 ? "negative" : warningCount > 0 ? "warning" : "positive";

  const phaseFunnelLabel =
    draft.type === "instant"
      ? "Direct to funded (no evaluation)"
      : economics.phaseBreakdown.map((p) => `${p.label.replace(/\s*\(.*/, "")}: ${p.passRatePct}%`).join(" → ");

  return (
    <Page>
      <div onKeyDown={handleKeyDown}>
      <PageHeader
        title="Challenge Program Wizard"
        description="Design, stress-test, price, and launch evaluation & instant-funded programs with live unit-economics forecasting."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setPreviewOpen(true)}>
              <Eye className="mr-1.5 h-3.5 w-3.5" />
              Trader Preview
            </Button>
            <Button variant="outline" size="sm" onClick={handleSaveDraft}>
              <Save className="mr-1.5 h-3.5 w-3.5" />
              {draftSavedAt ? `Saved ${draftSavedAt}` : "Save Draft"}
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportJson}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export JSON
            </Button>
            <Button variant="ghost" size="sm" onClick={handleResetDraft}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("challenges")}>
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Challenges
            </Button>
          </>
        }
      />

      <PageContent className="space-y-6">
        <div aria-live="polite" className="sr-only">
          {stepAnnouncement}
        </div>

        {/* RBAC Read-Only Banner */}
        {!canCreate ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              <strong>Read-only mode:</strong> Your role lacks the <code>challenge.create</code>{" "}
              permission. You can model programs and export blueprints, but publishing is restricted.
            </span>
          </div>
        ) : null}

        {/* Blueprint Presets & Clone Bar */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Industry Blueprints
              </span>
              {CHALLENGE_BLUEPRINTS.map((bp) => (
                <Button
                  key={bp.id}
                  type="button"
                  size="sm"
                  variant={activeBlueprintId === bp.id ? "default" : "outline"}
                  onClick={() => handleLoadBlueprint(bp.id)}
                  className="h-8 text-xs"
                >
                  {bp.label}
                  <Badge
                    variant={activeBlueprintId === bp.id ? "secondary" : "outline"}
                    className="ml-1.5 px-1.5 py-0 text-[10px]"
                  >
                    {bp.badge}
                  </Badge>
                </Button>
              ))}
            </div>
            {publishedTemplates.length > 0 ? (
              <div className="flex items-center gap-2 shrink-0">
                <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                <Select onValueChange={handleCloneTemplate}>
                  <SelectTrigger className="h-8 w-[220px] text-xs">
                    <SelectValue placeholder="Clone published template..." />
                  </SelectTrigger>
                  <SelectContent>
                    {publishedTemplates.map((t) => (
                      <SelectItem key={t.id} value={t.id} className="text-xs">
                        {t.name} ({t.type})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Live Actuarial KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Est. Pass Rate"
            value={`${economics.combinedPassRatePct}%`}
            deltaLabel={phaseFunnelLabel || "No phases configured"}
            icon={Activity}
            tone={
              draft.type === "instant"
                ? "info"
                : economics.combinedPassRatePct < 2 || economics.combinedPassRatePct > 30
                  ? "warning"
                  : "positive"
            }
          />
          <MetricCard
            label="Avg Ticket + Add-ons"
            value={formatCurrency(economics.effectiveArpuUsd)}
            deltaLabel={`Base ${formatCurrency(economics.avgTicketUsd)} + ${formatCurrency(economics.addOnAovUpliftUsd)} add-ons`}
            icon={DollarSign}
            tone="info"
          />
          <MetricCard
            label="Est. Net Margin"
            value={`${economics.netMarginPct}%`}
            deltaLabel={`${formatCurrency(economics.netMarginPer1kUsd)} net / 1,000 sales · BE ${economics.breakEvenPassRatePct}%`}
            icon={TrendingUp}
            tone={marginTone}
          />
          <MetricCard
            label="Launch Readiness"
            value={
              blockerCount > 0
                ? `${blockerCount} Blocker${blockerCount === 1 ? "" : "s"}`
                : warningCount > 0
                  ? `${warningCount} Warning${warningCount === 1 ? "" : "s"}`
                  : "Ready"
            }
            deltaLabel={`${blockerCount} blockers · ${warningCount} warnings across 7 steps`}
            icon={blockerCount > 0 ? ShieldAlert : ShieldCheck}
            tone={readinessTone}
            onClick={() => setStep(6)}
          />
        </div>

        {/* Accessible 7-Step Stepper */}
        <nav aria-label="Challenge creation steps" className="overflow-x-auto pb-1">
          <ol className="flex min-w-[740px] items-center gap-2">
            {WIZARD_STEPS.map((label, idx) => {
              const isCurrent = idx === step;
              const isDone = idx < step;
              const stepMeta = issuesByStep.get(idx);
              const hasBlocker = (stepMeta?.blockers ?? 0) > 0;
              const hasWarning = (stepMeta?.warnings ?? 0) > 0;
              return (
                <li key={label} className="flex-1">
                  <button
                    type="button"
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => setStep(idx)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors",
                      isCurrent
                        ? "border-primary bg-primary/10 text-foreground shadow-sm"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      hasBlocker && !isCurrent && "border-destructive/50",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                        isCurrent
                          ? "bg-primary text-primary-foreground"
                          : hasBlocker
                            ? "bg-destructive/15 text-destructive"
                            : isDone
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : "bg-muted text-muted-foreground",
                      )}
                    >
                      {isDone && !hasBlocker ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold leading-tight">{label}</p>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {hasBlocker
                          ? `${stepMeta?.blockers} blocker${stepMeta?.blockers === 1 ? "" : "s"}`
                          : hasWarning
                            ? `${stepMeta?.warnings} warning${stepMeta?.warnings === 1 ? "" : "s"}`
                            : isCurrent
                              ? "Active step"
                              : isDone
                                ? "Reviewed"
                                : "Pending"}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Active Step Container */}
        <div
          ref={stepBodyRef}
          tabIndex={-1}
          className="outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:rounded-xl"
        >
          {/* STEP 0: Basic Info & Distribution */}
          {step === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Step 1 · Basic Info & Distribution</CardTitle>
                <CardDescription>
                  Define program identity, drawdown architecture, supported execution platforms, asset classes, and bridge routing.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-name">Program Name</Label>
                    <Input
                      id="cw-name"
                      value={draft.name}
                      onChange={(e) => updateDraft((p) => ({ ...p, name: e.target.value }))}
                      placeholder="e.g., 2-Step Standard Evaluation"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-type">Evaluation Model</Label>
                    <Select
                      value={draft.type}
                      onValueChange={(v) =>
                        updateDraft((p) => applyChallengeTypePreset(p, v as ChallengeProgramType))
                      }
                    >
                      <SelectTrigger id="cw-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1-step">1-Step Express (Single Phase)</SelectItem>
                        <SelectItem value="2-step">2-Step Standard (Classic)</SelectItem>
                        <SelectItem value="3-step">3-Step Bootcamp (Low Entry)</SelectItem>
                        <SelectItem value="instant">Instant Funded (Zero Evaluation)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="cw-desc">Trader-Facing Description</Label>
                  <Textarea
                    id="cw-desc"
                    rows={3}
                    value={draft.description}
                    onChange={(e) => updateDraft((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Concise summary displayed on the Trader Portal catalog card."
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-dd-model">Drawdown Model</Label>
                    <Select
                      value={draft.drawdownModel}
                      onValueChange={(v) =>
                        updateDraft((p) => ({ ...p, drawdownModel: v as DrawdownModelKey }))
                      }
                    >
                      <SelectTrigger id="cw-dd-model">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="static">Static (Fixed Floor)</SelectItem>
                        <SelectItem value="eod_trailing">EOD Trailing (Locks at Start)</SelectItem>
                        <SelectItem value="intraday_trailing">Intraday Equity Trailing</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-dd-basis">Daily Drawdown Basis</Label>
                    <Select
                      value={draft.drawdownBasis}
                      onValueChange={(v) =>
                        updateDraft((p) => ({ ...p, drawdownBasis: v as DrawdownBasis }))
                      }
                    >
                      <SelectTrigger id="cw-dd-basis">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="balance">Balance-Based (Start of Day)</SelectItem>
                        <SelectItem value="equity">Equity-Based (Higher of Bal/Eq)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-alloc-cap">Max Allocation per Trader ($)</Label>
                    <Input
                      id="cw-alloc-cap"
                      type="number"
                      min={1000}
                      step={50000}
                      value={draft.maxAllocationCapUsd}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          maxAllocationCapUsd: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2 rounded-lg border p-4">
                    <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Supported Platforms
                    </Label>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {ALL_PLATFORMS.map((plat) => {
                        const active = draft.platforms.includes(plat);
                        return (
                          <button
                            key={plat}
                            type="button"
                            onClick={() => togglePlatform(plat)}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-background text-muted-foreground hover:bg-muted",
                            )}
                          >
                            {active ? <Check className="h-3 w-3" /> : null}
                            {plat}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-2 rounded-lg border p-4">
                    <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Tradable Asset Classes
                    </Label>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {ALL_ASSET_CLASSES.map((asset) => {
                        const active = draft.assetClasses.includes(asset);
                        return (
                          <button
                            key={asset}
                            type="button"
                            onClick={() => toggleAssetClass(asset)}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-background text-muted-foreground hover:bg-muted",
                            )}
                          >
                            {active ? <Check className="h-3 w-3" /> : null}
                            {asset}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-bridge">Target Bridge Server (Provisioning)</Label>
                    <Select
                      value={draft.targetBridgeId || "__auto__"}
                      onValueChange={(v) =>
                        updateDraft((p) => ({
                          ...p,
                          targetBridgeId: v === "__auto__" ? "" : v,
                        }))
                      }
                    >
                      <SelectTrigger id="cw-bridge">
                        <SelectValue placeholder="Auto-route via default pool" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__auto__">Auto-route via default bridge pool</SelectItem>
                        {bridgeServers.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name} ({s.platform} · {s.status})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                    <div>
                      <p className="text-sm font-medium">Fee Refundable on 1st Payout</p>
                      <p className="text-xs text-muted-foreground">
                        Included in actuarial expected-liability forecast automatically.
                      </p>
                    </div>
                    <Switch
                      checked={draft.feeRefundableOnFirstPayout}
                      onCheckedChange={(checked) =>
                        updateDraft((p) => ({ ...p, feeRefundableOnFirstPayout: checked }))
                      }
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* STEP 1: Pricing & Sizes */}
          {step === 1 ? (
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <CardTitle>Step 2 · Pricing & Account Sizes</CardTitle>
                  <CardDescription>
                    Configure capital tiers, entry fees, reset fees, and default splits. Larger tiers should generally offer a lower $/10K cost to encourage upgrades.
                  </CardDescription>
                </div>
                <Button size="sm" onClick={addSizeRow}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add Tier
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2.5 text-left">Account Size ($)</th>
                        <th className="px-3 py-2.5 text-left">Entry Fee ($)</th>
                        <th className="px-3 py-2.5 text-left">Reset Fee ($)</th>
                        <th className="px-3 py-2.5 text-left">Split (%)</th>
                        <th className="px-3 py-2.5 text-right">Fee / $10K</th>
                        <th className="px-3 py-2.5 text-right">Est. Margin</th>
                        <th className="px-3 py-2.5 text-left">Pricing Check</th>
                        <th className="px-3 py-2.5 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {draft.sizes.map((row) => {
                        const econ = economics.tierEconomics.find((t) => t.id === row.id);
                        return (
                          <tr key={row.id} className="hover:bg-muted/30">
                            <td className="px-3 py-2">
                              <Input
                                type="number"
                                min={1000}
                                step={5000}
                                value={row.size}
                                onChange={(e) =>
                                  updateSizeRow(row.id, { size: Math.max(0, Number(e.target.value) || 0) })
                                }
                                className="h-8 w-28"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <Input
                                type="number"
                                min={1}
                                value={row.price}
                                onChange={(e) =>
                                  updateSizeRow(row.id, { price: Math.max(0, Number(e.target.value) || 0) })
                                }
                                className="h-8 w-24"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <Input
                                type="number"
                                min={0}
                                value={row.resetFeeUsd}
                                onChange={(e) =>
                                  updateSizeRow(row.id, {
                                    resetFeeUsd: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="h-8 w-24"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <Input
                                type="number"
                                min={10}
                                max={100}
                                value={row.split}
                                onChange={(e) =>
                                  updateSizeRow(row.id, {
                                    split: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                                  })
                                }
                                className="h-8 w-20"
                              />
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-xs">
                              {formatCurrency(econ?.pricePer10kUsd ?? 0)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-xs font-semibold">
                              <span
                                className={cn(
                                  (econ?.estNetMarginPct ?? 0) < 0
                                    ? "text-destructive"
                                    : (econ?.estNetMarginPct ?? 0) < 20
                                      ? "text-amber-600 dark:text-amber-400"
                                      : "text-emerald-600 dark:text-emerald-400",
                                )}
                              >
                                {econ?.estNetMarginPct ?? 0}%
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              {econ?.pricingFlag === "inverted" ? (
                                <StatusBadge tone="warning">Inverted $/10K</StatusBadge>
                              ) : econ?.pricingFlag === "underpriced" ? (
                                <StatusBadge tone="warning">Low $/10K</StatusBadge>
                              ) : (
                                <StatusBadge tone="success">Balanced</StatusBadge>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                disabled={draft.sizes.length <= 1}
                                onClick={() =>
                                  updateDraft((p) => ({
                                    ...p,
                                    sizes: p.sizes.filter((s) => s.id !== row.id),
                                  }))
                                }
                                aria-label={`Remove ${row.size} tier`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-muted-foreground">
                  Margin model assumes 15.5% blended affiliate + PSP drag, {economics.fundedPayoutConversionPct}% funded-to-payout conversion, and{" "}
                  {draft.feeRefundableOnFirstPayout ? "100% refundable entry fee on first payout." : "non-refundable entry fees."}
                </p>
              </CardContent>
            </Card>
          ) : null}

          {/* STEP 2: Phase Configuration */}
          {step === 2 ? (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Step 3 · Phase Configuration & Stress Test</CardTitle>
                  <CardDescription>
                    Set profit targets, daily and overall loss limits, minimum trading days, calendar caps, and inactivity expiry.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="cw-inactivity">Inactivity Auto-Breach Limit (Days)</Label>
                      <Input
                        id="cw-inactivity"
                        type="number"
                        min={1}
                        max={180}
                        value={draft.inactivityLimitDays}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            inactivityLimitDays: Math.max(1, Number(e.target.value) || 30),
                          }))
                        }
                      />
                    </div>
                    <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
                      <Layers className="h-4 w-4 shrink-0 text-primary" />
                      <span>
                        Combined evaluation pass rate ({formatDrawdownModel(draft.drawdownModel)}):{" "}
                        <strong className="text-foreground">{economics.combinedPassRatePct}%</strong>
                      </span>
                    </div>
                  </div>

                  {draft.type === "instant" ? (
                    <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-5 text-sm">
                      <p className="font-semibold text-sky-900 dark:text-sky-200">
                        Instant Funded program — Zero Evaluation Phases
                      </p>
                      <p className="mt-1 text-xs text-sky-800/80 dark:text-sky-300/80">
                        Traders bypass evaluation entirely and start on live simulated funded accounts. Configure payout caps, consistency rules, and risk restrictions in Step 4 (Funded Stage &amp; Rules).
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {draft.phases.map((phase) => {
                        const sim = economics.phaseBreakdown.find((s) => s.phaseId === phase.id);
                        return (
                          <div key={phase.id} className="space-y-4 rounded-xl border bg-muted/20 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Input
                                  value={phase.label}
                                  onChange={(e) => updatePhaseRow(phase.id, { label: e.target.value })}
                                  className="h-8 w-44 font-semibold"
                                />
                                <StatusBadge
                                  tone={
                                    (sim?.passRatePct ?? 0) < 5
                                      ? "danger"
                                      : (sim?.passRatePct ?? 0) > 45
                                        ? "warning"
                                        : "info"
                                  }
                                >
                                  Sim Pass: {sim?.passRatePct ?? 0}%
                                </StatusBadge>
                              </div>
                              <span className="text-xs text-muted-foreground">
                                Target / Max DD ratio:{" "}
                                <strong className="text-foreground">{sim?.targetToDdRatio ?? 0}x</strong> ·
                                Daily fail {sim?.dailyBreachPct ?? 0}% · Max DD fail{" "}
                                {sim?.maxDdBreachPct ?? 0}%
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                              <div className="space-y-1">
                                <Label className="text-xs">Profit Target (%)</Label>
                                <Input
                                  type="number"
                                  step={0.5}
                                  min={0.5}
                                  value={phase.target}
                                  onChange={(e) =>
                                    updatePhaseRow(phase.id, { target: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Daily Loss (%)</Label>
                                <Input
                                  type="number"
                                  step={0.5}
                                  min={0.5}
                                  value={phase.daily}
                                  onChange={(e) =>
                                    updatePhaseRow(phase.id, { daily: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Max Drawdown (%)</Label>
                                <Input
                                  type="number"
                                  step={0.5}
                                  min={0.5}
                                  value={phase.overall}
                                  onChange={(e) =>
                                    updatePhaseRow(phase.id, { overall: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Min Trading Days</Label>
                                <Input
                                  type="number"
                                  min={0}
                                  value={phase.minDays}
                                  onChange={(e) =>
                                    updatePhaseRow(phase.id, {
                                      minDays: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                    })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Time-Limited?</Label>
                                <div className="flex h-9 items-center gap-2">
                                  <Switch
                                    checked={phase.timeLimited}
                                    onCheckedChange={(checked) =>
                                      updatePhaseRow(phase.id, {
                                        timeLimited: checked,
                                        maxCalendarDays: checked
                                          ? Math.max(30, phase.maxCalendarDays || 30)
                                          : 0,
                                      })
                                    }
                                  />
                                  {phase.timeLimited ? (
                                    <Input
                                      type="number"
                                      min={1}
                                      className="h-8 w-20"
                                      value={phase.maxCalendarDays}
                                      onChange={(e) =>
                                        updatePhaseRow(phase.id, {
                                          maxCalendarDays: Math.max(0, Number(e.target.value) || 0),
                                        })
                                      }
                                      aria-label={`${phase.label} max calendar days`}
                                    />
                                  ) : (
                                    <span className="text-xs text-muted-foreground">Unlimited</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <DrawdownStressTester
                initialStartingBalance={largestSize}
                initialDailyLossPct={primaryPhase.daily}
                initialMaxDrawdownPct={primaryPhase.overall}
                initialProfitTargetPct={primaryPhase.target}
                compact
              />
            </div>
          ) : null}

          {/* STEP 3: Funded Stage & Rules */}
          {step === 3 ? (
            <Card>
              <CardHeader>
                <CardTitle>Step 4 · Funded Stage & Trading Rules</CardTitle>
                <CardDescription>
                  Configure payout cadence, first-withdrawal caps, leverage, consistency rules, news embargoes, and prohibited strategies.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-split">Base Profit Split (%)</Label>
                    <Input
                      id="cw-split"
                      type="number"
                      min={10}
                      max={100}
                      value={draft.fundedStage.profitSplitPct}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: {
                            ...p.fundedStage,
                            profitSplitPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-freq">Payout Frequency</Label>
                    <Select
                      value={draft.fundedStage.payoutFrequency}
                      onValueChange={(v) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: { ...p.fundedStage, payoutFrequency: v },
                        }))
                      }
                    >
                      <SelectTrigger id="cw-freq">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Weekly">Weekly</SelectItem>
                        <SelectItem value="Bi-Weekly">Bi-Weekly</SelectItem>
                        <SelectItem value="Monthly">Monthly</SelectItem>
                        <SelectItem value="On-Demand">On-Demand (After Cycle)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-first-delay">First Withdrawal Delay</Label>
                    <Select
                      value={draft.fundedStage.firstWithdrawalDelay}
                      onValueChange={(v) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: { ...p.fundedStage, firstWithdrawalDelay: v },
                        }))
                      }
                    >
                      <SelectTrigger id="cw-first-delay">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="7 days">7 days</SelectItem>
                        <SelectItem value="14 days">14 days</SelectItem>
                        <SelectItem value="21 days">21 days</SelectItem>
                        <SelectItem value="30 days">30 days</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-min-pay">Min Payout Amount ($)</Label>
                    <Input
                      id="cw-min-pay"
                      type="number"
                      min={0}
                      value={draft.fundedStage.minPayoutUsd}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: {
                            ...p.fundedStage,
                            minPayoutUsd: Math.max(0, Number(e.target.value) || 0),
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-first-cap">1st Payout Cap (% of Balance, 0 = none)</Label>
                    <Input
                      id="cw-first-cap"
                      type="number"
                      min={0}
                      max={100}
                      value={draft.fundedStage.firstPayoutCapPct}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: {
                            ...p.fundedStage,
                            firstPayoutCapPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-prof-days">Min Profitable Days for Payout</Label>
                    <Input
                      id="cw-prof-days"
                      type="number"
                      min={0}
                      max={30}
                      value={draft.fundedStage.minProfitableDaysForPayout}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: {
                            ...p.fundedStage,
                            minProfitableDaysForPayout: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-lev">Account Leverage</Label>
                    <Select
                      value={draft.fundedStage.leverage}
                      onValueChange={(v) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: { ...p.fundedStage, leverage: v },
                        }))
                      }
                    >
                      <SelectTrigger id="cw-lev">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1:30">1:30 (Swing / Regulated)</SelectItem>
                        <SelectItem value="1:50">1:50 (Moderate)</SelectItem>
                        <SelectItem value="1:100">1:100 (Standard FX)</SelectItem>
                        <SelectItem value="1:200">1:200 (High Risk)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-lot">Max Lot Size per Trade</Label>
                    <Input
                      id="cw-lot"
                      type="number"
                      min={1}
                      value={draft.fundedStage.maxLotSize}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: {
                            ...p.fundedStage,
                            maxLotSize: Math.max(1, Number(e.target.value) || 1),
                          },
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-3 rounded-lg border p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">Consistency Rule (Best-Day Cap)</p>
                        <p className="text-xs text-muted-foreground">
                          Prevents lottery-style single-day windfalls from qualifying for payout.
                        </p>
                      </div>
                      <Switch
                        checked={draft.fundedStage.consistencyRule}
                        onCheckedChange={(checked) =>
                          updateDraft((p) => ({
                            ...p,
                            fundedStage: { ...p.fundedStage, consistencyRule: checked },
                          }))
                        }
                      />
                    </div>
                    {draft.fundedStage.consistencyRule ? (
                      <div className="flex items-center gap-3 pt-1">
                        <Label htmlFor="cw-cons-pct" className="text-xs whitespace-nowrap">
                          Max Best-Day Share (%)
                        </Label>
                        <Input
                          id="cw-cons-pct"
                          type="number"
                          min={10}
                          max={90}
                          className="h-8 w-24"
                          value={draft.fundedStage.consistencyMaxDayPct}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              fundedStage: {
                                ...p.fundedStage,
                                consistencyMaxDayPct: Math.min(90, Math.max(10, Number(e.target.value) || 35)),
                              },
                            }))
                          }
                        />
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-3 rounded-lg border p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">Allow High-Impact News Trading</p>
                        <p className="text-xs text-muted-foreground">
                          When disabled, enforce an embargo buffer around Tier-1 red-folder events.
                        </p>
                      </div>
                      <Switch
                        checked={draft.fundedStage.allowNewsTrading}
                        onCheckedChange={(checked) =>
                          updateDraft((p) => ({
                            ...p,
                            fundedStage: { ...p.fundedStage, allowNewsTrading: checked },
                          }))
                        }
                      />
                    </div>
                    {!draft.fundedStage.allowNewsTrading ? (
                      <div className="flex items-center gap-3 pt-1">
                        <Label htmlFor="cw-news-mins" className="text-xs whitespace-nowrap">
                          Embargo Window (± mins)
                        </Label>
                        <Input
                          id="cw-news-mins"
                          type="number"
                          min={1}
                          max={30}
                          className="h-8 w-24"
                          value={draft.fundedStage.newsEmbargoMins}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              fundedStage: {
                                ...p.fundedStage,
                                newsEmbargoMins: Math.min(30, Math.max(1, Number(e.target.value) || 2)),
                              },
                            }))
                          }
                        />
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div>
                      <p className="text-sm font-medium">Allow Weekend Holding</p>
                      <p className="text-xs text-muted-foreground">Permit open positions past Friday market close.</p>
                    </div>
                    <Switch
                      checked={draft.fundedStage.allowWeekendHolding}
                      onCheckedChange={(checked) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: { ...p.fundedStage, allowWeekendHolding: checked },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div>
                      <p className="text-sm font-medium">Allow EAs & Copy Trading</p>
                      <p className="text-xs text-muted-foreground">Allow traders to mirror their own accounts or run non-HFT EAs.</p>
                    </div>
                    <Switch
                      checked={draft.fundedStage.allowEaCopy}
                      onCheckedChange={(checked) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: { ...p.fundedStage, allowEaCopy: checked },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div>
                      <p className="text-sm font-medium">Mandatory Stop-Loss on All Orders</p>
                      <p className="text-xs text-muted-foreground">Flag positions opened without a protective stop-loss.</p>
                    </div>
                    <Switch
                      checked={draft.fundedStage.stopLossRequired}
                      onCheckedChange={(checked) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: { ...p.fundedStage, stopLossRequired: checked },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div>
                      <p className="text-sm font-medium">Prohibit HFT, Latency Arb & Martingale</p>
                      <p className="text-xs text-muted-foreground">Standard anti-abuse rule enforced by risk & payout compliance desk.</p>
                    </div>
                    <Switch
                      checked={draft.fundedStage.prohibitHftMartingale}
                      onCheckedChange={(checked) =>
                        updateDraft((p) => ({
                          ...p,
                          fundedStage: { ...p.fundedStage, prohibitHftMartingale: checked },
                        }))
                      }
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* STEP 4: Scaling Plan */}
          {step === 4 ? (
            <Card>
              <CardHeader>
                <CardTitle>Step 5 · Scaling Plan & Ladder Preview</CardTitle>
                <CardDescription>
                  Reward consistently profitable funded traders with larger capital allocations and higher profit splits.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div>
                      <p className="text-sm font-medium">Enable Scaling Plan</p>
                      <p className="text-xs text-muted-foreground">Automatically promote eligible funded accounts.</p>
                    </div>
                    <Switch
                      checked={draft.scalingPlan.enabled}
                      onCheckedChange={(checked) =>
                        updateDraft((p) => ({
                          ...p,
                          scalingPlan: { ...p.scalingPlan, enabled: checked },
                        }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div>
                      <p className="text-sm font-medium">Increase Profit Split on Scale</p>
                      <p className="text-xs text-muted-foreground">Step split +5% each milestone up to max cap.</p>
                    </div>
                    <Switch
                      checked={draft.scalingPlan.increaseSplitOnScale}
                      disabled={!draft.scalingPlan.enabled}
                      onCheckedChange={(checked) =>
                        updateDraft((p) => ({
                          ...p,
                          scalingPlan: { ...p.scalingPlan, increaseSplitOnScale: checked },
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-sc-trig">Trigger Payouts (per Step)</Label>
                    <Input
                      id="cw-sc-trig"
                      type="number"
                      min={1}
                      disabled={!draft.scalingPlan.enabled}
                      value={draft.scalingPlan.triggerPayouts}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          scalingPlan: {
                            ...p.scalingPlan,
                            triggerPayouts: Math.max(1, Math.round(Number(e.target.value) || 1)),
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-sc-pct">Scale Growth per Step (%)</Label>
                    <Input
                      id="cw-sc-pct"
                      type="number"
                      min={5}
                      max={100}
                      disabled={!draft.scalingPlan.enabled}
                      value={draft.scalingPlan.scalePctPerStep}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          scalingPlan: {
                            ...p.scalingPlan,
                            scalePctPerStep: Math.max(1, Number(e.target.value) || 25),
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-sc-max">Max Scaled Capital ($)</Label>
                    <Input
                      id="cw-sc-max"
                      type="number"
                      min={10000}
                      step={50000}
                      disabled={!draft.scalingPlan.enabled}
                      value={draft.scalingPlan.maxScaleAmount}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          scalingPlan: {
                            ...p.scalingPlan,
                            maxScaleAmount: Math.max(0, Number(e.target.value) || 0),
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cw-sc-split">Max Profit Split (%)</Label>
                    <Input
                      id="cw-sc-split"
                      type="number"
                      min={50}
                      max={100}
                      disabled={!draft.scalingPlan.enabled}
                      value={draft.scalingPlan.maxProfitSplitPct}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          scalingPlan: {
                            ...p.scalingPlan,
                            maxProfitSplitPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                          },
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Live Scaling Ladder Preview */}
                <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">Scaling Ladder Preview</p>
                      <p className="text-xs text-muted-foreground">
                        Exact capital &amp; split progression capped at {formatCurrency(draft.scalingPlan.maxScaleAmount)}.
                      </p>
                    </div>
                    <Select
                      value={String(scalingPreviewBaseSize)}
                      onValueChange={(v) => setScalingPreviewBaseSize(Number(v))}
                    >
                      <SelectTrigger className="h-8 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {draft.sizes.map((s) => (
                          <SelectItem key={s.id} value={String(s.size)} className="text-xs">
                            Start {formatCurrency(s.size)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="overflow-x-auto rounded-lg border bg-card">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 text-left">Milestone</th>
                          <th className="px-3 py-2 text-left">Trigger</th>
                          <th className="px-3 py-2 text-right">Account Balance</th>
                          <th className="px-3 py-2 text-right">Profit Split</th>
                          <th className="px-3 py-2 text-right">Cumulative Growth</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {scalingLadder.map((st) => (
                          <tr key={st.stepIndex}>
                            <td className="px-3 py-2 font-semibold">
                              {st.stepIndex === 0 ? "Base" : `Scale Step ${st.stepIndex}`}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">{st.triggerLabel}</td>
                            <td className="px-3 py-2 text-right font-mono font-semibold">
                              {formatCurrency(st.balanceUsd)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">{st.profitSplitPct}%</td>
                            <td className="px-3 py-2 text-right font-mono text-emerald-600 dark:text-emerald-400">
                              +{st.cumulativeGrowthPct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* STEP 5: Add-ons */}
          {step === 5 ? (
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <CardTitle>Step 6 · Checkout Add-ons & AOV Uplift</CardTitle>
                  <CardDescription>
                    Boost average order value with optional flat-fee or percentage-of-ticket upgrades shown at checkout.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  onClick={() =>
                    updateDraft((p) => ({
                      ...p,
                      addOns: [
                        ...p.addOns,
                        {
                          id: makeId("ao"),
                          name: "Custom Add-on",
                          price: 29,
                          pricingMode: "flat_usd",
                          attachRatePct: 12,
                          category: "rules",
                        },
                      ],
                    }))
                  }
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add Custom
                </Button>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    One-Click Standard Prop-Firm Presets
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {STANDARD_ADDON_PRESETS.map((preset) => (
                      <Button
                        key={preset.name}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => addPresetAddOn(preset)}
                      >
                        <Plus className="mr-1 h-3 w-3" />
                        {preset.name} (
                        {preset.pricingMode === "pct_of_fee"
                          ? `+${preset.price}%`
                          : `$${preset.price}`}
                        )
                      </Button>
                    ))}
                  </div>
                </div>

                {draft.addOns.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                    No add-ons configured. Click a preset above or add a custom upgrade to increase checkout AOV.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2.5 text-left">Add-on Name</th>
                          <th className="px-3 py-2.5 text-left">Category</th>
                          <th className="px-3 py-2.5 text-left">Pricing Mode</th>
                          <th className="px-3 py-2.5 text-left">Price / %</th>
                          <th className="px-3 py-2.5 text-left">Est. Attach %</th>
                          <th className="px-3 py-2.5 text-right">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {draft.addOns.map((ao) => (
                          <tr key={ao.id}>
                            <td className="px-3 py-2">
                              <Input
                                value={ao.name}
                                onChange={(e) =>
                                  updateDraft((p) => ({
                                    ...p,
                                    addOns: p.addOns.map((x) =>
                                      x.id === ao.id ? { ...x, name: e.target.value } : x,
                                    ),
                                  }))
                                }
                                className="h-8 min-w-[180px]"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <Select
                                value={ao.category}
                                onValueChange={(v) =>
                                  updateDraft((p) => ({
                                    ...p,
                                    addOns: p.addOns.map((x) =>
                                      x.id === ao.id ? { ...x, category: v as AddOnCategory } : x,
                                    ),
                                  }))
                                }
                              >
                                <SelectTrigger className="h-8 w-28 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="split">Split</SelectItem>
                                  <SelectItem value="payout">Payout</SelectItem>
                                  <SelectItem value="rules">Rules</SelectItem>
                                  <SelectItem value="protection">Protection</SelectItem>
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="px-3 py-2">
                              <Select
                                value={ao.pricingMode}
                                onValueChange={(v) =>
                                  updateDraft((p) => ({
                                    ...p,
                                    addOns: p.addOns.map((x) =>
                                      x.id === ao.id ? { ...x, pricingMode: v as AddOnPricingMode } : x,
                                    ),
                                  }))
                                }
                              >
                                <SelectTrigger className="h-8 w-28 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="flat_usd">Flat USD</SelectItem>
                                  <SelectItem value="pct_of_fee">% of Fee</SelectItem>
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="px-3 py-2">
                              <Input
                                type="number"
                                min={0}
                                value={ao.price}
                                onChange={(e) =>
                                  updateDraft((p) => ({
                                    ...p,
                                    addOns: p.addOns.map((x) =>
                                      x.id === ao.id ? { ...x, price: Math.max(0, Number(e.target.value) || 0) } : x,
                                    ),
                                  }))
                                }
                                className="h-8 w-20"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <Input
                                type="number"
                                min={0}
                                max={100}
                                value={ao.attachRatePct}
                                onChange={(e) =>
                                  updateDraft((p) => ({
                                    ...p,
                                    addOns: p.addOns.map((x) =>
                                      x.id === ao.id
                                        ? {
                                            ...x,
                                            attachRatePct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                                          }
                                        : x,
                                    ),
                                  }))
                                }
                                className="h-8 w-20"
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                onClick={() =>
                                  updateDraft((p) => ({
                                    ...p,
                                    addOns: p.addOns.filter((x) => x.id !== ao.id),
                                  }))
                                }
                                aria-label={`Remove ${ao.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-4 py-3 text-xs">
                  <span className="text-muted-foreground">
                    Estimated blended AOV uplift from configured add-ons:
                  </span>
                  <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    +{formatCurrency(economics.addOnAovUpliftUsd)} / order (ARPU{" "}
                    {formatCurrency(economics.effectiveArpuUsd)})
                  </span>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* STEP 6: Review & Publish */}
          {step === 6 ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Pre-Publish Readiness Audit */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      {blockerCount > 0 ? (
                        <ShieldAlert className="h-4 w-4 text-destructive" />
                      ) : warningCount > 0 ? (
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      )}
                      Pre-Publish Readiness Audit
                    </CardTitle>
                    <CardDescription>
                      Automated commercial, risk, routing, and rule-integrity checks before going live.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {readiness.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-3 rounded-lg border p-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <StatusBadge
                              tone={
                                item.severity === "blocker"
                                  ? "danger"
                                  : item.severity === "warning"
                                    ? "warning"
                                    : "success"
                              }
                            >
                              {item.severity === "blocker"
                                ? "Blocker"
                                : item.severity === "warning"
                                  ? "Warning"
                                  : "Pass"}
                            </StatusBadge>
                            <span className="text-xs font-semibold">{item.title}</span>
                          </div>
                          <p className="text-xs text-muted-foreground">{item.detail}</p>
                        </div>
                        {item.severity !== "pass" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 shrink-0 text-[11px]"
                            onClick={() => setStep(item.step)}
                          >
                            Fix Step {item.step + 1}
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </CardContent>
                </Card>

                {/* Actuarial Forecast per 1,000 Sales */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Actuarial Unit Economics (per 1,000 Sales)
                    </CardTitle>
                    <CardDescription>
                      Modeled using deterministic Monte Carlo simulation across configured phases &amp; drawdown model.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <div className="divide-y rounded-lg border">
                      <div className="flex items-center justify-between px-3 py-2">
                        <span className="text-xs text-muted-foreground">Gross Revenue (Tickets + Add-ons)</span>
                        <span className="font-mono text-xs font-semibold">
                          {formatCurrency(economics.grossRevenuePer1kUsd)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <span className="text-xs text-muted-foreground">Affiliate &amp; PSP Drag (15.5%)</span>
                        <span className="font-mono text-xs text-rose-600 dark:text-rose-400">
                          -{formatCurrency(economics.acquisitionDragPer1kUsd)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <span className="text-xs text-muted-foreground">
                          Est. Funded Payout Liability ({economics.combinedPassRatePct}% pass × {economics.fundedPayoutConversionPct}% payout)
                        </span>
                        <span className="font-mono text-xs text-rose-600 dark:text-rose-400">
                          -{formatCurrency(economics.expectedPayoutLiabilityPer1kUsd)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <span className="text-xs text-muted-foreground">Est. Refundable Fee Liability</span>
                        <span className="font-mono text-xs text-rose-600 dark:text-rose-400">
                          -{formatCurrency(economics.expectedFeeRefundPer1kUsd)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between bg-muted/40 px-3 py-2.5">
                        <span className="text-xs font-bold">Projected Net Margin</span>
                        <span
                          className={cn(
                            "font-mono text-sm font-bold",
                            economics.netMarginPct < 0
                              ? "text-destructive"
                              : economics.netMarginPct < 20
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-emerald-600 dark:text-emerald-400",
                          )}
                        >
                          {formatCurrency(economics.netMarginPer1kUsd)} ({economics.netMarginPct}%)
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        Break-even pass rate:{" "}
                        <strong className="text-foreground">{economics.breakEvenPassRatePct}%</strong>
                      </span>
                      <StatusBadge
                        tone={
                          economics.healthBand === "healthy"
                            ? "success"
                            : economics.healthBand === "unprofitable"
                              ? "danger"
                              : "warning"
                        }
                      >
                        Model: {economics.healthBand.toUpperCase()}
                      </StatusBadge>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Complete Program Summary */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Program Configuration Summary</CardTitle>
                  <CardDescription>
                    Publishing writes this template to the prop-firm catalog and syncs every tier into the Trader Portal.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1 rounded-lg border p-3">
                    <p className="font-semibold text-foreground">Identity &amp; Routing</p>
                    <p>{draft.name}</p>
                    <p className="text-muted-foreground">
                      {draft.type} · {formatDrawdownModel(draft.drawdownModel)}
                    </p>
                    <p className="text-muted-foreground">{draft.platforms.join(", ")}</p>
                  </div>
                  <div className="space-y-1 rounded-lg border p-3">
                    <p className="font-semibold text-foreground">Capital Tiers ({draft.sizes.length})</p>
                    {draft.sizes.slice(0, 4).map((s) => (
                      <p key={s.id} className="text-muted-foreground">
                        {formatCurrency(s.size)} — {formatCurrency(s.price)} ({s.split}%)
                      </p>
                    ))}
                    {draft.sizes.length > 4 ? (
                      <p className="text-muted-foreground">+{draft.sizes.length - 4} more tiers</p>
                    ) : null}
                  </div>
                  <div className="space-y-1 rounded-lg border p-3">
                    <p className="font-semibold text-foreground">Funded Stage</p>
                    <p className="text-muted-foreground">
                      {draft.fundedStage.profitSplitPct}% split · {draft.fundedStage.payoutFrequency}
                    </p>
                    <p className="text-muted-foreground">
                      First payout: {draft.fundedStage.firstWithdrawalDelay} · Min{" "}
                      {formatCurrency(draft.fundedStage.minPayoutUsd)}
                    </p>
                    <p className="text-muted-foreground">
                      {draft.fundedStage.consistencyRule
                        ? `Consistency ${draft.fundedStage.consistencyMaxDayPct}%`
                        : "No consistency cap"}{" "}
                      ·{" "}
                      {draft.fundedStage.allowNewsTrading
                        ? "News allowed"
                        : `News ±${draft.fundedStage.newsEmbargoMins}m`}
                    </p>
                  </div>
                  <div className="space-y-1 rounded-lg border p-3">
                    <p className="font-semibold text-foreground">Scaling &amp; Add-ons</p>
                    <p className="text-muted-foreground">
                      {draft.scalingPlan.enabled
                        ? `+${draft.scalingPlan.scalePctPerStep}% every ${draft.scalingPlan.triggerPayouts} payouts (cap ${formatCurrency(draft.scalingPlan.maxScaleAmount)})`
                        : "Scaling disabled"}
                    </p>
                    <p className="text-muted-foreground">{draft.addOns.length} optional add-ons</p>
                    <p className="text-muted-foreground">
                      {draft.feeRefundableOnFirstPayout ? "Fee refundable" : "Fee non-refundable"}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Recently Published Templates */}
              {publishedTemplates.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Recently Published Templates</CardTitle>
                    <CardDescription>Clone any live program to launch a seasonal variant or regional edition.</CardDescription>
                  </CardHeader>
                  <CardContent className="divide-y rounded-lg border p-0">
                    {publishedTemplates.slice(0, 5).map((t) => (
                      <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                        <div>
                          <p className="font-semibold text-foreground">{t.name}</p>
                          <p className="text-muted-foreground">
                            {t.type} · {t.drawdownModel.replace(/_/g, " ")} · {t.sizes.length} tiers · by{" "}
                            {t.publishedBy}
                          </p>
                        </div>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleCloneTemplate(t.id)}>
                          <Copy className="mr-1 h-3 w-3" />
                          Clone into Wizard
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Inline Step Validation Alert */}
        {stepErrors.length > 0 ? (
          <div
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
          >
            <p className="font-semibold">Fix before continuing:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {stepErrors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Wizard Footer Navigation */}
        <div className="flex items-center justify-between rounded-xl border bg-muted/40 px-4 py-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Back
          </Button>
          <span className="text-xs font-medium text-muted-foreground">
            Step {step + 1} of {WIZARD_STEPS.length} · {WIZARD_STEPS[step]}
          </span>
          {step < WIZARD_STEPS.length - 1 ? (
            <Button
              type="button"
              size="sm"
              disabled={stepErrors.length > 0}
              onClick={() => setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1))}
            >
              Next Step
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={!canCreate || blockerCount > 0}
              onClick={handlePublish}
            >
              <Rocket className="mr-1.5 h-3.5 w-3.5" />
              Publish Challenge Template
            </Button>
          )}
        </div>
      </PageContent>
      </div>

      {/* Interactive Trader Checkout Preview Dialog */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Trader Checkout Preview</DialogTitle>
            <DialogDescription>
              Interactive simulation of the Trader Portal catalog &amp; checkout card using your live draft configuration.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border bg-muted/30 p-4">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-foreground">{draft.name || "Untitled Challenge"}</h3>
                <p className="text-xs text-muted-foreground">{draft.description}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {draft.platforms.map((p) => (
                    <Badge key={p} variant="outline" className="text-[10px]">
                      {p}
                    </Badge>
                  ))}
                  <Badge variant="secondary" className="text-[10px]">
                    {draft.feeRefundableOnFirstPayout ? "Fee Refundable" : "Non-Refundable"}
                  </Badge>
                </div>
              </div>
              <StatusBadge tone="info">{formatDrawdownModel(draft.drawdownModel)}</StatusBadge>
            </div>

            {/* Tier Picker */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Select Account Size
              </Label>
              <div className="flex flex-wrap gap-2">
                {draft.sizes.map((s) => (
                  <Button
                    key={s.id}
                    type="button"
                    size="sm"
                    variant={previewSizeId === s.id ? "default" : "outline"}
                    onClick={() => setPreviewSizeId(s.id)}
                  >
                    {formatCurrency(s.size)} · {formatCurrency(s.price)}
                  </Button>
                ))}
              </div>
            </div>

            {/* Add-on Cart Checkboxes */}
            {draft.addOns.length > 0 ? (
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Optional Checkout Add-ons
                </Label>
                <div className="space-y-2">
                  {draft.addOns.map((ao) => {
                    const checked = previewAddOnIds.includes(ao.id);
                    const tier = draft.sizes.find((s) => s.id === previewSizeId) ?? draft.sizes[0];
                    const aoUsd =
                      ao.pricingMode === "pct_of_fee"
                        ? ((tier?.price ?? 0) * ao.price) / 100
                        : ao.price;
                    return (
                      <label
                        key={ao.id}
                        className="flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs hover:bg-muted/40"
                      >
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(val) =>
                              setPreviewAddOnIds((prev) =>
                                val ? [...prev, ao.id] : prev.filter((id) => id !== ao.id),
                              )
                            }
                          />
                          <span className="font-medium">{ao.name}</span>
                          {ao.pricingMode === "pct_of_fee" ? (
                            <Badge variant="outline" className="text-[10px]">
                              +{ao.price}%
                            </Badge>
                          ) : null}
                        </div>
                        <span className="font-mono font-semibold">+{formatCurrency(aoUsd)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Live Price & Rule Summary */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border bg-card p-4 sm:grid-cols-4">
              <div>
                <p className="text-[10px] uppercase text-muted-foreground">Phase 1 Target</p>
                <p className="text-sm font-bold">
                  {draft.type === "instant" ? "None" : `${primaryPhase.target}%`}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-muted-foreground">Daily / Max DD</p>
                <p className="text-sm font-bold">
                  {primaryPhase.daily}% / {primaryPhase.overall}%
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-muted-foreground">Effective Split</p>
                <p className="text-sm font-bold">{previewResult.effectiveProfitSplit}%</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-muted-foreground">Checkout Total</p>
                <p className="text-sm font-bold text-primary">
                  {formatCurrency(previewResult.grandTotal)}
                </p>
              </div>
            </div>
          </div>

          <DialogFooter>
            <span className="mr-auto text-xs text-muted-foreground">{previewResult.feeRefundLabel}</span>
            <Button onClick={() => setPreviewOpen(false)}>Close Preview</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
