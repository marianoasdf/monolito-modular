import { prisma } from "../../../../core/shared/infra/prisma/prismaClient";
import {
  addDaysToDateKey,
  lastBookableDate,
  resolveScheduleTimes,
  weekdayOfDateKey,
} from "../../domain/booking/depositRules";

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function cleanScheduleTimes(times: readonly string[]): string[] {
  return [...new Set(times.filter((time) => TIME_PATTERN.test(time)))].sort((left, right) => left.localeCompare(right));
}

export async function loadScheduleExceptions(
  tenantId: string,
  from: string,
  to: string,
): Promise<Map<string, string[]>> {
  const rows = await prisma.barbershopScheduleException.findMany({
    where: { tenantId, date: { gte: from, lte: to } },
    select: { date: true, times: true },
  });
  return new Map(rows.map((row) => [row.date, cleanScheduleTimes(row.times)]));
}

export async function loadScheduleException(tenantId: string, dateKey: string): Promise<string[] | null> {
  const row = await prisma.barbershopScheduleException.findUnique({
    where: { tenantId_date: { tenantId, date: dateKey } },
    select: { times: true },
  });
  return row ? cleanScheduleTimes(row.times) : null;
}

export async function resolveDayTimes(
  tenantId: string,
  dateKey: string,
  weeklySchedule: Record<number, string[]>,
): Promise<string[]> {
  const exception = await loadScheduleException(tenantId, dateKey);
  return resolveScheduleTimes(weeklySchedule[weekdayOfDateKey(dateKey)] ?? [], exception);
}

export function openDateKeys(params: {
  today: string;
  bookingLimitDate: string | null;
  weeklySchedule: Record<number, string[]>;
  exceptions: Map<string, string[]>;
}): string[] {
  const lastDate = lastBookableDate(params.today, params.bookingLimitDate);
  const open: string[] = [];
  if (lastDate < params.today) return open;
  for (let date = params.today; date <= lastDate; date = addDaysToDateKey(date, 1)) {
    const times = resolveScheduleTimes(
      params.weeklySchedule[weekdayOfDateKey(date)] ?? [],
      params.exceptions.has(date) ? (params.exceptions.get(date) ?? []) : null,
    );
    if (times.length > 0) open.push(date);
  }
  return open;
}

export async function saveScheduleException(tenantId: string, date: string, times: readonly string[]): Promise<void> {
  const cleaned = cleanScheduleTimes(times);
  await prisma.barbershopScheduleException.upsert({
    where: { tenantId_date: { tenantId, date } },
    create: { tenantId, date, times: cleaned },
    update: { times: cleaned },
  });
}

export async function deleteScheduleException(tenantId: string, date: string): Promise<void> {
  await prisma.barbershopScheduleException.deleteMany({ where: { tenantId, date } });
}
