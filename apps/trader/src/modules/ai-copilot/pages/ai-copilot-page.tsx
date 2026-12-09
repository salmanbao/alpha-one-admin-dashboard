"use client";

import { AiCopilotSurface } from "@pfaas/ui";
import { PageHeader } from "@/components/trader/shared";
import { useTraderCopilotSurfaceProps } from "@/lib/ai-copilot-hook";

export function TraderAiCopilotPage() {
  const surfaceProps = useTraderCopilotSurfaceProps();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ask AI to Run Any Portal Task"
        description="Type what you want to do—calculate lot size, open a Battle Arena duel, check drawdown headroom, request a payout, stage a trade, or log a journal lesson."
      />
      <AiCopilotSurface {...surfaceProps} />
    </div>
  );
}
