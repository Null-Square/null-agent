/** A day as the person writes it, "17 March 2026" or "March 17, 2026". */
export const formatDay = (date: string | number | Date): string =>
  new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
