"use client";

import { useRouter } from "next/navigation";
import { AiCopilotDrawer } from "@pfaas/ui";
import {
  useTraderCopilotOpen,
  useTraderCopilotSurfaceProps,
} from "@/lib/ai-copilot-hook";

export function TraderAiCopilotDrawer() {
  const [open, setOpen] = useTraderCopilotOpen();
  const router = useRouter();
  const surfaceProps = useTraderCopilotSurfaceProps();

  return (
    <AiCopilotDrawer
      open={open}
      onOpenChange={setOpen}
      roleLabel="Trader Workspace"
      surfaceProps={surfaceProps}
      onOpenFullWorkspace={() => router.push("/ai-copilot")}
    />
  );
}
