"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  DEFAULT_ARCHETYPE_OPS_STATE,
  buildDefaultArchetypeConfig,
  getArchetypeOpsVersion,
  getTenantArchetypeVersion,
  readArchetypeOpsState,
  readTenantArchetypeConfig,
  subscribeArchetypeOps,
  subscribeTenantArchetypeConfig,
  type ArchetypeOpsState,
  type TenantArchetypeConfig,
} from "@pfaas/platform-core";

export function useTenantArchetype(tenantId = "tenant-alpha"): {
  config: TenantArchetypeConfig;
  ops: ArchetypeOpsState;
  isHydrated: boolean;
} {
  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const configVer = useSyncExternalStore(
    subscribeTenantArchetypeConfig,
    getTenantArchetypeVersion,
    () => 0,
  );
  const opsVer = useSyncExternalStore(
    subscribeArchetypeOps,
    getArchetypeOpsVersion,
    () => 0,
  );

  const config = useMemo(() => {
    void configVer;
    return isHydrated
      ? readTenantArchetypeConfig(tenantId)
      : buildDefaultArchetypeConfig(tenantId);
  }, [isHydrated, configVer, tenantId]);

  const ops = useMemo(() => {
    void opsVer;
    return isHydrated ? readArchetypeOpsState() : DEFAULT_ARCHETYPE_OPS_STATE;
  }, [isHydrated, opsVer]);

  return { config, ops, isHydrated };
}
