import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { RiskCalculatorPage } from "@/modules/trading/pages/risk-calculator-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RiskCalculatorPage />
    </Suspense>
  );
}
