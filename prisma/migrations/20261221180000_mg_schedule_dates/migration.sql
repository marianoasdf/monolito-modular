-- Agenda por fecha del calendario de MG y fecha límite de reserva.
-- Solo agrega: no toca weeklySchedule, maxAdvanceDays ni filas existentes.
ALTER TABLE "barbershop_tenant_settings"
ADD COLUMN "bookingLimitDate" TEXT;

CREATE TABLE "barbershop_schedule_dates" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "times" TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "barbershop_schedule_dates_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "barbershop_schedule_dates_tenantId_date_key" ON "barbershop_schedule_dates"("tenantId", "date");
ALTER TABLE "barbershop_schedule_dates"
ADD CONSTRAINT "barbershop_schedule_dates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
