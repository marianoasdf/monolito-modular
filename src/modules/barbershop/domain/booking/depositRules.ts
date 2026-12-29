/**
 * Reglas puras de calendario y seña de MG Barber. Sin acceso a base ni a red,
 * para poder probarlas con `tsx --test`.
 */

export type DepositMethod = "mercadopago" | "transfer" | "cash";

export type DepositStatus =
  | "pending_payment" // Mercado Pago: esperando acreditación
  | "pending_transfer" // transferencia: el admin verifica el ingreso; ocupa hasta confirmar o cancelar
  | "pending_cash" // efectivo: se coordina por WhatsApp y el admin confirma; ocupa hasta confirmar o cancelar
  | "confirmed"
  | "pending_reschedule" // avisó que no viene; el horario queda libre y la seña espera el nuevo turno
  | "expired"
  | "cancelled";

export const HOLDING_STATUSES: readonly DepositStatus[] = [
  "pending_payment",
  "pending_transfer",
  "pending_cash",
];

export interface DepositTimings {
  mpHoldMinutes: number;
}

export const DEFAULT_DEPOSIT_TIMINGS: DepositTimings = {
  mpHoldMinutes: 30,
};

/** Seña del 50% en pesos enteros; el resto se paga en el local. */
export function computeDeposit(totalInArs: number): { depositInArs: number; remainderInArs: number } {
  if (!Number.isFinite(totalInArs) || totalInArs <= 0) {
    throw new Error("El total debe ser mayor a cero");
  }
  const depositInArs = Math.ceil(totalInArs / 2);
  return { depositInArs, remainderInArs: totalInArs - depositInArs };
}

export interface SlotInterval {
  startsAt: string;
  durationInMinutes: number;
}

/**
 * Marca ocupado cada horario de la grilla del día que se cruza con un turno ya tomado,
 * según la duración del servicio que se está eligiendo. Un horario cerrado por anticipación no cambia.
 * Si un turno termina justo cuando el otro empieza, no se pisan.
 */
export function applyDaySlotOccupancy<T extends { startsAt: string; status: "available" | "occupied" | "closed" }>(
  slots: readonly T[],
  blocking: readonly SlotInterval[],
  durationInMinutes: number,
): T[] {
  return slots.map((slot) => {
    if (slot.status === "closed") return slot;
    const start = new Date(slot.startsAt);
    const occupied = (blocking ?? []).some((block) =>
      slotsOverlap(start, durationInMinutes, new Date(block.startsAt), block.durationInMinutes),
    );
    const status = occupied ? "occupied" : "available";
    return slot.status === status ? slot : { ...slot, status };
  });
}

/** Dos turnos se superponen si sus intervalos [inicio, inicio+duración) se cruzan. */
export function slotsOverlap(
  aStart: Date,
  aDurationMinutes: number,
  bStart: Date,
  bDurationMinutes: number,
): boolean {
  const aEnd = aStart.getTime() + aDurationMinutes * 60_000;
  const bEnd = bStart.getTime() + bDurationMinutes * 60_000;
  return aStart.getTime() < bEnd && bStart.getTime() < aEnd;
}

export function initialDepositStatus(method: DepositMethod): DepositStatus {
  if (method === "mercadopago") return "pending_payment";
  if (method === "transfer") return "pending_transfer";
  return "pending_cash";
}

/** Solo Mercado Pago retiene con plazo. Efectivo y transferencia no guardan hora de vencimiento. */
export function computeInitialHoldExpiry(now: Date, timings: DepositTimings): Date {
  return new Date(now.getTime() + timings.mpHoldMinutes * 60_000);
}

const TRANSITIONS: Record<DepositStatus, readonly DepositStatus[]> = {
  pending_payment: ["confirmed", "expired", "cancelled"],
  pending_transfer: ["confirmed", "expired", "cancelled"],
  pending_cash: ["confirmed", "expired", "cancelled"],
  // Un pago acreditado tarde sobre un turno vencido puede reactivarlo solo si el horario sigue libre (lo decide el servicio).
  expired: ["confirmed"],
  confirmed: ["cancelled", "pending_reschedule"],
  pending_reschedule: ["cancelled"],
  cancelled: [],
};

export function canTransition(from: DepositStatus, to: DepositStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Un turno bloquea su horario si está confirmado, si la seña manual sigue pendiente o si Mercado Pago sigue retenido. */
export function blocksSlot(status: DepositStatus | null, holdExpiresAt: Date | null, now: Date): boolean {
  if (status === null || status === "confirmed") return true; // sin seña = reserva habitual
  if (status === "pending_cash" || status === "pending_transfer") return true;
  if (status === "pending_reschedule") return false;
  if (status !== "pending_payment") return false;
  return holdExpiresAt !== null && holdExpiresAt.getTime() > now.getTime();
}

/** Clave YYYY-MM-DD en hora de Argentina (UTC-3, sin horario de verano). */
export function argentinaDateKey(date: Date): string {
  const shifted = new Date(date.getTime() - 3 * 60 * 60_000);
  return shifted.toISOString().slice(0, 10);
}

/** Minutos mínimos antes de un horario. Los express usan el valor más corto. */
export function minAdvanceMinutesForTime(
  timeLabel: string,
  expressSlots: readonly string[],
  defaultMinutes: number,
  expressMinutes: number,
): number {
  return expressSlots.includes(timeLabel) ? expressMinutes : defaultMinutes;
}

/** El horario queda cerrado si falta menos anticipación que la mínima. Justo en el límite todavía entra. */
export function isClosedByMinAdvance(startsAt: Date, now: Date, minAdvanceMinutes: number): boolean {
  return startsAt.getTime() < now.getTime() + minAdvanceMinutes * 60_000;
}

export type BookableDateCheck = { ok: true } | { ok: false; reason: "past" | "too_far" };

/** Último día reservable. Sin fecha válida, solo hoy. */
export function lastBookableDate(today: string, bookingLimitDate: string | null | undefined): string {
  return bookingLimitDate && isDateKey(bookingLimitDate) ? bookingLimitDate : today;
}

/** Se puede reservar hoy y hasta `bookingLimitDate`, inclusive. La anticipación mínima se mira aparte. */
export function checkBookableDate(startsAt: Date, now: Date, bookingLimitDate: string | null | undefined): BookableDateCheck {
  const startKey = argentinaDateKey(startsAt);
  const todayKey = argentinaDateKey(now);
  if (startKey < todayKey || startsAt.getTime() <= now.getTime()) return { ok: false, reason: "past" };
  if (startKey > lastBookableDate(todayKey, bookingLimitDate)) return { ok: false, reason: "too_far" };
  return { ok: true };
}

export function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 0 = domingo, como `Date#getUTCDay`. */
export function weekdayOfDateKey(dateKey: string): number {
  return new Date(`${dateKey}T12:00:00Z`).getUTCDay();
}

/** Sin excepción (`null`) hereda la semana. Una lista, aunque vacía, reemplaza ese día. */
export function resolveScheduleTimes(weeklyTimes: readonly string[], exceptionTimes: readonly string[] | null): string[] {
  return exceptionTimes === null ? [...weeklyTimes] : [...exceptionTimes];
}

/** Plazo para pedir la única reprogramación, contado en días de Argentina desde la fecha del turno. */
export const RESCHEDULE_WINDOW_DAYS = 6;

/** Días de calendario en Argentina entre dos instantes. Negativo si `to` es anterior a `from`. */
export function argentinaCalendarDaysBetween(from: Date, to: Date): number {
  const fromMs = Date.parse(`${argentinaDateKey(from)}T00:00:00Z`);
  const toMs = Date.parse(`${argentinaDateKey(to)}T00:00:00Z`);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/** El pedido entra si cae el mismo día del turno o hasta 6 días después, en hora de Argentina. */
export function isWithinRescheduleWindow(startsAt: Date, requestedAt: Date): boolean {
  return argentinaCalendarDaysBetween(startsAt, requestedAt) <= RESCHEDULE_WINDOW_DAYS;
}

/**
 * Orientación para el admin. No mueve el dinero: el reintegro lo hace a mano.
 * Con 24 h o más, cancelar reintegra. Con menos de 24 h o si falta, la seña no se
 * devuelve: puede reprogramar una vez dentro de 6 días desde el turno, según
 * disponibilidad. Si no la pide, cancela de nuevo o falta otra vez, la pierde.
 * Esa reprogramación también puede pedirse con 24 h o más, conservando la seña.
 */
export interface DepositAdminChoices {
  appointmentPassed: boolean;
  alreadyRescheduled: boolean;
  daysSinceAppointment: number;
  rescheduleWindowOpen: boolean;
  canRescheduleKeepingDeposit: boolean;
  canRescheduleAfterAbsence: boolean;
  canHoldForReschedule: boolean;
}

export function depositAdminChoices(startsAt: Date, requestedAt: Date, rescheduledOnce: boolean): DepositAdminChoices {
  const appointmentPassed = startsAt.getTime() < requestedAt.getTime();
  const daysSinceAppointment = argentinaCalendarDaysBetween(startsAt, requestedAt);
  const rescheduleWindowOpen = isWithinRescheduleWindow(startsAt, requestedAt);
  return {
    appointmentPassed,
    alreadyRescheduled: rescheduledOnce,
    daysSinceAppointment,
    rescheduleWindowOpen,
    canRescheduleKeepingDeposit: !rescheduledOnce && !appointmentPassed,
    canRescheduleAfterAbsence: !rescheduledOnce && appointmentPassed && rescheduleWindowOpen,
    canHoldForReschedule: !appointmentPassed,
  };
}

/** La seña en efectivo se ofrece solo si el turno no es del mismo día, en hora de Argentina. */
export function cashDepositAllowed(startsAt: Date, now: Date): boolean {
  return argentinaDateKey(startsAt) !== argentinaDateKey(now);
}

/** Mercado Pago puede informar el importe como decimal. Coincide si está a menos de un centavo del monto entero esperado. */
export function mercadopagoAmountMatches(paid: number | null, expected: number): boolean {
  if (paid === null || !Number.isFinite(paid) || !Number.isFinite(expected)) return false;
  return Math.abs(paid - expected) < 0.01;
}
