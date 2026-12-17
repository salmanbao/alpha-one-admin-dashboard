import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { FundedAgreementPage } from "@/modules/finance/pages/funded-agreement-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FundedAgreementPage />
    </Suspense>
  );
}
