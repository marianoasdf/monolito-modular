import { FeaturedBarbershopService } from "../../../../modules/barbershop/domain/entities/BarbershopSiteProfile";
import { formatDuration, formatPrice } from "./format";
import { LevelMeter } from "./LevelMeter";
import { optionClass, STEP_TITLE } from "./siteUi";
import type { BarbershopSiteProfile } from "./siteProfiles";

interface ServicePickerProps {
  services: FeaturedBarbershopService[];
  profile: BarbershopSiteProfile;
  selectedName: string;
  onSelect: (serviceName: string) => void;
}

export function ServicePicker({ services, profile, selectedName, onSelect }: ServicePickerProps): React.JSX.Element {
  const ordered = [...services].sort(
    (a, b) => (profile.services[a.name]?.order ?? 99) - (profile.services[b.name]?.order ?? 99),
  );

  return (
    <section aria-labelledby="mg-step-service">
      <h2 id="mg-step-service" className={STEP_TITLE}>
        ¿Qué te hacés?
      </h2>
      <div role="radiogroup" aria-label="Servicio" className="grid gap-2.5 lg:grid-cols-3">
        {ordered.map((service) => {
          const copy = profile.services[service.name];
          const checked = service.name === selectedName;

          return (
            <button
              key={service.name}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onSelect(service.name)}
              className={`${optionClass(checked)} grid-cols-[22px_1fr_auto] lg:grid-cols-[22px_1fr] lg:items-start lg:gap-y-2`}
            >
              <RadioDot checked={checked} />
              <span className="min-w-0">
                <span className="block text-[17px] font-semibold">
                  {copy?.label ?? service.name}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-mg-grafito">
                  {copy?.detail ? <span>{copy.detail}</span> : null}
                  <LevelMeter durationInMinutes={service.durationInMinutes} />
                  <span className="tabular-nums">{formatDuration(service.durationInMinutes)}</span>
                </span>
              </span>
              <span className="text-right text-[17px] font-semibold tabular-nums lg:col-start-2 lg:text-left">
                {formatPrice(service.priceInArs)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function RadioDot({ checked }: { checked: boolean }): React.JSX.Element {
  return (
    <span
      className={`grid h-[22px] w-[22px] place-items-center rounded-full border-2 ${
        checked ? "border-mg-piso" : "border-mg-cromo"
      }`}
      aria-hidden="true"
    >
      {checked ? <span className="h-2.5 w-2.5 rounded-full bg-mg-piso" /> : null}
    </span>
  );
}
