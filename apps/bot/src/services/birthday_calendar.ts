// Use local calendar dates, the same convention as the upcoming-birthdays query.
export function isValidBirthday(day: number, month: number, year?: number, today = new Date()): boolean {
  if (!Number.isInteger(day) || !Number.isInteger(month) || month < 1 || month > 12 || day < 1) return false
  if (year !== undefined && (!Number.isInteger(year) || year < 1900 || year > today.getFullYear())) return false
  // A private birth year may be omitted; February 29 is still a valid birthday.
  if (day > new Date(year ?? 2000, month, 0).getDate()) return false
  return year === undefined || year !== today.getFullYear() ||
    month < today.getMonth() + 1 || (month === today.getMonth() + 1 && day <= today.getDate())
}

export function calculateAge(day: number, month: number, year: number | null, today = new Date()): number | null {
  if (year === null) return null
  const beforeBirthday = today.getMonth() + 1 < month ||
    (today.getMonth() + 1 === month && today.getDate() < day)
  return today.getFullYear() - year - Number(beforeBirthday)
}
