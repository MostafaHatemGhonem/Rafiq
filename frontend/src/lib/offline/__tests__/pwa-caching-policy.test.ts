import { CacheFirst, NetworkFirst, NetworkOnly, StaleWhileRevalidate } from "serwist";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import {
  buildRafiqRuntimeCaching,
  classifyServiceWorkerRequest,
} from "../pwa/caching-policy";

const ORIGIN = "https://rafiq.app";

function classify(
  rawUrl: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    destination?: string;
  } = {}
) {
  const url = new URL(rawUrl, ORIGIN);
  const sameOrigin = url.origin === ORIGIN;
  const headers = new Headers(options.headers ?? {});

  return classifyServiceWorkerRequest({
    url,
    method: options.method ?? "GET",
    sameOrigin,
    headers,
    destination: options.destination,
  });
}

describe("Offline Data Layer — Phase 4 (Serwist Caching Strategy, Privacy Isolation & PWA Manifest)", () => {
  it("never caches private User API endpoints (/api/v1/*) or authenticated requests in Service Worker", () => {
    expect(classify("/api/v1/accounts/me/")).toBe("user-api-network-only");
    expect(classify("/api/v1/groups/")).toBe("user-api-network-only");
    expect(classify("/api/v1/tracking/day/?date=2026-12-12")).toBe("user-api-network-only");
    expect(classify("/api/v1/sync/pull?since_revision=0")).toBe("user-api-network-only");

    // Even a static-looking path carrying an Authorization header MUST be NetworkOnly
    expect(
      classify("/content/azkar-v1.json", {
        headers: { Authorization: "Bearer secret-jwt-token" },
      })
    ).toBe("user-api-network-only");
  });

  it("forces POST / PATCH / PUT / DELETE mutations to NetworkOnly so Outbox owns offline writes", () => {
    expect(classify("/api/v1/sync/push", { method: "POST" })).toBe(
      "mutation-network-only"
    );
    expect(classify("/api/v1/accounts/me/", { method: "PATCH" })).toBe(
      "mutation-network-only"
    );
    expect(classify("/api/v1/goals/personal/123/", { method: "DELETE" })).toBe(
      "mutation-network-only"
    );
  });

  it("maps JS, CSS, Fonts, and App Icons to CacheFirst (while excluding /sw.js itself)", () => {
    expect(classify("/_next/static/chunks/1255-abc.js")).toBe("js-css-cache-first");
    expect(classify("/_next/static/css/app.css")).toBe("js-css-cache-first");
    expect(classify("https://fonts.gstatic.com/s/cairo/v28/SLXGc1nY6HkvalIkTpu0xg.woff2")).toBe(
      "fonts-cache-first"
    );
    expect(classify("/fonts/amiri-regular.woff2")).toBe("fonts-cache-first");

    expect(classify("/icons/icon-192.png")).toBe("icons-images-cache-first");
    expect(classify("/icons/icon-maskable-512.png")).toBe("icons-images-cache-first");
    expect(classify("/icons/icon-192.svg")).toBe("icons-images-cache-first");

    // Service Worker script itself MUST NOT be trapped in JS CacheFirst
    expect(classify("/sw.js")).toBe("default-network-only");
  });

  it("uses CacheFirst for immutable versioned content and SWR for unversioned static JSON", () => {
    expect(classify("/content/azkar-core.v2.json")).toBe(
      "versioned-content-json-cache-first"
    );
    expect(classify("/content/quran-index.v1.json")).toBe(
      "versioned-content-json-cache-first"
    );
    expect(classify("/content/catalog.json")).toBe("static-json-swr");
    expect(classify("/data/quran-metadata-v1.json")).toBe("static-json-swr");
    expect(classify("/manifest.webmanifest")).toBe("static-json-swr");
  });

  it("uses NetworkFirst for the Prayer Times API", () => {
    expect(
      classify("https://api.aladhan.com/v1/timingsByCity?city=Cairo&country=Egypt")
    ).toBe("prayer-times-network-first");
    expect(classify("/api/public/prayer-times?city=Cairo")).toBe(
      "prayer-times-network-first"
    );
  });

  it("caches App Shell HTML documents & Next.js RSC payloads via NetworkFirst and skips auto-caching audio streams", () => {
    expect(
      classify("/", {
        destination: "document",
        headers: { Accept: "text/html,application/xhtml+xml" },
      })
    ).toBe("app-shell-html");

    expect(
      classify("/goals", {
        headers: { RSC: "1", "Next-Router-Prefetch": "1" },
      })
    ).toBe("app-shell-rsc-prefetch");

    expect(
      classify("/goals", {
        headers: { RSC: "1" },
      })
    ).toBe("app-shell-rsc");

    // Plan §11: Never auto-download/cache large audio recitations implicitly in SW
    expect(classify("https://cdn.islamic.network/quran/audio/128/ar.alafasy/1.mp3")).toBe(
      "default-network-only"
    );
  });

  it("wires Serwist handler instances matching Plan §7 strategies and valid RTL installable PWA manifest", () => {
    const rules = buildRafiqRuntimeCaching();
    expect(rules.length).toBeGreaterThanOrEqual(10);

    // Verify Serwist strategy class types are instantiated cleanly
    expect(rules.some((r) => r.handler instanceof NetworkOnly)).toBe(true);
    expect(rules.some((r) => r.handler instanceof CacheFirst)).toBe(true);
    expect(rules.some((r) => r.handler instanceof StaleWhileRevalidate)).toBe(true);
    expect(rules.some((r) => r.handler instanceof NetworkFirst)).toBe(true);

    const pwaManifest = manifest();
    expect(pwaManifest.display).toBe("standalone");
    expect(pwaManifest.dir).toBe("rtl");
    expect(pwaManifest.lang).toBe("ar");
    expect(pwaManifest.start_url).toBe("/");

    const pngIcons = (pwaManifest.icons ?? []).filter((i) => i.type === "image/png");
    expect(pngIcons.some((i) => i.sizes === "192x192")).toBe(true);
    expect(pngIcons.some((i) => i.sizes === "512x512" && i.purpose === "any")).toBe(true);
    expect(pngIcons.some((i) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(
      true
    );
  });
});
