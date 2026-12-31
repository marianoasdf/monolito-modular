"use client";

import { useEffect } from "react";
import { FeaturedBarbershopService } from "../../../../modules/barbershop/domain/entities/BarbershopSiteProfile";
import { computeDeposit } from "../../../../modules/barbershop/domain/booking/depositRules";
import { formatDuration, formatPrice } from "./format";
import { LevelMeter } from "./LevelMeter";
import type { BarbershopSiteProfile } from "./siteProfiles";

export const BOOKING_FORM_ID = "mg-booking-form";

interface BookingSummaryProps {
  profile: BarbershopSiteProfile;
  service: FeaturedBarbershopService | undefined;
  slotLabel: string | undefined;
  /** Fecha elegida, p. ej. "Hoy" o "Viernes 18 de diciembre". */
  dateText: string;
  requiresDeposit: boolean;
  /** Texto de lo que falta ("Elegí un horario"); vacío si se puede reservar. */
  missing: string;
  isSubmitting: boolean;
  blocked: boolean;
  /** Pago de Mercado Pago abierto: el pie guía a seguir, no a elegir otro horario. */
  paymentCue?: { untilLabel: string } | null;
}

function buttonLabel({ service, missing, isSubmitting, requiresDeposit, paymentCue }: BookingSummaryProps): string {
  if (paymentCue) return "Ir al pago";
  if (isSubmitting) return "Reservando...";
  if (missing) return missing;
  if (!service) return "Reservar";
  return requiresDeposit ? "Pedir turno con seña" : "Reservar";
}

/** Monto principal del resumen: la seña en fechas con seña, el total en el resto. */
function headlineAmount({ service, requiresDeposit }: BookingSummaryProps): string {
  if (!service) return "—";
  return formatPrice(requiresDeposit ? computeDeposit(service.priceInArs).depositInArs : service.priceInArs);
}

function goToPayment(event: React.MouseEvent<HTMLButtonElement>): void {
  event.preventDefault();
  document.getElementById("mg-payment-brick")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function missingTargetId(missing: string): string | null {
  if (missing === "Elegí qué te hacés") return "mg-step-service";
  if (missing === "Elegí un horario") return "mg-step-slots";
  if (missing === "Completá tu nombre") return "mg-customer-name";
  if (missing === "Completá tu celular") return "mg-customer-phone";
  if (missing === "Elegí cómo pagás") return "mg-step-pay";
  return null;
}

function goToMissing(missing: string): void {
  const id = missingTargetId(missing);
  if (!id) return;
  const target = document.getElementById(id);
  target?.scrollIntoView({ behavior: "smooth", block: "center" });
  if (target instanceof HTMLInputElement) target.focus({ preventScroll: true });
}

function SubmitButton(props: BookingSummaryProps): React.JSX.Element {
  const needsStep = Boolean(props.missing) && !props.paymentCue;
  const inactive = !props.paymentCue && (props.isSubmitting || props.blocked);

  return (
    <button
      type={props.paymentCue || needsStep ? "button" : "submit"}
      form={props.paymentCue || needsStep ? undefined : BOOKING_FORM_ID}
      aria-disabled={inactive}
      onClick={(event) => {
        if (props.paymentCue) {
          goToPayment(event);
          return;
        }
        if (needsStep) {
          event.preventDefault();
          goToMissing(props.missing);
          return;
        }
        if (inactive) event.preventDefault();
      }}
      className={`h-[52px] min-w-0 flex-1 rounded-xl bg-white px-5 text-base font-semibold text-mg-piso lg:w-full lg:flex-none ${
        inactive ? "cursor-not-allowed opacity-55" : ""
      } focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}
    >
      <span className="block truncate">{buttonLabel(props)}</span>
    </button>
  );
}

/** Tarjeta flotante abajo, en celular y tablet. Guía el próximo paso desde el inicio. */
export function SummaryBar(props: BookingSummaryProps): React.JSX.Element {
  const { service, slotLabel, profile } = props;
  const label = service ? (profile.services[service.name]?.label ?? service.name) : "";

  useEffect(() => {
    const root = document.querySelector(".bs-root");
    if (!(root instanceof HTMLElement)) return;

    const media = window.matchMedia("(max-width: 1023px)");
    const syncSpace = (): void => {
      root.style.paddingBottom = media.matches ? "calc(8.5rem + env(safe-area-inset-bottom))" : "";
    };

    syncSpace();
    media.addEventListener("change", syncSpace);
    return () => {
      media.removeEventListener("change", syncSpace);
      root.style.paddingBottom = "";
    };
  }, []);

  return (
    <div
      className="mg-summary-bar fixed inset-x-0 bottom-0 z-30 lg:hidden"
      style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto w-full max-w-[640px] px-4 sm:px-6">
        <div
          className="rounded-2xl bg-mg-piso px-4 pb-3 pt-3 text-white"
          role="region"
          aria-label="Resumen del turno"
        >
          <div className="grid gap-2.5">
            <div className="truncate text-sm text-[#cfd2d7]">
              {props.paymentCue
                ? `Continuá el pago${props.paymentCue.untilLabel ? ` hasta ${props.paymentCue.untilLabel}` : ""}`
                : service
                  ? `${label}${slotLabel ? ` · ${props.dateText} ${slotLabel}` : ""}`
                  : slotLabel
                    ? `${props.dateText} ${slotLabel}`
                    : "Elegí qué te hacés"}
            </div>
            <div className="flex items-center gap-3">
              {service && !props.paymentCue ? (
                <div className="flex min-w-0 flex-col gap-0.5 text-sm" aria-live="polite">
                  <span className="whitespace-nowrap">
                    <LevelMeter durationInMinutes={service.durationInMinutes} onDark />{" "}
                    <span className="tabular-nums">{formatDuration(service.durationInMinutes)}</span>
                  </span>
                  <span className="text-lg font-semibold tabular-nums">
                    {props.requiresDeposit ? `Seña ${headlineAmount(props)}` : headlineAmount(props)}
                  </span>
                </div>
              ) : null}
              <SubmitButton {...props} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Tarjeta "Tu turno", fija a la derecha en computadora. */
export function SummaryCard(props: BookingSummaryProps): React.JSX.Element {
  const { service, slotLabel, profile } = props;

  return (
    <aside
      className="sticky top-5 hidden gap-3.5 rounded-2xl bg-mg-piso p-5 text-white lg:grid"
      aria-label="Resumen del turno"
    >
      <h3 className="text-lg font-semibold [font-stretch:110%]">Tu turno</h3>
      <div className="text-[15px] font-semibold">
        {props.paymentCue ? "Pago pendiente" : service ? (profile.services[service.name]?.label ?? service.name) : "Elegí qué te hacés"}
      </div>
      <div className="text-[15px] text-[#cfd2d7]">
        {props.paymentCue ? (
          `Continuá el pago${props.paymentCue.untilLabel ? ` hasta ${props.paymentCue.untilLabel}` : ""}. Si se vence, el horario vuelve a quedar libre.`
        ) : slotLabel ? (
          <>
            {props.dateText}, <b className="tabular-nums text-white">{slotLabel}</b>
          </>
        ) : (
          "Elegí un horario"
        )}
      </div>
      {service && !props.paymentCue ? (
        <div className="text-[15px] text-[#cfd2d7]">
          <LevelMeter durationInMinutes={service.durationInMinutes} onDark />{" "}
          <span className="tabular-nums">{formatDuration(service.durationInMinutes)}</span>
        </div>
      ) : null}
      {props.paymentCue ? null : (
      <div className="grid gap-1.5 border-t border-[#33363c] pt-3" aria-live="polite">
        <div className="flex items-baseline justify-between">
          <span>Total</span>
          <b className={`font-semibold tabular-nums ${props.requiresDeposit ? "text-lg" : "text-[26px]"}`}>
            {service ? formatPrice(service.priceInArs) : "—"}
          </b>
        </div>
        {props.requiresDeposit && service ? (
          <>
            <div className="flex items-baseline justify-between">
              <span>Seña (50%)</span>
              <b className="text-[26px] font-semibold tabular-nums">{headlineAmount(props)}</b>
            </div>
            <div className="flex items-baseline justify-between text-sm text-[#cfd2d7]">
              <span>Resto en el local</span>
              <span className="tabular-nums">{formatPrice(computeDeposit(service.priceInArs).remainderInArs)}</span>
            </div>
          </>
        ) : null}
      </div>
      )}
      <SubmitButton {...props} />
    </aside>
  );
}
