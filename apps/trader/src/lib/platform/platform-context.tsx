"use client";

import { createContext, useContext } from "react";

interface TraderPlatformShim {
  tenant: { id: string; name: string };
  user: { id: string; name: string; email: string; roles: string[] };
  permissions: string[];
  roles: string[];
  tenantId: string;
  userId: string;
}

const DEFAULT_VALUE: TraderPlatformShim = {
  tenant: { id: "apex-markets", name: "Apex Markets" },
  user: {
    id: "trader-alex",
    name: "Alex Rivera",
    email: "alex.rivera@apexmarkets.io",
    roles: ["trader"],
  },
  permissions: ["trader.self", "challenge.self", "payout.self", "breach.self", "support.self"],
  roles: ["trader"],
  tenantId: "apex-markets",
  userId: "trader-alex",
};

const TraderPlatformContext = createContext<TraderPlatformShim>(DEFAULT_VALUE);

export function TraderPlatformProvider({ children }: { children: React.ReactNode }) {
  return (
    <TraderPlatformContext.Provider value={DEFAULT_VALUE}>
      {children}
    </TraderPlatformContext.Provider>
  );
}

export function usePlatform(): TraderPlatformShim {
  return useContext(TraderPlatformContext);
}
