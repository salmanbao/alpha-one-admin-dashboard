"use client";

import { Sparkles } from "lucide-react";
import { AiCopilotSurface } from "@pfaas/ui";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { usePropCopilotSurfaceProps } from "@/lib/platform/ai-copilot-hook";

export function PropAiCopilotPage() {
  const surfaceProps = usePropCopilotSurfaceProps();

  return (
    <Page>
      <PageHeader
        title="AI Task Copilot"
        description="Execute Prop Firm operations—sponsored Battle Arena duels, payout reviews, KYC checks, and checkout settings—from a single prompt."
        icon={Sparkles}
      />
      <PageContent>
        <AiCopilotSurface {...surfaceProps} />
      </PageContent>
    </Page>
  );
}
