export function parseDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const result = new Date(year!, month! - 1, day!);
  if (result.getFullYear() !== year || result.getMonth() !== month! - 1 || result.getDate() !== day) return null;
  return result;
}

export function formatDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getAdultDateLimit(today = new Date()): Date {
  const year = today.getFullYear() - 18;
  const month = today.getMonth();
  const day = today.getDate();
  const cutoff = new Date(year, month, day);
  if (cutoff.getMonth() !== month) return new Date(year, month + 1, 0);
  return cutoff;
}

export function dateOfBirthLabel(value: string, locale?: string): string {
  const date = parseDateOnly(value);
  return date ? date.toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" }) : "";
}
