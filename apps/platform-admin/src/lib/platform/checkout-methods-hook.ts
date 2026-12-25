"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  getCheckoutMethodsVersion,
  getTenantCheckoutMethods,
  readCheckoutAccessRequests,
  subscribeCheckoutMethods,
  type CheckoutMethodAccessRequest,
  type TenantCheckoutMethodConfig,
} from "@pfaas/platform-core";

export function useTenantCheckoutMethods(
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

export function useCheckoutMethodsVersion(): number {
  return useSyncExternalStore(
    subscribeCheckoutMethods,
    getCheckoutMethodsVersion,
    getCheckoutMethodsVersion,
  );
}

export function useCheckoutAccessRequests(): CheckoutMethodAccessRequest[] {
  const version = useSyncExternalStore(
    subscribeCheckoutMethods,
    getCheckoutMethodsVersion,
    getCheckoutMethodsVersion,
  );
  return useMemo(() => {
    void version;
    return readCheckoutAccessRequests();
  }, [version]);
}
