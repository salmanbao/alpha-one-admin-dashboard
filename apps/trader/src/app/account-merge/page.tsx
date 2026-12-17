import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { AccountMergePage } from "@/modules/account/pages/account-merge-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AccountMergePage />
    </Suspense>
  );
}
