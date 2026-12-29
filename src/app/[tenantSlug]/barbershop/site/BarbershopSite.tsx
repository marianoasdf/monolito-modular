import { BarbershopSiteProfile as BarbershopSiteData } from "../../../../modules/barbershop/domain/entities/BarbershopSiteProfile";
import { BookingFlow } from "./BookingFlow";
import { SiteFrame } from "./SiteFrame";
import type { BarbershopSiteProfile } from "./siteProfiles";

interface BarbershopSiteProps {
  profile: BarbershopSiteProfile;
  site: BarbershopSiteData;
  calendarEnabled: boolean;
}

/** Sitio rediseñado de turnos (solo presentación; la lógica vive en `useAppointmentBooking`). */
export function BarbershopSite({ profile, site, calendarEnabled }: BarbershopSiteProps): React.JSX.Element {
  return (
    <SiteFrame
      profile={profile}
      description={site.description}
      mapsUrl={site.mapsUrl}
      whatsAppUrl={site.whatsAppUrl}
    >
      <BookingFlow
        profile={profile}
        tenantId={site.tenantId}
        tenantSlug={site.tenantSlug}
        services={site.featuredServices}
        todayLabel={site.todayLabel}
        whatsAppUrl={site.whatsAppUrl}
        bankTransfer={site.bankTransfer}
        calendarEnabled={calendarEnabled}
      />
    </SiteFrame>
  );
}
