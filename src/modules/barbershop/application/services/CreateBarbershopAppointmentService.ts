import { NotificationSender } from "../../../../core/notifications/application/contracts/NotificationSender";
import { DomainError } from "../../../../core/shared/domain/DomainError";
import { UseCase } from "../../../../core/shared/application/UseCase";
import { BarbershopAppointment, BarbershopAppointmentPaymentMethod } from "../../domain/entities/BarbershopAppointment";
import { BarbershopCustomer } from "../../domain/entities/BarbershopCustomer";
import { normalizeBarbershopPhoneNumber } from "../../domain/value-objects/normalizeBarbershopPhoneNumber";
import { BarbershopAppointmentRepository } from "../../domain/repositories/BarbershopAppointmentRepository";
import { BarbershopCustomerRepository } from "../../domain/repositories/BarbershopCustomerRepository";
import { CreateBarbershopAppointmentCommand } from "../dto/CreateBarbershopAppointmentCommand";

function paymentLabel(method: BarbershopAppointmentPaymentMethod): "Efectivo" | "MercadoPago" | "Transferencia" {
  if (method === "mercadopago") return "MercadoPago";
  if (method === "transfer") return "Transferencia";
  return "Efectivo";
}

export class CreateBarbershopAppointmentService
  implements
    UseCase<
      CreateBarbershopAppointmentCommand,
      {
        appointmentId: string;
        whatsappNotified: boolean;
        businessWhatsappSent: boolean;
        clientWhatsappSent: boolean;
      }
    >
{
  constructor(
    private readonly appointmentRepository: BarbershopAppointmentRepository,
    private readonly customerRepository: BarbershopCustomerRepository,
    private readonly notificationSender: NotificationSender,
  ) {}

  private async resolveCustomer(
    command: CreateBarbershopAppointmentCommand,
  ): Promise<BarbershopCustomer> {
    if (command.customerId) {
      const customer = await this.customerRepository.findById({
        tenantId: command.tenantId,
        customerId: command.customerId,
      });

      if (!customer) {
        throw new DomainError("Customer was not found for that tenant");
      }

      return customer;
    }

    if (!command.customerFullName || !command.customerPhoneNumber) {
      throw new DomainError("customerFullName and customerPhoneNumber are required");
    }

    const normalizedPhoneNumber = normalizeBarbershopPhoneNumber(command.customerPhoneNumber);

    if (!normalizedPhoneNumber) {
      throw new DomainError("customerPhoneNumber is invalid");
    }

    const existingCustomer = await this.customerRepository.findByPhoneNumber({
      tenantId: command.tenantId,
      phoneNumber: normalizedPhoneNumber,
    });

    if (existingCustomer) {
      // Si se pasó un nombre diferente, actualizar el cliente (para autoreservas)
      if (command.customerFullName && existingCustomer.toPrimitives().fullName !== command.customerFullName) {
        const updatedCustomer = BarbershopCustomer.create({
          id: existingCustomer.toPrimitives().id,
          tenantId: command.tenantId,
          fullName: command.customerFullName,
          phoneNumber: normalizedPhoneNumber,
        });
        await this.customerRepository.save(updatedCustomer);
        return updatedCustomer;
      }
      return existingCustomer;
    }

    const customer = BarbershopCustomer.create({
      id: crypto.randomUUID(),
      tenantId: command.tenantId,
      fullName: command.customerFullName,
      phoneNumber: normalizedPhoneNumber,
    });

    await this.customerRepository.save(customer);

    return customer;
  }

  private resolveServiceName(command: CreateBarbershopAppointmentCommand): string {
    return command.serviceName?.trim() || command.serviceCode.replace(/-/g, " ");
  }

  async execute(
    command: CreateBarbershopAppointmentCommand,
  ): Promise<{
    appointmentId: string;
    whatsappNotified: boolean;
    businessWhatsappSent: boolean;
    clientWhatsappSent: boolean;
  }> {
    const customer = await this.resolveCustomer(command);

    const alreadyBooked = await this.appointmentRepository.overlapsSlot({
      tenantId: command.tenantId,
      barberId: command.barberId,
      startsAt: command.startsAt,
      durationInMinutes: command.durationInMinutes,
    });

    if (alreadyBooked) {
      throw new DomainError("slot_taken");
    }

    const appointmentId = crypto.randomUUID();

    const appointment = BarbershopAppointment.create({
      id: appointmentId,
      tenantId: command.tenantId,
      customerId: customer.toPrimitives().id,
      barberId: command.barberId,
      serviceCode: command.serviceCode,
      startsAt: command.startsAt,
      durationInMinutes: command.durationInMinutes,
      status: "scheduled",
      notes: command.notes,
      paymentMethod: command.paymentMethod,
      paymentStatus: command.paymentMethod === "mercadopago" ? "pending" : "not_required",
    });

    await this.appointmentRepository.save(appointment);

    const configured =
      "isConfigured" in this.notificationSender
        ? Boolean((this.notificationSender as { isConfigured: boolean }).isConfigured)
        : true;
    let businessWhatsappSent = false;
    let clientWhatsappSent = false;
    if (configured) {
      try {
        const delivery = await this.notificationSender.send({
          tenantId: command.tenantId,
          recipient: customer.toPrimitives().phoneNumber,
          subject: "Nueva reserva",
          body: `Nueva reserva de ${customer.toPrimitives().fullName} para ${this.resolveServiceName(command)} el ${command.startsAt.toISOString()}`,
          metadata: {
            customerName: customer.toPrimitives().fullName,
            customerPhoneNumber: customer.toPrimitives().phoneNumber,
            serviceName: this.resolveServiceName(command),
            startsAtIso: command.startsAt.toISOString(),
            notes: command.notes,
            paymentMethod: paymentLabel(command.paymentMethod),
          },
        });
        businessWhatsappSent = delivery.businessSent;
        clientWhatsappSent = delivery.clientSent;
      } catch (error) {
        console.error("Failed to send appointment notification", error);
      }
    }

    return {
      appointmentId: appointment.toPrimitives().id,
      whatsappNotified: clientWhatsappSent,
      businessWhatsappSent,
      clientWhatsappSent,
    };
  }
}