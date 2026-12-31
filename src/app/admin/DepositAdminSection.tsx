import { prisma } from "../../core/shared/infra/prisma/prismaClient";
import { argentinaDateKey, depositAdminChoices } from "../../modules/barbershop/domain/booking/depositRules";
import { expireStaleHolds, getCalendarInfo } from "../../modules/barbershop/infra/deposits/depositService";
import { readMgCalendarEnabled } from "../../modules/barbershop/infra/deposits/mgCalendarFlag";
import { ClosedDepositFilter } from "./ClosedDepositFilter";
import { ConfirmSubmitButton } from "./ConfirmSubmitButton";
import { HistoryDisclosure } from "./HistoryDisclosure";
import { RescheduleSlotFields } from "./RescheduleSlotFields";
import {
  addDepositDateAction,
  cancelDepositAppointmentAction,
  completeAttendedDepositAction,
  confirmDepositAction,
  holdDepositForRescheduleAction,
  markLateMercadoPagoRefundedAction,
  removeDepositDateAction,
  removeScheduleExceptionAction,
  rescheduleDepositAppointmentAction,
  saveDepositSettingsAction,
  saveScheduleExceptionAction,
  setMgCalendarEnabledAction,
} from "./depositActions";
const TZ = "America/Argentina/Buenos_Aires";

const STATUS_LABELS: Record<string, string> = {
  pending_payment: "Pendiente de pago (Mercado Pago)",
  pending_transfer: "Pendiente de transferencia",
  pending_cash: "Pendiente de entrega presencial de efectivo",
  expired: "Reserva vencida",
  cancelled: "Reserva cancelada",
  pending_reschedule: "Reprogramación pendiente",
  rescheduled: "Seña aplicada a un turno nuevo",
  completed: "Se atendió",
};

const METHOD_LABELS: Record<string, string> = {
  mercadopago: "Mercado Pago",
  transfer: "Transferencia",
  cash: "Efectivo presencial",
};

const PENDING = ["pending_payment", "pending_transfer", "pending_cash"];

function money(value: number | null): string {
  return value === null ? "-" : `$${value.toLocaleString("es-AR")}`;
}

function when(date: Date | null): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: TZ,
  }).format(date);
}

function yearMonthOf(date: Date): { year: number; month: number } {
  const key = argentinaDateKey(date);
  return { year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) };
}

function readQueryNumber(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d+$/.test(raw)) return null;
  return Number(raw);
}

function historySlice<T extends { startsAt: Date }>(
  items: T[],
  now: Date,
  queryYear: number | null,
  queryMonth: number | null,
): {
  years: number[];
  monthsByYear: Record<string, number[]>;
  selectedYear: number;
  selectedMonth: number | null;
  filterActive: boolean;
  visible: T[];
} {
  const monthsByYear: Record<string, number[]> = {};
  for (const item of items) {
    const { year, month } = yearMonthOf(item.startsAt);
    const key = String(year);
    const months = monthsByYear[key] ?? [];
    if (!months.includes(month)) months.push(month);
    monthsByYear[key] = months;
  }
  for (const months of Object.values(monthsByYear)) months.sort((a, b) => a - b);
  const years = Object.keys(monthsByYear).map(Number).sort((a, b) => a - b);
  const currentYear = Number(argentinaDateKey(now).slice(0, 4));
  const latestYear = years[years.length - 1] ?? currentYear;
  const defaultYear = years.includes(currentYear) ? currentYear : latestYear;
  const selectedYear = queryYear !== null && years.includes(queryYear) ? queryYear : defaultYear;
  const monthsOfYear = monthsByYear[String(selectedYear)] ?? [];
  const filterActive = queryMonth !== null && monthsOfYear.includes(queryMonth);
  const selectedMonth = filterActive ? queryMonth : null;
  const visible = filterActive
    ? items.filter((item) => {
        const parts = yearMonthOf(item.startsAt);
        return parts.year === selectedYear && parts.month === selectedMonth;
      })
    : items.slice(0, 9);
  return { years, monthsByYear, selectedYear, selectedMonth, filterActive, visible };
}

export async function DepositAdminSection({
  tenantId,
  tenantSlug,
  basePath,
  query,
}: {
  tenantId: string;
  tenantSlug: string;
  basePath: string;
  query: Record<string, string | string[] | undefined>;
}): Promise<React.JSX.Element> {
  const now = new Date();
  await expireStaleHolds(tenantId, now);

  const [settings, dates, exceptions, pending, confirmed, held, closedRows, unrecoveredEvents] = await Promise.all([
    prisma.barbershopTenantSettings.findUnique({ where: { tenantId } }),
    prisma.barbershopDepositDate.findMany({ where: { tenantId, date: { gte: argentinaDateKey(now) } }, orderBy: { date: "asc" } }),
    prisma.barbershopScheduleException.findMany({ where: { tenantId, date: { gte: argentinaDateKey(now) } }, orderBy: { date: "asc" } }),
    prisma.barbershopAppointment.findMany({
      where: {
        tenantId,
        depositRequired: true,
        depositStatus: { in: PENDING },
        status: "SCHEDULED",
      },
      include: { customer: true },
      orderBy: { startsAt: "asc" },
    }),
    prisma.barbershopAppointment.findMany({
      where: {
        tenantId,
        depositRequired: true,
        depositStatus: "confirmed",
        status: "SCHEDULED",
      },
      include: { customer: true },
      orderBy: { startsAt: "asc" },
    }),
    prisma.barbershopAppointment.findMany({
      where: {
        tenantId,
        depositRequired: true,
        depositStatus: "pending_reschedule",
        status: "CANCELLED",
      },
      include: { customer: true },
      orderBy: { startsAt: "asc" },
    }),
    prisma.barbershopAppointment.findMany({
      where: {
        tenantId,
        depositRequired: true,
        OR: [
          { depositStatus: { in: ["expired", "cancelled", "rescheduled"] } },
          { status: "COMPLETED", depositStatus: "confirmed" },
        ],
      },
      include: { customer: true },
      orderBy: { startsAt: "desc" },
    }),
    prisma.barbershopAppointmentEvent.findMany({
      where: {
        tenantId,
        detail: { contains: "no recuperable" },
      },
      select: { appointmentId: true },
    }),
  ]);
  const unrecoveredIds = [...new Set(unrecoveredEvents.map((event) => event.appointmentId))];
  const unrecoveredAppointments = unrecoveredIds.length === 0
    ? []
    : await prisma.barbershopAppointment.findMany({
        where: {
          tenantId,
          id: { in: unrecoveredIds },
          paymentMethod: "mercadopago",
        },
        include: { customer: true },
        orderBy: { startsAt: "desc" },
      });
  const lateDepositRefunds = unrecoveredAppointments.filter(
    (item) => item.depositRequired && item.paymentStatus !== "refunded",
  );
  const dayPayments = unrecoveredAppointments.filter(
    (item) => !item.depositRequired && item.totalInArs !== null && item.status === "CANCELLED",
  );
  const unrecoveredDayPayments = dayPayments.filter((item) => item.paymentStatus !== "refunded");
  const refundedDayPayments = dayPayments.filter((item) => item.paymentStatus === "refunded");
  const pendingRefundIds = new Set(lateDepositRefunds.map((item) => item.id));
  const closedAll = closedRows.filter((item) => !pendingRefundIds.has(item.id));
  const closedHistory = historySlice(
    closedAll,
    now,
    readQueryNumber(query.historialAnio),
    readQueryNumber(query.historialMes),
  );
  const mpHistory = historySlice(
    refundedDayPayments,
    now,
    readQueryNumber(query.mpAnio),
    readQueryNumber(query.mpMes),
  );
  const closed = closedHistory.visible;

  const events = await prisma.barbershopAppointmentEvent.findMany({
    where: {
      tenantId,
      appointmentId: {
        in: [
          ...pending.map((item) => item.id),
          ...confirmed.map((item) => item.id),
          ...held.map((item) => item.id),
          ...closed.map((item) => item.id),
          ...lateDepositRefunds.map((item) => item.id),
          ...unrecoveredDayPayments.map((item) => item.id),
          ...mpHistory.visible.map((item) => item.id),
        ],
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const calendarEnabled = await readMgCalendarEnabled(tenantId);
  const calendar = await getCalendarInfo(tenantId, now);
  const upcoming = confirmed.filter((item) => item.startsAt >= now);
  const missed = confirmed.filter((item) => item.startsAt < now);
  const pendingCount = pending.length + lateDepositRefunds.length;

  const hidden = (id?: string): React.JSX.Element => (
    <>
      {id ? <input name="appointmentId" type="hidden" value={id} /> : null}
      <input name="tenantSlug" type="hidden" value={tenantSlug} />
      <input name="basePath" type="hidden" value={basePath} />
    </>
  );

  return (
    <>
      <section className="admin-appointments">
        <h2 className="admin-section-title">Pagos de Mercado Pago ({unrecoveredDayPayments.length})</h2>
        <p className="admin-section-note">(pagos que llegaron tarde con horario ya tomado)</p>
        {unrecoveredDayPayments.length === 0 ? (
          <p className="admin-empty-state">No hay pagos de Mercado Pago para revisar</p>
        ) : null}
        <div className="admin-appointments-list">
          {unrecoveredDayPayments.map((item) => (
            <div key={item.id} className="admin-appointment-card">
              <div className="admin-appointment-info">
                <strong>{item.customer.fullName}</strong>
                <span>{item.customer.phoneNumber}</span>
                <span>{when(item.startsAt)} · {item.serviceCode}</span>
                <span>Total {money(item.totalInArs)} · Mercado Pago · operación {item.mpPaymentId ?? "-"}</span>
                <span><strong>Para reintegrar</strong></span>
                {events
                  .filter((event) => event.appointmentId === item.id)
                  .map((event) => (
                    <span key={event.id}>{when(event.createdAt)} · {event.actor}: {event.detail ?? event.toStatus}</span>
                  ))}
              </div>
              <form action={markLateMercadoPagoRefundedAction} className="admin-actions">
                {hidden(item.id)}
                <ConfirmSubmitButton
                  className="button"
                  label="Ya reintegré"
                  message="¿Confirmás que ya reintegraste este pago?"
                />
              </form>
            </div>
          ))}
        </div>
        <HistoryDisclosure
          filterActive={mpHistory.filterActive}
          title={`Historial${mpHistory.filterActive ? "" : " (últimas 9)"}`}
          toolbar={(
            <ClosedDepositFilter
              basePath={basePath}
              years={mpHistory.years}
              monthsByYear={mpHistory.monthsByYear}
              selectedYear={mpHistory.selectedYear}
              selectedMonth={mpHistory.selectedMonth}
              filterActive={mpHistory.filterActive}
              yearParam="mpAnio"
              monthParam="mpMes"
            />
          )}
        >
          {refundedDayPayments.length === 0 ? <p className="admin-empty-state">No hay reintegros de Mercado Pago</p> : null}
          <div className="admin-appointments-list">
            {mpHistory.visible.map((item) => (
              <div key={item.id} className="admin-appointment-card">
                <div className="admin-appointment-info">
                  <strong>{item.customer.fullName} · {item.customer.phoneNumber}</strong>
                  <span>{when(item.startsAt)} · {item.serviceCode}</span>
                  <span>Total {money(item.totalInArs)} · Mercado Pago · operación {item.mpPaymentId ?? "-"}</span>
                  <span><strong>Reintegro registrado.</strong></span>
                  {events
                    .filter((event) => event.appointmentId === item.id)
                    .map((event) => (
                      <span key={event.id}>{when(event.createdAt)} · {event.actor}: {event.detail ?? event.toStatus}</span>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </HistoryDisclosure>
      </section>

    <section className="admin-appointments">
      <h2 className="admin-section-title">Reservas de MG Barber</h2>
      <form action={setMgCalendarEnabledAction} className="admin-form">
        {hidden()}
        <input name="enabled" type="hidden" value={calendarEnabled ? "false" : "true"} />
        <p>
          {calendarEnabled
            ? "El calendario y las señas están visibles para los clientes. Usan la grilla semanal, las excepciones por fecha y la fecha límite."
            : "Los clientes ven la interfaz nueva y reservan solo el día de hoy, sin seña. El calendario queda oculto. Una excepción de hoy igual cierra o cambia esos horarios."}
        </p>
        <button className="button" type="submit">
          {calendarEnabled ? "Ocultar calendario nuevo" : "Habilitar calendario nuevo"}
        </button>
      </form>

      <h2 className="admin-section-title">Señas (50%)</h2>

      <h3>Pendientes ({pendingCount})</h3>
      {pendingCount === 0 ? <p className="admin-empty-state">No hay señas pendientes</p> : null}
      <div className="admin-appointments-list">
        {lateDepositRefunds.map((item) => (
          <div key={item.id} className="admin-appointment-card">
            <div className="admin-appointment-info">
              <strong>{item.customer.fullName}</strong>
              <span>{item.customer.phoneNumber}</span>
              <span>Turno: {when(item.startsAt)} · {item.serviceCode}</span>
              <span>Seña {money(item.depositAmountInArs)} · Mercado Pago · operación {item.mpPaymentId ?? "-"}</span>
              <span><strong>Para reintegrar</strong></span>
              {events
                .filter((event) => event.appointmentId === item.id)
                .map((event) => (
                  <span key={event.id}>{when(event.createdAt)} · {event.actor}: {event.detail ?? event.toStatus}</span>
                ))}
            </div>
            <form action={markLateMercadoPagoRefundedAction} className="admin-actions">
              {hidden(item.id)}
              <ConfirmSubmitButton
                className="button"
                label="Ya reintegré"
                message="¿Confirmás que ya reintegraste este pago?"
              />
            </form>
          </div>
        ))}
        {pending.map((item) => (
          <div key={item.id} className="admin-appointment-card">
            <div className="admin-appointment-info">
              <strong>{item.customer.fullName}</strong>
              <span>{item.customer.phoneNumber}</span>
              <span>Turno: {when(item.startsAt)} · {item.serviceCode}</span>
              <span>Total {money(item.totalInArs)} · Seña {money(item.depositAmountInArs)} · {METHOD_LABELS[item.depositMethod ?? ""] ?? "-"}</span>
              <span>
                <strong>{STATUS_LABELS[item.depositStatus ?? ""]}</strong>
                {item.depositStatus === "pending_payment" ? ` · vence ${when(item.holdExpiresAt)}` : ""}
              </span>
              {item.startsAt < now ? (
                <span>El horario del turno ya pasó. Podés confirmar si recibiste la seña o cancelar.</span>
              ) : null}
              {item.depositMethod === "transfer" ? (
                <span>Revisá el ingreso en tu cuenta y, si está, confirmá la seña. Que el cliente diga que transfirió no acredita el pago. El horario sigue ocupado hasta que confirmes o canceles.</span>
              ) : null}
              {item.depositMethod === "cash" ? (
                <span>La seña se entrega en el local, después de coordinarla por WhatsApp. Confirmá recién cuando tengas el dinero. El horario sigue ocupado hasta que confirmes o canceles.</span>
              ) : null}
            </div>
            <div className="admin-actions">
              {item.depositStatus !== "pending_payment" ? (
                <form action={confirmDepositAction}>
                  {hidden(item.id)}
                  <button className="button" type="submit">Confirmar seña recibida</button>
                </form>
              ) : null}
              <form action={cancelDepositAppointmentAction}>
                {hidden(item.id)}
                <input name="outcome" type="hidden" value="other" />
                <ConfirmSubmitButton className="button admin-cancel-btn" label="Cancelar" message="¿Cancelás esta seña pendiente?" />
              </form>
            </div>
          </div>
        ))}
      </div>

      <h3>Confirmadas ({upcoming.length})</h3>
      <div className="admin-appointments-list">
        {upcoming.map((item) => {
          const choices = depositAdminChoices(item.startsAt, now, item.rescheduledOnce);
          return (
          <div key={item.id} className="admin-appointment-card">
            <div className="admin-appointment-info">
              <strong>{item.customer.fullName}</strong>
              <span>{item.customer.phoneNumber}</span>
              <span>{when(item.startsAt)} · {item.serviceCode}</span>
              <span>Seña {money(item.depositAmountInArs)} cobrada ({METHOD_LABELS[item.depositMethod ?? ""] ?? "-"}) · resto en el local {money((item.totalInArs ?? 0) - (item.depositAmountInArs ?? 0))}</span>
              <span>
                {item.rescheduledOnce
                  ? "Ya usó la única reprogramación. Si cancela o falta, pierde la seña."
                  : "Las 24 h se cuentan desde el WhatsApp del cliente, no desde ahora. Si avisó con 24 h o más y no reprogramó, corresponde reintegrar. Si avisó con menos, la seña no se devuelve. Podés reprogramar una vez o resolver una excepción a mano."}
              </span>
              {events
                .filter((event) => event.appointmentId === item.id)
                .map((event) => (
                  <span key={event.id}>{when(event.createdAt)} · {event.actor}: {event.detail ?? event.toStatus}</span>
                ))}
            </div>
            <div className="admin-appointment-side">
              {choices.canRescheduleKeepingDeposit || item.rescheduledOnce ? (
                <form action={rescheduleDepositAppointmentAction} className="admin-form">
                  {hidden(item.id)}
                  <input name="mode" type="hidden" value="move" />
                  {item.rescheduledOnce ? <input name="special" type="hidden" value="1" /> : null}
                  <p>
                    {item.rescheduledOnce
                      ? "Caso especial: el admin puede reprogramar de nuevo. Las reglas para el cliente siguen iguales."
                      : "Reprogramar conserva esta seña en el mismo turno y libera el horario anterior. Se puede hacer una sola vez."}
                  </p>
                  <RescheduleSlotFields
                    openDates={calendar.openDates}
                    tenantSlug={tenantSlug}
                    serviceName={item.serviceCode}
                  />
                  <ConfirmSubmitButton
                    className="button"
                    label={item.rescheduledOnce ? "Reprogramar (caso especial)" : "Reprogramar conservando la seña"}
                    message="¿Reprogramás este turno a la fecha y el horario elegidos?"
                  />
                </form>
              ) : null}
              {choices.canHoldForReschedule ? (
                <form action={holdDepositForRescheduleAction} className="admin-actions">
                  {hidden(item.id)}
                  <ConfirmSubmitButton
                    className="button-secondary"
                    label="Liberar horario y esperar reprogramación"
                    message="¿Liberás el horario y dejás la seña esperando reprogramación?"
                  />
                </form>
              ) : null}
              <form action={cancelDepositAppointmentAction} className="admin-actions">
                {hidden(item.id)}
                <input name="outcome" type="hidden" value="refund" />
                <ConfirmSubmitButton
                  className="button-secondary"
                  label="Cancelar y registrar reintegro"
                  message="¿Cancelás este turno y registrás el reintegro de la seña?"
                />
              </form>
            </div>
          </div>
          );
        })}
      </div>

      <h3>Reprogramación pendiente ({held.length})</h3>
      <div className="admin-appointments-list">
        {held.length === 0 ? <p className="admin-empty-state">No hay señas esperando reprogramación</p> : null}
        {held.map((item) => {
          const choices = depositAdminChoices(item.startsAt, now, item.rescheduledOnce);
          const canReschedule = choices.rescheduleWindowOpen && !item.rescheduledOnce;
          return (
            <div key={item.id} className="admin-appointment-card">
              <div className="admin-appointment-info">
                <strong>{item.customer.fullName}</strong>
                <span>{item.customer.phoneNumber}</span>
                <span>{when(item.startsAt)} · {item.serviceCode}</span>
                <span>Seña {money(item.depositAmountInArs)} cobrada ({METHOD_LABELS[item.depositMethod ?? ""] ?? "-"})</span>
                <span>El horario quedó libre. La seña se conserva hasta que elijas el nuevo turno. Si no pide la reprogramación, la pierde.</span>
                {item.rescheduledOnce ? <span>Ya usó la única reprogramación. Un caso especial se puede reprogramar igual.</span> : null}
                {!choices.rescheduleWindowOpen ? <span>Pasaron los 6 días desde el turno. Un caso especial se puede reprogramar igual.</span> : null}
                {events
                  .filter((event) => event.appointmentId === item.id)
                  .map((event) => (
                    <span key={event.id}>{when(event.createdAt)} · {event.actor}: {event.detail ?? event.toStatus}</span>
                  ))}
              </div>
              <div className="admin-appointment-side">
                {canReschedule || item.rescheduledOnce || !choices.rescheduleWindowOpen ? (
                  <form action={rescheduleDepositAppointmentAction} className="admin-form">
                    {hidden(item.id)}
                    <input name="mode" type="hidden" value="pending" />
                    {!canReschedule ? <input name="special" type="hidden" value="1" /> : null}
                    <p>
                      {canReschedule
                        ? "Cuando el cliente elija día y hora, la seña pasa a ese turno y el horario nuevo queda tomado."
                        : "Caso especial: el admin puede reprogramar igual. Las reglas para el cliente siguen iguales."}
                    </p>
                    <RescheduleSlotFields
                      openDates={calendar.openDates}
                      tenantSlug={tenantSlug}
                      serviceName={item.serviceCode}
                    />
                    <ConfirmSubmitButton
                      className="button"
                      label={canReschedule ? "Reprogramar conservando la seña" : "Reprogramar (caso especial)"}
                      message="¿Reprogramás este turno a la fecha y el horario elegidos?"
                    />
                  </form>
                ) : null}
                <form action={cancelDepositAppointmentAction} className="admin-actions">
                  {hidden(item.id)}
                  <input name="outcome" type="hidden" value="lost" />
                  <ConfirmSubmitButton
                    className="button admin-cancel-btn"
                    label="Cancelar y perder la seña"
                    message="¿Cancelás este turno y das la seña por perdida?"
                  />
                </form>
              </div>
            </div>
          );
        })}
      </div>

      <h3>Horario ya pasado ({missed.length})</h3>
      <div className="admin-appointments-list">
        {missed.length === 0 ? <p className="admin-empty-state">No hay turnos con seña confirmada y horario ya pasado</p> : null}
        {missed.map((item) => {
          const choices = depositAdminChoices(item.startsAt, now, item.rescheduledOnce);
          return (
            <div key={item.id} className="admin-appointment-card">
              <div className="admin-appointment-info">
                <strong>{item.customer.fullName}</strong>
                <span>{item.customer.phoneNumber}</span>
                <span>{when(item.startsAt)} · {item.serviceCode}</span>
                <span>El horario ya pasó. Si vino, cerralo. Si faltó, la ficha queda acá para reprogramar. El reintegro se decide por la hora del WhatsApp: si avisó con 24 h o más, registralo; si no, la seña se pierde. Podés resolver una excepción a mano.</span>
                {item.rescheduledOnce ? <span>Ya usó la única reprogramación. Un caso especial se puede reprogramar igual.</span> : null}
              </div>
              <div className="admin-appointment-side">
                <form action={completeAttendedDepositAction} className="admin-actions">
                  {hidden(item.id)}
                  <button className="button" type="submit">Se atendió</button>
                </form>
                {choices.canRescheduleAfterAbsence || item.rescheduledOnce || !choices.rescheduleWindowOpen ? (
                  <form action={rescheduleDepositAppointmentAction} className="admin-form">
                    {hidden(item.id)}
                    <input name="mode" type="hidden" value="absence" />
                    {!choices.canRescheduleAfterAbsence ? <input name="special" type="hidden" value="1" /> : null}
                    <p>
                      {choices.canRescheduleAfterAbsence
                        ? "Si pide la reprogramación, la seña de este turno pasa a un turno nuevo. Si no la pide, queda perdida y una reserva posterior es una reserva nueva."
                        : "Caso especial: el admin puede reprogramar igual. Las reglas para el cliente siguen iguales."}
                    </p>
                    <RescheduleSlotFields
                      openDates={calendar.openDates}
                      tenantSlug={tenantSlug}
                      serviceName={item.serviceCode}
                    />
                    <ConfirmSubmitButton
                      className="button"
                      label={choices.canRescheduleAfterAbsence ? "Reprogramar conservando la seña" : "Reprogramar (caso especial)"}
                      message="¿Reprogramás este turno a la fecha y el horario elegidos?"
                    />
                  </form>
                ) : null}
                <form action={cancelDepositAppointmentAction} className="admin-actions">
                  {hidden(item.id)}
                  <input name="outcome" type="hidden" value="refund_late" />
                  <ConfirmSubmitButton
                    className="button-secondary"
                    label="Registrar reintegro"
                    message="¿Registrás el reintegro de esta seña?"
                  />
                </form>
                <form action={cancelDepositAppointmentAction} className="admin-actions">
                  {hidden(item.id)}
                  <input name="outcome" type="hidden" value="lost" />
                  <ConfirmSubmitButton
                    className="button admin-cancel-btn"
                    label="Cancelar y perder la seña"
                    message="¿Cancelás este turno y das la seña por perdida?"
                  />
                </form>
              </div>
            </div>
          );
        })}
      </div>

      <HistoryDisclosure
        filterActive={closedHistory.filterActive}
        title={`Vencidas o canceladas${closedHistory.filterActive ? "" : " (últimas 9)"}`}
        toolbar={(
          <ClosedDepositFilter
            basePath={basePath}
            years={closedHistory.years}
            monthsByYear={closedHistory.monthsByYear}
            selectedYear={closedHistory.selectedYear}
            selectedMonth={closedHistory.selectedMonth}
            filterActive={closedHistory.filterActive}
          />
        )}
      >
        {closedAll.length === 0 ? <p className="admin-empty-state">No hay vencidas o canceladas</p> : null}
        <div className="admin-appointments-list">
          {closed.map((item) => (
            <div key={item.id} className="admin-appointment-card">
              <div className="admin-appointment-info">
                <strong>{item.customer.fullName} · {item.customer.phoneNumber}</strong>
                <span>
                  {when(item.startsAt)} · {item.status === "COMPLETED" ? STATUS_LABELS.completed : STATUS_LABELS[item.depositStatus ?? ""]}
                </span>
                {item.paymentStatus === "refund_due" ? <span><strong>Corresponde reintegrar la seña.</strong></span> : null}
                {item.paymentStatus === "deposit_lost" ? <span><strong>La seña se pierde.</strong></span> : null}
                {item.paymentStatus === "refunded" ? <span><strong>Reintegro registrado.</strong></span> : null}
                {events.some((event) => event.appointmentId === item.id && (event.detail ?? "").includes("no recuperable")) ? (
                  <span><strong>Pago recibido con reserva no recuperable automáticamente.</strong></span>
                ) : null}
                {events
                  .filter((event) => event.appointmentId === item.id)
                  .map((event) => (
                    <span key={event.id}>{when(event.createdAt)} · {event.actor}: {event.detail ?? event.toStatus}</span>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </HistoryDisclosure>

      <h3>Excepciones de agenda</h3>
      <p>La semana de siempre vale para los días siguientes. Acá cerrás o cambiás solo una fecha. Si la quitás, ese día vuelve a la grilla semanal.</p>
      <form action={saveScheduleExceptionAction} className="admin-form">
        {hidden()}
        <label className="booking-field">
          <span>Fecha</span>
          <input name="date" required type="date" />
        </label>
        <label className="booking-field booking-field--full">
          <span>Horarios de ese día</span>
          <input name="times" placeholder="10:00, 11:00, 12:00" type="text" />
        </label>
        <p className="booking-field booking-field--full">Dejá los horarios vacíos para cerrar ese día. Un turno ya tomado no se cancela.</p>
        <button className="button" type="submit">Guardar excepción</button>
      </form>
      <div className="admin-appointments-list">
        {exceptions.map((item) => (
          <form key={item.id} action={removeScheduleExceptionAction} className="admin-appointment-card">
            {hidden()}
            <input name="date" type="hidden" value={item.date} />
            <span>{item.date} · {item.times.length > 0 ? item.times.join(", ") : "cerrado"}</span>
            <button className="button admin-cancel-btn" type="submit">Quitar</button>
          </form>
        ))}
      </div>

      <h3>Fechas que requieren seña</h3>
      <form action={addDepositDateAction} className="admin-form">
        {hidden()}
        <label className="booking-field">
          <span>Agregar fecha</span>
          <input name="date" required type="date" />
        </label>
        <button className="button" type="submit">Agregar</button>
      </form>
      <div className="admin-appointments-list">
        {dates.map((item) => (
          <form key={item.id} action={removeDepositDateAction} className="admin-appointment-card">
            {hidden()}
            <input name="date" type="hidden" value={item.date} />
            <span>{item.date}</span>
            <button className="button admin-cancel-btn" type="submit">Quitar</button>
          </form>
        ))}
      </div>

      <h3>Datos de transferencia y plazos</h3>
      <form action={saveDepositSettingsAction} className="admin-form">
        {hidden()}
        <div className="admin-grid">
          <label className="booking-field"><span>Alias</span><input defaultValue={settings?.transferAlias ?? ""} name="transferAlias" type="text" /></label>
          <label className="booking-field"><span>CVU (22 dígitos)</span><input defaultValue={settings?.transferCbu ?? ""} inputMode="numeric" name="transferCbu" type="text" /></label>
          <label className="booking-field booking-field--full"><span>Titular</span><input defaultValue={settings?.transferHolder ?? ""} name="transferHolder" type="text" /></label>
          <label className="booking-field"><span>Último día para reservar</span><input defaultValue={settings?.bookingLimitDate ?? ""} name="bookingLimitDate" type="date" /></label>
          <label className="booking-field"><span>Retención Mercado Pago (min)</span><input defaultValue={settings?.mpHoldMinutes ?? 30} min={1} name="mpHoldMinutes" type="number" /></label>
          <p className="booking-field booking-field--full">Esa fecha no se corre sola. El calendario deja reservar hasta ese día, inclusive. Si la dejás vacía, solo se puede reservar hoy. Los minutos de Mercado Pago también frenan el horario en la reserva del día de hoy. Si el pago no se acredita, el horario se libera. Efectivo y transferencia de una seña ocupan el horario hasta que confirmes o canceles.</p>
        </div>
        <button className="button booking-submit" type="submit">Guardar datos de seña</button>
      </form>
    </section>
    </>
  );
}
