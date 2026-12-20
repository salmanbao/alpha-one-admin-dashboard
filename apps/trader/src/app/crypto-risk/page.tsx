import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { CryptoRiskPage } from "@/modules/trading/pages/crypto-risk-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CryptoRiskPage />
    </Suspense>
  );
}
