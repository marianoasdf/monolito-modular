import { notFound } from "next/navigation";
import { resolveTenantContextBySlug } from "../../../core/tenancy/infra/resolveTenantContextBySlug";
import { prisma } from "../../../core/shared/infra/prisma/prismaClient";
import { buildGetCatalogService } from "../../../modules/rotisserie/infra/container/buildGetCatalogService";
import type { CatalogView } from "../../../modules/rotisserie/application/services/GetCatalogService";
import {
  getArgentinaWeekdayKey,
  resolveWeeklyMenu,
  rotisserieSettingsSelect,
  tenantUsesWeeklyMenu,
  WEEKLY_MENU_DAYS,
} from "../../../modules/rotisserie/infra/settings/rotisserieWeeklyMenu";
import { LegacyRotisserieCatalog } from "./LegacyRotisserieCatalog";
import { ClockIcon, PinIcon } from "./site/BrandMark";
import { isOpenNow } from "./site/openingHours";
import { RotisserieOrderFlow, type DailyMenuView } from "./site/RotisserieOrderFlow";
import { SiteFrame } from "./site/SiteFrame";
import { buildWhatsAppUrl, resolveRotisserieSiteProfile, type RotisserieSiteProfile } from "./site/siteProfiles";
import { SITE_CONTAINER } from "./site/siteUi";

const DEFAULT_DELIVERY_FEE_IN_CENTS = 250000;

interface RotisserieTenantSiteProps {
  tenantSlug: string;
  /** `` cuando se sirve en el dominio del tenant, `/{slug}/rotisserie` por slug. */
  basePath: string;
}

/**
 * Carta pública de una rotisería. Resuelve el tenant, carga catálogo y settings
 * y elige entre el sitio rediseñado (tenants con perfil) y la carta clásica.
 */
export async function RotisserieTenantSite({ tenantSlug, basePath }: RotisserieTenantSiteProps): Promise<React.JSX.Element> {
  const tenant = await resolveTenantContextBySlug(tenantSlug);

  if (!tenant) {
    notFound();
  }

  const usesWeeklyMenu = tenantUsesWeeklyMenu(tenant.tenantSlug);
  const [catalog, settings] = await Promise.all([
    buildGetCatalogService().execute({ tenantId: tenant.tenantId }),
    prisma.rotisserieTenantSettings.findUnique({
      where: { tenantId: tenant.tenantId },
      select: rotisserieSettingsSelect(tenant.tenantSlug),
    }),
  ]);

  const deliveryFeeInCents = settings?.deliveryFeeInCents ?? DEFAULT_DELIVERY_FEE_IN_CENTS;
  const weeklyMenu = usesWeeklyMenu ? resolveWeeklyMenu(settings?.weeklyMenu) : null;
  const todayKey = getArgentinaWeekdayKey();
  const profile = resolveRotisserieSiteProfile(tenant.tenantSlug);

  if (!profile) {
    return (
      <LegacyRotisserieCatalog
        tenantSlug={tenant.tenantSlug}
        catalog={catalog}
        deliveryFeeInCents={deliveryFeeInCents}
        basePath={basePath}
        {...(weeklyMenu ? { weeklyMenu: { currentWeekday: todayKey, menu: weeklyMenu } } : {})}
      />
    );
  }

  const cartaHref = basePath === "" ? "/" : `${basePath}/carta`;
  const isOpen = isOpenNow(profile.hours.ranges);
  const { categories, dailyMenu } = splitDailyMenu(catalog, profile, weeklyMenu, todayKey);
  const askTodayUrl = buildWhatsAppUrl(profile.whatsapp.phone, `Hola ${profile.brand.line1}! ¿Qué menú hay hoy?`);

  return (
    <SiteFrame profile={profile} cartaHref={cartaHref} legalBasePath={basePath} isOpen={isOpen}>
      <Hero profile={profile} isOpen={isOpen} hasDailyMenu={dailyMenu !== undefined} />
      <RotisserieOrderFlow
        tenantSlug={tenant.tenantSlug}
        orderBasePath={basePath}
        categories={categories}
        deliveryFeeInCents={deliveryFeeInCents}
        {...(dailyMenu ? { dailyMenu } : {})}
        askTodayUrl={askTodayUrl}
      />
    </SiteFrame>
  );
}

function splitDailyMenu(
  catalog: CatalogView,
  profile: RotisserieSiteProfile,
  weeklyMenu: ReturnType<typeof resolveWeeklyMenu> | null,
  todayKey: ReturnType<typeof getArgentinaWeekdayKey>,
): { categories: CatalogView; dailyMenu?: DailyMenuView } {
  if (!profile.dailyMenu || !weeklyMenu) {
    return { categories: catalog };
  }

  const pattern = profile.dailyMenu.categoryPattern;
  const dailyCategory = catalog.find((category) => pattern.test(category.name)) ?? null;
  const categories = dailyCategory ? catalog.filter((category) => category.id !== dailyCategory.id) : catalog;

  return {
    categories,
    dailyMenu: {
      todayKey,
      todayLabel: WEEKLY_MENU_DAYS.find(({ key }) => key === todayKey)?.label ?? "",
      todayDescription: weeklyMenu[todayKey],
      week: WEEKLY_MENU_DAYS.map(({ key, label }) => ({ key, label, description: weeklyMenu[key] })),
      product: dailyCategory?.products[0] ?? null,
      blurb: profile.dailyMenu.blurb,
    },
  };
}

interface HeroProps {
  profile: RotisserieSiteProfile;
  isOpen: boolean;
  hasDailyMenu: boolean;
}

function Hero({ profile, isOpen, hasDailyMenu }: HeroProps): React.JSX.Element {
  const chip =
    "inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200";

  return (
    <section className="bg-zinc-950 text-white">
      <div className={`${SITE_CONTAINER} ${hasDailyMenu ? "pb-14" : "pb-8"} pt-6 sm:pt-10`}>
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Pedí online · Delivery o retiro</p>
        <h1 className="mt-2 font-site-display text-2xl font-semibold leading-tight sm:text-3xl">{profile.headline}</h1>
        <p className="mt-2 max-w-lg text-sm leading-relaxed text-zinc-300 sm:text-base">{profile.subheadline}</p>

        <div className="mt-5 flex flex-wrap gap-2">
          <span className={`${chip} sm:hidden`}>
            <span
              className={`h-1.5 w-1.5 rounded-full ${isOpen ? "bg-emerald-400" : "bg-zinc-400"}`}
              aria-hidden="true"
            />
            {isOpen ? "Abierto ahora" : "Cerrado ahora"}
          </span>
          <a className={`${chip} hover:bg-white/10`} href={profile.address.mapsUrl} target="_blank" rel="noreferrer">
            <PinIcon className="h-3.5 w-3.5" />
            {profile.address.label}
          </a>
          <span className={chip}>
            <ClockIcon className="h-3.5 w-3.5" />
            {profile.hours.summary.join(" · ")}
          </span>
        </div>
      </div>
    </section>
  );
}
