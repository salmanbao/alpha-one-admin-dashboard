"use client";

import { useSyncExternalStore } from "react";
import {
  DRAWDOWN_MODEL_LABELS,
  PROP_FIRM_TYPE_CATALOG,
  getTenantFirmProfilesVersion,
  readTenantFirmProfile,
  subscribeTenantFirmProfiles,
} from "@pfaas/platform-core";

export function FirmMarketContextLine({ tenantId }: { tenantId: string }) {
  const version = useSyncExternalStore(
    subscribeTenantFirmProfiles,
    getTenantFirmProfilesVersion,
    () => 0,
  );
  void version;
  const resolvedId = tenantId === "apex-markets" ? "tenant-alpha" : tenantId;
  const profile = readTenantFirmProfile(resolvedId);
  const spec = PROP_FIRM_TYPE_CATALOG[profile.firmType];

  return (
    <p className="text-xs text-muted-foreground">
      {spec.label} · {spec.assetClasses.join(", ")} · {DRAWDOWN_MODEL_LABELS[profile.drawdownModel]} ·{" "}
      {profile.supportedPlatforms.join(", ")} · {profile.marketSchedule}
    </p>
  );
}
