import { Fragment, useEffect, useState } from 'react'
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
import './Candidate.css'
import './CandidatePin.css'

type CandidateProps = {
  memberId: string | null | undefined
  memberNamesById: Record<string, string>
}

type CandidateRow = {
  id: string
  member_id: string
  profile_url: string
  candidate_name: string | null
  candidate_avatar_url: string | null
  candidate_connection_count: string | null
  candidate_headline: string | null
  candidate_location: string | null
  status: string | null
  status_at_archive: string | null
  sender: { display_name: string; avatar_url: string | null } | null
}

type TimelineEntry = {
  id: number
  stage: string
  recorded_at: string
}

type CandidateTab = 'active' | 'reconnection' | 'pinned'

type CandidatePin = {
  profile_key: string
  candidate_name: string | null
  sender_name: string | null
  last_request_at: string | null
  status: string | null
  member_id?: string | null
  candidate_avatar_url?: string | null
  sender_avatar_url?: string | null
  candidate_connection_count?: string | null
  candidate_headline?: string | null
  candidate_location?: string | null
}

function profileKey(url: string) {
  return /^https:\/\/(?:www\.)?linkedin\.com\/in\/([a-z0-9_%.-]+)\/?(?:[?#].*)?$/i
    .exec(url)?.[1].toLowerCase()
}
type DateBasis = 'sent' | 'accepted'

const statusLabels: Record<string, string> = {
  pending: 'Pending',
  accept: 'Accepted',
  accepted: 'Accepted',
  chat: 'Chat',
  failed: 'Failed',
  not_interested: 'Not interested',
}

const timelineLabels: Record<string, string> = {
  ...statusLabels,
  connect_sent: 'Connect request sent',
  chat: 'Chat started',
}

const timelineDate = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
})

const emptyFilters = {
  user: '',
  account: '',
  name: '',
  profile: '',
  connections: '',
  headline: '',
  location: '',
  status: '',
}

type Filters = typeof emptyFilters
type TextFilter = Exclude<keyof Filters, 'user' | 'status'>

const filterFields: { key: TextFilter; label: string }[] = [
  { key: 'account', label: 'Account name' },
  { key: 'name', label: 'Candidate name' },
  { key: 'profile', label: 'Profile URL' },
  { key: 'connections', label: 'Connections' },
  { key: 'headline', label: 'Headline' },
  { key: 'location', label: 'Location' },
]

function containsPattern(value: string) {
  return `%${value.trim().replace(/[\\%_]/g, '\\$&')}%`
}

export default function Candidate({
  memberId,
  memberNamesById,
}: CandidateProps) {
  if (memberId === undefined) {
    return (
      <section className="candidate-page">
        <p>This member hasn’t been linked to a workspace login yet.</p>
      </section>
    )
  }

  return (
    <CandidateList
      key={memberId ?? 'all'}
      memberId={memberId}
      memberNamesById={memberNamesById}
    />
  )
}

function CandidateList({
  memberId,
  memberNamesById,
}: {
  memberId: string | null
  memberNamesById: Record<string, string>
}) {
  const [tab, setTab] = useState<CandidateTab>('active')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(10)
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [rows, setRows] = useState<CandidateRow[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState(currentReportingDate)
  const [dateBasis, setDateBasis] = useState<DateBasis>('sent')
  const dateColumn = dateBasis === 'accepted' ? 'accepted_at' : 'occurred_at'
  const activityRevision = useLinkedInActivityRevision()
  const [pins, setPins] = useState<CandidatePin[] | null>(null)
  const [pinsError, setPinsError] = useState('')
  const [pinBusy, setPinBusy] = useState(false)
  const [pinRevision, setPinRevision] = useState(0)
  const pinnedView = tab === 'pinned'

  useEffect(() => {
    let cancelled = false

    async function loadPins() {
      const pinRows: CandidatePin[] = []
      const batchSize = 100

      try {
        for (let offset = 0; !cancelled; offset += batchSize) {
          const { data, error: queryError } = await supabase
            .rpc('candidate_pin_details')
            .order('pinned_at', { ascending: false })
            .order('profile_key')
            .range(offset, offset + batchSize - 1)

          if (cancelled) return
          if (queryError) throw queryError

          const batch = (data ?? []) as CandidatePin[]
          pinRows.push(...batch)

          if (batch.length < batchSize) {
            setPins(pinRows)
            return
          }
        }
      } catch {
        if (!cancelled) setPinsError('Could not load pinned candidates.')
      }
    }

    void loadPins()
    return () => { cancelled = true }
  }, [activityRevision, pinRevision])

  async function togglePin(key: string) {
    if (!pins || pinBusy) return

    const pinned = pins.some((pin) => pin.profile_key === key)
    setPinBusy(true)
    setPinsError('')

    try {
      const { error: saveError } = pinned
        ? await supabase.from('candidate_pins').delete().eq('profile_key', key)
        : await supabase.from('candidate_pins').insert({ profile_key: key })

      if (saveError && (pinned || saveError.code !== '23505')) throw saveError
      setPins((current) => current && (
        pinned
          ? current.filter((pin) => pin.profile_key !== key)
          : current.some((pin) => pin.profile_key === key)
            ? current
            : [{
                profile_key: key,
                candidate_name: null,
                sender_name: null,
                last_request_at: null,
                status: null,
              }, ...current]
      ))
    } catch {
      setPinsError('Could not save your pin. Please try again.')
    } finally {
      setPinRevision((current) => current + 1)
      setPinBusy(false)
    }
  }

  function selectDateBasis(nextBasis: DateBasis) {
    if (nextBasis === dateBasis) return

    prepareRequest()
    setPage(0)
    setDateBasis(nextBasis)
    if (nextBasis === 'accepted') {
      setFilters((current) => ({ ...current, status: '' }))
    }
  }

  function selectDate(date: string) {
    if (!isReportingDate(date) || date === selectedDate) return

    prepareRequest()
    setPage(0)
    setSelectedDate(date)
  }

  const showMember = memberId === null
  const needsReconnection = tab === 'reconnection'
  const columnCount = showMember ? 9 : 8
  const hasFilters = Object.values(filters).some((value) => value.trim() !== '')
  const statusHeading = needsReconnection ? 'Previous Status' : 'Status'

  useEffect(() => {
    if (pinnedView) return

    let cancelled = false

    async function loadCandidates() {
      
      try {
        const query = supabase
          .from('linkedin_events')
          .select(
            'id,member_id,profile_url,candidate_name,candidate_avatar_url,candidate_connection_count,candidate_headline,candidate_location,status,status_at_archive,sender:linkedin_accounts!linkedin_events_sender_account_member_fkey!inner(display_name,avatar_url,archived_at)',
            { count: 'exact' },
          )
          .eq('action', 'connect')
          .eq('hide_from_contact_history', false)
          .gte(dateColumn, reportingDayStart(selectedDate))
          .lt(dateColumn, reportingDayStart(shiftReportingDate(selectedDate, 1)))
          .order(dateColumn, { ascending: false })
          .order('id', { ascending: false })
          .range(page * pageSize, (page + 1) * pageSize - 1)

        if (memberId !== null) {
          query.eq('member_id', memberId)
        } else if (filters.user) {
          query.eq('member_id', filters.user)
        }

        if (needsReconnection) {
          query.not('sender.archived_at', 'is', null)
        } else {
          query.is('sender.archived_at', null)
        }

        const textFilters = [
          ['sender.display_name', filters.account],
          ['candidate_name', filters.name],
          ['profile_url', filters.profile],
          ['candidate_connection_count', filters.connections],
          ['candidate_headline', filters.headline],
          ['candidate_location', filters.location],
        ] as const

        for (const [column, value] of textFilters) {
          if (value.trim()) query.ilike(column, containsPattern(value))
        }

        if (filters.status) {
          const column = needsReconnection ? 'status_at_archive' : 'status'

          if (filters.status === 'accepted') {
            query.in(column, ['accept', 'accepted'])
          } else {
            query.eq(column, filters.status)
          }
        }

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

        setRows((data ?? []) as unknown as CandidateRow[])
        setLoading(false)
      } catch (loadError) {
        if (cancelled) return

        console.error('Could not load candidates:', loadError)
        setError('Could not load candidates.')
        setLoading(false)
      }
    }

    // Give quick successive keystrokes one request.
    const timer = window.setTimeout(() => void loadCandidates(), 200)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [memberId, needsReconnection, page, pageSize, filters, selectedDate, dateColumn, activityRevision, pinnedView])

  function prepareRequest() {
    setExpandedId(null)
    setError('')
    setLoading(true)
  }

  function selectTab(nextTab: CandidateTab) {
    if (nextTab === tab) return

    prepareRequest()
    setPage(0)
    setTab(nextTab)
  }

  function changePage(nextPage: number) {
    if (nextPage === page) return

    prepareRequest()
    setPage(nextPage)
  }

  function changePageSize(nextSize: number) {
    if (nextSize === pageSize) return

    prepareRequest()
    setPage(0)
    setPageSize(nextSize)
  }

  function updateFilter(key: keyof Filters, value: string) {
    if (filters[key] === value) return

    prepareRequest()
    setPage(0)
    setFilters((current) => ({ ...current, [key]: value }))
  }

  function clearFilters() {
    if (!hasFilters) return

    prepareRequest()
    setPage(0)
    setFilters(emptyFilters)
  }

  const emptyMessage = hasFilters
    ? 'No candidates match your filters.'
    : dateBasis === 'accepted'
      ? 'No acceptances in this reporting day.'
      : needsReconnection
        ? 'No candidates need reconnection.'
        : 'No active candidates.'

  return (
    <section className="candidate-page" aria-label="Candidates">
      <div className="candidate-filter-toolbar">
        <div className="candidate-tabs" role="group" aria-label="Candidate list">
          <button
            type="button"
            aria-pressed={tab === 'active'}
            onClick={() => selectTab('active')}
          >
            Active Candidates
          </button>
          <button
            type="button"
            aria-pressed={needsReconnection}
            onClick={() => selectTab('reconnection')}
          >
            Need Reconnection
          </button>
          <button
            type="button"
            aria-pressed={pinnedView}
            onClick={() => selectTab('pinned')}
          >
            Pinned
          </button>
        </div>

        {!pinnedView && hasFilters && (
          <button
            type="button"
            className="candidate-clear-filters"
            onClick={clearFilters}
          >
            Clear filters
          </button>
        )}
      </div>

      {pinsError && <p role="alert">{pinsError}</p>}

      {pinnedView ? (
        <div className="candidate-table-wrap" role="region" aria-label="Pinned candidates" tabIndex={0}>
          {!pins ? (
            !pinsError && <WorkspaceLoader label="Loading pinned candidates" />
          ) : pins.length === 0 ? (
            <p>No pinned candidates yet.</p>
          ) : (
            <table>
              <thead>
                <CandidateColumnHeaders showMember={showMember} statusHeading="Status" />
              </thead>
              <tbody>
                {pins.map((pin, index) => {
                  const name = pin.candidate_name || pin.profile_key
                  return (
                    <tr key={pin.profile_key}>
                      <td className="candidate-row-number">{index + 1}</td>
                      {showMember && (
                        <td>{(pin.member_id && memberNamesById[pin.member_id]) || '—'}</td>
                      )}
                      <td className="candidate-name">
                        <CandidateIdentity
                          name={pin.sender_name}
                          avatarUrl={pin.sender_avatar_url ?? null}
                        />
                      </td>
                      <td className="candidate-name">
                        <div className="candidate-pin-cell">
                          <div className="candidate-pin-identity">
                            <CandidateIdentity name={name} avatarUrl={pin.candidate_avatar_url ?? null} />
                          </div>
                          <CandidatePinButton
                            name={name}
                            pinned
                            disabled={pinBusy}
                            onClick={() => void togglePin(pin.profile_key)}
                          />
                        </div>
                      </td>
                      <td>
                        <a
                          href={`https://www.linkedin.com/in/${pin.profile_key}/`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`View LinkedIn profile for ${name} (opens in a new tab)`}
                        >
                          View profile <span aria-hidden="true">↗</span>
                        </a>
                      </td>
                      <td className="candidate-number">{pin.candidate_connection_count ?? '—'}</td>
                      <td>{pin.candidate_headline ?? '—'}</td>
                      <td>{pin.candidate_location ?? '—'}</td>
                      <td>
                        <span className="candidate-status" data-status={pin.status ?? 'unknown'}>
                          {statusLabels[pin.status ?? ''] ?? 'Unknown'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <>
          <div className="candidate-date-row">
            <p className="candidate-total" role="status" aria-atomic="true">
              {dateBasis === 'accepted'
                ? hasFilters ? 'Matching acceptances' : 'Total acceptances'
                : hasFilters ? 'Matching candidates' : 'Total candidates'}{' '}
              <strong>{loading || error ? '—' : total.toLocaleString()}</strong>
            </p>

            <fieldset
              className="reporting-period"
              aria-label="Candidate date (JST · 6 AM cutoff)"
            >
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
                <button
                  type="button"
                  onClick={() => selectDate(shiftReportingDate(selectedDate, -1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => selectDate(shiftReportingDate(selectedDate, 1))}
                >
                  Next
                </button>
                <label>
                  Date basis
                  <select
                    value={dateBasis}
                    onChange={(event) =>
                      selectDateBasis(event.target.value === 'accepted' ? 'accepted' : 'sent')
                    }
                  >
                    <option value="sent">Request sent</option>
                    <option value="accepted">Marked accepted</option>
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
          <div
            className="candidate-table-wrap"
            role="region"
            aria-label={
              needsReconnection ? 'Candidates needing reconnection' : 'Active candidates'
            }
            tabIndex={0}
          >
            <table>
              <thead>
                <CandidateColumnHeaders showMember={showMember} statusHeading={statusHeading} />

                <tr className="candidate-filter-row">
                  <td />

                  {showMember && (
                    <td>
                      <select
                        aria-label="Filter by workspace user"
                        value={filters.user}
                        onChange={(event) => updateFilter('user', event.target.value)}
                      >
                        <option value="">All users</option>
                        {Object.entries(memberNamesById).map(([id, name]) => (
                          <option key={id} value={id}>{name}</option>
                        ))}
                      </select>
                    </td>
                  )}

                  {filterFields.map(({ key, label }) => (
                    <td key={key}>
                      <input
                        type="search"
                        aria-label={`Filter by ${label}`}
                        placeholder="Search…"
                        value={filters[key]}
                        onChange={(event) => updateFilter(key, event.target.value)}
                      />
                    </td>
                  ))}

                  <td>
                    <select
                      aria-label={`Filter by ${statusHeading}`}
                      value={filters.status}
                      onChange={(event) => updateFilter('status', event.target.value)}
                    >
                      <option value="">All statuses</option>
                      <option value="pending">Pending</option>
                      <option value="accepted">Accepted</option>
                      <option value="chat">Chat</option>
                      <option value="failed">Failed</option>
                      <option value="not_interested">Not interested</option>
                    </select>
                  </td>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={columnCount}>
                      <WorkspaceLoader label="Loading candidates" />
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={columnCount}><p role="alert">{error}</p></td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={columnCount}><p role="status">{emptyMessage}</p></td>
                  </tr>
                ) : rows.map((row, index) => {
                  const status = needsReconnection ? row.status_at_archive : row.status
                  const statusLabel = statusLabels[status ?? ''] ?? 'Unknown'
                  const expanded = expandedId === row.id
                  const timelineId = `candidate-timeline-${row.id}`
                  const candidateName = row.candidate_name || 'this candidate'
                  const key = profileKey(row.profile_url)
                  const pinned = Boolean(pins?.some((pin) => pin.profile_key === key))
                  const safeProfileUrl =
                    /^https:\/\/(?:www\.)?linkedin\.com\/in\/[^/\\\s?#]+\/?$/i.test(
                      row.profile_url,
                    )

                  return (
                    <Fragment key={row.id}>
                      <tr>
                        <td className="candidate-row-number">
                          {page * pageSize + index + 1}
                        </td>

                        {showMember && (
                          <td>{memberNamesById[row.member_id] ?? 'Unknown'}</td>
                        )}

                        <td className="candidate-name">
                          <CandidateIdentity
                            name={row.sender?.display_name ?? null}
                            avatarUrl={row.sender?.avatar_url ?? null}
                          />
                        </td>
                        <td className="candidate-name">
                          <div className="candidate-pin-cell">
                            <div className="candidate-pin-identity">
                              <CandidateIdentity
                                name={row.candidate_name}
                                avatarUrl={row.candidate_avatar_url}
                              />
                            </div>
                            {key && (
                              <CandidatePinButton
                                name={candidateName}
                                pinned={pinned}
                                disabled={pinBusy || pins === null}
                                onClick={() => void togglePin(key)}
                              />
                            )}
                          </div>
                        </td>
                        <td>
                          {safeProfileUrl ? (
                            <a
                              href={row.profile_url}
                              target="_blank"
                              rel="noreferrer"
                              title={row.profile_url}
                              aria-label={`View LinkedIn profile for ${candidateName} (opens in a new tab)`}
                            >
                              View profile <span aria-hidden="true">↗</span>
                            </a>
                          ) : row.profile_url}
                        </td>
                        <td className="candidate-number">
                          {row.candidate_connection_count ?? '—'}
                        </td>
                        <td>{row.candidate_headline ?? '—'}</td>
                        <td>{row.candidate_location ?? '—'}</td>
                        <td>
                          <button
                            type="button"
                            className="candidate-timeline-toggle"
                            aria-expanded={expanded}
                            aria-controls={expanded ? timelineId : undefined}
                            aria-label={`${statusLabel}. ${expanded ? 'Hide' : 'Show'} outreach history for ${candidateName}`}
                            onClick={() => setExpandedId(expanded ? null : row.id)}
                          >
                            <span className="candidate-status" data-status={status ?? 'unknown'}>
                              {statusLabel}
                            </span>
                            <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
                          </button>
                        </td>
                      </tr>

                      {expanded && (
                        <tr className="candidate-timeline-row">
                          <td colSpan={columnCount}>
                            <OutreachTimeline
                              id={timelineId}
                              outreachId={row.id}
                              candidateName={candidateName}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>

          <TablePagination
            page={page}
            pageSize={pageSize}
            total={error ? 0 : total}
            onPageChange={changePage}
            onPageSizeChange={changePageSize}
            label="Candidate pages"
            disabled={loading || Boolean(error)}
          />
        </>
      )}
    </section>
  )
}

function OutreachTimeline({
  id,
  outreachId,
  candidateName,
}: {
  id: string
  outreachId: string
  candidateName: string
}) {
  const [entries, setEntries] = useState<TimelineEntry[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadTimeline() {
      try {
        const { data, error: queryError } = await supabase
          .from('linkedin_outreach_timeline')
          .select('id,stage,recorded_at')
          .eq('outreach_id', outreachId)
          .order('recorded_at')
          .order('id')

        if (queryError) throw queryError
        if (!cancelled) setEntries(data ?? [])
      } catch (loadError) {
        if (cancelled) return
        console.error('Could not load outreach history:', loadError)
        setError(true)
      }
    }

    void loadTimeline()

    return () => {
      cancelled = true
    }
  }, [outreachId])

  return (
    <div
      id={id}
      className="candidate-timeline"
      role="region"
      aria-label={`Outreach history for ${candidateName}`}
    >
      {error ? (
        <p role="alert">Could not load outreach history.</p>
      ) : entries === null ? (
        <p role="status">Loading outreach history…</p>
      ) : entries.length === 0 ? (
        <p>No timestamped activity recorded.</p>
      ) : (
        <ol>
          {entries.map((entry) => (
            <li key={entry.id}>
              <span>{timelineLabels[entry.stage] ?? 'Status updated'}</span>
              <time dateTime={entry.recorded_at}>
                {timelineDate.format(new Date(entry.recorded_at))}
              </time>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function CandidateIdentity({
  name,
  avatarUrl,
}: {
  name: string | null
  avatarUrl: string | null
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const displayName = name?.trim() || ''
  const initials = displayName
    ? displayName.split(/\s+/).slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase()).join('')
    : '?'

  const imageUrl = avatarUrl?.trim() ?? ''
  const showAvatar =
    /^https:\/\/media\.licdn\.com\//i.test(imageUrl) &&
    failedUrl !== imageUrl

  return (
    <span className="candidate-identity">
      <span className="candidate-identity__avatar" aria-hidden="true">
        {initials}
        {showAvatar && (
          <img
            src={imageUrl}
            alt=""
            loading="lazy"
            onError={() => setFailedUrl(imageUrl)}
          />
        )}
      </span>
      <span>{displayName || '—'}</span>
    </span>
  )
}

function CandidateColumnHeaders({
  showMember,
  statusHeading,
}: {
  showMember: boolean
  statusHeading: string
}) {
  return (
    <tr>
      <th scope="col">No.</th>
      {showMember && <th scope="col">User Name</th>}
      <th scope="col">Account Name</th>
      <th scope="col">Candidate Name</th>
      <th scope="col">Candidate Profile</th>
      <th className="candidate-number" scope="col">Connections</th>
      <th scope="col">Headline</th>
      <th scope="col">Location</th>
      <th scope="col">{statusHeading}</th>
    </tr>
  )
}

function CandidatePinButton({
  name,
  pinned,
  disabled,
  onClick,
}: {
  name: string
  pinned: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="candidate-pin-button"
      aria-label={`Pin ${name} for follow-up`}
      aria-pressed={pinned}
      title={pinned ? 'Unpin candidate' : 'Pin candidate'}
      disabled={disabled}
      onClick={onClick}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path
          className="candidate-pin-shape"
          d="M12 17v5M5 17v-2a3 3 0 0 1 1.66-2.68l2.27-1.14L10 6H8V3h8v3h-2l1.07 5.18 2.27 1.14A3 3 0 0 1 19 15v2Z"
        />
      </svg>
    </button>
  )
}
