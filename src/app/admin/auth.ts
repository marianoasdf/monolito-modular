import { cookies } from "next/headers";
import { prisma } from "../../core/shared/infra/prisma/prismaClient";
import bcrypt from "bcryptjs";
import {
  AdminSessionAccess,
  createAdminSessionToken,
  peekAdminSessionToken,
  readAdminSessionSecret,
  verifyAdminSessionToken,
} from "../../core/crypto/adminSessionToken";

// Sesión de admin aislada por tenant: cada barbería tiene su propia cookie,
// así un admin logueado en un tenant no obtiene acceso a otro.
function sessionCookieName(tenantSlug: string): string {
  return `admin_session_${tenantSlug}`;
}

export type AdminPasswordAccess = AdminSessionAccess;

export type ChangeBusinessPasswordResult = "ok" | "missing" | "wrong" | "short" | "mismatch";

const MIN_BUSINESS_PASSWORD_LENGTH = 8;

export async function matchAdminPassword(
  tenantSlug: string,
  password: string,
): Promise<AdminPasswordAccess | null> {
  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
  });

  if (!tenant) {
    if (process.env.NODE_ENV !== "production" && password === "admin-local") {
      return "local";
    }
    return null;
  }

  const auth = await prisma.tenantAuth.findUnique({
    where: { tenantId: tenant.id },
  });

  if (auth?.adminPasswordHash && (await bcrypt.compare(password, auth.adminPasswordHash))) {
    return "business";
  }

  if (auth?.supportPasswordHash && (await bcrypt.compare(password, auth.supportPasswordHash))) {
    return "support";
  }

  if (
    !auth?.adminPasswordHash &&
    !auth?.supportPasswordHash &&
    process.env.NODE_ENV !== "production" &&
    password === "admin-local"
  ) {
    return "local";
  }

  return null;
}

export async function changeBusinessAdminPassword(
  tenantSlug: string,
  currentPassword: string,
  nextPassword: string,
  confirmPassword: string,
): Promise<ChangeBusinessPasswordResult> {
  if (nextPassword.length < MIN_BUSINESS_PASSWORD_LENGTH) {
    return "short";
  }

  if (nextPassword !== confirmPassword) {
    return "mismatch";
  }

  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
    select: { id: true },
  });

  if (!tenant) {
    return "missing";
  }

  const auth = await prisma.tenantAuth.findUnique({
    where: { tenantId: tenant.id },
    select: { adminPasswordHash: true },
  });

  if (!auth?.adminPasswordHash) {
    return "missing";
  }

  const currentMatches = await bcrypt.compare(currentPassword, auth.adminPasswordHash);
  if (!currentMatches) {
    return "wrong";
  }

  await prisma.tenantAuth.update({
    where: { tenantId: tenant.id },
    data: { adminPasswordHash: await bcrypt.hash(nextPassword, 10) },
  });

  return "ok";
}

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;

export function isAdminSessionConfigured(): boolean {
  return readAdminSessionSecret() !== null;
}

async function loadSessionTenant(tenantSlug: string) {
  return prisma.tenant.findUnique({
    where: { slug: tenantSlug },
    select: { id: true, slug: true, auth: { select: { adminPasswordHash: true, supportPasswordHash: true } } },
  });
}

/** Credencial que ata la sesión a la clave usada. Null si ese acceso ya no es válido. */
function sessionCredential(
  auth: { adminPasswordHash: string | null; supportPasswordHash: string | null } | null,
  access: AdminPasswordAccess,
): string | null {
  if (access === "business") return auth?.adminPasswordHash || null;
  if (access === "support") return auth?.supportPasswordHash || null;
  if (process.env.NODE_ENV === "production" || auth?.adminPasswordHash || auth?.supportPasswordHash) return null;
  return "local";
}

export async function readAdminAccess(tenantSlug: string): Promise<AdminPasswordAccess | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName(tenantSlug))?.value;
  const secret = readAdminSessionSecret();
  if (!token || !secret) return null;

  const unverified = peekAdminSessionToken(token);
  if (!unverified || unverified.tenantSlug !== tenantSlug) return null;

  const tenant = await loadSessionTenant(tenantSlug);
  const credential = tenant && sessionCredential(tenant.auth, unverified.access);
  if (!tenant || !credential) return null;

  const claims = verifyAdminSessionToken(token, credential, secret);
  if (!claims || claims.tenantId !== tenant.id || claims.tenantSlug !== tenant.slug) return null;
  return claims.access;
}

export async function isAdminAuthenticated(tenantSlug: string): Promise<boolean> {
  return (await readAdminAccess(tenantSlug)) !== null;
}

export async function setAdminAuthenticated(tenantSlug: string, access: AdminPasswordAccess): Promise<boolean> {
  const secret = readAdminSessionSecret();
  if (!secret) return false;
  const tenant = await loadSessionTenant(tenantSlug);
  const credential = tenant && sessionCredential(tenant.auth, access);
  if (!tenant || !credential) return false;

  const token = createAdminSessionToken(
    { tenantId: tenant.id, tenantSlug: tenant.slug, access, expiresAt: Date.now() + SESSION_MAX_AGE_SECONDS * 1000 },
    credential,
    secret,
  );
  const cookieStore = await cookies();
  cookieStore.set(sessionCookieName(tenantSlug), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return true;
}

export async function clearAdminAuthenticated(tenantSlug: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(sessionCookieName(tenantSlug));
}
