/** Toggle a NORAD id in the watchlist; returns a new array. */
export function toggleWatchlist(list: number[], noradId: number): number[] {
  return list.includes(noradId) ? list.filter((id) => id !== noradId) : [...list, noradId];
}

/** Keep only valid unique positive integer ids from persisted data. */
export function sanitizeWatchlist(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is number => Number.isInteger(id) && (id as number) > 0))];
}
