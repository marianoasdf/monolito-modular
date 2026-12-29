import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveFeaturedService } from "../../../infra/content/PrismaBarbershopSiteProfileRepository";
import { validateCreateBarbershopAppointmentRequest } from "./validateCreateBarbershopAppointmentRequest";

test("el validador deja pasar transferencia para que la ruta responda 410 a MG o 400 al resto", () => {
  for (const paymentMethod of ["cash", "mercadopago", "transfer"]) {
    const result = validateCreateBarbershopAppointmentRequest({
      tenantId: "tenant",
      customerFullName: "Ana",
      customerPhoneNumber: "3454200683",
      barberId: "mgbarber-main-barber",
      serviceCode: "corte",
      serviceName: "corte",
      startsAt: "2026-12-20T13:00:00.000Z",
      durationInMinutes: 60,
      priceInArs: 15000,
      paymentMethod,
    });
    assert.equal(result.success, true);
  }
});

test("el alta clásica acepta solo serviceName, como el calendario", () => {
  const result = validateCreateBarbershopAppointmentRequest({
    tenantId: "tenant",
    customerFullName: "Ana",
    customerPhoneNumber: "3454200683",
    barberId: "mgbarber-main-barber",
    serviceName: "corte",
    startsAt: "2026-12-20T13:00:00.000Z",
    durationInMinutes: 60,
    priceInArs: 15000,
    paymentMethod: "cash",
  });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.serviceName, "corte");
    assert.equal(result.data.serviceCode, "corte");
  }
});

test("el alta clásica sigue aceptando el pedido de Rufian con serviceCode", () => {
  const result = validateCreateBarbershopAppointmentRequest({
    tenantId: "tenant",
    customerFullName: "Ana",
    customerPhoneNumber: "3454200683",
    barberId: "rufianbarbershop-main-barber",
    serviceCode: "corte",
    serviceName: "corte",
    startsAt: "2026-12-20T13:00:00.000Z",
    durationInMinutes: 60,
    priceInArs: 15000,
    paymentMethod: "cash",
  });
  assert.equal(result.success, true);
});

test("el servidor guarda el nombre del catálogo", () => {
  assert.equal(resolveFeaturedService("corte")?.name, "corte");
  assert.equal(resolveFeaturedService(undefined, "barba")?.name, "barba");
  assert.equal(resolveFeaturedService("corte-clasico"), null);
});
