"use client";

import { useState } from "react";
import type { CalendarInfo } from "./useAppointmentBooking";
import { FOCUS_RING } from "./siteUi";

interface DateCalendarProps {
  calendar: CalendarInfo;
  selectedDate: string;
  disabled: boolean;
  onSelect: (dateKey: string) => void;
}

const WEEKDAY_HEADERS = ["L", "M", "M", "J", "V", "S", "D"];

function weekdayOf(dateKey: string): number {
  return new Date(`${dateKey}T12:00:00Z`).getUTCDay();
}

function monthTitle(monthKey: string): string {
  const label = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${monthKey}-01T12:00:00Z`),
  );
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function DateCalendar({ calendar, selectedDate, disabled, onSelect }: DateCalendarProps): React.JSX.Element {
  const firstMonth = calendar.today.slice(0, 7);
  const lastMonth = calendar.lastDate.slice(0, 7);
  const [monthKey, setMonthKey] = useState(selectedDate.slice(0, 7) || firstMonth);
  const depositDates = new Set(calendar.depositDates);
  const openDates = new Set(calendar.openDates);

  const firstOfMonth = `${monthKey}-01`;
  const leading = (weekdayOf(firstOfMonth) + 6) % 7; // semana desde el lunes
  const daysInMonth = new Date(Date.UTC(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), 0)).getUTCDate();
  const cells: Array<string | null> = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => `${monthKey}-${String(index + 1).padStart(2, "0")}`),
  ];

  const hasPrev = monthKey > firstMonth;
  const hasNext = monthKey < lastMonth;

  function shiftMonth(delta: number): void {
    const date = new Date(`${monthKey}-01T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + delta);
    setMonthKey(date.toISOString().slice(0, 7));
  }

  return (
    <div className="mb-4 rounded-2xl border border-mg-linea bg-white p-3.5" aria-label="Calendario">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Mes anterior"
          disabled={!hasPrev}
          onClick={() => shiftMonth(-1)}
          className={`h-10 w-10 rounded-xl border border-mg-linea text-lg disabled:opacity-30 ${FOCUS_RING}`}
        >
          ‹
        </button>
        <b>{monthTitle(monthKey)}</b>
        <button
          type="button"
          aria-label="Mes siguiente"
          disabled={!hasNext}
          onClick={() => shiftMonth(1)}
          className={`h-10 w-10 rounded-xl border border-mg-linea text-lg disabled:opacity-30 ${FOCUS_RING}`}
        >
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs text-mg-grafito" aria-hidden="true">
        {WEEKDAY_HEADERS.map((header, index) => (
          <span key={`${header}-${index}`}>{header}</span>
        ))}
      </div>

      <div role="group" aria-label="Días" className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((dateKey, index) => {
          if (!dateKey) return <span key={`blank-${index}`} />;
          const available = openDates.has(dateKey);
          const isSelected = dateKey === selectedDate;
          const isToday = dateKey === calendar.today;
          const needsDeposit = depositDates.has(dateKey);
          const day = Number(dateKey.slice(8, 10));
          const label = `${day} de ${monthTitle(dateKey.slice(0, 7))}${needsDeposit ? ", requiere seña" : ""}${
            available ? "" : ", no disponible"
          }`;

          return (
            <button
              key={dateKey}
              type="button"
              aria-label={label}
              aria-pressed={isSelected}
              disabled={!available || disabled}
              onClick={() => onSelect(dateKey)}
              className={`relative flex h-11 items-center justify-center rounded-xl text-[15px] tabular-nums ${
                isSelected
                  ? "bg-mg-piso font-semibold text-white"
                  : available
                    ? `border ${isToday ? "border-mg-piso" : "border-mg-linea"} bg-white font-semibold text-mg-piso`
                    : "text-mg-cromo"
              } ${FOCUS_RING}`}
            >
              {day}
              {needsDeposit && available ? (
                <span
                  aria-hidden="true"
                  className={`absolute bottom-1 h-1.5 w-1.5 rounded-full ${isSelected ? "bg-white" : "bg-mg-ambar"}`}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {calendar.depositDates.length > 0 ? (
        <p className="mt-2.5 flex items-center gap-2 text-sm text-mg-grafito">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-mg-ambar" /> Con seña
        </p>
      ) : null}
    </div>
  );
}
