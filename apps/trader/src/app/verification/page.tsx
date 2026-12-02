import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { VerificationPage } from "@/modules/onboarding/pages/verification-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VerificationPage />
    </Suspense>
  );
}
