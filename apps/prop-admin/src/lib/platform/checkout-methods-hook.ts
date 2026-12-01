"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  getActiveTraderCheckoutMethods,
  getCheckoutMethodsVersion,
  getTenantCheckoutMethods,
  readCheckoutAccessRequests,
  subscribeCheckoutMethods,
  type CheckoutMethodAccessRequest,
  type ResolvedTraderCheckoutMethod,
  type TenantCheckoutMethodConfig,
} from "@pfaas/platform-core";

export function useFirmCheckoutMethods(
  tenantId: string,
): TenantCheckoutMethodConfig[] {
  const version = useSyncExternalStore(
    subscribeCheckoutMethods,
    getCheckoutMethodsVersion,
    getCheckoutMethodsVersion,
  );
  return useMemo(() => {
    void version;
    return getTenantCheckoutMethods(tenantId);
  }, [tenantId, version]);
}

export function useActiveTraderMethods(
  tenantId: string,
  currency?: string,
  amountUsd?: number,
): ResolvedTraderCheckoutMethod[] {
  const version = useSyncExternalStore(
    subscribeCheckoutMethods,
    getCheckoutMethodsVersion,
    getCheckoutMethodsVersion,
  );
  return useMemo(() => {
    void version;
    return getActiveTraderCheckoutMethods(tenantId, {
      currency,
      amountUsd,
    });
  }, [tenantId, currency, amountUsd, version]);
}

export function useFirmAccessRequests(
  tenantId?: string,
): CheckoutMethodAccessRequest[] {
  const version = useSyncExternalStore(
    subscribeCheckoutMethods,
    getCheckoutMethodsVersion,
    getCheckoutMethodsVersion,
  );
  return useMemo(() => {
    void version;
    const all = readCheckoutAccessRequests();
    return tenantId ? all.filter((r) => r.tenantId === tenantId) : all;
  }, [tenantId, version]);
}
