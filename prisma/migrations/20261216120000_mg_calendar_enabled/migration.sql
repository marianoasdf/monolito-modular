-- Calendario de 30 días. El default deja a todos los tenants en la reserva del día.
ALTER TABLE "barbershop_tenant_settings"
ADD COLUMN "mgCalendarEnabled" BOOLEAN NOT NULL DEFAULT false;
