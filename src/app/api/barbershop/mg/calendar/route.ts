import { prisma } from "../../../../../core/shared/infra/prisma/prismaClient";
import { DepositServiceError, getCalendarInfo } from "../../../../../modules/barbershop/infra/deposits/depositService";
import { hasBarbershopSiteProfile } from "../../../../[tenantSlug]/barbershop/site/siteProfiles";

export const dynamic = "force-dynamic";

/** Datos del calendario: hoy, último día reservable, fechas abiertas y fechas con seña. */
export async function GET(request: Request): Promise<Response> {
  const tenantSlug = new URL(request.url).searchParams.get("tenantSlug") ?? "";
  if (!hasBarbershopSiteProfile(tenantSlug)) return Response.json({ message: "Tenant no habilitado" }, { status: 404 });

  const tenant = await prisma.tenant.findUnique({ where: { slug: tenantSlug }, select: { id: true } });
  if (!tenant) return Response.json({ message: "Tenant no encontrado" }, { status: 404 });

  try {
    return Response.json(await getCalendarInfo(tenant.id));
  } catch (error) {
    if (error instanceof DepositServiceError) {
      return Response.json({ message: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("calendar failed", error);
    return Response.json({ message: "No se pudo consultar el calendario" }, { status: 500 });
  }
}
