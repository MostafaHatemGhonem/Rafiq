import { PAGES_CACHE_NAME } from "@serwist/next/worker";
import {
  CacheableResponsePlugin,
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  type RuntimeCaching,
  StaleWhileRevalidate,
} from "serwist";

export const RAFIQ_CACHE_NAMES = {
  staticJsCss: "rafiq-static-js-css-v1",
  fonts: "rafiq-fonts-v1",
  appIconsAndImages: "rafiq-icons-images-v1",
  versionedContentJson: "rafiq-versioned-content-json-v1",
  staticContentJson: "rafiq-static-content-json-v1",
  prayerTimesApi: "rafiq-prayer-times-v1",
  pagesRscPrefetch: PAGES_CACHE_NAME.rscPrefetch,
  pagesRsc: PAGES_CACHE_NAME.rsc,
  pagesHtml: PAGES_CACHE_NAME.html,
} as const;

export type SwRequestCategory =
  | "mutation-network-only"
  | "user-api-network-only"
  | "prayer-times-network-first"
  | "fonts-cache-first"
  | "js-css-cache-first"
  | "icons-images-cache-first"
  | "versioned-content-json-cache-first"
  | "static-json-swr"
  | "app-shell-rsc-prefetch"
  | "app-shell-rsc"
  | "app-shell-html"
  | "default-network-only";

export interface ClassifyRequestInput {
  url: URL;
  method: string;
  sameOrigin: boolean;
  headers?: Pick<Headers, "get">;
  destination?: string;
}

const PRAYER_TIMES_HOST_RE = /(?:^|\.)aladhan\.com$/i;
const FONT_HOST_RE = /^fonts\.(?:gstatic|googleapis)\.com$/i;
const FONT_EXT_RE = /\.(?:woff2?|ttf|otf|eot)$/i;
const JS_CSS_EXT_RE = /\.(?:js|mjs|css)$/i;
const ICON_IMAGE_EXT_RE = /\.(?:png|svg|ico|webp|jpg|jpeg|avif)$/i;
const VERSIONED_CONTENT_JSON_PATH_RE = /^\/content\/.+\.v\d+\.json$/i;
const STATIC_JSON_PATH_RE = /^\/(?:content|data|datasets)\/.+\.json$/i;

export function isPrayerTimesEndpoint(url: URL, sameOrigin: boolean): boolean {
  if (!sameOrigin && PRAYER_TIMES_HOST_RE.test(url.hostname)) {
    return true;
  }
  if (sameOrigin && /^\/api\/(?:public\/)?prayer-times(?:\/|$)/i.test(url.pathname)) {
    return true;
  }
  return false;
}

export function isPrivateOrUserApiRequest(input: ClassifyRequestInput): boolean {
  const authHeader = input.headers?.get("authorization") || input.headers?.get("Authorization");
  if (authHeader && authHeader.trim().length > 0) {
    return true;
  }
  if (input.sameOrigin && input.url.pathname.startsWith("/api/")) {
    // Only an explicitly public prayer-times proxy (without Authorization) may use cached fallback
    if (isPrayerTimesEndpoint(input.url, input.sameOrigin)) {
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Pure deterministic classifier implementing Plan §7 Caching & Privacy Rules:
 * - Private User APIs (`/api/v1/*`, any `Authorization` header) -> `NetworkOnly` (NEVER cached in SW)
 * - Mutations (`POST`, `PATCH`, `PUT`, `DELETE`) -> `NetworkOnly` (managed by IndexedDB Outbox)
 * - Prayer Times API -> `NetworkFirst` with cached fallback
 * - JS / CSS / Fonts -> `CacheFirst`
 * - App Icons & Static Images -> `CacheFirst`
 * - Immutable Versioned Content JSON (`/content/*.vN.json`) -> `CacheFirst`
 * - Other Static JSON (`/content/*.json`, `/data/*.json`) -> `StaleWhileRevalidate`
 * - App Shell HTML & Next.js RSC -> `NetworkFirst` (falls back to `/offline` when uncached)
 */
export function classifyServiceWorkerRequest(
  input: ClassifyRequestInput
): SwRequestCategory {
  const method = (input.method || "GET").toUpperCase();

  // 1. POST / PATCH / PUT / DELETE -> Network Only (Outbox manages offline mutations)
  if (method !== "GET" && method !== "HEAD") {
    return "mutation-network-only";
  }

  // 2. Private User API & Authenticated Requests -> Strictly Network Only (Zero cross-user leakage!)
  if (isPrivateOrUserApiRequest(input)) {
    return "user-api-network-only";
  }

  // 3. Prayer Times API -> Network First + Cached Fallback
  if (isPrayerTimesEndpoint(input.url, input.sameOrigin)) {
    return "prayer-times-network-first";
  }

  // 4. Web Fonts (Google Fonts & local font files) -> Cache First
  if (
    FONT_HOST_RE.test(input.url.hostname) ||
    (input.sameOrigin && FONT_EXT_RE.test(input.url.pathname))
  ) {
    return "fonts-cache-first";
  }

  // 5. App Icons & Static Images -> Cache First
  if (
    input.sameOrigin &&
    (input.url.pathname.startsWith("/icons/") ||
      input.url.pathname.startsWith("/_next/image") ||
      ICON_IMAGE_EXT_RE.test(input.url.pathname))
  ) {
    return "icons-images-cache-first";
  }

  // 6. JS & CSS Bundles (`/_next/static/*` and same-origin static `.js`/`.css`) -> Cache First
  if (
    input.sameOrigin &&
    !input.url.pathname.startsWith("/sw.js") &&
    (input.url.pathname.startsWith("/_next/static/") ||
      JS_CSS_EXT_RE.test(input.url.pathname))
  ) {
    return "js-css-cache-first";
  }

  // 7. Immutable versioned content JSON -> Cache First
  if (
    input.sameOrigin &&
    VERSIONED_CONTENT_JSON_PATH_RE.test(input.url.pathname)
  ) {
    return "versioned-content-json-cache-first";
  }

  // 8. Other static JSON and the Web Manifest may change without a versioned URL
  if (
    input.sameOrigin &&
    (STATIC_JSON_PATH_RE.test(input.url.pathname) ||
      input.url.pathname === "/manifest.webmanifest")
  ) {
    return "static-json-swr";
  }

  // 9. Next.js App Shell Navigation (RSC Prefetch, RSC Payload, HTML Documents) -> Network First
  if (input.sameOrigin && !input.url.pathname.startsWith("/api/")) {
    const isRsc = input.headers?.get("RSC") === "1";
    const isPrefetch = input.headers?.get("Next-Router-Prefetch") === "1";
    if (isRsc && isPrefetch) {
      return "app-shell-rsc-prefetch";
    }
    if (isRsc) {
      return "app-shell-rsc";
    }
    const accept = input.headers?.get("Accept") || input.headers?.get("accept") || "";
    if (input.destination === "document" || accept.includes("text/html")) {
      return "app-shell-html";
    }
  }

  return "default-network-only";
}

function matchCategory(target: SwRequestCategory) {
  return ({
    request,
    url,
    sameOrigin,
  }: {
    request: Request;
    url: URL;
    sameOrigin: boolean;
  }) =>
    classifyServiceWorkerRequest({
      url,
      method: request.method,
      sameOrigin,
      headers: request.headers,
      destination: request.destination,
    }) === target;
}

/**
 * Builds the complete Serwist `runtimeCaching` rule list for Rafiq PWA (Plan §7).
 */
export function buildRafiqRuntimeCaching(): RuntimeCaching[] {
  return [
    // Guard 1: Non-GET mutations are ALWAYS NetworkOnly (handled by IndexedDB Outbox)
    ...(["POST", "PATCH", "PUT", "DELETE"] as const).map(
      (method): RuntimeCaching => ({
        matcher: () => true,
        method,
        handler: new NetworkOnly(),
      })
    ),

    // Guard 2: User / Private APIs (`/api/v1/*` or `Authorization` header) -> Strictly NetworkOnly
    {
      matcher: matchCategory("user-api-network-only"),
      method: "GET",
      handler: new NetworkOnly(),
    },

    // Rule 3: Prayer Times API -> NetworkFirst + Cached Fallback (4s timeout)
    {
      matcher: matchCategory("prayer-times-network-first"),
      method: "GET",
      handler: new NetworkFirst({
        cacheName: RAFIQ_CACHE_NAMES.prayerTimesApi,
        networkTimeoutSeconds: 4,
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({
            maxEntries: 30,
            maxAgeSeconds: 60 * 60 * 24 * 7, // 7 days offline fallback for prayer schedules
            maxAgeFrom: "last-used",
          }),
        ],
      }),
    },

    // Rule 4: Fonts -> CacheFirst (1 year)
    {
      matcher: matchCategory("fonts-cache-first"),
      method: "GET",
      handler: new CacheFirst({
        cacheName: RAFIQ_CACHE_NAMES.fonts,
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({
            maxEntries: 16,
            maxAgeSeconds: 60 * 60 * 24 * 365,
            maxAgeFrom: "last-used",
          }),
        ],
      }),
    },

    // Rule 5: App Icons & Static Images -> CacheFirst (30 days)
    {
      matcher: matchCategory("icons-images-cache-first"),
      method: "GET",
      handler: new CacheFirst({
        cacheName: RAFIQ_CACHE_NAMES.appIconsAndImages,
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({
            maxEntries: 64,
            maxAgeSeconds: 60 * 60 * 24 * 30,
            maxAgeFrom: "last-used",
          }),
        ],
      }),
    },

    // Rule 6: JS & CSS Static Bundles -> CacheFirst (30 days, content-hashed by Next.js)
    {
      matcher: matchCategory("js-css-cache-first"),
      method: "GET",
      handler: new CacheFirst({
        cacheName: RAFIQ_CACHE_NAMES.staticJsCss,
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({
            maxEntries: 96,
            maxAgeSeconds: 60 * 60 * 24 * 30,
            maxAgeFrom: "last-used",
          }),
        ],
      }),
    },

    // Rule 7: Immutable versioned content can be cached for its full URL lifetime
    {
      matcher: matchCategory("versioned-content-json-cache-first"),
      method: "GET",
      handler: new CacheFirst({
        cacheName: RAFIQ_CACHE_NAMES.versionedContentJson,
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({
            maxEntries: 40,
            maxAgeSeconds: 60 * 60 * 24 * 365,
            maxAgeFrom: "last-used",
          }),
        ],
      }),
    },

    // Rule 8: Other Static JSON Datasets & Web Manifest -> StaleWhileRevalidate
    {
      matcher: matchCategory("static-json-swr"),
      method: "GET",
      handler: new StaleWhileRevalidate({
        cacheName: RAFIQ_CACHE_NAMES.staticContentJson,
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({
            maxEntries: 40,
            maxAgeSeconds: 60 * 60 * 24 * 30,
            maxAgeFrom: "last-used",
          }),
        ],
      }),
    },

    // Rule 8: App Shell RSC Prefetch, RSC Payload, and HTML Pages -> NetworkFirst (3s timeout)
    {
      matcher: matchCategory("app-shell-rsc-prefetch"),
      method: "GET",
      handler: new NetworkFirst({
        cacheName: RAFIQ_CACHE_NAMES.pagesRscPrefetch,
        networkTimeoutSeconds: 3,
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({
            maxEntries: 32,
            maxAgeSeconds: 60 * 60 * 24 * 7,
          }),
        ],
      }),
    },
    {
      matcher: matchCategory("app-shell-rsc"),
      method: "GET",
      handler: new NetworkFirst({
        cacheName: RAFIQ_CACHE_NAMES.pagesRsc,
        networkTimeoutSeconds: 3,
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({
            maxEntries: 32,
            maxAgeSeconds: 60 * 60 * 24 * 7,
          }),
        ],
      }),
    },
    {
      matcher: matchCategory("app-shell-html"),
      method: "GET",
      handler: new NetworkFirst({
        cacheName: RAFIQ_CACHE_NAMES.pagesHtml,
        networkTimeoutSeconds: 3,
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({
            maxEntries: 32,
            maxAgeSeconds: 60 * 60 * 24 * 7,
          }),
        ],
      }),
    },

    // Default Safety Catch-All: Never implicitly cache unclassified cross-origin/audio/private URLs
    {
      matcher: () => true,
      method: "GET",
      handler: new NetworkOnly(),
    },
  ];
}
