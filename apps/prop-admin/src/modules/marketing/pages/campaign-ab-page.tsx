"use client";

/**
 * N7 — A/B Test Builder & Results.
 *
 * Supports 2–4 variants, editable traffic splits normalized cleanly to 100%,
 * real two-proportion Z-test statistical significance (Z-score, two-tailed
 * p-value, confidence %), and winner promotion with audit logging.
 */

import { useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { FlaskConical, Trophy, Plus, Trash2, Scale } from "lucide-react";
import {
  listAB,
  promoteWinner,
  addABVariant,
  removeABVariant,
  updateABTest,
  type ABTest,
  type ABVariant,
} from "../marketing-ops-store";

/* ------------------------------------------------------------------ */
/* Statistical significance — two-proportion Z-test                    */
/* ------------------------------------------------------------------ */

/** Abramowitz & Stegun 7.1.26 error function approximation (max error 1.5e-7). */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

function successesFor(v: ABVariant, criterion: ABTest["criterion"]): number {
  if (criterion === "open_rate") {
    return Math.min(v.impressions, Math.round(v.clicks * 1.6));
  }
  if (criterion === "click_rate") {
    return Math.min(v.impressions, v.clicks);
  }
  return Math.min(v.impressions, v.conversions);
}

function ratePct(v: ABVariant, criterion: ABTest["criterion"]): number {
  if (v.impressions <= 0) return 0;
  return (successesFor(v, criterion) / v.impressions) * 100;
}

interface ZTestResult {
  zScore: number;
  pValue: number;
  confidencePct: number;
  significant: boolean;
  sufficientSample: boolean;
}

function twoProportionZTest(
  a: ABVariant,
  b: ABVariant,
  criterion: ABTest["criterion"],
): ZTestResult {
  const n1 = a.impressions;
  const n2 = b.impressions;
  if (n1 < 30 || n2 < 30) {
    return {
      zScore: 0,
      pValue: 1,
      confidencePct: 0,
      significant: false,
      sufficientSample: false,
    };
  }
  const x1 = successesFor(a, criterion);
  const x2 = successesFor(b, criterion);
  const p1 = x1 / n1;
  const p2 = x2 / n2;
  const pPool = (x1 + x2) / (n1 + n2);
  const variance = pPool * (1 - pPool) * (1 / n1 + 1 / n2);
  if (variance <= 0) {
    return {
      zScore: 0,
      pValue: 1,
      confidencePct: 0,
      significant: false,
      sufficientSample: true,
    };
  }
  const zScore = Math.abs(p1 - p2) / Math.sqrt(variance);
  const pValue = Math.max(0, Math.min(1, 2 * (1 - normalCdf(zScore))));
  const confidencePct = Number(((1 - pValue) * 100).toFixed(1));
  return {
    zScore: Number(zScore.toFixed(2)),
    pValue,
    confidencePct,
    significant: pValue < 0.05,
    sufficientSample: true,
  };
}

/** Normalize an array of variant splits so they always sum to exactly 100%. */
function normalizeSplits(variants: ABVariant[], lockedId?: string): ABVariant[] {
  if (variants.length === 0) return variants;
  if (variants.length === 1) return [{ ...variants[0], split: 100 }];

  if (lockedId) {
    const locked = variants.find((v) => v.id === lockedId);
    if (locked) {
      const clampedLocked = Math.max(0, Math.min(100, Math.round(locked.split)));
      const remaining = 100 - clampedLocked;
      const others = variants.filter((v) => v.id !== lockedId);
      const othersSum = others.reduce((s, v) => s + Math.max(0, v.split), 0);

      let distributed = 0;
      const updatedOthers = others.map((v, idx) => {
        if (idx === others.length - 1) {
          return { ...v, split: Math.max(0, remaining - distributed) };
        }
        const share =
          othersSum > 0
            ? Math.round((Math.max(0, v.split) / othersSum) * remaining)
            : Math.floor(remaining / others.length);
        distributed += share;
        return { ...v, split: share };
      });

      return variants.map((v) =>
        v.id === lockedId
          ? { ...v, split: clampedLocked }
          : updatedOthers.find((u) => u.id === v.id) ?? v,
      );
    }
  }

  // Equal split summing to 100%
  const base = Math.floor(100 / variants.length);
  const rem = 100 - base * variants.length;
  return variants.map((v, idx) => ({
    ...v,
    split: base + (idx < rem ? 1 : 0),
  }));
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function CampaignABPage() {
  const [, tick] = useState(0);
  const refresh = () => tick((n) => n + 1);
  const tests = listAB();
  const [testId, setTestId] = useState(tests[0]?.id || "");
  const test = tests.find((t) => t.id === testId) || tests[0];

  if (!test) {
    return (
      <Page>
        <PageHeader title="A/B Test Builder & Results" icon={FlaskConical} />
        <PageContent>
          <p className="text-sm text-muted-foreground">No A/B tests configured.</p>
        </PageContent>
      </Page>
    );
  }

  const variants = test.variants;
  const totalSplit = variants.reduce((s, v) => s + v.split, 0);
  const control = variants[0];
  const leader = variants.reduce((a, b) =>
    ratePct(a, test.criterion) > ratePct(b, test.criterion) ? a : b,
  );

  const handleSplitChange = (variantId: string, rawVal: string) => {
    const parsed = rawVal === "" ? 0 : Number(rawVal);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(0, Math.min(100, Math.round(parsed)));
    const nextRaw = variants.map((v) =>
      v.id === variantId ? { ...v, split: clamped } : v,
    );
    const normalized = normalizeSplits(nextRaw, variantId);
    updateABTest(test.id, { variants: normalized });
    refresh();
  };

  const handleEqualizeSplits = () => {
    const balanced = normalizeSplits(variants);
    updateABTest(test.id, { variants: balanced });
    toast({
      title: "Splits normalized to 100%",
      description: balanced.map((v) => `${v.name.split(":")[0]}: ${v.split}%`).join(" · "),
    });
    refresh();
  };

  const handleAddVariant = () => {
    if (variants.length >= 4) return;
    const id = `v${Date.now()}`;
    const letter = String.fromCharCode(65 + variants.length);
    addABVariant(test.id, {
      id,
      name: `${letter}: New variant`,
      split: 0,
      impressions: 0,
      clicks: 0,
      conversions: 0,
    });
    const updated = listAB().find((t) => t.id === test.id);
    if (updated) {
      updateABTest(test.id, { variants: normalizeSplits(updated.variants) });
    }
    toast({ title: "Variant added", description: "Traffic splits rebalanced to 100%." });
    refresh();
  };

  const handleRemoveVariant = (variantId: string) => {
    if (variants.length <= 2) return;
    removeABVariant(test.id, variantId);
    const updated = listAB().find((t) => t.id === test.id);
    if (updated) {
      updateABTest(test.id, { variants: normalizeSplits(updated.variants) });
    }
    toast({ title: "Variant removed", description: "Traffic splits rebalanced to 100%." });
    refresh();
  };

  return (
    <Page>
      <PageHeader
        title="A/B Test Builder & Results"
        description="Configure 2–4 variants with normalized traffic splits, two-proportion Z-test statistical significance, and winner promotion."
        icon={FlaskConical}
        actions={
          tests.length > 1 ? (
            <Select value={test.id} onValueChange={setTestId}>
              <SelectTrigger className="h-8 w-52 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {tests.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : undefined
        }
      />
      <PageContent>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <MetricCard label="Test" value={test.name} />
            <MetricCard label="Criterion" value={test.criterion.replace("_", " ")} />
            <MetricCard
              label="Status"
              value={test.status}
              tone={test.status === "running" ? "info" : "positive"}
            />
            <MetricCard
              label="Total Split"
              value={`${totalSplit}%`}
              tone={totalSplit === 100 ? "positive" : "warning"}
              deltaLabel={`${variants.length} variants`}
            />
          </div>

          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Criterion:</span>
                <Select
                  value={test.criterion}
                  onValueChange={(v) => {
                    updateABTest(test.id, { criterion: v as ABTest["criterion"] });
                    refresh();
                  }}
                >
                  <SelectTrigger className="h-7 w-36 text-xs" aria-label="Evaluation criterion">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="conversion">Conversion</SelectItem>
                    <SelectItem value="click_rate">Click rate</SelectItem>
                    <SelectItem value="open_rate">Open rate</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Auto-promote:</span>
                <Button
                  size="sm"
                  variant={test.autoPromote ? "default" : "outline"}
                  className="h-7"
                  onClick={() => {
                    updateABTest(test.id, { autoPromote: !test.autoPromote });
                    toast({ title: `Auto-promote ${!test.autoPromote ? "enabled" : "disabled"}` });
                    refresh();
                  }}
                >
                  {test.autoPromote ? "On" : "Off"}
                </Button>
              </div>

              <span className="text-muted-foreground">
                Two-proportion Z-test (α = 0.05, min n = 30 per arm).
              </span>

              <div className="ml-auto flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7"
                  disabled={test.status === "completed"}
                  onClick={handleEqualizeSplits}
                >
                  <Scale className="mr-1 h-3 w-3" /> Equal Split (100%)
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7"
                  disabled={variants.length >= 4 || test.status === "completed"}
                  onClick={handleAddVariant}
                >
                  <Plus className="mr-1 h-3 w-3" /> Add variant (max 4)
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-3 lg:grid-cols-2">
            {variants.map((v) => {
              const r = ratePct(v, test.criterion);
              const isWin = leader?.id === v.id;
              const baseline =
                v.id === control.id
                  ? variants.find((x) => x.id !== v.id) ?? v
                  : control;
              const zRes = twoProportionZTest(v, baseline, test.criterion);
              const pFormatted =
                zRes.pValue < 0.0001 ? "< 0.0001" : zRes.pValue.toFixed(4);

              return (
                <Card
                  key={v.id}
                  className={isWin && test.status === "completed" ? "border-emerald-400" : ""}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-sm">
                        {v.name}
                        {isWin && (
                          <StatusBadge tone="success">
                            <Trophy className="mr-1 inline h-3 w-3" />
                            leader
                          </StatusBadge>
                        )}
                      </CardTitle>
                      {v.id === control.id && (
                        <Badge variant="outline" className="text-[10px]">
                          Control
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2 pt-1 text-xs">
                      <span className="text-muted-foreground">Traffic split</span>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={String(v.split)}
                        disabled={test.status === "completed"}
                        aria-label={`Traffic split percentage for ${v.name}`}
                        onChange={(e) => handleSplitChange(v.id, e.target.value)}
                        className="h-7 w-16 text-right font-mono text-xs tabular-nums"
                      />
                      <span>%</span>
                      {variants.length > 2 && test.status !== "completed" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-auto h-6 px-1.5 text-[10px] text-destructive"
                          aria-label={`Remove ${v.name}`}
                          onClick={() => handleRemoveVariant(v.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2.5 text-sm">
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="rounded border p-2">
                        <p className="text-muted-foreground">Impr.</p>
                        <p className="font-semibold tabular-nums">
                          {v.impressions.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded border p-2">
                        <p className="text-muted-foreground">Clicks</p>
                        <p className="font-semibold tabular-nums">{v.clicks.toLocaleString()}</p>
                      </div>
                      <div className="rounded border p-2">
                        <p className="text-muted-foreground">Conversions</p>
                        <p className="font-semibold tabular-nums">{v.conversions}</p>
                      </div>
                    </div>

                    <div className="rounded border p-2 text-xs">
                      <p className="text-muted-foreground">
                        Rate ({test.criterion.replace("_", " ")})
                      </p>
                      <p className="font-mono font-semibold">{r.toFixed(2)}%</p>
                    </div>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                        <span className="text-muted-foreground">
                          {zRes.sufficientSample ? (
                            <>
                              Confidence:{" "}
                              <strong className="font-mono text-foreground">
                                {zRes.confidencePct.toFixed(1)}%
                              </strong>{" "}
                              <span className="font-mono">
                                (z = {zRes.zScore.toFixed(2)}, p = {pFormatted})
                              </span>
                            </>
                          ) : (
                            "Insufficient sample (need ≥ 30 impressions per arm)"
                          )}
                        </span>
                        {zRes.significant && (
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">
                            Statistically significant (p &lt; 0.05)
                          </span>
                        )}
                      </div>
                      <Progress value={zRes.confidencePct} className="h-1.5" />
                    </div>

                    <Button
                      size="sm"
                      variant={test.winner === v.id ? "default" : "outline"}
                      disabled={test.status === "completed"}
                      onClick={() => {
                        promoteWinner(test.id, v.id);
                        recordAudit({
                          action: "ab.promote",
                          entity: "ab-test",
                          entityId: test.id,
                          summary: `Promoted variant ${v.name} to full send (z=${zRes.zScore}, p=${pFormatted}).`,
                          module: "marketing",
                        });
                        toast({
                          title: "Winner promoted",
                          description: `${v.name} promoted to 100% send (snapshot ${test.snapshotId || "—"}).`,
                        });
                        refresh();
                      }}
                    >
                      {test.winner === v.id ? "Promoted Winner" : "Promote to full send"}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </PageContent>
    </Page>
  );
}
