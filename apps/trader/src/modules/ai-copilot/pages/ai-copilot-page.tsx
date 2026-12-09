"use client";

import { AiCopilotSurface } from "@pfaas/ui";
import { useTraderCopilotSurfaceProps } from "@/lib/ai-copilot-hook";

export function TraderAiCopilotPage() {
  const surfaceProps = useTraderCopilotSurfaceProps();

  return <AiCopilotSurface {...surfaceProps} />;
}
