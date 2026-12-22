import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { BattlesShell } from "@/modules/battles/battles-shell";

export default function ArenaPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BattlesShell initialView="arena" />
    </Suspense>
  );
}
