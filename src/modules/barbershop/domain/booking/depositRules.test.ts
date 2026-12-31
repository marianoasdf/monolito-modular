import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_DEPOSIT_TIMINGS,
  argentinaDateKey,
  blocksSlot,
  canTransition,
  addDaysToDateKey,
  checkBookableDate,
  isDateKey,
  resolveScheduleTimes,
  weekdayOfDateKey,
  isClosedByMinAdvance,
  minAdvanceMinutesForTime,
  computeDeposit,
  computeInitialHoldExpiry,
  depositAdminChoices,
  isWithinRescheduleWindow,
  mercadopagoAmountMatches,
  applyDaySlotOccupancy,
  slotsOverlap,
  cashDepositAllowed,
} from "./depositRules";

const at = (iso: string): Date => new Date(iso);

test("seña del 50% de los servicios reales", () => {
  assert.deepEqual(computeDeposit(15000), { depositInArs: 7500, remainderInArs: 7500 });
  assert.deepEqual(computeDeposit(10000), { depositInArs: 5000, remainderInArs: 5000 });
  assert.deepEqual(computeDeposit(20000), { depositInArs: 10000, remainderInArs: 10000 });
  assert.deepEqual(computeDeposit(10001), { depositInArs: 5001, remainderInArs: 5000 });
  assert.throws(() => computeDeposit(0));
});

test("superposición considera la duración", () => {
  const combo = at("2026-12-15T13:00:00Z"); // 10:00 AR, 90 min
  assert.equal(slotsOverlap(combo, 90, at("2026-12-15T14:00:00Z"), 60), true); // 11:00 cae adentro
  assert.equal(slotsOverlap(combo, 90, at("2026-12-15T14:30:00Z"), 30), false); // 11:30 recién termina
  assert.equal(slotsOverlap(at("2026-12-15T12:00:00Z"), 60, combo, 90), false); // termina justo al empezar
  assert.equal(slotsOverlap(at("2026-12-15T12:30:00Z"), 60, combo, 90), true);
});

test("la grilla del día tacha el horario que se cruza y deja el que empieza justo al terminar", () => {
  const slots = ["22:00", "22:30", "23:00"].map((time) => ({
    startsAt: `2026-12-18T${time}:00-03:00`,
    status: "available" as const,
  }));
  const statusAt = (blocking: { startsAt: string; durationInMinutes: number }[], duration: number, time: string) =>
    applyDaySlotOccupancy(slots, blocking, duration).find((slot) => slot.startsAt.endsWith(`T${time}:00-03:00`))?.status;

  const comboAt22 = [{ startsAt: "2026-12-18T22:00:00-03:00", durationInMinutes: 90 }];
  assert.equal(statusAt(comboAt22, 60, "23:00"), "occupied");
  assert.equal(statusAt(comboAt22, 30, "23:00"), "occupied");

  const corteAt2230 = [{ startsAt: "2026-12-18T22:30:00-03:00", durationInMinutes: 60 }];
  assert.equal(statusAt(corteAt2230, 30, "23:00"), "occupied");

  const barbaAt2230 = [{ startsAt: "2026-12-18T22:30:00-03:00", durationInMinutes: 30 }];
  assert.equal(statusAt(barbaAt2230, 60, "23:00"), "available");
  assert.equal(statusAt(barbaAt2230, 30, "23:00"), "available");
  assert.equal(statusAt(barbaAt2230, 90, "23:00"), "available");
});

test("plazos de retención por medio de pago", () => {
  const now = at("2026-12-15T12:00:00Z");
  assert.equal(computeInitialHoldExpiry(now, DEFAULT_DEPOSIT_TIMINGS).toISOString(), "2026-12-15T12:30:00.000Z");
  assert.equal(computeInitialHoldExpiry(now, { mpHoldMinutes: 5 }).toISOString(), "2026-12-15T12:05:00.000Z");
});

test("transiciones válidas e inválidas", () => {
  assert.equal(canTransition("pending_transfer", "confirmed"), true);
  assert.equal(canTransition("pending_transfer", "pending_payment"), false);
  assert.equal(canTransition("pending_cash", "confirmed"), true);
  assert.equal(canTransition("expired", "cancelled"), false);
  assert.equal(canTransition("cancelled", "confirmed"), false);
  assert.equal(canTransition("confirmed", "pending_reschedule"), true);
  assert.equal(canTransition("pending_reschedule", "cancelled"), true);
  assert.equal(canTransition("pending_reschedule", "confirmed"), false);
});

test("bloqueo de horario por retención", () => {
  const now = at("2026-12-15T12:00:00Z");
  const future = at("2026-12-15T12:30:00Z");
  const past = at("2026-12-15T11:59:00Z");
  assert.equal(blocksSlot(null, null, now), true);
  assert.equal(blocksSlot("confirmed", null, now), true);
  assert.equal(blocksSlot("pending_payment", future, now), true);
  assert.equal(blocksSlot("pending_payment", past, now), false);
  assert.equal(blocksSlot("pending_cash", null, now), true);
  assert.equal(blocksSlot("pending_transfer", null, now), true);
  assert.equal(blocksSlot("pending_cash", past, now), true);
  assert.equal(blocksSlot("pending_transfer", past, now), true);
  assert.equal(blocksSlot("expired", future, now), false);
  assert.equal(blocksSlot("cancelled", future, now), false);
  assert.equal(blocksSlot("pending_reschedule", null, now), false);
});

test("fecha límite: hoy y hasta esa fecha, inclusive, en hora Argentina", () => {
  const now = at("2026-12-15T15:00:00Z"); // 12:00 AR
  assert.deepEqual(checkBookableDate(at("2026-12-15T16:00:00Z"), now, "2027-01-14"), { ok: true });
  assert.deepEqual(checkBookableDate(at("2027-01-14T15:00:00Z"), now, "2027-01-14"), { ok: true });
  assert.deepEqual(checkBookableDate(at("2027-01-15T15:00:00Z"), now, "2027-01-14"), { ok: false, reason: "too_far" });
  assert.deepEqual(checkBookableDate(at("2026-12-16T15:00:00Z"), now, null), { ok: false, reason: "too_far" });
  assert.deepEqual(checkBookableDate(at("2026-12-15T14:00:00Z"), now, "2027-01-14"), { ok: false, reason: "past" });
  assert.equal(argentinaDateKey(at("2026-12-16T02:00:00Z")), "2026-12-15");
});

test("excepción de agenda: sin fila hereda la semana; lista vacía cierra el día", () => {
  assert.deepEqual(resolveScheduleTimes(["10:00", "11:00"], null), ["10:00", "11:00"]);
  assert.deepEqual(resolveScheduleTimes(["10:00", "11:00"], []), []);
  assert.deepEqual(resolveScheduleTimes(["10:00", "11:00"], ["12:00"]), ["12:00"]);
  assert.equal(isDateKey("2026-12-22"), true);
  assert.equal(isDateKey("2026-02-31"), false);
  assert.equal(addDaysToDateKey("2026-12-22", 30), "2027-01-21");
  assert.equal(weekdayOfDateKey("2026-12-22"), 2);
});

test("anticipación mínima: 60 minutos, o 30 en un horario express", () => {
  const expressSlots = ["13:00", "19:00"];
  assert.equal(minAdvanceMinutesForTime("13:00", expressSlots, 60, 30), 30);
  assert.equal(minAdvanceMinutesForTime("16:00", expressSlots, 60, 30), 60);

  const now = at("2026-12-15T15:00:00Z"); // 12:00 AR
  assert.equal(isClosedByMinAdvance(at("2026-12-15T15:59:00Z"), now, 60), true);
  assert.equal(isClosedByMinAdvance(at("2026-12-15T16:00:00Z"), now, 60), false);
  assert.equal(isClosedByMinAdvance(at("2026-12-15T15:29:00Z"), now, 30), true);
  assert.equal(isClosedByMinAdvance(at("2026-12-15T15:30:00Z"), now, 30), false);
  assert.equal(isClosedByMinAdvance(at("2026-12-15T14:59:00Z"), now, 0), true);
  assert.equal(isClosedByMinAdvance(at("2026-12-15T15:00:00Z"), now, 0), false);
});

test("el admin puede reprogramar una vez antes del turno, con o sin 24 h, y la falta dentro de 6 días", () => {
  const start = at("2026-12-20T15:00:00Z"); // 12:00 AR
  const withNotice = depositAdminChoices(start, at("2026-12-19T15:00:00Z"), false);
  assert.equal(withNotice.canRescheduleKeepingDeposit, true);
  assert.equal(withNotice.canRescheduleAfterAbsence, false);
  assert.equal(withNotice.canHoldForReschedule, true);
  const shortNotice = depositAdminChoices(start, at("2026-12-19T16:00:00Z"), false);
  assert.equal(shortNotice.canRescheduleKeepingDeposit, true);
  const used = depositAdminChoices(start, at("2026-12-19T16:00:00Z"), true);
  assert.equal(used.canRescheduleKeepingDeposit, false);
  assert.equal(used.canRescheduleAfterAbsence, false);
  const absence = depositAdminChoices(start, at("2026-12-20T15:00:01Z"), false);
  assert.equal(absence.appointmentPassed, true);
  assert.equal(absence.canRescheduleKeepingDeposit, false);
  assert.equal(absence.canRescheduleAfterAbsence, true);
  assert.equal(absence.canHoldForReschedule, false);
  const lastDay = depositAdminChoices(start, at("2026-12-26T15:00:00Z"), false); // 26/12 AR, 6 días después
  assert.equal(lastDay.daysSinceAppointment, 6);
  assert.equal(lastDay.canRescheduleAfterAbsence, true);
  const closed = depositAdminChoices(start, at("2026-12-27T03:00:00Z"), false); // 27/12 00:00 AR
  assert.equal(closed.daysSinceAppointment, 7);
  assert.equal(closed.rescheduleWindowOpen, false);
  assert.equal(closed.canRescheduleAfterAbsence, false);
  const absenceUsed = depositAdminChoices(start, at("2026-12-20T16:00:00Z"), true);
  assert.equal(absenceUsed.canRescheduleAfterAbsence, false);
  assert.equal(isWithinRescheduleWindow(start, at("2026-12-26T02:59:00Z")), true); // 25/12 23:59 AR
  assert.equal(isWithinRescheduleWindow(start, at("2026-12-27T03:00:00Z")), false);
});

test("la seña en efectivo no se ofrece el mismo día del turno", () => {
  const now = at("2026-12-27T15:00:00Z"); // 12:00 AR del 27
  assert.equal(cashDepositAllowed(at("2026-12-27T21:00:00Z"), now), false);
  assert.equal(cashDepositAllowed(at("2026-12-28T13:00:00Z"), now), true);
});

test("el importe de Mercado Pago tolera decimales de centavo y rechaza otro monto", () => {
  assert.equal(mercadopagoAmountMatches(7500, 7500), true);
  assert.equal(mercadopagoAmountMatches(7500.004, 7500), true);
  assert.equal(mercadopagoAmountMatches(7499.5, 7500), false);
  assert.equal(mercadopagoAmountMatches(null, 7500), false);
});
