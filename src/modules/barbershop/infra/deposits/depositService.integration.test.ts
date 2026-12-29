/**
 * Pruebas de integración de calendario, seña y Mercado Pago contra una base REAL y descartable.
 *
 * No corren por defecto: exigen TEST_DATABASE_URL (una base PostgreSQL de prueba con las
 * migraciones aplicadas). Nunca apuntes esto a la base de producción: crean y borran un tenant propio.
 *
 *   $env:TEST_DATABASE_URL = "postgresql://..."; npm run test:integration
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { addDaysToDateKey, argentinaDateKey } from "../../domain/booking/depositRules";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SKIP = TEST_DATABASE_URL ? false : "TEST_DATABASE_URL no está definida";

type Service = typeof import("./depositService");
type Prisma = typeof import("../../../../core/shared/infra/prisma/prismaClient")["prisma"];

describe("calendario y seña (integración)", { skip: SKIP }, () => {
  let service: Service;
  let prisma: Prisma;
  let tenantId = "";
  const slug = `mgbarber-test-${Date.now()}`;
  const HOUR = 3_600_000;

  // Día de prueba: dentro de 2 días, en hora Argentina.
  const base = new Date(Date.now() + 2 * 24 * HOUR);
  let dayKey = "";
  const at = (time: string): Date => new Date(`${dayKey}T${time}:00-03:00`);
  let cursor = 0;

  /** Cada prueba usa un día distinto para no pisarse. */
  function nextDay(): void {
    const date = new Date(base.getTime() + cursor++ * 24 * HOUR);
    dayKey = new Date(date.getTime() - 3 * HOUR).toISOString().slice(0, 10);
  }

  const customer = (n: number) => ({
    customerFullName: `Cliente ${n}`,
    customerPhoneNumber: `34542006${String(10 + n).padStart(2, "0")}`,
  });

  before(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    prisma = (await import("../../../../core/shared/infra/prisma/prismaClient")).prisma;
    service = await import("./depositService");
    const everyDay = ["10:00", "11:00", "11:30", "12:00", "13:00"];
    const tenant = await prisma.tenant.create({
      data: {
        slug,
        name: "MG Test",
        settings: {
          create: {
            phone: "+5493454200683",
            mgCalendarEnabled: true,
            bookingLimitDate: addDaysToDateKey(argentinaDateKey(new Date()), 30),
            weeklySchedule: { 0: everyDay, 1: everyDay, 2: everyDay, 3: everyDay, 4: everyDay, 5: everyDay, 6: everyDay },
            transferAlias: "alias.de.prueba",
            transferCbu: "0000000000000000000000",
            transferHolder: "Titular de Prueba",
          },
        },
      },
    });
    tenantId = tenant.id;
  });

  after(async () => {
    if (tenantId) await prisma.tenant.delete({ where: { id: tenantId } });
    await prisma.$disconnect();
  });

  const book = (n: number, serviceName: string, time: string, method: "cash" | "mercadopago" | "transfer" = "cash", now?: Date) =>
    service.createBooking({ tenantId, tenantSlug: slug, serviceName, startsAt: at(time), method, now, ...customer(n) });

  test("dos reservas simultáneas del mismo horario: solo una gana", async () => {
    nextDay();
    const results = await Promise.allSettled([book(1, "corte", "10:00"), book(2, "corte", "10:00")]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    assert.equal((rejected.reason as { code: string }).code, "slot_taken");
  });

  test("un combo de 90 min bloquea el turno de las 11:00 pero no el de las 11:30", async () => {
    nextDay();
    await book(1, "combo", "10:00");
    await assert.rejects(book(2, "corte", "11:00"), { code: "slot_taken" });
    await assert.doesNotReject(book(3, "barba", "11:30"));
  });

  test("la seña en efectivo no se acepta el mismo día del turno", async () => {
    const todayKey = argentinaDateKey(new Date());
    await prisma.barbershopDepositDate.upsert({
      where: { tenantId_date: { tenantId, date: todayKey } },
      create: { tenantId, date: todayKey },
      update: {},
    });
    const now = new Date(`${todayKey}T10:00:00-03:00`);
    await assert.rejects(
      service.createBooking({
        tenantId,
        tenantSlug: slug,
        serviceName: "corte",
        startsAt: new Date(`${todayKey}T12:00:00-03:00`),
        method: "cash",
        now,
        ...customer(8),
      }),
      { code: "cash_deposit_same_day" },
    );
  });

  test("el efectivo queda pendiente sin plazo y se confirma a mano", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const now = new Date();
    const result = await book(1, "combo", "12:00", "cash", now);
    assert.equal(result.depositRequired, true);
    assert.equal(result.depositAmountInArs, 10000);
    assert.equal(result.depositStatus, "pending_cash");
    assert.equal(result.whatsappNotified, false);
    assert.equal(result.holdExpiresAt, null);

    await assert.rejects(book(2, "corte", "12:00", "cash", now), { code: "slot_taken" });
    await assert.rejects(book(3, "corte", "11:30", "cash", now), { code: "slot_taken" });
    assert.ok(!(await service.expireStaleHolds(tenantId, new Date(now.getTime() + 25 * HOUR))).expired.includes(result.appointmentId));
    await assert.rejects(book(4, "corte", "12:00", "cash", new Date(now.getTime() + 25 * HOUR)), { code: "slot_taken" });

    const confirmed = await service.confirmReceivedDeposit({
      tenantId,
      appointmentId: result.appointmentId,
      actor: "admin",
      now: new Date(at("12:00").getTime() + HOUR),
    });
    assert.equal(confirmed.changed, true);
    assert.equal(confirmed.expectsClientWhatsapp, true);
    assert.equal(confirmed.clientNotified, false);
    const row = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: result.appointmentId } });
    assert.equal(row.depositStatus, "confirmed");
    assert.equal(row.status, "SCHEDULED");
    const warning = await prisma.barbershopAppointmentEvent.findFirst({
      where: { appointmentId: result.appointmentId, detail: "No se pudo enviar la confirmación por WhatsApp al cliente" },
    });
    assert.ok(warning);
    assert.ok(!(await service.expireStaleHolds(tenantId, new Date(now.getTime() + 25 * HOUR))).expired.includes(result.appointmentId));
  });

  test("cancelar una seña pendiente libera el horario y el efectivo no vence solo", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const now = new Date();
    const pending = await book(1, "corte", "10:00", "transfer", now);
    await service.transitionDeposit({
      tenantId,
      appointmentId: pending.appointmentId,
      to: "cancelled",
      actor: "admin",
      detail: "Cancelado por el admin",
      paymentStatus: "cancelled",
      now,
    });
    const row = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: pending.appointmentId } });
    assert.equal(row.status, "CANCELLED");
    assert.equal(row.depositStatus, "cancelled");
    assert.equal(row.paymentStatus, "cancelled");
    const event = await prisma.barbershopAppointmentEvent.findFirst({
      where: { appointmentId: pending.appointmentId, toStatus: "cancelled" },
    });
    assert.equal(event?.actor, "admin");
    assert.equal(await prisma.barbershopPaymentEvent.count({ where: { appointmentId: pending.appointmentId } }), 0);
    await assert.doesNotReject(book(2, "corte", "10:00", "cash", now));

    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const later = new Date();
    const cash = await book(3, "barba", "11:00", "cash", later);
    assert.equal(cash.holdExpiresAt, null);
    assert.ok(!(await service.expireStaleHolds(tenantId, new Date(later.getTime() + 25 * HOUR))).expired.includes(cash.appointmentId));
    const stillPending = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: cash.appointmentId } });
    assert.equal(stillPending.status, "SCHEDULED");
    assert.equal(stillPending.depositStatus, "pending_cash");
    await assert.rejects(book(4, "barba", "11:00", "cash", new Date(later.getTime() + 25 * HOUR)), { code: "slot_taken" });
    await service.transitionDeposit({
      tenantId,
      appointmentId: cash.appointmentId,
      to: "cancelled",
      actor: "admin",
      detail: "Cancelado por el admin",
      paymentStatus: "cancelled",
      now: new Date(later.getTime() + 25 * HOUR),
    });
    await assert.doesNotReject(book(5, "barba", "11:00", "cash", new Date(later.getTime() + 25 * HOUR)));
  });

  test("la transferencia queda pendiente sin plazo, se confirma a mano y no se libera sola", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const now = new Date();
    const pending = await book(1, "corte", "10:00", "transfer", now);
    assert.equal(pending.depositStatus, "pending_transfer");
    assert.equal(pending.whatsappNotified, false);
    assert.equal(pending.holdExpiresAt, null);
    assert.ok(!(await service.expireStaleHolds(tenantId, new Date(now.getTime() + 25 * HOUR))).expired.includes(pending.appointmentId));
    await assert.rejects(book(2, "corte", "10:00", "cash", now), { code: "slot_taken" });

    const confirmed = await service.confirmReceivedDeposit({
      tenantId,
      appointmentId: pending.appointmentId,
      actor: "admin",
      now: new Date(now.getTime() + 25 * HOUR),
    });
    assert.equal(confirmed.changed, true);
    assert.equal(confirmed.expectsClientWhatsapp, true);
    assert.equal(confirmed.clientNotified, false);
    const row = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: pending.appointmentId } });
    assert.equal(row.depositStatus, "confirmed");
    assert.equal(row.status, "SCHEDULED");
    assert.ok(!(await service.expireStaleHolds(tenantId, new Date(now.getTime() + 25 * HOUR))).expired.includes(pending.appointmentId));

    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const later = new Date();
    const abandoned = await book(3, "corte", "11:00", "transfer", later);
    await prisma.barbershopAppointment.update({
      where: { id: abandoned.appointmentId },
      data: { holdExpiresAt: new Date(later.getTime() - HOUR) },
    });
    assert.ok(!(await service.expireStaleHolds(tenantId, new Date(later.getTime() + 25 * HOUR))).expired.includes(abandoned.appointmentId));
    const stillHeld = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: abandoned.appointmentId } });
    assert.equal(stillHeld.status, "SCHEDULED");
    assert.equal(stillHeld.depositStatus, "pending_transfer");
    await assert.rejects(book(4, "corte", "11:00", "cash", new Date(later.getTime() + 25 * HOUR)), { code: "slot_taken" });
    await service.confirmReceivedDeposit({
      tenantId,
      appointmentId: abandoned.appointmentId,
      actor: "admin",
      now: new Date(later.getTime() + 25 * HOUR),
    });
    const moved = await service.rescheduleDeposit({
      tenantId,
      appointmentId: abandoned.appointmentId,
      startsAt: at("12:00"),
      actor: "admin",
      now: new Date(later.getTime() + 25 * HOUR),
    });
    assert.equal(moved.startsAt, at("12:00").toISOString());
    await assert.doesNotReject(book(5, "corte", "11:00", "cash", new Date(later.getTime() + 25 * HOUR)));
  });

  test("Mercado Pago: monto erróneo no confirma, pago correcto confirma y la notificación repetida se ignora", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const now = new Date();
    const result = await book(1, "corte", "10:00", "mercadopago", now);
    const id = result.appointmentId;
    assert.equal(result.depositAmountInArs, 7500);
    assert.equal(result.whatsappNotified, false);
    assert.equal(new Date(result.holdExpiresAt as string).getTime() - now.getTime(), 30 * 60 * 1000);

    const wrong = await service.applyMercadoPagoPayment({ tenantId, appointmentId: id, paymentId: "p1", providerStatus: "approved", amount: 100 });
    assert.equal(wrong, "amount_mismatch");
    assert.equal((await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id } })).depositStatus, "pending_payment");

    const ok = await service.applyMercadoPagoPayment({ tenantId, appointmentId: id, paymentId: "p2", providerStatus: "approved", amount: 7500 });
    assert.equal(ok, "confirmed");
    const repeated = await service.applyMercadoPagoPayment({ tenantId, appointmentId: id, paymentId: "p2", providerStatus: "approved", amount: 7500 });
    assert.equal(repeated, "duplicate");

    // Un turno con pago acreditado nunca se libera por vencimiento.
    await service.expireStaleHolds(tenantId, new Date(now.getTime() + 48 * HOUR));
    assert.equal((await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id } })).depositStatus, "confirmed");
  });

  test("Mercado Pago: un rechazo no pisa un turno ya pagado", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const result = await book(1, "barba", "10:00", "mercadopago");
    await service.applyMercadoPagoPayment({ tenantId, appointmentId: result.appointmentId, paymentId: "q1", providerStatus: "approved", amount: 5000 });
    await service.applyMercadoPagoPayment({ tenantId, appointmentId: result.appointmentId, paymentId: "q2", providerStatus: "rejected", amount: 5000 });
    const row = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: result.appointmentId } });
    assert.equal(row.depositStatus, "confirmed");
    assert.equal(row.paymentStatus, "deposit_paid");
  });

  test("pago tardío: reactiva si el horario sigue libre y avisa si ya lo tomaron", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const now = new Date();
    const first = await book(1, "corte", "10:00", "mercadopago", now);
    await service.expireStaleHolds(tenantId, new Date(now.getTime() + HOUR));
    const late = await service.applyMercadoPagoPayment({ tenantId, appointmentId: first.appointmentId, paymentId: "t1", providerStatus: "approved", amount: 7500 });
    assert.equal(late, "confirmed");

    const second = await book(2, "corte", "11:00", "mercadopago", now);
    await service.expireStaleHolds(tenantId, new Date(now.getTime() + HOUR));
    await book(3, "corte", "11:00", "cash");
    const taken = await service.applyMercadoPagoPayment({ tenantId, appointmentId: second.appointmentId, paymentId: "t2", providerStatus: "approved", amount: 7500 });
    assert.equal(taken, "late_slot_taken");
  });

  test("reprogramar conserva la seña una sola vez y libera el horario anterior", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const now = new Date();
    const result = await book(1, "corte", "10:00", "cash", now);
    await service.transitionDeposit({
      tenantId,
      appointmentId: result.appointmentId,
      to: "confirmed",
      actor: "admin",
      now,
    });

    const moved = await service.rescheduleDeposit({
      tenantId,
      appointmentId: result.appointmentId,
      startsAt: at("12:00"),
      actor: "admin",
      now,
    });
    assert.equal(moved.startsAt, at("12:00").toISOString());

    const row = await prisma.barbershopAppointment.findUnique({ where: { id: result.appointmentId } });
    assert.equal(row?.rescheduledOnce, true);
    assert.equal(row?.depositStatus, "confirmed");
    assert.equal(row?.status, "SCHEDULED");

    await assert.rejects(
      service.rescheduleDeposit({
        tenantId,
        appointmentId: result.appointmentId,
        startsAt: at("13:00"),
        actor: "admin",
        now: new Date(at("12:00").getTime() - 2 * HOUR),
      }),
      { code: "reschedule_already_used" },
    );

    await assert.doesNotReject(book(2, "corte", "10:00", "cash", now));
  });

  test("avisar que no viene libera el horario y la seña espera la reprogramación", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const now = new Date();
    const result = await book(1, "corte", "10:00", "cash", now);
    await service.transitionDeposit({
      tenantId,
      appointmentId: result.appointmentId,
      to: "confirmed",
      actor: "admin",
      now,
    });

    await service.holdDepositForReschedule({
      tenantId,
      appointmentId: result.appointmentId,
      actor: "admin",
      now,
    });

    const held = await prisma.barbershopAppointment.findUnique({ where: { id: result.appointmentId } });
    assert.equal(held?.status, "CANCELLED");
    assert.equal(held?.depositStatus, "pending_reschedule");
    await assert.doesNotReject(book(2, "corte", "10:00", "cash", now));

    const moved = await service.rescheduleHeldDeposit({
      tenantId,
      appointmentId: result.appointmentId,
      startsAt: at("12:00"),
      actor: "admin",
      now,
    });
    assert.equal(moved.startsAt, at("12:00").toISOString());

    const row = await prisma.barbershopAppointment.findUnique({ where: { id: result.appointmentId } });
    assert.equal(row?.status, "SCHEDULED");
    assert.equal(row?.depositStatus, "confirmed");
    assert.equal(row?.rescheduledOnce, true);
    await assert.rejects(book(3, "corte", "12:00", "cash", now), { code: "slot_taken" });
  });

  test("la falta puede reprogramarse una sola vez a un turno nuevo, con la seña original", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const createdAt = new Date(at("10:00").getTime() - 2 * HOUR);
    const result = await book(4, "corte", "10:00", "cash", createdAt);
    await service.transitionDeposit({
      tenantId,
      appointmentId: result.appointmentId,
      to: "confirmed",
      actor: "admin",
      now: createdAt,
    });

    const afterStart = new Date(at("10:00").getTime() + HOUR);
    const created = await service.rescheduleAfterAbsence({
      tenantId,
      appointmentId: result.appointmentId,
      startsAt: at("13:00"),
      actor: "admin",
      now: afterStart,
    });

    const original = await prisma.barbershopAppointment.findUnique({ where: { id: result.appointmentId } });
    const next = await prisma.barbershopAppointment.findUnique({ where: { id: created.appointmentId } });
    assert.equal(original?.status, "CANCELLED");
    assert.equal(original?.depositStatus, "rescheduled");
    assert.equal(original?.rescheduledOnce, true);
    assert.equal(next?.status, "SCHEDULED");
    assert.equal(next?.depositStatus, "confirmed");
    assert.equal(next?.rescheduledOnce, true);
    assert.equal(next?.depositAmountInArs, original?.depositAmountInArs);

    const link = await prisma.barbershopAppointmentEvent.findFirst({
      where: { appointmentId: result.appointmentId, toStatus: "rescheduled" },
    });
    assert.match(link?.detail ?? "", new RegExp(created.appointmentId));

    await assert.rejects(
      service.rescheduleAfterAbsence({
        tenantId,
        appointmentId: result.appointmentId,
        startsAt: at("12:00"),
        actor: "admin",
        now: afterStart,
      }),
      { code: "reschedule_already_used" },
    );
    await assert.rejects(
      service.rescheduleDeposit({
        tenantId,
        appointmentId: created.appointmentId,
        startsAt: at("12:00"),
        actor: "admin",
        now: createdAt,
      }),
      { code: "reschedule_already_used" },
    );
  });

  test("pasados 6 días desde el turno, la falta ya no reprograma", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const createdAt = new Date(at("10:00").getTime() - 2 * HOUR);
    const result = await book(5, "corte", "10:00", "cash", createdAt);
    await service.transitionDeposit({
      tenantId,
      appointmentId: result.appointmentId,
      to: "confirmed",
      actor: "admin",
      now: createdAt,
    });

    const afterWindow = new Date(at("10:00").getTime() + 7 * 24 * HOUR);
    const laterSlot = new Date(at("10:00").getTime() + 8 * 24 * HOUR);
    await assert.rejects(
      service.rescheduleAfterAbsence({
        tenantId,
        appointmentId: result.appointmentId,
        startsAt: laterSlot,
        actor: "admin",
        now: afterWindow,
      }),
      { code: "reschedule_window_closed" },
    );
  });

  test("Mercado Pago con seña no confirma si el pago no se acredita", async () => {
    nextDay();
    await prisma.barbershopDepositDate.create({ data: { tenantId, date: dayKey } });
    const now = new Date();
    const result = await book(1, "corte", "13:00", "mercadopago", now);
    assert.equal(result.depositStatus, "pending_payment");
    assert.equal(result.whatsappNotified, false);
    await service.applyMercadoPagoPayment({
      tenantId, appointmentId: result.appointmentId, paymentId: "rej-1", providerStatus: "rejected", amount: 7500, now,
    });
    await service.applyMercadoPagoPayment({
      tenantId, appointmentId: result.appointmentId, paymentId: "pend-1", providerStatus: "pending", amount: 7500, now,
    });
    const row = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: result.appointmentId } });
    assert.equal(row.depositStatus, "pending_payment");
    assert.equal(row.status, "SCHEDULED");
    assert.ok((await service.expireStaleHolds(tenantId, new Date(now.getTime() + 30 * 60 * 1000 + 1000))).expired.includes(result.appointmentId));
  });

  test("sin seña, la transferencia reserva el turno con el alias del panel", async () => {
    nextDay();
    const result = await book(1, "barba", "13:00", "transfer");
    assert.equal(result.depositRequired, false);
    assert.equal(result.depositStatus, null);
    const row = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: result.appointmentId } });
    assert.equal(row.status, "SCHEDULED");
    assert.equal(row.paymentMethod, "transfer");
    assert.equal(row.depositRequired, false);
  });

  test("sin seña, Mercado Pago retiene los minutos, espera el pago para avisar y libera si vence", async () => {
    nextDay();
    const now = new Date();
    const pending = await book(1, "corte", "10:00", "mercadopago", now);
    assert.equal(pending.depositRequired, false);
    assert.equal(pending.whatsappNotified, false);
    assert.equal(pending.businessWhatsappSent, null);
    assert.equal(pending.clientWhatsappSent, null);
    assert.equal(new Date(pending.holdExpiresAt as string).getTime() - now.getTime(), 30 * 60 * 1000);
    await assert.rejects(book(2, "corte", "10:00", "cash", now), { code: "slot_taken" });

    const paying = await book(3, "barba", "13:00", "mercadopago", now);
    assert.equal(
      await service.applyMercadoPagoPayment({
        tenantId,
        appointmentId: paying.appointmentId,
        paymentId: "nd-1",
        providerStatus: "approved",
        amount: 10000,
        now,
      }),
      "confirmed",
    );
    const paid = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: paying.appointmentId } });
    assert.equal(paid.paymentStatus, "paid");
    assert.equal(paid.status, "SCHEDULED");
    assert.equal(paid.holdExpiresAt, null);

    assert.ok(
      (await service.expireStaleHolds(tenantId, new Date(now.getTime() + 30 * 60 * 1000 + 1000))).expired.includes(
        pending.appointmentId,
      ),
    );
    const expired = await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: pending.appointmentId } });
    assert.equal(expired.status, "CANCELLED");
    await assert.doesNotReject(book(4, "corte", "10:00", "cash"));

    const late = await book(5, "corte", "11:00", "mercadopago", now);
    await service.expireStaleHolds(tenantId, new Date(now.getTime() + 30 * 60 * 1000 + 1000));
    assert.equal(
      await service.applyMercadoPagoPayment({
        tenantId,
        appointmentId: late.appointmentId,
        paymentId: "nd-late",
        providerStatus: "approved",
        amount: 15000,
        now,
      }),
      "confirmed",
    );
    assert.equal((await prisma.barbershopAppointment.findUniqueOrThrow({ where: { id: late.appointmentId } })).status, "SCHEDULED");

    const takenHold = await book(6, "corte", "12:00", "mercadopago", now);
    await service.expireStaleHolds(tenantId, new Date(now.getTime() + 30 * 60 * 1000 + 1000));
    await book(7, "corte", "12:00", "cash");
    assert.equal(
      await service.applyMercadoPagoPayment({
        tenantId,
        appointmentId: takenHold.appointmentId,
        paymentId: "nd-taken",
        providerStatus: "approved",
        amount: 15000,
        now,
      }),
      "late_slot_taken",
    );
  });

  test("hoy pide 60 minutos de anticipación, o 30 en un horario express", async () => {
    nextDay();
    const now = at("09:10");
    await assert.rejects(book(1, "corte", "10:00", "cash", now), { code: "too_soon" });
    await assert.doesNotReject(book(2, "corte", "11:00", "cash", now));

    const expressNow = at("12:40");
    await assert.rejects(book(3, "corte", "13:00", "cash", expressNow), { code: "too_soon" });
    await assert.doesNotReject(book(4, "barba", "13:00", "cash", at("12:30")));

    const availability = await service.getDayAvailability({
      tenantId,
      tenantSlug: slug,
      dateKey: dayKey,
      serviceName: "corte",
      now,
    });
    assert.equal(availability.slots.find((slot) => slot.label === "10:00")?.status, "closed");
    assert.equal(availability.slots.find((slot) => slot.label === "10:00")?.minAdvanceMinutes, 60);
    assert.equal(availability.slots.find((slot) => slot.label === "13:00")?.minAdvanceMinutes, 30);
  });

  test("no se puede reservar más allá de la fecha límite ni en el pasado", async () => {
    await assert.rejects(
      service.createBooking({
        tenantId, tenantSlug: slug, serviceName: "corte", method: "cash", ...customer(1),
        startsAt: new Date(Date.now() + 40 * 24 * HOUR),
      }),
      { code: "too_far" },
    );
    await assert.rejects(
      service.createBooking({
        tenantId, tenantSlug: slug, serviceName: "corte", method: "cash", ...customer(1),
        startsAt: new Date(Date.now() - HOUR),
      }),
      { code: "past" },
    );
  });

  test("el calendario usa la grilla semanal y la fecha límite", async () => {
    const cal = await service.getCalendarInfo(tenantId);
    assert.ok(cal.lastDate >= cal.today);
    assert.ok(cal.openDates.includes(cal.today));
    assert.equal(cal.openDates.every((date) => date <= cal.lastDate), true);
  });

  test("una excepción cierra o cambia solo esa fecha y no toca weeklySchedule", async () => {
    const { saveScheduleException, deleteScheduleException } = await import("./scheduleExceptions");
    const beforeWeekly = (await prisma.barbershopTenantSettings.findUniqueOrThrow({ where: { tenantId } })).weeklySchedule;
    nextDay();
    const closedDay = dayKey;
    nextDay();
    const changedDay = dayKey;
    try {
      await saveScheduleException(tenantId, closedDay, []);
      await saveScheduleException(tenantId, changedDay, ["15:00"]);
      const closed = await service.getDayAvailability({ tenantId, tenantSlug: slug, dateKey: closedDay, serviceName: "corte" });
      const changed = await service.getDayAvailability({ tenantId, tenantSlug: slug, dateKey: changedDay, serviceName: "corte" });
      assert.equal(closed.slots.length, 0);
      assert.deepEqual(changed.slots.map((slot) => slot.label), ["15:00"]);
      const cal = await service.getCalendarInfo(tenantId);
      assert.equal(cal.openDates.includes(closedDay), false);
      assert.equal(cal.openDates.includes(changedDay), true);
      await assert.rejects(
        service.createBooking({
          tenantId, tenantSlug: slug, serviceName: "corte", method: "cash", ...customer(1),
          startsAt: new Date(`${closedDay}T10:00:00-03:00`),
        }),
        { code: "not_in_schedule" },
      );
    } finally {
      await deleteScheduleException(tenantId, closedDay);
      await deleteScheduleException(tenantId, changedDay);
    }
    const afterWeekly = (await prisma.barbershopTenantSettings.findUniqueOrThrow({ where: { tenantId } })).weeklySchedule;
    assert.deepEqual(afterWeekly, beforeWeekly);
  });
});
