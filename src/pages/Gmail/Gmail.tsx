import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import WorkspaceLoader from '../../components/WorkspaceLoader'
import TablePagination from '../../components/TablePagination'
import {
  currentReportingDate,
  isReportingDate,
  reportingDayStart,
  shiftReportingDate,
} from '../../lib/reportingDay'
import useLinkedInActivityRevision from '../../lib/useLinkedInActivityRevision'
import './Gmail.css'

type GmailProps = {
  memberId: string | null | undefined
  memberNamesById: Record<string, string>
}

type GmailRow = {
  id: string
  member_id: string
  sender_email: string
  candidate_email: string
  status: string
  sent_at: string
}

type StatusFilter = '' | 'pending' | 'Replied' | 'Failed'

const sentTime = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Tokyo',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

const statuses: StatusFilter[] = ['pending', 'Replied', 'Failed']

export default function Gmail({ memberId, memberNamesById }: GmailProps) {
  if (memberId === undefined) {
    return (
      <section className="gmail-page">
        <p>This member has not been linked to a workspace login yet.</p>
      </section>
    )
  }

  return (
    <GmailList
      key={memberId ?? 'all'}
      memberId={memberId}
      memberNamesById={memberNamesById}
    />
  )
}

function GmailList({
  memberId,
  memberNamesById,
}: {
  memberId: string | null
  memberNamesById: Record<string, string>
}) {
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [rows, setRows] = useState<GmailRow[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmId, setConfirmId] = useState('')
  const [removingId, setRemovingId] = useState('')
  const [selectedDate, setSelectedDate] = useState(currentReportingDate)
  const [status, setStatus] = useState<StatusFilter>('')
  const activityRevision = useLinkedInActivityRevision()
  const showMember = memberId === null

  useEffect(() => {
    let cancelled = false

    async function loadMessages() {
      try {
        const query = supabase
          .from('gmail_messages')
          .select('id, member_id, sender_email, candidate_email, status, sent_at', { count: 'exact' })
          .gte('sent_at', reportingDayStart(selectedDate))
          .lt('sent_at', reportingDayStart(shiftReportingDate(selectedDate, 1)))
          .order('sent_at', { ascending: false })
          .order('id', { ascending: false })
          .range(page * pageSize, (page + 1) * pageSize - 1)

        if (memberId !== null) query.eq('member_id', memberId)
        if (status) query.eq('status', status)

        const { data, count, error: queryError } = await query
        if (queryError) throw queryError
        if (cancelled) return

        const nextTotal = count ?? 0
        const lastPage = Math.max(0, Math.ceil(nextTotal / pageSize) - 1)
        setTotal(nextTotal)

        if (page > lastPage) {
          setPage(lastPage)
          return
        }

        setRows((data ?? []) as GmailRow[])
        setError('')
        setLoading(false)
      } catch (loadError) {
        if (cancelled) return
        console.error('Could not load Gmail messages:', loadError)
        setError('Could not load Gmail messages.')
        setLoading(false)
      }
    }

    const timer = window.setTimeout(() => void loadMessages(), 200)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [memberId, page, pageSize, selectedDate, status, activityRevision])

  function selectDate(date: string) {
    if (!isReportingDate(date) || date === selectedDate) return
    setError('')
    setNotice('')
    setConfirmId('')
    setLoading(true)
    setPage(0)
    setSelectedDate(date)
  }

  async function removeRow(row: GmailRow) {
    setRemovingId(row.id)
    setError('')
    try {
      const { data, error: deleteError } = await supabase
        .from('gmail_messages')
        .delete()
        .eq('id', row.id)
        .select('id')
      if (deleteError) throw deleteError
      if (!data?.length) throw new Error('Could not remove this Gmail message.')

      setRows((current) => current.filter((item) => item.id !== row.id))
      setTotal((current) => Math.max(0, current - 1))
      setConfirmId('')
      setNotice('Removed from the report.')
    } catch (removeError) {
      console.error('Could not remove Gmail message:', removeError)
      setError('Could not remove this Gmail message.')
    } finally {
      setRemovingId('')
    }
  }

  function selectStatus(nextStatus: StatusFilter) {
    if (nextStatus === status) return
    setError('')
    setLoading(true)
    setPage(0)
    setStatus(nextStatus)
  }

  function changePage(nextPage: number) {
    if (nextPage === page) return
    setLoading(true)
    setPage(nextPage)
  }

  function changePageSize(nextSize: number) {
    if (nextSize === pageSize) return
    setLoading(true)
    setPage(0)
    setPageSize(nextSize)
  }

  return (
    <section className="gmail-page" aria-label="Gmail messages">
      <div className="gmail-date-row">
        <p className="gmail-total" role="status" aria-atomic="true">
          {status ? 'Matching messages' : 'Gmail messages'}{' '}
          <strong>{loading || error ? '—' : total.toLocaleString()}</strong>
        </p>

        <fieldset className="reporting-period" aria-label="Gmail date (JST · 6 AM cutoff)">
          <div className="reporting-period__controls">
            <button type="button" onClick={() => selectDate(currentReportingDate())}>
              Today
            </button>
            <button
              type="button"
              onClick={() => selectDate(shiftReportingDate(currentReportingDate(), -1))}
            >
              Yesterday
            </button>
            <button type="button" onClick={() => selectDate(shiftReportingDate(selectedDate, -1))}>
              Previous
            </button>
            <button type="button" onClick={() => selectDate(shiftReportingDate(selectedDate, 1))}>
              Next
            </button>
            <label>
              Status
              <select
                value={status}
                onChange={(event) => selectStatus(event.target.value as StatusFilter)}
              >
                <option value="">All</option>
                {statuses.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              Date
              <input
                type="date"
                value={selectedDate}
                onChange={(event) => selectDate(event.target.value)}
              />
            </label>
          </div>
        </fieldset>
      </div>

      {error && <p role="alert">{error}</p>}
      {notice && <p className="gmail-notice">{notice}</p>}

      <div className="gmail-table-wrap" role="region" aria-label="Gmail messages" tabIndex={0}>
        {loading && rows.length === 0 ? (
          <WorkspaceLoader label="Loading Gmail messages" />
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">#</th>
                {showMember && <th scope="col">Member</th>}
                <th scope="col">User Gmail</th>
                <th scope="col">Candidate Gmail</th>
                <th scope="col">Status</th>
                <th scope="col">Sent</th>
                <th scope="col">
                  <span className="gmail-sr">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td className="gmail-empty" colSpan={showMember ? 7 : 6}>
                    No Gmail messages for this reporting day.
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => (
                  <tr key={row.id}>
                    <td className="gmail-row-number">{page * pageSize + index + 1}</td>
                    {showMember && <td>{memberNamesById[row.member_id] || '—'}</td>}
                    <td>{row.sender_email}</td>
                    <td>{row.candidate_email}</td>
                    <td>
                      <span className="gmail-status" data-status={row.status}>
                        {row.status}
                      </span>
                    </td>
                    <td>{sentTime.format(new Date(row.sent_at))}</td>
                    <td className="gmail-remove">
                      {confirmId === row.id ? (
                        <>
                          <button
                            type="button"
                            disabled={removingId === row.id}
                            onClick={() => void removeRow(row)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            disabled={removingId === row.id}
                            onClick={() => setConfirmId('')}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Remove ${row.candidate_email}`}
                          onClick={() => setConfirmId(row.id)}
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      <TablePagination
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={changePage}
        onPageSizeChange={changePageSize}
        label="Gmail message pages"
        disabled={loading}
      />
    </section>
  )
}
