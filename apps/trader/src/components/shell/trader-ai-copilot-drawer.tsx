"use client";

import { useRouter } from "next/navigation";
import { AiCopilotDrawer } from "@pfaas/ui/ai-copilot-surface";
import {
  useTraderCopilotOpen,
  useTraderCopilotSurfaceProps,
} from "@/lib/ai-copilot-hook";

export function TraderAiCopilotDrawer({
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const [storeOpen, setStoreOpen] = useTraderCopilotOpen();
  const router = useRouter();
  const surfaceProps = useTraderCopilotSurfaceProps();
  const open = controlledOpen ?? storeOpen;
  const onOpenChange = controlledOnOpenChange ?? setStoreOpen;

  return (
    <AiCopilotDrawer
      open={open}
      onOpenChange={onOpenChange}
      roleLabel="Trader Workspace"
      surfaceProps={surfaceProps}
      onOpenFullWorkspace={() => router.push("/ai-copilot")}
    />
  );
}
