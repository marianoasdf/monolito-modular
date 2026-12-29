import Link from "next/link";
import { AppointmentBookingForm } from "./AppointmentBookingForm";
import { BarbershopSiteProfile } from "../../../modules/barbershop/domain/entities/BarbershopSiteProfile";
import { BarbershopSite } from "./site/BarbershopSite";
import { resolveBarbershopSiteProfile } from "./site/siteProfiles";

export function BarbershopTenantView({
  site,
  calendarEnabled = false,
}: {
  site: BarbershopSiteProfile;
  /** Calendario por fecha y seña. Apagado: la interfaz nueva reserva solo el día de hoy y sin seña. */
  calendarEnabled?: boolean;
}): React.JSX.Element {
  // Sitio rediseñado: solo para los slugs con perfil (MG Barber). El resto sigue con el clásico.
  const siteProfile = resolveBarbershopSiteProfile(site.tenantSlug);

  if (siteProfile) {
    return <BarbershopSite calendarEnabled={calendarEnabled} profile={siteProfile} site={site} />;
  }

  return (
    <>
      <section className="agenda-shell">
        <article className="agenda-intro">
          <h1 className="display-title">{site.name}</h1>
          {site.description ? <p className="lead">{site.description}</p> : null}
          {site.mapsUrl ? (
            <a
              className="button-secondary"
              href={site.mapsUrl}
              rel="noreferrer"
              target="_blank"
            >
              Cómo llegar
            </a>
          ) : null}
        </article>

        <AppointmentBookingForm
          tenantId={site.tenantId}
          tenantSlug={site.tenantSlug}
          services={site.featuredServices}
          todayLabel={site.todayLabel}
          todaySlots={site.todaySlots}
          blockingAppointments={site.blockingAppointments}
          whatsAppUrl={site.whatsAppUrl}
        />
      </section>

      <footer className="tenant-footer">
        <Link className="tenant-footer__link" href="/privacy">
          Política de privacidad
        </Link>
        <Link className="tenant-footer__link" href="/terms">
          Términos y condiciones
        </Link>
      </footer>
    </>
  );
}