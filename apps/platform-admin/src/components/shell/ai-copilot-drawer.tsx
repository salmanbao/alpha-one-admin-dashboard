"use client";

import { AiCopilotDrawer } from "@pfaas/ui";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  usePlatformCopilotOpen,
  usePlatformCopilotSurfaceProps,
} from "@/lib/platform/ai-copilot-hook";

export function PlatformAiCopilotDrawer() {
  const [open, setOpen] = usePlatformCopilotOpen();
  const { navigate } = usePlatform();
  const surfaceProps = usePlatformCopilotSurfaceProps();

  return (
    <AiCopilotDrawer
      open={open}
      onOpenChange={setOpen}
      roleLabel={surfaceProps.roleLabel}
      surfaceProps={surfaceProps}
      onOpenFullWorkspace={() => navigate("ai-copilot")}
    />
  );
}
