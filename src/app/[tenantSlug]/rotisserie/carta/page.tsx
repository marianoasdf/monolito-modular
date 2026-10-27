import { RotisserieTenantSite } from "../RotisserieTenantSite";

export default async function RotisserieCatalogPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}): Promise<React.JSX.Element> {
  const { tenantSlug } = await params;

  return <RotisserieTenantSite tenantSlug={tenantSlug} basePath={`/${tenantSlug}/rotisserie`} />;
}
