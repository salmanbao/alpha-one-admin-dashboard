import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ScalingTrackerPage } from "@/modules/accounts/pages/scaling-tracker-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ScalingTrackerPage />
    </Suspense>
  );
}
