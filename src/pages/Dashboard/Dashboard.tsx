import { useEffect, useState } from 'react'
import WorkspaceLoader from '../../components/WorkspaceLoader'
import {
  currentReportingDate,
  isReportingPeriod,
  reportingDayStart,
  shiftReportingDate,
} from '../../lib/reportingDay'
import { supabase } from '../../lib/supabase'
import MemberTabs from './components/MemberTabs'
import MetricCards, { type MetricAmounts } from './components/MetricsCards'
import ReportingPeriod from './components/ReportingPeriod'
import ConnectionActivityChart from './components/ConnectionActivityChart'
import useLinkedInActivityRevision from '../../lib/useLinkedInActivityRevision'
import './Dashboard.css'

type TeamMember = {
  id: number
  name: string
  supabaseId?: string
}

type DashboardProps = {
  teamMembers: TeamMember[]
  selectedMemberId: number | null
  onSelectMember: (id: number | null) => void
  isAdmin: boolean
  userId: string
}

type CountsResult =
  | { key: string; status: 'ready'; amounts: MetricAmounts }
  | { key: string; status: 'error' }

type DailyReportMetrics = {
  member_id: string
  upload: number | string | null
  balance: number | string | null
  earning: number | string | null
  total_account: number | string | null
}

async function loadSubmittedReportMetrics(
  fromDate: string,
  toDate: string,
  memberId: string | undefined,
): Promise<MetricAmounts> {
  const amounts = { Upload: 0, Balance: 0, Earning: 0, Account: 0 }
  const lastClosedDate = shiftReportingDate(currentReportingDate(), -1)
  const endDate = toDate < lastClosedDate ? toDate : lastClosedDate

  if (fromDate > endDate) return amounts

  const query = supabase
    .from('daily_reports')
    .select('member_id, report_date, upload, balance, earning, total_account')
    .gte('report_date', fromDate)
    .lte('report_date', endDate)
    .order('report_date', { ascending: false })

  if (memberId) query.eq('member_id', memberId)

  const { data, error } = await query
  if (error) throw error

  const membersCounted = new Set<string>()

  for (const report of (data ?? []) as DailyReportMetrics[]) {
    amounts.Upload += Number(report.upload ?? 0)
    amounts.Earning += Number(report.earning ?? 0)

    if (!membersCounted.has(report.member_id)) {
      amounts.Balance += Number(report.balance ?? 0)
      amounts.Account += Number(report.total_account ?? 0)
      membersCounted.add(report.member_id)
    }
  }

  return amounts
}

function countActiveCandidateEvents(
  dateColumn: 'occurred_at' | 'accepted_at',
  start: string,
  endExclusive: string,
  memberId: string | undefined,
) {
  const query = supabase
    .from('linkedin_events')
    .select(
      'id,sender:linkedin_accounts!linkedin_events_sender_account_member_fkey!inner(id)',
      { count: 'exact', head: true },
    )
    .eq('action', 'connect')
    .eq('hide_from_contact_history', false)
    .is('sender.archived_at', null)
    .gte(dateColumn, start)
    .lt(dateColumn, endExclusive)

  if (memberId) query.eq('member_id', memberId)

  return query
}

export default function Dashboard({
  teamMembers,
  selectedMemberId,
  onSelectMember,
  isAdmin,
  userId,
}: DashboardProps) {
  const [fromDate, setFromDate] = useState(currentReportingDate)
  const [toDate, setToDate] = useState(fromDate)
  const [countsResult, setCountsResult] = useState<CountsResult | null>(null)
  const activityRevision = useLinkedInActivityRevision()
  const member = isAdmin
    ? teamMembers.find((item) => item.id === selectedMemberId)
    : teamMembers.find((item) => item.supabaseId === userId)

  const showAllMembers = isAdmin && selectedMemberId === null
  const selectedSupabaseId = isAdmin ? member?.supabaseId : userId
  const canLoadCounts = showAllMembers || Boolean(selectedSupabaseId)
  const validPeriod = isReportingPeriod(fromDate, toDate)

  const requestKey = canLoadCounts && validPeriod
    ? JSON.stringify([selectedSupabaseId ?? null, fromDate, toDate])
    : null

  const currentResult = countsResult?.key === requestKey ? countsResult : null
  const loading = requestKey !== null && currentResult === null

  useEffect(() => {
    if (requestKey === null) return

    const key = requestKey
    let cancelled = false

    async function loadCounts() {
      try {
        const start = reportingDayStart(fromDate)
        const endExclusive = reportingDayStart(shiftReportingDate(toDate, 1))

        const [connects, accepts, reportAmounts] = await Promise.all([
          countActiveCandidateEvents(
            'occurred_at',
            start,
            endExclusive,
            selectedSupabaseId,
          ),
          countActiveCandidateEvents(
            'accepted_at',
            start,
            endExclusive,
            selectedSupabaseId,
          ),
          loadSubmittedReportMetrics(fromDate, toDate, selectedSupabaseId),
        ])

        if (cancelled) return

        if (connects.error || accepts.error) {
          setCountsResult({ key, status: 'error' })
          return
        }

        setCountsResult({
          key,
          status: 'ready',
          amounts: {
            ...reportAmounts,
            Connect: connects.count ?? 0,
            Accept: accepts.count ?? 0,
          },
        })
      } catch {
        if (!cancelled) setCountsResult({ key, status: 'error' })
      }
    }

    void loadCounts()

    return () => {
      cancelled = true
    }
  }, [requestKey, selectedSupabaseId, fromDate, toDate, activityRevision])

  const dashboardAmounts: MetricAmounts =
    currentResult?.status === 'ready' ? currentResult.amounts : {}

  return (
    <section className="dashboard-panel">
      {isAdmin && (
        <MemberTabs
          teamMembers={teamMembers}
          selectedMemberId={selectedMemberId}
          onSelectMember={onSelectMember}
        />
      )}

      <ReportingPeriod
        fromDate={fromDate}
        toDate={toDate}
        onFromDateChange={setFromDate}
        onToDateChange={setToDate}
      />

      {!validPeriod ? (
        <p role="alert">Select a valid reporting period.</p>
      ) : loading ? (
        <WorkspaceLoader label="Loading dashboard metrics" />
      ) : currentResult?.status === 'error' ? (
        <p role="alert">Could not load dashboard metrics.</p>
      ) : (
        <>
          <MetricCards amounts={dashboardAmounts} />

          {canLoadCounts && (
            <ConnectionActivityChart
              start={reportingDayStart(fromDate)}
              endExclusive={reportingDayStart(shiftReportingDate(toDate, 1))}
              memberId={selectedSupabaseId}
              members={teamMembers}
            />
          )}
        </>
      )}
    </section>
  )
}