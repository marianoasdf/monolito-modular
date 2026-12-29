import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingWhatsappNotice } from "./bookingWhatsappNotice";

test("si el WhatsApp todavía no corresponde, no pide nada", () => {
  assert.deepEqual(
    bookingWhatsappNotice({
      whatsappDue: false,
      businessSent: null,
      clientSent: null,
      clientConfirmationExpected: true,
    }),
    { reservationLine: null, askBusiness: false },
  );
});

test("si el aviso al negocio todavía no tiene resultado, no pide nada", () => {
  assert.equal(
    bookingWhatsappNotice({
      whatsappDue: true,
      businessSent: null,
      clientSent: null,
      clientConfirmationExpected: true,
    }).askBusiness,
    false,
  );
});

test("si falló el aviso al negocio, pide que le escriban", () => {
  assert.equal(
    bookingWhatsappNotice({
      whatsappDue: true,
      businessSent: false,
      clientSent: true,
      clientConfirmationExpected: true,
    }).askBusiness,
    true,
  );
});

test("si al negocio le llegó y al cliente no, la reserva quedó hecha y no pide aviso", () => {
  assert.deepEqual(
    bookingWhatsappNotice({
      whatsappDue: true,
      businessSent: true,
      clientSent: false,
      clientConfirmationExpected: true,
    }),
    { reservationLine: "La reserva quedó hecha.", askBusiness: false },
  );
});
