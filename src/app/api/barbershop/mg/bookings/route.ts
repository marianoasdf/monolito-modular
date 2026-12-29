import { InMemoryRateLimiter } from "../../../../../core/shared/infra/http/InMemoryRateLimiter";
import { prisma } from "../../../../../core/shared/infra/prisma/prismaClient";
import { hasBarbershopSiteProfile } from "../../../../[tenantSlug]/barbershop/site/siteProfiles";
import { DepositMethod } from "../../../../../modules/barbershop/domain/booking/depositRules";
import { DepositServiceError, createBooking } from "../../../../../modules/barbershop/infra/deposits/depositService";

export const dynamic = "force-dynamic";

const rateLimiter = new InMemoryRateLimiter(10, 60_000);

const METHODS: readonly DepositMethod[] = ["mercadopago", "transfer", "cash"];

function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : undefined;
}

export async function POST(request: Request): Promise<Response> {
  const limit = rateLimiter.consume(clientIp(request));
  if (!limit.allowed) {
    return Response.json(
      { message: "Demasiados intentos. Probá de nuevo en un rato." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ message: "El cuerpo debe ser JSON" }, { status: 400 });
  }
  if (typeof raw !== "object" || raw === null) return Response.json({ message: "Cuerpo inválido" }, { status: 400 });
  const body = raw as Record<string, unknown>;

  const tenantSlug = text(body.tenantSlug, 80) ?? "";
  if (!hasBarbershopSiteProfile(tenantSlug)) return Response.json({ message: "Tenant no habilitado" }, { status: 404 });

  const tenant = await prisma.tenant.findUnique({ where: { slug: tenantSlug }, select: { id: true } });
  if (!tenant) return Response.json({ message: "Tenant no encontrado" }, { status: 404 });

  const customerFullName = text(body.customerFullName, 120);
  const customerPhoneNumber = text(body.customerPhoneNumber, 40);
  const serviceName = text(body.serviceName, 40);
  const startsAtRaw = text(body.startsAt, 40);
  const method = METHODS.find((item) => item === body.method);
  const startsAt = startsAtRaw ? new Date(startsAtRaw) : null;

  if (!customerFullName || !customerPhoneNumber || !serviceName || !startsAt || Number.isNaN(startsAt.getTime()) || !method) {
    return Response.json({ message: "Faltan datos o son inválidos" }, { status: 400 });
  }

  try {
    const result = await createBooking({
      tenantId: tenant.id,
      tenantSlug,
      customerFullName,
      customerPhoneNumber,
      serviceName,
      startsAt,
      method,
      notes: text(body.notes, 300),
    });
    return Response.json({ ...result, tenantId: tenant.id }, { status: 201 });
  } catch (error) {
    if (error instanceof DepositServiceError) {
      return Response.json({ message: error.message, code: error.code }, { status: error.httpStatus });
    }
    console.error("mg booking failed", error);
    return Response.json({ message: "No se pudo crear la reserva" }, { status: 500 });
  }
}
