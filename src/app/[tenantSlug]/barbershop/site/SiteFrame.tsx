import Link from "next/link";
import { barbershopSiteFont } from "./fonts";
import { FOCUS_RING } from "./siteUi";
import type { BarbershopSiteProfile } from "./siteProfiles";

interface SiteFrameProps {
  profile: BarbershopSiteProfile;
  description: string;
  mapsUrl: string | null;
  whatsAppUrl: string;
  children: React.ReactNode;
}

const LINK_CLASS = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-mg-linea bg-white px-4 text-[15px] font-semibold text-mg-piso no-underline ${FOCUS_RING}`;

/** Marco del sitio de MG Barber: la ventana esmerilada con la marca, y el pie legal. */
export function SiteFrame({
  profile,
  description,
  mapsUrl,
  whatsAppUrl,
  children,
}: SiteFrameProps): React.JSX.Element {
  return (
    <div
      className={`bs-root ${barbershopSiteFont.variable} min-h-screen bg-mg-pared font-bs text-base leading-[1.4] text-mg-piso antialiased`}
    >
      <header
        className="border-b border-mg-linea px-5 pb-[22px] pt-7 sm:px-6 sm:pb-7 sm:pt-9 lg:px-0 lg:pb-8 lg:pt-10"
        style={{
          backgroundImage:
            "repeating-linear-gradient(0deg, rgba(255,255,255,.35) 0 1px, transparent 1px 7px), linear-gradient(180deg, #C9DCEA, #F2C39B)",
        }}
      >
        <div className="mx-auto flex max-w-[640px] flex-col gap-2.5 lg:max-w-[1040px] lg:flex-row lg:flex-wrap lg:items-end lg:justify-between lg:gap-x-8 lg:gap-y-4 lg:px-6">
          <div className="grid gap-2.5">
            <h1 className="text-[32px] font-semibold leading-[1.1] tracking-[-0.01em] [font-stretch:125%] sm:text-[40px] lg:text-5xl">
              {profile.wordmark}
            </h1>
            {description ? <p className="max-w-[34ch] text-[#2b2e33]">{description}</p> : null}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-2 lg:mt-0">
            {mapsUrl ? (
              <a className={LINK_CLASS} href={mapsUrl} rel="noreferrer" target="_blank">
                Cómo llegar
              </a>
            ) : null}
            <a className={LINK_CLASS} href={whatsAppUrl} rel="noreferrer" target="_blank">
              WhatsApp
            </a>
            {profile.instagram ? (
              <a className={LINK_CLASS} href={profile.instagram.url} rel="noreferrer" target="_blank">
                Instagram
              </a>
            ) : null}
          </div>
        </div>
      </header>

      <div>{children}</div>

      <footer className="mx-auto flex w-full max-w-[640px] flex-wrap gap-4 px-4 pb-8 pt-2 text-[13px] text-mg-grafito sm:px-6 lg:max-w-[1040px]">
        <Link className="underline" href="/terms">
          Términos y condiciones
        </Link>
        <Link className="underline" href="/privacy">
          Política de privacidad
        </Link>
      </footer>
    </div>
  );
}
