import {
  currentReportingDate,
  isReportingPeriod,
  reportingPeriodDays,
  shiftReportingDate,
} from '../../../lib/reportingDay'

type ReportingPeriodProps = {
  fromDate: string
  toDate: string
  onFromDateChange: (date: string) => void
  onToDateChange: (date: string) => void
}

export default function ReportingPeriod({
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
}: ReportingPeriodProps) {
  const validPeriod = isReportingPeriod(fromDate, toDate)

  function selectDay(offset: number) {
    const date = shiftReportingDate(currentReportingDate(), offset)
    onFromDateChange(date)
    onToDateChange(date)
  }

  function movePeriod(direction: -1 | 1) {
    if (!validPeriod) return

    const offset = reportingPeriodDays(fromDate, toDate) * direction
    onFromDateChange(shiftReportingDate(fromDate, offset))
    onToDateChange(shiftReportingDate(toDate, offset))
  }

  return (
    <fieldset className="reporting-period">
      <legend>Reporting period (JST · 6 AM cutoff)</legend>

      <div className="reporting-period__controls">
        <button type="button" onClick={() => selectDay(0)}>Today</button>
        <button type="button" onClick={() => selectDay(-1)}>Yesterday</button>
        <button type="button" disabled={!validPeriod} onClick={() => movePeriod(-1)}>
          Previous
        </button>
        <button type="button" disabled={!validPeriod} onClick={() => movePeriod(1)}>
          Next
        </button>

        <label>
          From{' '}
          <input
            type="date"
            value={fromDate}
            onChange={(event) => onFromDateChange(event.target.value)}
          />
        </label>

        <label>
          To{' '}
          <input
            type="date"
            value={toDate}
            onChange={(event) => onToDateChange(event.target.value)}
          />
        </label>
      </div>
    </fieldset>
  )
}