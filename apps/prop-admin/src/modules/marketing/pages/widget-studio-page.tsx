"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  formatDisplayCurrency,
  generateWidgetEmbedSnippet,
  getEmbedWidgetConfigVersion,
  readEmbedWidgetConfig,
  subscribeEmbedWidgetConfig,
  UI_CURRENCY_ORDER,
  UI_LOCALE_ORDER,
  UI_LOCALE_SPECS,
  updateEmbedWidgetConfig,
  type EmbedWidgetType,
} from "@pfaas/platform-core";
import { Check, Code2, Copy, Eye, LayoutGrid, Palette, Sparkles, Trophy, Wallet } from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

const PRESET_ACCENTS = ["#1B5E3F", "#0F766E", "#1D4ED8", "#7C3AED", "#B45309", "#111827"];

const PREVIEW_PROGRAMS = [
  { name: "$25K 2-Step Standard", priceUsd: 189, split: "80%", target: "8% / 5%", maxDd: "10%" },
  { name: "$100K 2-Step Pro", priceUsd: 499, split: "85%", target: "8% / 5%", maxDd: "10%" },
  { name: "$200K 1-Step Velocity", priceUsd: 979, split: "90%", target: "10%", maxDd: "6%" },
  { name: "$50K Futures Intraday", priceUsd: 149, split: "90%", target: "$3,000", maxDd: "$2,500 EOD" },
];

const PREVIEW_PAYOUTS = [
  { trader: "Alex R.", country: "GB", amountUsd: 8_420, rail: "Riseworks", time: "14m ago" },
  { trader: "Nadia M.", country: "AE", amountUsd: 12_150, rail: "USDT TRC-20", time: "41m ago" },
  { trader: "Kenji T.", country: "JP", amountUsd: 4_890, rail: "Wise Wire", time: "1h ago" },
  { trader: "Elena V.", country: "DE", amountUsd: 16_300, rail: "SEPA Instant", time: "2h ago" },
];

const PREVIEW_LEADERBOARD = [
  { rank: 1, trader: "Elena Rostova", account: "$200K Funded", returnPct: "+18.4%", pnlUsd: 36_800 },
  { rank: 2, trader: "Alex Rivera", account: "$200K Funded", returnPct: "+14.2%", pnlUsd: 28_420 },
  { rank: 3, trader: "Nadia Al-Mansoor", account: "$100K Crypto", returnPct: "+12.9%", pnlUsd: 12_900 },
  { rank: 4, trader: "Kenji Takahashi", account: "$100K Funded", returnPct: "+10.6%", pnlUsd: 10_600 },
];

export function WidgetStudioPage() {
  const { tenant } = usePlatform();
  const tenantId = tenant.id;
  const [copiedMode, setCopiedMode] = useState<"script" | "iframe" | null>(null);

  const version = useSyncExternalStore(
    subscribeEmbedWidgetConfig,
    getEmbedWidgetConfigVersion,
    () => 0,
  );
  const config = useMemo(() => {
    void version;
    return readEmbedWidgetConfig(tenantId);
  }, [tenantId, version]);

  const snippets = useMemo(() => generateWidgetEmbedSnippet(config), [config]);

  const patch = (next: Partial<typeof config>) => {
    updateEmbedWidgetConfig(tenantId, next);
  };

  const copySnippet = (mode: "script" | "iframe") => {
    const text = mode === "script" ? snippets.scriptTag : snippets.iframeTag;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedMode(mode);
    setTimeout(() => setCopiedMode(null), 1800);
    toast({
      title: mode === "script" ? "Script snippet copied" : "iFrame snippet copied",
      description: `Embed ready for ${tenant.branding.name} external marketing sites.`,
    });
  };

  const isDark = config.surfaceTheme === "dark";

  return (
    <Page>
      <PageHeader
        title="Embeddable Widget Studio"
        description="Customize live challenge tables, verified payout tickers, and leaderboards for your external marketing site."
        icon={Code2}
        actions={
          <Button
            size="sm"
            onClick={() => copySnippet("script")}
            className="gap-1.5 whitespace-nowrap"
          >
            {copiedMode === "script" ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copy Embed Script
          </Button>
        }
      />

      <PageContent>
        <div
          data-testid="widget-studio-workspace"
          className="grid gap-5 lg:grid-cols-12"
        >
          {/* Left: Visual Controls */}
          <Card className="lg:col-span-5">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Palette className="h-4 w-4 text-primary" />
                Widget Appearance &amp; Behavior
              </CardTitle>
              <CardDescription className="text-xs">
                Changes update the live preview and embed code in real time.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Widget Type</Label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "challenge_table", label: "Plans", icon: LayoutGrid },
                      { id: "payout_ticker", label: "Payouts", icon: Wallet },
                      { id: "leaderboard", label: "Leaders", icon: Trophy },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = config.widgetType === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => patch({ widgetType: item.id as EmbedWidgetType })}
                        className={cn(
                          "flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-colors",
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-card text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="widget-heading" className="text-xs font-medium">
                  Widget Heading
                </Label>
                <Input
                  id="widget-heading"
                  value={config.customHeading}
                  onChange={(e) => patch({ customHeading: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Surface Theme</Label>
                  <div className="grid grid-cols-2 gap-1 rounded-md border bg-muted/40 p-0.5">
                    {(["light", "dark"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => patch({ surfaceTheme: mode })}
                        className={cn(
                          "rounded px-2 py-1 text-xs font-medium capitalize transition-colors",
                          config.surfaceTheme === mode
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground",
                        )}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="widget-radius" className="text-xs font-medium">
                    Corner Radius ({config.borderRadiusPx}px)
                  </Label>
                  <input
                    id="widget-radius"
                    type="range"
                    min={4}
                    max={24}
                    value={config.borderRadiusPx}
                    onChange={(e) => patch({ borderRadiusPx: Number(e.target.value) })}
                    className="mt-1.5 w-full accent-primary"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Brand Accent Color</Label>
                <div className="flex flex-wrap items-center gap-2">
                  {PRESET_ACCENTS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => patch({ accentColor: hex })}
                      aria-label={`Select accent ${hex}`}
                      className={cn(
                        "h-7 w-7 rounded-full border-2 transition-transform",
                        config.accentColor.toLowerCase() === hex.toLowerCase()
                          ? "scale-110 border-foreground"
                          : "border-transparent",
                      )}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <Input
                    value={config.accentColor}
                    onChange={(e) => patch({ accentColor: e.target.value })}
                    className="h-7 w-24 font-mono text-xs"
                    aria-label="Custom accent hex color"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Currency</Label>
                  <div className="flex flex-wrap gap-1">
                    {UI_CURRENCY_ORDER.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => patch({ currency: c })}
                        className={cn(
                          "rounded border px-2 py-1 font-mono text-[11px] transition-colors",
                          config.currency === c
                            ? "border-primary bg-primary/10 font-semibold text-primary"
                            : "border-border text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Locale</Label>
                  <div className="flex flex-wrap gap-1">
                    {UI_LOCALE_ORDER.map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => patch({ locale: loc })}
                        className={cn(
                          "rounded border px-2 py-1 font-mono text-[11px] transition-colors",
                          config.locale === loc
                            ? "border-primary bg-primary/10 font-semibold text-primary"
                            : "border-border text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {UI_LOCALE_SPECS[loc].shortTag}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 border-t pt-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium">Compact Row Density</p>
                    <p className="text-[11px] text-muted-foreground">
                      Tighter vertical spacing for hero landing sections.
                    </p>
                  </div>
                  <Switch
                    checked={config.compactMode}
                    onCheckedChange={(checked) => patch({ compactMode: checked })}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium">Show Verified Attribution Footer</p>
                    <p className="text-[11px] text-muted-foreground">
                      Displays real-time audit timestamp inside widget footer.
                    </p>
                  </div>
                  <Switch
                    checked={config.showPoweredBy}
                    onCheckedChange={(checked) => patch({ showPoweredBy: checked })}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Right: Live Interactive Preview + Copyable Snippets */}
          <div className="space-y-5 lg:col-span-7">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Eye className="h-4 w-4 text-primary" />
                      Live Site Preview
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Rendered with {config.surfaceTheme} surface, {config.currency} pricing, and{" "}
                      {UI_LOCALE_SPECS[config.locale].dir.toUpperCase()} layout direction.
                    </CardDescription>
                  </div>
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {config.widgetType}
                  </span>
                </div>
              </CardHeader>
              <CardContent>
                <div
                  data-testid="widget-live-preview"
                  dir={UI_LOCALE_SPECS[config.locale].dir}
                  className={cn(
                    "border p-5 transition-all",
                    isDark
                      ? "border-slate-800 bg-slate-950 text-slate-100"
                      : "border-slate-200 bg-white text-slate-900",
                  )}
                  style={{ borderRadius: `${config.borderRadiusPx}px` }}
                >
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold tracking-tight">
                        {config.customHeading || `${tenant.branding.name} Live Widget`}
                      </h3>
                      <p
                        className={cn(
                          "text-xs",
                          isDark ? "text-slate-400" : "text-slate-500",
                        )}
                      >
                        Synced with live firm pricing &amp; verified payout ledger
                      </p>
                    </div>
                    <span
                      className="rounded-md px-2.5 py-1 text-[11px] font-semibold text-white"
                      style={{ backgroundColor: config.accentColor }}
                    >
                      Live Feed · {config.currency}
                    </span>
                  </div>

                  {config.widgetType === "challenge_table" ? (
                    <div className="space-y-2">
                      {PREVIEW_PROGRAMS.slice(0, config.maxRows).map((prog) => (
                        <div
                          key={prog.name}
                          className={cn(
                            "flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5",
                            config.compactMode ? "py-2" : "py-3",
                            isDark
                              ? "border-slate-800 bg-slate-900/70"
                              : "border-slate-200 bg-slate-50/70",
                          )}
                        >
                          <div>
                            <p className="text-xs font-semibold">{prog.name}</p>
                            <p
                              className={cn(
                                "text-[11px]",
                                isDark ? "text-slate-400" : "text-slate-500",
                              )}
                            >
                              Split {prog.split} · Target {prog.target} · Max DD {prog.maxDd}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-sm font-bold tabular-nums">
                              {formatDisplayCurrency(prog.priceUsd, config.currency, { decimals: 0 })}
                            </span>
                            <span
                              className="rounded-md px-2.5 py-1 text-[11px] font-semibold text-white"
                              style={{ backgroundColor: config.accentColor }}
                            >
                              Start Now
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : config.widgetType === "payout_ticker" ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {PREVIEW_PAYOUTS.slice(0, config.maxRows).map((row) => (
                        <div
                          key={row.trader}
                          className={cn(
                            "flex items-center justify-between rounded-lg border px-3.5",
                            config.compactMode ? "py-2" : "py-3",
                            isDark
                              ? "border-slate-800 bg-slate-900/70"
                              : "border-slate-200 bg-slate-50/70",
                          )}
                        >
                          <div>
                            <p className="text-xs font-semibold">
                              {row.trader} ({row.country})
                            </p>
                            <p
                              className={cn(
                                "text-[11px]",
                                isDark ? "text-slate-400" : "text-slate-500",
                              )}
                            >
                              {row.rail} · {row.time}
                            </p>
                          </div>
                          <span
                            className="font-mono text-sm font-bold tabular-nums"
                            style={{ color: isDark ? "#34d399" : config.accentColor }}
                          >
                            {formatDisplayCurrency(row.amountUsd, config.currency, { decimals: 0 })}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {PREVIEW_LEADERBOARD.slice(0, config.maxRows).map((row) => (
                        <div
                          key={row.rank}
                          className={cn(
                            "flex items-center justify-between rounded-lg border px-3.5",
                            config.compactMode ? "py-2" : "py-3",
                            isDark
                              ? "border-slate-800 bg-slate-900/70"
                              : "border-slate-200 bg-slate-50/70",
                          )}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold text-white tabular-nums"
                              style={{ backgroundColor: config.accentColor }}
                            >
                              #{row.rank}
                            </span>
                            <div>
                              <p className="text-xs font-semibold">{row.trader}</p>
                              <p
                                className={cn(
                                  "text-[11px]",
                                  isDark ? "text-slate-400" : "text-slate-500",
                                )}
                              >
                                {row.account}
                              </p>
                            </div>
                          </div>
                          <div className="text-end font-mono tabular-nums">
                            <p className="text-xs font-bold text-emerald-500">{row.returnPct}</p>
                            <p
                              className={cn(
                                "text-[11px]",
                                isDark ? "text-slate-400" : "text-slate-500",
                              )}
                            >
                              {formatDisplayCurrency(row.pnlUsd, config.currency, { decimals: 0 })}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {config.showPoweredBy ? (
                    <div
                      className={cn(
                        "mt-4 flex items-center justify-between border-t pt-2.5 text-[10px]",
                        isDark
                          ? "border-slate-800 text-slate-400"
                          : "border-slate-200 text-slate-500",
                      )}
                    >
                      <span className="flex items-center gap-1">
                        <Sparkles className="h-3 w-3" />
                        Verified by {tenant.branding.name} Live Ledger
                      </span>
                      <span className="font-mono">SLA 99.98%</span>
                    </div>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            {/* Embed Snippet Code Tabs */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Generated Embed Code</CardTitle>
                <CardDescription className="text-xs">
                  Paste directly into Webflow, Framer, WordPress, or Next.js marketing pages.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Tabs defaultValue="script">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <TabsList className="h-8">
                      <TabsTrigger value="script" className="text-xs">
                        Async Script
                      </TabsTrigger>
                      <TabsTrigger value="iframe" className="text-xs">
                        Responsive iFrame
                      </TabsTrigger>
                    </TabsList>
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() => copySnippet("script")}
                      >
                        <Copy className="h-3 w-3" />
                        Copy Script
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() => copySnippet("iframe")}
                      >
                        <Copy className="h-3 w-3" />
                        Copy iFrame
                      </Button>
                    </div>
                  </div>
                  <TabsContent value="script">
                    <pre className="overflow-x-auto rounded-lg border bg-muted/50 p-3 font-mono text-[11px] leading-relaxed text-foreground">
                      {snippets.scriptTag}
                    </pre>
                  </TabsContent>
                  <TabsContent value="iframe">
                    <pre className="overflow-x-auto rounded-lg border bg-muted/50 p-3 font-mono text-[11px] leading-relaxed text-foreground">
                      {snippets.iframeTag}
                    </pre>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        </div>
      </PageContent>
    </Page>
  );
}
