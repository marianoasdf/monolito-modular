-- Plazos fijos de 24 h y el aviso «ya transferí» ya no se guardan.
-- El código dejó de leer estas columnas en el mismo cambio.
ALTER TABLE "barbershop_tenant_settings"
DROP COLUMN "transferHoldMinutes",
DROP COLUMN "transferVerifyMinutes",
DROP COLUMN "cashHoldMinutes";

ALTER TABLE "barbershop_appointments"
DROP COLUMN "transferInformedAt";
