export function formatPrice(priceInArs: number): string {
  return `$${Math.round(priceInArs).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} h`;
  return `${hours} h ${mins}`;
}
