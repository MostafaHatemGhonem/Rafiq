import type { StaticContentDescriptor } from "./content.types";

/**
 * Built-in Versioned Static Content Catalog for Rafiq (Plan §9).
 *
 * Notice:
 * - Static datasets (`azkar_json`, `quran_json`) allow safe prefetching (`autoDownloadAllowed: true`).
 * - Audio recitations (`createSurahAudioDescriptor`) strictly set `autoDownloadAllowed: false`
 *   so audio is NEVER downloaded without explicit user confirmation (Plan §11).
 */
export const CORE_AZKAR_CONTENT_V2: StaticContentDescriptor = {
  contentId: "azkar-core",
  kind: "azkar_json",
  title: "الأذكار اليومية الأساسية (الصباح، المساء، بعد الصلاة، النوم)",
  version: 2,
  url: "/content/azkar-core.v2.json",
  estimatedSizeBytes: 75_000,
  expectedItemCount: 75,
  autoDownloadAllowed: true,
};

export const QURAN_INDEX_CONTENT_V1: StaticContentDescriptor = {
  contentId: "quran-index",
  kind: "quran_json",
  title: "فهرس سور القرآن الكريم الكامل (114 سورة - 6236 آية)",
  version: 1,
  url: "/content/quran-index.v1.json",
  estimatedSizeBytes: 15_000,
  expectedItemCount: 114,
  expectedTotalAyahs: 6236,
  autoDownloadAllowed: true,
};

export const DEFAULT_STATIC_CONTENT_CATALOG: readonly StaticContentDescriptor[] = [
  CORE_AZKAR_CONTENT_V2,
  QURAN_INDEX_CONTENT_V1,
] as const;

export function createSurahAudioDescriptor(params: {
  reciterId: string;
  reciterNameAr: string;
  surahNumber: number;
  surahNameAr: string;
  audioUrl: string;
  version?: number;
  estimatedSizeBytes?: number;
  expectedChecksumSha256?: string;
}): StaticContentDescriptor {
  return {
    contentId: `audio:${params.reciterId}:surah:${params.surahNumber}`,
    kind: "audio_asset",
    title: `تلاوة سورة ${params.surahNameAr} — ${params.reciterNameAr}`,
    version: params.version ?? 1,
    url: params.audioUrl,
    estimatedSizeBytes: params.estimatedSizeBytes ?? 2 * 1024 * 1024,
    expectedChecksumSha256: params.expectedChecksumSha256,
    minBytes: 512,
    autoDownloadAllowed: false,
  };
}
