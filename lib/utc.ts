const UTC = "UTC";

export function utcStamp(now = new Date(), numericDay = false) {
  const datePart = now.toLocaleDateString("en-AU", {
    timeZone: UTC,
    day: "2-digit",
    month: numericDay ? "2-digit" : "short",
    year: "numeric",
  });
  const timePart = now
    .toLocaleTimeString("en-AU", {
      timeZone: UTC,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .toLowerCase();
  return `${datePart}, ${timePart} UTC`;
}

export function utcDateTime(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date
    .toLocaleString("en-AU", {
      timeZone: UTC,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .toLowerCase()} UTC`;
}

export function utcTime(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.toLocaleTimeString("en-AU", {
    timeZone: UTC,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })} UTC`;
}

export function utcDay(value: string | Date = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: UTC,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function utcDateDDMMYYYY(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getUTCFullYear()}`;
}
