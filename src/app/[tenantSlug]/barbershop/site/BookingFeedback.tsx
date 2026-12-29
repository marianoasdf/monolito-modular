"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MercadoPagoPaymentBrick } from "../MercadoPagoPaymentBrick";
import { formatPrice } from "./format";
import { FOCUS_RING } from "./siteUi";
import type { BarbershopSiteProfile } from "./siteProfiles";
import { bookingWhatsappNotice } from "../../../../modules/barbershop/domain/booking/bookingWhatsappNotice";
import { BusinessWhatsappAlert } from "./BusinessWhatsappAlert";
import type { BookingReservation, BookingSubmitState } from "./useAppointmentBooking";

interface BookingFeedbackProps {
  tenantId: string;
  tenantSlug: string;
  profile: BarbershopSiteProfile;
  submitState: BookingSubmitState;
  reservation: BookingReservation | undefined;
  whatsAppUrl: string;
  bankTransfer: { alias: string; cbu: string; holder: string } | null;
  /** Mientras el pago del día está abierto, o cuando esa retención ya venció. */
  onDayPayment?: (update: { startsAt: string; holdExpiresAt: string | null; expired: boolean } | null) => void;
}

interface BookingStatus {
  depositStatus: string | null;
  paymentStatus: string;
  bookingStatus?: string;
  holdExpiresAt: string | null;
  businessWhatsappSent: boolean | null;
  clientWhatsappSent: boolean | null;
  transfer: { alias: string; cbu: string; holder: string } | null;
}

const MANUAL_STATUS_RETRIES = 3;
const MANUAL_STATUS_RETRY_MS = 6000;
const MANUAL_STATUS_TIMEOUT_MS = 9000;

function timeLabel(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("es-AR", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date(iso));
}

function DetailRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="rounded-xl border border-mg-linea bg-mg-pared py-2 pl-3 pr-3">
      <span className="block text-xs text-mg-grafito">{label}</span>
      <b className="break-all">{value}</b>
    </div>
  );
}

function selectNode(node: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** En el celular `clipboard.writeText` falla fuera de HTTPS, sin foco o dentro de WhatsApp. */
function copyWithField(value: string): boolean {
  const field = document.createElement("textarea");
  field.value = value;
  field.contentEditable = "true";
  field.readOnly = false;
  field.style.position = "fixed";
  field.style.top = "0";
  field.style.left = "0";
  field.style.width = "2em";
  field.style.height = "2em";
  field.style.padding = "0";
  field.style.border = "none";
  field.style.outline = "none";
  field.style.boxShadow = "none";
  field.style.background = "transparent";
  field.style.opacity = "0.01";
  field.style.fontSize = "16px";
  document.body.appendChild(field);
  field.focus({ preventScroll: true });
  field.select();
  try {
    field.setSelectionRange(0, value.length);
  } catch {
    selectNode(field);
  }
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  document.body.removeChild(field);
  return copied;
}

function copyVisibleValue(node: HTMLElement | null, value: string): boolean {
  if (node) {
    selectNode(node);
    try {
      if (document.execCommand("copy")) return true;
    } catch {
      // Sigue con el campo temporal.
    }
  }
  return copyWithField(value);
}

function CopyRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  const valueRef = useRef<HTMLElement>(null);

  function markCopied(ok: boolean): void {
    setCopied(ok);
    if (ok) {
      window.getSelection()?.removeAllRanges();
      setTimeout(() => setCopied(false), 1500);
      return;
    }
    if (valueRef.current) selectNode(valueRef.current);
  }

  function copy(): void {
    let synced = false;
    try {
      synced = copyVisibleValue(valueRef.current, value);
    } catch {
      synced = false;
    }
    if (synced) {
      markCopied(true);
      return;
    }
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).then(
        () => markCopied(true),
        () => markCopied(false),
      );
      return;
    }
    markCopied(false);
  }

  return (
    <div className="flex items-center justify-between gap-2.5 rounded-xl border border-mg-linea bg-mg-pared py-2 pl-3 pr-2">
      <span className="min-w-0">
        <span className="block text-xs text-mg-grafito">{label}</span>
        <b ref={valueRef} className="break-all select-text">{value}</b>
      </span>
      <button
        type="button"
        onClick={copy}
        className={`min-h-11 flex-none touch-manipulation rounded-[10px] border border-mg-linea bg-white px-3.5 text-sm font-semibold ${FOCUS_RING}`}
      >
        {copied ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

export function BookingFeedback({
  tenantId,
  tenantSlug,
  profile,
  submitState,
  reservation,
  whatsAppUrl,
  bankTransfer,
  onDayPayment,
}: BookingFeedbackProps): React.JSX.Element | null {
  const [status, setStatus] = useState<BookingStatus | null>(null);
  const [statusLoadFailed, setStatusLoadFailed] = useState(false);
  const appointmentId = reservation?.appointmentId;

  const refresh = useCallback(async (): Promise<boolean> => {
    if (!appointmentId) return false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), MANUAL_STATUS_TIMEOUT_MS);
    try {
      const response = await fetch(`/api/barbershop/mg/booking-status?appointmentId=${encodeURIComponent(appointmentId)}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) return false;
      setStatus((await response.json()) as BookingStatus);
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }, [appointmentId]);

  const retryManualStatus = reservation?.method === "cash" || reservation?.method === "transfer";

  useEffect(() => {
    setStatus(null);
    setStatusLoadFailed(false);
    if (!appointmentId) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let finishWait: (() => void) | undefined;
    const wait = (ms: number): Promise<void> =>
      new Promise((resolve) => {
        finishWait = resolve;
        retryTimer = setTimeout(resolve, ms);
      });
    const load = async (): Promise<void> => {
      const retries = retryManualStatus ? MANUAL_STATUS_RETRIES : 0;
      for (let attempt = 0; attempt <= retries; attempt += 1) {
        if (cancelled) return;
        if (await refresh()) return;
        if (attempt < retries) await wait(MANUAL_STATUS_RETRY_MS);
      }
      if (!cancelled) setStatusLoadFailed(true);
    };
    void load();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      finishWait?.();
    };
  }, [appointmentId, refresh, retryManualStatus]);

  const depositStatus = status?.depositStatus ?? null;
  const mercadoPagoDepositPending = depositStatus === "pending_payment";
  const dayMercadoPagoOpen = Boolean(
    reservation &&
      !reservation.depositRequired &&
      reservation.method === "mercadopago" &&
      status?.paymentStatus !== "paid" &&
      status?.bookingStatus !== "CANCELLED",
  );

  const businessWhatsappSent = status?.businessWhatsappSent ?? reservation?.businessWhatsappSent ?? null;
  const clientWhatsappSent = status?.clientWhatsappSent ?? reservation?.clientWhatsappSent ?? null;
  const mercadoPagoPaid =
    reservation?.method === "mercadopago" &&
    (status?.paymentStatus === "paid" || status?.paymentStatus === "deposit_paid" || depositStatus === "confirmed");
  const waitingPaidWhatsapp = Boolean(mercadoPagoPaid && clientWhatsappSent === null);

  // Mercado Pago sigue consultando el estado real mientras el pago o el WhatsApp estén pendientes.
  useEffect(() => {
    if (!mercadoPagoDepositPending && !dayMercadoPagoOpen && !waitingPaidWhatsapp) return;
    const timer = setInterval(() => void refresh(), 8000);
    return () => clearInterval(timer);
  }, [mercadoPagoDepositPending, dayMercadoPagoOpen, waitingPaidWhatsapp, refresh]);

  useEffect(() => {
    if (!dayMercadoPagoOpen) return;
    const iso = status?.holdExpiresAt ?? reservation?.holdExpiresAt;
    if (!iso) return;
    const delay = new Date(iso).getTime() - Date.now();
    const timer = setTimeout(() => void refresh(), Math.max(delay, 0) + 500);
    return () => clearTimeout(timer);
  }, [dayMercadoPagoOpen, status?.holdExpiresAt, reservation?.holdExpiresAt, refresh]);

  useEffect(() => {
    if (!onDayPayment) return;
    if (!reservation || reservation.depositRequired || reservation.method !== "mercadopago") {
      onDayPayment(null);
      return;
    }
    onDayPayment({
      startsAt: reservation.startsAt,
      holdExpiresAt: status?.holdExpiresAt ?? reservation.holdExpiresAt ?? null,
      expired: status?.bookingStatus === "CANCELLED",
    });
  }, [onDayPayment, reservation, status?.bookingStatus, status?.holdExpiresAt]);

  if (submitState.kind === "error") {
    return (
      <div role="alert" className="grid gap-1 rounded-2xl border border-mg-error bg-white p-4 text-mg-error">
        <strong>{submitState.message}</strong>
        {submitState.errors && submitState.errors.length > 0 ? (
          <ul className="list-disc pl-5 text-sm">
            {submitState.errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  if (submitState.kind !== "success" || !reservation) return null;

  const serviceLabel = profile.services[reservation.serviceName]?.label ?? reservation.serviceName;
  const deposit = reservation.depositAmountInArs;
  const whenText = `${reservation.dateLabel}, ${reservation.slotLabel}`;
  const expiry = timeLabel(status?.holdExpiresAt ?? null);

  const dayMercadoPagoPending =
    !reservation.depositRequired &&
    reservation.method === "mercadopago" &&
    status?.paymentStatus !== "paid" &&
    status?.bookingStatus !== "CANCELLED";
  const businessWhatsappDue = !dayMercadoPagoPending;
  const clientConfirmationExpected =
    !reservation.depositRequired &&
    (reservation.method !== "mercadopago" || status?.paymentStatus === "paid");
  const notice = bookingWhatsappNotice({
    whatsappDue: businessWhatsappDue,
    businessSent: businessWhatsappSent,
    clientSent: clientWhatsappSent,
    clientConfirmationExpected,
  });

  let title = `Listo, te espero ${reservation.dateLabel.toLowerCase()} a las ${reservation.slotLabel}.`;
  let message = notice.reservationLine ?? "La reserva quedó hecha.";
  let body: React.JSX.Element | null = null;

  if (reservation.depositRequired) {
    if (depositStatus === "confirmed") {
      title = "Seña confirmada, turno reservado";
      message = `Te espero ${whenText}. La seña se descuenta del total ese día.`;
    } else if (depositStatus === "expired" || depositStatus === "cancelled") {
      title = depositStatus === "expired" ? "La reserva venció" : "Reserva cancelada";
      message = "El horario quedó libre. Elegí otro horario o escribime por WhatsApp.";
    } else if (reservation.method === "mercadopago") {
      title = "Turno pedido, falta la seña";
      message = `Pagá ${deposit !== null ? formatPrice(deposit) : "la seña"} ahora para reservar${expiry ? `. Te guardo el horario hasta ${expiry}` : ""}. Sin la seña confirmada, el turno no queda reservado.`;
      body = (
        <MercadoPagoPaymentBrick
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          appointmentId={reservation.appointmentId}
          serviceName={reservation.serviceName}
          priceInArs={deposit ?? reservation.totalInArs}
        />
      );
    } else if (reservation.method === "transfer") {
      title = "Turno pedido, falta la seña";
      const transferReady = Boolean(status?.transfer);
      const transferFailed = !transferReady && (statusLoadFailed || status !== null);
      message = transferReady
        ? "El turno se confirma cuando vea la seña. Estos son los datos para tu transferencia:"
        : "El turno se confirma cuando vea la seña.";
      body = status?.transfer ? (
        <div className="grid gap-2">
          <DetailRow label="Importe exacto" value={deposit !== null ? formatPrice(deposit) : ""} />
          <CopyRow label="Alias" value={status.transfer.alias} />
          <CopyRow label="CVU" value={status.transfer.cbu} />
          <DetailRow label="Titular" value={status.transfer.holder} />
        </div>
      ) : transferFailed ? (
        <p>No se pudieron cargar los datos. Igualmente te llegan por WhatsApp.</p>
      ) : (
        <p>Cargando los datos de transferencia…</p>
      );
    } else {
      title = "Turno pedido, falta la seña";
      message = "La seña se entrega en el local. Escribime por WhatsApp para coordinar. El turno se confirma cuando reciba la seña.";
      body =
        clientWhatsappSent === false ? (
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noreferrer"
            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl bg-mg-piso px-4 text-[15px] font-semibold text-white ${FOCUS_RING}`}
          >
            Escribir por WhatsApp
          </a>
        ) : null;
    }
  } else if (reservation.method === "mercadopago") {
    const dayHold = timeLabel(status?.holdExpiresAt ?? reservation.holdExpiresAt ?? null);
    if (status?.paymentStatus === "paid") {
      title = "Pago acreditado, turno reservado";
      message = clientWhatsappSent
        ? `Te espero ${whenText}. Te llega la confirmación por WhatsApp.`
        : `Te espero ${whenText}.`;
    } else if (status?.bookingStatus === "CANCELLED") {
      title = "La reserva venció";
      message = "El horario quedó libre. Elegí otro horario o escribime por WhatsApp.";
    } else if (status?.paymentStatus === "failed") {
      title = "El pago no se acreditó";
      message = dayHold
        ? `El horario sigue guardado hasta ${dayHold}. Podés intentar de nuevo.`
        : "Podés intentar de nuevo. El horario sigue guardado.";
      body = (
        <MercadoPagoPaymentBrick
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          appointmentId={reservation.appointmentId}
          serviceName={reservation.serviceName}
          priceInArs={reservation.totalInArs}
        />
      );
    } else {
      title = "Falta el pago";
      message = dayHold
        ? `Te guardo el horario hasta ${dayHold}. El turno queda confirmado cuando el pago se acredita.`
        : "Completá el pago para confirmar el turno.";
      body = (
        <MercadoPagoPaymentBrick
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          appointmentId={reservation.appointmentId}
          serviceName={reservation.serviceName}
          priceInArs={reservation.totalInArs}
        />
      );
    }
  } else if (reservation.method === "transfer" && bankTransfer) {
    body = (
      <div className="grid gap-2">
        <p>El turno quedó reservado. Estos son los datos para tu transferencia:</p>
        <CopyRow label="Alias" value={bankTransfer.alias} />
        <CopyRow label="CVU" value={bankTransfer.cbu} />
        <DetailRow label="Titular" value={bankTransfer.holder} />
      </div>
    );
  }

  return (
    <section className="grid gap-3.5 rounded-2xl border border-mg-linea bg-white p-[22px]" aria-live="polite">
      <h2 className="text-2xl font-semibold [font-stretch:115%]">{title}</h2>
      {notice.askBusiness && reservation.method !== "mercadopago" ? (
        <BusinessWhatsappAlert whatsAppUrl={whatsAppUrl} />
      ) : null}
      <p className="text-mg-grafito">{message}</p>
      <div className="grid gap-1.5 rounded-xl bg-mg-pared px-3.5 py-3">
        <div className="flex items-baseline justify-between gap-2.5">
          <span>{serviceLabel}</span>
          <b className={`font-semibold tabular-nums ${reservation.depositRequired ? "text-lg" : ""}`}>
            {formatPrice(reservation.totalInArs)}
          </b>
        </div>
        {reservation.depositRequired && deposit !== null ? (
          <div className="grid gap-1.5 border-t border-mg-linea pt-3">
            <div className="flex items-baseline justify-between gap-2.5">
              <span>Seña (50%)</span>
              <b className="text-[26px] font-semibold tabular-nums">{formatPrice(deposit)}</b>
            </div>
            <div className="flex items-baseline justify-between gap-2.5 text-sm text-mg-grafito">
              <span>Resto en el local</span>
              <span className="tabular-nums">{formatPrice(reservation.totalInArs - deposit)}</span>
            </div>
          </div>
        ) : null}
      </div>
      {body}
    </section>
  );
}
