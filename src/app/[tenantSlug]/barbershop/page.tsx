import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { resolvePublicTenantByHost } from "../../publicTenantHosts";
import { buildGetBarbershopSiteProfileService } from "../../../modules/barbershop/infra/container/buildGetBarbershopSiteProfileService";
import { hasBarbershopSiteProfile } from "./site/siteProfiles";
import { readMgCalendarEnabled } from "../../../modules/barbershop/infra/deposits/mgCalendarFlag";
import { BarbershopTenantView } from "./BarbershopTenantView";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}): Promise<Metadata> {
  const { tenantSlug } = await params;
  if (tenantSlug !== "mgbarber") return {};
  return { title: "Reservas online" };
}

export default async function BarbershopTenantPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}): Promise<React.JSX.Element> {
  const { tenantSlug } = await params;
  const headersList = await headers();
  const host = headersList.get("host");
  const publicTenant = resolvePublicTenantByHost(host);

  if (publicTenant?.slug === tenantSlug) {
    redirect("/");
  }

  const service = buildGetBarbershopSiteProfileService();
  const site = await service.execute({ tenantSlug });

  if (!site) {
    notFound();
  }

  const calendarEnabled = hasBarbershopSiteProfile(site.tenantSlug)
    ? await readMgCalendarEnabled(site.tenantId)
    : false;

  return <BarbershopTenantView calendarEnabled={calendarEnabled} site={site} />;
}