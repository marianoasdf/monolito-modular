/** Qué mostrar después de reservar, según a quién le llegó el WhatsApp. */
export function bookingWhatsappNotice(input: {
  whatsappDue: boolean;
  businessSent: boolean | null;
  clientSent: boolean | null;
  clientConfirmationExpected: boolean;
}): { reservationLine: string | null; askBusiness: boolean } {
  if (!input.whatsappDue) return { reservationLine: null, askBusiness: false };
  // Null: el envío todavía no terminó, o todavía no correspondía. Solo false es un rechazo.
  const askBusiness = input.businessSent === false;
  if (!input.clientConfirmationExpected) return { reservationLine: null, askBusiness };
  return {
    reservationLine: input.clientSent ? "Te llega la confirmación por WhatsApp." : "La reserva quedó hecha.",
    askBusiness,
  };
}
