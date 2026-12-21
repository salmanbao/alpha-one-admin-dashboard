"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  buildDefaultTenantTerminalConfig,
  getTerminalGovernanceVersion,
  readTenantTerminalConfig,
  readTerminalFeatureRequests,
  resolveEffectiveTerminalPolicy,
  subscribeTerminalGovernance,
  type EffectiveTerminalPolicy,
  type TenantTerminalGovernanceConfig,
  type TerminalFeatureAccessRequest,
} from "@pfaas/platform-core";

export function useFirmTerminalGovernance(tenantId: string): {
  config: TenantTerminalGovernanceConfig;
  policy: EffectiveTerminalPolicy;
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
    };
  }, [isHydrated, tenantId, version]);
}

export function useFirmTerminalRequests(
  tenantId: string,
): TerminalFeatureAccessRequest[] {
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
    if (!isHydrated) return [];
    return readTerminalFeatureRequests(tenantId);
  }, [isHydrated, tenantId, version]);
}
