import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import { RafiqOfflineDatabase } from "@/lib/offline";
import type {
  QuranPageContent,
  QuranSurahContent,
} from "../types/quran.types";
import { QuranRepository } from "./quran.repository";

const activeDbs: Dexie[] = [];

afterEach(async () => {
  for (const db of activeDbs) {
    db.close();
    await Dexie.delete(db.name);
  }
  activeDbs.length = 0;
});

function createSurah(): QuranSurahContent {
  return {
    number: 1,
    arabicName: "الفاتحة",
    ayahCount: 2,
    revelationType: "meccan",
    ayahs: [
      { numberInSurah: 1, text: "بِسْمِ اللَّهِ" },
      { numberInSurah: 2, text: "الْحَمْدُ لِلَّهِ" },
    ],
  };
}

describe("QuranRepository", () => {
  it("persists opened surahs locally without adding sync operations", async () => {
    const db = new RafiqOfflineDatabase(
      `QuranRepository_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    );
    activeDbs.push(db);
    await db.open();
    const repository = new QuranRepository(db);

    const saved = await repository.saveSurah(createSurah());

    expect(saved.cachedAt).toBeTypeOf("number");
    expect(await repository.getSurah(1)).toEqual(saved);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it("rejects incomplete ayahs and invalid surah numbers", async () => {
    const db = new RafiqOfflineDatabase(
      `QuranRepositoryInvalid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    );
    activeDbs.push(db);
    await db.open();
    const repository = new QuranRepository(db);

    await expect(
      repository.saveSurah({
        ...createSurah(),
        ayahs: [{ numberInSurah: 2, text: "الْحَمْدُ لِلَّهِ" }],
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(repository.getSurah(115)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
    expect(await db.quranSurahs.count()).toBe(0);
  });

  it("persists numbered mushaf pages for offline reading", async () => {
    const db = new RafiqOfflineDatabase(
      `QuranPageRepository_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    );
    activeDbs.push(db);
    await db.open();
    const repository = new QuranRepository(db);
    const page: QuranPageContent = {
      number: 2,
      ayahs: [
        {
          number: 8,
          numberInSurah: 1,
          text: "الٓمٓ",
          juz: 1,
          surahNumber: 2,
          surahName: "سُورَةُ البَقَرَةِ",
          revelationType: "medinan",
        },
      ],
    };

    const saved = await repository.savePage(page);

    expect(saved.cachedAt).toBeTypeOf("number");
    expect(await repository.getPage(2)).toEqual(saved);
  });
});
