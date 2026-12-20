import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { EquitiesMarginPage } from "@/modules/trading/pages/equities-margin-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EquitiesMarginPage />
    </Suspense>
  );
}
