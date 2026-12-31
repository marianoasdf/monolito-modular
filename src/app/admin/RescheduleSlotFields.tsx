"use client";

import { useEffect, useState } from "react";

interface AvailabilitySlot {
  startsAt: string;
  label: string;
  status: "available" | "occupied" | "closed";
}

function openDateLabel(dateKey: string): string {
  const label = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  }).format(new Date(`${dateKey}T12:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function isAdminSelectable(slot: AvailabilitySlot, now: number): boolean {
  if (slot.status === "occupied") return false;
  return new Date(slot.startsAt).getTime() > now;
}

export function RescheduleSlotFields({
  openDates,
  tenantSlug,
  serviceName,
}: {
  openDates: string[];
  tenantSlug: string;
  serviceName: string;
}): React.JSX.Element {
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!date) {
      setSlots([]);
      setTime("");
      setError(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(false);
    setTime("");

    void fetch(
      `/api/barbershop/mg/availability?tenantSlug=${encodeURIComponent(tenantSlug)}&date=${encodeURIComponent(date)}&service=${encodeURIComponent(serviceName)}`,
      { cache: "no-store" },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error("availability");
        const data = (await response.json()) as { slots?: AvailabilitySlot[] };
        if (cancelled) return;
        const now = Date.now();
        setSlots((data.slots ?? []).filter((slot) => isAdminSelectable(slot, now)));
      })
      .catch(() => {
        if (cancelled) return;
        setSlots([]);
        setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [date, serviceName, tenantSlug]);

  const timePlaceholder = !date
    ? "Elegí un día primero"
    : loading
      ? "Cargando horarios"
      : error
        ? "No se pudieron cargar los horarios"
        : slots.length === 0
          ? "No hay horarios libres ese día"
          : "Elegí un horario de la agenda";

  return (
    <>
      <label className="booking-field">
        <span>Nueva fecha</span>
        <select
          name="date"
          required
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            setSlots([]);
            setTime("");
            setError(false);
            setLoading(Boolean(event.target.value));
          }}
        >
          <option value="" disabled>
            {openDates.length === 0 ? "No hay días abiertos" : "Elegí un día abierto"}
          </option>
          {openDates.map((dateKey) => (
            <option key={dateKey} value={dateKey}>
              {openDateLabel(dateKey)}
            </option>
          ))}
        </select>
      </label>
      <label className="booking-field">
        <span>Nuevo horario de la agenda</span>
        <select
          name="time"
          required
          value={time}
          disabled={!date || loading || error || slots.length === 0}
          onChange={(event) => setTime(event.target.value)}
        >
          <option value="" disabled>
            {timePlaceholder}
          </option>
          {slots.map((slot) => (
            <option key={slot.startsAt} value={slot.label}>
              {slot.label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
