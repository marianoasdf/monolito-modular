import { resolveRotisserieSiteProfile } from "./[tenantSlug]/rotisserie/site/siteProfiles";
import type { PublicTenantHost } from "./publicTenantHosts";

export type PublicSiteMetadata = {
  title: string;
  description: string;
};

/** Título y descripción públicos. Salen del host y del perfil en código, sin consultar la base. */
export function buildPublicSiteMetadata(publicTenant: PublicTenantHost | null): PublicSiteMetadata {
  if (!publicTenant) {
    return {
      title: "Reservas y pedidos online",
      description: "Sitio online para gestionar reservas, pedidos y atención de clientes.",
    };
  }

  if (publicTenant.vertical === "rotisserie") {
    const profile = resolveRotisserieSiteProfile(publicTenant.slug);
    if (profile) {
      return {
        title: `${profile.name} | Pedí online`,
        description: `${profile.headline} ${profile.subheadline} Menú del día, carta completa y pedidos por la web.`,
      };
    }

    return {
      title: `${publicTenant.name} | Rotisería y delivery`,
      description: "Hacé tu pedido online para retirar o recibir por delivery.",
    };
  }

  if (publicTenant.slug === "mgbarber") {
    return {
      title: "Reservas online",
      description: "Reservá tu corte en menos de un minuto. Elegí el horario que mejor te quede.",
    };
  }

  return {
    title: `${publicTenant.name} | Turnos online`,
    description: "Reservá tu turno online de forma rápida y simple.",
  };
}

export function publicSiteCanonicalUrl(publicTenant: PublicTenantHost | null): string | null {
  const host = publicTenant?.hosts[0];
  return host ? `https://${host}` : null;
}
