import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { CryptoWalletsPage } from "@/modules/payouts/pages/crypto-wallets-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CryptoWalletsPage />
    </Suspense>
  );
}
