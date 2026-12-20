import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { CorporateActionsPage } from "@/modules/trading/pages/corporate-actions-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CorporateActionsPage />
    </Suspense>
  );
}
