export type QuranRevelationType = "meccan" | "medinan";

export interface QuranSurahIndex {
  number: number;
  arabicName: string;
  ayahCount: number;
  revelationType: QuranRevelationType;
}

export interface QuranIndex {
  contentId: "quran-index";
  version: number;
  totalSurahs: number;
  totalAyahs: number;
  surahs: QuranSurahIndex[];
}

export interface QuranAyah {
  numberInSurah: number;
  text: string;
}

export interface QuranSurahContent {
  number: number;
  arabicName: string;
  ayahCount: number;
  revelationType: QuranRevelationType;
  ayahs: QuranAyah[];
}

export interface QuranSurahRecord extends QuranSurahContent {
  cachedAt: number;
}

export interface QuranPageAyah {
  number: number;
  numberInSurah: number;
  text: string;
  juz: number;
  surahNumber: number;
  surahName: string;
  revelationType: QuranRevelationType;
}

export interface QuranPageContent {
  number: number;
  ayahs: QuranPageAyah[];
}

export interface QuranPageRecord extends QuranPageContent {
  cachedAt: number;
}
