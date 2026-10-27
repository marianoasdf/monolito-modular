/**
 * Perfil público de cada rotisería que usa el sitio rediseñado. Es contenido de
 * presentación (marca, contacto, horarios), no configuración de negocio: por eso
 * vive en código junto a `publicTenantHosts.ts` y no en la base.
 *
 * Un tenant sin perfil acá sigue usando la carta clásica (`OrderExperience`).
 */

/** Franja horaria. `days` usa 0 = domingo … 6 = sábado. `close` puede ser pasada la medianoche. */
export interface OpeningRange {
  days: readonly number[];
  open: string;
  close: string;
}

export interface RotisserieSiteProfile {
  slug: string;
  /** Nombre completo para títulos y metadata. */
  name: string;
  /** Las dos líneas del isologo. */
  brand: { line1: string; line2: string };
  headline: string;
  subheadline: string;
  city: string;
  address: { label: string; mapsUrl: string };
  whatsapp: {
    /** Solo dígitos, con código de país. */
    phone: string;
    display: string;
    /** Mensaje con el que abre el chat desde el botón principal. */
    greeting: string;
  };
  instagram?: { handle: string; url: string };
  /** Link de invitación al grupo donde publican el menú. Se muestra solo si está cargado. */
  whatsappGroup?: { url: string; label: string };
  hours: { summary: string[]; ranges: OpeningRange[] };
  dailyMenu?: {
    /** Categoría de la carta que representa el menú del día. */
    categoryPattern: RegExp;
    blurb: string;
  };
}

const MONDAY_TO_SATURDAY = [1, 2, 3, 4, 5, 6] as const;

const PROFILES: Record<string, RotisserieSiteProfile> = {
  lafamilia: {
    slug: "lafamilia",
    name: "La Familia Rotisería y Viandas",
    brand: { line1: "La Familia", line2: "Rotisería y viandas" },
    headline: "Comida casera lista para disfrutar.",
    subheadline: "Almuerzos y cenas. Viandas y rotisería con delivery en Concordia.",
    city: "Concordia",
    address: {
      label: "Balcarce 107, Concordia, Entre Ríos",
      mapsUrl: "https://maps.google.com/?q=Balcarce+107,+Concordia,+Entre+R%C3%ADos",
    },
    whatsapp: {
      phone: "5493455086144",
      display: "+54 9 3455 08-6144",
      greeting: "Hola La Familia! Quiero hacer una consulta.",
    },
    instagram: {
      handle: "@lafamiliarotiseriayviandas",
      url: "https://www.instagram.com/lafamiliarotiseriayviandas/",
    },
    // El grupo sigue siendo el canal de ella para avisar el menú. El sitio no
    // invita a sumarse: los pedidos nuevos tienen que quedarse en la web.
    whatsappGroup: undefined,
    hours: {
      // Según el perfil de WhatsApp Business del negocio (oct 2026).
      summary: ["Lunes a sábado", "10:00 a 14:30 y 20:00 a 01:00"],
      ranges: [
        { days: MONDAY_TO_SATURDAY, open: "10:00", close: "14:30" },
        { days: MONDAY_TO_SATURDAY, open: "20:00", close: "01:00" },
      ],
    },
    dailyMenu: {
      categoryPattern: /men[uú]\s+del\s+d[ií]a/i,
      blurb: "Comida al plato, casera y hecha en el día.",
    },
  },
};

export function resolveRotisserieSiteProfile(slug: string | null | undefined): RotisserieSiteProfile | null {
  if (!slug) {
    return null;
  }

  return PROFILES[slug.trim().toLowerCase()] ?? null;
}

export function hasRotisserieSiteProfile(slug: string | null | undefined): boolean {
  return resolveRotisserieSiteProfile(slug) !== null;
}

export function buildWhatsAppUrl(phone: string, message?: string): string {
  const base = `https://wa.me/${phone}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
