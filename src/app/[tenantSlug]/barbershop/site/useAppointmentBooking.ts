"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { argentinaDateKey, cashDepositAllowed } from "../../../../modules/barbershop/domain/booking/depositRules";
import {
  BarbershopAgendaSlot,
  FeaturedBarbershopService,
} from "../../../../modules/barbershop/domain/entities/BarbershopSiteProfile";
import { normalizeBarbershopPhoneNumber } from "../../../../modules/barbershop/domain/value-objects/normalizeBarbershopPhoneNumber";

/** Medio de pago. En fechas con seña es el medio de la seña; sin seña, efectivo, Mercado Pago o transferencia. */
export type BookingPaymentMethod = "cash" | "mercadopago" | "transfer";
export type BookingPaymentChoice = BookingPaymentMethod | "";

export interface BookingSubmitState {
  kind: "idle" | "success" | "error";
  message?: string;
  appointmentId?: string;
  errors?: string[];
}

export interface BookingReservation {
  appointmentId: string;
  slotLabel: string;
  dateLabel: string;
  serviceName: string;
  totalInArs: number;
  depositRequired: boolean;
  depositAmountInArs: number | null;
  remainderInArs: number | null;
  method: BookingPaymentMethod;
  whatsappNotified: boolean;
  businessWhatsappSent: boolean | null;
  clientWhatsappSent: boolean | null;
  startsAt: string;
  /** Retención de Mercado Pago. Null si no aplica. */
  holdExpiresAt?: string | null;
}

export interface CalendarInfo {
  today: string;
  lastDate: string;
  openDates: string[];
  depositDates: string[];
}

interface DayAvailabilityResponse {
  requiresDeposit: boolean;
  transferAvailable: boolean;
  slots: Array<{
    startsAt: string;
    label: string;
    status: "available" | "occupied" | "closed";
    minAdvanceMinutes: number;
  }>;
}

interface UseAppointmentBookingOptions {
  tenantSlug: string;
  services: FeaturedBarbershopService[];
  initialServiceName: string;
  /** Con el calendario apagado se reserva solo el día de hoy y sin seña. */
  calendarEnabled: boolean;
  /** Alias, CVU y titular del panel. La transferencia no depende del calendario. */
  bankConfigured: boolean;
}

export function formatDateLabel(dateKey: string): string {
  const label = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date(`${dateKey}T12:00:00-03:00`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Estado del flujo de reserva de MG Barber. Calcula todo contra el servidor:
 * disponibilidad por fecha y duración, seña y alta de la reserva.
 */
export function useAppointmentBooking({
  tenantSlug,
  services,
  initialServiceName,
  calendarEnabled,
  bankConfigured,
}: UseAppointmentBookingOptions) {
  const [selectedServiceName, setSelectedServiceName] = useState<string>(initialServiceName);
  const [calendar, setCalendar] = useState<CalendarInfo | null>(null);
  const [calendarError, setCalendarError] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(() => (calendarEnabled ? "" : argentinaDateKey(new Date())));
  const [slots, setSlots] = useState<BarbershopAgendaSlot[]>([]);
  /** Día y servicio de la última carga terminada. Si no coincide con lo pedido, se está cargando. */
  const [loadedKey, setLoadedKey] = useState("");
  const [slotsError, setSlotsError] = useState(false);
  const [requiresDeposit, setRequiresDeposit] = useState(false);
  const [transferAvailable, setTransferAvailable] = useState(bankConfigured);
  const [selectedSlotStartsAt, setSelectedSlotStartsAt] = useState<string>("");
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<BookingPaymentChoice>("");
  const [customerFullName, setCustomerFullName] = useState("");
  const [customerPhoneNumber, setCustomerPhoneNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [submitState, setSubmitState] = useState<BookingSubmitState>({ kind: "idle" });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reservation, setReservation] = useState<BookingReservation>();
  const requestSeq = useRef(0);
  const latestRequest = useRef({ dateKey: "", serviceName: "" });

  const selectedService = services.find((service) => service.name === selectedServiceName);
  const shortestService = useMemo(
    () => [...services].sort((a, b) => a.durationInMinutes - b.durationInMinutes)[0]?.name ?? "barba",
    [services],
  );
  // Sin servicio elegido se muestra la disponibilidad del más corto; al elegir, se recalcula con su duración.
  const availabilityService = selectedServiceName || shortestService;
  const calendarLoading = calendarEnabled && !calendar && !calendarError;
  const slotsLoading = !calendarError && (!selectedDate || loadedKey !== `${selectedDate}|${availabilityService}`);
  const selectedSlot = slotsLoading ? undefined : slots.find((slot) => slot.startsAt === selectedSlotStartsAt);
  const bookingDateKey = selectedDate || argentinaDateKey(new Date());
  const cashDepositAvailable = !requiresDeposit || cashDepositAllowed(new Date(`${bookingDateKey}T12:00:00-03:00`), new Date());

  const loadCalendar = useCallback(async (): Promise<void> => {
    if (!calendarEnabled) return;
    setCalendarError(false);
    try {
      const response = await fetch(`/api/barbershop/mg/calendar?tenantSlug=${encodeURIComponent(tenantSlug)}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("calendar");
      const info = (await response.json()) as CalendarInfo;
      setCalendar(info);
      setSelectedDate((current) => current || (info.openDates.includes(info.today) ? info.today : info.openDates[0] || info.today));
    } catch {
      setCalendarError(true);
    }
  }, [calendarEnabled, tenantSlug]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  const loadAvailability = useCallback(
    async (dateKey: string, serviceName: string): Promise<void> => {
      const seq = ++requestSeq.current;
      setLoadedKey("");
      setSlotsError(false);
      try {
        const response = await fetch(
          `/api/barbershop/mg/availability?tenantSlug=${encodeURIComponent(tenantSlug)}&date=${dateKey}&service=${encodeURIComponent(serviceName)}`,
          { cache: "no-store" },
        );
        if (!response.ok) throw new Error("availability");
        const data = (await response.json()) as DayAvailabilityResponse;
        if (seq !== requestSeq.current) return;
        setSlots(data.slots);
        setRequiresDeposit(data.requiresDeposit);
        setTransferAvailable(data.transferAvailable);
        setSelectedSlotStartsAt((current) =>
          data.slots.some((slot) => slot.startsAt === current && slot.status === "available") ? current : "",
        );
      } catch {
        if (seq === requestSeq.current) {
          setSlots([]);
          setSelectedSlotStartsAt("");
          setSlotsError(true);
        }
      } finally {
        if (seq === requestSeq.current) setLoadedKey(`${dateKey}|${serviceName}`);
      }
    },
    [tenantSlug],
  );

  useEffect(() => {
    latestRequest.current = { dateKey: selectedDate, serviceName: availabilityService };
    if (!selectedDate) return;
    void loadAvailability(selectedDate, availabilityService);
  }, [selectedDate, availabilityService, loadAvailability]);

  // Ningún medio viene elegido. Si un medio deja de ofrecerse, se pide elegir de nuevo.
  useEffect(() => {
    setSelectedPaymentMethod((current) => {
      if (current === "transfer" && !transferAvailable) return "";
      if (current === "cash" && !cashDepositAvailable) return "";
      return current;
    });
  }, [transferAvailable, cashDepositAvailable]);

  function selectService(serviceName: string): void {
    setSelectedServiceName(serviceName);
    setSubmitState({ kind: "idle" });
  }

  function selectDate(dateKey: string): void {
    if (dateKey === selectedDate) return;
    setSelectedDate(dateKey);
    setSelectedSlotStartsAt("");
    setSubmitState({ kind: "idle" });
    setReservation(undefined);
  }

  function selectSlot(slotStartsAt: string): void {
    setSelectedSlotStartsAt(slotStartsAt);
    setSubmitState({ kind: "idle" });
    setReservation(undefined);
  }

  function selectPaymentMethod(method: BookingPaymentMethod): void {
    setSelectedPaymentMethod(method);
  }

  function releaseSlot(startsAt: string): void {
    setSlots((current) =>
      current.map((slot) => (slot.startsAt === startsAt && slot.status === "occupied" ? { ...slot, status: "available" } : slot)),
    );
  }

  function dismissReservation(): void {
    setReservation(undefined);
    setSubmitState({ kind: "idle" });
  }

  /** Recarga lo que está elegido ahora, aunque haya cambiado mientras se enviaba la reserva. */
  function reloadSlots(): void {
    setSelectedSlotStartsAt("");
    void loadAvailability(latestRequest.current.dateKey, latestRequest.current.serviceName);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) return;

    if (!selectedService) {
      setSubmitState({ kind: "error", message: "Elegí qué te hacés." });
      return;
    }
    if (!selectedSlot) {
      setSubmitState({ kind: "error", message: "Elegí un horario para reservar." });
      return;
    }
    const trimmedName = customerFullName.trim();
    const normalizedPhone = normalizeBarbershopPhoneNumber(customerPhoneNumber.trim());
    if (!trimmedName) {
      setSubmitState({ kind: "error", message: "Completá tu nombre." });
      return;
    }
    if (!normalizedPhone) {
      setSubmitState({
        kind: "error",
        message: "Revisá tu celular.",
        errors: ["Ejemplos: 3454200683, 3454 15 200683 o +5493454200683"],
      });
      return;
    }
    if (!selectedPaymentMethod) {
      setSubmitState({ kind: "error", message: "Elegí cómo pagás." });
      return;
    }
    if (selectedPaymentMethod === "cash" && !cashDepositAvailable) {
      setSubmitState({ kind: "error", message: "Para un turno de hoy la seña no se paga en efectivo." });
      return;
    }

    setIsSubmitting(true);
    setSubmitState({ kind: "idle" });
    try {
      const response = await fetch("/api/barbershop/mg/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug,
          customerFullName: trimmedName,
          customerPhoneNumber: normalizedPhone,
          serviceName: selectedService.name,
          startsAt: selectedSlot.startsAt,
          method: selectedPaymentMethod,
          notes: notes.trim() || undefined,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
        code?: string;
        appointmentId?: string;
        totalInArs?: number;
        depositRequired?: boolean;
        depositAmountInArs?: number | null;
        remainderInArs?: number | null;
        whatsappNotified?: boolean;
        businessWhatsappSent?: boolean | null;
        clientWhatsappSent?: boolean | null;
        holdExpiresAt?: string | null;
      };

      if (!response.ok || !body.appointmentId) {
        setSubmitState({ kind: "error", message: body.message ?? "No pudimos reservar el turno." });
        if (response.status === 409) reloadSlots();
        return;
      }

      setReservation({
        appointmentId: body.appointmentId,
        slotLabel: selectedSlot.label,
        dateLabel: formatDateLabel(selectedDate),
        serviceName: selectedService.name,
        totalInArs: body.totalInArs ?? selectedService.priceInArs,
        depositRequired: Boolean(body.depositRequired),
        depositAmountInArs: body.depositAmountInArs ?? null,
        remainderInArs: body.remainderInArs ?? null,
        method: selectedPaymentMethod,
        whatsappNotified: Boolean(body.whatsappNotified),
        businessWhatsappSent: body.businessWhatsappSent ?? null,
        clientWhatsappSent: body.clientWhatsappSent ?? null,
        startsAt: selectedSlot.startsAt,
        holdExpiresAt: body.holdExpiresAt ?? null,
      });
      setSubmitState({ kind: "success", appointmentId: body.appointmentId });
      reloadSlots();
    } catch {
      setSubmitState({ kind: "error", message: "No pudimos reservar el turno. Probá de nuevo." });
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    slots,
    slotsLoading,
    slotsError: slotsError && !slotsLoading,
    calendar,
    calendarLoading,
    calendarError,
    selectedDate,
    requiresDeposit,
    transferAvailable,
    cashDepositAvailable,
    selectedService,
    selectedSlot,
    selectedPaymentMethod,
    customerFullName,
    customerPhoneNumber,
    notes,
    submitState,
    isSubmitting,
    reservation,
    selectService,
    selectDate,
    selectSlot,
    selectPaymentMethod,
    releaseSlot,
    dismissReservation,
    retryCalendar: loadCalendar,
    retrySlots: reloadSlots,
    setCustomerFullName,
    setCustomerPhoneNumber,
    setNotes,
    handleSubmit,
  };
}
