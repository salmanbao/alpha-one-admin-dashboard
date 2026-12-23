"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  createInitialBattlesSuiteState,
  getBattleArenaSnapshot,
  getBattleArenaVersion,
  subscribeBattleArena,
  ensureTenantArenaConfig,
  getBattlesSuiteSnapshot,
  getBattlesSuiteVersion,
  subscribeBattlesSuite,
  type ArenaAccessRequest,
  type BattleArenaGlobalPolicy,
  type BattleArenaStoreState,
  type BattleEscrowEntry,
  type BattleMatch,
  type BattlesSuiteStoreState,
  type TenantBattleArenaConfig,
} from "@pfaas/platform-core";

export function useBattleArenaState(): BattleArenaStoreState {
  const version = useSyncExternalStore(
    subscribeBattleArena,
    getBattleArenaVersion,
    getBattleArenaVersion,
  );
  return useMemo(() => {
    void version;
    return getBattleArenaSnapshot();
  }, [version]);
}

export function usePlatformGlobalArenaPolicy(): BattleArenaGlobalPolicy {
  return useBattleArenaState().globalPolicy;
}

export function useTenantBattleArenaConfig(
  tenantId: string,
  tenantName?: string,
): TenantBattleArenaConfig {
  const state = useBattleArenaState();
  return useMemo(
    () => ensureTenantArenaConfig(state, tenantId, tenantName),
    [state, tenantId, tenantName],
  );
}

export function useArenaAccessRequests(): ArenaAccessRequest[] {
  return useBattleArenaState().accessRequests;
}

export function useAllBattleMatches(): BattleMatch[] {
  return useBattleArenaState().matches;
}

export function useAllBattleEscrow(): BattleEscrowEntry[] {
  return useBattleArenaState().escrowLedger;
}

const SSR_INITIAL_BATTLES_STATE: BattlesSuiteStoreState = createInitialBattlesSuiteState();

export function useBattlesSuiteState(): BattlesSuiteStoreState {
  const version = useSyncExternalStore(
    subscribeBattlesSuite,
    getBattlesSuiteVersion,
    () => -1,
  );
  return useMemo(() => {
    if (version < 0) return SSR_INITIAL_BATTLES_STATE;
    return getBattlesSuiteSnapshot();
  }, [version]);
}
