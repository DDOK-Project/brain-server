import { useEffect, useRef, useState, type FormEvent } from 'react'
import WorkspaceLoader from '../../components/WorkspaceLoader'
import {
  currentReportingDate,
  isReportingDate,
  isReportingPeriod,
} from '../../lib/reportingDay'
import { supabase } from '../../lib/supabase'
import ReportingPeriod from '../Dashboard/components/ReportingPeriod'
import useLinkedInActivityRevision from '../../lib/useLinkedInActivityRevision'
import './DailyReport.css'
import './DailyReportSummary.css'

const metrics = [
  { key: 'linkedin_connect', label: 'LinkedIn Connect', shortLabel: 'LI Connect', weight: 1 },
  { key: 'email_connect', label: 'Email Connect', weight: 1 },
  { key: 'linkedin_accept', label: 'LinkedIn Accept', shortLabel: 'LI Accept', weight: 0.5 },
  { key: 'email_reply', label: 'Email Reply', weight: 0.5 },
  { key: 'calls', label: 'Call', weight: 0.5 },
  { key: 'success', label: 'Success', weight: 0.5 },
  { key: 'upload', label: 'Upload', weight: 1 },
  { key: 'balance', label: 'Balance', weight: 1.5, decimal: true, signed: true },
  { key: 'earning', label: 'Earning', weight: 2, decimal: true, signed: true },
  { key: 'total_account', label: 'Total Account', shortLabel: 'Total Accts', weight: 1 },
  { key: 'active_account', label: 'Active Account', shortLabel: 'Active Accts', weight: 1 },
  { key: 'lost_account', label: 'Lost Account', shortLabel: 'Lost Accts', weight: -1 },
  { key: 'working_hours', label: 'Working Time', shortLabel: 'Work Time', weight: 0.5, decimal: true },
] as const

type MetricKey = (typeof metrics)[number]['key']
type MetricValues = Record<MetricKey, number | null>

type LinkedInCounts = {
  member_id: string
  member_name: string
  linkedin_connect: number
  linkedin_accept: number
}

type GmailCounts = {
  member_id: string
  member_name: string
  email_connect: number
  email_reply: number
}

function isLinkedInMetric(key: MetricKey) {
  return key === 'linkedin_connect' || key === 'linkedin_accept'
}

function isEmailMetric(key: MetricKey) {
  return key === 'email_connect' || key === 'email_reply'
}

type Report = MetricValues & {
  member_id: string
  report_date: string
}

type ReportTotal = {
  memberId: string
  values: Partial<MetricValues>
  singleReport: Report | null
}

function sumReportsByMember(reports: Report[]): ReportTotal[] {
  const totals = new Map<string, ReportTotal>()

  for (const report of reports) {
    let total = totals.get(report.member_id)

    if (!total) {
      total = {
        memberId: report.member_id,
        values: {},
        singleReport: report,
      }
      totals.set(report.member_id, total)
    } else {
      total.singleReport = null
    }

    for (const { key } of metrics) {
      const value = report[key]
      if (value != null) {
        total.values[key] = (total.values[key] ?? 0) + value
      }
    }
  }

  return Array.from(totals.values())
}

type DailyReportProps = {
  memberId: string | null | undefined
  canSubmit: boolean
  memberNamesById: Record<string, string>
}

type Notice = {
  kind: 'success' | 'error'
  text: string
}

const reportColumns =
  'member_id, report_date, linkedin_connect, email_connect, linkedin_accept, email_reply, calls, success, upload, balance, earning, total_account, active_account, lost_account, working_hours'

const formatNumber = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
})

export default function DailyReport({
  memberId,
  canSubmit,
  memberNamesById,
}: DailyReportProps) {
  if (memberId === undefined) {
    return <p>This member has no linked workspace login.</p>
  }

  return (
    <ReportView
      key={memberId ?? 'all'}
      memberId={memberId}
      canSubmit={canSubmit && memberId !== null}
      memberNamesById={memberNamesById}
    />
  )
}

function ReportView({
  memberId,
  canSubmit,
  memberNamesById,
}: {
  memberId: string | null
  canSubmit: boolean
  memberNamesById: Record<string, string>
}) {
  const [fromDate, setFromDate] = useState(currentReportingDate)
  const [toDate, setToDate] = useState(fromDate)
  const [result, setResult] = useState<{
    key: string
    reports: Report[]
    activity?: LinkedInCounts[]
    gmail?: GmailCounts[]
    gmailReady?: boolean
    error: string
  } | null>(null)
  const [revision, setRevision] = useState(0)
  const [editing, setEditing] = useState<Report | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [formDate, setFormDate] = useState<string | null>(null)
  const saveInProgress = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const activityRevision = useLinkedInActivityRevision()

  const today = currentReportingDate()
  const showUser = true
  const validPeriod = isReportingPeriod(fromDate, toDate)
  const requestKey = `${fromDate}/${toDate}/${revision}`
  const currentResult = result?.key === requestKey ? result : null
  const reportTotals = sumReportsByMember(currentResult?.reports ?? [])
  const activityByMember = new Map(
    (currentResult?.activity ?? []).map((counts) => [counts.member_id, counts]),
  )
  const gmailByMember = new Map(
    (currentResult?.gmail ?? []).map((counts) => [counts.member_id, counts]),
  )
  const membersWithReports = new Set(reportTotals.map((row) => row.memberId))
  for (const counts of activityByMember.values()) {
    if (Number(counts.linkedin_connect) > 0 && !membersWithReports.has(counts.member_id)) {
      reportTotals.push({ memberId: counts.member_id, values: {}, singleReport: null })
      membersWithReports.add(counts.member_id)
    }
  }
  if (currentResult?.gmailReady) {
    for (const counts of gmailByMember.values()) {
      const hasEmailActivity = Number(counts.email_connect) > 0 || Number(counts.email_reply) > 0
      if (hasEmailActivity && !membersWithReports.has(counts.member_id)) {
        reportTotals.push({ memberId: counts.member_id, values: {}, singleReport: null })
        membersWithReports.add(counts.member_id)
      }
    }
  }

  for (const row of reportTotals) {
    const counts = activityByMember.get(row.memberId)
    const gmail = gmailByMember.get(row.memberId)
    row.values.linkedin_connect = Number(counts?.linkedin_connect ?? 0)
    row.values.linkedin_accept = Number(counts?.linkedin_accept ?? 0)
    if (currentResult?.gmailReady) {
      row.values.email_connect = Number(gmail?.email_connect ?? 0)
      row.values.email_reply = Number(gmail?.email_reply ?? 0)
    }
  }

  const periodTotals: Partial<MetricValues> = {}
  for (const { values } of reportTotals) {
    for (const { key } of metrics) {
      const value = values[key]
      if (value != null) periodTotals[key] = (periodTotals[key] ?? 0) + value
    }
  }
  const showActions = canSubmit && fromDate === toDate

  function automaticMetricValue(key: MetricKey) {
    if (formCounts?.date !== selectedReportDate) return 'Loading…'
    if (isLinkedInMetric(key)) {
      return formCounts.error
        ? 'Unavailable'
        : formatNumber.format(Number(formCounts.counts?.[key as 'linkedin_connect' | 'linkedin_accept'] ?? 0))
    }
    return formCounts.gmailError
      ? 'Unavailable'
      : formatNumber.format(Number(formCounts.gmail?.[key as 'email_connect' | 'email_reply'] ?? 0))
  }

  useEffect(() => {
    if (!validPeriod) return

    let cancelled = false

    async function loadReports() {
      try {
        const batchSize = 200
        const reports: Report[] = []

        for (let offset = 0; !cancelled; offset += batchSize) {
          const query = supabase
            .from('daily_reports')
            .select(reportColumns)
            .gte('report_date', fromDate)
            .lte('report_date', toDate)
            .order('report_date', { ascending: false })
            .order('member_id', { ascending: true })
            .range(offset, offset + batchSize - 1)

          const { data, error } = await query
          if (cancelled) return
          if (error) throw error

          const batch = data ?? []
          reports.push(...batch)

            if (batch.length < batchSize) {
            const { data: activity, error: activityError } = await supabase.rpc(
              'daily_report_linkedin_counts',
              { first_day: fromDate, last_day: toDate },
            )
            if (cancelled) return
            if (activityError) throw activityError

            const { data: gmail, error: gmailError } = await supabase.rpc(
              'daily_report_gmail_counts',
              { first_day: fromDate, last_day: toDate },
            )
            if (cancelled) return
            if (gmailError) console.error('Gmail report counts failed:', gmailError)

            setResult({
              key: requestKey,
              reports,
              activity: activity ?? [],
              gmail: gmailError ? [] : gmail ?? [],
              gmailReady: !gmailError,
              error: '',
            })
            return
          }
        }
      } catch {
        if (!cancelled) {
          setResult({
            key: requestKey,
            reports: [],
            error: 'Could not load daily reports.',
          })
        }
      }
    }

    void loadReports()

    return () => {
      cancelled = true
    }
  }, [memberId, fromDate, toDate, validPeriod, requestKey, activityRevision])

  const selectedReportDate = editing?.report_date ?? formDate ?? today
  const [formCounts, setFormCounts] = useState<{
    date: string
    counts: LinkedInCounts | null
    gmail: GmailCounts | null
    error: boolean
    gmailError: boolean
  } | null>(null)

  useEffect(() => {
    if (!canSubmit || !memberId || !isReportingDate(selectedReportDate)) return
    let cancelled = false

    async function loadFormCounts() {
      try {
        const { data, error } = await supabase.rpc('daily_report_linkedin_counts', {
          first_day: selectedReportDate,
          last_day: selectedReportDate,
          only_member: memberId,
        })
        if (error) throw error

        const { data: gmail, error: gmailError } = await supabase.rpc('daily_report_gmail_counts', {
          first_day: selectedReportDate,
          last_day: selectedReportDate,
          only_member: memberId,
        })
        if (gmailError) console.error('Gmail report counts failed:', gmailError)

        if (!cancelled) setFormCounts({
          date: selectedReportDate,
          counts: data?.[0] ?? null,
          gmail: gmailError ? null : gmail?.[0] ?? null,
          error: false,
          gmailError: Boolean(gmailError),
        })
      } catch {
        if (!cancelled) {
          setFormCounts({
            date: selectedReportDate,
            counts: null,
            gmail: null,
            error: true,
            gmailError: true,
          })
        }
      }
    }

    void loadFormCounts()
    return () => { cancelled = true }
  }, [canSubmit, memberId, selectedReportDate, revision])

  async function saveReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit || memberId === null || saveInProgress.current) return

    const form = event.currentTarget
    const fields = new FormData(form)
    const reportDate = editing?.report_date ?? String(fields.get('report_date') ?? '')

    if (!isReportingDate(reportDate) || (!editing && reportDate > currentReportingDate())) {
      setNotice({
        kind: 'error',
        text: 'Choose the current reporting date or an earlier date.',
      })
      return
    }

    const values: Partial<MetricValues> = {}

    for (const metric of metrics) {
      if (isLinkedInMetric(metric.key)) continue
      if (isEmailMetric(metric.key) && formCounts?.gmailError !== true) continue
      const text = String(fields.get(metric.key) ?? '').trim()
      values[metric.key] = text === '' ? null : Number(text)
    }

    if (
      values.active_account != null &&
      values.total_account != null &&
      values.active_account > values.total_account
    ) {
      setNotice({
        kind: 'error',
        text: 'Active Account must be less than or equal to Total Account.',
      })
      return
    }

    setNotice(null)
    saveInProgress.current = true
    setSaving(true)

    try {
      const { error } = editing
        ? await supabase
            .from('daily_reports')
            .update(values)
            .eq('member_id', memberId)
            .eq('report_date', reportDate)
            .select('member_id')
            .single()
        : await supabase
            .from('daily_reports')
            .insert({ ...values, report_date: reportDate, update_text: '' })
            .select('member_id')
            .single()

      if (error?.code === '23505' && !editing) {
        setFromDate(reportDate)
        setToDate(reportDate)
        setRevision((current) => current + 1)
        setNotice({
          kind: 'error',
          text: 'You already submitted a report for this date. Use the pencil button to edit it.',
        })
        return
      }

      if (error) throw error

      form.reset()
      setFormDate(null)
      setEditing(null)
      setRevision((current) => current + 1)

      if (!validPeriod || reportDate < fromDate || reportDate > toDate) {
        setFromDate(reportDate)
        setToDate(reportDate)
      }

      setNotice({
        kind: 'success',
        text: editing ? 'Report updated.' : 'Report submitted.',
      })
    } catch (error) {
      console.error('Daily report save failed:', error)
      setNotice({ kind: 'error', text: 'Could not save the report. Try again.' })
    } finally {
      saveInProgress.current = false
      setSaving(false)
    }
  }

  return (
    <section className="daily-report" aria-label="Daily reports">
      <ReportingPeriod
        fromDate={fromDate}
        toDate={toDate}
        onFromDateChange={setFromDate}
        onToDateChange={setToDate}
      />

      {canSubmit && (
        <form
          key={editing?.report_date ?? 'new'}
          ref={formRef}
          className="daily-report__form"
          onSubmit={saveReport}
        >
          <fieldset disabled={saving}>
            <legend>
              {editing ? `Edit report · ${editing.report_date}` : 'Submit work results'}
            </legend>

            <div className="daily-report__fields">
              {!editing && (
                <label>
                  Report Date (JST)
                  <input
                    type="date"
                    name="report_date"
                    value={formDate ?? today}
                    max={today}
                    onChange={(event) => setFormDate(event.target.value)}
                    onFocus={() => setFormDate((date) => date ?? currentReportingDate())}
                    required
                  />
                </label>
              )}

              {metrics.map((metric) => (
                <label key={metric.key}>
                  {metric.key === 'working_hours' ? 'Working Time (hours)' : metric.label}
                  {isLinkedInMetric(metric.key) || (isEmailMetric(metric.key) && formCounts?.gmailError !== true) ? (
                    <input
                      type="text"
                      readOnly
                      value={automaticMetricValue(metric.key)}
                    />
                  ) : (
                    <input
                      type="number"
                      name={metric.key}
                      min={'signed' in metric ? undefined : 0}
                      step={'decimal' in metric ? '0.01' : '1'}
                      defaultValue={editing?.[metric.key] ?? ''}
                    />
                  )}
                </label>
              ))}
            </div>

            <div className="daily-report__actions">
              <button type="submit">
                {saving ? 'Saving…' : editing ? 'Save changes' : 'Submit report'}
              </button>

              {editing && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null)
                    setNotice(null)
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}

      {notice && (
        <p
          className="daily-report__message"
          role={notice.kind === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      )}

      {!validPeriod ? (
        <p className="daily-report__message" role="alert">
          Select a valid reporting period.
        </p>
      ) : currentResult === null ? (
        <WorkspaceLoader label="Loading daily reports" />
      ) : currentResult.error ? (
        <p className="daily-report__message" role="alert">
          {currentResult.error}
        </p>
      ) : reportTotals.length === 0 ? (
        <p className="daily-report__message">No reports submitted for this period.</p>
      ) : (
        <>
          <dl className="daily-report-summary" aria-label="Reporting period summary">
            {metrics.map((metric) => {
              const isWorkTime = metric.key === 'working_hours'
              const total = periodTotals[metric.key]
              const value = isWorkTime ? (total ?? 0) / 7 : total
              const label = isWorkTime
                ? 'Avg. Work Time'
                : 'shortLabel' in metric ? metric.shortLabel : metric.label

              return (
                <div key={metric.key} className="daily-report-summary__card">
                  <dt>{label}</dt>
                  <dd>
                    {value == null ? '—' : formatNumber.format(value)}
                    {isWorkTime && <span className="daily-report__unit"> h</span>}
                  </dd>
                </div>
              )
            })}
          </dl>
          <div
            className="daily-report__table-wrap"
            role="region"
            aria-label="Submitted daily reports"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  {showUser && <th scope="col">User Name</th>}

                  {metrics.map((metric) => (
                    <th
                      key={metric.key}
                      scope="col"
                      className="daily-report__number"
                      aria-label={`${metric.label}, weight ${metric.weight}`}
                    >
                      <span className="daily-report__metric-heading">
                        <span title={metric.label}>
                          {'shortLabel' in metric ? metric.shortLabel : metric.label}
                        </span>
                        <span
                          className="daily-report__weight"
                          data-negative={metric.weight < 0}
                        >
                          ×{metric.weight < 0 ? `−${Math.abs(metric.weight)}` : metric.weight}
                        </span>
                      </span>
                    </th>
                  ))}

                  {showActions && <th scope="col">Actions</th>}
                </tr>
              </thead>

              <tbody>
                {reportTotals.map(({ memberId: ownerId, values, singleReport }) => (
                  <tr key={ownerId}>
                      {showUser && (
                      <th scope="row" className="daily-report__user">
                          {memberNamesById[ownerId]
                            ?? activityByMember.get(ownerId)?.member_name
                            ?? gmailByMember.get(ownerId)?.member_name
                            ?? 'Unknown'}
                      </th>
                      )}

                      {metrics.map(({ key }) => {
                      const value = values[key]

                      return (
                        <td
                          key={key}
                          className="daily-report__number"
                          data-empty={value == null}
                        >
                          {value == null ? (
                            '—'
                          ) : (
                            <>
                              {formatNumber.format(value)}
                              {key === 'working_hours' && (
                                <span className="daily-report__unit"> h</span>
                              )}
                            </>
                          )}
                        </td>
                      )
                    })}

                    {showActions && (
                      <td>
                        {singleReport && ownerId === memberId && (
                        <button
                          type="button"
                          className="daily-report__edit-button"
                          disabled={saving}
                          aria-label={`Edit report for ${singleReport.report_date}`}
                          title={`Edit report for ${singleReport.report_date}`}
                          onClick={() => {
                          setNotice(null)
                          setEditing(singleReport)
                          formRef.current?.scrollIntoView({ block: 'nearest' })
                          }}
                        >
                          <svg
                            aria-hidden="true"
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.75"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z" />
                          </svg>
                        </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}