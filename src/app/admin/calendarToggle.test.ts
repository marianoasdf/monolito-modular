/**
 * Prender o apagar el calendario de MG no toca las reservas ya hechas.
 * Usa el servicio, el panel y las acciones reales sobre una base en memoria,
 * para correr con `npm test` sin PostgreSQL.
 */
import assert from "node:assert/strict";
import Module from "node:module";
import { after, before, beforeEach, mock, test } from "node:test";
import React from "react";
import type { DepositMethod } from "../../modules/barbershop/domain/booking/depositRules";

type Row = Record<string, any>;

const TENANT = { tenantId: "tenant-mg", tenantSlug: "mgbarber" };
const TODAY = "2027-03-10";
const TOMORROW = "2027-03-11";
const at = (time: string, day = TODAY) => new Date(`${day}T${time}:00-03:00`);
const TIMES = ["10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00", "16:00", "17:00", "18:00"];

const tables: Record<string, Row[]> = {};
let nextId = 0;

const DEFAULTS: Record<string, Row> = {
  barbershopAppointment: {
    status: "SCHEDULED", notes: null, paymentMethod: "cash", paymentStatus: "not_required", totalInArs: null,
    depositRequired: false, depositAmountInArs: null, depositMethod: null, depositStatus: null, holdExpiresAt: null,
    mpPaymentId: null, rescheduledOnce: false, businessWhatsappSent: null, clientWhatsappSent: null,
  },
  barbershopAppointmentEvent: { detail: null },
};

const value = (v: unknown) => (v instanceof Date ? v.getTime() : (v as number));

function matchesField(actual: unknown, expected: unknown): boolean {
  if (expected === undefined) return true;
  if (expected === null || typeof expected !== "object" || expected instanceof Date) return value(actual) === value(expected);
  return Object.entries(expected as Row).every(([op, arg]) => {
    switch (op) {
      case "in": return arg.includes(actual);
      case "notIn": return !arg.includes(actual);
      case "not": return !matchesField(actual, arg);
      case "contains": return typeof actual === "string" && actual.includes(arg);
      case "gte": return actual != null && value(actual) >= value(arg);
      case "lt": return actual != null && value(actual) < value(arg);
      case "lte": return actual != null && value(actual) <= value(arg);
      default: throw new Error(`Operador no soportado en la base de prueba: ${op}`);
    }
  });
}

function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, expected]) => {
    if (key === "OR") return (expected as Row[]).some((item) => matches(row, item));
    if (key === "NOT") return !matches(row, expected);
    if (key === "tenantId_date" || key === "tenantId_provider") return matches(row, expected);
    return matchesField(row[key], expected);
  });
}

function withRelations(name: string, row: Row, include?: Row): Row {
  const copy = { ...row };
  if (include?.customer) copy.customer = tables.barbershopCustomer.find((c) => c.id === row.customerId);
  if (name === "tenant" && include?.settings) copy.settings = tables.barbershopTenantSettings.find((s) => s.tenantId === row.id) ?? null;
  if (name === "tenant" && include?.auth) copy.auth = null;
  return copy;
}

function defined(data: Row): Row {
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
}

function table(name: string) {
  const find = (where?: Row) => tables[name].filter((row) => matches(row, where));
  const one = async ({ where, include }: Row) => {
    const row = find(where)[0];
    return row ? withRelations(name, row, include) : null;
  };
  return {
    findUnique: one,
    findFirst: one,
    findMany: async ({ where, include, orderBy, take }: Row = {}) => {
      const rows = find(where).map((row) => withRelations(name, row, include));
      if (orderBy) {
        const [key, dir] = Object.entries(orderBy)[0];
        rows.sort((a, b) => (value(a[key]) < value(b[key]) ? -1 : 1) * (dir === "desc" ? -1 : 1));
      }
      return take ? rows.slice(0, take) : rows;
    },
    create: async ({ data }: Row) => {
      const row = { id: `id-${++nextId}`, createdAt: new Date(), ...DEFAULTS[name], ...defined(data) };
      tables[name].push(row);
      return { ...row };
    },
    update: async ({ where, data }: Row) => ({ ...Object.assign(find(where)[0], defined(data)) }),
    updateMany: async ({ where, data }: Row) => {
      const rows = find(where);
      rows.forEach((row) => Object.assign(row, defined(data)));
      return { count: rows.length };
    },
  };
}

const fakePrisma: Row = {
  $transaction: async (fn: (tx: Row) => unknown) => fn(fakePrisma),
  $executeRaw: async () => 1,
};
for (const name of ["tenant", "tenantAuth", "tenantIntegration", "barbershopTenantSettings", "barbershopAppointment",
  "barbershopCustomer", "barbershopDepositDate", "barbershopScheduleException", "barbershopAppointmentEvent", "barbershopPaymentEvent"]) {
  tables[name] = [];
  fakePrisma[name] = table(name);
}

const cookieJar = new Map<string, string>();
class Redirect extends Error {
  constructor(readonly to: string) { super(to); }
}
const stubs: Row = {
  "next/headers": {
    headers: () => new Headers(),
    cookies: () => ({
      get: (name: string) => (cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined),
      set: (name: string, v: string) => cookieJar.set(name, v),
      delete: (name: string) => cookieJar.delete(name),
    }),
  },
  "next/cache": { revalidatePath: () => undefined },
  "next/navigation": {
    redirect: (to: string) => { throw new Redirect(to); },
    notFound: () => { throw new Error("notFound"); },
    useRouter: () => ({}),
    useSearchParams: () => new URLSearchParams(),
  },
};

let service: typeof import("../../modules/barbershop/infra/deposits/depositService");
let panel: typeof import("./AdminPanel");
let deposits: typeof import("./DepositAdminSection");
let actions: typeof import("./actions");
let depositActions: typeof import("./depositActions");
let classicRoute: typeof import("../api/barbershop/appointments/route");

async function runAction(action: (form: FormData) => Promise<void>, fields: Record<string, string>): Promise<string> {
  const form = new FormData();
  for (const [k, v] of Object.entries({ tenantSlug: TENANT.tenantSlug, basePath: "/admin", ...fields })) form.set(k, v);
  try {
    await action(form);
  } catch (error) {
    if (error instanceof Redirect) return error.to;
    throw error;
  }
  throw new Error("La acción no redirigió");
}

async function setCalendar(enabled: boolean): Promise<void> {
  assert.equal(await runAction(depositActions.setMgCalendarEnabledAction, { enabled: String(enabled) }), "/admin?saved=1");
  assert.equal(tables.barbershopTenantSettings[0].mgCalendarEnabled, enabled);
}

/** Junta el texto del árbol que devuelve el panel, resolviendo la sección de señas. */
async function textOf(node: unknown): Promise<string> {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return (await Promise.all(node.map(textOf))).join("");
  const element = node as React.ReactElement<{ children?: unknown }>;
  if (element.type === deposits.DepositAdminSection) {
    return textOf(await deposits.DepositAdminSection(element.props as Parameters<typeof deposits.DepositAdminSection>[0]));
  }
  return `${await textOf(element.props?.children)}\n`;
}

async function renderPanel(): Promise<string> {
  return textOf(await panel.AdminPanel({ tenantSlug: TENANT.tenantSlug, basePath: "/admin", query: {} }));
}

function section(text: string, from: string, to: string): string {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start + 1);
  assert.ok(start >= 0 && end > start, `No se encontró la sección ${from}`);
  return text.slice(start, end);
}

let customerSeq = 0;
function book(name: string, time: string, opts: { service?: string; method?: DepositMethod; day?: string } = {}) {
  return service.createBooking({
    ...TENANT,
    customerFullName: name,
    customerPhoneNumber: `345420${String(1000 + ++customerSeq)}`,
    serviceName: opts.service ?? "corte",
    startsAt: at(time, opts.day),
    method: opts.method ?? "cash",
  });
}

async function slotStatus(time: string, serviceName: string, day = TODAY): Promise<string | undefined> {
  const dayView = await service.getDayAvailability({ ...TENANT, dateKey: day, serviceName });
  return dayView.slots.find((slot) => slot.label === time)?.status;
}

async function expectTaken(time: string, serviceName: string, opts: { method?: DepositMethod; day?: string } = {}) {
  assert.equal(await slotStatus(time, serviceName, opts.day), "occupied", `${serviceName} a las ${time} debería figurar ocupado`);
  await assert.rejects(book("Intruso", time, { service: serviceName, ...opts }), (error: unknown) =>
    error instanceof service.DepositServiceError && error.code === "slot_taken" && error.httpStatus === 409);
}

/** Un corte (60 min) a las `start` ocupa ese horario, se cruza con lo anterior y lo posterior, y deja libres los bordes. */
async function expectCorteOccupies(times: [string, string, string, string, string], opts: { method?: DepositMethod; day?: string } = {}) {
  const [before60, before30, start, after30, after60] = times;
  await expectTaken(start, "corte", opts);
  await expectTaken(after30, "barba", opts); // cruza por la duración del turno tomado
  await expectTaken(before30, "corte", opts); // cruza por la duración del turno nuevo
  await expectTaken(before60, "combo", opts);
  assert.equal(await slotStatus(before60, "corte", opts.day), "available");
  assert.equal(await slotStatus(before30, "barba", opts.day), "available");
  assert.equal(await slotStatus(after60, "combo", opts.day), "available");
}

const markDeposit = (date: string) => tables.barbershopDepositDate.push({ id: `d-${date}`, tenantId: TENANT.tenantId, date });
const snapshot = () => JSON.stringify(tables.barbershopAppointment);

before(async () => {
  (globalThis as Row).prisma = fakePrisma;
  (globalThis as Row).React = React; // tsconfig deja el JSX sin transformar
  process.env.ENCRYPTION_KEY = "0".repeat(64);
  process.env.ADMIN_SESSION_SECRET = "1".repeat(64);
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const original = loader._load;
  loader._load = function (request, ...rest) {
    return stubs[request] ?? original.call(this, request, ...rest);
  };
  mock.method(console, "warn", () => undefined);
  mock.method(console, "info", () => undefined);
  mock.timers.enable({ apis: ["Date"], now: at("08:00") });

  service = await import("../../modules/barbershop/infra/deposits/depositService");
  actions = await import("./actions");
  depositActions = await import("./depositActions");
  deposits = await import("./DepositAdminSection");
  panel = await import("./AdminPanel");
  classicRoute = await import("../api/barbershop/appointments/route");
});

after(() => {
  mock.timers.reset();
  mock.restoreAll();
});

beforeEach(async () => {
  mock.timers.setTime(at("08:00").getTime());
  for (const name of Object.keys(tables)) tables[name] = [];
  tables.tenant.push({ id: TENANT.tenantId, slug: TENANT.tenantSlug, name: "MG Barber" });
  tables.tenant.push({ id: "tenant-rufian", slug: "rufianbarbershop", name: "Rufian" });
  tables.barbershopTenantSettings.push({
    tenantId: TENANT.tenantId, publicName: "MG Barber", phone: "+5493454200683",
    weeklySchedule: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, TIMES])), expressSlots: ["13:00"],
    transferAlias: "alias.prueba", transferCbu: "0".repeat(22), transferHolder: "Titular",
    bookingLimitDate: "2027-03-20", mpHoldMinutes: 30, mgCalendarEnabled: false, skipMinAdvance: false,
  });
  assert.equal(await runAction(actions.loginAdminAction, { password: "admin-local" }), "/admin");
});

test("una reserva sin seña hecha con el calendario prendido sigue al apagarlo", async () => {
  await setCalendar(true);
  await book("Cliente Efectivo", "11:00");
  await book("Cliente Transfer", "14:00", { method: "transfer" });
  const paid = await book("Cliente Pago", "17:00", { method: "mercadopago" });
  assert.equal(await service.applyMercadoPagoPayment({
    tenantId: TENANT.tenantId, appointmentId: paid.appointmentId, paymentId: "p1", providerStatus: "approved", amount: 15000,
  }), "confirmed");
  const saved = snapshot();

  await setCalendar(false);
  const active = section(await renderPanel(), "Reservas activas (3)", "Pagos de Mercado Pago");
  for (const name of ["Cliente Efectivo", "Cliente Transfer", "Cliente Pago"]) assert.ok(active.includes(name));
  await expectCorteOccupies(["10:00", "10:30", "11:00", "11:30", "12:00"]);
  await expectTaken("14:30", "barba");
  await expectTaken("17:00", "barba");
  assert.equal(snapshot(), saved);
});

test("las reservas con seña siguen en el panel y ocupan su horario al apagar el calendario", async () => {
  await setCalendar(true);
  markDeposit(TODAY);
  const pending = await book("Seña Pendiente", "11:00", { method: "transfer" });
  const confirmed = await book("Seña Confirmada", "14:00", { method: "transfer" });
  const mp = await book("Seña Mercado", "17:00", { method: "mercadopago" });
  assert.ok(pending.depositRequired && confirmed.depositRequired && mp.depositRequired);
  await service.confirmReceivedDeposit({ tenantId: TENANT.tenantId, appointmentId: confirmed.appointmentId, actor: "admin" });
  const saved = snapshot();

  await setCalendar(false);
  const text = await renderPanel();
  const pendingSection = section(text, "Pendientes (2)", "Confirmadas");
  assert.ok(pendingSection.includes("Seña Pendiente") && pendingSection.includes("Seña Mercado"));
  assert.ok(section(text, "Confirmadas (1)", "Reprogramación pendiente").includes("Seña Confirmada"));
  await expectCorteOccupies(["10:00", "10:30", "11:00", "11:30", "12:00"]);
  await expectCorteOccupies(["13:00", "13:30", "14:00", "14:30", "15:00"]);
  await expectTaken("16:00", "combo");
  assert.equal(snapshot(), saved);

  // Con el calendario apagado se pueden terminar de cobrar y siguen ocupando.
  await service.confirmReceivedDeposit({ tenantId: TENANT.tenantId, appointmentId: pending.appointmentId, actor: "admin" });
  assert.equal(await service.applyMercadoPagoPayment({
    tenantId: TENANT.tenantId, appointmentId: mp.appointmentId, paymentId: "p2", providerStatus: "approved", amount: 7500,
  }), "confirmed");
  assert.ok((await renderPanel()).includes("Confirmadas (3)"));
  await expectTaken("11:30", "barba");
  await expectTaken("17:00", "barba");
});

test("una reserva de otro día sigue en el panel apagado y ocupa su horario cuando llega ese día", async () => {
  await setCalendar(true);
  await book("Futuro Sin Seña", "11:00", { day: TOMORROW });
  markDeposit(TOMORROW);
  await book("Futuro Con Seña", "14:00", { day: TOMORROW, method: "cash" });
  const saved = snapshot();

  await setCalendar(false);
  let text = await renderPanel();
  assert.ok(section(text, "Reservas activas (1)", "Pagos de Mercado Pago").includes("Futuro Sin Seña"));
  assert.ok(section(text, "Pendientes (1)", "Confirmadas").includes("Futuro Con Seña"));
  await assert.rejects(book("Intruso", "11:00", { day: TOMORROW }), { code: "today_only" });

  mock.timers.setTime(at("08:00", TOMORROW).getTime());
  assert.equal(await runAction(actions.loginAdminAction, { password: "admin-local" }), "/admin");
  text = await renderPanel();
  assert.ok(text.includes("Futuro Sin Seña") && text.includes("Futuro Con Seña"));
  await expectCorteOccupies(["10:00", "10:30", "11:00", "11:30", "12:00"], { day: TOMORROW });
  await expectCorteOccupies(["13:00", "13:30", "14:00", "14:30", "15:00"], { day: TOMORROW });
  assert.equal(snapshot(), saved);
});

for (const depositDay of [false, true]) {
  test(`una reserva hecha con el calendario apagado sigue al prenderlo (día ${depositDay ? "con" : "sin"} seña)`, async () => {
    if (depositDay) markDeposit(TODAY);
    const first = await book("Cliente De Hoy", "11:00");
    const hold = await book("Retención De Hoy", "14:00", { method: "mercadopago" });
    assert.equal(first.depositRequired, false);
    assert.equal(hold.depositRequired, false);
    const saved = snapshot();

    await setCalendar(true);
    assert.equal((await service.getDayAvailability({ ...TENANT, dateKey: TODAY, serviceName: "corte" })).requiresDeposit, depositDay);
    const active = section(await renderPanel(), "Reservas activas (2)", "Pagos de Mercado Pago");
    assert.ok(active.includes("Cliente De Hoy") && active.includes("Retención De Hoy"));
    await expectCorteOccupies(["10:00", "10:30", "11:00", "11:30", "12:00"], { method: "transfer" });
    await expectCorteOccupies(["13:00", "13:30", "14:00", "14:30", "15:00"], { method: "transfer" });
    assert.equal(snapshot(), saved);

    // Un turno pegado al anterior entra, y convive con los viejos al volver a apagar.
    const next = await book("Cliente Nuevo", "12:00", { method: "transfer" });
    assert.equal(next.depositRequired, depositDay);
    await setCalendar(false);
    const text = await renderPanel();
    assert.ok(text.includes("Cliente De Hoy") && text.includes("Cliente Nuevo"));
    await expectTaken("12:30", "barba");
    await expectTaken("11:30", "barba");
  });
}

test("reprogramar una seña con el calendario apagado respeta los cruces con reservas sin seña", async () => {
  await setCalendar(true);
  markDeposit(TODAY);
  const deposit = await book("Seña Movida", "11:00", { method: "transfer" });
  await service.confirmReceivedDeposit({ tenantId: TENANT.tenantId, appointmentId: deposit.appointmentId, actor: "admin" });
  await setCalendar(false);
  await book("Sin Seña", "14:00");
  await assert.rejects(
    service.rescheduleDeposit({ tenantId: TENANT.tenantId, appointmentId: deposit.appointmentId, startsAt: at("13:30"), actor: "admin" }),
    { code: "slot_taken" },
  );
});

test("el mismo teléfono con otro nombre no renombra el turno anterior", async () => {
  const phone = "3454200999";
  await service.createBooking({
    ...TENANT,
    customerFullName: "Guido",
    customerPhoneNumber: phone,
    serviceName: "corte",
    startsAt: at("11:00"),
    method: "cash",
  });
  await service.createBooking({
    ...TENANT,
    customerFullName: "Angel",
    customerPhoneNumber: phone,
    serviceName: "corte",
    startsAt: at("14:00"),
    method: "cash",
  });
  const names = tables.barbershopCustomer.map((row) => row.fullName).sort();
  assert.deepEqual(names, ["Angel", "Guido"]);
  const panelText = await renderPanel();
  assert.ok(panelText.includes("Guido") && panelText.includes("Angel"));
});

test("sin anticipación se reserva hasta que empieza el horario", async () => {
  mock.timers.setTime(at("10:20").getTime());
  assert.equal(await slotStatus("11:00", "corte"), "closed");
  assert.equal(await runAction(actions.setSkipMinAdvanceAction, { enabled: "true" }), "/admin?saved=1");
  assert.equal(tables.barbershopTenantSettings[0].skipMinAdvance, true);
  assert.equal(await slotStatus("11:00", "corte"), "available");
  await book("Cliente Tarde", "11:00");
  mock.timers.setTime(at("11:01").getTime());
  assert.equal(await slotStatus("11:00", "corte"), "closed");
  assert.equal(await slotStatus("10:30", "corte"), "closed");
  assert.equal(await runAction(actions.setSkipMinAdvanceAction, { enabled: "false" }), "/admin?saved=1");
  assert.equal(tables.barbershopTenantSettings[0].skipMinAdvance, false);
});

test("el alta clásica responde 410 a MG y rechaza la transferencia del resto", async () => {
  const post = (tenantId: string) => classicRoute.POST(new Request("http://localhost/api/barbershop/appointments", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      tenantId, customerFullName: "Ana", customerPhoneNumber: "3454200683", barberId: "b", serviceCode: "corte",
      startsAt: at("11:00").toISOString(), durationInMinutes: 60, priceInArs: 15000, paymentMethod: "transfer",
    }),
  }));
  assert.equal((await post(TENANT.tenantId)).status, 410);
  const rejected = await post("tenant-rufian");
  assert.equal(rejected.status, 400);
  assert.deepEqual(await rejected.json(), {
    message: "Invalid appointment payload",
    errors: ["paymentMethod must be 'cash' or 'mercadopago'"],
  });
});
