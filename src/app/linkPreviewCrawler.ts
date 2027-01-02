import { buildPublicSiteMetadata, publicSiteCanonicalUrl } from "./publicSiteMetadata";
import { resolvePublicTenantByHost } from "./publicTenantHosts";

const LINK_PREVIEW_CRAWLER = /facebookexternalhit|whatsapp\//i;

export function isLinkPreviewCrawler(userAgent: string | null): boolean {
  return Boolean(userAgent && LINK_PREVIEW_CRAWLER.test(userAgent));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** HTML mínimo para la vista previa del link. No lee turnos, carta ni settings. */
export function buildLinkPreviewHtml(host: string | null): string | null {
  const publicTenant = resolvePublicTenantByHost(host);
  if (!publicTenant) {
    return null;
  }

  const metadata = buildPublicSiteMetadata(publicTenant);
  const canonicalUrl = publicSiteCanonicalUrl(publicTenant);
  const title = escapeHtml(metadata.title);
  const description = escapeHtml(metadata.description);
  const siteName = escapeHtml(publicTenant.name);
  const url = canonicalUrl ? escapeHtml(canonicalUrl) : null;

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8"/>
<title>${title}</title>
<meta name="description" content="${description}"/>
<meta property="og:title" content="${title}"/>
<meta property="og:description" content="${description}"/>
${url ? `<meta property="og:url" content="${url}"/>` : ""}
<meta property="og:site_name" content="${siteName}"/>
<meta property="og:locale" content="es_AR"/>
<meta property="og:type" content="website"/>
<meta name="twitter:card" content="summary"/>
<meta name="twitter:title" content="${title}"/>
<meta name="twitter:description" content="${description}"/>
</head>
<body></body>
</html>`;
}
