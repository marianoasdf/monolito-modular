"use client";

interface QuantityControlProps {
  productName: string;
  quantity: number;
  canIncrease: boolean;
  onChange: (delta: number) => void;
  /** `dark` para fondos oscuros (barra inferior), `light` dentro de tarjetas. */
  tone?: "light" | "dark";
}

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2";

export function QuantityControl({
  productName,
  quantity,
  canIncrease,
  onChange,
  tone = "light",
}: QuantityControlProps): React.JSX.Element {
  const pill = tone === "dark" ? "bg-white text-zinc-900" : "bg-zinc-900 text-white";

  if (quantity === 0) {
    return (
      <button
        type="button"
        onClick={() => onChange(1)}
        disabled={!canIncrease}
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-xl font-medium leading-none transition-transform active:scale-95 disabled:opacity-40 ${pill} ${FOCUS}`}
        aria-label={`Agregar ${productName}`}
      >
        +
      </button>
    );
  }

  return (
    <div className={`flex h-10 shrink-0 items-center rounded-full ${pill}`} role="group" aria-label={productName}>
      <button
        type="button"
        onClick={() => onChange(-1)}
        className={`grid h-10 w-10 place-items-center rounded-full text-xl leading-none transition-transform active:scale-95 ${FOCUS}`}
        aria-label={`Quitar uno de ${productName}`}
      >
        −
      </button>
      <span className="min-w-[1.5rem] text-center text-sm font-semibold tabular-nums" aria-live="polite">
        {quantity}
      </span>
      <button
        type="button"
        onClick={() => onChange(1)}
        disabled={!canIncrease}
        className={`grid h-10 w-10 place-items-center rounded-full text-xl leading-none transition-transform active:scale-95 disabled:opacity-40 ${FOCUS}`}
        aria-label={`Agregar uno de ${productName}`}
      >
        +
      </button>
    </div>
  );
}
