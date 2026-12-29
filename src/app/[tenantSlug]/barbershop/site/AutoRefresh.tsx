"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Vuelve a pedir la página al servidor cada tanto, mientras el estado real del pago sigue pendiente. */
export function AutoRefresh({ intervalMs = 6000, maxRefreshes = 30 }: { intervalMs?: number; maxRefreshes?: number }): null {
  const router = useRouter();

  useEffect(() => {
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      if (count > maxRefreshes) {
        clearInterval(timer);
        return;
      }
      router.refresh();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [router, intervalMs, maxRefreshes]);

  return null;
}
