const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;

/** How long something took, or has taken until now. Nothing if it has not started. */
export const formatDuration = (
  startedAt: string | null | undefined,
  completedAt?: string | null,
): string | null => {
  if (!startedAt) return null;
  const end = completedAt ? Date.parse(completedAt) : Date.now();
  const minutes = Math.floor(Math.max(0, end - Date.parse(startedAt)) / 60_000);
  if (minutes < 1) return 'less than a minute';
  if (minutes < 60) return plural(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  return minutes % 60 === 0 ? plural(hours, 'hour') : `${hours} h ${minutes % 60} min`;
};
