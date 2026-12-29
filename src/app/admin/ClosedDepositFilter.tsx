"use client";

import { useRouter, useSearchParams } from "next/navigation";

const MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export function ClosedDepositFilter({
  basePath,
  years,
  monthsByYear,
  selectedYear,
  selectedMonth,
  filterActive,
  yearParam = "historialAnio",
  monthParam = "historialMes",
}: {
  basePath: string;
  years: number[];
  monthsByYear: Record<string, number[]>;
  selectedYear: number;
  selectedMonth: number | null;
  filterActive: boolean;
  yearParam?: string;
  monthParam?: string;
}): React.JSX.Element | null {
  const router = useRouter();
  const searchParams = useSearchParams();
  if (years.length === 0) return null;

  const months = monthsByYear[String(selectedYear)] ?? [];
  const latestMonth = months[months.length - 1] ?? null;
  const monthValue = selectedMonth ?? latestMonth;

  function go(year: number | null, month: number | null): void {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("saved");
    params.delete("error");
    params.delete("notice");
    if (year === null || month === null) {
      params.delete(yearParam);
      params.delete(monthParam);
    } else {
      params.set(yearParam, String(year));
      params.set(monthParam, String(month));
    }
    const query = params.toString();
    router.push(query ? `${basePath}?${query}` : basePath, { scroll: false });
  }

  return (
    <div className="admin-history-filter">
      <button
        aria-expanded={filterActive}
        aria-label={filterActive ? "Cerrar filtro de mes" : "Filtrar por mes"}
        className="admin-history-filter-toggle"
        type="button"
        onClick={() => {
          if (filterActive) {
            go(null, null);
            return;
          }
          if (latestMonth !== null) go(selectedYear, latestMonth);
        }}
      >
        <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 16 16" width="14">
          <rect height="11" rx="1.5" stroke="currentColor" strokeWidth="1.2" width="12" x="2" y="3" />
          <path d="M2 6.5h12M5.5 2v2.5M10.5 2v2.5" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </button>
      {filterActive ? (
        <>
          <select
            aria-label="Año"
            className="admin-history-filter-select"
            value={selectedYear}
            onChange={(event) => {
              const year = Number(event.target.value);
              const yearMonths = monthsByYear[String(year)] ?? [];
              const nextMonth = yearMonths[yearMonths.length - 1] ?? null;
              go(year, nextMonth);
            }}
          >
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
          <select
            aria-label="Mes"
            className="admin-history-filter-select"
            value={monthValue ?? ""}
            onChange={(event) => {
              go(selectedYear, Number(event.target.value));
            }}
          >
            {months.map((month) => (
              <option key={month} value={month}>
                {MONTHS[month - 1]}
              </option>
            ))}
          </select>
        </>
      ) : null}
    </div>
  );
}
