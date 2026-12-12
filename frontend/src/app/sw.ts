/// <reference lib="webworker" />
import { type PrecacheEntry, Serwist, type SerwistGlobalConfig } from "serwist";
import { buildRafiqRuntimeCaching } from "@/lib/offline/pwa/caching-policy";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const LEGACY_CACHE_NAMES = ["rafiq-pwa-v1", "apis", "others", "cross-origin"];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: buildRafiqRuntimeCaching(),
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

// Clean up any legacy pre-Phase-4 caches on activation so no stale responses remain
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => LEGACY_CACHE_NAMES.includes(key))
          .map((key) => caches.delete(key))
      )
    )
  );
});

serwist.addEventListeners();
