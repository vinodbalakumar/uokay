/** Client-side UX check only. The API must enforce adult eligibility too. */
export function isAdult(dateOfBirth: string, today = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return false;
  const [year, month, day] = dateOfBirth.split("-").map(Number);
  const dob = new Date(year!, month! - 1, day!);
  if (dob.getFullYear() !== year || dob.getMonth() !== month! - 1 || dob.getDate() !== day) return false;
  const cutoffYear = today.getFullYear() - 18;
  const cutoffMonth = today.getMonth();
  const cutoff = new Date(cutoffYear, cutoffMonth, today.getDate());
  if (cutoff.getMonth() !== cutoffMonth) cutoff.setDate(0);
  return dob.getTime() <= cutoff.getTime();
}
