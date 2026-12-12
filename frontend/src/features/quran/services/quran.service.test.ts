import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchQuranIndex,
  fetchQuranPage,
  fetchQuranSurah,
  QuranServiceError,
} from "./quran.service";
import type { QuranSurahIndex } from "../types/quran.types";

afterEach(() => {
  vi.unstubAllGlobals();
});

const surah: QuranSurahIndex = {
  number: 1,
  arabicName: "الفاتحة",
  ayahCount: 2,
  revelationType: "meccan",
};

describe("Quran data service", () => {
  it("loads and validates the bundled surah index", async () => {
    const surahs = Array.from({ length: 114 }, (_, index) => ({
      number: index + 1,
      arabicName: `سورة ${index + 1}`,
      ayahCount: 1,
      revelationType: "meccan",
    }));
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          contentId: "quran-index",
          version: 1,
          totalSurahs: 114,
          totalAyahs: 114,
          surahs,
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const index = await fetchQuranIndex();

    expect(fetchMock).toHaveBeenCalledWith(
      "/content/quran-index.v1.json",
      expect.objectContaining({ cache: "force-cache" })
    );
    expect(index.surahs).toHaveLength(114);
    expect(index.surahs[0].arabicName).toBe("سورة 1");
  });

  it("fetches a surah from AlQuran Cloud and strips a leading encoding marker", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 200,
          status: "OK",
          data: {
            number: 1,
            name: "سورة الفاتحة",
            numberOfAyahs: 2,
            ayahs: [
              { numberInSurah: 1, text: "\uFEFFبِسْمِ اللَّهِ" },
              { numberInSurah: 2, text: "الْحَمْدُ لِلَّهِ" },
            ],
          },
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchQuranSurah(surah);

    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://api.alquran.cloud/v1/surah/1/quran-uthmani"
    );
    expect(result.arabicName).toBe("الفاتحة");
    expect(result.ayahs[0].text).toBe("بِسْمِ اللَّهِ");
  });

  it("rejects incomplete or mismatched ayah data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 200,
            status: "OK",
            data: {
              number: 1,
              name: "الفاتحة",
              numberOfAyahs: 2,
              ayahs: [{ numberInSurah: 1, text: "بِسْمِ اللَّهِ" }],
            },
          }),
          { status: 200 }
        )
      )
    );

    await expect(fetchQuranSurah(surah)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("rejects invalid surah numbers before making a request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchQuranSurah({ ...surah, number: 115 })
    ).rejects.toBeInstanceOf(QuranServiceError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches a numbered mushaf page with its surah and juz metadata", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 200,
          status: "OK",
          data: {
            number: 2,
            ayahs: [
              {
                number: 8,
                numberInSurah: 1,
                text: "\uFEFFالٓمٓ",
                page: 2,
                juz: 1,
                surah: {
                  number: 2,
                  name: "سُورَةُ البَقَرَةِ",
                  revelationType: "Medinan",
                },
              },
            ],
          },
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const page = await fetchQuranPage(2);

    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://api.alquran.cloud/v1/page/2/quran-uthmani"
    );
    expect(page).toMatchObject({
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
    });
  });

  it("rejects a page response that contains ayahs from another page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 200,
            status: "OK",
            data: {
              number: 2,
              ayahs: [
                {
                  number: 8,
                  numberInSurah: 1,
                  text: "الٓمٓ",
                  page: 3,
                  juz: 1,
                  surah: {
                    number: 2,
                    name: "سُورَةُ البَقَرَةِ",
                    revelationType: "Medinan",
                  },
                },
              ],
            },
          }),
          { status: 200 }
        )
      )
    );

    await expect(fetchQuranPage(2)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});
