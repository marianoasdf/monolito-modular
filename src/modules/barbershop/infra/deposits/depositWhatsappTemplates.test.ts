import assert from "node:assert/strict";
import { test } from "node:test";
import {
  TEMPLATE_DEPOSIT_CASH,
  TEMPLATE_DEPOSIT_CONFIRMED,
  TEMPLATE_DEPOSIT_PENDING,
  TEMPLATE_DEPOSIT_TRANSFER,
  TEMPLATE_LANGUAGE_TRANSFER_BOOKING,
  TEMPLATE_TRANSFER_BOOKING,
  depositTemplatesEnabled,
  formatDepositAmount,
  planConfirmedDepositTemplate,
  planCreateWhatsapp,
} from "./depositWhatsappTemplates";

test("las plantillas nuevas están habilitadas salvo que se apaguen a propósito", () => {
  assert.equal(depositTemplatesEnabled({}), true);
  assert.equal(depositTemplatesEnabled({ MG_WHATSAPP_DEPOSIT_TEMPLATES: "approved" }), true);
  assert.equal(depositTemplatesEnabled({ MG_WHATSAPP_DEPOSIT_TEMPLATES: "off" }), false);
  assert.equal(depositTemplatesEnabled({ MG_WHATSAPP_DEPOSIT_TEMPLATES: "false" }), false);
});

test("con las plantillas apagadas, la seña no le confirma el turno al cliente", () => {
  assert.deepEqual(planCreateWhatsapp({ templatesEnabled: false, depositRequired: true, method: "transfer" }), {
    business: "classic",
    client: "none",
  });
  assert.deepEqual(planCreateWhatsapp({ templatesEnabled: false, depositRequired: true, method: "cash" }), {
    business: "classic",
    client: "none",
  });
  assert.deepEqual(planCreateWhatsapp({ templatesEnabled: false, depositRequired: true, method: "mercadopago" }), {
    business: "classic",
    client: "none",
  });
  assert.deepEqual(planCreateWhatsapp({ templatesEnabled: false, depositRequired: false, method: "transfer" }), {
    business: "classic",
    client: "classic",
  });
  assert.equal(planConfirmedDepositTemplate(false), "classic");
});

test("con las plantillas aprobadas, cada seña usa su texto y Mercado Pago no", () => {
  const transfer = planCreateWhatsapp({ templatesEnabled: true, depositRequired: true, method: "transfer" });
  assert.equal(transfer.business, "pending");
  assert.equal(transfer.client, "deposit_transfer");
  const cash = planCreateWhatsapp({ templatesEnabled: true, depositRequired: true, method: "cash" });
  assert.equal(cash.client, "deposit_cash");
  assert.deepEqual(planCreateWhatsapp({ templatesEnabled: true, depositRequired: true, method: "mercadopago" }), {
    business: "classic",
    client: "none",
  });
  assert.deepEqual(planCreateWhatsapp({ templatesEnabled: true, depositRequired: false, method: "transfer" }), {
    business: "classic",
    client: "transfer_booking",
  });
  assert.deepEqual(planCreateWhatsapp({ templatesEnabled: true, depositRequired: false, method: "cash" }), {
    business: "classic",
    client: "classic",
  });
  assert.deepEqual(planCreateWhatsapp({ templatesEnabled: true, depositRequired: false, method: "mercadopago" }), {
    business: "none",
    client: "none",
  });
  assert.deepEqual(planCreateWhatsapp({ templatesEnabled: false, depositRequired: false, method: "mercadopago" }), {
    business: "none",
    client: "none",
  });
  assert.equal(planConfirmedDepositTemplate(true), "deposit_confirmed");
  assert.equal(TEMPLATE_DEPOSIT_TRANSFER, "barbershop_deposit_transfer_v6");
  assert.equal(TEMPLATE_DEPOSIT_CASH, "barbershop_deposit_cash_v6");
  assert.equal(TEMPLATE_DEPOSIT_PENDING, "barbershop_deposit_pending_v1");
  assert.equal(TEMPLATE_DEPOSIT_CONFIRMED, "barbershop_deposit_confirmed_v1");
  assert.equal(TEMPLATE_TRANSFER_BOOKING, "barbershop_transfer_booking_v6");
  assert.equal(TEMPLATE_LANGUAGE_TRANSFER_BOOKING, "en");
  assert.equal(formatDepositAmount(7500), "$7.500");
});
