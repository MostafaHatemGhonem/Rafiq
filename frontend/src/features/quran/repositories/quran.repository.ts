import type { Table } from "dexie";
import { getOfflineDb, OfflineRepositoryError } from "@/lib/offline";
import type { RafiqOfflineDatabase } from "@/lib/offline/db/database";
import type {
  QuranPageContent,
  QuranPageRecord,
  QuranSurahContent,
  QuranSurahRecord,
} from "../types/quran.types";

function validatePageNumber(number: number): void {
  if (!Number.isInteger(number) || number < 1 || number > 604) {
    throw new OfflineRepositoryError(
      "VALIDATION_ERROR",
      "رقم صفحة المصحف يجب أن يكون بين 1 و604."
    );
  }
}

function validateSurahNumber(number: number): void {
  if (!Number.isInteger(number) || number < 1 || number > 114) {
    throw new OfflineRepositoryError(
      "VALIDATION_ERROR",
      "رقم السورة يجب أن يكون بين 1 و114."
    );
  }
}

function validatePageContent(page: QuranPageContent): void {
  validatePageNumber(page.number);
  if (
    page.ayahs.length === 0 ||
    page.ayahs.some(
      (ayah, index) =>
        !Number.isInteger(ayah.number) ||
        ayah.number < 1 ||
        (index > 0 && ayah.number <= page.ayahs[index - 1].number) ||
        !Number.isInteger(ayah.numberInSurah) ||
        ayah.numberInSurah < 1 ||
        !ayah.text.trim() ||
        !Number.isInteger(ayah.juz) ||
        ayah.juz < 1 ||
        ayah.juz > 30 ||
        !Number.isInteger(ayah.surahNumber) ||
        ayah.surahNumber < 1 ||
        ayah.surahNumber > 114 ||
        !ayah.surahName.trim() ||
        (ayah.revelationType !== "meccan" &&
          ayah.revelationType !== "medinan")
    )
  ) {
    throw new OfflineRepositoryError(
      "VALIDATION_ERROR",
      "بيانات صفحة المصحف غير مكتملة أو غير صالحة للتخزين."
    );
  }
}

function validateSurahContent(surah: QuranSurahContent): void {
  validateSurahNumber(surah.number);
  if (
    !surah.arabicName.trim() ||
    !Number.isInteger(surah.ayahCount) ||
    surah.ayahCount < 1 ||
    surah.ayahs.length !== surah.ayahCount ||
    surah.ayahs.some(
      (ayah, index) =>
        ayah.numberInSurah !== index + 1 || !ayah.text.trim()
    )
  ) {
    throw new OfflineRepositoryError(
      "VALIDATION_ERROR",
      "محتوى السورة غير مكتمل أو غير صالح للتخزين."
    );
  }
}

export class QuranRepository {
  private readonly db: RafiqOfflineDatabase;

  constructor(db: RafiqOfflineDatabase = getOfflineDb()) {
    this.db = db;
  }

  private get table(): Table<QuranSurahRecord, number> {
    return this.db.quranSurahs;
  }

  private get pagesTable(): Table<QuranPageRecord, number> {
    return this.db.quranPages;
  }

  async getSurah(number: number): Promise<QuranSurahRecord | undefined> {
    validateSurahNumber(number);
    return this.table.get(number);
  }

  async getPage(number: number): Promise<QuranPageRecord | undefined> {
    validatePageNumber(number);
    return this.pagesTable.get(number);
  }

  async saveSurah(surah: QuranSurahContent): Promise<QuranSurahRecord> {
    validateSurahContent(surah);
    const record: QuranSurahRecord = {
      ...surah,
      cachedAt: Date.now(),
    };
    await this.table.put(record);
    return record;
  }

  async savePage(page: QuranPageContent): Promise<QuranPageRecord> {
    validatePageContent(page);
    const record: QuranPageRecord = {
      ...page,
      cachedAt: Date.now(),
    };
    await this.pagesTable.put(record);
    return record;
  }
}
