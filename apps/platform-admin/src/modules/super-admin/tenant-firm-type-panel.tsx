"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  ARCHETYPE_FEATURE_CATALOG,
  ARCHETYPE_SHORT_LABELS,
  DRAWDOWN_MODEL_LABELS,
  PROP_FIRM_ARCHETYPE_ORDER,
  PROP_FIRM_TYPE_CATALOG,
  PROP_FIRM_TYPE_ORDER,
  getEffectiveTraderArchetypes,
  getTenantArchetypeVersion,
  getTenantFirmProfilesVersion,
  mapPropFirmTypeToArchetype,
  publishCrossAppEvent,
  readTenantArchetypeConfig,
  readTenantFirmProfile,
  subscribeTenantArchetypeConfig,
  subscribeTenantFirmProfiles,
  updateTenantArchetypeConfig,
  updateTenantFirmProfile,
  type DrawdownModelId,
  type PropFirmArchetype,
  type PropFirmTypeId,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/platform/console-store";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { ArrowUpRight, Layers, Save, Check, ShieldCheck, Users } from "lucide-react";

interface TenantFirmTypePanelProps {
  tenantId: string;
  tenantName: string;
  initialFirmType?: PropFirmTypeId;
  actorName: string;
  onSyncTenantMeta?: (patch: {
    firmType: PropFirmTypeId;
    supportedPlatforms: string[];
    dataFeeds: string[];
    marketSchedule: string;
    drawdownModel: DrawdownModelId;
  }) => void;
}

export function TenantFirmTypePanel({
  tenantId,
  tenantName,
  initialFirmType,
  actorName,
  onSyncTenantMeta,
}: TenantFirmTypePanelProps) {
  const { navigate } = usePlatform();
  const version = useSyncExternalStore(
    subscribeTenantFirmProfiles,
    getTenantFirmProfilesVersion,
    () => 0,
  );
  const archetypeVersion = useSyncExternalStore(
    subscribeTenantArchetypeConfig,
    getTenantArchetypeVersion,
    () => 0,
  );
  const saved = readTenantFirmProfile(tenantId, initialFirmType);
  const savedArchetype = readTenantArchetypeConfig(
    tenantId,
    mapPropFirmTypeToArchetype(saved.firmType),
  );
  const effectiveTraderVisible = getEffectiveTraderArchetypes(savedArchetype);

  const [firmType, setFirmType] = useState<PropFirmTypeId>(saved.firmType);
  const [enabledArchetypes, setEnabledArchetypes] = useState<PropFirmArchetype[]>(
    savedArchetype.enabledArchetypes,
  );
  const [supportedPlatforms, setSupportedPlatforms] = useState<string[]>(saved.supportedPlatforms);
  const [primaryPlatform, setPrimaryPlatform] = useState<string>(saved.primaryPlatform);
  const [dataFeeds, setDataFeeds] = useState<string[]>(saved.dataFeeds);
  const [drawdownModel, setDrawdownModel] = useState<DrawdownModelId>(saved.drawdownModel);
  const [marketSchedule, setMarketSchedule] = useState<string>(saved.marketSchedule);
  const [is24x7, setIs24x7] = useState<boolean>(saved.is24x7);
  const [supportsShortingMargin, setSupportsShortingMargin] = useState<boolean>(saved.supportsShortingMargin);
  const [supportsContractExpirations, setSupportsContractExpirations] = useState<boolean>(saved.supportsContractExpirations);
  const [supportsPerpetualFunding, setSupportsPerpetualFunding] = useState<boolean>(saved.supportsPerpetualFunding);
  const [defaultLeverage, setDefaultLeverage] = useState<number>(saved.defaultLeverage);

  useEffect(() => {
    void version;
    void archetypeVersion;
    const latest = readTenantFirmProfile(tenantId, initialFirmType);
    const latestArch = readTenantArchetypeConfig(
      tenantId,
      mapPropFirmTypeToArchetype(latest.firmType),
    );
    setFirmType(latest.firmType);
    setEnabledArchetypes(latestArch.enabledArchetypes);
    setSupportedPlatforms(latest.supportedPlatforms);
    setPrimaryPlatform(latest.primaryPlatform);
    setDataFeeds(latest.dataFeeds);
    setDrawdownModel(latest.drawdownModel);
    setMarketSchedule(latest.marketSchedule);
    setIs24x7(latest.is24x7);
    setSupportsShortingMargin(latest.supportsShortingMargin);
    setSupportsContractExpirations(latest.supportsContractExpirations);
    setSupportsPerpetualFunding(latest.supportsPerpetualFunding);
    setDefaultLeverage(latest.defaultLeverage);
  }, [tenantId, initialFirmType, version, archetypeVersion]);

  const spec = PROP_FIRM_TYPE_CATALOG[firmType];

  const handleSelectArchetype = (nextType: PropFirmTypeId) => {
    if (nextType === firmType) return;
    const nextSpec = PROP_FIRM_TYPE_CATALOG[nextType];
    const primaryArch = mapPropFirmTypeToArchetype(nextType);
    setFirmType(nextType);
    setEnabledArchetypes((prev) =>
      prev.includes(primaryArch) ? prev : [primaryArch, ...prev],
    );
    setSupportedPlatforms([...nextSpec.defaultPlatforms]);
    setPrimaryPlatform(nextSpec.defaultPlatforms[0]);
    setDataFeeds([nextSpec.defaultDataFeed]);
    setDrawdownModel(nextSpec.defaultDrawdownModel);
    setMarketSchedule(nextSpec.marketSchedule);
    setIs24x7(nextSpec.is24x7);
    setSupportsShortingMargin(nextSpec.supportsShortingMargin);
    setSupportsContractExpirations(nextSpec.supportsContractExpirations);
    setSupportsPerpetualFunding(nextSpec.supportsPerpetualFunding);
    setDefaultLeverage(nextSpec.defaultLeverage);
  };

  const toggleHybridArchetype = (arch: PropFirmArchetype) => {
    const primaryArch = mapPropFirmTypeToArchetype(firmType);
    if (arch === primaryArch) return;
    setEnabledArchetypes((prev) =>
      prev.includes(arch) ? prev.filter((a) => a !== arch) : [...prev, arch],
    );
  };

  const togglePlatform = (platform: string) => {
    setSupportedPlatforms((prev) => {
      const exists = prev.includes(platform);
      if (exists && prev.length === 1) return prev;
      const next = exists ? prev.filter((p) => p !== platform) : [...prev, platform];
      if (!next.includes(primaryPlatform)) {
        setPrimaryPlatform(next[0]);
      }
      return next;
    });
  };

  const toggleDataFeed = (feed: string) => {
    setDataFeeds((prev) => {
      const exists = prev.includes(feed);
      if (exists && prev.length === 1) return prev;
      return exists ? prev.filter((f) => f !== feed) : [...prev, feed];
    });
  };

  const handleSave = () => {
    const updated = updateTenantFirmProfile(
      tenantId,
      {
        firmType,
        supportedPlatforms,
        primaryPlatform,
        dataFeeds,
        primaryDataFeed: dataFeeds[0],
        drawdownModel,
        marketSchedule,
        is24x7,
        supportsShortingMargin,
        supportsContractExpirations,
        supportsPerpetualFunding,
        defaultLeverage: Math.max(1, Number(defaultLeverage) || spec.defaultLeverage),
      },
      actorName,
    );

    const primaryArch = mapPropFirmTypeToArchetype(firmType);
    const mappedDrawdown =
      drawdownModel === "trailing_eod"
        ? "eod_trailing"
        : drawdownModel === "trailing_intraday"
          ? "intraday_trailing"
          : is24x7
            ? "utc_rolling_24h"
            : "static";

    updateTenantArchetypeConfig(
      tenantId,
      {
        primaryArchetype: primaryArch,
        enabledArchetypes: Array.from(new Set([primaryArch, ...enabledArchetypes])),
        riskEngine: {
          drawdownMode: mappedDrawdown,
          trailingLockAtStartingBalance: primaryArch === "futures",
          trailingLockBufferUsd: primaryArch === "futures" ? 100 : 0,
          enforceSessionFlatten: primaryArch === "futures" || primaryArch === "equities_options",
          flattenCutoffTimeEt: primaryArch === "futures" ? "16:59" : "15:55",
          enforce0DteCutoffMinutes: primaryArch === "equities_options" ? 30 : undefined,
        },
      },
      actorName,
    );

    onSyncTenantMeta?.({
      firmType: updated.firmType,
      supportedPlatforms: updated.supportedPlatforms,
      dataFeeds: updated.dataFeeds,
      marketSchedule: updated.marketSchedule,
      drawdownModel: updated.drawdownModel,
    });

    recordAudit({
      actor: actorName,
      action: "tenant.firm_type_updated",
      target: tenantName,
      tenantId,
      severity: "warning",
      detail: `Configured ${tenantName} as ${spec.label} (packs: ${enabledArchetypes.map((a) => ARCHETYPE_SHORT_LABELS[a]).join(", ")}) · platforms: ${updated.supportedPlatforms.join(", ")} · drawdown: ${DRAWDOWN_MODEL_LABELS[updated.drawdownModel]}.`,
    });

    publishCrossAppEvent({
      type: "tenant.firm_type_updated",
      source: "platform-admin",
      tenantId,
      actor: actorName,
      title: `Market model updated: ${spec.shortLabel}`,
      detail: `${tenantName} platforms set to ${updated.supportedPlatforms.join(", ")} with ${DRAWDOWN_MODEL_LABELS[updated.drawdownModel]}.`,
      severity: "info",
      targetView: "settings",
    });

    toast({
      title: "Firm type configuration saved",
      description: `${tenantName} now runs as ${spec.label} and syncs live to Prop Admin and Trader Portal.`,
    });
  };

  return (
    <Card className="mb-4">
      <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Layers className="h-4 w-4 text-muted-foreground" />
            Prop firm type &amp; market capabilities
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Choose the firm&apos;s business model, execution platforms, data feeds, and drawdown mechanics. Changes sync across Prop Firm Admin and Trader Portal.
          </p>
        </div>
        <Button size="sm" onClick={handleSave}>
          <Save className="me-1.5 h-3.5 w-3.5" />
          Save model
        </Button>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {PROP_FIRM_TYPE_ORDER.map((typeId) => {
            const item = PROP_FIRM_TYPE_CATALOG[typeId];
            const active = firmType === typeId;
            return (
              <button
                key={typeId}
                type="button"
                onClick={() => handleSelectArchetype(typeId)}
                className={cn(
                  "rounded-lg border p-3 text-start transition-colors",
                  active
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/40",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">{item.shortLabel}</span>
                  {active ? <Check className="h-3.5 w-3.5 text-primary" /> : null}
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                  {item.assetClasses.join(" · ")}
                </p>
              </button>
            );
          })}
        </div>

        <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Label className="text-xs font-medium">Licensed market archetypes (Hybrid packs)</Label>
              <p className="text-[11px] text-muted-foreground">
                Entitles downstream Prop Firm Admin operational desks and Trader Portal routes.
              </p>
            </div>
            <Badge variant="outline" className="text-[11px] font-medium">
              {enabledArchetypes.length} of {PROP_FIRM_ARCHETYPE_ORDER.length} enabled
            </Badge>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {PROP_FIRM_ARCHETYPE_ORDER.map((arch) => {
              const isPrimary = mapPropFirmTypeToArchetype(firmType) === arch;
              const checked = enabledArchetypes.includes(arch) || isPrimary;
              const isSavedEnabled = savedArchetype.enabledArchetypes.includes(arch);
              const isLiveForTraders = effectiveTraderVisible.includes(arch);
              return (
                <label
                  key={arch}
                  className={cn(
                    "flex cursor-pointer flex-col gap-1.5 rounded-md border bg-background px-2.5 py-2 text-xs transition-colors hover:bg-muted/30",
                    checked && "border-primary/40",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={checked}
                      disabled={isPrimary}
                      onCheckedChange={() => toggleHybridArchetype(arch)}
                    />
                    <span className="flex-1 truncate font-medium">{ARCHETYPE_SHORT_LABELS[arch]}</span>
                    {isPrimary ? (
                      <span className="text-[10px] font-semibold text-primary">Primary</span>
                    ) : null}
                  </div>
                  <div className="flex items-center justify-between ps-6 text-[10px] text-muted-foreground">
                    <span>
                      {ARCHETYPE_FEATURE_CATALOG[arch].propAdminDesks.length} admin desks ·{" "}
                      {ARCHETYPE_FEATURE_CATALOG[arch].traderRoutes.length} trader tools
                    </span>
                    {isSavedEnabled ? (
                      <span
                        className={cn(
                          "font-medium",
                          isLiveForTraders
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400",
                        )}
                      >
                        {isLiveForTraders ? "Live" : "Paused"}
                      </span>
                    ) : null}
                  </div>
                </label>
              );
            })}
          </div>

          <div className="space-y-2 border-t pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Downstream feature rollout preview
              </span>
              <span className="text-[11px] text-muted-foreground">
                Save model to push entitlements to Prop Admin &amp; Trader Portal
              </span>
            </div>
            <div className="grid gap-2.5 lg:grid-cols-2">
              {PROP_FIRM_ARCHETYPE_ORDER.filter(
                (arch) =>
                  enabledArchetypes.includes(arch) ||
                  mapPropFirmTypeToArchetype(firmType) === arch,
              ).map((arch) => {
                const entry = ARCHETYPE_FEATURE_CATALOG[arch];
                const isLive =
                  !savedArchetype.enabledArchetypes.includes(arch) ||
                  effectiveTraderVisible.includes(arch);
                return (
                  <div
                    key={arch}
                    className="rounded-md border bg-background p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">{entry.shortLabel}</span>
                        <span className="text-[11px] text-muted-foreground">
                          Unit: {entry.sizeUnit} · {entry.resetSummary}
                        </span>
                      </div>
                      <Badge
                        variant={isLive ? "secondary" : "outline"}
                        className="text-[10px]"
                      >
                        {isLive ? "Published to Traders" : "Paused by Firm Admin"}
                      </Badge>
                    </div>
                    <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                      <div>
                        <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          <ShieldCheck className="h-3 w-3" /> Prop Admin desks
                        </p>
                        <ul className="mt-1 space-y-0.5 text-[11px] text-foreground/90">
                          {entry.propAdminDesks.map((d) => (
                            <li key={d.viewId} className="truncate">
                              • {d.label}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          <Users className="h-3 w-3" /> Trader Portal tools
                        </p>
                        <ul className="mt-1 space-y-0.5 text-[11px] text-foreground/90">
                          {entry.traderRoutes.map((r) => (
                            <li key={r.href} className="truncate">
                              • {r.label}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    {entry.superAdminViews.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t pt-2">
                        <span className="text-[10px] text-muted-foreground">
                          Super Admin consoles:
                        </span>
                        {entry.superAdminViews.map((sv) => (
                          <Button
                            key={sv.viewId}
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 gap-1 px-2 text-[11px]"
                            onClick={() => navigate(sv.viewId)}
                          >
                            {sv.label}
                            <ArrowUpRight className="h-3 w-3" />
                          </Button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-xs font-medium">Supported execution platforms</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {spec.supportedPlatforms.map((platform) => {
                const checked = supportedPlatforms.includes(platform);
                return (
                  <label
                    key={platform}
                    className="flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-xs hover:bg-muted/30"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => togglePlatform(platform)}
                    />
                    <span className="flex-1 truncate">{platform}</span>
                    {primaryPlatform === platform ? (
                      <span className="text-[10px] font-medium text-primary">Primary</span>
                    ) : null}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-medium">Market data &amp; exchange feeds</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {spec.dataFeeds.map((feed) => {
                const checked = dataFeeds.includes(feed);
                return (
                  <label
                    key={feed}
                    className="flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-xs hover:bg-muted/30"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggleDataFeed(feed)}
                    />
                    <span className="truncate">{feed}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Primary platform</Label>
            <Select value={primaryPlatform} onValueChange={setPrimaryPlatform}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {supportedPlatforms.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Drawdown mechanic</Label>
            <Select value={drawdownModel} onValueChange={(v) => setDrawdownModel(v as DrawdownModelId)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(DRAWDOWN_MODEL_LABELS) as DrawdownModelId[]).map((m) => (
                  <SelectItem key={m} value={m}>
                    {DRAWDOWN_MODEL_LABELS[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="firm-market-schedule" className="text-xs">Market hours</Label>
            <Input
              id="firm-market-schedule"
              className="h-8 text-xs"
              value={marketSchedule}
              onChange={(e) => setMarketSchedule(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="firm-default-leverage" className="text-xs">Default leverage (1:N)</Label>
            <Input
              id="firm-default-leverage"
              type="number"
              min={1}
              max={500}
              className="h-8 text-xs tabular-nums"
              value={defaultLeverage}
              onChange={(e) => setDefaultLeverage(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="grid gap-3 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">24/7 continuous markets</span>
            <Switch checked={is24x7} onCheckedChange={setIs24x7} />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Shorting &amp; margin rules</span>
            <Switch checked={supportsShortingMargin} onCheckedChange={setSupportsShortingMargin} />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Contract expirations</span>
            <Switch checked={supportsContractExpirations} onCheckedChange={setSupportsContractExpirations} />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Perpetual funding</span>
            <Switch checked={supportsPerpetualFunding} onCheckedChange={setSupportsPerpetualFunding} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
