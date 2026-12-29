/**
 * Alta clásica (Rufian): efectivo y Mercado Pago, y retenciones de Mercado Pago sin seña.
 * Exige TEST_DATABASE_URL de una base local descartable. Crea y borra un tenant propio.
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { NotificationMessage, NotificationSender } from "../../../../core/notifications/application/contracts/NotificationSender";
import { DomainError } from "../../../../core/shared/domain/DomainError";
import { CreateBarbershopAppointmentService } from "../../application/services/CreateBarbershopAppointmentService";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SKIP = TEST_DATABASE_URL ? false : "TEST_DATABASE_URL no está definida";

type Prisma = typeof import("../../../../core/shared/infra/prisma/prismaClient")["prisma"];

class CaptureSender implements NotificationSender {
  readonly messages: NotificationMessage[] = [];
  async send(message: NotificationMessage): Promise<{ businessSent: boolean; clientSent: boolean }> {
    this.messages.push(message);
    return { businessSent: true, clientSent: true };
  }
}

describe("alta clásica", { skip: SKIP }, () => {
  let prisma: Prisma;
  let service: CreateBarbershopAppointmentService;
  let sender: CaptureSender;
  let tenantId = "";
  const slug = `habitual-test-${Date.now()}`;
  let calendarBefore: boolean | null = null;

  const day = new Date(Date.now() + 3 * 24 * 3_600_000);
  const dayKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(day);
  const at = (time: string) => new Date(`${dayKey}T${time}:00-03:00`);

  async function calendarFlag(tenantSlug: string): Promise<boolean | null> {
    const columns = await prisma.$queryRaw<Array<{ present: boolean }>>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'barbershop_tenant_settings' AND column_name = 'mgCalendarEnabled'
      ) AS present
    `;
    if (!columns[0]?.present) return null;
    const rows = await prisma.$queryRaw<Array<{ enabled: boolean | null }>>`
      SELECT s."mgCalendarEnabled" AS enabled
      FROM "barbershop_tenant_settings" s
      JOIN "tenants" t ON t.id = s."tenantId"
      WHERE t.slug = ${tenantSlug}
    `;
    return rows[0]?.enabled ?? null;
  }

  before(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    prisma = (await import("../../../../core/shared/infra/prisma/prismaClient")).prisma;
    calendarBefore = await calendarFlag("mgbarber");
    const { PrismaBarbershopAppointmentRepository } = await import(
      "../persistence/repositories/PrismaBarbershopAppointmentRepository"
    );
    const { PrismaBarbershopCustomerRepository } = await import(
      "../persistence/repositories/PrismaBarbershopCustomerRepository"
    );
    sender = new CaptureSender();
    service = new CreateBarbershopAppointmentService(
      new PrismaBarbershopAppointmentRepository(prisma),
      new PrismaBarbershopCustomerRepository(prisma),
      sender,
    );
    const tenant = await prisma.tenant.create({
      data: {
        slug,
        name: "Habitual Test",
        settings: {
          create: {
            phone: "+5493454200683",
          },
        },
      },
    });
    tenantId = tenant.id;
  });

  after(async () => {
    if (tenantId) {
      await prisma.barbershopAppointment.deleteMany({ where: { tenantId } });
      await prisma.barbershopCustomer.deleteMany({ where: { tenantId } });
      await prisma.tenant.delete({ where: { id: tenantId } });
    }
    assert.equal(await calendarFlag("mgbarber"), calendarBefore);
    await prisma.$disconnect();
  });

  test("efectivo y Mercado Pago reservan sin seña y sin prender el calendario", async () => {
    const base = {
      tenantId,
      barberId: `${slug}-main-barber`,
      serviceCode: "corte",
      serviceName: "corte",
      durationInMinutes: 60,
      priceInArs: 15000,
    };
    const bookings = [
      { method: "cash" as const, time: "15:00", phone: "3454200601", name: "Efectivo" },
      { method: "mercadopago" as const, time: "16:00", phone: "3454200602", name: "Mercado" },
    ];

    for (const booking of bookings) {
      const result = await service.execute({
        ...base,
        customerFullName: booking.name,
        customerPhoneNumber: booking.phone,
        startsAt: at(booking.time),
        paymentMethod: booking.method,
      });
      const row = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: result.appointmentId } });
      assert.equal(row.paymentMethod, booking.method);
      assert.equal(row.paymentStatus, booking.method === "mercadopago" ? "pending" : "not_required");
      assert.equal(row.depositRequired, false);
      assert.equal(row.depositStatus, null);
      assert.equal(row.status, "SCHEDULED");
      assert.equal(result.whatsappNotified, true);
    }

    assert.deepEqual(
      sender.messages.map((message) => message.metadata?.paymentMethod),
      ["Efectivo", "MercadoPago"],
    );
    assert.notEqual(await calendarFlag(slug), true);
  });

  test("un Mercado Pago del día vencido libera el horario y uno pago no", async () => {
    const { releaseExpiredDayMercadoPagoHolds, applyDayMercadoPagoStatus } = await import("./dayMercadoPagoHold");
    const customer = await prisma.barbershopCustomer.create({
      data: { tenantId, fullName: "Retencion", phoneNumber: "3454200610" },
    });
    const past = await prisma.barbershopAppointment.create({
      data: {
        tenantId,
        customerId: customer.id,
        barberId: `${slug}-main-barber`,
        serviceCode: "corte",
        startsAt: at("11:00"),
        durationInMinutes: 60,
        paymentMethod: "mercadopago",
        paymentStatus: "pending",
        holdExpiresAt: new Date(Date.now() - 60_000),
      },
    });
    const kept = await prisma.barbershopAppointment.create({
      data: {
        tenantId,
        customerId: customer.id,
        barberId: `${slug}-main-barber`,
        serviceCode: "corte",
        startsAt: at("12:00"),
        durationInMinutes: 60,
        paymentMethod: "mercadopago",
        paymentStatus: "pending",
        holdExpiresAt: new Date(Date.now() + 20 * 60_000),
      },
    });
    const cash = await prisma.barbershopAppointment.create({
      data: {
        tenantId,
        customerId: customer.id,
        barberId: `${slug}-main-barber`,
        serviceCode: "corte",
        startsAt: at("13:00"),
        durationInMinutes: 60,
        paymentMethod: "cash",
        paymentStatus: "not_required",
        holdExpiresAt: new Date(Date.now() - 60_000),
      },
    });

    const released = await releaseExpiredDayMercadoPagoHolds(tenantId);
    assert.ok(released.includes(past.id));
    assert.equal((await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: past.id } })).status, "CANCELLED");
    assert.equal((await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: kept.id } })).status, "SCHEDULED");
    assert.equal((await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: cash.id } })).status, "SCHEDULED");

    await applyDayMercadoPagoStatus({ tenantId, appointmentId: kept.id, paymentStatus: "paid" });
    const paid = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: kept.id } });
    assert.equal(paid.paymentStatus, "paid");
    assert.equal(paid.holdExpiresAt, null);
    assert.equal(paid.status, "SCHEDULED");
  });

  test("un turno largo tacha el horario que se cruza y deja el que empieza cuando termina", async () => {
    const barberId = `${slug}-main-barber`;
    await service.execute({
      tenantId,
      customerFullName: "Combo",
      customerPhoneNumber: "3454200611",
      barberId,
      serviceCode: "combo",
      serviceName: "combo",
      startsAt: at("21:00"),
      durationInMinutes: 90,
      priceInArs: 20000,
      paymentMethod: "cash",
    });

    await assert.rejects(
      service.execute({
        tenantId,
        customerFullName: "Corte",
        customerPhoneNumber: "3454200612",
        barberId,
        serviceCode: "corte",
        serviceName: "corte",
        startsAt: at("22:00"),
        durationInMinutes: 60,
        priceInArs: 15000,
        paymentMethod: "cash",
      }),
      (error: unknown) => error instanceof DomainError && error.message === "slot_taken",
    );

    await service.execute({
      tenantId,
      customerFullName: "Barba",
      customerPhoneNumber: "3454200613",
      barberId,
      serviceCode: "barba",
      serviceName: "barba",
      startsAt: at("22:30"),
      durationInMinutes: 30,
      priceInArs: 10000,
      paymentMethod: "cash",
    });
    const later = await service.execute({
      tenantId,
      customerFullName: "Siguiente",
      customerPhoneNumber: "3454200614",
      barberId,
      serviceCode: "corte",
      serviceName: "corte",
      startsAt: at("23:00"),
      durationInMinutes: 60,
      priceInArs: 15000,
      paymentMethod: "cash",
    });
    assert.ok(later.appointmentId);
  });
});
