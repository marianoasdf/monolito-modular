import { Prisma, PrismaClient } from "@prisma/client";
import {
  BarbershopAgendaSlot,
  BarbershopSiteProfile,
  FeaturedBarbershopService,
} from "../../domain/entities/BarbershopSiteProfile";
import { BarbershopSiteProfileRepository } from "../../domain/repositories/BarbershopSiteProfileRepository";
import {
  applyDaySlotOccupancy,
  argentinaDateKey,
  blocksSlot,
  DepositStatus,
  isClosedByMinAdvance,
  minAdvanceMinutesForTime,
} from "../../domain/booking/depositRules";
import { releaseExpiredDayMercadoPagoHolds } from "../deposits/dayMercadoPagoHold";
import {
  ARGENTINA_OFFSET,
  ARGENTINA_TIME_ZONE,
  DEFAULT_MIN_ADVANCE_MINUTES,
  EXPRESS_MIN_ADVANCE_MINUTES,
  resolveExpressSlots,
  resolveWeeklySchedule,
} from "../settings/barbershopTenantSettings";

export function buildFeaturedServices(): FeaturedBarbershopService[] {
  return [
    { name: "corte", durationInMinutes: 60, priceInArs: 15000 },
    { name: "barba", durationInMinutes: 30, priceInArs: 10000 },
    { name: "combo", durationInMinutes: 90, priceInArs: 20000 },
  ];
}

/** El alta del día guarda el nombre del catálogo, igual que el alta del calendario. */
export function resolveFeaturedService(serviceName?: string, serviceCode?: string): FeaturedBarbershopService | null {
  const requested = serviceName || serviceCode;
  if (!requested) return null;
  return buildFeaturedServices().find((item) => item.name === requested) ?? null;
}

function formatSlot(date: Date): string {
  return new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: ARGENTINA_TIME_ZONE,
  }).format(date);
}

function getArgentinaDateParts(date: Date): { year: string; month: string; day: string } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: ARGENTINA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const parts = formatter.formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("Could not determine Argentina local date");
  }

  return { year, month, day };
}

function buildArgentinaDate(year: string, month: string, day: string, time: string): Date {
  return new Date(`${year}-${month}-${day}T${time}:00${ARGENTINA_OFFSET}`);
}

function buildWhatsAppUrl(phone: string): string {
  const phoneDigits = phone.replace(/\D/g, "");
  return `https://wa.me/${phoneDigits}`;
}

function buildTodayLabel(date: Date): string {
  const formatted = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: ARGENTINA_TIME_ZONE,
  }).format(date);

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function buildTodaySlots(params: {
  blocking: Array<{ startsAt: string; durationInMinutes: number }>;
  now: Date;
  configuredSlots: string[];
  expressBookingSlots: string[];
}): BarbershopAgendaSlot[] {
  const { blocking, expressBookingSlots, now, configuredSlots } = params;
  const { year, month, day } = getArgentinaDateParts(now);
  const shortestServiceMinutes = Math.min(...buildFeaturedServices().map((service) => service.durationInMinutes));

  const openOrClosed = configuredSlots.map((time) => {
    const slotDate = buildArgentinaDate(year, month, day, time);
    const minAdvanceMinutes = minAdvanceMinutesForTime(
      time,
      expressBookingSlots,
      DEFAULT_MIN_ADVANCE_MINUTES,
      EXPRESS_MIN_ADVANCE_MINUTES,
    );
    const isClosedByAdvanceWindow = isClosedByMinAdvance(slotDate, now, minAdvanceMinutes);

    return {
      startsAt: slotDate.toISOString(),
      label: formatSlot(slotDate),
      status: isClosedByAdvanceWindow ? ("closed" as const) : ("available" as const),
      minAdvanceMinutes,
    };
  });

  return applyDaySlotOccupancy(openOrClosed, blocking, shortestServiceMinutes);
}

interface BarbershopTenantSettingsRecord {
  phone: string | null;
  transferAlias: string | null;
  transferCbu: string | null;
  transferHolder: string | null;
  weeklySchedule: Prisma.JsonValue | null;
  expressSlots: Prisma.JsonValue | null;
  publicName: string | null;
  description: string | null;
  mapsUrl: string | null;
}

export class PrismaBarbershopSiteProfileRepository
  implements BarbershopSiteProfileRepository
{
  constructor(private readonly prismaClient: PrismaClient) {}

  async findByTenantSlug(tenantSlug: string): Promise<BarbershopSiteProfile | null> {
    const now = new Date();
    const { year, month, day } = getArgentinaDateParts(now);
    const dayStart = buildArgentinaDate(year, month, day, "00:00");
    const nextDayStart = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const tenantRef = await this.prismaClient.tenant.findUnique({
      where: { slug: tenantSlug },
      select: { id: true },
    });
    if (tenantRef) await releaseExpiredDayMercadoPagoHolds(tenantRef.id, now);

    const tenant = await this.prismaClient.tenant.findUnique({
      where: { slug: tenantSlug },
    });

    if (!tenant) {
      return null;
    }

    const settingsRows = await this.prismaClient.$queryRaw<BarbershopTenantSettingsRecord[]>`
      SELECT
        phone,
        "transferAlias" AS "transferAlias",
        "transferCbu" AS "transferCbu",
        "transferHolder" AS "transferHolder",
        "weeklySchedule" AS "weeklySchedule",
        "expressSlots" AS "expressSlots",
        "publicName" AS "publicName",
        description,
        "mapsUrl" AS "mapsUrl"
      FROM barbershop_tenant_settings
      WHERE "tenantId" = ${tenant.id}
      LIMIT 1
    `;
    const settings = settingsRows[0] ?? null;

    const phone = settings?.phone;
    if (!phone) {
      return null;
    }
    const weeklySchedule = resolveWeeklySchedule(settings?.weeklySchedule);
    const expressBookingSlots = resolveExpressSlots(settings?.expressSlots);
    const todayKey = argentinaDateKey(now);
    const weekday = new Date(`${todayKey}T12:00:00${ARGENTINA_OFFSET}`).getUTCDay();
    // Grilla del sitio clásico. MG pide sus horarios, con excepciones, a /api/barbershop/mg/availability.
    const configuredSlots = weeklySchedule[weekday] ?? [];
    const blockingRows = await this.prismaClient.barbershopAppointment.findMany({
      where: {
        tenantId: tenant.id,
        barberId: `${tenant.slug}-main-barber`,
        status: "SCHEDULED",
        startsAt: { gte: new Date(dayStart.getTime() - 240 * 60_000), lt: nextDayStart },
      },
      select: { startsAt: true, durationInMinutes: true, depositStatus: true, holdExpiresAt: true },
    });
    const blockingAppointments = blockingRows
      .filter((row) => blocksSlot(row.depositStatus as DepositStatus | null, row.holdExpiresAt, now))
      .map((row) => ({ startsAt: row.startsAt.toISOString(), durationInMinutes: row.durationInMinutes }));
    const publicName = settings?.publicName?.trim() || tenant.name;
    const description = settings?.description?.trim() || "";
    const mapsUrl = settings?.mapsUrl?.trim() || null;
    const todaySlots = buildTodaySlots({
      blocking: blockingAppointments,
      expressBookingSlots,
      now,
      configuredSlots,
    });

    return {
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      name: publicName,
      tagline: "Autoagenda rápida",
      description,
      mapsUrl,
      city: "Tu zona",
      neighborhood: "Atención por turnos",
      specialty: "cortes del día",
      phone,
      whatsAppUrl: buildWhatsAppUrl(phone),
      bankTransfer:
        settings?.transferAlias && settings.transferCbu && settings.transferHolder
          ? { alias: settings.transferAlias, cbu: settings.transferCbu, holder: settings.transferHolder }
          : null,
      businessHours: "Lun a Sáb · 10:00 a 20:00",
      todayLabel: buildTodayLabel(now),
      todaySlots,
      blockingAppointments,
      featuredServices: buildFeaturedServices(),
    };
  }
}