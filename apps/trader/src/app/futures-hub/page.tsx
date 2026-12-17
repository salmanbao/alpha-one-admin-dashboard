import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { FuturesHubPage } from "@/modules/trading/pages/futures-hub-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FuturesHubPage />
    </Suspense>
  );
}
