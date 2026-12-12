"use client";

import { useQuery } from "@tanstack/react-query";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { QuranRepository } from "../repositories/quran.repository";
import { fetchQuranPage, QuranServiceError } from "../services/quran.service";

export function useQuranPage(pageNumber: number) {
  const { isOnline } = useNetworkStatus();
  return useQuery({
    queryKey: ["quran-page", pageNumber],
    queryFn: async ({ signal }) => {
      const repository = new QuranRepository();
      const cached = await repository.getPage(pageNumber);
      if (cached) return cached;

      if (!isOnline) {
        throw new QuranServiceError(
          "OFFLINE_MISS",
          "This mushaf page has not been opened on this device while online."
        );
      }

      const page = await fetchQuranPage(pageNumber, signal);
      return repository.savePage(page);
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}
