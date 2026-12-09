"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Command,
  ExternalLink,
  History,
  Play,
  RotateCcw,
  Search,
  SendHorizontal,
  ShieldAlert,
  Sparkles,
  Terminal,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import {
  clearCopilotHistoryForRole,
  getCopilotHistorySnapshot,
  getCopilotHistoryVersion,
  getCopilotModesForRole,
  getUserStoriesForRole,
  planCopilotPrompt,
  recordCopilotRun,
  setCopilotRunFeedback,
  subscribeCopilotHistory,
  togglePinnedCopilotPrompt,
  type CopilotHistoryState,
  type CopilotImpactLevel,
  type CopilotModeId,
  type CopilotPlan,
  type CopilotPlanningContext,
  type CopilotRole,
  type CopilotRunRecord,
  type CopilotUserStory,
} from "@pfaas/platform-core";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "../ui/sheet";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";

export interface CopilotExecutionOutcome {
  ok: boolean;
  headline: string;
  detail: string;
  metrics?: Array<{ label: string; value: string }>;
  sourcesChecked?: string[];
  destinationLabel?: string;
  destinationTarget?: string;
}

export interface CopilotContextSelector {
  id: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  modes?: CopilotModeId[];
}

export interface CopilotLiveSnapshot {
  title: string;
  subtitle?: string;
  freshnessLabel: string;
  metrics: Array<{
    label: string;
    value: string;
    tone?: "default" | "positive" | "warning" | "danger";
  }>;
}

export interface CopilotBriefingItem {
  id: string;
  timeLabel: string;
  dateLabel?: string;
  category: string;
  badgeText: string;
  badgeTone?: "high" | "medium" | "low";
  title: string;
  meta: string;
  actionLabel: string;
  actionPrompt: string;
}

export interface CopilotBriefingView {
  title: string;
  subtitle: string;
  searchPlaceholder: string;
  sourceLabel?: string;
  categories: string[];
  items: CopilotBriefingItem[];
  externalLabel?: string;
  externalTarget?: string;
}

export interface AiCopilotSurfaceProps {
  role: CopilotRole;
  roleLabel: string;
  headline: string;
  description: string;
  contextChips: Array<{ label: string; value: string }>;
  planningContext: CopilotPlanningContext;
  contextSelectors?: CopilotContextSelector[];
  liveSnapshots?: Partial<Record<CopilotModeId, CopilotLiveSnapshot>>;
  briefingView?: CopilotBriefingView;
  onExecutePlan: (
    plan: CopilotPlan,
    editedValues: Record<string, string | number | boolean>,
  ) => CopilotExecutionOutcome;
  onNavigateDestination: (
    target: string,
    plan?: CopilotPlan,
    editedValues?: Record<string, string | number | boolean>,
  ) => void;
  compact?: boolean;
  onCloseAfterNavigate?: () => void;
}

const IMPACT_META: Record<
  CopilotImpactLevel,
  { label: string; className: string }
> = {
  read_only: {
    label: "Safe Inspection",
    className: "text-emerald-700 dark:text-emerald-300",
  },
  operational: {
    label: "Live Action",
    className: "text-amber-700 dark:text-amber-300",
  },
  high_impact: {
    label: "Confirmation Gate",
    className: "text-destructive",
  },
};

function useCopilotHistoryStore(): CopilotHistoryState {
  const version = useSyncExternalStore(
    subscribeCopilotHistory,
    getCopilotHistoryVersion,
    getCopilotHistoryVersion,
  );
  return useMemo(() => {
    void version;
    return getCopilotHistorySnapshot();
  }, [version]);
}

function buildEditedMap(plan: CopilotPlan | null): Record<string, string | number | boolean> {
  if (!plan) return {};
  const map: Record<string, string | number | boolean> = {};
  for (const param of plan.parameters) {
    map[param.key] = param.value;
  }
  return map;
}

export function AiCopilotSurface({
  role,
  roleLabel,
  headline,
  description,
  contextChips,
  planningContext,
  contextSelectors,
  liveSnapshots,
  briefingView,
  onExecutePlan,
  onNavigateDestination,
  compact = false,
  onCloseAfterNavigate,
}: AiCopilotSurfaceProps) {
  const modes = useMemo(() => getCopilotModesForRole(role), [role]);
  const stories = useMemo(() => getUserStoriesForRole(role), [role]);
  const categories = useMemo(
    () => ["All", ...Array.from(new Set(stories.map((s) => s.category)))],
    [stories],
  );

  const history = useCopilotHistoryStore();
  const roleRuns = useMemo(
    () => history.runs.filter((r) => r.role === role),
    [history.runs, role],
  );
  const rolePins = useMemo(
    () => history.pinnedPrompts.filter((p) => p.role === role),
    [history.pinnedPrompts, role],
  );

  const [activeMode, setActiveMode] = useState<CopilotModeId>("chat");
  const activeModeDef = useMemo(
    () => modes.find((m) => m.id === activeMode) ?? modes[0]!,
    [modes, activeMode],
  );

  const [promptInput, setPromptInput] = useState<string>(stories[0]?.samplePrompt ?? "");
  const [submittedPrompt, setSubmittedPrompt] = useState<string>(
    stories[0]?.samplePrompt ?? "",
  );
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [activePlan, setActivePlan] = useState<CopilotPlan>(() =>
    planCopilotPrompt(role, stories[0]?.samplePrompt ?? "", {
      ...planningContext,
      mode: "chat",
    }),
  );
  const [paramValues, setParamValues] = useState<Record<string, string | number | boolean>>(() =>
    buildEditedMap(
      planCopilotPrompt(role, stories[0]?.samplePrompt ?? "", {
        ...planningContext,
        mode: "chat",
      }),
    ),
  );
  const [confirmChecked, setConfirmChecked] = useState<boolean>(false);
  const [lastOutcome, setLastOutcome] = useState<CopilotExecutionOutcome | null>(null);
  const [lastRunId, setLastRunId] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<"up" | "down" | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState<boolean>(false);

  // Inline briefing drill-down view (Economic Calendar / Risk & Payout Queues / Fleet Alerts)
  const [showBriefingExplorer, setShowBriefingExplorer] = useState<boolean>(false);
  const [briefingSearch, setBriefingSearch] = useState<string>("");
  const [briefingCategory, setBriefingCategory] = useState<string>(
    briefingView?.categories[0] ?? "All",
  );

  const analyzePromptText = useCallback(
    (text: string, overrideMode?: CopilotModeId) => {
      const targetMode = overrideMode ?? activeMode;
      const nextPlan = planCopilotPrompt(role, text, {
        ...planningContext,
        mode: targetMode,
      });
      setPromptInput(text);
      setSubmittedPrompt(text.trim() || nextPlan.title);
      setActivePlan(nextPlan);
      setParamValues(buildEditedMap(nextPlan));
      setConfirmChecked(false);
      setLastOutcome(null);
      setLastRunId(null);
      setFeedbackNotice(null);
      setShowBriefingExplorer(false);
    },
    [role, planningContext, activeMode],
  );

  const handleSelectMode = (modeId: CopilotModeId) => {
    setActiveMode(modeId);
    const modeDef = modes.find((m) => m.id === modeId);
    if (modeId === "briefing" && briefingView) {
      setBriefingCategory(briefingView.categories[0] ?? "All");
    }
    if (modeDef) {
      analyzePromptText(modeDef.defaultPrompt, modeId);
    }
  };

  const handleParamChange = (key: string, value: string | number | boolean) => {
    setParamValues((prev) => ({ ...prev, [key]: value }));
  };

  const slashSuggestions = useMemo(() => {
    const trimmed = promptInput.trim().toLowerCase();
    if (!trimmed.startsWith("/")) return [];
    return stories.filter(
      (s) =>
        s.slashCommand.toLowerCase().includes(trimmed) ||
        s.title.toLowerCase().includes(trimmed),
    );
  }, [promptInput, stories]);

  const filteredStories = useMemo(() => {
    if (selectedCategory === "All") return stories;
    return stories.filter((s) => s.category === selectedCategory);
  }, [stories, selectedCategory]);

  const filteredBriefingItems = useMemo(() => {
    if (!briefingView) return [];
    const q = briefingSearch.trim().toLowerCase();
    return briefingView.items.filter((item) => {
      if (briefingCategory === "High Impact") {
        if (item.badgeTone !== "high") return false;
      } else if (briefingCategory !== "All" && item.category !== briefingCategory) {
        return false;
      }
      if (!q) return true;
      return `${item.title} ${item.meta} ${item.badgeText} ${item.category}`
        .toLowerCase()
        .includes(q);
    });
  }, [briefingView, briefingCategory, briefingSearch]);

  const isPinned = useMemo(
    () =>
      rolePins.some(
        (p) => p.prompt.toLowerCase() === promptInput.trim().toLowerCase(),
      ),
    [rolePins, promptInput],
  );

  const visibleSelectors = useMemo(
    () =>
      (contextSelectors ?? []).filter(
        (sel) => !sel.modes || sel.modes.includes(activeMode),
      ),
    [contextSelectors, activeMode],
  );

  const activeLiveSnapshot = liveSnapshots?.[activeMode];

  const handleRun = () => {
    if (!activePlan.matched) return;
    if (activePlan.requiresConfirmation && !confirmChecked) return;

    const outcome = onExecutePlan(activePlan, paramValues);
    setLastOutcome(outcome);
    setFeedbackNotice(null);
    const saved = recordCopilotRun({
      role,
      mode: activeMode,
      prompt: promptInput.trim() || activePlan.rawPrompt,
      intentId: activePlan.intentId,
      title: activePlan.title,
      status: outcome.ok ? "completed" : "blocked",
      impact: activePlan.impact,
      resultHeadline: outcome.headline,
      resultDetail: outcome.detail,
      metrics: outcome.metrics,
      sourcesChecked: outcome.sourcesChecked ?? activePlan.sourcesChecked,
      destinationLabel: outcome.destinationLabel ?? activePlan.destinationLabel,
      destinationTarget: outcome.destinationTarget ?? activePlan.destinationTarget,
    });
    setLastRunId(saved.id);
  };

  const handleFeedback = (vote: "up" | "down") => {
    setFeedbackNotice(vote);
    if (lastRunId) {
      setCopilotRunFeedback(lastRunId, vote);
    }
  };

  const handleNavigate = (target: string) => {
    onNavigateDestination(target, activePlan, paramValues);
    onCloseAfterNavigate?.();
  };

  const formatTimestamp = (iso: string): string => {
    try {
      const dt = new Date(iso);
      return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  };

  const visibleSteps = activePlan.steps.map((step, idx) => {
    if (!lastOutcome) return step;
    if (lastOutcome.ok) {
      return { ...step, status: "completed" as const };
    }
    return {
      ...step,
      status: idx === activePlan.steps.length - 1 ? ("blocked" as const) : ("completed" as const),
    };
  });

  const destTarget = lastOutcome?.destinationTarget ?? activePlan.destinationTarget;
  const destLabel = lastOutcome?.destinationLabel ?? activePlan.destinationLabel;
  const effectiveSources = lastOutcome?.sourcesChecked ?? activePlan.sourcesChecked;

  return (
    <div className={cn("min-w-0 max-w-full space-y-5 overflow-x-hidden", compact && "space-y-4")}>
      {/* Header + Top Context Summary */}
      <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/80 bg-card p-4 sm:p-5">
        <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span>{roleLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{activeModeDef.label}</span>
              {activeModeDef.freshnessNote ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-foreground/80">{activeModeDef.freshnessNote}</span>
                </>
              ) : null}
            </div>
            <h1
              className={cn(
                "font-serif font-semibold tracking-tight text-foreground",
                compact ? "text-lg" : "text-2xl",
              )}
            >
              {headline}
            </h1>
            <p className="max-w-2xl text-xs text-muted-foreground sm:text-sm">
              {description}
            </p>
          </div>

          {!compact && contextChips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-4 border-t border-border/60 pt-2 sm:border-t-0 sm:pt-0">
              {contextChips.map((chip) => (
                <div key={chip.label} className="min-w-0 text-left sm:text-right">
                  <div className="text-[11px] text-muted-foreground">{chip.label}</div>
                  <div className="font-mono text-sm font-semibold tabular-nums text-foreground">
                    {chip.value}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Context Selector Bar (Bynix-style Account / Market / Tenant Picker) */}
        {visibleSelectors.length > 0 ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 border-t border-border/60 pt-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              {visibleSelectors.map((sel) => (
                <div key={sel.id} className="flex min-w-0 items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    {sel.label}
                  </span>
                  <Select value={sel.value} onValueChange={sel.onChange}>
                    <SelectTrigger
                      aria-label={sel.label}
                      className="h-8 min-w-[140px] max-w-full bg-background text-xs font-medium"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {sel.options.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value} className="text-xs">
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
            {activeModeDef.freshnessNote ? (
              <span className="text-[11px] text-muted-foreground">
                {activeModeDef.freshnessNote}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Live Data Snapshot Strip (Market Quote / Account / Firm / Tenant Telemetry) */}
        {activeLiveSnapshot ? (
          <div className="min-w-0 rounded-lg border border-border/70 bg-muted/25 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
              <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-foreground">
                <Activity className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="truncate">{activeLiveSnapshot.title}</span>
                {activeLiveSnapshot.subtitle ? (
                  <span className="font-normal text-muted-foreground">
                    · {activeLiveSnapshot.subtitle}
                  </span>
                ) : null}
              </div>
              <span className="text-[11px] font-medium text-muted-foreground">
                {activeLiveSnapshot.freshnessLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 border-t border-border/50 pt-2 sm:grid-cols-4">
              {activeLiveSnapshot.metrics.map((m) => (
                <div key={m.label} className="min-w-0">
                  <div className="truncate text-[11px] text-muted-foreground">{m.label}</div>
                  <div
                    className={cn(
                      "truncate font-mono text-xs font-semibold tabular-nums",
                      m.tone === "positive"
                        ? "text-emerald-700 dark:text-emerald-300"
                        : m.tone === "warning"
                          ? "text-amber-700 dark:text-amber-300"
                          : m.tone === "danger"
                            ? "text-destructive"
                            : "text-foreground",
                    )}
                  >
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Role Mode Switcher (AI Chat / Analyze / Market News or Queue / Review) */}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="tablist" aria-label="Copilot modes">
            {modes.map((mode) => {
              const selected = activeMode === mode.id && !showBriefingExplorer;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setShowBriefingExplorer(false);
                    handleSelectMode(mode.id);
                  }}
                  className={cn(
                    "whitespace-nowrap shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium transition",
                    selected
                      ? "border-primary bg-primary/10 text-primary shadow-xs"
                      : "border-transparent bg-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          {briefingView && activeMode === "briefing" ? (
            <Button
              type="button"
              variant={showBriefingExplorer ? "default" : "outline"}
              size="sm"
              className="h-8 shrink-0 gap-1.5 text-xs"
              onClick={() => setShowBriefingExplorer((v) => !v)}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>
                {showBriefingExplorer
                  ? "Back to discussion"
                  : activeModeDef.briefingActionLabel ?? briefingView.title}
              </span>
            </Button>
          ) : null}
        </div>

        {/* Inline Schedule / Queue Sub-View (Inspired by Bynix Economic Calendar View) */}
        {showBriefingExplorer && briefingView ? (
          <div className="min-w-0 space-y-3 border-t border-border/70 pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Calendar className="h-4 w-4 text-primary" />
                  <span>{briefingView.title}</span>
                </div>
                <p className="text-xs text-muted-foreground">{briefingView.subtitle}</p>
              </div>
              {briefingView.externalTarget ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => handleNavigate(briefingView.externalTarget!)}
                >
                  <span>{briefingView.externalLabel ?? "Open Full View"}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={briefingSearch}
                  onChange={(e) => setBriefingSearch(e.target.value)}
                  placeholder={briefingView.searchPlaceholder}
                  className="h-8 bg-background pl-8 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {briefingView.categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setBriefingCategory(cat)}
                    className={cn(
                      "whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-medium transition",
                      briefingCategory === cat
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border/70 bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border/80 bg-background">
              {filteredBriefingItems.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                  No matching schedule or queue entries found. Clear search or switch filter tabs.
                </p>
              ) : (
                filteredBriefingItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex min-w-0 flex-col justify-between gap-2 px-3.5 py-2.5 transition hover:bg-muted/40 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="w-20 shrink-0 text-[11px] font-mono tabular-nums text-foreground">
                        <div className="font-semibold">{item.timeLabel}</div>
                        {item.dateLabel ? (
                          <div className="text-[10px] text-muted-foreground">{item.dateLabel}</div>
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={cn(
                              "font-semibold",
                              item.badgeTone === "high"
                                ? "text-destructive"
                                : item.badgeTone === "medium"
                                  ? "text-amber-700 dark:text-amber-300"
                                  : "text-emerald-700 dark:text-emerald-300",
                            )}
                          >
                            {item.badgeText}
                          </span>
                          <span aria-hidden="true" className="text-muted-foreground">·</span>
                          <span className="truncate font-semibold text-foreground">{item.title}</span>
                        </div>
                        <p className="truncate text-[11px] text-muted-foreground">{item.meta}</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 shrink-0 gap-1 self-start text-[11px] sm:self-center"
                      onClick={() => analyzePromptText(item.actionPrompt)}
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowRight className="h-3 w-3" />
                    </Button>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => setShowBriefingExplorer(false)}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to discussion</span>
              </Button>
              {briefingView.sourceLabel ? (
                <span className="text-[11px] text-muted-foreground">
                  {briefingView.sourceLabel}
                </span>
              ) : null}
            </div>
          </div>
        ) : (
          /* Unified Bynix-Style Prompt Composer Box */
          <div className="relative space-y-2">
            <div className="rounded-xl border border-border/90 bg-background p-3 focus-within:border-primary/60">
              <Textarea
                aria-label="Prompt command input"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    analyzePromptText(promptInput);
                  }
                }}
                rows={compact ? 2 : 2}
                placeholder={activeModeDef.placeholder}
                className="min-h-[60px] resize-none border-0 bg-transparent p-0 text-sm leading-relaxed shadow-none focus-visible:ring-0"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span>{activeModeDef.footerStatus}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Terminal className="h-3 w-3" />
                    Type <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground">/</code>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {promptInput.trim() ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1.5 px-2.5 text-xs"
                      onClick={() =>
                        togglePinnedCopilotPrompt({
                          role,
                          label: activePlan.matched ? activePlan.title : promptInput.slice(0, 36),
                          prompt: promptInput,
                        })
                      }
                    >
                      <Bookmark className={cn("h-3.5 w-3.5", isPinned && "fill-current text-primary")} />
                      <span>{isPinned ? "Saved" : "Save"}</span>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1.5 px-3 text-xs font-medium"
                    onClick={() => analyzePromptText(promptInput)}
                    aria-label="Build Action Plan"
                  >
                    <span>Build Action Plan</span>
                    <SendHorizontal className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
              <span>{activeModeDef.guardrail}</span>
              <span>Press <kbd className="rounded border bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground">⌘Enter</kbd> to send</span>
            </div>

            {/* Slash Autocomplete Pop-In */}
            {slashSuggestions.length > 0 ? (
              <div className="min-w-0 overflow-hidden rounded-lg border border-border bg-popover p-1.5 shadow-md">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Matching Role Commands
                </div>
                <div className="divide-y divide-border/50">
                  {slashSuggestions.slice(0, 5).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => analyzePromptText(item.samplePrompt)}
                      className="flex w-full min-w-0 items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-xs transition hover:bg-muted"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <code className="font-mono text-[11px] font-semibold text-primary">
                            {item.slashCommand}
                          </code>
                          <span className="truncate font-medium text-foreground">
                            {item.title}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {item.samplePrompt}
                        </p>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Saved Workflow Shortcuts */}
            {rolePins.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-medium text-muted-foreground">Saved:</span>
                {rolePins.slice(0, 4).map((pin) => (
                  <button
                    key={pin.id}
                    type="button"
                    onClick={() => analyzePromptText(pin.prompt)}
                    className="rounded-md border border-border/80 bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground transition hover:border-primary/50 hover:bg-muted"
                  >
                    {pin.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Main Split: Conversational Action Plan + Outcome (Left) / Role Stories & Run Audit (Right) */}
      <div className={cn("grid min-w-0 grid-cols-1 gap-5", !compact && "lg:grid-cols-12")}>
        {/* Left: Conversational Prompt Thread & Execution Panel */}
        <div className={cn("min-w-0 space-y-4", !compact && "lg:col-span-7")}>
          {activePlan.matched ? (
            <Card className="min-w-0 overflow-hidden border-border/80">
              <CardHeader className="min-w-0 grid-cols-1 space-y-2 pb-3">
                {/* User Turn Echo */}
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2 text-xs text-muted-foreground">
                  <span className="min-w-0 max-w-full truncate italic text-foreground/80">
                    &ldquo;{submittedPrompt}&rdquo;
                  </span>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums">
                    {activePlan.confidence}% match
                  </span>
                </div>

                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2 pt-0.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    {/* Zero-Pill Typographic Metadata */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <code className="font-mono font-semibold text-primary">
                        {activePlan.slashCommand}
                      </code>
                      <span aria-hidden="true">·</span>
                      <span>{activePlan.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className={cn("font-medium", IMPACT_META[activePlan.impact].className)}>
                        {IMPACT_META[activePlan.impact].label}
                      </span>
                    </div>
                    <CardTitle className="break-words text-base font-semibold">
                      {activePlan.title}
                    </CardTitle>
                  </div>
                </div>
                <CardDescription className="break-words text-xs leading-relaxed">
                  {activePlan.summary}
                </CardDescription>

                {/* Bynix-style Collapsible Sources Provenance Strip */}
                {effectiveSources.length > 0 ? (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setSourcesOpen((s) => !s)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground transition hover:text-foreground"
                    >
                      <span>Sources checked ({effectiveSources.length})</span>
                      {sourcesOpen ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </button>
                    {sourcesOpen ? (
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-foreground/80">
                        {effectiveSources.map((src) => (
                          <span key={src} className="inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            <span>{src}</span>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </CardHeader>

              <CardContent className="min-w-0 space-y-4">
                {/* Editable Parameter Inputs (Flat surface contrast, no nested bordered clutter) */}
                {activePlan.parameters.length > 0 ? (
                  <div className="min-w-0 space-y-3 rounded-lg bg-muted/40 p-3.5">
                    <div className="text-xs font-semibold text-foreground">
                      Review & Adjust Task Parameters
                    </div>
                    <div className={cn("grid min-w-0 grid-cols-1 gap-3", !compact && "sm:grid-cols-2")}>
                      {activePlan.parameters.map((param) => {
                        const val = paramValues[param.key] ?? param.value;
                        if (param.type === "boolean") {
                          return (
                            <div
                              key={param.key}
                              className={cn(
                                "flex min-w-0 items-center justify-between gap-3 rounded-md border border-border/60 bg-background px-3 py-2",
                                !compact && "sm:col-span-2",
                              )}
                            >
                              <Label
                                htmlFor={`param-${param.key}`}
                                className="min-w-0 flex-1 break-words text-xs font-medium leading-snug"
                              >
                                {param.label}
                              </Label>
                              <Switch
                                id={`param-${param.key}`}
                                checked={Boolean(val)}
                                onCheckedChange={(checked) => handleParamChange(param.key, checked)}
                                className="shrink-0"
                              />
                            </div>
                          );
                        }
                        if (param.type === "select" && param.options) {
                          return (
                            <div key={param.key} className="min-w-0 space-y-1.5">
                              <Label htmlFor={`param-${param.key}`} className="block break-words text-xs font-medium">
                                {param.label}
                              </Label>
                              <Select
                                value={String(val)}
                                onValueChange={(nextVal) => handleParamChange(param.key, nextVal)}
                              >
                                <SelectTrigger id={`param-${param.key}`} className="h-9 w-full min-w-0 bg-background text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {param.options.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value} className="text-xs">
                                      {opt.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          );
                        }
                        if (param.type === "number") {
                          return (
                            <div key={param.key} className="min-w-0 space-y-1.5">
                              <Label htmlFor={`param-${param.key}`} className="block break-words text-xs font-medium">
                                {param.label}
                                {param.unit ? ` (${param.unit})` : ""}
                              </Label>
                              <Input
                                id={`param-${param.key}`}
                                type="number"
                                min={param.min}
                                max={param.max}
                                step={param.step ?? 1}
                                value={Number(val)}
                                onChange={(e) =>
                                  handleParamChange(param.key, Number(e.target.value) || 0)
                                }
                                className="h-9 w-full min-w-0 bg-background font-mono text-xs tabular-nums"
                              />
                            </div>
                          );
                        }
                        return (
                          <div
                            key={param.key}
                            className={cn("min-w-0 space-y-1.5", !compact && "sm:col-span-2")}
                          >
                            <Label htmlFor={`param-${param.key}`} className="block break-words text-xs font-medium">
                              {param.label}
                            </Label>
                            <Input
                              id={`param-${param.key}`}
                              value={String(val)}
                              onChange={(e) => handleParamChange(param.key, e.target.value)}
                              className="h-9 w-full min-w-0 bg-background text-xs"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Execution Checklist (Hairline dividers instead of card-in-card nesting) */}
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <div className="text-xs font-semibold text-foreground">
                    Execution Plan ({visibleSteps.length} steps)
                  </div>
                  <div className="divide-y divide-border/50">
                    {visibleSteps.map((step, index) => (
                      <div key={step.id} className="flex items-start gap-2.5 py-2">
                        <div className="mt-0.5 shrink-0">
                          {step.status === "completed" ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          ) : step.status === "blocked" ? (
                            <AlertTriangle className="h-4 w-4 text-destructive" />
                          ) : (
                            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-muted font-mono text-[10px] font-semibold text-foreground">
                              {index + 1}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-foreground">
                            {step.title}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {step.detail}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* High-Impact Confirmation Gate */}
                {activePlan.requiresConfirmation ? (
                  <div className="flex min-w-0 items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                    <Checkbox
                      id="copilot-safety-confirm"
                      checked={confirmChecked}
                      onCheckedChange={(checked) => setConfirmChecked(checked === true)}
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <Label
                        htmlFor="copilot-safety-confirm"
                        className="flex flex-wrap items-center gap-1.5 break-words text-xs font-semibold text-destructive"
                      >
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        <span>Confirmation Required Before Running</span>
                      </Label>
                      <p className="break-words text-[11px] leading-relaxed text-muted-foreground">
                        {activePlan.confirmationPrompt}
                      </p>
                    </div>
                  </div>
                ) : null}

                {/* Primary Run Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleRun}
                    disabled={activePlan.requiresConfirmation && !confirmChecked}
                    className="gap-1.5 text-xs font-semibold"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Execute Task Now
                  </Button>
                  {destTarget ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="max-w-full gap-1.5 text-xs"
                      onClick={() => handleNavigate(destTarget)}
                    >
                      <span className="truncate">{destLabel}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </Button>
                  ) : null}
                </div>

                {/* Execution Result Summary + Tabular Metrics + Bynix Feedback Loop */}
                {lastOutcome ? (
                  <div
                    className={cn(
                      "min-w-0 space-y-3 rounded-lg border p-3.5",
                      lastOutcome.ok
                        ? "border-emerald-600/30 bg-emerald-500/10"
                        : "border-destructive/40 bg-destructive/10",
                    )}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-start gap-1.5 text-xs font-semibold text-foreground">
                        {lastOutcome.ok ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                        )}
                        <span className="min-w-0 break-words">{lastOutcome.headline}</span>
                      </div>
                      <p className="break-words text-xs text-muted-foreground">
                        {lastOutcome.detail}
                      </p>
                    </div>

                    {lastOutcome.metrics && lastOutcome.metrics.length > 0 ? (
                      <div className="grid grid-cols-2 gap-3 border-t border-border/50 pt-2.5 sm:grid-cols-4">
                        {lastOutcome.metrics.map((m) => (
                          <div key={m.label} className="min-w-0">
                            <div className="truncate text-[10px] text-muted-foreground">{m.label}</div>
                            <div className="truncate font-mono text-xs font-semibold tabular-nums text-foreground">
                              {m.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {/* Follow-up Prompts & Feedback Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px]">
                      {activePlan.followUpPrompts.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-muted-foreground">Next:</span>
                          {activePlan.followUpPrompts.map((fu) => (
                            <button
                              key={fu.label}
                              type="button"
                              onClick={() => analyzePromptText(fu.prompt)}
                              className="rounded-md border border-border/70 bg-background px-2 py-0.5 text-[11px] font-medium text-foreground transition hover:border-primary/50"
                            >
                              {fu.label}
                            </button>
                          ))}
                        </div>
                      ) : <span />}

                      <div className="flex items-center gap-1.5">
                        {feedbackNotice ? (
                          <span className="font-medium text-muted-foreground">
                            Feedback saved. Thank you.
                          </span>
                        ) : (
                          <>
                            <span className="text-muted-foreground">Helpful?</span>
                            <button
                              type="button"
                              aria-label="Thumbs up"
                              onClick={() => handleFeedback("up")}
                              className="rounded p-1 text-muted-foreground transition hover:bg-background hover:text-foreground"
                            >
                              <ThumbsUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Thumbs down"
                              onClick={() => handleFeedback("down")}
                              className="rounded p-1 text-muted-foreground transition hover:bg-background hover:text-foreground"
                            >
                              <ThumbsDown className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Related Workflows */}
                {activePlan.suggestions.length > 0 ? (
                  <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border/60 pt-3 text-xs">
                    <span className="text-[11px] text-muted-foreground">Related workflows:</span>
                    {activePlan.suggestions.map((sug) => (
                      <button
                        key={sug.intentId}
                        type="button"
                        onClick={() => analyzePromptText(sug.samplePrompt)}
                        className="max-w-full rounded-md border border-border/70 bg-muted/40 px-2 py-1 text-left text-[11px] font-medium text-foreground hover:bg-muted"
                      >
                        {sug.slashCommand} · {sug.title}
                      </button>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            /* Ambiguous / Empty Prompt Disambiguation State */
            <Card className="min-w-0 overflow-hidden border-border/80">
              <CardHeader className="min-w-0 grid-cols-1 pb-3">
                <CardTitle className="break-words text-base">{activePlan.title}</CardTitle>
                <CardDescription className="break-words text-xs">{activePlan.summary}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {activePlan.suggestions.map((sug) => (
                  <button
                    key={sug.intentId}
                    type="button"
                    onClick={() => analyzePromptText(sug.samplePrompt)}
                    className="flex w-full min-w-0 items-start justify-between gap-3 rounded-lg border border-border/70 bg-muted/30 p-3 text-left transition hover:border-primary/50 hover:bg-muted/60"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
                        <code className="font-mono text-primary">{sug.slashCommand}</code>
                        <span className="break-words">{sug.title}</span>
                      </div>
                      <p className="break-words text-[11px] text-muted-foreground">{sug.reason}</p>
                    </div>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Compact Run History Card when embedded in Drawer */}
          {compact && roleRuns.length > 0 ? (
            <HistorySection
              runs={roleRuns}
              onRerun={(run) => analyzePromptText(run.prompt)}
              onNavigate={handleNavigate}
              onClear={() => clearCopilotHistoryForRole(role)}
              formatTimestamp={formatTimestamp}
            />
          ) : null}
        </div>

        {/* Right: Role Workflow Stories + Audit History */}
        <div className={cn("min-w-0 space-y-4", !compact && "lg:col-span-5")}>
          <Card className="min-w-0 overflow-hidden border-border/80">
            <CardHeader className="min-w-0 grid-cols-1 pb-3">
              <CardTitle className="break-words text-sm font-semibold">
                {roleLabel} Prompt Workflows
              </CardTitle>
              <CardDescription className="break-words text-xs">
                Click any user story to pre-fill parameters and execute without menu hunting.
              </CardDescription>
              <div className="flex flex-wrap gap-1.5 pt-2">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={cn(
                      "rounded-md border px-2 py-1 text-[11px] font-medium transition",
                      selectedCategory === cat
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border/80 bg-muted/40 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {filteredStories.map((story) => {
                const selected = activePlan.intentId === story.intentId;
                return (
                  <StoryCard
                    key={story.id}
                    story={story}
                    selected={selected}
                    onSelect={() => analyzePromptText(story.samplePrompt)}
                  />
                );
              })}
            </CardContent>
          </Card>

          {!compact ? (
            <HistorySection
              runs={roleRuns}
              onRerun={(run) => analyzePromptText(run.prompt)}
              onNavigate={handleNavigate}
              onClear={() => clearCopilotHistoryForRole(role)}
              formatTimestamp={formatTimestamp}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function StoryCard({
  story,
  selected,
  onSelect,
}: {
  story: CopilotUserStory;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full min-w-0 flex-col gap-1 overflow-hidden rounded-lg border p-3 text-left transition",
        selected
          ? "border-primary bg-primary/5"
          : "border-border/70 bg-background hover:border-border hover:bg-muted/40",
      )}
    >
      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2 text-xs">
        <span className="min-w-0 break-words font-semibold text-foreground">{story.title}</span>
        <code className="shrink-0 font-mono text-[11px] text-primary">
          {story.slashCommand}
        </code>
      </div>
      <p className="break-words text-[11px] leading-relaxed text-muted-foreground">
        {story.summary}
      </p>
      <div className="break-words pt-0.5 text-[11px] italic text-foreground/80">
        &ldquo;{story.samplePrompt}&rdquo;
      </div>
    </button>
  );
}

function HistorySection({
  runs,
  onRerun,
  onNavigate,
  onClear,
  formatTimestamp,
}: {
  runs: CopilotRunRecord[];
  onRerun: (run: CopilotRunRecord) => void;
  onNavigate: (target: string) => void;
  onClear: () => void;
  formatTimestamp: (iso: string) => string;
}) {
  return (
    <Card className="min-w-0 overflow-hidden border-border/80">
      <CardHeader className="min-w-0 grid-cols-1 pb-2">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <History className="h-4 w-4 shrink-0 text-muted-foreground" />
            <CardTitle className="truncate text-sm font-semibold">Recent Copilot Runs</CardTitle>
          </div>
          {runs.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClear}
              className="h-7 shrink-0 gap-1 px-2 text-[11px] text-muted-foreground"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="min-w-0 space-y-2">
        {runs.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            No runs logged yet for this workspace. Execute a prompt above to populate the audit trail.
          </p>
        ) : (
          runs.slice(0, 6).map((run) => (
            <div
              key={run.id}
              className="min-w-0 space-y-1.5 overflow-hidden rounded-lg border border-border/70 bg-muted/20 p-2.5"
            >
              <div className="flex min-w-0 items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
                    {run.status === "completed" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{run.resultHeadline}</span>
                  </div>
                  <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[10px] text-muted-foreground">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span className="shrink-0">{formatTimestamp(run.executedAt)}</span>
                    <span className="shrink-0">·</span>
                    <span className="min-w-0 flex-1 truncate">{run.prompt}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 gap-1 px-2 text-[11px]"
                  onClick={() => onRerun(run)}
                >
                  <RotateCcw className="h-3 w-3" />
                  Stage Again
                </Button>
                {run.destinationTarget ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 gap-1 px-2 text-[11px] text-primary"
                    onClick={() => onNavigate(run.destinationTarget!)}
                  >
                    <span>{run.destinationLabel ?? "Open View"}</span>
                    <ArrowRight className="h-3 w-3" />
                  </Button>
                ) : null}
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export function AiCopilotDrawer({
  open,
  onOpenChange,
  roleLabel,
  surfaceProps,
  onOpenFullWorkspace,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roleLabel: string;
  surfaceProps: Omit<AiCopilotSurfaceProps, "compact" | "onCloseAfterNavigate">;
  onOpenFullWorkspace?: () => void;
}) {
  // Global Cmd+J / Ctrl+J shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto sm:max-w-xl md:max-w-2xl"
      >
        <SheetHeader className="border-b border-border/70 pb-3">
          <div className="flex items-center justify-between gap-2 pr-6">
            <div>
              <SheetTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>{roleLabel} AI Task Copilot</span>
              </SheetTitle>
              <SheetDescription className="text-xs">
                Execute {roleLabel.toLowerCase()} workflows via plain-language prompt or{" "}
                <kbd className="rounded border bg-muted px-1 font-mono text-[10px]">⌘J</kbd>.
              </SheetDescription>
            </div>
            {onOpenFullWorkspace ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => {
                  onOpenFullWorkspace();
                  onOpenChange(false);
                }}
              >
                <Command className="h-3.5 w-3.5" />
                Full Workspace
              </Button>
            ) : null}
          </div>
        </SheetHeader>
        <div className="py-4">
          <AiCopilotSurface
            {...surfaceProps}
            compact
            onCloseAfterNavigate={() => onOpenChange(false)}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
