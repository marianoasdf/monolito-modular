import { FIELD_CLASS, STEP_TITLE } from "./siteUi";

interface CustomerFieldsProps {
  name: string;
  phone: string;
  onNameChange: (value: string) => void;
  onPhoneChange: (value: string) => void;
}

export function CustomerFields({ name, phone, onNameChange, onPhoneChange }: CustomerFieldsProps): React.JSX.Element {
  return (
    <section aria-labelledby="mg-step-data">
      <h2 id="mg-step-data" className={STEP_TITLE}>
        Tus datos
      </h2>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          <span className="mb-1.5 block">Nombre</span>
          <input
            className={`${FIELD_CLASS} font-normal`}
            id="mg-customer-name"
            name="customerFullName"
            type="text"
            maxLength={120}
            autoComplete="name"
            placeholder="Tu nombre"
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
            required
          />
        </label>
        <label className="block text-sm font-semibold">
          <span className="mb-1.5 block">Celular</span>
          <input
            className={`${FIELD_CLASS} font-normal`}
            id="mg-customer-phone"
            name="customerPhoneNumber"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="3456 123456"
            title="Podés escribirlo como 3454200683, 3454 15 200683 o +5493454200683"
            value={phone}
            onChange={(event) => onPhoneChange(event.target.value)}
            required
          />
        </label>
      </div>
    </section>
  );
}
