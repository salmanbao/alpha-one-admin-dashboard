"use client";

import { AiCopilotSurface } from "@pfaas/ui";
import { Page, PageContent } from "@/components/platform/page";
import { usePropCopilotSurfaceProps } from "@/lib/platform/ai-copilot-hook";

export function PropAiCopilotPage() {
  const surfaceProps = usePropCopilotSurfaceProps();

  return (
    <Page>
      <PageContent>
        <AiCopilotSurface {...surfaceProps} />
      </PageContent>
    </Page>
  );
}
