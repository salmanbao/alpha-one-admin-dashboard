import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ProfilePage } from "@/modules/account/pages/profile-page";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProfilePage />
    </Suspense>
  );
}
