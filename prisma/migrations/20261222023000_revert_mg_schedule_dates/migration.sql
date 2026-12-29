-- Revierte la agenda por fecha del calendario de MG.
-- La migración 20261221180000 ya corrió en local: esta la deshace en el esquema.
-- maxAdvanceDays se conserva si todavía existe; se recrea solo si una base la hubiera borrado.
DROP TABLE IF EXISTS "barbershop_schedule_dates";

ALTER TABLE "barbershop_tenant_settings"
DROP COLUMN IF EXISTS "bookingLimitDate";

ALTER TABLE "barbershop_tenant_settings"
ADD COLUMN IF NOT EXISTS "maxAdvanceDays" INTEGER NOT NULL DEFAULT 30;
