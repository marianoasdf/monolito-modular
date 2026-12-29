-- Resultado del WhatsApp al negocio y al cliente. Null mientras el aviso todavía no corresponde.
ALTER TABLE "barbershop_appointments"
ADD COLUMN "businessWhatsappSent" BOOLEAN,
ADD COLUMN "clientWhatsappSent" BOOLEAN;
