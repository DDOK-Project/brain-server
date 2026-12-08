const millisecondsPerDay = 24 * 60 * 60 * 1000
const reportingOffsetMs = (9 - 6) * 60 * 60 * 1000

export function currentReportingDate(now = new Date()): string {
  return new Date(now.getTime() + reportingOffsetMs).toISOString().slice(0, 10)
}

export function isReportingDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false

  const parsed = new Date(`${date}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
}

export function isReportingPeriod(fromDate: string, toDate: string): boolean {
  return isReportingDate(fromDate) && isReportingDate(toDate) && fromDate <= toDate
}

export function shiftReportingDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function reportingPeriodDays(fromDate: string, toDate: string): number {
  const start = Date.parse(`${fromDate}T00:00:00Z`)
  const end = Date.parse(`${toDate}T00:00:00Z`)
  return (end - start) / millisecondsPerDay + 1
}

export function reportingDayStart(date: string): string {
  return new Date(`${date}T06:00:00+09:00`).toISOString()
}