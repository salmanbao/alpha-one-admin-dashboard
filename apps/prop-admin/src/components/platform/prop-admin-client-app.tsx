"use client";

import { Providers } from "@/components/platform/providers";
import { AppShell } from "@/components/shell/app-shell";
import { DashboardRouter } from "@/components/platform/dashboard-router";
import { DetailOverlayHost } from "@/components/platform/detail-overlay";

export function PropAdminClientApp() {
  return (
    <Providers>
      <AppShell>
        <main role="main" aria-label="Prop Firm Dashboard">
          <DashboardRouter />
        </main>
        {/* Sub-screen overlays (?panel=…) — enterprise pattern: inspect
            a row without leaving the list behind it. */}
        <DetailOverlayHost />
      </AppShell>
    </Providers>
  );
}
