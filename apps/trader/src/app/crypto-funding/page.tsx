import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { CryptoFundingPage } from "@/modules/trading/pages/crypto-funding-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CryptoFundingPage />
    </Suspense>
  );
}
