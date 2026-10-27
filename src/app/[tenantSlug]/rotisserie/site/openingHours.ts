import type { OpeningRange } from "./siteProfiles";

const ARGENTINA_TIME_ZONE = "America/Argentina/Buenos_Aires";
const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

function argentinaNow(now: Date): { weekday: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ARGENTINA_TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    weekday: WEEKDAY_INDEX[read("weekday")] ?? 0,
    minutes: Number(read("hour")) * 60 + Number(read("minute")),
  };
}

/**
 * Indica si el local está abierto ahora en hora de Argentina. Una franja que
 * cierra pasada la medianoche (por ejemplo 20:00 a 01:00) pertenece al día en
 * que abre.
 */
export function isOpenNow(ranges: readonly OpeningRange[], now = new Date()): boolean {
  const { weekday, minutes } = argentinaNow(now);
  const previousWeekday = (weekday + 6) % 7;

  return ranges.some((range) => {
    const open = toMinutes(range.open);
    const close = toMinutes(range.close);
    const wrapsMidnight = close <= open;

    if (!wrapsMidnight) {
      return range.days.includes(weekday) && minutes >= open && minutes < close;
    }

    if (range.days.includes(weekday) && minutes >= open) {
      return true;
    }

    return range.days.includes(previousWeekday) && minutes < close;
  });
}
