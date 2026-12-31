import { Prisma } from "@prisma/client";
import { prisma } from "../../../../core/shared/infra/prisma/prismaClient";
import {
  DEFAULT_DEPOSIT_TIMINGS,
  DepositMethod,
  DepositStatus,
  DepositTimings,
  argentinaDateKey,
  cashDepositAllowed,
  blocksSlot,
  canTransition,
  checkBookableDate,
  lastBookableDate,
  isClosedByMinAdvance,
  minAdvanceMinutesForTime,
  computeDeposit,
  computeInitialHoldExpiry,
  initialDepositStatus,
  depositAdminChoices,
  mercadopagoAmountMatches,
  slotsOverlap,
} from "../../domain/booking/depositRules";
import { normalizeBarbershopPhoneNumber } from "../../domain/value-objects/normalizeBarbershopPhoneNumber";
import { formatAppointmentDateTime } from "../../../../core/notifications/infra/WebhookNotificationSender";
import { buildFeaturedServices } from "../content/PrismaBarbershopSiteProfileRepository";
import { notifyDayMercadoPagoAccredited, releaseExpiredDayMercadoPagoHolds } from "./dayMercadoPagoHold";
import { saveWhatsappDelivery } from "./whatsappDelivery";
import { loadScheduleExceptions, openDateKeys, resolveDayTimes } from "./scheduleExceptions";
import { readMgCalendarEnabled } from "./mgCalendarFlag";
import {
  TEMPLATE_DEPOSIT_CASH,
  TEMPLATE_DEPOSIT_CONFIRMED,
  TEMPLATE_DEPOSIT_PENDING,
  TEMPLATE_DEPOSIT_TRANSFER,
  TEMPLATE_LANGUAGE_TRANSFER_BOOKING,
  TEMPLATE_TRANSFER_BOOKING,
  depositTemplatesEnabled,
  formatDepositAmount,
  planConfirmedDepositTemplate,
  planCreateWhatsapp,
} from "./depositWhatsappTemplates";
import {
  ARGENTINA_OFFSET,
  resolveExpressSlots,
  resolveMinAdvanceMinutes,
  resolveWeeklySchedule,
} from "../settings/barbershopTenantSettings";

type Tx = Prisma.TransactionClient;

export class DepositServiceError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly httpStatus = 400,
  ) {
    super(message);
  }
}

export interface DepositConfig {
  timings: DepositTimings;
  bookingLimitDate: string | null;
  transfer: { alias: string; cbu: string; holder: string } | null;
  /** Mismo teléfono que el botón de WhatsApp del sitio (`barbershop_tenant_settings.phone`). */
  publicPhone: string | null;
  weeklySchedule: Record<number, string[]>;
  expressSlots: string[];
  skipMinAdvance: boolean;
}

export function barberIdForSlug(tenantSlug: string): string {
  return `${tenantSlug}-main-barber`;
}

export async function loadDepositConfig(tenantId: string): Promise<DepositConfig> {
  const settings = await prisma.barbershopTenantSettings.findUnique({ where: { tenantId } });
  const transfer =
    settings?.transferAlias && settings.transferCbu && settings.transferHolder
      ? { alias: settings.transferAlias, cbu: settings.transferCbu, holder: settings.transferHolder }
      : null;
  return {
    timings: settings ? { mpHoldMinutes: settings.mpHoldMinutes } : DEFAULT_DEPOSIT_TIMINGS,
    bookingLimitDate: settings?.bookingLimitDate ?? null,
    transfer,
    publicPhone: settings?.phone?.trim() || null,
    weeklySchedule: resolveWeeklySchedule(settings?.weeklySchedule),
    expressSlots: resolveExpressSlots(settings?.expressSlots),
    skipMinAdvance: settings?.skipMinAdvance === true,
  };
}

export interface CalendarInfo {
  today: string;
  lastDate: string;
  openDates: string[];
  depositDates: string[];
}

export async function getCalendarInfo(tenantId: string, now: Date = new Date()): Promise<CalendarInfo> {
  const today = argentinaDateKey(now);
  const calendarEnabled = await readMgCalendarEnabled(tenantId);
  const config = await loadDepositConfig(tenantId);
  const bookingLimitDate = calendarEnabled ? config.bookingLimitDate : null;
  const lastDate = lastBookableDate(today, bookingLimitDate);
  const exceptions = lastDate < today ? new Map<string, string[]>() : await loadScheduleExceptions(tenantId, today, lastDate);
  const openDates = openDateKeys({
    today,
    bookingLimitDate,
    weeklySchedule: config.weeklySchedule,
    exceptions,
  });
  const open = new Set(openDates);
  const depositDates = calendarEnabled
    ? await prisma.barbershopDepositDate.findMany({
        where: { tenantId, date: { gte: today } },
        select: { date: true },
        orderBy: { date: "asc" },
      })
    : [];
  return {
    today,
    lastDate: lastDate < today ? today : lastDate,
    openDates,
    depositDates: depositDates.map((item) => item.date).filter((date) => open.has(date)),
  };
}

function isTooSoonToBook(
  startsAt: Date,
  timeLabel: string,
  now: Date,
  expressSlots: readonly string[],
  skipMinAdvance: boolean,
): boolean {
  const advance = resolveMinAdvanceMinutes(skipMinAdvance);
  const minAdvanceMinutes = minAdvanceMinutesForTime(
    timeLabel,
    expressSlots,
    advance.defaultMinutes,
    advance.expressMinutes,
  );
  return isClosedByMinAdvance(startsAt, now, minAdvanceMinutes);
}

async function recordEvent(
  tx: Tx,
  input: {
    tenantId: string;
    appointmentId: string;
    fromStatus: string | null;
    toStatus: string;
    actor: string;
    detail?: string;
  },
): Promise<void> {
  await tx.barbershopAppointmentEvent.create({ data: input });
}

function toDepositStatus(value: string | null): DepositStatus | null {
  return value as DepositStatus | null;
}

/** El índice parcial `barbershop_appointments_active_slot_key` choca cuando otro turno SCHEDULED ya tiene ese inicio. */
function isScheduledSlotConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") return false;
  const blob = `${error.message} ${JSON.stringify(error.meta ?? {})}`;
  return /startsAt|active_slot|barberId/i.test(blob);
}

function rethrowAsSlotTaken(error: unknown): never {
  if (error instanceof DepositServiceError) throw error;
  if (isScheduledSlotConflict(error)) {
    throw new DepositServiceError("Ese horario ya no está disponible", "slot_taken", 409);
  }
  throw error;
}

function argentinaTimeLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(date);
}

/** Turnos de un día (hora Argentina) que hoy bloquean horario. */
async function loadBlockingAppointments(tx: Tx, tenantId: string, barberId: string, dateKey: string, now: Date) {
  const dayStart = new Date(`${dateKey}T00:00:00${ARGENTINA_OFFSET}`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 3_600_000);
  // Incluye turnos que empezaron el día anterior y terminan hoy (hasta 240 min).
  const rows = await tx.barbershopAppointment.findMany({
    where: {
      tenantId,
      barberId,
      status: "SCHEDULED",
      startsAt: { gte: new Date(dayStart.getTime() - 240 * 60_000), lt: dayEnd },
    },
    select: { id: true, startsAt: true, durationInMinutes: true, depositStatus: true, holdExpiresAt: true },
  });
  return rows.filter((row) => blocksSlot(toDepositStatus(row.depositStatus), row.holdExpiresAt, now));
}

export interface AvailabilitySlot {
  startsAt: string;
  label: string;
  status: "available" | "occupied" | "closed";
  minAdvanceMinutes: number;
}

export interface DayAvailability {
  date: string;
  requiresDeposit: boolean;
  transferAvailable: boolean;
  slots: AvailabilitySlot[];
}

/** Con el calendario apagado ninguna fecha pide seña, aunque esté cargada en el panel. */
async function requiresDepositOn(tenantId: string, date: string, calendarEnabled: boolean): Promise<boolean> {
  if (!calendarEnabled) return false;
  const depositDate = await prisma.barbershopDepositDate.findUnique({
    where: { tenantId_date: { tenantId, date } },
  });
  return depositDate !== null;
}

export async function getDayAvailability(input: {
  tenantId: string;
  tenantSlug: string;
  dateKey: string;
  serviceName: string;
  now?: Date;
}): Promise<DayAvailability> {
  const now = input.now ?? new Date();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dateKey)) throw new DepositServiceError("Fecha inválida", "invalid_date");
  const service = buildFeaturedServices().find((item) => item.name === input.serviceName);
  if (!service) throw new DepositServiceError("Servicio inválido", "invalid_service");

  await expireStaleHolds(input.tenantId, now);
  const calendarEnabled = await readMgCalendarEnabled(input.tenantId);
  if (!calendarEnabled && input.dateKey !== argentinaDateKey(now)) {
    throw new DepositServiceError("Con el calendario apagado solo se reserva el día de hoy", "today_only", 409);
  }
  const config = await loadDepositConfig(input.tenantId);
  const requiresDeposit = await requiresDepositOn(input.tenantId, input.dateKey, calendarEnabled);
  const blocking = await prisma.$transaction((tx) =>
    loadBlockingAppointments(tx, input.tenantId, barberIdForSlug(input.tenantSlug), input.dateKey, now),
  );

  const times = await resolveDayTimes(input.tenantId, input.dateKey, config.weeklySchedule);
  const bookingLimitDate = calendarEnabled ? config.bookingLimitDate : null;
  const slots = times.map((time): AvailabilitySlot => {
    const startsAt = new Date(`${input.dateKey}T${time}:00${ARGENTINA_OFFSET}`);
    const bookable = checkBookableDate(startsAt, now, bookingLimitDate);
    const advance = resolveMinAdvanceMinutes(config.skipMinAdvance);
    const minAdvanceMinutes = minAdvanceMinutesForTime(
      time,
      config.expressSlots,
      advance.defaultMinutes,
      advance.expressMinutes,
    );
    const tooSoon = isClosedByMinAdvance(startsAt, now, minAdvanceMinutes);
    const taken = blocking.some((row) =>
      slotsOverlap(startsAt, service.durationInMinutes, row.startsAt, row.durationInMinutes),
    );
    return {
      startsAt: startsAt.toISOString(),
      label: time,
      status: !bookable.ok || tooSoon ? "closed" : taken ? "occupied" : "available",
      minAdvanceMinutes,
    };
  });

  return {
    date: input.dateKey,
    requiresDeposit,
    transferAvailable: config.transfer !== null,
    slots,
  };
}

export interface CreateBookingInput {
  tenantId: string;
  tenantSlug: string;
  customerFullName: string;
  customerPhoneNumber: string;
  serviceName: string;
  startsAt: Date;
  /** Medio de pago: en fechas con seña, el medio de la seña; si no, efectivo, Mercado Pago o transferencia del total. */
  method: DepositMethod;
  notes?: string;
  now?: Date;
}

export interface BookingResult {
  appointmentId: string;
  depositRequired: boolean;
  totalInArs: number;
  depositAmountInArs: number | null;
  remainderInArs: number | null;
  depositStatus: DepositStatus | null;
  holdExpiresAt: string | null;
  method: DepositMethod;
  /** True solo si salió el WhatsApp del cliente. */
  whatsappNotified: boolean;
  businessWhatsappSent: boolean | null;
  clientWhatsappSent: boolean | null;
}

export async function createBooking(input: CreateBookingInput): Promise<BookingResult> {
  const now = input.now ?? new Date();
  const service = buildFeaturedServices().find((item) => item.name === input.serviceName);
  if (!service) throw new DepositServiceError("Servicio inválido", "invalid_service");
  const phone = normalizeBarbershopPhoneNumber(input.customerPhoneNumber);
  if (!phone) throw new DepositServiceError("Celular inválido", "invalid_phone");
  const fullName = input.customerFullName.trim();
  if (!fullName || fullName.length > 120) throw new DepositServiceError("Nombre inválido", "invalid_name");

  await expireStaleHolds(input.tenantId, now);
  const calendarEnabled = await readMgCalendarEnabled(input.tenantId);
  const config = await loadDepositConfig(input.tenantId);
  const dateKey = argentinaDateKey(input.startsAt);
  if (!calendarEnabled && dateKey !== argentinaDateKey(now)) {
    throw new DepositServiceError("Con el calendario apagado solo se reserva el día de hoy", "today_only", 409);
  }

  const bookable = checkBookableDate(input.startsAt, now, calendarEnabled ? config.bookingLimitDate : null);
  if (!bookable.ok) {
    throw new DepositServiceError(
      bookable.reason === "past" ? "Ese horario ya pasó" : "Esa fecha está fuera del rango de reserva",
      bookable.reason,
    );
  }

  const timeLabel = argentinaTimeLabel(input.startsAt);
  if (!(await resolveDayTimes(input.tenantId, dateKey, config.weeklySchedule)).includes(timeLabel)) {
    throw new DepositServiceError("Ese horario no está en la agenda", "not_in_schedule");
  }
  if (isTooSoonToBook(input.startsAt, timeLabel, now, config.expressSlots, config.skipMinAdvance)) {
    throw new DepositServiceError("Ese horario ya no está disponible", "too_soon", 409);
  }

  const depositRequired = await requiresDepositOn(input.tenantId, dateKey, calendarEnabled);

  if (depositRequired && input.method === "cash" && !cashDepositAllowed(input.startsAt, now)) {
    throw new DepositServiceError(
      "Para un turno de hoy la seña no se paga en efectivo. Elegí transferencia o Mercado Pago.",
      "cash_deposit_same_day",
      409,
    );
  }

  if (input.method === "transfer" && !config.transfer) {
    throw new DepositServiceError(
      "La transferencia no está disponible todavía. Elegí otro medio o escribime por WhatsApp.",
      "transfer_not_configured",
      409,
    );
  }

  const { depositInArs, remainderInArs } = computeDeposit(service.priceInArs);
  const barberId = barberIdForSlug(input.tenantSlug);
  const appointmentId = crypto.randomUUID();
  const status = depositRequired ? initialDepositStatus(input.method) : null;
  const holdExpiresAt = input.method === "mercadopago" ? computeInitialHoldExpiry(now, config.timings) : null;

  try {
    await prisma.$transaction(async (tx) => {
      // Serializa reservas del mismo barbero: evita dobles reservas simultáneas.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${input.tenantId}:${barberId}`}))`;

      const blocking = await loadBlockingAppointments(tx, input.tenantId, barberId, dateKey, now);
      if (blocking.some((row) => slotsOverlap(input.startsAt, service.durationInMinutes, row.startsAt, row.durationInMinutes))) {
        throw new DepositServiceError("Ese horario ya no está disponible", "slot_taken", 409);
      }

      // El mismo teléfono puede cubrir otro turno con otro nombre. Se reutiliza
      // el cliente solo si coinciden teléfono y nombre, para no renombrar turnos viejos.
      let customer = await tx.barbershopCustomer.findFirst({
        where: { tenantId: input.tenantId, phoneNumber: phone, fullName },
      });
      if (!customer) {
        customer = await tx.barbershopCustomer.create({
          data: { id: crypto.randomUUID(), tenantId: input.tenantId, fullName, phoneNumber: phone },
        });
      }

      // Los turnos vencidos o cancelados se conservan (índice único parcial solo sobre SCHEDULED).

      await tx.barbershopAppointment.create({
        data: {
          id: appointmentId,
          tenantId: input.tenantId,
          customerId: customer.id,
          barberId,
          serviceCode: service.name,
          startsAt: input.startsAt,
          durationInMinutes: service.durationInMinutes,
          status: "SCHEDULED",
          notes: input.notes?.slice(0, 300),
          paymentMethod: input.method,
          paymentStatus: depositRequired || input.method === "mercadopago" ? "pending" : "not_required",
          totalInArs: service.priceInArs,
          depositRequired,
          depositAmountInArs: depositRequired ? depositInArs : null,
          depositMethod: depositRequired ? input.method : null,
          depositStatus: status,
          holdExpiresAt,
        },
      });

      await recordEvent(tx, {
        tenantId: input.tenantId,
        appointmentId,
        fromStatus: null,
        toStatus: status ?? "booked",
        actor: "customer",
        detail: depositRequired ? `Reserva con seña ${depositInArs} ARS por ${input.method}` : `Reserva ${input.method}`,
      });
    });
  } catch (error) {
    rethrowAsSlotTaken(error);
  }

  const whatsapp = await deliverCreateWhatsapp({
    tenantId: input.tenantId,
    customerName: fullName,
    customerPhone: phone,
    serviceName: service.name,
    startsAt: input.startsAt,
    notes: input.notes,
    method: input.method,
    depositRequired,
    depositAmountInArs: depositRequired ? depositInArs : null,
    totalInArs: service.priceInArs,
    transfer: config.transfer,
    publicPhone: config.publicPhone,
  });
  await saveWhatsappDelivery(input.tenantId, appointmentId, {
    businessWhatsappSent: whatsapp.businessSent,
    clientWhatsappSent: whatsapp.clientSent,
  });

  return {
    appointmentId,
    depositRequired,
    totalInArs: service.priceInArs,
    depositAmountInArs: depositRequired ? depositInArs : null,
    remainderInArs: depositRequired ? remainderInArs : null,
    depositStatus: status,
    holdExpiresAt: holdExpiresAt?.toISOString() ?? null,
    method: input.method,
    whatsappNotified: whatsapp.clientSent === true,
    businessWhatsappSent: whatsapp.businessSent,
    clientWhatsappSent: whatsapp.clientSent,
  };
}

/**
 * Plantillas clásicas: `barbershop_appointment_v2` al local y `barbershop_confirmation_v2` al cliente.
 * `business` avisa solo al local; `client` manda solo la confirmación; `both` hace las dos.
 * Las plantillas nuevas de seña no pasan por acá. Un fallo no deshace el turno.
 */
async function notifyClassicBooking(input: {
  tenantId: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  startsAt: Date;
  notes?: string;
  paymentMethod: "Efectivo" | "MercadoPago" | "Transferencia";
  notify: "business" | "client" | "both";
}): Promise<{ businessSent: boolean; clientSent: boolean }> {
  try {
    const { buildBarbershopNotificationSender } = await import(
      "../container/buildCreateBarbershopAppointmentController"
    );
    const sender = await buildBarbershopNotificationSender(input.tenantId);
    if (!sender?.isConfigured) return { businessSent: false, clientSent: false };
    return await sender.send({
      tenantId: input.tenantId,
      recipient: input.customerPhone,
      subject: "Nueva reserva",
      body: `Nueva reserva de ${input.customerName} para ${input.serviceName} el ${input.startsAt.toISOString()}`,
      metadata: {
        customerName: input.customerName,
        customerPhoneNumber: input.customerPhone,
        serviceName: input.serviceName,
        startsAtIso: input.startsAt.toISOString(),
        notes: input.notes,
        paymentMethod: input.paymentMethod,
        notify: input.notify,
      },
    });
  } catch (error) {
    console.error("Failed to send appointment notification", error);
    return { businessSent: false, clientSent: false };
  }
}

async function loadWhatsappSender(tenantId: string) {
  const { buildBarbershopNotificationSender } = await import("../container/buildCreateBarbershopAppointmentController");
  return buildBarbershopNotificationSender(tenantId);
}

function appointmentWhen(startsAt: Date): string {
  return formatAppointmentDateTime(startsAt.toISOString()) ?? "Fecha no disponible";
}

/** Aviso al crear la reserva. Un fallo no cambia el turno ni la seña. */
async function deliverCreateWhatsapp(input: {
  tenantId: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  startsAt: Date;
  notes?: string;
  method: "cash" | "mercadopago" | "transfer";
  depositRequired: boolean;
  depositAmountInArs: number | null;
  totalInArs: number;
  transfer: { alias: string; holder: string } | null;
  publicPhone: string | null;
}): Promise<{ businessSent: boolean | null; clientSent: boolean | null }> {
  const plan = planCreateWhatsapp({
    templatesEnabled: depositTemplatesEnabled(),
    depositRequired: input.depositRequired,
    method: input.method,
  });
  const paymentLabel = input.method === "mercadopago" ? "MercadoPago" : input.method === "transfer" ? "Transferencia" : "Efectivo";
  if (plan.business === "none" && plan.client === "none") {
    return { businessSent: null, clientSent: null };
  }
  if (plan.business === "classic" && plan.client === "classic") {
    const sent = await notifyClassicBooking({
      tenantId: input.tenantId,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      serviceName: input.serviceName,
      startsAt: input.startsAt,
      notes: input.notes,
      paymentMethod: paymentLabel,
      notify: "both",
    });
    return { businessSent: sent.businessSent, clientSent: sent.clientSent };
  }
  if (plan.business === "classic" && plan.client === "none") {
    const sent = await notifyClassicBooking({
      tenantId: input.tenantId,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      serviceName: input.serviceName,
      startsAt: input.startsAt,
      notes: input.notes,
      paymentMethod: paymentLabel,
      notify: "business",
    });
    return { businessSent: sent.businessSent, clientSent: null };
  }

  const sender = await loadWhatsappSender(input.tenantId);
  if (!sender?.isConfigured) return { businessSent: false, clientSent: false };
  const when = appointmentWhen(input.startsAt);
  let businessSent = false;
  try {
    if (plan.business === "pending") {
      await sender.sendApprovedTemplate(sender.businessRecipient, TEMPLATE_DEPOSIT_PENDING, [
        input.customerName,
        input.serviceName,
        when,
        input.customerPhone,
        paymentLabel,
        input.depositAmountInArs === null ? "" : formatDepositAmount(input.depositAmountInArs),
      ]);
      businessSent = true;
    } else {
      const sent = await notifyClassicBooking({
        tenantId: input.tenantId,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        serviceName: input.serviceName,
        startsAt: input.startsAt,
        notes: input.notes,
        paymentMethod: paymentLabel,
        notify: "business",
      });
      businessSent = sent.businessSent;
    }
  } catch (error) {
    console.error("WhatsApp al negocio falló", error);
  }

  try {
    if (plan.client === "deposit_transfer" && input.transfer && input.depositAmountInArs !== null && input.publicPhone) {
      await sender.sendApprovedTemplate(input.customerPhone, TEMPLATE_DEPOSIT_TRANSFER, [
        input.customerName,
        input.serviceName,
        when,
        input.transfer.alias,
        input.transfer.holder,
        formatDepositAmount(input.depositAmountInArs),
        input.publicPhone,
      ]);
    } else if (plan.client === "deposit_cash" && input.depositAmountInArs !== null && input.publicPhone) {
      await sender.sendApprovedTemplate(input.customerPhone, TEMPLATE_DEPOSIT_CASH, [
        input.customerName,
        input.serviceName,
        when,
        formatDepositAmount(input.depositAmountInArs),
        input.publicPhone,
      ]);
    } else if (plan.client === "transfer_booking" && input.transfer) {
      await sender.sendApprovedTemplate(
        input.customerPhone,
        TEMPLATE_TRANSFER_BOOKING,
        [
          input.customerName,
          input.serviceName,
          when,
          formatDepositAmount(input.totalInArs),
          input.transfer.alias,
          input.transfer.holder,
        ],
        TEMPLATE_LANGUAGE_TRANSFER_BOOKING,
      );
    } else {
      return { businessSent, clientSent: null };
    }
    return { businessSent, clientSent: true };
  } catch (error) {
    console.error("WhatsApp al cliente falló", error);
    return { businessSent, clientSent: false };
  }
}

async function notifyDepositConfirmed(input: {
  tenantId: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  startsAt: Date;
  notes?: string;
  paymentMethod: "Efectivo" | "MercadoPago" | "Transferencia";
}): Promise<boolean> {
  if (planConfirmedDepositTemplate(depositTemplatesEnabled()) === "classic") {
    return (await notifyClassicBooking({ ...input, notify: "client" })).clientSent;
  }
  const sender = await loadWhatsappSender(input.tenantId);
  if (!sender?.isConfigured) return false;
  try {
    await sender.sendApprovedTemplate(input.customerPhone, TEMPLATE_DEPOSIT_CONFIRMED, [
      input.customerName,
      input.serviceName,
      appointmentWhen(input.startsAt),
    ]);
    return true;
  } catch (error) {
    console.error("WhatsApp de seña confirmada falló", error);
    return false;
  }
}

async function notifyMercadoPagoDepositConfirmed(tenantId: string, appointmentId: string): Promise<void> {
  try {
    const appointment = await prisma.barbershopAppointment.findFirst({
      where: { id: appointmentId, tenantId },
      include: { customer: true },
    });
    if (!appointment?.depositRequired) return;
    const sent = await notifyDepositConfirmed({
      tenantId,
      customerName: appointment.customer.fullName,
      customerPhone: appointment.customer.phoneNumber,
      serviceName: appointment.serviceCode,
      startsAt: appointment.startsAt,
      notes: appointment.notes ?? undefined,
      paymentMethod: "MercadoPago",
    });
    await saveWhatsappDelivery(tenantId, appointmentId, { clientWhatsappSent: sent });
    if (!sent) {
      await prisma.$transaction((tx) =>
        recordEvent(tx, {
          tenantId,
          appointmentId,
          fromStatus: "confirmed",
          toStatus: "confirmed",
          actor: "mercadopago",
          detail: "No se pudo enviar la confirmación por WhatsApp al cliente",
        }),
      );
    }
  } catch (error) {
    console.error("WhatsApp de Mercado Pago falló", error);
  }
}

/**
 * Mueve un turno con seña ya confirmada y marca la única reprogramación.
 * No reintegra, no crea otro turno y no vuelve a estar disponible si `rescheduledOnce` ya es true.
 */
export async function rescheduleDeposit(input: {
  tenantId: string;
  appointmentId: string;
  startsAt: Date;
  actor: string;
  allowExtra?: boolean;
  now?: Date;
}): Promise<{ startsAt: string }> {
  const now = input.now ?? new Date();
  await expireStaleHolds(input.tenantId, now);
  const config = await loadDepositConfig(input.tenantId);

  const current = await prisma.barbershopAppointment.findFirst({
    where: { id: input.appointmentId, tenantId: input.tenantId, depositRequired: true },
  });
  if (!current) throw new DepositServiceError("Turno no encontrado", "not_found", 404);
  if (current.status !== "SCHEDULED" || current.depositStatus !== "confirmed") {
    throw new DepositServiceError("Solo se reprograma una seña ya confirmada", "invalid_state", 409);
  }
  if (current.rescheduledOnce && !input.allowExtra) {
    throw new DepositServiceError(
      "Esta reserva ya usó la única reprogramación. No se puede volver a conservar la seña.",
      "reschedule_already_used",
      409,
    );
  }

  const choices = depositAdminChoices(current.startsAt, now, current.rescheduledOnce);
  if (!choices.canRescheduleKeepingDeposit) {
    throw new DepositServiceError(
      "El horario ya pasó. La falta se registra aparte; esa reprogramación crea el turno nuevo.",
      "use_absence_reschedule",
      409,
    );
  }

  const bookable = checkBookableDate(input.startsAt, now, config.bookingLimitDate);
  if (!bookable.ok) {
    throw new DepositServiceError(
      bookable.reason === "past" ? "Ese horario ya pasó" : "Esa fecha está fuera del rango de reserva",
      bookable.reason,
    );
  }
  if (input.startsAt.getTime() === current.startsAt.getTime()) {
    throw new DepositServiceError("Elegí un horario distinto", "same_slot");
  }

  const dateKey = argentinaDateKey(input.startsAt);
  const timeLabel = argentinaTimeLabel(input.startsAt);
  if (!(await resolveDayTimes(input.tenantId, dateKey, config.weeklySchedule)).includes(timeLabel)) {
    throw new DepositServiceError("Ese horario no está en la agenda", "not_in_schedule");
  }

  const previousLabel = `${argentinaDateKey(current.startsAt)} ${argentinaTimeLabel(current.startsAt)}`;
  const nextLabel = `${dateKey} ${timeLabel}`;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${input.tenantId}:${current.barberId}`}))`;
      const blocking = await loadBlockingAppointments(tx, input.tenantId, current.barberId, dateKey, now);
      if (
        blocking.some(
          (row) => row.id !== current.id && slotsOverlap(input.startsAt, current.durationInMinutes, row.startsAt, row.durationInMinutes),
        )
      ) {
        throw new DepositServiceError("Ese horario ya no está disponible", "slot_taken", 409);
      }

      const moved = await tx.barbershopAppointment.updateMany({
        where: {
          id: current.id,
          tenantId: input.tenantId,
          status: "SCHEDULED",
          depositStatus: "confirmed",
          ...(input.allowExtra ? {} : { rescheduledOnce: false }),
        },
        data: { startsAt: input.startsAt, rescheduledOnce: true },
      });
      if (moved.count === 0) {
        throw new DepositServiceError(
          "Esta reserva ya usó la única reprogramación. No se puede volver a conservar la seña.",
          "reschedule_already_used",
          409,
        );
      }

      await recordEvent(tx, {
        tenantId: input.tenantId,
        appointmentId: current.id,
        fromStatus: "confirmed",
        toStatus: "confirmed",
        actor: input.actor,
        detail: input.allowExtra
          ? `Reprogramación especial del admin conservando la seña. Horario anterior: ${previousLabel}. Nuevo: ${nextLabel}.`
          : `Reprogramación única conservando la seña. Horario anterior: ${previousLabel}. Nuevo: ${nextLabel}.`,
      });
    });
  } catch (error) {
    rethrowAsSlotTaken(error);
  }

  return { startsAt: input.startsAt.toISOString() };
}

/**
 * El cliente avisó que no viene y todavía no eligió horario.
 * Libera el lugar, conserva la seña y deja la ficha en reprogramación pendiente.
 */
export async function holdDepositForReschedule(input: {
  tenantId: string;
  appointmentId: string;
  actor: string;
  now?: Date;
}): Promise<void> {
  const now = input.now ?? new Date();
  await expireStaleHolds(input.tenantId, now);
  const current = await prisma.barbershopAppointment.findFirst({
    where: { id: input.appointmentId, tenantId: input.tenantId, depositRequired: true },
  });
  if (!current) throw new DepositServiceError("Turno no encontrado", "not_found", 404);
  if (current.status !== "SCHEDULED" || current.depositStatus !== "confirmed") {
    throw new DepositServiceError("Solo se libera un turno con seña confirmada", "invalid_state", 409);
  }
  if (current.startsAt.getTime() < now.getTime()) {
    throw new DepositServiceError(
      "El horario ya pasó. La reprogramación de la falta está en «Horario ya pasado».",
      "use_absence_reschedule",
      409,
    );
  }

  await prisma.$transaction(async (tx) => {
    const held = await tx.barbershopAppointment.updateMany({
      where: {
        id: current.id,
        tenantId: input.tenantId,
        status: "SCHEDULED",
        depositStatus: "confirmed",
      },
      data: { status: "CANCELLED", depositStatus: "pending_reschedule" },
    });
    if (held.count === 0) {
      throw new DepositServiceError("Ese turno ya cambió de estado", "invalid_state", 409);
    }

    await recordEvent(tx, {
      tenantId: input.tenantId,
      appointmentId: current.id,
      fromStatus: "confirmed",
      toStatus: "pending_reschedule",
      actor: input.actor,
      detail: "El cliente avisó que no viene. El horario quedó libre y la seña espera la reprogramación.",
    });
  });
}

/** Pasa la seña de una reprogramación pendiente al horario nuevo, en el mismo turno. */
export async function rescheduleHeldDeposit(input: {
  tenantId: string;
  appointmentId: string;
  startsAt: Date;
  actor: string;
  allowExtra?: boolean;
  now?: Date;
}): Promise<{ startsAt: string }> {
  const now = input.now ?? new Date();
  await expireStaleHolds(input.tenantId, now);
  const config = await loadDepositConfig(input.tenantId);

  const current = await prisma.barbershopAppointment.findFirst({
    where: { id: input.appointmentId, tenantId: input.tenantId, depositRequired: true },
  });
  if (!current) throw new DepositServiceError("Turno no encontrado", "not_found", 404);
  if (current.status !== "CANCELLED" || current.depositStatus !== "pending_reschedule") {
    throw new DepositServiceError("Esa seña no está esperando reprogramación", "invalid_state", 409);
  }
  if (current.rescheduledOnce && !input.allowExtra) {
    throw new DepositServiceError(
      "Esta reserva ya usó la única reprogramación. No se puede volver a conservar la seña.",
      "reschedule_already_used",
      409,
    );
  }

  const choices = depositAdminChoices(current.startsAt, now, current.rescheduledOnce);
  if (!choices.rescheduleWindowOpen && !input.allowExtra) {
    throw new DepositServiceError(
      "Pasaron los 6 días desde el turno. Si no pidió la reprogramación, la seña se pierde.",
      "reschedule_window_closed",
      409,
    );
  }

  const bookable = checkBookableDate(input.startsAt, now, config.bookingLimitDate);
  if (!bookable.ok) {
    throw new DepositServiceError(
      bookable.reason === "past" ? "Ese horario ya pasó" : "Esa fecha está fuera del rango de reserva",
      bookable.reason,
    );
  }

  const dateKey = argentinaDateKey(input.startsAt);
  const timeLabel = argentinaTimeLabel(input.startsAt);
  if (!(await resolveDayTimes(input.tenantId, dateKey, config.weeklySchedule)).includes(timeLabel)) {
    throw new DepositServiceError("Ese horario no está en la agenda", "not_in_schedule");
  }

  const previousLabel = `${argentinaDateKey(current.startsAt)} ${argentinaTimeLabel(current.startsAt)}`;
  const nextLabel = `${dateKey} ${timeLabel}`;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${input.tenantId}:${current.barberId}`}))`;
      const blocking = await loadBlockingAppointments(tx, input.tenantId, current.barberId, dateKey, now);
      if (
        blocking.some((row) => slotsOverlap(input.startsAt, current.durationInMinutes, row.startsAt, row.durationInMinutes))
      ) {
        throw new DepositServiceError("Ese horario ya no está disponible", "slot_taken", 409);
      }

      const moved = await tx.barbershopAppointment.updateMany({
        where: {
          id: current.id,
          tenantId: input.tenantId,
          status: "CANCELLED",
          depositStatus: "pending_reschedule",
          ...(input.allowExtra ? {} : { rescheduledOnce: false }),
        },
        data: { startsAt: input.startsAt, status: "SCHEDULED", depositStatus: "confirmed", rescheduledOnce: true },
      });
      if (moved.count === 0) {
        throw new DepositServiceError(
          "Esta reserva ya usó la única reprogramación. No se puede volver a conservar la seña.",
          "reschedule_already_used",
          409,
        );
      }

      await recordEvent(tx, {
        tenantId: input.tenantId,
        appointmentId: current.id,
        fromStatus: "pending_reschedule",
        toStatus: "confirmed",
        actor: input.actor,
        detail: input.allowExtra
          ? `Reprogramación especial del admin conservando la seña. Horario anterior: ${previousLabel}. Nuevo: ${nextLabel}.`
          : `Reprogramación única conservando la seña. Horario anterior: ${previousLabel}. Nuevo: ${nextLabel}.`,
      });
    });
  } catch (error) {
    rethrowAsSlotTaken(error);
  }

  return { startsAt: input.startsAt.toISOString() };
}

/**
 * Falta: dentro de 6 días desde el turno, el admin puede pasar la seña ya cobrada a un turno nuevo.
 * El turno original queda cerrado y no se puede volver a usar esa seña en otra reserva.
 */
export async function rescheduleAfterAbsence(input: {
  tenantId: string;
  appointmentId: string;
  startsAt: Date;
  actor: string;
  allowExtra?: boolean;
  now?: Date;
}): Promise<{ appointmentId: string; startsAt: string }> {
  const now = input.now ?? new Date();
  await expireStaleHolds(input.tenantId, now);
  const config = await loadDepositConfig(input.tenantId);
  const current = await prisma.barbershopAppointment.findFirst({
    where: { id: input.appointmentId, tenantId: input.tenantId, depositRequired: true },
  });
  if (!current) throw new DepositServiceError("Turno no encontrado", "not_found", 404);
  if (current.rescheduledOnce && !input.allowExtra) {
    throw new DepositServiceError(
      "Esta reserva ya usó la única reprogramación. No se puede volver a conservar la seña.",
      "reschedule_already_used",
      409,
    );
  }
  if (current.status !== "SCHEDULED" || current.depositStatus !== "confirmed") {
    throw new DepositServiceError("Solo se puede reprogramar una falta sobre una seña confirmada", "invalid_state", 409);
  }
  const choices = depositAdminChoices(current.startsAt, now, current.rescheduledOnce);
  if (!choices.appointmentPassed) {
    throw new DepositServiceError(
      "El turno todavía no pasó. Reprogramalo desde la reserva vigente.",
      "reschedule_not_allowed",
      409,
    );
  }
  if (!choices.canRescheduleAfterAbsence && !input.allowExtra) {
    throw new DepositServiceError(
      "Pasaron los 6 días desde el turno. Si no pidió la reprogramación, la seña se pierde.",
      "reschedule_window_closed",
      409,
    );
  }

  const bookable = checkBookableDate(input.startsAt, now, config.bookingLimitDate);
  if (!bookable.ok) {
    throw new DepositServiceError(
      bookable.reason === "past" ? "Ese horario ya pasó" : "Esa fecha está fuera del rango de reserva",
      bookable.reason,
    );
  }
  const dateKey = argentinaDateKey(input.startsAt);
  const timeLabel = argentinaTimeLabel(input.startsAt);
  if (!(await resolveDayTimes(input.tenantId, dateKey, config.weeklySchedule)).includes(timeLabel)) {
    throw new DepositServiceError("Ese horario no está en la agenda", "not_in_schedule");
  }

  const newId = crypto.randomUUID();
  const previousLabel = `${argentinaDateKey(current.startsAt)} ${argentinaTimeLabel(current.startsAt)}`;
  const nextLabel = `${dateKey} ${timeLabel}`;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${input.tenantId}:${current.barberId}`}))`;
      const blocking = await loadBlockingAppointments(tx, input.tenantId, current.barberId, dateKey, now);
      if (blocking.some((row) => slotsOverlap(input.startsAt, current.durationInMinutes, row.startsAt, row.durationInMinutes))) {
        throw new DepositServiceError("Ese horario ya no está disponible", "slot_taken", 409);
      }

      const closed = await tx.barbershopAppointment.updateMany({
        where: {
          id: current.id,
          tenantId: input.tenantId,
          status: "SCHEDULED",
          depositStatus: "confirmed",
          ...(input.allowExtra ? {} : { rescheduledOnce: false }),
        },
        data: { status: "CANCELLED", depositStatus: "rescheduled", rescheduledOnce: true },
      });
      if (closed.count === 0) {
        throw new DepositServiceError(
          "Esta reserva ya usó la única reprogramación. No se puede volver a conservar la seña.",
          "reschedule_already_used",
          409,
        );
      }

      await tx.barbershopAppointment.create({
        data: {
          id: newId,
          tenantId: current.tenantId,
          customerId: current.customerId,
          barberId: current.barberId,
          serviceCode: current.serviceCode,
          startsAt: input.startsAt,
          durationInMinutes: current.durationInMinutes,
          status: "SCHEDULED",
          notes: current.notes,
          paymentMethod: current.paymentMethod,
          paymentStatus: "deposit_paid",
          totalInArs: current.totalInArs,
          depositRequired: true,
          depositAmountInArs: current.depositAmountInArs,
          depositMethod: current.depositMethod,
          depositStatus: "confirmed",
          rescheduledOnce: true,
          mpPaymentId: current.mpPaymentId,
        },
      });

      await recordEvent(tx, {
        tenantId: input.tenantId,
        appointmentId: current.id,
        fromStatus: "confirmed",
        toStatus: "rescheduled",
        actor: input.actor,
        detail: input.allowExtra
          ? `Falta: reprogramación especial del admin. La seña se aplica al turno ${newId} (${nextLabel}). El turno original era ${previousLabel}.`
          : `Falta: la seña se aplica al turno ${newId} (${nextLabel}). El turno original era ${previousLabel}. No admite otra reprogramación.`,
      });
      await recordEvent(tx, {
        tenantId: input.tenantId,
        appointmentId: newId,
        fromStatus: null,
        toStatus: "confirmed",
        actor: input.actor,
        detail: input.allowExtra
          ? `Seña conservada del turno ${current.id} (${previousLabel}). Nuevo horario: ${nextLabel}. Reprogramación especial del admin.`
          : `Seña conservada del turno ${current.id} (${previousLabel}). Nuevo horario: ${nextLabel}. Ya usó la única reprogramación.`,
      });
    });
  } catch (error) {
    rethrowAsSlotTaken(error);
  }

  return { appointmentId: newId, startsAt: input.startsAt.toISOString() };
}

/** Cambia el estado de la seña con control optimista y registra el evento. */
export async function transitionDeposit(input: {
  tenantId: string;
  appointmentId: string;
  to: DepositStatus;
  actor: string;
  detail?: string;
  holdExpiresAt?: Date | null;
  paymentStatus?: string;
  extra?: Prisma.BarbershopAppointmentUpdateManyMutationInput;
  now?: Date;
}): Promise<{ changed: boolean; from: DepositStatus | null }> {
  const now = input.now ?? new Date();
  return prisma.$transaction(async (tx) => {
    const current = await tx.barbershopAppointment.findFirst({
      where: { id: input.appointmentId, tenantId: input.tenantId, depositRequired: true },
    });
    if (!current) throw new DepositServiceError("Turno no encontrado", "not_found", 404);
    const from = toDepositStatus(current.depositStatus);
    if (!from) throw new DepositServiceError("El turno no tiene seña", "no_deposit");
    if (from === input.to) return { changed: false, from };
    if (!canTransition(from, input.to)) {
      throw new DepositServiceError(`No se puede pasar de ${from} a ${input.to}`, "invalid_transition", 409);
    }

    const releases = input.to === "expired" || input.to === "cancelled" || input.to === "pending_reschedule";
    const reactivating = from === "expired" && input.to === "confirmed";
    if (reactivating) {
      const barberId = current.barberId;
      const blocking = await loadBlockingAppointments(tx, input.tenantId, barberId, argentinaDateKey(current.startsAt), now);
      if (blocking.some((row) => row.id !== current.id && slotsOverlap(current.startsAt, current.durationInMinutes, row.startsAt, row.durationInMinutes))) {
        throw new DepositServiceError("El horario ya fue tomado por otra reserva", "slot_taken_after_expiry", 409);
      }
    }

    const result = await tx.barbershopAppointment.updateMany({
      where: { id: current.id, tenantId: input.tenantId, depositStatus: from },
      data: {
        depositStatus: input.to,
        status: releases ? "CANCELLED" : "SCHEDULED",
        holdExpiresAt: input.holdExpiresAt === undefined ? (input.to === "confirmed" ? null : current.holdExpiresAt) : input.holdExpiresAt,
        paymentStatus:
          input.paymentStatus ??
          (input.to === "confirmed"
            ? "deposit_paid"
            : input.to === "pending_reschedule"
              ? current.paymentStatus
              : releases
                ? "failed"
                : current.paymentStatus),
        ...input.extra,
      },
    });
    if (result.count === 0) return { changed: false, from };

    await recordEvent(tx, {
      tenantId: input.tenantId,
      appointmentId: current.id,
      fromStatus: from,
      toStatus: input.to,
      actor: input.actor,
      detail: input.detail,
    });
    return { changed: true, from };
  });
}

/** El admin confirma que recibió la seña. En efectivo o transferencia, recién ahí se le confirma al cliente. */
export async function confirmReceivedDeposit(input: {
  tenantId: string;
  appointmentId: string;
  actor: string;
  now?: Date;
}): Promise<{ changed: boolean; expectsClientWhatsapp: boolean; clientNotified: boolean }> {
  const current = await prisma.barbershopAppointment.findFirst({
    where: { id: input.appointmentId, tenantId: input.tenantId, depositRequired: true },
    select: { depositStatus: true, depositMethod: true },
  });
  if (!current) throw new DepositServiceError("Turno no encontrado", "not_found", 404);
  if (current.depositMethod === "mercadopago" || current.depositStatus === "pending_payment") {
    throw new DepositServiceError(
      "La seña de Mercado Pago se confirma cuando se acredita el pago",
      "confirm_manual_only",
      409,
    );
  }

  const result = await transitionDeposit({
    tenantId: input.tenantId,
    appointmentId: input.appointmentId,
    to: "confirmed",
    actor: input.actor,
    detail: "El admin confirmó haber recibido la seña",
    now: input.now,
  });
  if (!result.changed) return { changed: false, expectsClientWhatsapp: false, clientNotified: false };

  const appointment = await prisma.barbershopAppointment.findFirst({
    where: { id: input.appointmentId, tenantId: input.tenantId },
    include: { customer: true },
  });
  const manualDeposit = appointment?.depositMethod === "transfer" || appointment?.depositMethod === "cash";
  if (!appointment || !manualDeposit) {
    return { changed: true, expectsClientWhatsapp: false, clientNotified: false };
  }

  const clientNotified = await notifyDepositConfirmed({
    tenantId: input.tenantId,
    customerName: appointment.customer.fullName,
    customerPhone: appointment.customer.phoneNumber,
    serviceName: appointment.serviceCode,
    startsAt: appointment.startsAt,
    notes: appointment.notes ?? undefined,
    paymentMethod: appointment.depositMethod === "transfer" ? "Transferencia" : "Efectivo",
  });
  await saveWhatsappDelivery(input.tenantId, appointment.id, { clientWhatsappSent: clientNotified });
  if (!clientNotified) {
    await prisma.$transaction((tx) =>
      recordEvent(tx, {
        tenantId: input.tenantId,
        appointmentId: appointment.id,
        fromStatus: "confirmed",
        toStatus: "confirmed",
        actor: input.actor,
        detail: "No se pudo enviar la confirmación por WhatsApp al cliente",
      }),
    );
  }
  return { changed: true, expectsClientWhatsapp: true, clientNotified };
}

/** Cierra un turno con seña ya cobrada cuyo horario pasó y el cliente se atendió. No mueve plata ni libera un horario futuro. */
export async function completeAttendedDeposit(input: {
  tenantId: string;
  appointmentId: string;
  actor: string;
  now?: Date;
}): Promise<void> {
  const now = input.now ?? new Date();
  await prisma.$transaction(async (tx) => {
    const current = await tx.barbershopAppointment.findFirst({
      where: { id: input.appointmentId, tenantId: input.tenantId, depositRequired: true },
    });
    if (!current) throw new DepositServiceError("Turno no encontrado", "not_found", 404);
    if (current.status !== "SCHEDULED" || current.depositStatus !== "confirmed") {
      throw new DepositServiceError("Solo se cierra un turno con seña confirmada", "invalid_state", 409);
    }
    if (current.startsAt.getTime() >= now.getTime()) {
      throw new DepositServiceError("El horario todavía no pasó", "not_attended_yet", 409);
    }

    const closed = await tx.barbershopAppointment.updateMany({
      where: {
        id: current.id,
        tenantId: input.tenantId,
        status: "SCHEDULED",
        depositStatus: "confirmed",
      },
      data: { status: "COMPLETED" },
    });
    if (closed.count === 0) {
      throw new DepositServiceError("Ese turno ya cambió de estado", "invalid_state", 409);
    }

    await recordEvent(tx, {
      tenantId: input.tenantId,
      appointmentId: current.id,
      fromStatus: "confirmed",
      toStatus: "completed",
      actor: input.actor,
      detail: "Se atendió. La seña queda cobrada.",
    });
  });
}

/**
 * Marca un pago tardío de Mercado Pago como reintegrado a mano.
 * No cambia el estado del turno, no libera ni ocupa horarios y no devuelve plata.
 */
export async function markLateMercadoPagoRefunded(input: {
  tenantId: string;
  appointmentId: string;
  actor: string;
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const current = await tx.barbershopAppointment.findFirst({
      where: { id: input.appointmentId, tenantId: input.tenantId, paymentMethod: "mercadopago" },
    });
    if (!current) throw new DepositServiceError("Turno no encontrado", "not_found", 404);
    if (current.paymentStatus === "refunded") {
      throw new DepositServiceError("Ese pago ya figura como reintegrado", "already_refunded", 409);
    }

    const unrecovered = await tx.barbershopAppointmentEvent.findFirst({
      where: {
        tenantId: input.tenantId,
        appointmentId: current.id,
        detail: { contains: "no recuperable" },
      },
      select: { id: true },
    });
    if (!unrecovered) {
      throw new DepositServiceError("Ese turno no tiene un pago tardío para reintegrar", "not_late_payment", 409);
    }

    const marked = await tx.barbershopAppointment.updateMany({
      where: {
        id: current.id,
        tenantId: input.tenantId,
        paymentStatus: { not: "refunded" },
      },
      data: { paymentStatus: "refunded" },
    });
    if (marked.count === 0) {
      throw new DepositServiceError("Ese pago ya figura como reintegrado", "already_refunded", 409);
    }

    await recordEvent(tx, {
      tenantId: input.tenantId,
      appointmentId: current.id,
      fromStatus: current.depositStatus,
      toStatus: current.depositStatus ?? current.status,
      actor: input.actor,
      detail: "Reintegro manual registrado. El turno y el horario no se modificaron.",
    });
  });
}

/** Monto que Mercado Pago debe cobrar para un turno del flujo nuevo; null si es un turno del flujo clásico. */
export function expectedMercadoPagoAmount(appointment: {
  totalInArs: number | null;
  depositRequired: boolean;
  depositAmountInArs: number | null;
}): number | null {
  if (appointment.totalInArs === null) return null;
  return appointment.depositRequired ? appointment.depositAmountInArs : appointment.totalInArs;
}

export function isMercadoPagoPayable(appointment: {
  status: string;
  paymentStatus: string;
  depositRequired: boolean;
  depositStatus: string | null;
  holdExpiresAt: Date | null;
}, now: Date = new Date()): boolean {
  if (appointment.status !== "SCHEDULED") return false;
  if (appointment.paymentStatus === "paid" || appointment.paymentStatus === "deposit_paid") return false;
  if (!appointment.depositRequired) {
    return !appointment.holdExpiresAt || appointment.holdExpiresAt.getTime() > now.getTime();
  }
  return appointment.depositStatus === "pending_payment" && !!appointment.holdExpiresAt && appointment.holdExpiresAt.getTime() > now.getTime();
}

export type MercadoPagoApplyResult = "duplicate" | "not_found" | "amount_mismatch" | "confirmed" | "updated" | "late_slot_taken";

/** Confirma un Mercado Pago sin seña. Si el plazo venció y el horario sigue libre, lo vuelve a reservar. */
async function confirmNoDepositMercadoPago(input: {
  tenantId: string;
  appointmentId: string;
  paymentId: string;
  amount: number | null;
  now?: Date;
}): Promise<MercadoPagoApplyResult> {
  const now = input.now ?? new Date();
  const appointment = await prisma.barbershopAppointment.findFirst({
    where: {
      id: input.appointmentId,
      tenantId: input.tenantId,
      paymentMethod: "mercadopago",
      depositRequired: false,
    },
  });
  if (!appointment) return "not_found";
  if (appointment.paymentStatus === "paid" && appointment.status === "SCHEDULED") return "updated";

  if (appointment.status === "SCHEDULED") {
    const updated = await prisma.barbershopAppointment.updateMany({
      where: {
        id: appointment.id,
        tenantId: input.tenantId,
        status: "SCHEDULED",
        paymentStatus: { not: "paid" },
      },
      data: { paymentStatus: "paid", mpPaymentId: input.paymentId, holdExpiresAt: null },
    });
    if (updated.count > 0) {
      await notifyDayMercadoPagoAccredited(input.tenantId, appointment.id);
      return "confirmed";
    }
    const current = await prisma.barbershopAppointment.findFirst({
      where: { id: appointment.id, tenantId: input.tenantId },
    });
    if (current?.paymentStatus === "paid" && current.status === "SCHEDULED") return "updated";
    if (!current || current.status !== "CANCELLED") return "updated";
  } else if (appointment.status !== "CANCELLED") {
    return "updated";
  }

  try {
    const recovered = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${input.tenantId}:${appointment.barberId}`}))`;
      const current = await tx.barbershopAppointment.findFirst({
        where: { id: appointment.id, tenantId: input.tenantId, depositRequired: false },
      });
      if (!current) return "missing" as const;
      if (current.paymentStatus === "paid" && current.status === "SCHEDULED") return "already" as const;
      if (current.status !== "CANCELLED") return "skip" as const;

      const blocking = await loadBlockingAppointments(
        tx,
        input.tenantId,
        current.barberId,
        argentinaDateKey(current.startsAt),
        now,
      );
      if (
        blocking.some(
          (row) =>
            row.id !== current.id &&
            slotsOverlap(current.startsAt, current.durationInMinutes, row.startsAt, row.durationInMinutes),
        )
      ) {
        return "taken" as const;
      }

      await tx.barbershopAppointment.update({
        where: { id: current.id },
        data: { status: "SCHEDULED", paymentStatus: "paid", mpPaymentId: input.paymentId, holdExpiresAt: null },
      });
      await recordEvent(tx, {
        tenantId: input.tenantId,
        appointmentId: current.id,
        fromStatus: current.depositStatus,
        toStatus: "booked",
        actor: "mercadopago",
        detail: `Pago ${input.paymentId} acreditado tarde (${input.amount} ARS). El horario seguía libre.`,
      });
      return "recovered" as const;
    });

    if (recovered === "taken") {
      await prisma.$transaction((tx) =>
        recordEvent(tx, {
          tenantId: input.tenantId,
          appointmentId: appointment.id,
          fromStatus: appointment.depositStatus,
          toStatus: appointment.depositStatus ?? "cancelled",
          actor: "mercadopago",
          detail: `Pago recibido con reserva no recuperable automáticamente. Operación ${input.paymentId}, ${input.amount} ARS. El horario ya lo tiene otra reserva y no se desplazó a ese cliente.`,
        }),
      );
      return "late_slot_taken";
    }
    if (recovered === "recovered") {
      await notifyDayMercadoPagoAccredited(input.tenantId, appointment.id);
      return "confirmed";
    }
    return "updated";
  } catch (error) {
    if (isScheduledSlotConflict(error)) {
      await prisma.$transaction((tx) =>
        recordEvent(tx, {
          tenantId: input.tenantId,
          appointmentId: appointment.id,
          fromStatus: appointment.depositStatus,
          toStatus: appointment.depositStatus ?? "cancelled",
          actor: "mercadopago",
          detail: `Pago recibido con reserva no recuperable automáticamente. Operación ${input.paymentId}, ${input.amount} ARS. El horario ya lo tiene otra reserva y no se desplazó a ese cliente.`,
        }),
      );
      return "late_slot_taken";
    }
    throw error;
  }
}

/**
 * Aplica un pago ya verificado contra la API de Mercado Pago. Deduplica por
 * (pago, estado), valida el monto y nunca degrada un turno ya pagado.
 */
export async function applyMercadoPagoPayment(input: {
  tenantId: string;
  appointmentId: string;
  paymentId: string;
  providerStatus: string;
  amount: number | null;
  now?: Date;
}): Promise<MercadoPagoApplyResult> {
  const appointment = await prisma.barbershopAppointment.findFirst({
    where: { id: input.appointmentId, tenantId: input.tenantId, paymentMethod: "mercadopago" },
  });
  if (!appointment) return "not_found";

  const expected = expectedMercadoPagoAmount(appointment);
  const mismatch =
    input.providerStatus === "approved" && expected !== null && !mercadopagoAmountMatches(input.amount, expected);
  const storedStatus = mismatch ? "approved_mismatch" : input.providerStatus;

  try {
    await prisma.barbershopPaymentEvent.create({
      data: {
        tenantId: input.tenantId,
        provider: "mercadopago",
        providerPaymentId: input.paymentId,
        providerStatus: storedStatus,
        appointmentId: appointment.id,
        amount: input.amount,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "duplicate";
    throw error;
  }

  if (mismatch) {
    await prisma.$transaction((tx) =>
      recordEvent(tx, {
        tenantId: input.tenantId,
        appointmentId: appointment.id,
        fromStatus: appointment.depositStatus,
        toStatus: appointment.depositStatus ?? "payment_mismatch",
        actor: "mercadopago",
        detail: `Pago ${input.paymentId} aprobado por ${input.amount} ARS; se esperaba ${expected}. No se confirmó.`,
      }),
    );
    return "amount_mismatch";
  }

  const alreadyPaid = appointment.paymentStatus === "paid" || appointment.paymentStatus === "deposit_paid";

  if (input.providerStatus === "approved") {
    if (alreadyPaid) return "updated";
    if (appointment.depositRequired) {
      try {
        await prisma.barbershopAppointment.update({ where: { id: appointment.id }, data: { mpPaymentId: input.paymentId } });
        await transitionDeposit({
          tenantId: input.tenantId,
          appointmentId: appointment.id,
          to: "confirmed",
          actor: "mercadopago",
          detail: `Pago ${input.paymentId} acreditado (${input.amount} ARS)`,
          now: input.now,
        });
        await notifyMercadoPagoDepositConfirmed(input.tenantId, appointment.id);
        return "confirmed";
      } catch (error) {
        if (error instanceof DepositServiceError && error.code === "slot_taken_after_expiry") {
          await prisma.$transaction((tx) =>
            recordEvent(tx, {
              tenantId: input.tenantId,
              appointmentId: appointment.id,
              fromStatus: appointment.depositStatus,
              toStatus: "expired",
              actor: "mercadopago",
              detail: `Pago recibido con reserva no recuperable automáticamente. Operación ${input.paymentId}, ${input.amount} ARS. El horario ya lo tiene otra reserva y no se desplazó a ese cliente.`,
            }),
          );
          return "late_slot_taken";
        }
        throw error;
      }
    }
    return confirmNoDepositMercadoPago({
      tenantId: input.tenantId,
      appointmentId: appointment.id,
      paymentId: input.paymentId,
      amount: input.amount,
      now: input.now,
    });
  }

  if (alreadyPaid) {
    if (input.providerStatus === "refunded" || input.providerStatus === "charged_back") {
      await prisma.$transaction((tx) =>
        recordEvent(tx, {
          tenantId: input.tenantId,
          appointmentId: appointment.id,
          fromStatus: appointment.depositStatus,
          toStatus: appointment.depositStatus ?? "confirmed",
          actor: "mercadopago",
          detail: `Pago ${input.paymentId} figura como ${input.providerStatus}. El turno sigue reservado: el reintegro se resuelve a mano.`,
        }),
      );
    }
    return "updated";
  }
  const failed = ["rejected", "cancelled", "refunded", "charged_back"].includes(input.providerStatus);
  await prisma.barbershopAppointment.updateMany({
    where: {
      id: appointment.id,
      tenantId: input.tenantId,
      paymentStatus: { notIn: ["paid", "deposit_paid"] },
    },
    data: { paymentStatus: failed ? "failed" : "pending" },
  });
  await prisma.$transaction((tx) =>
    recordEvent(tx, {
      tenantId: input.tenantId,
      appointmentId: appointment.id,
      fromStatus: appointment.depositStatus,
      toStatus: appointment.depositStatus ?? input.providerStatus,
      actor: "mercadopago",
      detail: `Pago ${input.paymentId}: ${input.providerStatus}`,
    }),
  );
  return "updated";
}

/**
 * Vence retenciones. Nunca libera un turno con pago acreditado: si hay un pago
 * aprobado registrado, lo confirma en lugar de vencerlo.
 */
export async function expireStaleHolds(tenantId: string | null, now: Date = new Date()): Promise<{ expired: string[]; confirmed: string[] }> {
  const expiredDayHolds = await releaseExpiredDayMercadoPagoHolds(tenantId, now);
  const stale = await prisma.barbershopAppointment.findMany({
    where: {
      ...(tenantId ? { tenantId } : {}),
      depositRequired: true,
      status: "SCHEDULED",
      depositStatus: "pending_payment",
      holdExpiresAt: { lte: now },
    },
    select: { id: true, tenantId: true, depositStatus: true },
    take: 200,
  });

  const expired: string[] = [...expiredDayHolds];
  const confirmed: string[] = [];
  for (const row of stale) {
    const approved = await prisma.barbershopPaymentEvent.findFirst({
      where: { tenantId: row.tenantId, appointmentId: row.id, providerStatus: "approved", amount: { not: null } },
    });
    try {
      if (approved) {
        const result = await transitionDeposit({
          tenantId: row.tenantId,
          appointmentId: row.id,
          to: "confirmed",
          actor: "system",
          detail: "Vencimiento evitado: había un pago acreditado",
          now,
        });
        if (result.changed) {
          confirmed.push(row.id);
          await notifyMercadoPagoDepositConfirmed(row.tenantId, row.id);
        }
      } else {
        const result = await transitionDeposit({
          tenantId: row.tenantId,
          appointmentId: row.id,
          to: "expired",
          actor: "system",
          detail: "Venció la retención",
          now,
        });
        if (result.changed) expired.push(row.id);
      }
    } catch (error) {
      console.error("expireStaleHolds failed for appointment", row.id, error);
    }
  }
  return { expired, confirmed };
}
