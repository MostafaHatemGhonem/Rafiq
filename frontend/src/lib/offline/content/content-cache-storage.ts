import type { StaticContentKind } from "../db/schema";
import {
  type CachedPayloadSnapshot,
  type ContentCacheBackend,
  RAFIQ_DOWNLOADED_AUDIO_CACHE,
  RAFIQ_STATIC_DATASETS_CACHE,
} from "./content.types";

export function resolveCacheBucketForKind(kind: StaticContentKind): string {
  return kind === "audio_asset"
    ? RAFIQ_DOWNLOADED_AUDIO_CACHE
    : RAFIQ_STATIC_DATASETS_CACHE;
}

function toAbsoluteRequestUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  const base =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://rafiq.local";
  return new URL(url, base).toString();
}

/**
 * Browser Cache Storage (`globalThis.caches`) adapter (Plan §9, §11, §15 ADR: JSON + Cache API).
 * Keeps static datasets & optional user-downloaded audio in Cache Storage without
 * duplicating large payloads inside IndexedDB.
 */
export class BrowserCacheApiBackend implements ContentCacheBackend {
  async has(cacheName: string, url: string): Promise<boolean> {
    const cache = await globalThis.caches.open(cacheName);
    const match = await cache.match(toAbsoluteRequestUrl(url));
    return Boolean(match);
  }

  async get(cacheName: string, url: string): Promise<CachedPayloadSnapshot | undefined> {
    const cache = await globalThis.caches.open(cacheName);
    const match = await cache.match(toAbsoluteRequestUrl(url));
    if (!match) return undefined;
    const buffer = await match.arrayBuffer();
    return {
      bytes: new Uint8Array(buffer),
      contentType: match.headers.get("content-type") || "application/octet-stream",
    };
  }

  async put(
    cacheName: string,
    url: string,
    payload: CachedPayloadSnapshot
  ): Promise<void> {
    const cache = await globalThis.caches.open(cacheName);
    const copy = new Uint8Array(payload.bytes.byteLength);
    copy.set(payload.bytes);
    const response = new Response(copy.buffer, {
      status: 200,
      headers: {
        "Content-Type": payload.contentType,
        "Content-Length": String(payload.bytes.byteLength),
      },
    });
    await cache.put(toAbsoluteRequestUrl(url), response);
  }

  async delete(cacheName: string, url: string): Promise<boolean> {
    const cache = await globalThis.caches.open(cacheName);
    return cache.delete(toAbsoluteRequestUrl(url));
  }

  async clearCache(cacheName: string): Promise<void> {
    await globalThis.caches.delete(cacheName);
  }
}

/**
 * Deterministic in-memory CacheBackend used in Node/Vitest or environments without Cache Storage.
 */
export class MemoryContentCacheBackend implements ContentCacheBackend {
  private readonly buckets = new Map<string, Map<string, CachedPayloadSnapshot>>();

  async has(cacheName: string, url: string): Promise<boolean> {
    const key = toAbsoluteRequestUrl(url);
    return this.buckets.get(cacheName)?.has(key) ?? false;
  }

  async get(cacheName: string, url: string): Promise<CachedPayloadSnapshot | undefined> {
    const key = toAbsoluteRequestUrl(url);
    const entry = this.buckets.get(cacheName)?.get(key);
    if (!entry) return undefined;
    return {
      bytes: new Uint8Array(entry.bytes),
      contentType: entry.contentType,
    };
  }

  async put(
    cacheName: string,
    url: string,
    payload: CachedPayloadSnapshot
  ): Promise<void> {
    const key = toAbsoluteRequestUrl(url);
    let bucket = this.buckets.get(cacheName);
    if (!bucket) {
      bucket = new Map();
      this.buckets.set(cacheName, bucket);
    }
    bucket.set(key, {
      bytes: new Uint8Array(payload.bytes),
      contentType: payload.contentType,
    });
  }

  async delete(cacheName: string, url: string): Promise<boolean> {
    const key = toAbsoluteRequestUrl(url);
    return this.buckets.get(cacheName)?.delete(key) ?? false;
  }

  async clearCache(cacheName: string): Promise<void> {
    this.buckets.delete(cacheName);
  }
}

export function isBrowserCacheApiAvailable(): boolean {
  return (
    typeof globalThis !== "undefined" &&
    typeof globalThis.caches !== "undefined" &&
    globalThis.caches !== null
  );
}

export function createDefaultContentCacheBackend(): ContentCacheBackend {
  return isBrowserCacheApiAvailable()
    ? new BrowserCacheApiBackend()
    : new MemoryContentCacheBackend();
}
