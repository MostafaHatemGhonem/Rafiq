import withSerwistInit from "@serwist/next";
import type { NextConfig } from "next";

const swRevision =
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.npm_package_version ||
  "rafiq-offline-shell-v1";

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  cacheOnNavigation: true,
  // CRITICAL: Do NOT force-reload the browser tab when returning online;
  // SyncEngine synchronizes pending Outbox changes seamlessly in the background.
  reloadOnOnline: false,
  register: false,
  disable: process.env.NODE_ENV === "development",
  additionalPrecacheEntries: [
    { url: "/", revision: swRevision },
    { url: "/offline", revision: swRevision },
  ],
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        source: "/content/:path*.json",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
