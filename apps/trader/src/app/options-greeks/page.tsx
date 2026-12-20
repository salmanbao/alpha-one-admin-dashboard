import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { OptionsGreeksPage } from "@/modules/trading/pages/options-greeks-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OptionsGreeksPage />
    </Suspense>
  );
}
