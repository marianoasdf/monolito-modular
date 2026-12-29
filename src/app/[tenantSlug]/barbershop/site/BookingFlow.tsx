"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { computeDeposit } from "../../../../modules/barbershop/domain/booking/depositRules";
import { FeaturedBarbershopService } from "../../../../modules/barbershop/domain/entities/BarbershopSiteProfile";
import { BookingFeedback } from "./BookingFeedback";
import { BOOKING_FORM_ID, SummaryBar, SummaryCard } from "./BookingSummary";
import { CustomerFields } from "./CustomerFields";
import { PaymentPicker } from "./PaymentPicker";
import { ServicePicker } from "./ServicePicker";
import { SlotGrid } from "./SlotGrid";
import type { BarbershopSiteProfile } from "./siteProfiles";
import { formatDateLabel, useAppointmentBooking } from "./useAppointmentBooking";

interface BookingFlowProps {
  profile: BarbershopSiteProfile;
  tenantId: string;
  tenantSlug: string;
  services: FeaturedBarbershopService[];
  todayLabel: string;
  whatsAppUrl: string;
  bankTransfer: { alias: string; cbu: string; holder: string } | null;
  calendarEnabled: boolean;
}

export function BookingFlow({
  profile,
  tenantId,
  tenantSlug,
  services,
  todayLabel,
  whatsAppUrl,
  bankTransfer,
  calendarEnabled,
}: BookingFlowProps): React.JSX.Element {
  const booking = useAppointmentBooking({
    tenantSlug,
    services,
    initialServiceName: "",
    calendarEnabled,
    bankConfigured: bankTransfer !== null,
  });
  const feedbackRef = useRef<HTMLDivElement>(null);
  const { submitState } = booking;
  const [paymentCue, setPaymentCue] = useState<{ untilLabel: string } | null>(null);

  const onDayPayment = useCallback(
    (update: { startsAt: string; holdExpiresAt: string | null; expired: boolean } | null) => {
      if (!update) {
        setPaymentCue((current) => (current ? null : current));
        return;
      }
      if (update.expired) {
        booking.releaseSlot(update.startsAt);
        booking.dismissReservation();
        setPaymentCue(null);
        return;
      }
      const untilLabel = update.holdExpiresAt
        ? new Intl.DateTimeFormat("es-AR", {
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
            timeZone: "America/Argentina/Buenos_Aires",
          }).format(new Date(update.holdExpiresAt))
        : "";
      setPaymentCue((current) => (current?.untilLabel === untilLabel ? current : { untilLabel }));
    },
    [booking],
  );

  useEffect(() => {
    if (submitState.kind !== "idle") {
      feedbackRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [submitState.kind]);

  const phoneDigits = booking.customerPhoneNumber.replace(/\D/g, "");
  const missing = !booking.selectedService
    ? "Elegí qué te hacés"
    : !booking.selectedSlot
      ? "Elegí un horario"
      : !booking.customerFullName.trim()
        ? "Completá tu nombre"
        : phoneDigits.length < 8
          ? "Completá tu celular"
          : !booking.selectedPaymentMethod
            ? "Elegí cómo pagás"
            : "";

  const isToday = !booking.calendar || booking.selectedDate === booking.calendar.today;
  const dateLabel = booking.selectedDate ? formatDateLabel(booking.selectedDate) : todayLabel;
  const deposit = booking.selectedService ? computeDeposit(booking.selectedService.priceInArs).depositInArs : null;

  const summaryProps = {
    profile,
    service: booking.selectedService,
    slotLabel: booking.selectedSlot?.label,
    dateText: isToday ? "Hoy" : dateLabel,
    requiresDeposit: booking.requiresDeposit,
    missing,
    isSubmitting: booking.isSubmitting,
    blocked: Boolean(booking.reservation) && booking.submitState.kind === "success",
    paymentCue,
  };

  return (
    <>
      <div className="mx-auto grid w-full max-w-[640px] gap-7 px-4 pb-8 pt-6 sm:px-6 lg:max-w-[1040px] lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-10 lg:pb-12 lg:pt-9">
        <form id={BOOKING_FORM_ID} onSubmit={booking.handleSubmit} className="grid min-w-0 gap-7" noValidate>
          <ServicePicker
            services={services}
            profile={profile}
            selectedName={booking.selectedService?.name ?? ""}
            onSelect={booking.selectService}
          />
          <SlotGrid
            calendarEnabled={calendarEnabled}
            calendar={booking.calendar}
            calendarLoading={booking.calendarLoading}
            calendarError={booking.calendarError}
            selectedDate={booking.selectedDate}
            dateLabel={dateLabel}
            isToday={isToday}
            loading={booking.slotsLoading}
            slotsError={booking.slotsError}
            slots={booking.slots}
            selectedStartsAt={booking.selectedSlot?.startsAt ?? ""}
            disabled={booking.isSubmitting}
            whatsAppUrl={whatsAppUrl}
            onSelectDate={booking.selectDate}
            onSelect={booking.selectSlot}
            onRetryCalendar={booking.retryCalendar}
            onRetrySlots={booking.retrySlots}
          />
          <CustomerFields
            name={booking.customerFullName}
            phone={booking.customerPhoneNumber}
            onNameChange={booking.setCustomerFullName}
            onPhoneChange={booking.setCustomerPhoneNumber}
          />
          <PaymentPicker
            value={booking.selectedPaymentMethod}
            notes={booking.notes}
            requiresDeposit={booking.requiresDeposit}
            transferAvailable={booking.transferAvailable}
            cashDepositAvailable={booking.cashDepositAvailable}
            depositInArs={deposit}
            onChange={booking.selectPaymentMethod}
            onNotesChange={booking.setNotes}
          />
          <div ref={feedbackRef}>
            <BookingFeedback
              tenantId={tenantId}
              tenantSlug={tenantSlug}
              profile={profile}
              submitState={booking.submitState}
              reservation={booking.reservation}
              whatsAppUrl={whatsAppUrl}
              bankTransfer={bankTransfer}
              onDayPayment={onDayPayment}
            />
          </div>
        </form>
        <SummaryCard {...summaryProps} />
      </div>
      <SummaryBar {...summaryProps} />
    </>
  );
}
