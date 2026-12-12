import { z } from "zod";
import type {
  QuranIndex,
  QuranPageContent,
  QuranSurahContent,
  QuranSurahIndex,
} from "../types/quran.types";

const QURAN_INDEX_URL = "/content/quran-index.v1.json";
const QURAN_CLOUD_BASE_URL = "https://api.alquran.cloud/v1";

const revelationTypeSchema = z.enum(["meccan", "medinan"]);
const quranIndexSchema = z.object({
  contentId: z.literal("quran-index"),
  version: z.number().int().positive(),
  totalSurahs: z.number().int().positive(),
  totalAyahs: z.number().int().positive(),
  surahs: z.array(
    z.object({
      number: z.number().int().min(1).max(114),
      arabicName: z.string().trim().min(1),
      ayahCount: z.number().int().positive(),
      revelationType: revelationTypeSchema,
    })
  ),
});

const alQuranCloudResponseSchema = z.object({
  code: z.number(),
  status: z.string(),
  data: z.object({
    number: z.number().int(),
    name: z.string(),
    numberOfAyahs: z.number().int(),
    ayahs: z.array(
      z.object({
        numberInSurah: z.number().int(),
        text: z.string().min(1),
      })
    ),
  }),
});
const alQuranCloudPageResponseSchema = z.object({
  code: z.number(),
  status: z.string(),
  data: z.object({
    number: z.number().int().min(1).max(604),
    ayahs: z.array(
      z.object({
        number: z.number().int().positive(),
        numberInSurah: z.number().int().positive(),
        text: z.string().min(1),
        page: z.number().int().min(1).max(604),
        juz: z.number().int().min(1).max(30),
        surah: z.object({
          number: z.number().int().min(1).max(114),
          name: z.string().trim().min(1),
          revelationType: z.enum(["Meccan", "Medinan"]),
        }),
      })
    ),
  }),
});

export type QuranServiceErrorCode =
  | "INVALID_REQUEST"
  | "NETWORK_ERROR"
  | "HTTP_ERROR"
  | "API_ERROR"
  | "INVALID_RESPONSE"
  | "OFFLINE_MISS";

export class QuranServiceError extends Error {
  readonly code: QuranServiceErrorCode;
  readonly status?: number;
  readonly cause?: unknown;

  constructor(
    code: QuranServiceErrorCode,
    message: string,
    options: { status?: number; cause?: unknown } = {}
  ) {
    super(message);
    this.name = "QuranServiceError";
    this.code = code;
    this.status = options.status;
    this.cause = options.cause;
  }
}

function validateQuranIndex(index: QuranIndex): QuranIndex {
  const surahNumbers = new Set(index.surahs.map((surah) => surah.number));
  const ayahCount = index.surahs.reduce(
    (total, surah) => total + surah.ayahCount,
    0
  );
  if (
    index.surahs.length !== index.totalSurahs ||
    surahNumbers.size !== index.totalSurahs ||
    index.totalSurahs !== 114 ||
    ayahCount !== index.totalAyahs
  ) {
    throw new QuranServiceError(
      "INVALID_RESPONSE",
      "The local Quran surah index is incomplete."
    );
  }
  return index;
}

export async function fetchQuranIndex(signal?: AbortSignal): Promise<QuranIndex> {
  let response: Response;
  try {
    response = await fetch(QURAN_INDEX_URL, {
      cache: "force-cache",
      signal,
    });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new QuranServiceError(
      "NETWORK_ERROR",
      "Could not load the local Quran surah index.",
      { cause }
    );
  }
  if (!response.ok) {
    throw new QuranServiceError(
      "HTTP_ERROR",
      `The Quran surah index returned HTTP ${response.status}.`,
      { status: response.status }
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new QuranServiceError(
      "INVALID_RESPONSE",
      "The local Quran surah index is not valid JSON.",
      { cause }
    );
  }

  const parsed = quranIndexSchema.safeParse(payload);
  if (!parsed.success) {
    throw new QuranServiceError(
      "INVALID_RESPONSE",
      "The local Quran surah index has an unexpected format.",
      { cause: parsed.error }
    );
  }
  return validateQuranIndex(parsed.data);
}

export async function fetchQuranSurah(
  surah: QuranSurahIndex,
  signal?: AbortSignal
): Promise<QuranSurahContent> {
  if (
    !Number.isInteger(surah.number) ||
    surah.number < 1 ||
    surah.number > 114 ||
    !Number.isInteger(surah.ayahCount) ||
    surah.ayahCount < 1 ||
    !surah.arabicName.trim()
  ) {
    throw new QuranServiceError(
      "INVALID_REQUEST",
      "A Quran surah number and index entry are required."
    );
  }

  let response: Response;
  try {
    response = await fetch(
      `${QURAN_CLOUD_BASE_URL}/surah/${surah.number}/quran-uthmani`,
      { cache: "no-store", signal }
    );
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new QuranServiceError(
      "NETWORK_ERROR",
      "Could not connect to AlQuran Cloud.",
      { cause }
    );
  }
  if (!response.ok) {
    throw new QuranServiceError(
      "HTTP_ERROR",
      `AlQuran Cloud returned HTTP ${response.status}.`,
      { status: response.status }
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new QuranServiceError(
      "INVALID_RESPONSE",
      "AlQuran Cloud returned invalid JSON.",
      { cause }
    );
  }

  const parsed = alQuranCloudResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new QuranServiceError(
      "INVALID_RESPONSE",
      "AlQuran Cloud returned an unexpected surah format.",
      { cause: parsed.error }
    );
  }
  if (parsed.data.code !== 200) {
    throw new QuranServiceError(
      "API_ERROR",
      `AlQuran Cloud rejected the request: ${parsed.data.status}.`,
      { status: parsed.data.code }
    );
  }
  if (
    parsed.data.data.number !== surah.number ||
    parsed.data.data.numberOfAyahs !== surah.ayahCount ||
    parsed.data.data.ayahs.length !== surah.ayahCount ||
    parsed.data.data.ayahs.some(
      (ayah, index) => ayah.numberInSurah !== index + 1
    )
  ) {
    throw new QuranServiceError(
      "INVALID_RESPONSE",
      "AlQuran Cloud returned incomplete or mismatched ayahs."
    );
  }

  return {
    number: surah.number,
    arabicName: surah.arabicName,
    ayahCount: surah.ayahCount,
    revelationType: surah.revelationType,
    ayahs: parsed.data.data.ayahs.map((ayah) => ({
      numberInSurah: ayah.numberInSurah,
      text: ayah.text.replace(/^\uFEFF/, ""),
    })),
  };
}

export async function fetchQuranPage(
  pageNumber: number,
  signal?: AbortSignal
): Promise<QuranPageContent> {
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 604) {
    throw new QuranServiceError(
      "INVALID_REQUEST",
      "A Quran page number between 1 and 604 is required."
    );
  }

  let response: Response;
  try {
    response = await fetch(
      `${QURAN_CLOUD_BASE_URL}/page/${pageNumber}/quran-uthmani`,
      { cache: "no-store", signal }
    );
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new QuranServiceError(
      "NETWORK_ERROR",
      "Could not connect to AlQuran Cloud.",
      { cause }
    );
  }
  if (!response.ok) {
    throw new QuranServiceError(
      "HTTP_ERROR",
      `AlQuran Cloud returned HTTP ${response.status}.`,
      { status: response.status }
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new QuranServiceError(
      "INVALID_RESPONSE",
      "AlQuran Cloud returned invalid JSON.",
      { cause }
    );
  }

  const parsed = alQuranCloudPageResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new QuranServiceError(
      "INVALID_RESPONSE",
      "AlQuran Cloud returned an unexpected Quran page format.",
      { cause: parsed.error }
    );
  }
  if (
    parsed.data.code !== 200 ||
    parsed.data.data.number !== pageNumber ||
    parsed.data.data.ayahs.length === 0 ||
    parsed.data.data.ayahs.some(
      (ayah, index, ayahs) =>
        ayah.page !== pageNumber ||
        (index > 0 && ayah.number <= ayahs[index - 1].number)
    )
  ) {
    throw new QuranServiceError(
      parsed.data.code === 200 ? "INVALID_RESPONSE" : "API_ERROR",
      "AlQuran Cloud returned an invalid or mismatched Quran page.",
      { status: parsed.data.code }
    );
  }

  return {
    number: pageNumber,
    ayahs: parsed.data.data.ayahs.map((ayah) => ({
      number: ayah.number,
      numberInSurah: ayah.numberInSurah,
      text: ayah.text.replace(/^\uFEFF/, ""),
      juz: ayah.juz,
      surahNumber: ayah.surah.number,
      surahName: ayah.surah.name,
      revelationType:
        ayah.surah.revelationType === "Meccan" ? "meccan" : "medinan",
    })),
  };
}
