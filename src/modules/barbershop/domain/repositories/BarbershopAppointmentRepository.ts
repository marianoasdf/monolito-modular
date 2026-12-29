import { BarbershopAppointment } from "../entities/BarbershopAppointment";

export interface BarbershopAppointmentRepository {
  /** Hay un turno SCHEDULED que se cruza con este intervalo. El inicio exacto también cuenta. */
  overlapsSlot(input: {
    tenantId: string;
    barberId: string;
    startsAt: Date;
    durationInMinutes: number;
  }): Promise<boolean>;
  save(appointment: BarbershopAppointment): Promise<void>;
}