export interface NotificationMessage {
  tenantId: string;
  recipient: string;
  subject: string;
  body: string;
  metadata?: {
    customerName?: string;
    customerPhoneNumber?: string;
    serviceName?: string;
    startsAtIso?: string;
    notes?: string;
    itemsSummary?: string;
    totalFormatted?: string;
    fulfillmentType?: string;
    paymentMethod?: string;
    deliveryAddress?: string;
    /** Por defecto se avisa al negocio y al cliente. La transferencia pendiente avisa solo al negocio. */
    notify?: "business" | "client" | "both";
  };
}

/** Resultado de un envío. Un lado puede salir aunque el otro falle. */
export interface NotificationDelivery {
  businessSent: boolean;
  clientSent: boolean;
}

export interface NotificationSender {
  send(message: NotificationMessage): Promise<NotificationDelivery>;
}