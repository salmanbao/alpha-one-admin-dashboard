import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ShortLocatesPage } from "@/modules/trading/pages/short-locates-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ShortLocatesPage />
    </Suspense>
  );
}
