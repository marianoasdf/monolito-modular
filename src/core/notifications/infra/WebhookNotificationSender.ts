import {
  NotificationDelivery,
  NotificationMessage,
  NotificationSender,
} from "../application/contracts/NotificationSender";
import { sanitizeTemplateTextParameter } from "./sanitizeTemplateTextParameter";

const ARGENTINA_TIME_ZONE = "America/Argentina/Buenos_Aires";
const DEFAULT_TEMPLATE_LANGUAGE = "es_AR";

export function formatAppointmentDateTime(isoDate: string | undefined): string | null {
  if (!isoDate) {
    return null;
  }

  const date = new Date(isoDate);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: ARGENTINA_TIME_ZONE,
  }).format(date);
}

function textParameter(value: string | undefined, fallback: string): string {
  const clean = sanitizeTemplateTextParameter(value ?? "").trim();
  return clean || fallback;
}

export class WebhookNotificationSender implements NotificationSender {
  constructor(
    private readonly phoneNumberId: string,
    private readonly apiToken: string,
    private readonly recipientPhoneNumber: string,
  ) {}

  get isConfigured(): boolean {
    return Boolean(this.phoneNumberId && this.apiToken && this.recipientPhoneNumber);
  }

  /** Teléfono del negocio que recibe barbershop_appointment_v2. No es el contacto público del sitio. */
  get businessRecipient(): string {
    return this.recipientPhoneNumber;
  }

  async send(message: NotificationMessage): Promise<NotificationDelivery> {
    if (!this.isConfigured) {
      console.warn("WhatsApp credentials not configured. Skipping notification.");
      return { businessSent: false, clientSent: false };
    }

    const customerName = textParameter(message.metadata?.customerName, "Cliente");
    const serviceName = textParameter(message.metadata?.serviceName, "Servicio");
    const appointmentDateTime = textParameter(
      formatAppointmentDateTime(message.metadata?.startsAtIso) ?? undefined,
      "Fecha no disponible",
    );
    const notes = textParameter(message.metadata?.notes, "Sin nota");
    const customerPhone = textParameter(message.metadata?.customerPhoneNumber, "N/A");
    const paymentMethod = textParameter(message.metadata?.paymentMethod, "Efectivo");
    const businessPhone = textParameter(this.recipientPhoneNumber, "N/A");
    const audience = message.metadata?.notify === "business" || message.metadata?.notify === "client"
      ? message.metadata.notify
      : "both";

    const business = audience === "client"
      ? null
      : this.sendTemplate(this.recipientPhoneNumber, "barbershop_appointment_v2", [
          customerName,
          serviceName,
          appointmentDateTime,
          customerPhone,
          paymentMethod,
          notes,
        ]);
    const client = audience === "business"
      ? null
      : this.sendTemplate(message.recipient, "barbershop_confirmation_v2", [
          customerName,
          serviceName,
          appointmentDateTime,
          paymentMethod,
          businessPhone,
        ]);

    const [businessResult, clientResult] = await Promise.all([
      business ? business.then(() => "ok" as const).catch((reason: unknown) => reason) : Promise.resolve(null),
      client ? client.then(() => "ok" as const).catch((reason: unknown) => reason) : Promise.resolve(null),
    ]);

    const businessSent = audience !== "client" && businessResult === "ok";
    const clientSent = audience !== "business" && clientResult === "ok";
    if (businessResult && businessResult !== "ok") {
      console.error("WhatsApp al negocio falló", businessResult);
    }
    if (clientResult && clientResult !== "ok") {
      console.error("WhatsApp al cliente falló", clientResult);
    }
    return { businessSent, clientSent };
  }

  /** Envía una plantilla ya aprobada. No la usa Rufian: el alta clásica sigue en `send`. */
  async sendApprovedTemplate(
    recipient: string,
    templateName: string,
    parameters: string[],
    language: string = DEFAULT_TEMPLATE_LANGUAGE,
  ): Promise<void> {
    if (!this.isConfigured) {
      throw new Error("WhatsApp no configurado");
    }
    const clean = parameters.map((value) => textParameter(value, ""));
    if (clean.some((value) => !value)) {
      throw new Error("Parámetro de plantilla vacío");
    }
    await this.sendTemplate(recipient, templateName, clean, language);
  }

  private async sendTemplate(
    recipientPhoneNumber: string,
    templateName: string,
    parameters: string[],
    language: string = DEFAULT_TEMPLATE_LANGUAGE,
  ): Promise<void> {
    const url = `https://graph.facebook.com/v19.0/${this.phoneNumberId}/messages`;
    const payload = {
      messaging_product: "whatsapp",
      to: recipientPhoneNumber,
      type: "template" as const,
      template: {
        name: templateName,
        language: { code: language },
        components: [
          {
            type: "body" as const,
            parameters: parameters.map((text) => ({ type: "text" as const, text })),
          },
        ],
      },
    };

    try {
      console.log(
        "Sending WhatsApp template...",
        JSON.stringify({ to: payload.to, template: payload.template.name }, null, 2),
      );

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        let errorText: string;
        try {
          errorText = await response.text();
        } catch {
          errorText = `<no-body>`;
        }
        console.error(`WhatsApp API error: ${response.status} - ${errorText}`);
        throw new Error(`WhatsApp notification failed with status ${response.status}`);
      }

      console.log("WhatsApp message sent successfully");
    } catch (error) {
      console.error("Failed to send WhatsApp notification", error);
      throw error;
    }
  }
}