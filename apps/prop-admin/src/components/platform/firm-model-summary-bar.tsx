"use client";

import { useSyncExternalStore } from "react";
import {
  DRAWDOWN_MODEL_LABELS,
  PROP_FIRM_TYPE_CATALOG,
  getTenantFirmProfilesVersion,
  readTenantFirmProfile,
  subscribeTenantFirmProfiles,
  type PropFirmTypeId,
} from "@pfaas/platform-core";

interface FirmModelSummaryBarProps {
  tenantId: string;
  initialFirmType?: PropFirmTypeId;
}

export function FirmModelSummaryBar({
  tenantId,
  initialFirmType,
}: FirmModelSummaryBarProps) {
  const version = useSyncExternalStore(
    subscribeTenantFirmProfiles,
    getTenantFirmProfilesVersion,
    () => 0,
  );
  void version;
  const profile = readTenantFirmProfile(tenantId, initialFirmType);
  const spec = PROP_FIRM_TYPE_CATALOG[profile.firmType];

  const capabilities: string[] = [];
  if (profile.is24x7) capabilities.push("24/7 continuous trading");
  if (profile.supportsShortingMargin) capabilities.push("Shorting & margin enabled");
  if (profile.supportsContractExpirations) capabilities.push("Contract expirations");
  if (profile.supportsPerpetualFunding) capabilities.push("Perpetual funding");

  return (
    <div className="mb-4 rounded-lg border border-border/70 bg-muted/20 px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1.5">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">
            {spec.label}
            <span className="mx-2 text-muted-foreground">·</span>
            <span className="text-xs font-normal text-muted-foreground">
              {DRAWDOWN_MODEL_LABELS[profile.drawdownModel]}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Platforms: {profile.supportedPlatforms.join(", ")} · Feed: {profile.primaryDataFeed} · Hours: {profile.marketSchedule}
          </p>
        </div>
        <div className="text-xs text-muted-foreground tabular-nums">
          Default leverage 1:{profile.defaultLeverage}
          {capabilities.length > 0 ? ` · ${capabilities.join(" · ")}` : ""}
        </div>
      </div>
    </div>
  );
}
