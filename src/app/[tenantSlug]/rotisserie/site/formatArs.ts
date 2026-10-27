const formatter = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatArs(priceInCents: number): string {
  return formatter.format(priceInCents / 100);
}
