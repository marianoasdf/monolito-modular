import { Prisma } from "@prisma/client";
import { prisma } from "../../../../core/shared/infra/prisma/prismaClient";
import { saveWhatsappDelivery } from "./whatsappDelivery";

/** Avisa al cliente y al negocio. Un fallo no deshace el pago ni el turno. */
export async function notifyDayMercadoPagoAccredited(tenantId: string, appointmentId: string): Promise<void> {
  try {
    const appointment = await prisma.barbershopAppointment.findFirst({
      where: { id: appointmentId, tenantId, paymentStatus: "paid", depositRequired: false, status: "SCHEDULED" },
      include: { customer: true },
    });
    if (!appointment) return;
    // Rufian ya avisó al reservar. MG deja los flags en null hasta que el pago se acredita.
    if (appointment.businessWhatsappSent !== null || appointment.clientWhatsappSent !== null) return;
    const { buildBarbershopNotificationSender } = await import("../container/buildCreateBarbershopAppointmentController");
    const sender = await buildBarbershopNotificationSender(tenantId);
    const serviceName = appointment.serviceCode.replace(/-/g, " ");
    const delivery = sender?.isConfigured
      ? await sender.send({
          tenantId,
          recipient: appointment.customer.phoneNumber,
          subject: "Nueva reserva",
          body: `Nueva reserva de ${appointment.customer.fullName} para ${serviceName} el ${appointment.startsAt.toISOString()}`,
          metadata: {
            customerName: appointment.customer.fullName,
            customerPhoneNumber: appointment.customer.phoneNumber,
            serviceName,
            startsAtIso: appointment.startsAt.toISOString(),
            notes: appointment.notes ?? undefined,
            paymentMethod: "MercadoPago",
            notify: "both",
          },
        })
      : { businessSent: false, clientSent: false };
    await saveWhatsappDelivery(tenantId, appointmentId, {
      businessWhatsappSent: delivery.businessSent,
      clientWhatsappSent: delivery.clientSent,
    });
  } catch (error) {
    console.error("WhatsApp de Mercado Pago del día falló", error);
    await saveWhatsappDelivery(tenantId, appointmentId, {
      businessWhatsappSent: false,
      clientWhatsappSent: false,
    });
  }
}

/**
 * Libera el horario de un Mercado Pago del día (sin seña) cuyo plazo ya pasó
 * y sigue impago. No toca efectivo, transferencia ni señas.
 */
export async function releaseExpiredDayMercadoPagoHolds(
  tenantId: string | null,
  now: Date = new Date(),
): Promise<string[]> {
  const stale = await prisma.barbershopAppointment.findMany({
    where: {
      ...(tenantId ? { tenantId } : {}),
      depositRequired: false,
      paymentMethod: "mercadopago",
      paymentStatus: { in: ["pending", "failed"] },
      status: "SCHEDULED",
      holdExpiresAt: { lte: now },
    },
    select: { id: true },
    take: 200,
  });
  if (stale.length === 0) return [];

  const ids = stale.map((row) => row.id);
  await prisma.barbershopAppointment.updateMany({
    where: {
      id: { in: ids },
      paymentStatus: { in: ["pending", "failed"] },
      status: "SCHEDULED",
    },
    data: { status: "CANCELLED", paymentStatus: "failed" },
  });
  return ids;
}

/**
 * Anota el resultado de Mercado Pago en un turno del día. Si el plazo venció
 * durante el cobro y nadie más tomó el horario, lo vuelve a reservar.
 */
export async function applyDayMercadoPagoStatus(input: {
  tenantId: string;
  appointmentId: string;
  paymentStatus: "paid" | "pending" | "failed";
}): Promise<void> {
  const data = {
    paymentStatus: input.paymentStatus,
    ...(input.paymentStatus === "paid" ? { holdExpiresAt: null } : {}),
  };
  const updated = await prisma.barbershopAppointment.updateMany({
    where: {
      id: input.appointmentId,
      tenantId: input.tenantId,
      paymentMethod: "mercadopago",
      depositRequired: false,
      status: "SCHEDULED",
      paymentStatus: { not: "paid" },
    },
    data,
  });
  if (updated.count > 0) {
    if (input.paymentStatus === "paid") await notifyDayMercadoPagoAccredited(input.tenantId, input.appointmentId);
    return;
  }
  if (input.paymentStatus !== "paid") return;

  const current = await prisma.barbershopAppointment.findFirst({
    where: {
      id: input.appointmentId,
      tenantId: input.tenantId,
      paymentMethod: "mercadopago",
      depositRequired: false,
    },
  });
  if (!current || current.status !== "CANCELLED") return;

  const taken = await prisma.barbershopAppointment.findFirst({
    where: {
      tenantId: input.tenantId,
      barberId: current.barberId,
      startsAt: current.startsAt,
      status: "SCHEDULED",
      NOT: { id: current.id },
    },
    select: { id: true },
  });
  if (taken) return;

  try {
    await prisma.barbershopAppointment.update({
      where: { id: current.id },
      data: { status: "SCHEDULED", paymentStatus: "paid", holdExpiresAt: null },
    });
    await notifyDayMercadoPagoAccredited(input.tenantId, current.id);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return;
    throw error;
  }
}
