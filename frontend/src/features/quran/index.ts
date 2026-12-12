export { useQuranPage } from "./hooks/use-quran-page";
export { useQuranSurah } from "./hooks/use-quran-surah";
export { QuranRepository } from "./repositories/quran.repository";
export {
  fetchQuranIndex,
  fetchQuranPage,
  fetchQuranSurah,
  QuranServiceError,
} from "./services/quran.service";
export type {
  QuranAyah,
  QuranIndex,
  QuranPageAyah,
  QuranPageContent,
  QuranPageRecord,
  QuranRevelationType,
  QuranSurahContent,
  QuranSurahIndex,
  QuranSurahRecord,
} from "./types/quran.types";
export type { QuranServiceErrorCode } from "./services/quran.service";
