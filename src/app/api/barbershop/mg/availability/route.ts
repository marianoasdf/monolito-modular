import { prisma } from "../../../../../core/shared/infra/prisma/prismaClient";
import { hasBarbershopSiteProfile } from "../../../../[tenantSlug]/barbershop/site/siteProfiles";
import { DepositServiceError, getDayAvailability } from "../../../../../modules/barbershop/infra/deposits/depositService";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const tenantSlug = params.get("tenantSlug") ?? "";
  const date = params.get("date") ?? "";
  const service = params.get("service") ?? "";

  if (!hasBarbershopSiteProfile(tenantSlug)) {
    return Response.json({ message: "Tenant no habilitado" }, { status: 404 });
  }

  const tenant = await prisma.tenant.findUnique({ where: { slug: tenantSlug }, select: { id: true } });
  if (!tenant) return Response.json({ message: "Tenant no encontrado" }, { status: 404 });

  try {
    const availability = await getDayAvailability({
      tenantId: tenant.id,
      tenantSlug,
      dateKey: date,
      serviceName: service,
    });
    return Response.json(availability);
  } catch (error) {
    if (error instanceof DepositServiceError) {
      return Response.json({ message: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("availability failed", error);
    return Response.json({ message: "No se pudo consultar la disponibilidad" }, { status: 500 });
  }
}
