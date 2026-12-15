"use client";

import { AiCopilotSurface } from "@pfaas/ui/ai-copilot-surface";
import { useTraderCopilotSurfaceProps } from "@/lib/ai-copilot-hook";

export function TraderAiCopilotPage() {
  const surfaceProps = useTraderCopilotSurfaceProps();

  return <AiCopilotSurface {...surfaceProps} />;
}
