"use client";

/**
 * PFaaS Platform — Main Page (route `/`)
 *
 * The single user-visible route. Renders the AppShell + DashboardRouter.
 * All module "pages" are client-side views resolved by the router.
 */

import dynamic from "next/dynamic";

const PropAdminClientApp = dynamic(
  () =>
    import("@/components/platform/prop-admin-client-app").then((m) => ({
      default: m.PropAdminClientApp,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Preparing workspace…
      </div>
    ),
  },
);

export default function Home() {
  return <PropAdminClientApp />;
}
