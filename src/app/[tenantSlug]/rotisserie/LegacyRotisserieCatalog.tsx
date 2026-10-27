import Link from "next/link";
import type { CatalogView } from "../../../modules/rotisserie/application/services/GetCatalogService";
import type { WeeklyMenu, WeeklyMenuDayKey } from "../../../modules/rotisserie/infra/settings/rotisserieWeeklyMenu";
import { OrderExperience } from "./OrderExperience";

interface LegacyRotisserieCatalogProps {
  tenantSlug: string;
  catalog: CatalogView;
  deliveryFeeInCents: number;
  /** `` en el dominio propio, `/{slug}/rotisserie` por slug. */
  basePath: string;
  weeklyMenu?: { currentWeekday: WeeklyMenuDayKey; menu: WeeklyMenu };
}

/**
 * Carta clásica con el CSS de `globals.css`. La usan las rotiserías que todavía
 * no tienen perfil en `site/siteProfiles.ts` (hoy, Yoni).
 */
export function LegacyRotisserieCatalog({
  tenantSlug,
  catalog,
  deliveryFeeInCents,
  basePath,
  weeklyMenu,
}: LegacyRotisserieCatalogProps): React.JSX.Element {
  return (
    <>
      <section className="agenda-intro" style={{ marginBottom: "1.5rem" }}>
        <p className="eyebrow">Carta y pedidos</p>
        <h1 className="display-title">Hacé tu pedido</h1>
      </section>

      {catalog.length === 0 ? (
        <article className="panel" style={{ padding: "1.6rem" }}>
          <p className="muted">Todavía no hay productos cargados.</p>
        </article>
      ) : (
        <OrderExperience
          tenantSlug={tenantSlug}
          catalog={catalog}
          deliveryFeeInCents={deliveryFeeInCents}
          orderBasePath={basePath}
          {...(weeklyMenu ? { currentWeekday: weeklyMenu.currentWeekday, weeklyMenu: weeklyMenu.menu } : {})}
        />
      )}

      <footer className="tenant-footer">
        <Link className="tenant-footer__link" href={`${basePath}/privacy`}>
          Política de privacidad
        </Link>
        <Link className="tenant-footer__link" href={`${basePath}/terms`}>
          Términos y condiciones
        </Link>
      </footer>
    </>
  );
}
