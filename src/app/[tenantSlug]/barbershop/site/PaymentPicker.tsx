"use client";

import { useState } from "react";
import { formatPrice } from "./format";
import type { BookingPaymentChoice, BookingPaymentMethod } from "./useAppointmentBooking";
import { RadioDot } from "./ServicePicker";
import { FIELD_CLASS, FOCUS_RING, optionClass, STEP_TITLE } from "./siteUi";

interface PaymentPickerProps {
  value: BookingPaymentChoice;
  notes: string;
  requiresDeposit: boolean;
  transferAvailable: boolean;
  cashDepositAvailable: boolean;
  depositInArs: number | null;
  onChange: (method: BookingPaymentMethod) => void;
  onNotesChange: (value: string) => void;
}

interface Option {
  method: BookingPaymentMethod;
  title: string;
  detail: string;
}

export function PaymentPicker({
  value,
  notes,
  requiresDeposit,
  transferAvailable,
  cashDepositAvailable,
  depositInArs,
  onChange,
  onNotesChange,
}: PaymentPickerProps): React.JSX.Element {
  const [noteOpen, setNoteOpen] = useState(notes.length > 0);
  const seña = depositInArs !== null ? formatPrice(depositInArs) : "el 50%";

  const options: Option[] = requiresDeposit
    ? [
        ...(transferAvailable
          ? [{ method: "transfer" as const, title: "Transferencia", detail: `Seña de ${seña} por transferencia` }]
          : []),
        { method: "mercadopago", title: "Mercado Pago", detail: `Seña de ${seña} con tarjeta o app de Mercado Pago` },
        ...(cashDepositAvailable
          ? [{ method: "cash" as const, title: "Efectivo", detail: `Entregás la seña de ${seña} en el local` }]
          : []),
      ]
    : [
        ...(transferAvailable
          ? [{ method: "transfer" as const, title: "Transferencia", detail: "Alias y CVU para transferir" }]
          : []),
        {
          method: "mercadopago",
          title: "Mercado Pago",
          detail: "Tarjeta o app de Mercado Pago",
        },
        { method: "cash", title: "Efectivo", detail: transferAvailable ? "En el local" : "Efectivo o transferencia" },
      ];

  return (
    <section aria-labelledby="mg-step-pay">
      <h2 id="mg-step-pay" className={STEP_TITLE}>
        {requiresDeposit ? "¿Cómo pagás la seña?" : "¿Cómo pagás?"}
      </h2>

      {requiresDeposit ? (
        <div className="mb-3 rounded-2xl border border-mg-ambar bg-white p-4 text-[15px]">
          <b className="block text-mg-ambar">Este día se reserva con seña del 50%</b>
          <ul className="mt-2 grid list-disc gap-1 pl-5 text-mg-piso">
            <li>Se descuenta el día del turno. El turno queda confirmado cuando veo la seña; hasta entonces, está pendiente.</li>
            <li>Podés reprogramar solo una vez, según disponibilidad, y conservás la seña.</li>
            <li>Si cancelás con 24 h o más de aviso, y no reprogramaste, te devuelvo la seña.</li>
            <li>Si cancelás con menos de 24 h o faltás, la seña no se devuelve, incluso si reservaste con menos de 24 h de anticipación. Podés reprogramar dentro de 6 días desde el turno. Si no lo hacés, o si cancelás o faltás otra vez, la perdés.</li>
            <li>Los cambios los pedís por WhatsApp. Se respetan tus derechos como consumidor, incluido el arrepentimiento cuando corresponda.</li>
          </ul>
        </div>
      ) : null}

      <div role="radiogroup" aria-label="Medio de pago" className="grid gap-2.5 sm:grid-cols-2">
        {options.map((option) => {
          const checked = value === option.method;

          return (
            <button
              key={option.method}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onChange(option.method)}
              className={`${optionClass(checked)} grid-cols-[22px_1fr]`}
            >
              <RadioDot checked={checked} />
              <span>
                <span className="block text-[17px] font-semibold">{option.title}</span>
                <span className="block text-sm text-mg-grafito">{option.detail}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-1.5">
        {noteOpen ? (
          <label className="mt-2 block text-sm font-semibold">
            <span className="mb-1.5 block">Nota (opcional)</span>
            <textarea
              className={`${FIELD_CLASS} h-[88px] resize-y py-3 font-normal`}
              name="notes"
              maxLength={300}
              rows={3}
              placeholder="Algo que tenga que saber"
              value={notes}
              onChange={(event) => onNotesChange(event.target.value)}
            />
          </label>
        ) : (
          <button
            type="button"
            onClick={() => setNoteOpen(true)}
            className={`py-2 text-[15px] font-semibold underline underline-offset-[3px] ${FOCUS_RING}`}
          >
            + Agregar una nota
          </button>
        )}
      </div>
    </section>
  );
}
