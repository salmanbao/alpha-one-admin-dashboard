import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { TraderAiCopilotPage } from "../../modules/ai-copilot/pages/ai-copilot-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TraderAiCopilotPage />
    </Suspense>
  );
}
