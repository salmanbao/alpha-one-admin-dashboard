"use client";

import { AiCopilotDrawer } from "@pfaas/ui";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  usePropCopilotOpen,
  usePropCopilotSurfaceProps,
} from "@/lib/platform/ai-copilot-hook";

export function PropAiCopilotDrawer() {
  const [open, setOpen] = usePropCopilotOpen();
  const { navigate } = usePlatform();
  const surfaceProps = usePropCopilotSurfaceProps();

  return (
    <AiCopilotDrawer
      open={open}
      onOpenChange={setOpen}
      roleLabel="Prop Firm Admin"
      surfaceProps={surfaceProps}
      onOpenFullWorkspace={() => navigate("ai-copilot")}
    />
  );
}
