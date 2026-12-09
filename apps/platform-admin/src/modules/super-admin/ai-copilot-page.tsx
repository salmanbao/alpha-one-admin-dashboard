"use client";

import { AiCopilotSurface } from "@pfaas/ui";
import { Page, PageContent } from "@/components/platform/page";
import { usePlatformCopilotSurfaceProps } from "@/lib/platform/ai-copilot-hook";

export function AiCopilotPage() {
  const surfaceProps = usePlatformCopilotSurfaceProps();

  return (
    <Page>
      <PageContent>
        <AiCopilotSurface {...surfaceProps} />
      </PageContent>
    </Page>
  );
}
