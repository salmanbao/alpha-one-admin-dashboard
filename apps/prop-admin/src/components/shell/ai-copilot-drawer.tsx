"use client";

import { AiCopilotDrawer } from "@pfaas/ui";
import { usePlatform } from "@/lib/platform/platform-context";
import { getPropRoleWorkspaceProfile } from "@/lib/platform/prop-role-workspace";
import {
  usePropCopilotOpen,
  usePropCopilotSurfaceProps,
} from "@/lib/platform/ai-copilot-hook";

export function PropAiCopilotDrawer() {
  const [open, setOpen] = usePropCopilotOpen();
  const { navigate, user } = usePlatform();
  const surfaceProps = usePropCopilotSurfaceProps();
  const roleProfile = getPropRoleWorkspaceProfile(user.roles[0]);

  return (
    <AiCopilotDrawer
      open={open}
      onOpenChange={setOpen}
      roleLabel={roleProfile.label}
      surfaceProps={surfaceProps}
      onOpenFullWorkspace={() => navigate("ai-copilot")}
    />
  );
}
