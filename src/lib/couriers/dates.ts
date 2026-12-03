const ATHENS = "Europe/Athens";

export function athensTodayYmd(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ATHENS,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}