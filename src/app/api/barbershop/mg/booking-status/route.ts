import { prisma } from "../../../../../core/shared/infra/prisma/prismaClient";
import {
  expireStaleHolds,
  loadDepositConfig,
} from "../../../../../modules/barbershop/infra/deposits/depositService";

export const dynamic = "force-dynamic";

/** Estado público de un turno (el id es un UUID no adivinable). No expone datos del cliente. */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const appointmentId = params.get("appointmentId") ?? "";
  if (!appointmentId) return Response.json({ message: "appointmentId requerido" }, { status: 400 });

  const found = await prisma.barbershopAppointment.findUnique({
    where: { id: appointmentId },
    select: { tenantId: true },
  });
  if (!found) return Response.json({ message: "Turno no encontrado" }, { status: 404 });

  await expireStaleHolds(found.tenantId);

  const appointment = await prisma.barbershopAppointment.findUnique({ where: { id: appointmentId } });
  if (!appointment) return Response.json({ message: "Turno no encontrado" }, { status: 404 });

  const config = await loadDepositConfig(appointment.tenantId);
  const showTransfer = appointment.depositMethod === "transfer" && appointment.depositStatus === "pending_transfer";

  return Response.json({
    appointmentId: appointment.id,
    startsAt: appointment.startsAt.toISOString(),
    serviceName: appointment.serviceCode,
    totalInArs: appointment.totalInArs,
    depositRequired: appointment.depositRequired,
    depositAmountInArs: appointment.depositAmountInArs,
    depositMethod: appointment.depositMethod,
    depositStatus: appointment.depositStatus,
    paymentMethod: appointment.paymentMethod,
    paymentStatus: appointment.paymentStatus,
    bookingStatus: appointment.status,
    holdExpiresAt: appointment.holdExpiresAt?.toISOString() ?? null,
    businessWhatsappSent: appointment.businessWhatsappSent,
    clientWhatsappSent: appointment.clientWhatsappSent,
    transfer: showTransfer ? config.transfer : null,
  });
}
