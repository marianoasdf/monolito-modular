import { FOCUS_RING } from "./siteUi";

/** Aviso visible cuando no salió el WhatsApp del negocio. */
export function BusinessWhatsappAlert({ whatsAppUrl }: { whatsAppUrl: string }): React.JSX.Element {
  return (
    <div role="alert" className="grid gap-3 rounded-2xl border-2 border-mg-error bg-white p-4 text-mg-error">
      <strong className="text-lg">Falló la notificación para mí.</strong>
      <p className="text-[15px] leading-snug">No me llegó el aviso de esta reserva. Escribime por WhatsApp así me entero.</p>
      <a
        href={whatsAppUrl}
        target="_blank"
        rel="noreferrer"
        className={`inline-flex min-h-[48px] items-center justify-center rounded-xl bg-mg-error px-4 text-[15px] font-semibold text-white no-underline ${FOCUS_RING}`}
      >
        Escribime por WhatsApp
      </a>
    </div>
  );
}
