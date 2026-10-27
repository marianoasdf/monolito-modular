"use client";

import { useEffect, useId, useRef } from "react";
import type { FulfillmentType, PaymentMethod } from "../../../../modules/rotisserie/domain/value-objects/orderTypes";
import { formatArs } from "./formatArs";
import { QuantityControl } from "./QuantityControl";

export interface CheckoutForm {
  customerName: string;
  customerPhone: string;
  fulfillmentType: FulfillmentType;
  deliveryAddress: string;
  paymentMethod: PaymentMethod;
  notes: string;
}

export interface CartLine {
  productId: string;
  name: string;
  priceInCents: number;
  quantity: number;
  canIncrease: boolean;
}

interface CheckoutSheetProps {
  open: boolean;
  onClose: () => void;
  lines: CartLine[];
  onChangeQuantity: (productId: string, delta: number) => void;
  subtotalInCents: number;
  deliveryFeeInCents: number;
  totalInCents: number;
  form: CheckoutForm;
  onFormChange: (patch: Partial<CheckoutForm>) => void;
  onSubmit: () => void;
  submitting: boolean;
  errors: string[];
}

const INPUT =
  "h-12 w-full rounded-xl border border-zinc-300 bg-white px-3.5 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10";
const LABEL = "mb-1.5 block text-sm font-medium text-zinc-700";

export function CheckoutSheet({
  open,
  onClose,
  lines,
  onChangeQuantity,
  subtotalInCents,
  deliveryFeeInCents,
  totalInCents,
  form,
  onFormChange,
  onSubmit,
  submitting,
  errors,
}: CheckoutSheetProps): React.JSX.Element | null {
  const titleId = useId();
  const panelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (open && errors.length > 0) {
      panelRef.current?.querySelector("[data-checkout-errors]")?.scrollIntoView({ block: "nearest" });
    }
  }, [open, errors]);

  if (!open) {
    return null;
  }

  const isDelivery = form.fulfillmentType === "delivery";
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <>
      <div className="rs-backdrop fixed inset-0 z-30 bg-zinc-950/50" onClick={onClose} aria-hidden="true" />

      <section
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="rs-sheet fixed inset-x-0 bottom-0 z-40 flex max-h-[92dvh] flex-col rounded-t-3xl bg-white shadow-2xl focus:outline-none sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[28rem] sm:max-h-none sm:rounded-none"
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-4 sm:pt-5">
          <div>
            <span className="mx-auto mb-3 block h-1 w-10 rounded-full bg-zinc-200 sm:hidden" aria-hidden="true" />
            <h2 id={titleId} className="text-lg font-semibold tracking-tight">
              Tu pedido
            </h2>
            <p className="text-sm text-zinc-500">
              {itemCount} {itemCount === 1 ? "producto" : "productos"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-10 w-10 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900"
            aria-label="Cerrar"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
            {lines.length === 0 ? (
              <p className="rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">
                Tu pedido está vacío. Tocá “+” en la carta para agregar productos.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 border-y border-zinc-100">
                {lines.map((line) => (
                  <li key={line.productId} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{line.name}</p>
                      <p className="text-sm text-zinc-500 tabular-nums">
                        {formatArs(line.priceInCents * line.quantity)}
                      </p>
                    </div>
                    <QuantityControl
                      productName={line.name}
                      quantity={line.quantity}
                      canIncrease={line.canIncrease}
                      onChange={(delta) => onChangeQuantity(line.productId, delta)}
                    />
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={onClose}
              className="mt-3 text-sm font-medium text-zinc-700 underline-offset-4 hover:underline"
            >
              + Agregar más productos
            </button>

            <div className="mt-6 grid gap-5">
              <Segmented<FulfillmentType>
                label="¿Cómo lo querés?"
                value={form.fulfillmentType}
                onChange={(fulfillmentType) => onFormChange({ fulfillmentType })}
                options={[
                  { value: "pickup", label: "Retiro en el local", hint: "Sin cargo" },
                  { value: "delivery", label: "Delivery", hint: `Envío ${formatArs(deliveryFeeInCents)}` },
                ]}
              />

              {isDelivery ? (
                <div>
                  <label className={LABEL} htmlFor={`${titleId}-address`}>
                    Dirección de entrega
                  </label>
                  <input
                    id={`${titleId}-address`}
                    className={INPUT}
                    type="text"
                    value={form.deliveryAddress}
                    onChange={(event) => onFormChange({ deliveryAddress: event.target.value })}
                    placeholder="Calle y número, referencias"
                    maxLength={200}
                    autoComplete="street-address"
                    required
                  />
                </div>
              ) : null}

              <Segmented<PaymentMethod>
                label="¿Cómo pagás?"
                value={form.paymentMethod}
                onChange={(paymentMethod) => onFormChange({ paymentMethod })}
                options={[
                  { value: "cash", label: "Efectivo" },
                  { value: "transfer", label: "Transferencia" },
                ]}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={LABEL} htmlFor={`${titleId}-name`}>
                    Tu nombre
                  </label>
                  <input
                    id={`${titleId}-name`}
                    className={INPUT}
                    type="text"
                    value={form.customerName}
                    onChange={(event) => onFormChange({ customerName: event.target.value })}
                    maxLength={120}
                    autoComplete="name"
                    required
                  />
                </div>
                <div>
                  <label className={LABEL} htmlFor={`${titleId}-phone`}>
                    Tu WhatsApp
                  </label>
                  <input
                    id={`${titleId}-phone`}
                    className={INPUT}
                    type="tel"
                    inputMode="tel"
                    value={form.customerPhone}
                    onChange={(event) => onFormChange({ customerPhone: event.target.value })}
                    placeholder="345 5086144"
                    pattern="^[0-9+()\s-]{8,20}$"
                    title="Podés escribirlo como 3455086144, 345 15 5086144 o +5493455086144"
                    autoComplete="tel"
                    required
                  />
                </div>
              </div>

              <div>
                <label className={LABEL} htmlFor={`${titleId}-notes`}>
                  Aclaraciones <span className="font-normal text-zinc-400">(opcional)</span>
                </label>
                <textarea
                  id={`${titleId}-notes`}
                  className={`${INPUT} h-auto py-3`}
                  value={form.notes}
                  onChange={(event) => onFormChange({ notes: event.target.value })}
                  placeholder="Sin cebolla, salsa aparte, horario de entrega…"
                  maxLength={300}
                  rows={2}
                />
              </div>

              <dl className="grid gap-1.5 rounded-xl bg-zinc-50 p-4 text-sm">
                <div className="flex justify-between text-zinc-600">
                  <dt>Subtotal</dt>
                  <dd className="tabular-nums">{formatArs(subtotalInCents)}</dd>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <dt>Envío</dt>
                  <dd className="tabular-nums">{isDelivery ? formatArs(deliveryFeeInCents) : "Sin cargo"}</dd>
                </div>
                <div className="mt-1 flex justify-between border-t border-zinc-200 pt-2 text-base font-semibold text-zinc-900">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatArs(totalInCents)}</dd>
                </div>
              </dl>

              {errors.length > 0 ? (
                <ul
                  data-checkout-errors
                  className="grid gap-1 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
                  role="alert"
                >
                  {errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          <div className="border-t border-zinc-200 bg-white px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button
              type="submit"
              disabled={submitting || lines.length === 0}
              className="flex min-h-[3.25rem] w-full items-center justify-between rounded-2xl bg-zinc-900 px-5 text-base font-semibold text-white transition-colors hover:bg-zinc-800 disabled:bg-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2"
            >
              <span>{submitting ? "Enviando pedido…" : "Confirmar pedido"}</span>
              <span className="tabular-nums">{formatArs(totalInCents)}</span>
            </button>
            <p className="mt-2 text-center text-xs text-zinc-500">
              Te confirmamos por WhatsApp. Pagás al recibir o retirar.
            </p>
          </div>
        </form>
      </section>
    </>
  );
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
}

function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>): React.JSX.Element {
  return (
    <fieldset>
      <legend className={LABEL}>{label}</legend>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={label}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={`flex min-h-[3.25rem] flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 ${
                selected
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-300 bg-white text-zinc-800 hover:border-zinc-400"
              }`}
            >
              <span className="text-sm font-semibold">{option.label}</span>
              {option.hint ? (
                <span className={`text-xs ${selected ? "text-zinc-300" : "text-zinc-500"}`}>{option.hint}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
