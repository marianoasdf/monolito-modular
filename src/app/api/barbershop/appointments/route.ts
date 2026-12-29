import { InMemoryRateLimiter } from "../../../../core/shared/infra/http/InMemoryRateLimiter";
import { prisma } from "../../../../core/shared/infra/prisma/prismaClient";
import { hasBarbershopSiteProfile } from "../../../[tenantSlug]/barbershop/site/siteProfiles";
import { saveWhatsappDelivery } from "../../../../modules/barbershop/infra/deposits/whatsappDelivery";
import { resolveFeaturedService } from "../../../../modules/barbershop/infra/content/PrismaBarbershopSiteProfileRepository";
import { buildCreateBarbershopAppointmentController } from "../../../../modules/barbershop/infra/container/buildCreateBarbershopAppointmentController";
import {
  validateCreateBarbershopAppointmentRequest,
} from "../../../../modules/barbershop/interface/http/validators/validateCreateBarbershopAppointmentRequest";

const createAppointmentRateLimiter = new InMemoryRateLimiter(10, 60_000);

function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");

  if (forwardedFor) {
    return forwardedFor.split(",")[0]?.trim() || "unknown";
  }

  return request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: Request): Promise<Response> {
  const clientIp = getClientIp(request);
  const rateLimit = createAppointmentRateLimiter.consume(clientIp);

  if (!rateLimit.allowed) {
    return Response.json(
      {
        message: "Too many appointment requests. Please try again later.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
          "X-RateLimit-Remaining": String(rateLimit.remaining),
        },
      },
    );
  }

  const contentType = request.headers.get("content-type") || "";

  if (!contentType.toLowerCase().includes("application/json")) {
    return Response.json(
      {
        message: "Content-Type must be application/json",
      },
      { status: 415 },
    );
  }

  let rawBody: unknown;

  try {
    rawBody = await request.json();
  } catch {
    return Response.json(
      {
        message: "Request body must be valid JSON",
      },
      { status: 400 },
    );
  }

  const validation = validateCreateBarbershopAppointmentRequest(rawBody);

  if (!validation.success) {
    return Response.json(
      {
        message: "Invalid appointment payload",
        errors: validation.errors,
      },
      { status: 400 },
    );
  }

  const service = resolveFeaturedService(validation.data.serviceName, validation.data.serviceCode);
  if (!service) {
    return Response.json({ message: "Servicio inválido" }, { status: 400 });
  }
  validation.data.serviceCode = service.name;
  validation.data.serviceName = service.name;
  validation.data.durationInMinutes = service.durationInMinutes;
  validation.data.priceInArs = service.priceInArs;

  // MG reserva siempre por /api/barbershop/mg/bookings. Esta ruta queda para Rufian.
  const tenant = await prisma.tenant.findUnique({
    where: { id: validation.data.tenantId },
    select: { slug: true },
  });

  if (tenant && hasBarbershopSiteProfile(tenant.slug)) {
    return Response.json(
      { message: "Esta barbería reserva desde su sitio nuevo. Recargá la página e intentá de nuevo." },
      { status: 410 },
    );
  }

  // Se rechaza después del 410 para que un pedido viejo de MG por transferencia reciba ese aviso.
  if (validation.data.paymentMethod === "transfer") {
    return Response.json(
      { message: "Invalid appointment payload", errors: ["paymentMethod must be 'cash' or 'mercadopago'"] },
      { status: 400 },
    );
  }

  const controller = await buildCreateBarbershopAppointmentController(validation.data.tenantId);
  const response = await controller.handle(validation.data);

  if (
    response.status === 201 &&
    response.body &&
    typeof response.body === "object" &&
    "appointmentId" in response.body &&
    typeof response.body.appointmentId === "string"
  ) {
    const created = response.body as {
      appointmentId: string;
      businessWhatsappSent: boolean;
      clientWhatsappSent: boolean;
    };
    await saveWhatsappDelivery(validation.data.tenantId, created.appointmentId, {
      businessWhatsappSent: created.businessWhatsappSent,
      clientWhatsappSent: created.clientWhatsappSent,
    });
  }

  return Response.json(response.body, {
    status: response.status,
    headers: {
      "X-RateLimit-Remaining": String(rateLimit.remaining),
    },
  });
}