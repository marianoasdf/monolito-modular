-- Excepciones de agenda de MG por fecha. Sin fila, vale la grilla semanal.
-- Solo agrega: no toca weeklySchedule, maxAdvanceDays ni filas existentes.
CREATE TABLE "barbershop_schedule_exceptions" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "times" TEXT[] NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "barbershop_schedule_exceptions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "barbershop_schedule_exceptions_tenantId_date_key" ON "barbershop_schedule_exceptions"("tenantId", "date");
ALTER TABLE "barbershop_schedule_exceptions"
ADD CONSTRAINT "barbershop_schedule_exceptions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
