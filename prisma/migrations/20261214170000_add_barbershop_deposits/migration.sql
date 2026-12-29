-- Configuración de señas y plazos por tenant
ALTER TABLE "barbershop_tenant_settings"
ADD COLUMN "transferAlias" TEXT,
ADD COLUMN "transferCbu" TEXT,
ADD COLUMN "transferHolder" TEXT,
ADD COLUMN "maxAdvanceDays" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN "mpHoldMinutes" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN "transferHoldMinutes" INTEGER NOT NULL DEFAULT 540,
ADD COLUMN "transferVerifyMinutes" INTEGER NOT NULL DEFAULT 720,
ADD COLUMN "cashHoldMinutes" INTEGER NOT NULL DEFAULT 180;

-- Campos de seña en los turnos (nulos/false para turnos existentes y Rufian)
ALTER TABLE "barbershop_appointments"
ADD COLUMN "totalInArs" INTEGER,
ADD COLUMN "depositRequired" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "depositAmountInArs" INTEGER,
ADD COLUMN "depositMethod" TEXT,
ADD COLUMN "depositStatus" TEXT,
ADD COLUMN "holdExpiresAt" TIMESTAMP(3),
ADD COLUMN "transferInformedAt" TIMESTAMP(3),
ADD COLUMN "mpPaymentId" TEXT,
ADD COLUMN "rescheduledOnce" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "barbershop_appointments_depositStatus_holdExpiresAt_idx"
ON "barbershop_appointments"("depositStatus", "holdExpiresAt");

CREATE TABLE "barbershop_deposit_dates" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "barbershop_deposit_dates_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "barbershop_deposit_dates_tenantId_date_key" ON "barbershop_deposit_dates"("tenantId", "date");
ALTER TABLE "barbershop_deposit_dates"
ADD CONSTRAINT "barbershop_deposit_dates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "barbershop_appointment_events" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "appointmentId" TEXT NOT NULL,
  "fromStatus" TEXT,
  "toStatus" TEXT NOT NULL,
  "actor" TEXT NOT NULL,
  "detail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "barbershop_appointment_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "barbershop_appointment_events_tenantId_appointmentId_idx" ON "barbershop_appointment_events"("tenantId", "appointmentId");
ALTER TABLE "barbershop_appointment_events"
ADD CONSTRAINT "barbershop_appointment_events_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "barbershop_payment_events" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "providerPaymentId" TEXT NOT NULL,
  "providerStatus" TEXT NOT NULL,
  "appointmentId" TEXT,
  "amount" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "barbershop_payment_events_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "barbershop_payment_events_provider_providerPaymentId_providerStatus_key"
ON "barbershop_payment_events"("provider", "providerPaymentId", "providerStatus");
CREATE INDEX "barbershop_payment_events_tenantId_appointmentId_idx" ON "barbershop_payment_events"("tenantId", "appointmentId");
ALTER TABLE "barbershop_payment_events"
ADD CONSTRAINT "barbershop_payment_events_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
