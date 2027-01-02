import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { Shell } from "./Shell";
import { buildPublicSiteMetadata, publicSiteCanonicalUrl } from "./publicSiteMetadata";
import { resolvePublicTenantByHost } from "./publicTenantHosts";

export async function generateMetadata(): Promise<Metadata> {
  const headersList = await headers();
  const host = headersList.get("host") || "";
  const publicTenant = resolvePublicTenantByHost(host);

  const metadata = buildPublicSiteMetadata(publicTenant);
  const canonicalUrl = publicSiteCanonicalUrl(publicTenant);
  const publicSiteUrl = canonicalUrl ? new URL(canonicalUrl) : null;

  return {
    metadataBase: publicSiteUrl ?? undefined,
    title: metadata.title,
    description: metadata.description,
    openGraph: {
      title: metadata.title,
      description: metadata.description,
      type: "website",
      locale: "es_AR",
      siteName: publicTenant?.name ?? "Reservas y pedidos online",
      ...(publicSiteUrl ? { url: publicSiteUrl } : {}),
    },
    twitter: {
      card: "summary",
      title: metadata.title,
      description: metadata.description,
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>): Promise<React.JSX.Element> {
  const headersList = await headers();
  const host = headersList.get("host");
  const publicTenantSlug = resolvePublicTenantByHost(host)?.slug ?? null;

  return (
    <html lang="es">
      <body>
        <Shell publicTenantSlug={publicTenantSlug}>{children}</Shell>
      </body>
    </html>
  );
}