"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  AtSign,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Command,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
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
  X,
} from "lucide-react";
import {
  applyMentionSelection,
  clearCopilotHistoryForRole,
  detectPromptCommandTrigger,
  filterMentionCommands,
  findMatchedMentionInPrompt,
  formatStoryMentionHandle,
  getCopilotHistorySnapshot,
  getCopilotHistoryVersion,
  getCopilotModesForRole,
  getQuickActionsForMode,
  getUserStoriesForRole,
  maskSecretFingerprint,
  planCopilotPrompt,
  recordCopilotRun,
  redactSecretsInPrompt,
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
  copyableValue?: { label: string; value: string };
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
  {
    label: string;
    shortLabel: string;
    ctaLabel: string;
    rerunLabel: string;
    className: string;
  }
> = {
  read_only: {
    label: "Safe check · Makes no changes",
    shortLabel: "Safe check",
    ctaLabel: "Run Check Now",
    rerunLabel: "Re-run Check",
    className: "text-emerald-700 dark:text-emerald-300",
  },
  operational: {
    label: "Updates workspace",
    shortLabel: "Updates workspace",
    ctaLabel: "Apply Update",
    rerunLabel: "Apply Again",
    className: "text-amber-700 dark:text-amber-300",
  },
  high_impact: {
    label: "Needs confirmation",
    shortLabel: "Needs confirmation",
    ctaLabel: "Confirm & Execute",
    rerunLabel: "Confirm & Run Again",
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
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: stories.length };
    for (const s of stories) {
      counts[s.category] = (counts[s.category] ?? 0) + 1;
    }
    return counts;
  }, [stories]);
  const taskSearchPlaceholder = useMemo(() => {
    if (role === "platform_admin") {
      return "Search tasks (e.g. sendgrid, incident, kill-switch, vault, payout)...";
    }
    if (role === "prop_admin") {
      return "Search tasks (e.g. payout, duel, fraud, checkout, challenge)...";
    }
    return "Search tasks (e.g. lot size, duel, positions, news, payout)...";
  }, [role]);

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
  const quickActions = useMemo(
    () => getQuickActionsForMode(role, activeMode),
    [role, activeMode],
  );

  const [promptInput, setPromptInput] = useState<string>(stories[0]?.samplePrompt ?? "");
  const [submittedPrompt, setSubmittedPrompt] = useState<string>(
    stories[0]?.samplePrompt ?? "",
  );
  const [caretPos, setCaretPos] = useState<number>(0);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(0);
  const [dismissedTriggerKey, setDismissedTriggerKey] = useState<string | null>(null);
  const [showCommandsMenu, setShowCommandsMenu] = useState<boolean>(false);
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [copiedOutcomeKey, setCopiedOutcomeKey] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [storySearch, setStorySearch] = useState<string>("");

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composerContainerRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const commandListboxId = useId();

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
  const [lastRunContextKey, setLastRunContextKey] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<"up" | "down" | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState<boolean>(false);

  const currentContextKey = [
    planningContext.tenantId ?? "",
    planningContext.activeAccountId ?? "",
    planningContext.defaultSymbol ?? "",
    planningContext.selectedTimeframe ?? "",
  ].join("|");
  const isOutcomeStale =
    lastOutcome !== null && lastRunContextKey !== null && lastRunContextKey !== currentContextKey;

  // Inline briefing drill-down view (Economic Calendar / Risk & Payout Queues / Fleet Alerts)
  const [showBriefingExplorer, setShowBriefingExplorer] = useState<boolean>(false);
  const [briefingSearch, setBriefingSearch] = useState<string>("");
  const [briefingCategory, setBriefingCategory] = useState<string>(
    briefingView?.categories[0] ?? "All",
  );

  // Keep matching parameter controls (tenantId, symbol, timeframe) synchronized when
  // the user changes the top Scope Selector (Review tenant / Review account / Market / Timeframe).
  useEffect(() => {
    setParamValues((prev) => {
      let changed = false;
      const next = { ...prev };
      if (planningContext.tenantId && "tenantId" in next && next.tenantId !== planningContext.tenantId) {
        const hasOption = activePlan.parameters
          .find((p) => p.key === "tenantId")
          ?.options?.some((o) => o.value === planningContext.tenantId);
        if (hasOption) {
          next.tenantId = planningContext.tenantId;
          changed = true;
        }
      }
      if (planningContext.defaultSymbol && "symbol" in next && next.symbol !== planningContext.defaultSymbol) {
        const hasOption = activePlan.parameters
          .find((p) => p.key === "symbol")
          ?.options?.some((o) => o.value === planningContext.defaultSymbol);
        if (hasOption) {
          next.symbol = planningContext.defaultSymbol;
          changed = true;
        }
      }
      if (
        planningContext.selectedTimeframe &&
        "timeframe" in next &&
        next.timeframe !== planningContext.selectedTimeframe
      ) {
        const hasOption = activePlan.parameters
          .find((p) => p.key === "timeframe")
          ?.options?.some((o) => o.value === planningContext.selectedTimeframe);
        if (hasOption) {
          next.timeframe = planningContext.selectedTimeframe;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [
    planningContext.tenantId,
    planningContext.defaultSymbol,
    planningContext.selectedTimeframe,
    activePlan.parameters,
  ]);

  const executePlanWithValues = useCallback(
    (
      planToRun: CopilotPlan,
      vals: Record<string, string | number | boolean>,
      promptText: string,
      modeForRun: CopilotModeId,
    ) => {
      const outcome = onExecutePlan(planToRun, vals);
      setLastOutcome(outcome);
      setLastRunContextKey(currentContextKey);
      setFeedbackNotice(null);
      const saved = recordCopilotRun({
        role,
        mode: modeForRun,
        prompt: redactSecretsInPrompt(promptText.trim() || planToRun.rawPrompt),
        intentId: planToRun.intentId,
        title: planToRun.title,
        status: outcome.ok ? "completed" : "blocked",
        impact: planToRun.impact,
        resultHeadline: outcome.headline,
        resultDetail: outcome.detail,
        metrics: outcome.metrics,
        sourcesChecked: outcome.sourcesChecked ?? planToRun.sourcesChecked,
        destinationLabel: outcome.destinationLabel ?? planToRun.destinationLabel,
        destinationTarget: outcome.destinationTarget ?? planToRun.destinationTarget,
      });
      setLastRunId(saved.id);
    },
    [onExecutePlan, role, currentContextKey],
  );

  const analyzePromptText = useCallback(
    (
      text: string,
      options?: {
        overrideMode?: CopilotModeId;
        autoRunIfSafe?: boolean;
      },
    ) => {
      const targetMode = options?.overrideMode ?? activeMode;
      const nextPlan = planCopilotPrompt(role, text, {
        ...planningContext,
        mode: targetMode,
      });
      const initialVals = buildEditedMap(nextPlan);
      const safeText = redactSecretsInPrompt(text);
      setPromptInput(safeText);
      setSubmittedPrompt(safeText.trim() || nextPlan.title);
      setActivePlan(nextPlan);
      setParamValues(initialVals);
      setConfirmChecked(false);
      setShowBriefingExplorer(false);
      setShowCommandsMenu(false);

      if (
        options?.autoRunIfSafe &&
        nextPlan.matched &&
        nextPlan.impact === "read_only" &&
        !nextPlan.requiresConfirmation
      ) {
        executePlanWithValues(nextPlan, initialVals, text, targetMode);
      } else {
        setLastOutcome(null);
        setLastRunId(null);
        setFeedbackNotice(null);
      }
    },
    [role, planningContext, activeMode, executePlanWithValues],
  );

  const handleSelectMode = (modeId: CopilotModeId) => {
    setActiveMode(modeId);
    const modeDef = modes.find((m) => m.id === modeId);
    if (modeId === "briefing" && briefingView) {
      setBriefingCategory(briefingView.categories[0] ?? "All");
    }
    if (modeDef) {
      analyzePromptText(modeDef.defaultPrompt, {
        overrideMode: modeId,
        autoRunIfSafe: true,
      });
    }
  };

  const handleParamChange = (key: string, value: string | number | boolean) => {
    setParamValues((prev) => ({ ...prev, [key]: value }));
  };

  const activeTrigger = useMemo(
    () => detectPromptCommandTrigger(promptInput, caretPos),
    [promptInput, caretPos],
  );
  const triggerKey = activeTrigger
    ? `${activeTrigger.trigger}:${activeTrigger.startIndex}:${activeTrigger.query}`
    : null;
  const isTriggerMenuOpen = Boolean(activeTrigger && dismissedTriggerKey !== triggerKey);
  const isCommandMenuOpen = isTriggerMenuOpen || showCommandsMenu;

  const commandItems = useMemo(() => {
    if (isTriggerMenuOpen && activeTrigger) {
      return filterMentionCommands(role, activeTrigger.query);
    }
    if (showCommandsMenu) {
      return stories;
    }
    return [];
  }, [isTriggerMenuOpen, activeTrigger, showCommandsMenu, role, stories]);

  const safeHighlightedIdx =
    commandItems.length > 0 ? Math.min(highlightedIdx, commandItems.length - 1) : 0;

  const attachedMentionStory = useMemo(
    () => findMatchedMentionInPrompt(role, promptInput),
    [role, promptInput],
  );

  useEffect(() => {
    if (!isCommandMenuOpen || commandItems.length === 0) return;
    optionRefs.current[safeHighlightedIdx]?.scrollIntoView({ block: "nearest" });
  }, [isCommandMenuOpen, commandItems.length, safeHighlightedIdx]);

  useEffect(() => {
    if (!isCommandMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (composerContainerRef.current && target && !composerContainerRef.current.contains(target)) {
        setShowCommandsMenu(false);
        if (triggerKey) {
          setDismissedTriggerKey(triggerKey);
        }
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isCommandMenuOpen, triggerKey]);

  const handleSelectCommandItem = useCallback(
    (item: CopilotUserStory) => {
      if (isTriggerMenuOpen && activeTrigger) {
        const { nextText, nextCaret } = applyMentionSelection(promptInput, activeTrigger, item);
        setPromptInput(nextText);
        setCaretPos(nextCaret);
        setDismissedTriggerKey(null);
        setShowCommandsMenu(false);
        setHighlightedIdx(0);
        requestAnimationFrame(() => {
          const el = textareaRef.current;
          if (el) {
            el.focus();
            el.setSelectionRange(nextCaret, nextCaret);
          }
        });
        return;
      }
      analyzePromptText(item.samplePrompt, {
        autoRunIfSafe: item.impact === "read_only",
      });
    },
    [isTriggerMenuOpen, activeTrigger, promptInput, analyzePromptText],
  );

  const handleInsertAtTrigger = useCallback(() => {
    const el = textareaRef.current;
    const pos = el?.selectionStart ?? promptInput.length;
    const before = promptInput.slice(0, pos);
    const after = promptInput.slice(el?.selectionEnd ?? pos);
    const needsLeadingSpace = before.length > 0 && !/[\s(\[{,;]$/.test(before);
    const insertToken = needsLeadingSpace ? " @" : "@";
    const nextText = `${before}${insertToken}${after}`;
    const nextCaret = before.length + insertToken.length;
    setPromptInput(nextText);
    setCaretPos(nextCaret);
    setDismissedTriggerKey(null);
    setShowCommandsMenu(false);
    setHighlightedIdx(0);
    requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (target) {
        target.focus();
        target.setSelectionRange(nextCaret, nextCaret);
      }
    });
  }, [promptInput]);

  const filteredStories = useMemo(() => {
    const q = storySearch.trim().toLowerCase();
    return stories.filter((s) => {
      if (selectedCategory !== "All" && s.category !== selectedCategory) return false;
      if (!q) return true;
      return `${s.title} ${s.summary} ${s.category} ${s.slashCommand}`
        .toLowerCase()
        .includes(q);
    });
  }, [stories, selectedCategory, storySearch]);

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

  const activeTargetSummary = useMemo(() => {
    const parts: string[] = [];
    if (planningContext.tenantName) parts.push(planningContext.tenantName);
    if (planningContext.activeAccountId) parts.push(planningContext.activeAccountId);
    if (activeMode === "analyze" && planningContext.defaultSymbol) {
      parts.push(
        `${planningContext.defaultSymbol}${planningContext.selectedTimeframe ? ` (${planningContext.selectedTimeframe})` : ""}`,
      );
    }
    return parts.join(" · ");
  }, [planningContext, activeMode]);

  const handleRun = () => {
    if (!activePlan.matched) return;
    if (activePlan.requiresConfirmation && !confirmChecked) return;
    executePlanWithValues(activePlan, paramValues, promptInput, activeMode);
  };

  const handleFeedback = (vote: "up" | "down") => {
    setFeedbackNotice(vote);
    if (lastRunId) {
      setCopilotRunFeedback(lastRunId, vote);
    }
  };

  const handleCopyOutcomeValue = (key: string, value: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
    }
    setCopiedOutcomeKey(key);
    window.setTimeout(() => {
      setCopiedOutcomeKey((prev) => (prev === key ? null : prev));
    }, 2000);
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
  const impactMeta = IMPACT_META[activePlan.impact];

  return (
    <div className={cn("min-w-0 max-w-full space-y-5 overflow-x-clip", compact && "space-y-4")}>
      {/* Step 1: Context, Mode Switcher & Plain-Language Prompt Box */}
      <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/80 bg-card p-4 sm:p-5">
        <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span>{roleLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{activeModeDef.label}</span>
            </div>
            {!compact ? (
              <>
                <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                  {headline}
                </h1>
                <p className="max-w-2xl text-xs text-muted-foreground sm:text-sm">
                  {description}
                </p>
              </>
            ) : null}
          </div>

          {!compact && contextChips.length > 0 ? (
            <div className="grid shrink-0 grid-cols-3 gap-1.5 border-t border-border/60 pt-2 sm:border-t-0 sm:pt-0">
              {contextChips.map((chip) => (
                <div
                  key={chip.label}
                  className="min-w-[82px] rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1.5 text-start sm:text-end"
                >
                  <div className="whitespace-nowrap text-[10px] font-medium text-muted-foreground">
                    {chip.label}
                  </div>
                  <div className="whitespace-nowrap font-mono text-xs font-semibold tabular-nums text-foreground">
                    {chip.value}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Context Selector Bar (Account / Market / Tenant Picker synced into Task Options) */}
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
            <span className="text-[11px] text-muted-foreground">
              {activeModeDef.freshnessNote ?? "Selections sync directly into your active task"}
            </span>
          </div>
        ) : null}

        {/* Live Data Snapshot Strip */}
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

        {/* Role Mode Switcher */}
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

        {/* Inline Schedule / Queue Sub-View */}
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
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={briefingSearch}
                  onChange={(e) => setBriefingSearch(e.target.value)}
                  placeholder={briefingView.searchPlaceholder}
                  aria-label={briefingView.searchPlaceholder}
                  className="h-8 bg-background ps-8 pe-8 text-xs"
                />
                {briefingSearch ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setBriefingSearch("")}
                    className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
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
                          <div className="text-[11px] text-muted-foreground">{item.dateLabel}</div>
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
                      onClick={() => analyzePromptText(item.actionPrompt, { autoRunIfSafe: true })}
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
          /* Unified Prompt Composer + Floating @ Command Autocomplete + 1-Click Quick Tasks */
          <div className="relative space-y-2.5">
            <div ref={composerContainerRef} className="relative">
              <div className="rounded-xl border border-border/90 bg-background p-3 focus-within:border-primary/60">
                <div className="flex items-start gap-2">
                  <Textarea
                    ref={textareaRef}
                    aria-label="Prompt command input"
                    aria-autocomplete="list"
                    aria-expanded={isCommandMenuOpen}
                    aria-controls={isCommandMenuOpen ? commandListboxId : undefined}
                    value={promptInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      const pos = e.target.selectionStart ?? val.length;
                      setPromptInput(val);
                      setCaretPos(pos);
                      setHighlightedIdx(0);
                      setDismissedTriggerKey(null);
                    }}
                    onClick={(e) => {
                      const pos = e.currentTarget.selectionStart ?? promptInput.length;
                      setCaretPos(pos);
                    }}
                    onSelect={(e) => {
                      const pos = e.currentTarget.selectionStart ?? promptInput.length;
                      setCaretPos(pos);
                    }}
                    onKeyUp={(e) => {
                      if (
                        e.key === "ArrowDown" ||
                        e.key === "ArrowUp" ||
                        e.key === "Enter" ||
                        e.key === "Tab" ||
                        e.key === "Escape"
                      ) {
                        return;
                      }
                      const pos = e.currentTarget.selectionStart ?? promptInput.length;
                      setCaretPos(pos);
                    }}
                    onKeyDown={(e) => {
                      if (isCommandMenuOpen) {
                        if (e.key === "ArrowDown" && commandItems.length > 0) {
                          e.preventDefault();
                          setHighlightedIdx((prev) => (prev + 1) % commandItems.length);
                          return;
                        }
                        if (e.key === "ArrowUp" && commandItems.length > 0) {
                          e.preventDefault();
                          setHighlightedIdx(
                            (prev) => (prev - 1 + commandItems.length) % commandItems.length,
                          );
                          return;
                        }
                        if (
                          (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) &&
                          isTriggerMenuOpen &&
                          commandItems.length > 0
                        ) {
                          e.preventDefault();
                          const selected = commandItems[safeHighlightedIdx];
                          if (selected) handleSelectCommandItem(selected);
                          return;
                        }
                        if (e.key === "Escape") {
                          e.preventDefault();
                          setShowCommandsMenu(false);
                          if (triggerKey) setDismissedTriggerKey(triggerKey);
                          return;
                        }
                      }
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        analyzePromptText(promptInput, { autoRunIfSafe: true });
                      }
                    }}
                    rows={2}
                    placeholder={activeModeDef.placeholder}
                    className="min-h-[54px] flex-1 resize-none border-0 bg-transparent p-0 text-sm leading-relaxed shadow-none focus-visible:ring-0"
                  />
                  {promptInput.trim() ? (
                    <button
                      type="button"
                      aria-label="Clear prompt"
                      onClick={() => {
                        setPromptInput("");
                        setCaretPos(0);
                        setDismissedTriggerKey(null);
                        setShowCommandsMenu(false);
                      }}
                      className="rounded-md p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>{activeModeDef.footerStatus}</span>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      aria-label="Mention command with @"
                      onClick={handleInsertAtTrigger}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-foreground/85 transition hover:bg-muted hover:text-foreground"
                    >
                      <AtSign className="h-3 w-3 text-primary" />
                      <span>@ Commands</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCommandsMenu((v) => !v);
                        setHighlightedIdx(0);
                      }}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-foreground/80 transition hover:bg-muted hover:text-foreground"
                    >
                      <Terminal className="h-3 w-3" />
                      <span>{showCommandsMenu ? "Hide commands" : "Browse commands"}</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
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
                      onClick={() => analyzePromptText(promptInput, { autoRunIfSafe: true })}
                      aria-label="Run or Prepare Task"
                    >
                      <span>Run or Review</span>
                      <SendHorizontal className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>

              {/* Floating ChatGPT-style @ / Slash Command Autocomplete Popover */}
              {isCommandMenuOpen ? (
                <div
                  id={commandListboxId}
                  role="listbox"
                  aria-label={`${roleLabel} available commands`}
                  className="absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/35 px-3 py-2 text-[11px] text-muted-foreground">
                    <div className="flex items-center gap-2 font-medium text-foreground">
                      <AtSign className="h-3.5 w-3.5 text-primary" />
                      <span>
                        {isTriggerMenuOpen && activeTrigger
                          ? activeTrigger.query
                            ? `Commands matching "${activeTrigger.trigger}${activeTrigger.query}"`
                            : `All ${roleLabel} Commands`
                          : `All ${roleLabel} Commands`}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        ({commandItems.length} / {stories.length})
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="hidden sm:inline text-[11px]">
                        ↑↓ navigate · Enter/Tab insert · Esc close
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowCommandsMenu(false);
                          if (triggerKey) setDismissedTriggerKey(triggerKey);
                        }}
                        className="rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  {commandItems.length === 0 ? (
                    <div className="px-3.5 py-4 text-xs text-muted-foreground">
                      No command matched{" "}
                      <code className="font-mono font-semibold text-foreground">
                        {activeTrigger ? `${activeTrigger.trigger}${activeTrigger.query}` : ""}
                      </code>
                      . Keep typing a keyword, delete to see all {stories.length} commands, or press Esc.
                    </div>
                  ) : (
                    <div className="max-h-72 divide-y divide-border/50 overflow-y-auto p-1">
                      {commandItems.map((item, idx) => {
                        const isActive = idx === safeHighlightedIdx;
                        const impactInfo = IMPACT_META[item.impact];
                        const mentionHandle = formatStoryMentionHandle(item);
                        return (
                          <button
                            key={item.id}
                            ref={(el) => {
                              optionRefs.current[idx] = el;
                            }}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => setHighlightedIdx(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                            }}
                            onClick={() => handleSelectCommandItem(item)}
                            className={cn(
                              "flex w-full min-w-0 items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-start text-xs transition",
                              isActive
                                ? "bg-primary/10 text-foreground"
                                : "hover:bg-muted/70 text-foreground",
                            )}
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <code className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                                  {mentionHandle}
                                </code>
                                <span className="truncate font-semibold text-foreground">
                                  {item.title}
                                </span>
                                <span className="text-[11px] text-muted-foreground">
                                  · {item.category}
                                </span>
                                <span className={cn("text-[11px] font-medium", impactInfo.className)}>
                                  · {impactInfo.shortLabel}
                                </span>
                              </div>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {item.summary}
                              </p>
                            </div>
                            <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                              {isTriggerMenuOpen ? (isActive ? "Enter ↵" : "Insert") : "Run"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {attachedMentionStory && !isCommandMenuOpen ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-1.5 text-[11px]">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-foreground">
                  <code className="font-mono font-semibold text-primary">
                    {formatStoryMentionHandle(attachedMentionStory)}
                  </code>
                  <span className="truncate text-muted-foreground">
                    {attachedMentionStory.title} — add details or press Enter to execute
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    analyzePromptText(attachedMentionStory.samplePrompt, {
                      autoRunIfSafe: attachedMentionStory.impact === "read_only",
                    })
                  }
                  className="shrink-0 font-medium text-primary hover:underline"
                >
                  Use example
                </button>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
              <span>{activeModeDef.guardrail}</span>
              <span>
                Type <kbd className="rounded border bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground">@</kbd> for commands · <kbd className="rounded border bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground">Enter</kbd> to send
              </span>
            </div>

            {/* 1-Click Quick Tasks for Active Mode (Always visible on desktop & mobile) */}
            {quickActions.length > 0 ? (
              <div className="space-y-1.5 pt-0.5">
                <div className="text-[11px] font-medium text-muted-foreground">
                  Quick tasks ({activeModeDef.label}):
                </div>
                <div className={cn("grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2", !compact && "lg:grid-cols-4")}>
                  {quickActions.map((qa) => (
                    <button
                      key={qa.id}
                      type="button"
                      onClick={() =>
                        analyzePromptText(qa.prompt, {
                          autoRunIfSafe: qa.autoRunIfSafe,
                        })
                      }
                      className="flex min-w-0 flex-col items-start gap-0.5 rounded-lg border border-border/80 bg-background px-3 py-2 text-start transition hover:border-primary/60 hover:bg-muted/40"
                    >
                      <div className="flex w-full min-w-0 items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {qa.label}
                        </span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                      </div>
                      <span className="line-clamp-1 text-[11px] text-muted-foreground">
                        {qa.hint}
                      </span>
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
                    onClick={() => analyzePromptText(pin.prompt, { autoRunIfSafe: true })}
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

      {/* Main Split: Step 2 & 3 Task Workspace (Left) / Guided Task Directory & Recent Runs (Right) */}
      <div className={cn("grid min-w-0 grid-cols-1 gap-5", !compact && "lg:grid-cols-12")}>
        {/* Left: Active Task Review, Options & Instant Results */}
        <div className={cn("min-w-0 space-y-4", !compact && "lg:col-span-7")}>
          {activePlan.matched ? (
            <Card className="min-w-0 overflow-hidden border-border/80">
              <CardHeader className="min-w-0 grid-cols-1 space-y-2 pb-3">
                {/* User Turn Echo & Active Target */}
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2 text-xs text-muted-foreground">
                  <span className="min-w-0 max-w-full truncate italic text-foreground/80">
                    &ldquo;{submittedPrompt}&rdquo;
                  </span>
                  {activeTargetSummary ? (
                    <span className="shrink-0 text-[11px] font-medium text-foreground/80">
                      Target: {activeTargetSummary}
                    </span>
                  ) : null}
                </div>

                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2 pt-0.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    {/* Zero-Pill Plain-Language Metadata */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{activePlan.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className={cn("font-medium", impactMeta.className)}>
                        {impactMeta.label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <code className="font-mono text-[11px] text-muted-foreground">
                        {activePlan.slashCommand}
                      </code>
                    </div>
                    <CardTitle className="break-words font-serif text-base font-semibold">
                      {activePlan.title}
                    </CardTitle>
                  </div>
                </div>
                <CardDescription className="break-words text-xs leading-relaxed">
                  {activePlan.summary}
                </CardDescription>

                {/* Collapsible Sources Provenance Strip */}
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
                {/* Execution Result Summary (Highlighted cleanly when run!) */}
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

                    {isOutcomeStale ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                        <span>
                          Account or market changed since this result ran.
                        </span>
                        <button
                          type="button"
                          onClick={handleRun}
                          disabled={activePlan.requiresConfirmation && !confirmChecked}
                          className="font-semibold underline underline-offset-2 disabled:opacity-50"
                        >
                          Re-run for current selection
                        </button>
                      </div>
                    ) : null}

                    {lastOutcome.copyableValue ? (
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-background/90 px-3 py-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-[11px] font-medium text-muted-foreground">
                            {lastOutcome.copyableValue.label}
                          </div>
                          <code className="block truncate font-mono text-[11px] text-foreground">
                            {lastOutcome.copyableValue.value}
                          </code>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 shrink-0 gap-1 px-2.5 text-[11px]"
                          onClick={() =>
                            handleCopyOutcomeValue(
                              lastOutcome.copyableValue!.label,
                              lastOutcome.copyableValue!.value,
                            )
                          }
                        >
                          {copiedOutcomeKey === lastOutcome.copyableValue.label ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy
                            </>
                          )}
                        </Button>
                      </div>
                    ) : null}

                    {lastOutcome.metrics && lastOutcome.metrics.length > 0 ? (
                      <div className="grid grid-cols-2 gap-3 border-t border-border/50 pt-2.5 sm:grid-cols-4">
                        {lastOutcome.metrics.map((m) => (
                          <div key={m.label} className="min-w-0">
                            <div className="truncate text-[11px] text-muted-foreground">{m.label}</div>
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
                              onClick={() => analyzePromptText(fu.prompt, { autoRunIfSafe: true })}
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

                {/* Step 2: Customize Task Options (with 1-tap Presets & Helpful Hints) */}
                {activePlan.parameters.length > 0 ? (
                  <div className="min-w-0 space-y-3 rounded-lg bg-muted/40 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Customize Options
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        Adjust values or tap a preset below
                      </span>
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
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <Label
                                  htmlFor={`param-${param.key}`}
                                  className="block break-words text-xs font-medium leading-snug"
                                >
                                  {param.label}
                                </Label>
                                {param.hint ? (
                                  <p className="break-words text-[11px] text-muted-foreground">
                                    {param.hint}
                                  </p>
                                ) : null}
                              </div>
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
                              {param.hint ? (
                                <p className="break-words text-[11px] text-muted-foreground">
                                  {param.hint}
                                </p>
                              ) : null}
                            </div>
                          );
                        }
                        if (param.type === "secret") {
                          const isRevealed = Boolean(revealedSecrets[param.key]);
                          const strVal = String(val ?? "");
                          return (
                            <div
                              key={param.key}
                              className={cn("min-w-0 space-y-1.5", !compact && "sm:col-span-2")}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <Label
                                  htmlFor={`param-${param.key}`}
                                  className="block break-words text-xs font-medium"
                                >
                                  {param.label}
                                </Label>
                                {strVal.trim().length > 0 ? (
                                  <span className="rounded border border-border/70 bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                                    {maskSecretFingerprint(strVal)}
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Input
                                  id={`param-${param.key}`}
                                  type={isRevealed ? "text" : "password"}
                                  autoComplete="off"
                                  value={strVal}
                                  onChange={(e) => handleParamChange(param.key, e.target.value)}
                                  placeholder="Enter write-only secret key…"
                                  className="h-9 w-full min-w-0 bg-background font-mono text-xs"
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-9 shrink-0 px-2.5"
                                  onClick={() =>
                                    setRevealedSecrets((prev) => ({
                                      ...prev,
                                      [param.key]: !prev[param.key],
                                    }))
                                  }
                                  aria-label={isRevealed ? `Hide ${param.label}` : `Reveal ${param.label}`}
                                >
                                  {isRevealed ? (
                                    <EyeOff className="h-3.5 w-3.5" />
                                  ) : (
                                    <Eye className="h-3.5 w-3.5" />
                                  )}
                                </Button>
                              </div>
                              {param.hint ? (
                                <p className="break-words text-[11px] text-muted-foreground">
                                  {param.hint}
                                </p>
                              ) : null}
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
                              {param.presets && param.presets.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {param.presets.map((preset) => {
                                    const isActive = Number(val) === Number(preset.value);
                                    return (
                                      <button
                                        key={preset.label}
                                        type="button"
                                        onClick={() => handleParamChange(param.key, preset.value)}
                                        className={cn(
                                          "rounded border px-2 py-0.5 text-[11px] font-mono tabular-nums transition",
                                          isActive
                                            ? "border-primary bg-primary/10 font-semibold text-primary"
                                            : "border-border/70 bg-background text-muted-foreground hover:border-border hover:text-foreground",
                                        )}
                                      >
                                        {preset.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : null}
                              {param.hint ? (
                                <p className="break-words text-[11px] text-muted-foreground">
                                  {param.hint}
                                </p>
                              ) : null}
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
                            {param.presets && param.presets.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                {param.presets.map((preset) => {
                                  const isActive =
                                    String(val).toLowerCase() === String(preset.value).toLowerCase();
                                  return (
                                    <button
                                      key={preset.label}
                                      type="button"
                                      onClick={() => handleParamChange(param.key, preset.value)}
                                      className={cn(
                                        "rounded border px-2 py-0.5 font-mono text-[11px] transition",
                                        isActive
                                          ? "border-primary bg-primary/10 font-semibold text-primary"
                                          : "border-border/70 bg-background text-muted-foreground hover:border-border hover:text-foreground",
                                      )}
                                    >
                                      {preset.label}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : null}
                            {param.hint ? (
                              <p className="break-words text-[11px] text-muted-foreground">
                                {param.hint}
                              </p>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* What This Task Will Do (Hairline dividers) */}
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <div className="text-xs font-semibold text-foreground">
                    What this will do ({visibleSteps.length} steps)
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
                            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-muted font-mono text-[11px] font-semibold text-foreground">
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
                        <span>Please confirm before running</span>
                      </Label>
                      <p className="break-words text-[11px] leading-relaxed text-muted-foreground">
                        {activePlan.confirmationPrompt}
                      </p>
                    </div>
                  </div>
                ) : null}

                {/* Primary Run Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleRun}
                      disabled={activePlan.requiresConfirmation && !confirmChecked}
                      className="gap-1.5 text-xs font-semibold"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {lastOutcome ? impactMeta.rerunLabel : impactMeta.ctaLabel}
                    </Button>
                    {lastOutcome ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setLastOutcome(null);
                          setLastRunId(null);
                          setLastRunContextKey(null);
                          setFeedbackNotice(null);
                        }}
                        className="gap-1 text-xs text-muted-foreground"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Clear Result
                      </Button>
                    ) : null}
                  </div>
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

                {/* Related Workflows */}
                {activePlan.suggestions.length > 0 ? (
                  <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border/60 pt-3 text-xs">
                    <span className="text-[11px] text-muted-foreground">You can also try:</span>
                    {activePlan.suggestions.map((sug) => (
                      <button
                        key={sug.intentId}
                        type="button"
                        onClick={() => analyzePromptText(sug.samplePrompt)}
                        className="max-w-full rounded-md border border-border/70 bg-muted/40 px-2 py-1 text-start text-[11px] font-medium text-foreground hover:bg-muted"
                      >
                        {sug.title}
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
                    onClick={() => analyzePromptText(sug.samplePrompt, { autoRunIfSafe: true })}
                    className="flex w-full min-w-0 items-start justify-between gap-3 rounded-lg border border-border/70 bg-muted/30 p-3 text-start transition hover:border-primary/50 hover:bg-muted/60"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
                        <span className="break-words">{sug.title}</span>
                        <code className="font-mono text-[11px] text-primary">{sug.slashCommand}</code>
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

        {/* Right: Guided Task Library + Recent Activity */}
        <div className={cn("min-w-0 space-y-4", !compact && "lg:col-span-5")}>
          <Card className="min-w-0 overflow-hidden border-border/80">
            <CardHeader className="min-w-0 grid-cols-1 pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="break-words text-sm font-semibold">
                  {roleLabel} Task Directory
                </CardTitle>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                  {filteredStories.length} / {stories.length} tasks
                </span>
              </div>
              <CardDescription className="break-words text-xs">
                Pick any task to pre-fill options, or click Run on safe checks.
              </CardDescription>
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={storySearch}
                  onChange={(e) => setStorySearch(e.target.value)}
                  placeholder={taskSearchPlaceholder}
                  aria-label="Search assistant tasks"
                  className="h-8 bg-background ps-8 pe-8 text-xs"
                />
                {storySearch ? (
                  <button
                    type="button"
                    aria-label="Clear task search"
                    onClick={() => setStorySearch("")}
                    className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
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
                    {cat}{" "}
                    <span
                      className={cn(
                        "font-mono text-[10px] tabular-nums",
                        selectedCategory === cat
                          ? "text-primary-foreground/80"
                          : "text-muted-foreground",
                      )}
                    >
                      {categoryCounts[cat] ?? 0}
                    </span>
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="max-h-[760px] space-y-2 overflow-y-auto pe-2">
              {filteredStories.length === 0 ? (
                <div className="space-y-2 py-4 text-center">
                  <p className="text-xs text-muted-foreground">
                    No tasks match {storySearch ? <>&ldquo;{storySearch}&rdquo;</> : "this filter"}.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-[11px]"
                    onClick={() => {
                      setStorySearch("");
                      setSelectedCategory("All");
                    }}
                  >
                    Reset filters
                  </Button>
                </div>
              ) : (
                filteredStories.map((story) => {
                  const selected = activePlan.intentId === story.intentId;
                  return (
                    <StoryCard
                      key={story.id}
                      story={story}
                      selected={selected}
                      onSelect={() => analyzePromptText(story.samplePrompt)}
                      onQuickRun={() =>
                        analyzePromptText(story.samplePrompt, {
                          autoRunIfSafe: true,
                        })
                      }
                    />
                  );
                })
              )}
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
  onQuickRun,
}: {
  story: CopilotUserStory;
  selected: boolean;
  onSelect: () => void;
  onQuickRun: () => void;
}) {
  const impact = IMPACT_META[story.impact];
  const isSafe = story.impact === "read_only";
  return (
    <div
      className={cn(
        "flex w-full min-w-0 flex-col gap-1.5 overflow-hidden rounded-lg border p-3 transition",
        selected
          ? "border-primary bg-primary/5"
          : "border-border/70 bg-background hover:border-border hover:bg-muted/30",
      )}
    >
      <div className="flex w-full min-w-0 items-start justify-between gap-2">
        <button
          type="button"
          onClick={onSelect}
          className="min-w-0 flex-1 text-start"
        >
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>{story.category}</span>
            <span aria-hidden="true">·</span>
            <span className={cn("font-medium", impact.className)}>{impact.shortLabel}</span>
          </div>
          <div className="mt-0.5 break-words text-xs font-semibold text-foreground">
            {story.title}
          </div>
          <p className="mt-0.5 break-words text-[11px] leading-relaxed text-muted-foreground">
            {story.summary}
          </p>
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-1.5">
        <code className="font-mono text-[11px] text-muted-foreground">
          {story.slashCommand}
        </code>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onSelect}
            className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground"
          >
            Customize
          </Button>
          {isSafe ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onQuickRun}
              className="h-6 gap-1 px-2 text-[11px] font-medium"
            >
              <Play className="h-2.5 w-2.5" />
              Run
            </Button>
          ) : null}
        </div>
      </div>
    </div>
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
  const [showAllRuns, setShowAllRuns] = useState(false);
  const visibleRuns = showAllRuns ? runs : runs.slice(0, 6);
  return (
    <Card className="min-w-0 overflow-hidden border-border/80">
      <CardHeader className="min-w-0 grid-cols-1 pb-2">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <History className="h-4 w-4 shrink-0 text-muted-foreground" />
            <CardTitle className="truncate text-sm font-semibold">Recent Activity</CardTitle>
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
            No tasks run yet. Pick a task above to get started.
          </p>
        ) : (
          <>
          {visibleRuns.map((run) => (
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
                  <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span className="shrink-0 tabular-nums">{formatTimestamp(run.executedAt)}</span>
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
                  Load prompt
                </Button>
                {run.destinationTarget ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 gap-1 px-2 text-[11px] text-primary"
                    onClick={() => onNavigate(run.destinationTarget!)}
                  >
                    <span>{run.destinationLabel ?? "Open Page"}</span>
                    <ArrowRight className="h-3 w-3" />
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
          {runs.length > 6 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 w-full text-[11px] text-muted-foreground hover:text-foreground"
              onClick={() => setShowAllRuns((v) => !v)}
            >
              {showAllRuns ? "Show recent 6" : `Show all (${runs.length})`}
            </Button>
          ) : null}
          </>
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
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-xl md:max-w-2xl"
      >
        <SheetHeader className="shrink-0 border-b border-border/70 bg-muted/20 px-5 py-4 pe-12 text-start">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <SheetTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>AI Task Assistant</span>
              </SheetTitle>
              <SheetDescription className="text-xs">
                Run common {roleLabel.toLowerCase()} tasks in plain English or press{" "}
                <kbd className="rounded border bg-muted px-1 font-mono text-[11px]">⌘J</kbd>.
              </SheetDescription>
            </div>
            {onOpenFullWorkspace ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 shrink-0 gap-1.5 text-xs"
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
        <div className="flex-1 overflow-y-auto px-5 py-4">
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
