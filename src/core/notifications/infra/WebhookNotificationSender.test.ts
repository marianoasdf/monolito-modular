import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { WebhookNotificationSender } from "./WebhookNotificationSender";

const originalFetch = globalThis.fetch;
const templates: string[] = [];
const templateLanguages: string[] = [];
const templateParameters: string[][] = [];

function installFetch(fail: string[] = []): void {
  templates.length = 0;
  templateLanguages.length = 0;
  templateParameters.length = 0;
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      template: { name: string; language: { code: string }; components: Array<{ parameters: Array<{ text: string }> }> };
    };
    templates.push(body.template.name);
    templateLanguages.push(body.template.language.code);
    templateParameters.push(body.template.components[0]?.parameters.map((parameter) => parameter.text) ?? []);
    if (fail.includes(body.template.name)) {
      return new Response("rejected", { status: 400 });
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const message = {
  tenantId: "tenant",
  recipient: "5493454200683",
  subject: "Nueva reserva",
  body: "cuerpo",
  metadata: {
    customerName: "Ana\nPerez",
    customerPhoneNumber: "5493454200683",
    serviceName: "corte",
    startsAtIso: "2026-12-20T13:00:00.000Z",
    notes: "hola\t\n  mundo",
    paymentMethod: "Transferencia",
  },
};

test("una reserva normal avisa al negocio y al cliente", async () => {
  installFetch();
  await new WebhookNotificationSender("phone", "token", "5493454000000").send(message);
  assert.deepEqual(templates, ["barbershop_appointment_v2", "barbershop_confirmation_v2"]);
});

test("la transferencia pendiente avisa solo al negocio", async () => {
  installFetch();
  await new WebhookNotificationSender("phone", "token", "5493454000000").send({
    ...message,
    metadata: { ...message.metadata, notify: "business" },
  });
  assert.deepEqual(templates, ["barbershop_appointment_v2"]);
});

test("confirmar la transferencia avisa solo al cliente", async () => {
  installFetch();
  await new WebhookNotificationSender("phone", "token", "5493454000000").send({
    ...message,
    metadata: { ...message.metadata, notify: "client" },
  });
  assert.deepEqual(templates, ["barbershop_confirmation_v2"]);
});

test("si falla el aviso al negocio, la confirmación al cliente igual se intenta", async () => {
  installFetch(["barbershop_appointment_v2"]);
  const delivery = await new WebhookNotificationSender("phone", "token", "5493454000000").send(message);
  assert.deepEqual(templates, ["barbershop_appointment_v2", "barbershop_confirmation_v2"]);
  assert.deepEqual(delivery, { businessSent: false, clientSent: true });
});

test("una plantilla aprobada sale con su idioma y sus parámetros", async () => {
  installFetch();
  await new WebhookNotificationSender("phone", "token", "5493454000000").sendApprovedTemplate(
    message.recipient,
    "barbershop_transfer_booking_v6",
    ["Ana", "corte", "20/12/2026, 10:00", "$10.000", "mg.barber", "MG Barber"],
    "en",
  );
  assert.deepEqual(templates, ["barbershop_transfer_booking_v6"]);
  assert.equal(templateLanguages[0], "en");
  assert.deepEqual(templateParameters[0]?.slice(3), ["$10.000", "mg.barber", "MG Barber"]);
});

test("si falla la confirmación al cliente, el envío lo informa sin darlo por enviado", async () => {
  installFetch(["barbershop_confirmation_v2"]);
  const delivery = await new WebhookNotificationSender("phone", "token", "5493454000000").send({
    ...message,
    metadata: { ...message.metadata, notify: "client" },
  });
  assert.deepEqual(delivery, { businessSent: false, clientSent: false });
});
