export function formatDateInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length > 4) return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  if (digits.length > 2) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return digits;
}

export function dateInputToISO(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1) return null;

  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function dateISOToInput(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match || dateInputToISO(`${match[3]}/${match[2]}/${match[1]}`) !== value) return "";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export type TimeParts = { hour: string; minute: string; period: "AM" | "PM" };

export function timeFrom24Hour(value: string): TimeParts | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return null;
  const hour24 = Number(match[1]);
  return {
    hour: String(hour24 % 12 || 12),
    minute: match[2] ?? "",
    period: hour24 >= 12 ? "PM" : "AM",
  };
}

export function timeTo24Hour(hour: string, minute: string, period: string): string | null {
  if (!/^(?:[1-9]|1[0-2])$/.test(hour) || !/^(?:[0-5]\d)$/.test(minute) || !/^(?:AM|PM)$/.test(period)) {
    return null;
  }
  const hour24 = (Number(hour) % 12) + (period === "PM" ? 12 : 0);
  return `${String(hour24).padStart(2, "0")}:${minute}`;
}

export function formatTimeForDisplay(value: string): string {
  const time = timeFrom24Hour(value);
  return time ? `${time.hour}:${time.minute} ${time.period}` : value;
}
