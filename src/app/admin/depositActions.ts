"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "../../core/shared/infra/prisma/prismaClient";
import {
  completeAttendedDeposit,
  confirmReceivedDeposit,
  DepositServiceError,
  markLateMercadoPagoRefunded,
  holdDepositForReschedule,
  rescheduleAfterAbsence,
  rescheduleDeposit,
  rescheduleHeldDeposit,
  transitionDeposit,
} from "../../modules/barbershop/infra/deposits/depositService";
import { setMgCalendarEnabled } from "../../modules/barbershop/infra/deposits/mgCalendarFlag";
import { deleteScheduleException, saveScheduleException } from "../../modules/barbershop/infra/deposits/scheduleExceptions";
import { argentinaDateKey, isDateKey } from "../../modules/barbershop/domain/booking/depositRules";
import { ARGENTINA_OFFSET, parseTimeList } from "../../modules/barbershop/infra/settings/barbershopTenantSettings";
import { isAdminAuthenticated } from "./auth";

function readBasePath(formData: FormData): string {
  const raw = `${formData.get("basePath") || ""}`.trim();
  return raw.startsWith("/") && !raw.startsWith("//") ? raw : "/admin";
}

async function requireTenant(formData: FormData): Promise<{ basePath: string; tenantId: string; tenantSlug: string }> {
  const basePath = readBasePath(formData);
  const tenantSlug = `${formData.get("tenantSlug") || ""}`.trim();
  if (!tenantSlug || !(await isAdminAuthenticated(tenantSlug))) {
    redirect(`${basePath}?error=auth`);
  }
  const tenant = await prisma.tenant.findUnique({ where: { slug: tenantSlug }, select: { id: true } });
  if (!tenant) redirect(`${basePath}?error=tenant`);
  return { basePath, tenantId: tenant.id, tenantSlug };
}

/** Ejecuta una acción de servicio y devuelve el código de error (sin redirigir dentro del try). */
async function run(action: () => Promise<unknown>): Promise<string | null> {
  try {
    await action();
    return null;
  } catch (error) {
    if (error instanceof DepositServiceError) return error.code;
    console.error("deposit admin action failed", error);
    return "unexpected";
  }
}

function finish(basePath: string, tenantSlug: string, errorCode: string | null, notice?: string | null): never {
  revalidatePath(basePath);
  revalidatePath(`/${tenantSlug}/barbershop`);
  const params = new URLSearchParams();
  if (errorCode) params.set("error", `deposit-${errorCode}`);
  else params.set("saved", "1");
  if (notice) params.set("notice", notice);
  redirect(`${basePath}?${params.toString()}`);
}

export async function confirmDepositAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  const appointmentId = `${formData.get("appointmentId") || ""}`;
  let code: string | null = null;
  let notice: string | null = null;
  try {
    const result = await confirmReceivedDeposit({ tenantId, appointmentId, actor: "admin" });
    if (result.changed && result.expectsClientWhatsapp && !result.clientNotified) notice = "whatsapp";
  } catch (error) {
    if (error instanceof DepositServiceError) code = error.code;
    else {
      console.error("deposit admin action failed", error);
      code = "unexpected";
    }
  }
  finish(basePath, tenantSlug, code, notice);
}

const CANCEL_DETAILS: Record<string, string> = {
  refund: "Cancelado con 24 h o más de aviso: corresponde reintegrar el 100% de la seña",
  refund_late: "Reintegro registrado después del horario. El cliente avisó con 24 h o más.",
  lost: "Se pierde la seña: no pidió la reprogramación, canceló de nuevo o faltó otra vez",
  other: "Cancelado por el admin",
};

/** Cancela un turno con seña conservando el registro (nunca lo borra). */
export async function cancelDepositAppointmentAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  const appointmentId = `${formData.get("appointmentId") || ""}`;
  const outcome = `${formData.get("outcome") || "other"}`;
  if (outcome === "reschedule") {
    finish(basePath, tenantSlug, "use_reschedule_form");
  }
  if (outcome === "lost") {
    const current = await prisma.barbershopAppointment.findFirst({
      where: { id: appointmentId, tenantId },
      select: { startsAt: true, depositStatus: true },
    });
    if (!current) finish(basePath, tenantSlug, "not_found");
    if (current.depositStatus !== "pending_reschedule" && current.startsAt.getTime() >= Date.now()) {
      finish(basePath, tenantSlug, "lose_only_after_absence");
    }
  }
  const code = await run(() =>
    transitionDeposit({
      tenantId,
      appointmentId,
      to: "cancelled",
      actor: "admin",
      detail: CANCEL_DETAILS[outcome] ?? CANCEL_DETAILS.other,
      paymentStatus: outcome === "refund" || outcome === "refund_late" ? "refund_due" : outcome === "lost" ? "deposit_lost" : "cancelled",
    }),
  );
  finish(basePath, tenantSlug, code);
}

/** Libera el horario de una seña confirmada y deja la ficha esperando la reprogramación. */
export async function holdDepositForRescheduleAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  const appointmentId = `${formData.get("appointmentId") || ""}`;
  const code = await run(() => holdDepositForReschedule({ tenantId, appointmentId, actor: "admin" }));
  finish(basePath, tenantSlug, code);
}

/** Cierra un turno con seña cuyo horario ya pasó y el cliente se atendió. */
export async function completeAttendedDepositAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  const appointmentId = `${formData.get("appointmentId") || ""}`;
  const code = await run(() => completeAttendedDeposit({ tenantId, appointmentId, actor: "admin" }));
  finish(basePath, tenantSlug, code);
}

/** Deja asentado un reintegro manual de un pago tardío de Mercado Pago. No mueve el turno ni el horario. */
export async function markLateMercadoPagoRefundedAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  const appointmentId = `${formData.get("appointmentId") || ""}`;
  const code = await run(() => markLateMercadoPagoRefunded({ tenantId, appointmentId, actor: "admin" }));
  finish(basePath, tenantSlug, code);
}

/** Mueve el turno vigente, o crea el turno nuevo de una falta dentro de 6 días, conservando la seña una sola vez. */
export async function rescheduleDepositAppointmentAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  const appointmentId = `${formData.get("appointmentId") || ""}`;
  const date = `${formData.get("date") || ""}`.trim();
  const time = `${formData.get("time") || ""}`.trim().slice(0, 5);
  const mode = `${formData.get("mode") || ""}`;
  const absence = mode === "absence";
  const pending = mode === "pending";
  const allowExtra = `${formData.get("special") || ""}` === "1";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    finish(basePath, tenantSlug, "invalid_date");
  }
  const startsAt = new Date(`${date}T${time}:00${ARGENTINA_OFFSET}`);
  if (Number.isNaN(startsAt.getTime())) finish(basePath, tenantSlug, "invalid_date");

  const code = await run(() =>
    pending
      ? rescheduleHeldDeposit({ tenantId, appointmentId, startsAt, actor: "admin", allowExtra })
      : absence
        ? rescheduleAfterAbsence({ tenantId, appointmentId, startsAt, actor: "admin", allowExtra })
        : rescheduleDeposit({ tenantId, appointmentId, startsAt, actor: "admin", allowExtra }),
  );
  finish(basePath, tenantSlug, code);
}

export async function setMgCalendarEnabledAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  const enabled = `${formData.get("enabled") || ""}` === "true";
  let code: string | null = null;
  try {
    await setMgCalendarEnabled(tenantId, enabled);
  } catch (error) {
    console.error("mg calendar flag failed", error);
    code = "calendar_unavailable";
  }
  finish(basePath, tenantSlug, code);
}

export async function addDepositDateAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  const date = `${formData.get("date") || ""}`.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    finish(basePath, tenantSlug, "invalid_date");
  }
  await prisma.barbershopDepositDate.upsert({
    where: { tenantId_date: { tenantId, date } },
    create: { tenantId, date },
    update: {},
  });
  finish(basePath, tenantSlug, null);
}

export async function removeDepositDateAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  const date = `${formData.get("date") || ""}`.trim();
  await prisma.barbershopDepositDate.deleteMany({ where: { tenantId, date } });
  finish(basePath, tenantSlug, null);
}

/** Guarda una excepción de MG. Horarios vacíos cierran ese día. No toca weeklySchedule. */
export async function saveScheduleExceptionAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  if (tenantSlug !== "mgbarber") finish(basePath, tenantSlug, "invalid_date");
  const date = `${formData.get("date") || ""}`.trim();
  if (!isDateKey(date) || date < argentinaDateKey(new Date())) finish(basePath, tenantSlug, "invalid_date");
  await saveScheduleException(tenantId, date, parseTimeList(`${formData.get("times") || ""}`));
  finish(basePath, tenantSlug, null);
}

export async function removeScheduleExceptionAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  if (tenantSlug !== "mgbarber") finish(basePath, tenantSlug, "invalid_date");
  const date = `${formData.get("date") || ""}`.trim();
  await deleteScheduleException(tenantId, date);
  finish(basePath, tenantSlug, null);
}

function positiveInt(value: FormDataEntryValue | null, fallback: number, max: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= max ? parsed : fallback;
}

export async function saveDepositSettingsAction(formData: FormData): Promise<void> {
  const { basePath, tenantId, tenantSlug } = await requireTenant(formData);
  const alias = `${formData.get("transferAlias") || ""}`.trim().slice(0, 60);
  const cbu = `${formData.get("transferCbu") || ""}`.replace(/\s+/g, "").slice(0, 30);
  const holder = `${formData.get("transferHolder") || ""}`.trim().slice(0, 120);

  if (cbu && !/^\d{22}$/.test(cbu)) finish(basePath, tenantSlug, "invalid_cbu");

  const bookingLimitDate = `${formData.get("bookingLimitDate") || ""}`.trim();
  if (bookingLimitDate && !isDateKey(bookingLimitDate)) finish(basePath, tenantSlug, "invalid_date");

  await prisma.barbershopTenantSettings.update({
    where: { tenantId },
    data: {
      transferAlias: alias || null,
      transferCbu: cbu || null,
      transferHolder: holder || null,
      bookingLimitDate: bookingLimitDate || null,
      mpHoldMinutes: positiveInt(formData.get("mpHoldMinutes"), 30, 1440),
    },
  });
  finish(basePath, tenantSlug, null);
}
