import Link from "next/link";
import type { OrderPrimitives } from "../../../../modules/rotisserie/domain/entities/Order";
import { formatArs } from "./formatArs";
import { isOpenNow } from "./openingHours";
import { SiteFrame } from "./SiteFrame";
import type { RotisserieSiteProfile } from "./siteProfiles";
import { SITE_CONTAINER } from "./siteUi";

const PAYMENT_LABELS: Record<string, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
};

const FULFILLMENT_LABELS: Record<string, string> = {
  pickup: "Retiro en el local",
  delivery: "Delivery",
};

/** Código corto para que cliente y negocio nombren el pedido sin leer el id entero. */
export function shortOrderCode(orderId: string): string {
  return orderId.slice(-6).toUpperCase();
}

interface OrderConfirmationProps {
  profile: RotisserieSiteProfile;
  order: OrderPrimitives;
  cartaHref: string;
  legalBasePath: string;
}

export function OrderConfirmation({
  profile,
  order,
  cartaHref,
  legalBasePath,
}: OrderConfirmationProps): React.JSX.Element {
  const code = shortOrderCode(order.id);
  const subtotalInCents = order.totalInCents - order.deliveryFeeInCents;

  return (
    <SiteFrame
      profile={profile}
      cartaHref={cartaHref}
      legalBasePath={legalBasePath}
      isOpen={isOpenNow(profile.hours.ranges)}
    >
      <main className={`${SITE_CONTAINER} py-8 sm:py-12`}>
        <article className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-700">
            <svg
              className="h-6 w-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </div>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Pedido recibido · #{code}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
            ¡Gracias, {order.customerName}!
          </h1>
          <p className="mt-2 text-zinc-600">Ya lo tenemos. En un rato te escribimos por WhatsApp para confirmarlo.</p>

          <ul className="mt-6 divide-y divide-zinc-100 border-y border-zinc-100">
            {order.items.map((item) => (
              <li key={item.productId} className="flex items-center justify-between gap-4 py-3 text-sm">
                <span className="text-zinc-800">
                  <span className="font-semibold tabular-nums">{item.quantity}x</span> {item.productName}
                </span>
                <span className="tabular-nums text-zinc-700">{formatArs(item.lineTotalInCents)}</span>
              </li>
            ))}
          </ul>

          <dl className="mt-4 grid gap-1.5 text-sm">
            <div className="flex justify-between text-zinc-600">
              <dt>Subtotal</dt>
              <dd className="tabular-nums">{formatArs(subtotalInCents)}</dd>
            </div>
            <div className="flex justify-between text-zinc-600">
              <dt>Envío</dt>
              <dd className="tabular-nums">
                {order.deliveryFeeInCents > 0 ? formatArs(order.deliveryFeeInCents) : "Sin cargo"}
              </dd>
            </div>
            <div className="mt-1 flex justify-between border-t border-zinc-200 pt-2 text-base font-semibold text-zinc-900">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatArs(order.totalInCents)}</dd>
            </div>
          </dl>

          <dl className="mt-6 grid gap-3 rounded-xl bg-zinc-50 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Entrega</dt>
              <dd className="mt-1 text-zinc-800">
                {FULFILLMENT_LABELS[order.fulfillmentType] ?? order.fulfillmentType}
                <span className="block text-zinc-600">{order.deliveryAddress ?? profile.address.label}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Pago</dt>
              <dd className="mt-1 text-zinc-800">{PAYMENT_LABELS[order.paymentMethod] ?? order.paymentMethod}</dd>
            </div>
            {order.notes ? (
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Aclaraciones</dt>
                <dd className="mt-1 text-zinc-800">{order.notes}</dd>
              </div>
            ) : null}
          </dl>

          <Link
            href={cartaHref}
            className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-xl bg-zinc-900 px-5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 sm:w-auto sm:px-8"
          >
            Volver a la carta
          </Link>

          <p className="mt-4 text-xs text-zinc-400">Referencia completa: {order.id}</p>
        </article>
      </main>
    </SiteFrame>
  );
}
