"use client";

export function ConfirmRefundButton(): React.JSX.Element {
  return (
    <button
      className="button"
      type="submit"
      onClick={(event) => {
        if (!window.confirm("¿Confirmás que ya reintegraste este pago?")) {
          event.preventDefault();
        }
      }}
    >
      Ya reintegré
    </button>
  );
}
