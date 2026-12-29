/** Sesión firmada y límite de intentos del admin, con las acciones y los paneles reales. */
import assert from "node:assert/strict";
import Module from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import bcrypt from "bcryptjs";
import React from "react";
import { createAdminSessionToken, peekAdminSessionToken } from "../../core/crypto/adminSessionToken";

type Row = Record<string, any>;

const SECRET = "ab".repeat(32);
const PASSWORD = "clave-negocio";
const SUPPORT = "clave-soporte";
const START = Date.parse("2027-03-10T12:00:00Z");
const MINUTE = 60_000;
const env = process.env as Record<string, string | undefined>;
const originalEnv = env.NODE_ENV;

const adminHash = bcrypt.hashSync(PASSWORD, 4);
const supportHash = bcrypt.hashSync(SUPPORT, 4);

let tenants: Row[] = [];
let auths: Row[] = [];
let ip = "";
let ipSeq = 0;
const jar = new Map<string, string>();
const cookieOptions = new Map<string, Row>();

const authOf = (tenantId: string) => auths.find((a) => a.tenantId === tenantId) ?? null;
const fakePrisma = {
  tenant: {
    findUnique: async ({ where }: Row) => {
      const tenant = tenants.find((t) => t.slug === where.slug);
      return tenant ? { ...tenant, auth: authOf(tenant.id), settings: null, rotisserieSettings: null, rotisserieCategories: [] } : null;
    },
  },
  tenantAuth: {
    findUnique: async ({ where }: Row) => authOf(where.tenantId),
    update: async ({ where, data }: Row) => Object.assign(authOf(where.tenantId)!, data),
  },
  barbershopAppointment: { findMany: async () => [] },
};

class Redirect extends Error {
  constructor(readonly to: string) { super(to); }
}
const stubs: Row = {
  "next/headers": {
    headers: () => new Headers({ "x-forwarded-for": ip }),
    cookies: () => ({
      get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
      set: (name: string, value: string, options: Row) => { jar.set(name, value); cookieOptions.set(name, options); },
      delete: (name: string) => jar.delete(name),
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

let auth: typeof import("./auth");
let actions: typeof import("./actions");
let barberPanel: typeof import("./AdminPanel");
let rotiPanel: typeof import("./RotisserieAdminPanel");

async function run(action: (form: FormData) => Promise<void>, slug: string, fields: Row = {}): Promise<string> {
  const form = new FormData();
  for (const [k, v] of Object.entries({ tenantSlug: slug, basePath: "/admin", ...fields })) form.set(k, v);
  try {
    await action(form);
  } catch (error) {
    if (error instanceof Redirect) return error.to;
    throw error;
  }
  throw new Error("La acción no redirigió");
}
const login = (slug: string, password = PASSWORD) => run(actions.loginAdminAction, slug, { password });
const change = (slug: string, currentPassword: string, nextPassword = "clave-nueva-1", confirmPassword = nextPassword) =>
  run(actions.changeAdminPasswordAction, slug, { currentPassword, nextPassword, confirmPassword });
const cookie = (slug: string) => `admin_session_${slug}`;

function textOf(node: unknown): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return textOf((node as React.ReactElement<{ children?: unknown }>).props?.children);
}

before(async () => {
  (globalThis as Row).prisma = fakePrisma;
  (globalThis as Row).React = React;
  env.ENCRYPTION_KEY = "0".repeat(64);
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const original = loader._load;
  loader._load = function (request, ...rest) {
    return stubs[request] ?? original.call(this, request, ...rest);
  };
  mock.method(console, "info", () => undefined);
  mock.method(console, "error", () => undefined);
  mock.timers.enable({ apis: ["Date"], now: START });
  auth = await import("./auth");
  actions = await import("./actions");
  barberPanel = await import("./AdminPanel");
  rotiPanel = await import("./RotisserieAdminPanel");
});

after(() => {
  env.NODE_ENV = originalEnv;
  mock.timers.reset();
  mock.restoreAll();
});

beforeEach(() => {
  env.NODE_ENV = "production";
  env.ADMIN_SESSION_SECRET = SECRET;
  mock.timers.setTime(START);
  ip = `10.0.0.${++ipSeq}`;
  jar.clear();
  tenants = ["rufianbarbershop", "lafamilia", "otro"].map((slug) => ({ id: `id-${slug}`, slug, name: slug }));
  auths = tenants.map((t) => ({ tenantId: t.id, adminPasswordHash: adminHash, supportPasswordHash: supportHash }));
});

const panels = [
  { kind: "barbería", slug: "rufianbarbershop", inside: "Panel rapido", render: () => barberPanel.AdminPanel,
    write: (slug: string) => run(actions.cancelAppointmentAction, slug) },
  { kind: "rotisería", slug: "lafamilia", inside: "Rotisería", render: () => rotiPanel.RotisserieAdminPanel,
    write: (slug: string) => run((form) => actions.deleteRotisserieCategoryAction("", form), slug) },
];

for (const panel of panels) {
  const { slug } = panel;
  const id = `id-${slug}`;
  const name = cookie(slug);
  const view = async (error?: string) => textOf(await panel.render()({ tenantSlug: slug, basePath: "/admin", query: { error } }));

  describe(`admin de ${panel.kind}`, () => {
    test("entra con la clave, muestra el panel y sale", async () => {
      assert.ok(!(await view()).includes(panel.inside));
      assert.equal(await login(slug), "/admin");
      const token = jar.get(name)!;
      assert.ok(token.startsWith("v1."));
      assert.ok(!Buffer.from(token.split(".")[1], "base64url").toString().includes(adminHash));
      assert.deepEqual(cookieOptions.get(name), { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 43200 });
      assert.ok((await view()).includes(panel.inside));
      assert.equal(await panel.write(slug), "/admin");
      await run(actions.logoutAdminAction, slug);
      assert.equal(await auth.isAdminAuthenticated(slug), false);
    });

    test("rechaza la cookie vieja, alterada, vencida o de otro tenant", async () => {
      jar.set(name, "ok");
      assert.ok(!(await view()).includes(panel.inside));
      assert.equal(await panel.write(slug), "/admin?error=auth");

      await login(slug);
      const token = jar.get(name)!;
      const [v, , sig] = token.split(".");
      const claims = peekAdminSessionToken(token)!;
      const forged = Buffer.from(JSON.stringify({ ...claims, expiresAt: claims.expiresAt + 1e9 })).toString("base64url");
      for (const bad of [`${v}.${forged}.${sig}`, `${v}.e30.${sig}`, `${v}.%%%.x`, "v1..", token.slice(0, -2),
        createAdminSessionToken(claims, adminHash, "cd".repeat(32)),
        createAdminSessionToken({ ...claims, tenantId: "id-otro" }, adminHash, SECRET)]) {
        jar.set(name, bad);
        assert.equal(await auth.isAdminAuthenticated(slug), false);
      }

      await login("otro");
      jar.set(name, jar.get(cookie("otro"))!);
      assert.equal(await auth.isAdminAuthenticated(slug), false);

      jar.set(name, token);
      mock.timers.setTime(START + 12 * 60 * MINUTE - 1);
      assert.equal(await auth.isAdminAuthenticated(slug), true);
      mock.timers.setTime(START + 12 * 60 * MINUTE);
      assert.equal(await auth.isAdminAuthenticated(slug), false);
    });

    test("sin secreto válido no entra ni acepta sesiones", async () => {
      await login(slug);
      for (const secret of [undefined, "", "corto", "ab".repeat(16)]) {
        if (secret === undefined) delete env.ADMIN_SESSION_SECRET;
        else env.ADMIN_SESSION_SECRET = secret;
        assert.equal(await auth.isAdminAuthenticated(slug), false);
        assert.equal(await login(slug), "/admin?error=session-unavailable");
      }
      assert.ok((await view("session-unavailable")).includes("no está disponible"));
    });

    test("en producción un tenant sin contraseña no deja entrar", async () => {
      for (const empty of [null, { tenantId: id, adminPasswordHash: null, supportPasswordHash: null },
        { tenantId: id, adminPasswordHash: "", supportPasswordHash: "" }]) {
        auths = empty ? [empty] : [];
        ip = `10.0.1.${++ipSeq}`;
        for (const password of ["", "admin-local", "ok"]) {
          assert.equal(await login(slug, password), "/admin?error=invalid-password");
        }
        assert.equal(await auth.setAdminAuthenticated(slug, "local"), false);
        // Incluso una sesión local bien firmada se rechaza en producción.
        jar.set(name, createAdminSessionToken({ tenantId: id, tenantSlug: slug, access: "local", expiresAt: START + MINUTE }, "local", SECRET));
        assert.equal(await auth.isAdminAuthenticated(slug), false);
        const text = await view();
        assert.ok(!text.includes(panel.inside) && !text.includes("admin-local"));
      }
      assert.equal(await login("no-existe", "admin-local"), "/admin?error=invalid-password");
    });

    test("fuera de producción admin-local sirve hasta que se carga una clave", async () => {
      env.NODE_ENV = "development";
      auths = [];
      assert.equal(await login(slug, "admin-local"), "/admin");
      assert.equal(await auth.readAdminAccess(slug), "local");
      auths = [{ tenantId: id, adminPasswordHash: adminHash, supportPasswordHash: null }];
      assert.equal(await auth.isAdminAuthenticated(slug), false);
    });

    test("cambiar la clave cierra las otras sesiones y mantiene la actual", async () => {
      await login(slug);
      const other = jar.get(name)!;
      assert.equal(await change(slug, PASSWORD), "/admin?password=1");
      assert.equal(await auth.readAdminAccess(slug), "business");
      jar.set(name, other);
      assert.equal(await auth.isAdminAuthenticated(slug), false);

      assert.equal(await login(slug, SUPPORT), "/admin");
      assert.equal(await change(slug, "clave-nueva-1", "clave-nueva-2"), "/admin?password=1");
      assert.equal(await auth.readAdminAccess(slug), "support");
      authOf(id)!.supportPasswordHash = bcrypt.hashSync("otra-soporte", 4);
      assert.equal(await auth.isAdminAuthenticated(slug), false);
    });

    test("el login se bloquea tras 5 fallos y se libera a los 15 minutos", async () => {
      for (let i = 0; i < 4; i++) assert.equal(await login(slug, "mal"), "/admin?error=invalid-password");
      assert.equal(await login(slug), "/admin"); // un acierto reinicia la cuenta
      jar.clear();
      const results = await Promise.all(Array.from({ length: 6 }, () => login(slug, "mal")));
      assert.equal(results.filter((r) => r === "/admin?error=invalid-password").length, 5);
      assert.equal(await login(slug), "/admin?error=too-many-attempts");
      assert.equal(jar.size, 0);
      assert.ok((await view("too-many-attempts")).includes("Demasiados intentos"));
      assert.equal(await login("otro"), "/admin");
      const blocked = ip;
      ip = "192.0.2.1";
      assert.equal(await login(slug), "/admin");
      ip = blocked;
      mock.timers.setTime(START + 15 * MINUTE);
      assert.equal(await login(slug), "/admin");
    });

    test("el cambio de clave se bloquea tras 5 fallos", async () => {
      await login(slug);
      for (let i = 0; i < 6; i++) assert.equal(await change(slug, PASSWORD, "clave-nueva-1", "distinta"), "/admin?error=password-mismatch");
      for (let i = 0; i < 5; i++) assert.equal(await change(slug, "mal"), "/admin?error=password-wrong");
      assert.equal(await change(slug, PASSWORD), "/admin?error=password-attempts");
      assert.equal(authOf(id)!.adminPasswordHash, adminHash);
      assert.ok((await view("password-attempts")).includes("Demasiados intentos"));
      mock.timers.setTime(START + 15 * MINUTE);
      assert.equal(await change(slug, PASSWORD), "/admin?password=1");
    });
  });
}
