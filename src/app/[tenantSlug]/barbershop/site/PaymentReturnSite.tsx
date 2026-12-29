import Link from "next/link";
import { prisma } from "../../../../core/shared/infra/prisma/prismaClient";
import { buildGetBarbershopSiteProfileService } from "../../../../modules/barbershop/infra/container/buildGetBarbershopSiteProfileService";
import {
  expectedMercadoPagoAmount,
  expireStaleHolds,
  isMercadoPagoPayable,
} from "../../../../modules/barbershop/infra/deposits/depositService";
import { MercadoPagoPaymentBrick } from "../MercadoPagoPaymentBrick";
import { AutoRefresh } from "./AutoRefresh";
import { BusinessWhatsappAlert } from "./BusinessWhatsappAlert";
import { formatPrice } from "./format";
import { SiteFrame } from "./SiteFrame";
import { FOCUS_RING } from "./siteUi";
import { resolveBarbershopSiteProfile } from "./siteProfiles";

interface PaymentReturnSiteProps {
  tenantId: string;
  tenantSlug: string;
  /** Resultado que informa la URL de retorno. Solo es una pista: el estado real sale de la base. */
  paymentResult: string;
  appointmentId?: string;
  homeHref: string;
}

type RealState = "approved" | "pending" | "failed" | "unknown";

/** Pantalla de regreso de Mercado Pago de MG Barber. Nunca da por aprobado un pago solo por la URL. */
export async function PaymentReturnSite({
  tenantId,
  tenantSlug,
  paymentResult: _paymentResult,
  appointmentId,
  homeHref,
}: PaymentReturnSiteProps): Promise<React.JSX.Element | null> {
  const profile = resolveBarbershopSiteProfile(tenantSlug);
  const site = await buildGetBarbershopSiteProfileService().execute({ tenantSlug });
  if (!profile || !site) return null;

  await expireStaleHolds(tenantId);
  const appointment = appointmentId
    ? await prisma.barbershopAppointment.findFirst({
        where: { id: appointmentId, tenantId, paymentMethod: "mercadopago" },
      })
    : null;

  let state: RealState = "unknown";
  if (appointment) {
    const paid = appointment.paymentStatus === "paid" || appointment.paymentStatus === "deposit_paid";
    const released = ["expired", "cancelled"].includes(appointment.depositStatus ?? "") || appointment.status === "CANCELLED";
    state = paid ? "approved" : released || appointment.paymentStatus === "failed" ? "failed" : "pending";
  }

  const payable = appointment ? isMercadoPagoPayable(appointment) : false;
  const amount = appointment ? expectedMercadoPagoAmount(appointment) ?? site.featuredServices.find((item) => item.name === appointment.serviceCode)?.priceInArs ?? null : null;
  const isDeposit = Boolean(appointment?.depositRequired);

  let eyebrow = "Pago";
  let title = "No encontramos el turno.";
  let message = "Si pagaste, escribime por WhatsApp y lo reviso.";

  if (state === "approved") {
    eyebrow = "Pago aprobado";
    title = isDeposit ? "Seña confirmada, turno reservado." : "Pago acreditado, turno reservado.";
    message = isDeposit
      ? "La seña se descuenta del total el día del turno. El resto se paga en el local."
      : "El pago quedó acreditado. Te espero en el horario reservado.";
  } else if (state === "pending") {
    eyebrow = "Pago pendiente";
    title = payable ? "Seguí el pago acá." : "Estoy esperando la confirmación.";
    message = payable
      ? "Si saliste de la app de Mercado Pago, completá el pago en esta pantalla mientras el horario siga guardado."
      : "Mercado Pago todavía no me confirmó el pago. Esta pantalla se actualiza sola.";
  } else if (state === "failed") {
    eyebrow = "Pago no confirmado";
    title = payable ? "El pago no se pudo confirmar." : "El horario ya no está guardado.";
    message = payable
      ? "Podés intentar pagar de nuevo el mismo turno."
      : "Pasó el plazo o se canceló la reserva. Elegí otro horario o escribime por WhatsApp.";
  }

  const showRetry = appointment && amount !== null && payable && state !== "approved";

  return (
    <SiteFrame profile={profile} description={site.description} mapsUrl={site.mapsUrl} whatsAppUrl={site.whatsAppUrl}>
      {(state === "pending" && !showRetry) ||
      (state === "approved" && (appointment?.clientWhatsappSent == null || appointment?.businessWhatsappSent == null)) ? (
        <AutoRefresh />
      ) : null}
      <div className="mx-auto w-full max-w-[640px] px-4 py-8 sm:px-6">
        <section className="grid gap-3.5 rounded-2xl border border-mg-linea bg-white p-[22px]" aria-live="polite">
          <p className="text-sm font-semibold text-mg-grafito">{eyebrow}</p>
          <h2 className="text-2xl font-semibold [font-stretch:115%]">{title}</h2>
          {state === "approved" && appointment?.businessWhatsappSent === false ? (
            <BusinessWhatsappAlert whatsAppUrl={site.whatsAppUrl} />
          ) : null}
          <p className="text-mg-grafito">{message}</p>
          {state === "approved" && appointment?.totalInArs ? (
            <div className="flex justify-between gap-2.5 rounded-xl bg-mg-pared px-3.5 py-3">
              <span>{profile.services[appointment.serviceCode]?.label ?? appointment.serviceCode}</span>
              <b className="tabular-nums">{formatPrice(appointment.totalInArs)}</b>
            </div>
          ) : null}
          {showRetry && appointment && amount !== null ? (
            <MercadoPagoPaymentBrick
              tenantId={tenantId}
              tenantSlug={tenantSlug}
              appointmentId={appointment.id}
              serviceName={appointment.serviceCode}
              priceInArs={amount}
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Link
              className={`inline-flex min-h-[44px] items-center justify-center rounded-xl bg-mg-piso px-4 text-[15px] font-semibold text-white no-underline ${FOCUS_RING}`}
              href={homeHref}
            >
              Volver al inicio
            </Link>
            <a
              className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-mg-linea bg-white px-4 text-[15px] font-semibold text-mg-piso no-underline ${FOCUS_RING}`}
              href={site.whatsAppUrl}
              rel="noreferrer"
              target="_blank"
            >
              Escribir por WhatsApp
            </a>
          </div>
        </section>
      </div>
    </SiteFrame>
  );
}
