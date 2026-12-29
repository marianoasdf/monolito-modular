/** Clases compartidas del sitio de MG Barber. */
export const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mg-piso";

export const STEP_TITLE = "mb-3 text-xl font-semibold";

export const OPTION_BASE =
  "grid min-h-[72px] w-full cursor-pointer items-center gap-x-3 rounded-2xl bg-white p-4 text-left";

export function optionClass(checked: boolean): string {
  return `${OPTION_BASE} ${checked ? "border-2 border-mg-piso p-[15px]" : "border border-mg-linea"} ${FOCUS_RING}`;
}

export const FIELD_CLASS = `h-[52px] w-full rounded-xl border border-mg-linea bg-white px-3.5 text-base placeholder:text-mg-cromo ${FOCUS_RING}`;
