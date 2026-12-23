import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { BattlesShell } from "@/modules/battles/battles-shell";

export default async function TraderBattleTerminalDirectRoute({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const { accountId } = await params;
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BattlesShell initialView="terminal" initialAccountCode={accountId} />
    </Suspense>
  );
}
