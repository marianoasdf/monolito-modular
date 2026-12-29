import { WebhookNotificationSender } from "../../../../core/notifications/infra/WebhookNotificationSender";
import { decrypt } from "../../../../core/crypto/crypto-utils";
import { prisma } from "../../../../core/shared/infra/prisma/prismaClient";
import { CreateBarbershopAppointmentService } from "../../application/services/CreateBarbershopAppointmentService";
import { CreateBarbershopAppointmentController } from "../../interface/http/controllers/CreateBarbershopAppointmentController";
import { PrismaBarbershopCustomerRepository } from "../persistence/repositories/PrismaBarbershopCustomerRepository";
import { PrismaBarbershopAppointmentRepository } from "../persistence/repositories/PrismaBarbershopAppointmentRepository";
import { isWhatsAppConfig, resolveRecipientPhones } from "../../../integrations/types";

export async function buildBarbershopNotificationSender(tenantId: string): Promise<WebhookNotificationSender | null> {
  const integration = await prisma.tenantIntegration.findUnique({
    where: {
      tenantId_provider: {
        tenantId,
        provider: "whatsapp",
      },
    },
  });

  if (!integration || !isWhatsAppConfig(integration.config)) {
    console.warn(`WhatsApp integration not configured for tenant ${tenantId}. Notifications will be skipped.`);
    return null;
  }

  const config = integration.config;
  const apiToken = decrypt(config.apiToken.encrypted, config.apiToken.iv, config.apiToken.authTag);
  return new WebhookNotificationSender(
    config.phoneNumberId,
    apiToken,
    resolveRecipientPhones(config)[0] ?? "",
  );
}

export async function buildCreateBarbershopAppointmentController(
  tenantId: string,
): Promise<CreateBarbershopAppointmentController> {
  const appointmentRepository = new PrismaBarbershopAppointmentRepository(prisma);
  const customerRepository = new PrismaBarbershopCustomerRepository(prisma);
  const notificationSender = (await buildBarbershopNotificationSender(tenantId)) ?? new WebhookNotificationSender("", "", "");

  const service = new CreateBarbershopAppointmentService(
    appointmentRepository,
    customerRepository,
    notificationSender,
  );

  return new CreateBarbershopAppointmentController(service);
}