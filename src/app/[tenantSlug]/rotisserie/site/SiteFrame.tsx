import Link from "next/link";
import { BrandMark, ClockIcon, InstagramIcon, PinIcon, WhatsAppIcon, Wordmark } from "./BrandMark";
import { siteBodyFont, siteDisplayFont } from "./fonts";
import { buildWhatsAppUrl, type RotisserieSiteProfile } from "./siteProfiles";
import { SITE_CONTAINER } from "./siteUi";

interface SiteFrameProps {
  profile: RotisserieSiteProfile;
  /** Href de la carta: `/` en el dominio propio, `/{slug}/rotisserie/carta` por slug. */
  cartaHref: string;
  /** Prefijo de las páginas legales: `` en el dominio propio, `/{slug}/rotisserie` por slug. */
  legalBasePath: string;
  isOpen: boolean;
  children: React.ReactNode;
}

export function SiteFrame({
  profile,
  cartaHref,
  legalBasePath,
  isOpen,
  children,
}: SiteFrameProps): React.JSX.Element {
  const whatsappUrl = buildWhatsAppUrl(profile.whatsapp.phone, profile.whatsapp.greeting);

  return (
    <div
      className={`rs-root ${siteBodyFont.variable} ${siteDisplayFont.variable} flex min-h-screen flex-col bg-stone-100 font-site-body text-zinc-900 antialiased`}
    >
      <header className="bg-zinc-950 text-white">
        <div className={`${SITE_CONTAINER} flex h-16 items-center justify-between gap-3`}>
          <Link
            href={cartaHref}
            className="flex min-w-0 items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            aria-label={`${profile.name}, ir a la carta`}
          >
            <BrandMark className="h-9 w-9 shrink-0" />
            <Wordmark line1={profile.brand.line1} line2={profile.brand.line2} />
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <OpenStatusChip isOpen={isOpen} />
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="grid h-10 w-10 place-items-center rounded-full bg-emerald-500 text-white transition-colors hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              aria-label="Escribinos por WhatsApp"
            >
              <WhatsAppIcon className="h-5 w-5" />
            </a>
          </div>
        </div>
      </header>

      <div className="flex-1">{children}</div>

      <SiteFooter profile={profile} legalBasePath={legalBasePath} whatsappUrl={whatsappUrl} />
    </div>
  );
}

function OpenStatusChip({ isOpen }: { isOpen: boolean }): React.JSX.Element {
  return (
    <span
      className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex ${
        isOpen ? "bg-emerald-500/15 text-emerald-300" : "bg-white/10 text-zinc-300"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${isOpen ? "bg-emerald-400" : "bg-zinc-400"}`}
        aria-hidden="true"
      />
      {isOpen ? "Abierto ahora" : "Cerrado ahora"}
    </span>
  );
}

interface SiteFooterProps {
  profile: RotisserieSiteProfile;
  legalBasePath: string;
  whatsappUrl: string;
}

function SiteFooter({ profile, legalBasePath, whatsappUrl }: SiteFooterProps): React.JSX.Element {
  return (
    <footer className="mt-16 bg-zinc-950 pb-28 pt-12 text-zinc-300">
      <div className={`${SITE_CONTAINER} flex flex-col gap-10`}>
        <div className="flex flex-col items-start gap-4">
          <div className="flex items-center gap-3 text-white">
            <BrandMark className="h-12 w-12" />
            <Wordmark line1={profile.brand.line1} line2={profile.brand.line2} size="lg" />
          </div>
          <p className="max-w-md text-sm leading-relaxed text-zinc-400">{profile.subheadline}</p>
        </div>

        <div className="grid gap-8 sm:grid-cols-2">
          <section className="flex flex-col gap-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Pedidos y consultas</h2>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 w-fit items-center gap-2 rounded-full bg-emerald-500 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-400"
            >
              <WhatsAppIcon className="h-5 w-5" />
              Escribinos por WhatsApp
            </a>
            <p className="text-sm text-zinc-400">{profile.whatsapp.display}</p>
            {profile.whatsappGroup ? (
              <a
                href={profile.whatsappGroup.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-sm text-zinc-200 underline-offset-4 hover:underline"
              >
                <WhatsAppIcon className="h-4 w-4 text-emerald-400" />
                {profile.whatsappGroup.label}
              </a>
            ) : null}
            {profile.instagram ? (
              <a
                href={profile.instagram.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-sm text-zinc-200 underline-offset-4 hover:underline"
              >
                <InstagramIcon className="h-4 w-4" />
                {profile.instagram.handle}
              </a>
            ) : null}
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Dónde y cuándo</h2>
            <a
              href={profile.address.mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-start gap-2 text-sm text-zinc-200 underline-offset-4 hover:underline"
            >
              <PinIcon className="mt-0.5 h-4 w-4 shrink-0" />
              {profile.address.label}
            </a>
            <p className="inline-flex items-start gap-2 text-sm text-zinc-200">
              <ClockIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {profile.hours.summary.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
              </span>
            </p>
            <p className="text-sm text-zinc-400">Delivery en {profile.city} o retiro en el local.</p>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-zinc-500">
          <span>© {new Date().getFullYear()} {profile.name}</span>
          <nav className="flex gap-4" aria-label="Legal">
            <Link className="hover:text-zinc-300" href={`${legalBasePath}/privacy`}>
              Privacidad
            </Link>
            <Link className="hover:text-zinc-300" href={`${legalBasePath}/terms`}>
              Términos
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
