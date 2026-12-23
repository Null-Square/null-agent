/** A day as the person writes it, "17 March 2026" or "March 17, 2026". */
export const formatDay = (date: string | number | Date): string =>
  new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

/** When something was said: the time, and the day in front of it when that is not today. */
export const formatMoment = (date: string | number | Date, now = new Date()): string => {
  const moment = new Date(date);
  const time = moment.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
  if (moment.toDateString() === now.toDateString()) return time;
  const day = moment.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    ...(moment.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
  return `${day}, ${time}`;
};
