"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  buildDefaultTenantTerminalConfig,
  getAllTenantTerminalConfigs,
  getTerminalGovernanceVersion,
  readTenantTerminalConfig,
  readTerminalFeatureRequests,
  resolveEffectiveTerminalPolicy,
  subscribeTerminalGovernance,
  type EffectiveTerminalPolicy,
  type TenantTerminalGovernanceConfig,
  type TerminalFeatureAccessRequest,
} from "@pfaas/platform-core";

export function useTenantTerminalGovernance(tenantId: string): {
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

export function useFleetTerminalGovernance(
  tenantIds: string[],
): TenantTerminalGovernanceConfig[] {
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
  const key = tenantIds.join(",");

  return useMemo(() => {
    void version;
    const ids = key ? key.split(",") : [];
    if (!isHydrated) {
      return ids.map((id) => buildDefaultTenantTerminalConfig(id));
    }
    return getAllTenantTerminalConfigs(ids);
  }, [isHydrated, key, version]);
}

export function useTerminalAccessRequests(
  tenantId?: string,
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
