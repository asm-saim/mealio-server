const TIME_ZONE = "Asia/Dhaka";

/** Today's calendar date in Bangladesh, as YYYY-MM-DD */
export const todayInDhaka = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());

export function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Event dates are stored as UTC midnight of the chosen calendar day
export const isoToDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
export const dateToIso = (date: Date) => date.toISOString().slice(0, 10);

export function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = isoToDate(value);
  return !Number.isNaN(d.getTime()) && dateToIso(d) === value;
}

export const formatDateLabel = (date: Date) =>
  date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });