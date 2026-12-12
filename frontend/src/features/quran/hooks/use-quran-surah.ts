"use client";

import { useQuery } from "@tanstack/react-query";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { QuranRepository } from "../repositories/quran.repository";
import {
  fetchQuranSurah,
  QuranServiceError,
} from "../services/quran.service";
import type { QuranSurahIndex } from "../types/quran.types";

export function useQuranSurah(surah: QuranSurahIndex | null) {
  const { isOnline } = useNetworkStatus();
  return useQuery({
    queryKey: ["quran-surah", surah?.number ?? 0],
    enabled: surah !== null,
    queryFn: async ({ signal }) => {
      if (!surah) {
        throw new QuranServiceError(
          "INVALID_REQUEST",
          "Select a Quran surah before loading its ayahs."
        );
      }

      const repository = new QuranRepository();
      const cached = await repository.getSurah(surah.number);
      if (cached) return cached;

      if (!isOnline) {
        throw new QuranServiceError(
          "OFFLINE_MISS",
          "This surah has not been opened on this device while online."
        );
      }

      const content = await fetchQuranSurah(surah, signal);
      return repository.saveSurah(content);
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}
