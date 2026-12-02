"use client";

import { createContext, useContext } from "react";
import type { ModuleRuntimeContext } from "./types";

export interface TraderPlatformShim {
  tenant: { id: string; name: string; [key: string]: unknown };
  user: { id: string; name: string; email: string; roles: string[]; permissions: string[] };
  permissions: string[];
  roles: string[];
  tenantId: string;
  userId: string;
  runtime: ModuleRuntimeContext;
}

const DEFAULT_PERMISSIONS = [
  "trader.self",
  "challenge.self",
  "payout.self",
  "breach.self",
  "support.self",
];

const DEFAULT_MODULES = [
  "trading",
  "challenges",
  "risk",
  "payouts",
  "kyc",
  "support",
  "settings",
  "self-service",
];

const DEFAULT_TENANT = { id: "apex-markets", name: "Apex Markets" };

const DEFAULT_USER = {
  id: "trader-alex",
  name: "Alex Rivera",
  email: "alex.rivera@apexmarkets.io",
  roles: ["trader"],
  permissions: DEFAULT_PERMISSIONS,
};

const DEFAULT_VALUE: TraderPlatformShim = {
  tenant: DEFAULT_TENANT,
  user: DEFAULT_USER,
  permissions: DEFAULT_PERMISSIONS,
  roles: ["trader"],
  tenantId: "apex-markets",
  userId: "trader-alex",
  runtime: {
    application: "trader",
    tenantId: "apex-markets",
    userId: "trader-alex",
    tenant: DEFAULT_TENANT,
    user: DEFAULT_USER,
    roles: ["trader"],
    permissions: DEFAULT_PERMISSIONS,
    enabledModules: DEFAULT_MODULES,
    enabledFeatures: [],
  },
};

const TraderPlatformContext = createContext<TraderPlatformShim>(DEFAULT_VALUE);

export function TraderPlatformProvider({ children }: { children: React.ReactNode }) {
  return (
    <TraderPlatformContext.Provider value={DEFAULT_VALUE}>
      {children}
    </TraderPlatformContext.Provider>
  );
}

export const PlatformProvider = TraderPlatformProvider;

export function usePlatform(): TraderPlatformShim {
  return useContext(TraderPlatformContext);
}

export function useTenant() {
  return usePlatform().tenant;
}
