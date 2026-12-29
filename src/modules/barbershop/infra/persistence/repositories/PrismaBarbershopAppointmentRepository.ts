import { Prisma, PrismaClient } from "@prisma/client";
import { DomainError } from "../../../../../core/shared/domain/DomainError";
import { blocksSlot, DepositStatus, slotsOverlap } from "../../../domain/booking/depositRules";
import { BarbershopAppointment } from "../../../domain/entities/BarbershopAppointment";
import { BarbershopAppointmentRepository } from "../../../domain/repositories/BarbershopAppointmentRepository";

const MAX_SERVICE_MINUTES = 240;

type SlotReader = PrismaClient | Prisma.TransactionClient;

async function scheduledIntervalOverlaps(
  db: SlotReader,
  input: { tenantId: string; barberId: string; startsAt: Date; durationInMinutes: number },
  now: Date,
): Promise<boolean> {
  const rows = await db.barbershopAppointment.findMany({
    where: {
      tenantId: input.tenantId,
      barberId: input.barberId,
      status: "SCHEDULED",
      startsAt: {
        gte: new Date(input.startsAt.getTime() - MAX_SERVICE_MINUTES * 60_000),
        lt: new Date(input.startsAt.getTime() + input.durationInMinutes * 60_000),
      },
    },
    select: { startsAt: true, durationInMinutes: true, depositStatus: true, holdExpiresAt: true },
  });

  return rows.some(
    (row) =>
      blocksSlot(row.depositStatus as DepositStatus | null, row.holdExpiresAt, now) &&
      slotsOverlap(input.startsAt, input.durationInMinutes, row.startsAt, row.durationInMinutes),
  );
}

export class PrismaBarbershopAppointmentRepository
  implements BarbershopAppointmentRepository
{
  constructor(private readonly prismaClient: PrismaClient) {}

  async overlapsSlot(input: {
    tenantId: string;
    barberId: string;
    startsAt: Date;
    durationInMinutes: number;
  }): Promise<boolean> {
    return scheduledIntervalOverlaps(this.prismaClient, input, new Date());
  }

  async save(appointment: BarbershopAppointment): Promise<void> {
    const props = appointment.toPrimitives();

    try {
      await this.prismaClient.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${props.tenantId}:${props.barberId}`}))`;
        const taken = await scheduledIntervalOverlaps(tx, props, new Date());
        if (taken) throw new DomainError("slot_taken");

        await tx.barbershopAppointment.deleteMany({
          where: {
            tenantId: props.tenantId,
            barberId: props.barberId,
            startsAt: props.startsAt,
            status: "CANCELLED",
          },
        });

        await tx.barbershopAppointment.create({
          data: {
            id: props.id,
            tenantId: props.tenantId,
            customerId: props.customerId,
            barberId: props.barberId,
            serviceCode: props.serviceCode,
            startsAt: props.startsAt,
            durationInMinutes: props.durationInMinutes,
            status: props.status.toUpperCase() as "SCHEDULED" | "COMPLETED" | "CANCELLED",
            notes: props.notes,
            paymentMethod: props.paymentMethod,
            paymentStatus: props.paymentStatus,
          },
        });
      });
    } catch (error) {
      if (error instanceof DomainError) throw error;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new DomainError("slot_taken");
      }
      throw error;
    }
  }
}