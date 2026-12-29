export interface FeaturedBarbershopService {
  name: string;
  durationInMinutes: number;
  priceInArs: number;
}

export interface BarbershopAgendaSlot {
  startsAt: string;
  label: string;
  status: "available" | "occupied" | "closed";
  minAdvanceMinutes: number;
}

export interface BarbershopSiteProfile {
  tenantId: string;
  tenantSlug: string;
  name: string;
  tagline: string;
  description: string;
  mapsUrl: string | null;
  city: string;
  neighborhood: string;
  specialty: string;
  phone: string;
  whatsAppUrl: string;
  /** Alias, CVU y titular cargados en el panel. Null si falta alguno. */
  bankTransfer: { alias: string; cbu: string; holder: string } | null;
  businessHours: string;
  todayLabel: string;
  todaySlots: BarbershopAgendaSlot[];
  /** Turnos de hoy que todavía ocupan horario. La grilla los cruza con la duración del servicio elegido. */
  blockingAppointments: Array<{ startsAt: string; durationInMinutes: number }>;
  featuredServices: FeaturedBarbershopService[];
}