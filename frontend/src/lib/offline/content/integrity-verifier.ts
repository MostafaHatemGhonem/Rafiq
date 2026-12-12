import { OfflineRepositoryError } from "../repositories/errors";
import type { StaticContentDescriptor } from "./content.types";

export interface VerifiedContentSummary {
  checksumSha256: string;
  sizeBytes: number;
  itemCount?: number;
  parsedJson?: unknown;
}

function bytesToHex(buffer: ArrayBuffer): string {
  const view = new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < view.length; i++) {
    hex += view[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (
    typeof globalThis.crypto === "undefined" ||
    !globalThis.crypto.subtle ||
    typeof globalThis.crypto.subtle.digest !== "function"
  ) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      "واجهة Web Crypto غير متاحة للتحقق من بصمة المحتوى (SHA-256)."
    );
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy.buffer);
  return bytesToHex(digest);
}

function normalizeLfBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text.replace(/\r\n/g, "\n"));
}

function validateAzkarDataset(
  descriptor: StaticContentDescriptor,
  obj: Record<string, unknown>
): number {
  if (!Array.isArray(obj.items) || obj.items.length === 0) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      "ملف الأذكار غير مكتمل: قائمة الأذكار فارغة أو مفقودة."
    );
  }

  for (const rawItem of obj.items) {
    if (typeof rawItem !== "object" || rawItem === null) {
      throw new OfflineRepositoryError(
        "CONTENT_INTEGRITY_FAILED",
        "ملف الأذكار تالف: يحتوي على عنصر غير صالح."
      );
    }
    const item = rawItem as Record<string, unknown>;
    if (
      typeof item.id !== "string" ||
      !item.id.trim() ||
      typeof item.category !== "string" ||
      !item.category.trim() ||
      typeof item.arabicText !== "string" ||
      !item.arabicText.trim()
    ) {
      throw new OfflineRepositoryError(
        "CONTENT_INTEGRITY_FAILED",
        "ملف الأذكار غير مكتمل: أحد الأذكار يفتقد المعرّف أو التصنيف أو النص العربي."
      );
    }
  }

  if (
    descriptor.expectedItemCount !== undefined &&
    obj.items.length !== descriptor.expectedItemCount
  ) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      `عدد عناصر الأذكار (${obj.items.length}) لا يطابق العدد المتوقع (${descriptor.expectedItemCount}).`
    );
  }

  return obj.items.length;
}

function validateQuranDataset(
  descriptor: StaticContentDescriptor,
  obj: Record<string, unknown>
): number {
  if (!Array.isArray(obj.surahs) || obj.surahs.length === 0) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      "بيانات القرآن غير مكتملة: قائمة السور مفقودة أو فارغة."
    );
  }

  const expectedSurahs = descriptor.expectedItemCount ?? 114;
  if (obj.surahs.length !== expectedSurahs) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      `بيانات القرآن غير مكتملة: تم العثور على ${obj.surahs.length} سورة بدلاً من ${expectedSurahs}.`
    );
  }

  let computedTotalAyahs = 0;

  for (let i = 0; i < obj.surahs.length; i++) {
    const rawSurah = obj.surahs[i];
    if (typeof rawSurah !== "object" || rawSurah === null) {
      throw new OfflineRepositoryError(
        "CONTENT_INTEGRITY_FAILED",
        `بيانات السورة رقم ${i + 1} تالفة.`
      );
    }
    const surah = rawSurah as Record<string, unknown>;
    if (
      surah.number !== i + 1 ||
      typeof surah.arabicName !== "string" ||
      !surah.arabicName.trim() ||
      typeof surah.ayahCount !== "number" ||
      surah.ayahCount < 1
    ) {
      throw new OfflineRepositoryError(
        "CONTENT_INTEGRITY_FAILED",
        `تسلسل أو بيانات السورة رقم ${i + 1} غير مكتملة.`
      );
    }

    // If full ayah texts are bundled inside `surah.ayahs`, verify no surah was truncated mid-download
    if (Array.isArray(surah.ayahs) && surah.ayahs.length !== surah.ayahCount) {
      throw new OfflineRepositoryError(
        "CONTENT_INTEGRITY_FAILED",
        `آيات سورة ${surah.arabicName} غير مكتملة (${surah.ayahs.length}/${surah.ayahCount}).`
      );
    }

    computedTotalAyahs += surah.ayahCount;
  }

  const expectedAyahs = descriptor.expectedTotalAyahs ?? 6236;
  if (expectedAyahs > 0 && computedTotalAyahs !== expectedAyahs) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      `إجمالي عدد آيات المصحف (${computedTotalAyahs}) لا يطابق العدد القياسي المتوقع (${expectedAyahs}).`
    );
  }

  return obj.surahs.length;
}

/**
 * Verifies completeness, cryptographic SHA-256 digest (when provided), version header,
 * and domain schema integrity BEFORE marking any downloaded dataset `"available"` (Plan §9).
 */
export async function verifyDownloadedContentIntegrity(
  descriptor: StaticContentDescriptor,
  bytes: Uint8Array
): Promise<VerifiedContentSummary> {
  const minBytes = descriptor.minBytes ?? (descriptor.kind === "audio_asset" ? 256 : 2);
  if (!bytes || bytes.byteLength < minBytes) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      `حجم الملف المُحمّل (${bytes?.byteLength ?? 0} بايت) أقل من الحد الأدنى المسموح به (${minBytes} بايت).`
    );
  }

  const rawChecksum = await computeSha256Hex(bytes);

  if (descriptor.kind === "audio_asset") {
    // Guard against captive-portal or 404 HTML pages masquerading as 200 OK audio bytes
    const headerSample = new TextDecoder("utf-8", { fatal: false })
      .decode(bytes.subarray(0, Math.min(96, bytes.byteLength)))
      .trimStart()
      .toLowerCase();
    if (headerSample.startsWith("<!doctype html") || headerSample.startsWith("<html")) {
      throw new OfflineRepositoryError(
        "CONTENT_INTEGRITY_FAILED",
        "الملف الصوتي المُحمّل غير صالح (تم استلام صفحة HTML بدلاً من ملف صوتي)."
      );
    }

    if (
      descriptor.expectedChecksumSha256 &&
      rawChecksum !== descriptor.expectedChecksumSha256.trim().toLowerCase()
    ) {
      throw new OfflineRepositoryError(
        "CONTENT_INTEGRITY_FAILED",
        "فشل التحقق من بصمة الملف الصوتي (SHA-256 mismatch)."
      );
    }

    return {
      checksumSha256: rawChecksum,
      sizeBytes: bytes.byteLength,
    };
  }

  // Decode UTF-8 JSON for `azkar_json`, `quran_json`, and `static_json`
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (err) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      "تعذّر قراءة ترميز UTF-8 لملف البيانات الثابتة.",
      err
    );
  }

  if (descriptor.expectedChecksumSha256) {
    const expected = descriptor.expectedChecksumSha256.trim().toLowerCase();
    if (rawChecksum !== expected) {
      const lfNormalizedChecksum = await computeSha256Hex(normalizeLfBytes(text));
      if (lfNormalizedChecksum !== expected) {
        throw new OfflineRepositoryError(
          "CONTENT_INTEGRITY_FAILED",
          "فشل التحقق من سلامة المحتوى: البصمة الرقمية (SHA-256) لا تطابق النسخة المعتمدة."
        );
      }
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      "ملف البيانات الثابتة تالف (صيغة JSON غير صالحة).",
      err
    );
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      "بنية ملف البيانات الثابتة يجب أن تكون كائن JSON رئيسي."
    );
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.contentId !== undefined && obj.contentId !== descriptor.contentId) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      `معرّف المحتوى داخل الملف (${String(obj.contentId)}) لا يطابق المعرّف المطلوب (${descriptor.contentId}).`
    );
  }

  if (obj.version !== undefined && obj.version !== descriptor.version) {
    throw new OfflineRepositoryError(
      "CONTENT_INTEGRITY_FAILED",
      `إصدار المحتوى داخل الملف (${String(obj.version)}) لا يطابق الإصدار المطلوب (${descriptor.version}).`
    );
  }

  let itemCount: number | undefined;
  if (descriptor.kind === "azkar_json") {
    itemCount = validateAzkarDataset(descriptor, obj);
  } else if (descriptor.kind === "quran_json") {
    itemCount = validateQuranDataset(descriptor, obj);
  } else if (Array.isArray(obj.items)) {
    itemCount = obj.items.length;
    if (
      descriptor.expectedItemCount !== undefined &&
      itemCount !== descriptor.expectedItemCount
    ) {
      throw new OfflineRepositoryError(
        "CONTENT_INTEGRITY_FAILED",
        `عدد العناصر (${itemCount}) لا يطابق العدد المتوقع (${descriptor.expectedItemCount}).`
      );
    }
  }

  return {
    checksumSha256: rawChecksum,
    sizeBytes: bytes.byteLength,
    itemCount,
    parsedJson: parsed,
  };
}
