"use client";

import { usePathname } from "next/navigation";
import { PUBLIC_TENANT_HOSTS } from "./publicTenantHosts";
import { platformFont } from "./platform/fonts";
import { PlatformFooter } from "./platform/PlatformFooter";
import { PlatformHeader } from "./platform/PlatformHeader";
import { CONTAINER } from "./platform/ui";
import { hasBarbershopSiteProfile } from "./[tenantSlug]/barbershop/site/siteProfiles";
import { hasRotisserieSiteProfile } from "./[tenantSlug]/rotisserie/site/siteProfiles";

interface ShellProps {
  children: React.ReactNode;
  /** Slug resuelto en el servidor desde el Host header; evita flash de navbar en dominios tenant. */
  publicTenantSlug?: string | null;
}

export function Shell({ children, publicTenantSlug = null }: ShellProps): React.JSX.Element {
  const pathname = usePathname() ?? "";
  const pathTenantSlug =
    PUBLIC_TENANT_HOSTS.find((tenant) => pathname.startsWith(`/${tenant.slug}`))?.slug ?? null;
  const isLegalPath = pathname.startsWith("/privacy") || pathname.startsWith("/terms");
  const isPublicTenant = pathTenantSlug !== null || isLegalPath || publicTenantSlug !== null;

  // Sitio rediseñado de rotisería: trae su propio marco (header, footer, ancho).
  // Admin y páginas legales de ese tenant siguen con el contenedor clásico.
  const siteSlug = publicTenantSlug ?? pathTenantSlug;
  const isLegalOrAdminPath = /\/(admin|privacy|terms)(\/|$)/.test(pathname);
  if (siteSlug && hasRotisserieSiteProfile(siteSlug) && !isLegalOrAdminPath) {
    return <>{children}</>;
  }

  // Sitio rediseñado de barbería (MG Barber): también trae su propio marco. Admin, legales
  // y retorno de pago siguen con el contenedor clásico.
  const isBarbershopClassicPath = /\/(admin|privacy|terms)(\/|$)/.test(pathname);
  if (siteSlug && hasBarbershopSiteProfile(siteSlug) && !isBarbershopClassicPath) {
    return <>{children}</>;
  }

  // Sitios de tenant: sin header ni footer de plataforma, con el CSS clásico intacto.
  if (isPublicTenant) {
    return (
      <div className="shell">
        <main className="site-main">{children}</main>
      </div>
    );
  }

  // Panel de plataforma: sistema visual propio (Tailwind), acotado a `.mm-root`.
  if (pathname === "/") {
    return (
      <div className={`${PLATFORM_SCOPE} flex min-h-screen flex-col bg-[#f7f7f8]`}>
        <PlatformHeader />
        <main className={`${CONTAINER} flex-1 py-8 lg:py-10`}>{children}</main>
        <PlatformFooter />
      </div>
    );
  }

  // Rutas sin host ni slug público (tenants demo, 404): header y footer de
  // plataforma, contenido con el CSS clásico para no alterar esas páginas.
  return (
    <div className="shell flex min-h-screen flex-col">
      <div className={PLATFORM_SCOPE}>
        <PlatformHeader />
      </div>
      <main className="site-main flex-1">{children}</main>
      <div className={PLATFORM_SCOPE}>
        <PlatformFooter />
      </div>
    </div>
  );
}

const PLATFORM_SCOPE = `mm-root ${platformFont.className} text-zinc-900 antialiased`;
