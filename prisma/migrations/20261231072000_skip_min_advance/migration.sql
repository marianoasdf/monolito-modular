-- Interruptor de anticipación mínima. El default deja a todos los tenants en 60/30.
ALTER TABLE "barbershop_tenant_settings"
ADD COLUMN "skipMinAdvance" BOOLEAN NOT NULL DEFAULT false;
