"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  buildDefaultTenantTerminalConfig,
  getTerminalGovernanceVersion,
  readTenantTerminalConfig,
  resolveEffectiveTerminalPolicy,
  subscribeTerminalGovernance,
  type EffectiveTerminalPolicy,
  type TenantTerminalGovernanceConfig,
} from "@pfaas/platform-core";

export function useTerminalGovernance(tenantId = "tenant-alpha"): {
  config: TenantTerminalGovernanceConfig;
  policy: EffectiveTerminalPolicy;
  isHydrated: boolean;
} {
  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const version = useSyncExternalStore(
    subscribeTerminalGovernance,
    getTerminalGovernanceVersion,
    () => 0,
  );

  return useMemo(() => {
    void version;
    const config = isHydrated
      ? readTenantTerminalConfig(tenantId)
      : buildDefaultTenantTerminalConfig(tenantId);
    return {
      config,
      policy: resolveEffectiveTerminalPolicy(config),
      isHydrated,
    };
  }, [isHydrated, tenantId, version]);
}
