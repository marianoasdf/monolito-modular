-- Reemplaza la anticipación máxima de MG por una fecha fija de último día reservable.
-- Conserva el horizonte actual: fecha = hoy Argentina + maxAdvanceDays.
-- No toca weeklySchedule, excepciones, señas ni otras columnas de settings.
ALTER TABLE "barbershop_tenant_settings"
ADD COLUMN "bookingLimitDate" TEXT;

UPDATE "barbershop_tenant_settings"
SET "bookingLimitDate" = to_char(
  ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Argentina/Buenos_Aires')::date + "maxAdvanceDays"),
  'YYYY-MM-DD'
)
WHERE "bookingLimitDate" IS NULL;

ALTER TABLE "barbershop_tenant_settings"
DROP COLUMN "maxAdvanceDays";
