import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { OutageClaimPage } from "@/modules/appeals/pages/outage-claim-page";

export default function OutageClaimRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OutageClaimPage />
    </Suspense>
  );
}
