"use client";

import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ClosedPositionsPage } from "@/modules/trading/pages/execution-pages";
import { CommsHistoryPage } from "@/modules/account/pages/account-security-pages";
import { DashboardPage } from "@/modules/dashboard/pages/dashboard-page";

export function TraderView({ viewId }: { viewId: string }) {
  const render = () => {
    switch (viewId) {
      case "closed-positions":
        return <ClosedPositionsPage />;
      case "comms-history":
        return <CommsHistoryPage />;
      default:
        return <DashboardPage />;
    }
  };
  return <Suspense fallback={<PageSkeleton />}>{render()}</Suspense>;
}
