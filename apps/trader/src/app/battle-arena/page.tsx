import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { BattleArenaPage } from "../../modules/community/pages/battle-arena-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BattleArenaPage />
    </Suspense>
  );
}
