import { expireStaleHolds } from "../../../../../modules/barbershop/infra/deposits/depositService";

export const dynamic = "force-dynamic";

/**
 * Vencimiento manual, protegido con `Authorization: Bearer $CRON_SECRET`.
 * No está programado: las retenciones de Mercado Pago vencen al consultar disponibilidad,
 * reservar, ver el estado o abrir el panel. No agregar un cron solo para pegarle a esta ruta.
 */
async function handle(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ message: "CRON_SECRET no configurado" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ message: "No autorizado" }, { status: 401 });
  }

  const result = await expireStaleHolds(null);
  return Response.json({ expired: result.expired.length, confirmed: result.confirmed.length });
}

export const GET = handle;
export const POST = handle;
