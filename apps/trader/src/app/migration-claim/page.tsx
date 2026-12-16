import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { MigrationClaimPage } from "@/modules/onboarding/pages/migration-claim-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MigrationClaimPage />
    </Suspense>
  );
}
