-- bookingLimitDate es solo de MG. En otros tenants queda vacío.
UPDATE "barbershop_tenant_settings"
SET "bookingLimitDate" = NULL
WHERE "tenantId" NOT IN (SELECT "id" FROM "tenants" WHERE "slug" = 'mgbarber');
