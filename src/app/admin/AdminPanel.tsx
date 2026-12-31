import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "../../core/shared/infra/prisma/prismaClient";
import {
  createDefaultWeeklySchedule,
  DEFAULT_EXPRESS_BOOKING_SLOTS,
  resolveExpressSlots,
  resolveWeeklySchedule,
  WEEKDAY_FIELDS,
} from "../../modules/barbershop/infra/settings/barbershopTenantSettings";
import { cancelAppointmentAction, loginAdminAction, logoutAdminAction, saveAdminSettingsAction, setSkipMinAdvanceAction } from "./actions";
import { ChangeAdminPasswordForm } from "./ChangeAdminPasswordForm";
import { ConfirmSubmitButton } from "./ConfirmSubmitButton";
import { DepositAdminSection } from "./DepositAdminSection";
import { isAdminAuthenticated } from "./auth";

type AdminQuery = Record<string, string | string[] | undefined>;

function getMessage(error: string | undefined): string | null {
  if (error === "invalid-password") {
    return "Clave incorrecta.";
  }

  if (error === "too-many-attempts" || error === "password-attempts") {
    return "Demasiados intentos. Probá de nuevo en unos minutos.";
  }

  if (error === "session-unavailable") {
    return "El acceso al panel no está disponible. Avisale a soporte.";
  }

  if (error === "phone") {
    return "El celular admin no es valido.";
  }

  if (error === "tenant") {
    return "No se encontro el tenant.";
  }

  if (error === "auth") {
    return "Volve a iniciar sesion.";
  }

  if (error === "password-wrong") {
    return "La clave actual no coincide.";
  }

  if (error === "password-short") {
    return "La clave nueva tiene que tener al menos 8 caracteres.";
  }

  if (error === "password-mismatch") {
    return "La clave nueva y la repetición no coinciden.";
  }

  if (error === "password-missing") {
    return "Este negocio todavía no tiene una clave propia. Se carga con el script de alta.";
  }

  if (error?.startsWith("deposit-")) {
    const DEPOSIT_MESSAGES: Record<string, string> = {
      "deposit-not_found": "No se encontró el turno.",
      "deposit-invalid_transition": "Ese turno ya cambió de estado. Actualizá la página.",
      "deposit-invalid_state": "Ese turno ya no admite esta acción.",
      "deposit-slot_taken_after_expiry": "El horario ya lo tomó otra reserva. Reprogramá o reintegrá la seña manualmente.",
      "deposit-invalid_date": "La fecha no es válida.",
      "deposit-invalid_cbu": "El CVU tiene que tener 22 dígitos.",
      "deposit-use_cancel_form": "Los turnos con seña se cancelan desde la sección Señas, para conservar el historial.",
      "deposit-use_reschedule_form": "Para conservar la seña hay que reprogramar el turno, no cancelarlo.",
      "deposit-reschedule_already_used": "Esta reserva ya usó la única reprogramación.",
      "deposit-reschedule_not_allowed": "Ese turno todavía no pasó: reprogramalo en la reserva vigente.",
      "deposit-use_absence_reschedule": "El horario ya pasó. La reprogramación de la falta está en «Horario ya pasado».",
      "deposit-reschedule_window_closed": "Pasaron los 6 días desde el turno. Si no pidió la reprogramación, la seña se pierde.",
      "deposit-calendar_unavailable": "El calendario nuevo todavía no se puede guardar. Falta aplicar la migración de esa opción.",
      "deposit-slot_taken": "Ese horario ya no está disponible.",
      "deposit-not_in_schedule": "Ese horario no está en la agenda.",
      "deposit-same_slot": "Elegí un horario distinto al actual.",
      "deposit-past": "Ese horario ya pasó.",
      "deposit-too_far": "Esa fecha está fuera del rango de reserva.",
      "deposit-not_attended_yet": "El horario todavía no pasó.",
      "deposit-already_refunded": "Ese pago ya figura como reintegrado.",
      "deposit-not_late_payment": "Ese turno no tiene un pago tardío para reintegrar.",
      "deposit-lose_only_after_absence": "Cancelar y perder la seña se usa después de la falta, cuando el horario ya pasó.",
      "deposit-confirm_manual_only": "La seña de Mercado Pago se confirma cuando se acredita el pago.",
    };
    return DEPOSIT_MESSAGES[error] ?? "No se pudo completar la acción de seña.";
  }

  return null;
}

export async function AdminPanel({
  tenantSlug,
  basePath,
  query,
}: {
  tenantSlug: string;
  basePath: string;
  query: AdminQuery;
}): Promise<React.JSX.Element> {
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const saved = Array.isArray(query.saved) ? query.saved[0] : query.saved;
  const notice = Array.isArray(query.notice) ? query.notice[0] : query.notice;
  const authenticated = await isAdminAuthenticated(tenantSlug);
  const passwordSaved = Array.isArray(query.password) ? query.password[0] : query.password;
  const message = getMessage(error);

  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
    include: {
      settings: true,
      auth: { select: { adminPasswordHash: true, supportPasswordHash: true } },
    },
  });

  if (!tenant) {
    notFound();
  }

  const displayName = tenant.settings?.publicName?.trim() || tenant.name;

  if (!authenticated) {
    return (
      <section className="admin-shell">
        <article className="tenant-card admin-card admin-card--compact">
          <p className="eyebrow">Admin {displayName}</p>
          <h1 className="display-title admin-title">Entrar</h1>
          <p className="lead admin-lead">Usa esta pantalla para cambiar nombre, horarios, WhatsApp y anticipacion.</p>

          {message ? <div className="booking-feedback booking-feedback--error"><strong>{message}</strong></div> : null}
          {process.env.NODE_ENV !== "production" &&
          !tenant.auth?.adminPasswordHash &&
          !tenant.auth?.supportPasswordHash ? (
            <div className="booking-feedback booking-feedback--success">
              <strong>Clave local: admin-local</strong>
            </div>
          ) : null}

          <form action={loginAdminAction} className="admin-login-form">
            <input name="basePath" type="hidden" value={basePath} />
            <input name="tenantSlug" type="hidden" value={tenantSlug} />
            {/* Campo usuario para que el navegador ofrezca guardar la clave.
                Se mantiene renderizado (no display:none) pero fuera de vista. */}
            <input
              aria-hidden="true"
              autoComplete="username"
              defaultValue={`${tenantSlug}-admin`}
              name="username"
              readOnly
              tabIndex={-1}
              type="text"
              style={{
                position: "absolute",
                width: 1,
                height: 1,
                opacity: 0,
                pointerEvents: "none",
              }}
            />
            <label className="booking-field booking-field--full">
              <span className="sr-only">Clave admin</span>
              <input
                autoComplete="current-password"
                name="password"
                placeholder="Clave admin"
                required
                type="password"
              />
            </label>
            <button className="button booking-submit" type="submit">
              Entrar al panel
            </button>
          </form>
        </article>
      </section>
    );
  }

  const weeklySchedule = tenant.settings?.weeklySchedule
    ? resolveWeeklySchedule(tenant.settings.weeklySchedule)
    : createDefaultWeeklySchedule();
  const expressSlots = tenant.settings?.expressSlots
    ? resolveExpressSlots(tenant.settings.expressSlots)
    : [...DEFAULT_EXPRESS_BOOKING_SLOTS];
  const skipMinAdvance = tenant.settings?.skipMinAdvance === true;

  const appointments = await prisma.barbershopAppointment.findMany({
    where: {
      tenantId: tenant.id,
      status: "SCHEDULED",
      depositRequired: false,
      startsAt: {
        gte: new Date(),
      },
    },
    include: {
      customer: true,
    },
    orderBy: {
      startsAt: "asc",
    },
  });

  return (
    <section className="admin-shell">
      <article className="tenant-card admin-card">
        <div className="admin-topbar">
          <div>
            <p className="eyebrow">Admin {displayName}</p>
            <h1 className="display-title admin-title">Panel rapido</h1>
          </div>

          <div className="admin-actions">
            <Link className="button-secondary" href={`/${tenantSlug}/barbershop`}>
              Ver sitio
            </Link>
            <form action={logoutAdminAction}>
              <input name="basePath" type="hidden" value={basePath} />
              <input name="tenantSlug" type="hidden" value={tenantSlug} />
              <button className="button" type="submit">
                Salir
              </button>
            </form>
          </div>
        </div>

        {message ? <div className="booking-feedback booking-feedback--error"><strong>{message}</strong></div> : null}
        {saved === "1" ? (
          <div className="booking-feedback booking-feedback--success">
            <strong>Cambios guardados.</strong>
          </div>
        ) : null}
        {notice === "whatsapp" ? (
          <div className="booking-feedback booking-feedback--error">
            <strong>La seña quedó confirmada, pero no salió el WhatsApp al cliente. Escribile por el teléfono de la reserva.</strong>
          </div>
        ) : null}
        {passwordSaved === "1" ? (
          <div className="booking-feedback booking-feedback--success">
            <strong>Clave actualizada.</strong>
          </div>
        ) : null}

        <form action={saveAdminSettingsAction} className="admin-form">
          <input name="tenantSlug" type="hidden" value={tenantSlug} />
          <input name="basePath" type="hidden" value={basePath} />

          <div className="admin-grid">
            <label className="booking-field">
              <span>Nombre publico</span>
              <input defaultValue={tenant.settings?.publicName ?? tenant.name} name="publicName" required type="text" />
            </label>

            <label className="booking-field">
              <span>WhatsApp</span>
              <input defaultValue={tenant.settings?.phone ?? "+5493454200683"} name="phone" required type="tel" />
            </label>

            <label className="booking-field booking-field--full">
              <span>Descripcion (se muestra en el sitio)</span>
              <input
                defaultValue={tenant.settings?.description ?? ""}
                maxLength={160}
                name="description"
                placeholder="Ej: Cortes con turno. Te esperamos!"
                type="text"
              />
            </label>

            <label className="booking-field booking-field--full">
              <span>Link de ubicacion (Google Maps)</span>
              <input
                defaultValue={tenant.settings?.mapsUrl ?? ""}
                maxLength={400}
                name="mapsUrl"
                placeholder="https://maps.app.goo.gl/..."
                type="url"
              />
            </label>

            <label className="booking-field booking-field--full">
              <span>Horarios con 30 minutos de anticipacion</span>
              <input defaultValue={expressSlots.join(", ")} name="expressSlots" placeholder="13:00, 19:00" type="text" />
            </label>
          </div>

          <section className="admin-schedule-grid">
            {WEEKDAY_FIELDS.map(({ fieldName, label, weekday }) => (
              <label key={fieldName} className="booking-field admin-day-field">
                <span>{label}</span>
                <textarea
                  defaultValue={(weeklySchedule[weekday] ?? []).join(", ")}
                  name={fieldName}
                  placeholder="10:00, 11:00, 12:00"
                  rows={3}
                />
              </label>
            ))}
          </section>

          <div className="booking-summary booking-field--full">
            <strong>Resto de horarios</strong>
            <span>
              {skipMinAdvance
                ? "sin anticipacion: se puede reservar hasta que empiece el horario"
                : "piden 1 hora de anticipacion"}
            </span>
          </div>

          <button className="button booking-submit" type="submit">
            Guardar cambios
          </button>
        </form>

        <form action={setSkipMinAdvanceAction} className="admin-form">
          <input name="tenantSlug" type="hidden" value={tenantSlug} />
          <input name="basePath" type="hidden" value={basePath} />
          <input name="enabled" type="hidden" value={skipMinAdvance ? "false" : "true"} />
          <p>
            {skipMinAdvance
              ? "Los clientes pueden reservar hasta que empiece el horario. Un horario que ya empezó sigue cerrado."
              : "Los horarios piden 1 hora de anticipación, o 30 minutos si están en la lista express."}
          </p>
          <button className="button" type="submit">
            {skipMinAdvance ? "Pedir anticipación" : "Sin anticipación"}
          </button>
        </form>

        <section className="admin-appointments">
          <h2 className="admin-section-title">Reservas activas ({appointments.length})</h2>
          {appointments.length === 0 ? (
            <p className="admin-empty-state">No hay reservas activas</p>
          ) : (
            <div className="admin-appointments-list">
              {appointments.map((appointment) => (
                <div key={appointment.id} className="admin-appointment-card">
                  <div className="admin-appointment-info">
                    <strong>{appointment.customer.fullName}</strong>
                    <span>{appointment.customer.phoneNumber}</span>
                    <span>{new Date(appointment.startsAt).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })} {new Date(appointment.startsAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires" })}</span>
                    <span>{appointment.serviceCode}</span>
                  </div>
                  <form action={cancelAppointmentAction}>
                    <input name="appointmentId" type="hidden" value={appointment.id} />
                    <input name="tenantSlug" type="hidden" value={tenantSlug} />
                    <input name="basePath" type="hidden" value={basePath} />
                    <ConfirmSubmitButton
                      className="button admin-cancel-btn"
                      label="Cancelar"
                      message="¿Cancelás esta reserva? El horario queda libre."
                    />
                  </form>
                </div>
              ))}
            </div>
          )}
        </section>

        {tenantSlug === "mgbarber" ? (
          <DepositAdminSection
            basePath={basePath}
            query={query}
            tenantId={tenant.id}
            tenantSlug={tenantSlug}
          />
        ) : null}

        <ChangeAdminPasswordForm
          basePath={basePath}
          open={Boolean(error?.startsWith("password-"))}
          tenantSlug={tenantSlug}
        />
      </article>
    </section>
  );
}
