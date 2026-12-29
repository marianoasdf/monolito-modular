import { prisma } from "../../../../core/shared/infra/prisma/prismaClient";

/** Guarda si salió el WhatsApp. Null deja el aviso como todavía no correspondiente. */
export async function saveWhatsappDelivery(
  tenantId: string,
  appointmentId: string,
  delivery: { businessWhatsappSent?: boolean | null; clientWhatsappSent?: boolean | null },
): Promise<void> {
  await prisma.barbershopAppointment.updateMany({
    where: { id: appointmentId, tenantId },
    data: {
      ...(delivery.businessWhatsappSent !== undefined ? { businessWhatsappSent: delivery.businessWhatsappSent } : {}),
      ...(delivery.clientWhatsappSent !== undefined ? { clientWhatsappSent: delivery.clientWhatsappSent } : {}),
    },
  });
}
