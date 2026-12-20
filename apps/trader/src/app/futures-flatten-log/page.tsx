import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { FuturesFlattenLogPage } from "@/modules/trading/pages/futures-flatten-log-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FuturesFlattenLogPage />
    </Suspense>
  );
}
