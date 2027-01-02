/**
 * Perfiles del sitio rediseñado de barbería. Solo los slugs que figuran acá
 * usan el sitio nuevo; el resto (Rufian) sigue con el sitio clásico.
 */
export interface BarbershopServiceCopy {
  label: string;
  detail: string;
  order: number;
}

export interface BarbershopSiteProfile {
  slug: string;
  wordmark: string;
  instagram?: { handle: string; url: string };
  /** Textos de presentación por nombre de servicio; no cambian lo que se envía al servidor. */
  services: Record<string, BarbershopServiceCopy>;
}

const PROFILES: Record<string, BarbershopSiteProfile> = {
  mgbarber: {
    slug: "mgbarber",
    wordmark: "MG Barber",
    instagram: { handle: "@mariano.asdf", url: "https://instagram.com/mariano.asdf" },
    services: {
      corte: { label: "Corte", detail: "Solo cabello", order: 1 },
      combo: { label: "Corte + barba", detail: "Cabello y barba", order: 2 },
      barba: { label: "Barba", detail: "Solo barba", order: 3 },
    },
  },
};

export function resolveBarbershopSiteProfile(slug: string | null | undefined): BarbershopSiteProfile | null {
  if (!slug) return null;
  return PROFILES[slug] ?? null;
}

export function hasBarbershopSiteProfile(slug: string | null | undefined): boolean {
  return resolveBarbershopSiteProfile(slug) !== null;
}
