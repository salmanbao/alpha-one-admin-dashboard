import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ExchangeDataOnboardingPage } from "@/modules/trading/pages/exchange-data-onboarding-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ExchangeDataOnboardingPage />
    </Suspense>
  );
}
