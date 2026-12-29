/**
 * Plantillas nuevas de seña. Meta ya las aprobó y se envían.
 *
 * Para volver a las plantillas anteriores, sin cambiar esta lógica:
 *   MG_WHATSAPP_DEPOSIT_TEMPLATES=off
 */
export const DEPOSIT_WHATSAPP_TEMPLATES_ENV = "MG_WHATSAPP_DEPOSIT_TEMPLATES";

export const TEMPLATE_DEPOSIT_TRANSFER = "barbershop_deposit_transfer_v6";
export const TEMPLATE_DEPOSIT_CASH = "barbershop_deposit_cash_v6";
export const TEMPLATE_DEPOSIT_PENDING = "barbershop_deposit_pending_v1";
export const TEMPLATE_DEPOSIT_CONFIRMED = "barbershop_deposit_confirmed_v1";
export const TEMPLATE_TRANSFER_BOOKING = "barbershop_transfer_booking_v6";
export const TEMPLATE_LANGUAGE_ES_AR = "es_AR";
/** Meta tiene esta plantilla en English. El texto sigue en español. */
export const TEMPLATE_LANGUAGE_TRANSFER_BOOKING = "en";

export type BookingMethod = "cash" | "mercadopago" | "transfer";

export type CreateWhatsappPlan = {
  /** `none` no escribe al negocio. */
  business: "classic" | "pending" | "none";
  /** `none` no escribe al cliente. `classic` es barbershop_confirmation_v2. */
  client: "none" | "classic" | "deposit_transfer" | "deposit_cash" | "transfer_booking";
};

export function depositTemplatesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const value = env[DEPOSIT_WHATSAPP_TEMPLATES_ENV];
  return value !== "off" && value !== "false";
}

export function planCreateWhatsapp(input: {
  templatesEnabled: boolean;
  depositRequired: boolean;
  method: BookingMethod;
}): CreateWhatsappPlan {
  if (input.depositRequired && (input.method === "transfer" || input.method === "cash")) {
    if (!input.templatesEnabled) return { business: "classic", client: "none" };
    return {
      business: "pending",
      client: input.method === "transfer" ? "deposit_transfer" : "deposit_cash",
    };
  }
  if (input.depositRequired && input.method === "mercadopago") {
    return { business: "classic", client: "none" };
  }
  if (!input.depositRequired && input.method === "mercadopago") {
    return { business: "none", client: "none" };
  }
  if (!input.depositRequired && input.method === "transfer" && input.templatesEnabled) {
    return { business: "classic", client: "transfer_booking" };
  }
  return { business: "classic", client: "classic" };
}

export function planConfirmedDepositTemplate(templatesEnabled: boolean): "classic" | "deposit_confirmed" {
  return templatesEnabled ? "deposit_confirmed" : "classic";
}

export function formatDepositAmount(amountInArs: number): string {
  return `$${Math.round(amountInArs).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}
