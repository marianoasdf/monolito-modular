-- La unicidad por horario exacto pasa a aplicar solo a turnos activos (SCHEDULED).
-- Así los turnos vencidos, rechazados o cancelados se conservan con su historial
-- (y un pago tardío siempre encuentra su turno) en lugar de borrarse al reutilizar el horario.
-- Los turnos activos siguen protegidos contra duplicados exactos, como antes.
DROP INDEX "barbershop_appointments_tenantId_barberId_startsAt_key";

CREATE UNIQUE INDEX "barbershop_appointments_active_slot_key"
ON "barbershop_appointments"("tenantId", "barberId", "startsAt")
WHERE "status" = 'SCHEDULED';
