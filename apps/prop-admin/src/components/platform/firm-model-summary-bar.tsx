"use client";

import { useState, useSyncExternalStore } from "react";
import {
  ARCHETYPE_FEATURE_CATALOG,
  ARCHETYPE_SHORT_LABELS,
  DRAWDOWN_MODEL_LABELS,
  PROP_FIRM_ARCHETYPE_ORDER,
  PROP_FIRM_TYPE_CATALOG,
  getEffectiveTraderArchetypes,
  getTenantArchetypeVersion,
  getTenantFirmProfilesVersion,
  mapPropFirmTypeToArchetype,
  readTenantArchetypeConfig,
  readTenantFirmProfile,
  setPropAdminTraderVisibility,
  subscribeTenantArchetypeConfig,
  subscribeTenantFirmProfiles,
  type PropFirmArchetype,
  type PropFirmTypeId,
} from "@pfaas/platform-core";
import { ArrowUpRight, ChevronDown, ChevronUp, Layers, Lock } from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface FirmModelSummaryBarProps {
  tenantId: string;
  initialFirmType?: PropFirmTypeId;
}

export function FirmModelSummaryBar({
  tenantId,
  initialFirmType,
}: FirmModelSummaryBarProps) {
  const { navigate, user } = usePlatform();
  const [expanded, setExpanded] = useState(true);

  const profileVersion = useSyncExternalStore(
    subscribeTenantFirmProfiles,
    getTenantFirmProfilesVersion,
    () => 0,
  );
  const archetypeVersion = useSyncExternalStore(
    subscribeTenantArchetypeConfig,
    getTenantArchetypeVersion,
    () => 0,
  );
  void profileVersion;
  void archetypeVersion;

  const profile = readTenantFirmProfile(tenantId, initialFirmType);
  const spec = PROP_FIRM_TYPE_CATALOG[profile.firmType];
  const archetypeConfig = readTenantArchetypeConfig(
    tenantId,
    mapPropFirmTypeToArchetype(profile.firmType),
  );
  const effectiveTraderVisible = getEffectiveTraderArchetypes(archetypeConfig);
  const unentitledArchetypes = PROP_FIRM_ARCHETYPE_ORDER.filter(
    (arch) => !archetypeConfig.enabledArchetypes.includes(arch),
  );

  const capabilities: string[] = [];
  if (profile.is24x7) capabilities.push("24/7 continuous trading");
  if (profile.supportsShortingMargin) capabilities.push("Shorting & margin");
  if (profile.supportsContractExpirations) capabilities.push("Contract expirations");
  if (profile.supportsPerpetualFunding) capabilities.push("Perpetual funding");

  const handleToggleTraderVisibility = (arch: PropFirmArchetype, nextVisible: boolean) => {
    const res = setPropAdminTraderVisibility(tenantId, arch, nextVisible, user.name);
    if (!res.ok) {
      toast({
        title: "Cannot update trader visibility",
        description: res.reason ?? "This archetype must remain live for traders.",
        variant: "destructive",
      });
      return;
    }
    toast({
      title: nextVisible
        ? `${ARCHETYPE_SHORT_LABELS[arch]} published to Traders`
        : `${ARCHETYPE_SHORT_LABELS[arch]} paused for Traders`,
      description: nextVisible
        ? `Traders can now access ${ARCHETYPE_FEATURE_CATALOG[arch].traderRoutes.length} ${ARCHETYPE_SHORT_LABELS[arch]} workspace tools.`
        : `${ARCHETYPE_SHORT_LABELS[arch]} routes are hidden in the Trader Portal while your firm desks remain accessible.`,
    });
  };

  return (
    <div className="mb-4 rounded-lg border border-border/70 bg-card/60">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 shrink-0 text-primary" />
            <p className="text-sm font-semibold text-foreground">{spec.label}</p>
            <span className="text-xs text-muted-foreground">
              · {DRAWDOWN_MODEL_LABELS[profile.drawdownModel]}
            </span>
            <Badge variant="secondary" className="text-[10px] font-medium">
              {archetypeConfig.enabledArchetypes.length} market{" "}
              {archetypeConfig.enabledArchetypes.length === 1 ? "pack" : "packs"} enabled
            </Badge>
            <Badge variant="outline" className="text-[10px] font-medium">
              {effectiveTraderVisible.length} live for traders
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Platforms: {profile.supportedPlatforms.join(", ")} · Feed: {profile.primaryDataFeed} · Hours:{" "}
            {profile.marketSchedule} · Default leverage 1:{profile.defaultLeverage}
            {capabilities.length > 0 ? ` · ${capabilities.join(" · ")}` : ""}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 text-xs"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Hide market desks" : "Manage market desks"}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </Button>
      </div>

      {expanded ? (
        <div className="border-t border-border/60 bg-muted/15 px-4 py-3">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-foreground">
              Enabled market archetypes &amp; operational desks
            </p>
            <p className="text-[11px] text-muted-foreground">
              Toggle Trader Portal availability per market pack or open any operational desk directly.
            </p>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {archetypeConfig.enabledArchetypes.map((arch) => {
              const entry = ARCHETYPE_FEATURE_CATALOG[arch];
              const isPrimary = archetypeConfig.primaryArchetype === arch;
              const isLiveForTraders = effectiveTraderVisible.includes(arch);

              return (
                <div
                  key={arch}
                  className={cn(
                    "rounded-md border bg-background p-3 transition-colors",
                    isPrimary ? "border-primary/35" : "border-border/80",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-foreground">
                          {entry.shortLabel}
                        </span>
                        {isPrimary ? (
                          <Badge variant="secondary" className="h-4 px-1.5 text-[9px]">
                            Primary
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {entry.drawdownSummary} · {entry.resetSummary}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-muted-foreground">
                        {isLiveForTraders ? "Live to Traders" : "Paused for Traders"}
                      </span>
                      <Switch
                        checked={isLiveForTraders}
                        disabled={isPrimary}
                        aria-label={`Toggle ${entry.shortLabel} visibility in Trader Portal`}
                        onCheckedChange={(checked) =>
                          handleToggleTraderVisibility(arch, checked)
                        }
                      />
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-border/50 pt-2.5">
                    {entry.propAdminDesks.map((desk) => (
                      <Button
                        key={desk.viewId}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2.5 text-[11px]"
                        title={desk.summary}
                        onClick={() => navigate(desk.viewId)}
                      >
                        {desk.label}
                        <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                      </Button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {unentitledArchetypes.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>
                Available to license from Platform Super Admin:{" "}
                <span className="font-medium text-foreground/80">
                  {unentitledArchetypes.map((a) => ARCHETYPE_SHORT_LABELS[a]).join(", ")}
                </span>
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
