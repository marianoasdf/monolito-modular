import { BarbershopAgendaSlot } from "../../../../modules/barbershop/domain/entities/BarbershopSiteProfile";
import { DateCalendar } from "./DateCalendar";
import { FOCUS_RING, STEP_TITLE } from "./siteUi";
import type { CalendarInfo } from "./useAppointmentBooking";

interface SlotGridProps {
  calendarEnabled: boolean;
  calendar: CalendarInfo | null;
  calendarLoading: boolean;
  calendarError: boolean;
  selectedDate: string;
  dateLabel: string;
  isToday: boolean;
  loading: boolean;
  slotsError: boolean;
  slots: BarbershopAgendaSlot[];
  selectedStartsAt: string;
  disabled: boolean;
  whatsAppUrl: string;
  onSelectDate: (dateKey: string) => void;
  onSelect: (startsAt: string) => void;
  onRetryCalendar: () => void;
  onRetrySlots: () => void;
}

export function SlotGrid({
  calendarEnabled,
  calendar,
  calendarLoading,
  calendarError,
  selectedDate,
  dateLabel,
  isToday,
  loading,
  slotsError,
  slots,
  selectedStartsAt,
  disabled,
  whatsAppUrl,
  onSelectDate,
  onSelect,
  onRetryCalendar,
  onRetrySlots,
}: SlotGridProps): React.JSX.Element {
  const visibleSlots = loading || slotsError ? [] : slots;
  const freeCount = visibleSlots.filter((slot) => slot.status === "available").length;

  return (
    <section aria-labelledby="mg-step-slots">
      <h2 id="mg-step-slots" className={STEP_TITLE}>
        {calendarEnabled ? "¿Qué día y a qué hora?" : "¿A qué hora hoy?"}
      </h2>

      {calendarError ? (
        <div className="mb-3.5 rounded-2xl border border-mg-linea bg-white p-[18px]">
          <p>No pudimos cargar el calendario. Probá de nuevo.</p>
          <button
            type="button"
            onClick={onRetryCalendar}
            className={`mt-3 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-mg-linea bg-white px-4 text-[15px] font-semibold ${FOCUS_RING}`}
          >
            Reintentar
          </button>
        </div>
      ) : null}

      {calendarLoading ? (
        <p className="mb-3 text-sm text-mg-grafito" aria-live="polite">
          Cargando calendario…
        </p>
      ) : null}

      {calendar ? (
        <DateCalendar calendar={calendar} selectedDate={selectedDate} disabled={disabled} onSelect={onSelectDate} />
      ) : null}

      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">{dateLabel}</span>
        <span className="text-sm text-mg-grafito" aria-live="polite">
          {loading ? "Actualizando…" : freeCount > 0 ? `Quedan ${freeCount} ${freeCount === 1 ? "horario" : "horarios"}` : ""}
        </span>
      </div>

      {slotsError ? (
        <div className="mb-3.5 rounded-2xl border border-mg-linea bg-white p-[18px]">
          <p>No pudimos cargar los horarios. Probá de nuevo.</p>
          <button
            type="button"
            onClick={onRetrySlots}
            className={`mt-3 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-mg-linea bg-white px-4 text-[15px] font-semibold ${FOCUS_RING}`}
          >
            Reintentar
          </button>
        </div>
      ) : null}

      {freeCount === 0 && !loading && !slotsError && !calendarError ? (
        <div className="mb-3.5 rounded-2xl border border-mg-linea bg-white p-[18px]">
          <p>
            {calendarEnabled
              ? isToday
                ? "Hoy no quedan horarios. Probá otro día o escribime por WhatsApp."
                : "Ese día no quedan horarios. Probá otro día o escribime por WhatsApp."
              : "Hoy no quedan horarios. Escribime por WhatsApp y lo vemos."}
          </p>
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noreferrer"
            className={`mt-3 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-mg-linea bg-white px-4 text-[15px] font-semibold ${FOCUS_RING}`}
          >
            Escribir por WhatsApp
          </a>
        </div>
      ) : null}

      <div role="group" aria-label="Horarios" className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
        {visibleSlots.map((slot) => {
          const isAvailable = slot.status === "available";
          const isSelected = slot.startsAt === selectedStartsAt;
          const label =
            slot.status === "occupied"
              ? `${slot.label}, ocupado`
              : slot.status === "closed"
                ? `${slot.label}, no disponible`
                : `${slot.label}, disponible`;
          const stateClass = isSelected
            ? "border border-mg-piso bg-mg-piso font-semibold text-white"
            : isAvailable
              ? "border border-mg-linea bg-white font-semibold text-mg-piso"
              : "border border-transparent bg-transparent font-normal text-mg-cromo line-through";

          return (
            <button
              key={slot.startsAt}
              type="button"
              aria-label={label}
              aria-pressed={isSelected}
              data-slot-starts-at={slot.startsAt}
              disabled={!isAvailable || disabled}
              onClick={() => onSelect(slot.startsAt)}
              className={`h-14 rounded-xl text-[17px] tabular-nums ${stateClass} ${FOCUS_RING}`}
            >
              {slot.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
