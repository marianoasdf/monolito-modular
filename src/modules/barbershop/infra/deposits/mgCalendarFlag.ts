import { prisma } from "../../../../core/shared/infra/prisma/prismaClient";

/** El default de la columna es false: sin un cambio del admin, MG reserva solo el día de hoy y sin seña. */
export async function readMgCalendarEnabled(tenantId: string): Promise<boolean> {
  const settings = await prisma.barbershopTenantSettings.findUnique({
    where: { tenantId },
    select: { mgCalendarEnabled: true },
  });
  return settings?.mgCalendarEnabled === true;
}

export async function setMgCalendarEnabled(tenantId: string, enabled: boolean): Promise<void> {
  const updated = await prisma.barbershopTenantSettings.updateMany({
    where: { tenantId },
    data: { mgCalendarEnabled: enabled },
  });
  if (updated.count === 0) {
    throw new Error("No se actualizó mgCalendarEnabled");
  }
}
