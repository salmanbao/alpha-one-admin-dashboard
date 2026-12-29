import type { NextConfig } from "next";

// Shared UI components physically live in packages/ui/src/components, but
// prop-admin imports them via the @/components/ui and @/components/platform
// path style. Resolve those at build time so Turbopack can find the real
// source files (the @pfaas/ui package.json only exposes named entrypoints).
// Relative to the app root (apps/prop-admin), packages/ui/src/components sits
// at ../../packages/ui/src/components.
export default {
  // Next.js 16.3 + output:"standalone" fails Vercel builds in onBuildComplete
  // (ENOENT .next/next-server.js.nft.json — vercel/next.js#96646). Keep
  // standalone for self-hosted/Docker builds; let Vercel use native packaging.
  output: process.env.VERCEL ? undefined : "standalone",
  // Allow preview proxy origins (e.g. *.run.app) to load /_next/* dev assets in Next.js 16.5+
  allowedDevOrigins: [
    "*.run.app",
    "**.run.app",
    "*.proxy.googlers.com",
    "**.proxy.googlers.com",
    "localhost",
    "127.0.0.1",
  ],
  // basePath removed for independent Vercel project deployment
  transpilePackages: ["@pfaas/ui", "@pfaas/lifecycle", "@pfaas/platform-core"],
  experimental: {
    reactDebugChannel: false,
    optimizePackageImports: ["lucide-react", "recharts"],
    turbopackFileSystemCacheForDev: false,
    turbopackSourceMaps: false,
    serverSourceMaps: false,
  },
  reactStrictMode: true,
} satisfies NextConfig;
