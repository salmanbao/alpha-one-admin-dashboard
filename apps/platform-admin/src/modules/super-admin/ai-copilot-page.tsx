"use client";

import { Sparkles } from "lucide-react";
import { AiCopilotSurface } from "@pfaas/ui";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { usePlatformCopilotSurfaceProps } from "@/lib/platform/ai-copilot-hook";

export function AiCopilotPage() {
  const surfaceProps = usePlatformCopilotSurfaceProps();

  return (
    <Page>
      <PageHeader
        title="AI Task Copilot"
        description="Run cross-tenant operations, Battle Arena provisioning, kill-switches, and payout audits using plain-language prompts."
        icon={Sparkles}
      />
      <PageContent>
        <AiCopilotSurface {...surfaceProps} />
      </PageContent>
    </Page>
  );
}
