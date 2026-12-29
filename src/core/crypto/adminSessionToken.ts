import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Token de sesión del admin: `v1.<datos>.<firma>`.
 * La credencial (hash de la clave) entra en la firma y no viaja en el token,
 * así cambiar la clave invalida las sesiones emitidas con la anterior.
 */
export type AdminSessionAccess = "business" | "support" | "local";

export interface AdminSessionClaims {
  tenantId: string;
  tenantSlug: string;
  access: AdminSessionAccess;
  /** Vencimiento en milisegundos desde epoch. */
  expiresAt: number;
}

const VERSION = "v1";
const MIN_SECRET_BYTES = 32;
const MAX_TOKEN_LENGTH = 1024;

/** Acepta 32 bytes o más codificados en hex (64 caracteres) o en base64 (43 o más). */
export function readAdminSessionSecret(): string | null {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim() ?? "";
  const bytes = /^[0-9a-f]+$/i.test(secret) ? Math.floor(secret.length / 2) : Buffer.from(secret, "base64").length;
  return bytes >= MIN_SECRET_BYTES ? secret : null;
}

function sign(body: string, credential: string, secret: string): string {
  return createHmac("sha256", secret).update(`${body}.${credential}`).digest("base64url");
}

export function createAdminSessionToken(claims: AdminSessionClaims, credential: string, secret: string): string {
  const body = `${VERSION}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
  return `${body}.${sign(body, credential, secret)}`;
}

/** Lee los datos sin verificar la firma. Solo sirve para elegir la credencial con la que verificar. */
export function peekAdminSessionToken(token: string): AdminSessionClaims | null {
  if (token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== VERSION) return null;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Partial<AdminSessionClaims> | null;
    if (
      !claims ||
      typeof claims.tenantId !== "string" ||
      typeof claims.tenantSlug !== "string" ||
      typeof claims.expiresAt !== "number" ||
      !["business", "support", "local"].includes(claims.access as string)
    ) {
      return null;
    }
    return claims as AdminSessionClaims;
  } catch {
    return null;
  }
}

export function verifyAdminSessionToken(
  token: string,
  credential: string,
  secret: string,
  now: number = Date.now(),
): AdminSessionClaims | null {
  const claims = peekAdminSessionToken(token);
  if (!claims) return null;
  const cut = token.lastIndexOf(".");
  const expected = Buffer.from(sign(token.slice(0, cut), credential, secret));
  const received = Buffer.from(token.slice(cut + 1));
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
  return claims.expiresAt > now ? claims : null;
}
