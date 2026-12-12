"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import React, { useState } from "react";
import { PwaProvider } from "@/components/PwaRegistrar";
import { AuthProvider } from "@/context/AuthContext";
import { NetworkProvider } from "@/lib/offline/network/network-provider";
import { createAppQueryClient } from "@/lib/query/query-client";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => createAppQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <PwaProvider>
        <AuthProvider>
          <NetworkProvider>{children}</NetworkProvider>
        </AuthProvider>
      </PwaProvider>
    </QueryClientProvider>
  );
}
