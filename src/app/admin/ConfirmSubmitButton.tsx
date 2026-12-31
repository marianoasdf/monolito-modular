"use client";

import { useRef } from "react";

export function ConfirmSubmitButton({
  label,
  message,
  className,
}: {
  label: string;
  message: string;
  className: string;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button className={className} type="button" onClick={() => dialogRef.current?.showModal()}>
        {label}
      </button>
      <dialog className="admin-dialog" ref={dialogRef}>
        <div className="admin-dialog-body">
          <h3>{label}</h3>
          <p className="admin-dialog-text">{message}</p>
          <div className="admin-dialog-actions">
            <button
              autoFocus
              className="admin-dialog-cancel admin-dialog-cancel--default"
              onClick={() => dialogRef.current?.close()}
              type="button"
            >
              Cancelar
            </button>
            <button className="admin-dialog-ok" type="submit" onClick={() => dialogRef.current?.close()}>
              Confirmar
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
