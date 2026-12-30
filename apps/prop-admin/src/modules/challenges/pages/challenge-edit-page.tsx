"use client";

import * as React from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  DollarSign,
  Download,
  Edit3,
  History,
  Layers,
  Lock,
  Plus,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TrendingUp,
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
import { getTenantChallenges } from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import { usePublishedChallengeTemplates } from "@/modules/challenges/challenge-templates-store";
import {
  ALL_EDIT_PLATFORMS,
  ROLLOUT_LABELS,
  buildEditableProgramJson,
  computeActuarialDelta,
  diffEditablePrograms,
  mapWizardTemplateToEditable,
  resolveProgramFromIdParam,
  validateEditableProgram,
  validatePublishReason,
  type EditDrawdownModel,
  type EditableChallengeProgram,
  type ProgramStatus,
  type RolloutPolicy,
} from "@/modules/challenges/challenge-edit-logic";
import {
  publishProgramEdit,
  rollbackProgramVersion,
  useChallengeEditState,
} from "@/modules/challenges/challenge-edit-store";

function deepCopy<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function statusTone(status: ProgramStatus): "success" | "warning" | "info" | "muted" {
  switch (status) {
    case "published":
      return "success";
    case "paused":
      return "warning";
    case "unlisted":
      return "info";
    case "draft":
    default:
      return "muted";
  }
}

export function ChallengeEditPage({ params }: { params?: Record<string, string> } = {}) {
  const { router, navigate, user, runtime } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const canUpdate = hasPermission(user, "challenge.update");
  const actor = user?.name || "Admin";

  const editState = useChallengeEditState();
  const wizardTemplates = usePublishedChallengeTemplates();
  const liveChallenges = React.useMemo(() => getTenantChallenges(tenantId), [tenantId]);

  const allPrograms = React.useMemo<EditableChallengeProgram[]>(() => {
    const base = Object.values(editState.programsById);
    const extras = wizardTemplates
      .filter((t) => !editState.programsById[t.id])
      .map(mapWizardTemplateToEditable);
    return [...base, ...extras];
  }, [editState.programsById, wizardTemplates]);

  const idParam = params?.id ?? router.params.id;
  const resolved = React.useMemo(
    () => resolveProgramFromIdParam(idParam, allPrograms, liveChallenges),
    [idParam, allPrograms, liveChallenges],
  );

  const [selectedProgramId, setSelectedProgramId] = React.useState<string>(resolved.programId);
  React.useEffect(() => {
    if (idParam) setSelectedProgramId(resolved.programId);
  }, [idParam, resolved.programId]);

  const liveProgram =
    allPrograms.find((p) => p.id === selectedProgramId) ?? allPrograms[0];

  const [draft, setDraft] = React.useState<EditableChallengeProgram>(() => deepCopy(liveProgram));
  const [activeTab, setActiveTab] = React.useState<string>("phases");
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [rolloutPolicy, setRolloutPolicy] = React.useState<RolloutPolicy>("new_purchases_only");
  const [scheduledAt, setScheduledAt] = React.useState("");
  const [publishReason, setPublishReason] = React.useState("");

  // Reset draft whenever active live program changes
  const liveKey = `${liveProgram.id}:${JSON.stringify(liveProgram)}`;
  React.useEffect(() => {
    setDraft(deepCopy(liveProgram));
  }, [liveKey]);

  const versions = editState.versionsByProgramId[liveProgram.id] ?? [];
  const currentVersion = versions[0]?.versionNumber ?? 1;

  const diffs = React.useMemo(
    () => diffEditablePrograms(liveProgram, draft),
    [liveProgram, draft],
  );
  const validationErrors = React.useMemo(() => validateEditableProgram(draft), [draft]);
  const delta = React.useMemo(
    () => computeActuarialDelta(liveProgram, draft),
    [liveProgram, draft],
  );
  const highImpactCount = diffs.filter((d) => d.riskImpact === "high").length;

  const handleDiscard = () => {
    setDraft(deepCopy(liveProgram));
    toast({ title: "Discarded unsaved edits" });
  };

  const handleExportJson = () => {
    const json = buildEditableProgramJson(draft, currentVersion);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${draft.id}-v${currentVersion}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({ title: "Exported program JSON", description: `${draft.name} v${currentVersion}` });
  };

  const handleConfirmPublish = () => {
    if (!canUpdate) return;
    if (validationErrors.length > 0) {
      toast({
        title: "Fix validation errors",
        description: validationErrors[0],
        variant: "destructive",
      });
      return;
    }
    const pubErrs = validatePublishReason(publishReason, rolloutPolicy, scheduledAt);
    if (pubErrs.length > 0) {
      toast({ title: "Cannot publish", description: pubErrs[0], variant: "destructive" });
      return;
    }
    const snap = publishProgramEdit(
      liveProgram.id,
      draft,
      rolloutPolicy,
      scheduledAt,
      publishReason,
      actor,
    );
    setPublishOpen(false);
    setPublishReason("");
    setScheduledAt("");
    toast({
      title: `Published ${draft.name} v${snap.versionNumber}`,
      description: `${snap.changeCount} change(s) live under ${ROLLOUT_LABELS[rolloutPolicy]}.`,
    });
  };

  const handleRollback = (versionId: string, versionNumber: number) => {
    if (!canUpdate) return;
    const snap = rollbackProgramVersion(liveProgram.id, versionId, actor);
    if (snap) {
      toast({
        title: `Rolled back to v${versionNumber}`,
        description: `Published as new snapshot v${snap.versionNumber}.`,
      });
    }
  };

  const togglePlatform = (plat: string) => {
    setDraft((prev) => ({
      ...prev,
      platforms: prev.platforms.includes(plat)
        ? prev.platforms.filter((p) => p !== plat)
        : [...prev.platforms, plat],
    }));
  };

  const addTier = () => {
    const largest = Math.max(0, ...draft.tiers.map((t) => t.size));
    const nextSize = largest > 0 ? largest * 2 : 10000;
    setDraft((prev) => ({
      ...prev,
      tiers: [
        ...prev.tiers,
        {
          id: `t-${Date.now().toString(36)}`,
          size: nextSize,
          feeUsd: Math.round((nextSize / 10000) * 52),
          resetFeeUsd: Math.round((nextSize / 10000) * 42),
          splitPct: prev.fundedRules.profitSplitPct,
        },
      ],
    }));
  };

  return (
    <Page>
      <PageHeader
        title={`Edit Challenge — ${draft.name}`}
        description={`Version v${currentVersion} · Changes grandfather ${liveProgram.activeRunningAccounts.toLocaleString()} running account(s) by default.`}
        icon={Edit3}
        actions={
          <>
            <StatusBadge tone={statusTone(draft.status)}>{draft.status}</StatusBadge>
            <Badge variant="outline" className="font-mono text-[10px]">
              v{currentVersion} · {draft.type}
            </Badge>
            <Select value={selectedProgramId} onValueChange={setSelectedProgramId}>
              <SelectTrigger className="h-8 w-[200px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {allPrograms.map((p) => (
                  <SelectItem key={p.id} value={p.id} className="text-xs">
                    {p.name} ({p.type})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={handleExportJson}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export
            </Button>
            <Button variant="outline" size="sm" onClick={() => setActiveTab("history")}>
              <History className="mr-1.5 h-3.5 w-3.5" />
              History ({versions.length})
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("challenge-types")}>
              <Layers className="mr-1.5 h-3.5 w-3.5" />
              Types
            </Button>
            <Button
              size="sm"
              disabled={!canUpdate || diffs.length === 0 || validationErrors.length > 0}
              onClick={() => setPublishOpen(true)}
            >
              <Rocket className="mr-1.5 h-3.5 w-3.5" />
              Publish{diffs.length > 0 ? ` (${diffs.length})` : ""}
            </Button>
          </>
        }
      />

      <PageContent className="space-y-6">
        {!canUpdate ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              <strong>Read-only view:</strong> Your role lacks <code>challenge.update</code> permission. Publishing or rolling back versions is restricted.
            </span>
          </div>
        ) : null}

        {/* Deep-link challenge context banner */}
        {resolved.matchedChallenge ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs">
            <span>
              Opened from challenge instance{" "}
              <strong className="font-mono">{resolved.matchedChallenge.id}</strong> (
              {resolved.matchedChallenge.traderName} · {resolved.matchedChallenge.phase}). Editing program template{" "}
              <strong>{liveProgram.name}</strong>.
            </span>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate("challenges")}>
              Back to Challenges
            </Button>
          </div>
        ) : null}

        {/* Validation Errors */}
        {validationErrors.length > 0 ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive">
            <p className="font-semibold">Fix before publishing:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {validationErrors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Unsaved Diff Bar */}
        {diffs.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <span className="font-semibold">
                {diffs.length} unsaved edit{diffs.length === 1 ? "" : "s"}
              </span>
              {highImpactCount > 0 ? (
                <StatusBadge tone="danger">{highImpactCount} high-impact</StatusBadge>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={handleDiscard}>
                Discard
              </Button>
              <Button
                size="sm"
                className="h-7 text-xs"
                disabled={!canUpdate || validationErrors.length > 0}
                onClick={() => setPublishOpen(true)}
              >
                Review Impact &amp; Publish
              </Button>
            </div>
          </div>
        ) : null}

        {/* Live Impact & Actuarial KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Grandfathered Accounts"
            value={delta.grandfatheredRunningAccounts.toLocaleString()}
            deltaLabel={`${delta.projected30dNewBuyers} projected buyers / 30d`}
            icon={ShieldCheck}
            tone="info"
          />
          <MetricCard
            label="Est. Pass Rate"
            value={`${delta.afterPassRatePct}%`}
            deltaLabel={`Live ${delta.beforePassRatePct}% (Δ ${delta.deltaPassRatePct >= 0 ? "+" : ""}${delta.deltaPassRatePct}%)`}
            icon={Activity}
            tone={
              delta.deltaPassRatePct > 5
                ? "warning"
                : delta.deltaPassRatePct < -5
                  ? "info"
                  : "positive"
            }
          />
          <MetricCard
            label="Est. Net Margin"
            value={`${delta.afterNetMarginPct}%`}
            deltaLabel={`Live ${delta.beforeNetMarginPct}% (Δ ${delta.deltaNetMarginPct >= 0 ? "+" : ""}${delta.deltaNetMarginPct}%)`}
            icon={TrendingUp}
            tone={
              delta.afterNetMarginPct < 0
                ? "negative"
                : delta.afterNetMarginPct < 20
                  ? "warning"
                  : "positive"
            }
          />
          <MetricCard
            label="Avg Ticket Price"
            value={formatCurrency(delta.afterAvgFeeUsd)}
            deltaLabel={`Live ${formatCurrency(delta.beforeAvgFeeUsd)} · v${currentVersion}`}
            icon={DollarSign}
            tone="default"
          />
        </div>

        {/* 5-Tab Live Editor */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="flex flex-wrap justify-start">
            <TabsTrigger value="phases">Phases &amp; Risk</TabsTrigger>
            <TabsTrigger value="pricing">Pricing &amp; Tiers ({draft.tiers.length})</TabsTrigger>
            <TabsTrigger value="funded">Funded &amp; Trading Rules</TabsTrigger>
            <TabsTrigger value="scaling">Scaling &amp; Distribution</TabsTrigger>
            <TabsTrigger value="history">Version History ({versions.length})</TabsTrigger>
          </TabsList>

          {/* TAB 1: Phases & Risk */}
          <TabsContent value="phases" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Drawdown Architecture &amp; Program Status</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Catalog Status</Label>
                  <Select
                    disabled={!canUpdate}
                    value={draft.status}
                    onValueChange={(v) => setDraft((p) => ({ ...p, status: v as ProgramStatus }))}
                  >
                    <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="published">Published</SelectItem>
                      <SelectItem value="paused">Paused</SelectItem>
                      <SelectItem value="unlisted">Unlisted</SelectItem>
                      <SelectItem value="draft">Draft</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Drawdown Model</Label>
                  <Select
                    disabled={!canUpdate}
                    value={draft.drawdownModel}
                    onValueChange={(v) => setDraft((p) => ({ ...p, drawdownModel: v as EditDrawdownModel }))}
                  >
                    <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="static">Static</SelectItem>
                      <SelectItem value="eod_trailing">EOD Trailing</SelectItem>
                      <SelectItem value="intraday_trailing">Intraday Trailing</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Daily Drawdown Basis</Label>
                  <Select
                    disabled={!canUpdate}
                    value={draft.drawdownBasis}
                    onValueChange={(v) => setDraft((p) => ({ ...p, drawdownBasis: v as "balance" | "equity" }))}
                  >
                    <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="balance">Balance-Based</SelectItem>
                      <SelectItem value="equity">Equity-Based</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {draft.type === "instant" ? (
              <Card>
                <CardContent className="p-6 text-sm text-muted-foreground">
                  This is an <strong>Instant Funded</strong> program with zero evaluation phases. Configure funded split, payout caps, and risk rules in the <strong>Funded &amp; Trading Rules</strong> tab.
                </CardContent>
              </Card>
            ) : (
              draft.phases.map((ph) => (
                <Card key={ph.id}>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">{ph.label}</CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Target %</Label>
                      <Input
                        type="number"
                        step={0.5}
                        disabled={!canUpdate}
                        value={ph.targetPct}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            phases: p.phases.map((x) =>
                              x.id === ph.id ? { ...x, targetPct: Number(e.target.value) || 0 } : x,
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Daily Loss %</Label>
                      <Input
                        type="number"
                        step={0.5}
                        disabled={!canUpdate}
                        value={ph.dailyLossPct}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            phases: p.phases.map((x) =>
                              x.id === ph.id ? { ...x, dailyLossPct: Number(e.target.value) || 0 } : x,
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Max DD %</Label>
                      <Input
                        type="number"
                        step={0.5}
                        disabled={!canUpdate}
                        value={ph.maxDrawdownPct}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            phases: p.phases.map((x) =>
                              x.id === ph.id ? { ...x, maxDrawdownPct: Number(e.target.value) || 0 } : x,
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Min Days</Label>
                      <Input
                        type="number"
                        disabled={!canUpdate}
                        value={ph.minTradingDays}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            phases: p.phases.map((x) =>
                              x.id === ph.id ? { ...x, minTradingDays: Number(e.target.value) || 0 } : x,
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Max Days (0=Unl)</Label>
                      <Input
                        type="number"
                        disabled={!canUpdate}
                        value={ph.maxCalendarDays}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            phases: p.phases.map((x) =>
                              x.id === ph.id ? { ...x, maxCalendarDays: Number(e.target.value) || 0 } : x,
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Leverage</Label>
                      <Select
                        disabled={!canUpdate}
                        value={ph.leverage}
                        onValueChange={(v) =>
                          setDraft((p) => ({
                            ...p,
                            phases: p.phases.map((x) => (x.id === ph.id ? { ...x, leverage: v } : x)),
                          }))
                        }
                      >
                        <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1:30">1:30</SelectItem>
                          <SelectItem value="1:50">1:50</SelectItem>
                          <SelectItem value="1:100">1:100</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          {/* TAB 2: Pricing & Tiers */}
          <TabsContent value="pricing" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-start justify-between">
                <div>
                  <CardTitle className="text-base">Capital Tiers &amp; Fee Schedule</CardTitle>
                  <CardDescription>Live ticket prices, reset fees, and per-$10K pricing efficiency.</CardDescription>
                </div>
                <Button size="sm" disabled={!canUpdate} onClick={addTier}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add Tier
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 uppercase text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-left">Size ($)</th>
                        <th className="px-3 py-2 text-left">Entry Fee ($)</th>
                        <th className="px-3 py-2 text-left">Reset Fee ($)</th>
                        <th className="px-3 py-2 text-left">Split %</th>
                        <th className="px-3 py-2 text-right">Fee / $10K</th>
                        <th className="px-3 py-2 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {draft.tiers.map((t) => (
                        <tr key={t.id}>
                          <td className="px-3 py-2">
                            <Input
                              type="number"
                              disabled={!canUpdate}
                              className="h-8 w-28"
                              value={t.size}
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  tiers: p.tiers.map((x) =>
                                    x.id === t.id ? { ...x, size: Number(e.target.value) || 0 } : x,
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              type="number"
                              disabled={!canUpdate}
                              className="h-8 w-24"
                              value={t.feeUsd}
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  tiers: p.tiers.map((x) =>
                                    x.id === t.id ? { ...x, feeUsd: Number(e.target.value) || 0 } : x,
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              type="number"
                              disabled={!canUpdate}
                              className="h-8 w-24"
                              value={t.resetFeeUsd}
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  tiers: p.tiers.map((x) =>
                                    x.id === t.id ? { ...x, resetFeeUsd: Number(e.target.value) || 0 } : x,
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              type="number"
                              disabled={!canUpdate}
                              className="h-8 w-20"
                              value={t.splitPct}
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  tiers: p.tiers.map((x) =>
                                    x.id === t.id ? { ...x, splitPct: Number(e.target.value) || 0 } : x,
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-mono">
                            {t.size > 0 ? formatCurrency((t.feeUsd / t.size) * 10000) : "$0"}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              disabled={!canUpdate || draft.tiers.length <= 1}
                              onClick={() =>
                                setDraft((p) => ({
                                  ...p,
                                  tiers: p.tiers.filter((x) => x.id !== t.id),
                                }))
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg border px-4 py-3 text-xs">
                    <span>Fee Refundable on 1st Payout</span>
                    <Switch
                      disabled={!canUpdate}
                      checked={draft.feeRefundable}
                      onCheckedChange={(c) => setDraft((p) => ({ ...p, feeRefundable: c }))}
                    />
                  </div>
                  <div className="flex items-center gap-3 rounded-lg border px-4 py-2 text-xs">
                    <Label className="whitespace-nowrap">Max Allocation / Trader ($)</Label>
                    <Input
                      type="number"
                      step={50000}
                      disabled={!canUpdate}
                      className="h-8"
                      value={draft.maxAllocationCapUsd}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, maxAllocationCapUsd: Number(e.target.value) || 0 }))
                      }
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: Funded & Trading Rules */}
          <TabsContent value="funded" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Funded Stage Terms &amp; Rule Toggles</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <div className="space-y-1">
                    <Label className="text-xs">Profit Split %</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate}
                      value={draft.fundedRules.profitSplitPct}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          fundedRules: { ...p.fundedRules, profitSplitPct: Number(e.target.value) || 0 },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Payout Frequency</Label>
                    <Select
                      disabled={!canUpdate}
                      value={draft.fundedRules.payoutFrequency}
                      onValueChange={(v) =>
                        setDraft((p) => ({ ...p, fundedRules: { ...p.fundedRules, payoutFrequency: v } }))
                      }
                    >
                      <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Weekly">Weekly</SelectItem>
                        <SelectItem value="Bi-Weekly">Bi-Weekly</SelectItem>
                        <SelectItem value="Monthly">Monthly</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">1st Payout Delay</Label>
                    <Select
                      disabled={!canUpdate}
                      value={draft.fundedRules.firstWithdrawalDelay}
                      onValueChange={(v) =>
                        setDraft((p) => ({ ...p, fundedRules: { ...p.fundedRules, firstWithdrawalDelay: v } }))
                      }
                    >
                      <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="7 days">7 days</SelectItem>
                        <SelectItem value="14 days">14 days</SelectItem>
                        <SelectItem value="21 days">21 days</SelectItem>
                        <SelectItem value="30 days">30 days</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Min Payout ($)</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate}
                      value={draft.fundedRules.minPayoutUsd}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          fundedRules: { ...p.fundedRules, minPayoutUsd: Number(e.target.value) || 0 },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">1st Payout Cap %</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate}
                      value={draft.fundedRules.firstPayoutCapPct}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          fundedRules: { ...p.fundedRules, firstPayoutCapPct: Number(e.target.value) || 0 },
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="space-y-2 rounded-lg border p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">Consistency Rule (Best-Day Cap)</span>
                      <Switch
                        disabled={!canUpdate}
                        checked={draft.fundedRules.consistencyRule}
                        onCheckedChange={(c) =>
                          setDraft((p) => ({ ...p, fundedRules: { ...p.fundedRules, consistencyRule: c } }))
                        }
                      />
                    </div>
                    {draft.fundedRules.consistencyRule ? (
                      <div className="flex items-center gap-2">
                        <Label className="text-[11px]">Max Best-Day %</Label>
                        <Input
                          type="number"
                          className="h-7 w-20"
                          disabled={!canUpdate}
                          value={draft.fundedRules.consistencyMaxDayPct}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              fundedRules: {
                                ...p.fundedRules,
                                consistencyMaxDayPct: Number(e.target.value) || 35,
                              },
                            }))
                          }
                        />
                      </div>
                    ) : null}
                  </div>
                  <div className="space-y-2 rounded-lg border p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">Allow News Trading</span>
                      <Switch
                        disabled={!canUpdate}
                        checked={draft.fundedRules.allowNewsTrading}
                        onCheckedChange={(c) =>
                          setDraft((p) => ({ ...p, fundedRules: { ...p.fundedRules, allowNewsTrading: c } }))
                        }
                      />
                    </div>
                    {!draft.fundedRules.allowNewsTrading ? (
                      <div className="flex items-center gap-2">
                        <Label className="text-[11px]">Embargo Window (± mins)</Label>
                        <Input
                          type="number"
                          className="h-7 w-20"
                          disabled={!canUpdate}
                          value={draft.fundedRules.newsEmbargoMins}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              fundedRules: { ...p.fundedRules, newsEmbargoMins: Number(e.target.value) || 2 },
                            }))
                          }
                        />
                      </div>
                    ) : null}
                  </div>
                  <div className="flex items-center justify-between rounded-lg border p-3 text-xs">
                    <span className="font-medium">Allow Weekend Holding</span>
                    <Switch
                      disabled={!canUpdate}
                      checked={draft.fundedRules.allowWeekendHolding}
                      onCheckedChange={(c) =>
                        setDraft((p) => ({ ...p, fundedRules: { ...p.fundedRules, allowWeekendHolding: c } }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border p-3 text-xs">
                    <span className="font-medium">Allow EAs / Copy Trading</span>
                    <Switch
                      disabled={!canUpdate}
                      checked={draft.fundedRules.allowEaCopy}
                      onCheckedChange={(c) =>
                        setDraft((p) => ({ ...p, fundedRules: { ...p.fundedRules, allowEaCopy: c } }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border p-3 text-xs">
                    <span className="font-medium">Mandatory Stop-Loss</span>
                    <Switch
                      disabled={!canUpdate}
                      checked={draft.fundedRules.stopLossRequired}
                      onCheckedChange={(c) =>
                        setDraft((p) => ({ ...p, fundedRules: { ...p.fundedRules, stopLossRequired: c } }))
                      }
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: Scaling & Distribution */}
          <TabsContent value="scaling" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Identity, Platforms &amp; Scaling Plan</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Program Name</Label>
                    <Input
                      disabled={!canUpdate}
                      value={draft.name}
                      onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Supported Platforms</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_EDIT_PLATFORMS.map((plat) => {
                        const active = draft.platforms.includes(plat);
                        return (
                          <button
                            key={plat}
                            type="button"
                            disabled={!canUpdate}
                            onClick={() => togglePlatform(plat)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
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
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Catalog Tagline</Label>
                  <Textarea
                    rows={2}
                    disabled={!canUpdate}
                    value={draft.tagline}
                    onChange={(e) => setDraft((p) => ({ ...p, tagline: e.target.value }))}
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg border px-4 py-3 text-xs">
                    <span className="font-medium">Scaling Plan Enabled</span>
                    <Switch
                      disabled={!canUpdate}
                      checked={draft.scalingPlan.enabled}
                      onCheckedChange={(c) =>
                        setDraft((p) => ({ ...p, scalingPlan: { ...p.scalingPlan, enabled: c } }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border px-4 py-3 text-xs">
                    <span className="font-medium">Increase Profit Split on Scale</span>
                    <Switch
                      disabled={!canUpdate || !draft.scalingPlan.enabled}
                      checked={draft.scalingPlan.increaseSplitOnScale}
                      onCheckedChange={(c) =>
                        setDraft((p) => ({ ...p, scalingPlan: { ...p.scalingPlan, increaseSplitOnScale: c } }))
                      }
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-xs">Trigger Payouts</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate || !draft.scalingPlan.enabled}
                      value={draft.scalingPlan.triggerPayouts}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, scalingPlan: { ...p.scalingPlan, triggerPayouts: Number(e.target.value) || 1 } }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Scale % / Step</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate || !draft.scalingPlan.enabled}
                      value={draft.scalingPlan.scalePctPerStep}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, scalingPlan: { ...p.scalingPlan, scalePctPerStep: Number(e.target.value) || 5 } }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Max Scaled Capital ($)</Label>
                    <Input
                      type="number"
                      step={50000}
                      disabled={!canUpdate || !draft.scalingPlan.enabled}
                      value={draft.scalingPlan.maxScaleAmount}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, scalingPlan: { ...p.scalingPlan, maxScaleAmount: Number(e.target.value) || 0 } }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Max Profit Split %</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate || !draft.scalingPlan.enabled}
                      value={draft.scalingPlan.maxProfitSplitPct}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, scalingPlan: { ...p.scalingPlan, maxProfitSplitPct: Number(e.target.value) || 0 } }))
                      }
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 5: Version History & Rollback */}
          <TabsContent value="history" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Published Version History — {liveProgram.name}</CardTitle>
                <CardDescription>Immutable snapshots created on every publish. Rolling back creates a new version.</CardDescription>
              </CardHeader>
              <CardContent className="divide-y rounded-lg border p-0">
                {versions.length === 0 ? (
                  <p className="p-6 text-center text-xs text-muted-foreground">No version history yet. Publish an edit to create v1.</p>
                ) : (
                  versions.map((v, idx) => (
                    <div key={v.versionId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold">v{v.versionNumber}</span>
                          {idx === 0 ? <StatusBadge tone="success">Live</StatusBadge> : null}
                          <Badge variant="outline" className="text-[10px]">{v.rolloutPolicy.replace(/_/g, " ")}</Badge>
                        </div>
                        <p className="text-muted-foreground">{v.actor} · {new Date(v.publishedAt).toLocaleString()}</p>
                        <p className="font-mono text-[11px] text-foreground/90">{v.diffSummary}</p>
                        <p className="italic text-muted-foreground">“{v.reason}”</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => {
                            setDraft(deepCopy(v.snapshot));
                            toast({ title: `Loaded v${v.versionNumber} into draft` });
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
                            onClick={() => handleRollback(v.versionId, v.versionNumber)}
                          >
                            <RotateCcw className="mr-1 h-3 w-3" />
                            Rollback
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Publish Live-Impact Confirmation Dialog */}
      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Publish {draft.name} v{currentVersion + 1}?</DialogTitle>
            <DialogDescription>
              Review actuarial impact, rollout policy, and exact field diffs before going live.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/30 p-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-muted-foreground">Pass Rate</p>
                <p className="font-mono font-bold">
                  {delta.beforePassRatePct}% → {delta.afterPassRatePct}%
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Net Margin</p>
                <p className="font-mono font-bold">
                  {delta.beforeNetMarginPct}% → {delta.afterNetMarginPct}%
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Avg Ticket</p>
                <p className="font-mono font-bold">
                  {formatCurrency(delta.beforeAvgFeeUsd)} → {formatCurrency(delta.afterAvgFeeUsd)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Grandfathered</p>
                <p className="font-mono font-bold">{delta.grandfatheredRunningAccounts.toLocaleString()}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Rollout Policy</Label>
                <Select
                  value={rolloutPolicy}
                  onValueChange={(v) => setRolloutPolicy(v as RolloutPolicy)}
                >
                  <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(ROLLOUT_LABELS).map(([k, lbl]) => (
                      <SelectItem key={k} value={k} className="text-xs">{lbl}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {rolloutPolicy === "scheduled_cutover" ? (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Scheduled Cutover</Label>
                  <Input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                  />
                </div>
              ) : null}
            </div>

            <div className="max-h-48 overflow-y-auto divide-y rounded-lg border text-xs">
              {diffs.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <p className="font-semibold">
                      <span className="text-muted-foreground">[{d.section}]</span> {d.label}
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {d.before} → <span className="font-semibold text-foreground">{d.after}</span>
                    </p>
                  </div>
                  <StatusBadge
                    tone={d.riskImpact === "high" ? "danger" : d.riskImpact === "medium" ? "warning" : "info"}
                  >
                    {d.riskImpact}
                  </StatusBadge>
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Audit Reason (min 8 chars)</Label>
              <Textarea
                rows={2}
                value={publishReason}
                onChange={(e) => setPublishReason(e.target.value)}
                placeholder="Document commercial or risk rationale for this version..."
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPublishOpen(false)}>Cancel</Button>
            <Button onClick={handleConfirmPublish}>Publish v{currentVersion + 1}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
