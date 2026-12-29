import crypto from "crypto";
import { decrypt } from "../../../../../core/crypto/crypto-utils";
import { prisma } from "../../../../../core/shared/infra/prisma/prismaClient";
import { applyDayMercadoPagoStatus } from "../../../../../modules/barbershop/infra/deposits/dayMercadoPagoHold";
import { applyMercadoPagoPayment } from "../../../../../modules/barbershop/infra/deposits/depositService";
import { isMercadoPagoConfig } from "../../../../../modules/integrations/types";

export const dynamic = "force-dynamic";

interface MercadoPagoWebhookBody {
  type?: string;
  action?: string;
  data?: {
    id?: string | number;
  };
}

interface MercadoPagoPaymentResponse {
  id?: number;
  status?: string;
  external_reference?: string;
  transaction_amount?: number;
}

/**
 * Verifica `x-signature` de Mercado Pago cuando MERCADOPAGO_WEBHOOK_SECRET está configurado.
 * Sin secreto no se puede validar: se sigue confiando solo en la consulta directa a la API de pagos.
 */
function isSignatureValid(request: Request, paymentId: string): boolean {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret) return true;

  const signature = request.headers.get("x-signature") ?? "";
  const requestId = request.headers.get("x-request-id") ?? "";
  const parts = Object.fromEntries(
    signature.split(",").map((part) => {
      const [key, ...rest] = part.trim().split("=");
      return [key, rest.join("=")];
    }),
  ) as Record<string, string | undefined>;

  if (!parts.ts || !parts.v1) return false;

  const dataId = /^[a-z0-9]+$/i.test(paymentId) ? paymentId.toLowerCase() : paymentId;
  const manifest = `id:${dataId};request-id:${requestId};ts:${parts.ts};`;
  const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
  const received = Buffer.from(parts.v1, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");

  return received.length === expectedBuffer.length && crypto.timingSafeEqual(received, expectedBuffer);
}

function resolvePaymentId(request: Request, body: MercadoPagoWebhookBody): string | null {
  const url = new URL(request.url);
  const queryPaymentId = url.searchParams.get("data.id") || url.searchParams.get("id");
  const bodyPaymentId = body.data?.id;

  if (queryPaymentId) return queryPaymentId;
  if (typeof bodyPaymentId === "string") return bodyPaymentId;
  if (typeof bodyPaymentId === "number") return String(bodyPaymentId);
  return null;
}

function resolveAppointmentPaymentStatus(status?: string): "pending" | "paid" | "failed" {
  if (status === "approved") return "paid";
  if (["rejected", "cancelled", "refunded", "charged_back"].includes(status || "")) return "failed";
  return "pending";
}

async function fetchPaymentWithTenantToken(paymentId: string): Promise<{
  tenantId: string;
  payment: MercadoPagoPaymentResponse;
} | null> {
  const integrations = await prisma.tenantIntegration.findMany({
    where: { provider: "mercadopago" },
  });

  for (const integration of integrations) {
    if (!isMercadoPagoConfig(integration.config)) continue;

    const accessToken = decrypt(
      integration.config.accessToken.encrypted,
      integration.config.accessToken.iv,
      integration.config.accessToken.authTag,
    );

    const response = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) continue;

    const payment = (await response.json()) as MercadoPagoPaymentResponse;
    return { tenantId: integration.tenantId, payment };
  }

  return null;
}

export async function POST(request: Request): Promise<Response> {
  let body: MercadoPagoWebhookBody = {};

  try {
    body = (await request.json()) as MercadoPagoWebhookBody;
  } catch {
    body = {};
  }

  const paymentId = resolvePaymentId(request, body);

  if (!paymentId) {
    return Response.json({ received: true, message: "No payment id received" });
  }

  if (!isSignatureValid(request, paymentId)) {
    return Response.json({ message: "Invalid signature" }, { status: 401 });
  }

  const resolvedPayment = await fetchPaymentWithTenantToken(paymentId);

  if (!resolvedPayment?.payment.external_reference) {
    return Response.json({ received: true, message: "Payment not found" });
  }

  const newFlowAppointment = await prisma.barbershopAppointment.findFirst({
    where: {
      id: resolvedPayment.payment.external_reference,
      tenantId: resolvedPayment.tenantId,
      paymentMethod: "mercadopago",
      totalInArs: { not: null },
    },
    select: { id: true },
  });

  if (newFlowAppointment) {
    const result = await applyMercadoPagoPayment({
      tenantId: resolvedPayment.tenantId,
      appointmentId: newFlowAppointment.id,
      paymentId,
      providerStatus: resolvedPayment.payment.status ?? "unknown",
      amount: typeof resolvedPayment.payment.transaction_amount === "number" ? resolvedPayment.payment.transaction_amount : null,
    });
    return Response.json({ received: true, result });
  }

  const paymentStatus = resolveAppointmentPaymentStatus(resolvedPayment.payment.status);

  await applyDayMercadoPagoStatus({
    tenantId: resolvedPayment.tenantId,
    appointmentId: resolvedPayment.payment.external_reference,
    paymentStatus,
  });

  return Response.json({ received: true });
}
