import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { BarbershopTenantView } from "./[tenantSlug]/barbershop/BarbershopTenantView";
import { RotisserieTenantSite } from "./[tenantSlug]/rotisserie/RotisserieTenantSite";
import { resolvePublicTenantByHost } from "./publicTenantHosts";
import { buildGetBarbershopSiteProfileService } from "../modules/barbershop/infra/container/buildGetBarbershopSiteProfileService";
import { readMgCalendarEnabled } from "../modules/barbershop/infra/deposits/mgCalendarFlag";
import { hasBarbershopSiteProfile } from "./[tenantSlug]/barbershop/site/siteProfiles";
import { PlatformHome } from "./platform/PlatformHome";

export default async function HomePage(): Promise<React.JSX.Element> {
  const headersList = await headers();
  const host = headersList.get("host");
  const publicTenant = resolvePublicTenantByHost(host);

  if (publicTenant?.vertical === "barbershop") {
    const service = buildGetBarbershopSiteProfileService();
    const site = await service.execute({ tenantSlug: publicTenant.slug });

    if (!site) {
      notFound();
    }

    const calendarEnabled = hasBarbershopSiteProfile(site.tenantSlug)
      ? await readMgCalendarEnabled(site.tenantId)
      : false;

    return <BarbershopTenantView calendarEnabled={calendarEnabled} site={site} />;
  }

  if (publicTenant?.vertical === "rotisserie") {
    // En el dominio propio la carta vive en `/`; `/order`, `/privacy` y `/terms` se reescriben en next.config.js.
    return <RotisserieTenantSite tenantSlug={publicTenant.slug} basePath="" />;
  }

  // Panel de plataforma. Los enlaces a /{slug}/.../admin responden 404 en producción.
  return <PlatformHome showAdminLinks={process.env.NODE_ENV !== "production"} />;
}
