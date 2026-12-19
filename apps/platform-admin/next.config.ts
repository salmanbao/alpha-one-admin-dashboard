import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next.js 16.3 + output:"standalone" fails Vercel builds in onBuildComplete
  // (ENOENT .next/next-server.js.nft.json — vercel/next.js#96646). Keep
  // standalone for self-hosted/Docker builds; let Vercel use native packaging.
  output: process.env.VERCEL ? undefined : "standalone",
  allowedDevOrigins: [
    "*.run.app",
    "**.run.app",
    "*.proxy.googlers.com",
    "**.proxy.googlers.com",
    "localhost",
    "127.0.0.1",
  ],
  // basePath removed for independent Vercel project deployment
  experimental: {
    reactDebugChannel: false,
  },
  reactStrictMode: false,
};

export default nextConfig;
