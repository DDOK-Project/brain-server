import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { supabase } from '../../../lib/supabase'
import './ConnectionActivityChart.css'
import useLinkedInActivityRevision from '../../../lib/useLinkedInActivityRevision'

type Member = {
  name: string
  supabaseId?: string
}

type ConnectEvent = {
  id: string
  member_id: string
  occurred_at: string
}

type Props = {
  start: string
  endExclusive: string
  memberId?: string
  members: Member[]
}

type Result =
  | { key: string; events: ConnectEvent[] }
  | { key: string; error: true }

type TimelineWindow = { start: number; end: number }
type DragMode = 'move' | 'start' | 'end'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const FULL_WINDOW: TimelineWindow = { start: 0, end: 1 }
const TICKS = [0, 0.25, 0.5, 0.75, 1]

const timeOptions = {
  timeZone: 'Asia/Tokyo',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
} as const

const clock = new Intl.DateTimeFormat('en-GB', timeOptions)

const dateAndClock = new Intl.DateTimeFormat('en-GB', {
  ...timeOptions,
  month: 'short',
  day: 'numeric',
})

const timestamp = new Intl.DateTimeFormat('en-GB', {
  ...timeOptions,
  month: 'short',
  day: 'numeric',
  second: '2-digit',
  fractionalSecondDigits: 3,
})

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function TimelineOverview({
  selection,
  onChange,
  duration,
  startMs,
  events,
}: {
  selection: TimelineWindow
  onChange: (selection: TimelineWindow) => void
  duration: number
  startMs: number
  events: ConnectEvent[]
}) {
  const track = useRef<HTMLDivElement>(null)
  const drag = useRef<{
    pointerId: number
    mode: DragMode
    x: number
    width: number
    selection: TimelineWindow
  } | null>(null)

  const [dragMode, setDragMode] = useState<DragMode | null>(null)
  const minimum = Math.min(1, MINUTE / duration)
  const full = selection.start === 0 && selection.end === 1
  const tickFormat = duration > DAY ? dateAndClock : clock

  const rangeStart = dateAndClock.format(startMs + duration * selection.start)
  const rangeEnd = dateAndClock.format(startMs + duration * selection.end)
  const rangeLabel = `${rangeStart} – ${rangeEnd} JST`

  function adjust(original: TimelineWindow, mode: DragMode, delta: number) {
    if (mode === 'start') {
      onChange({
        start: clamp(original.start + delta, 0, original.end - minimum),
        end: original.end,
      })
      return
    }

    if (mode === 'end') {
      onChange({
        start: original.start,
        end: clamp(original.end + delta, original.start + minimum, 1),
      })
      return
    }

    const width = original.end - original.start
    const nextStart = clamp(original.start + delta, 0, 1 - width)
    onChange({ start: nextStart, end: Math.min(1, nextStart + width) })
  }

  function beginDrag(event: PointerEvent<HTMLElement>, mode: DragMode) {
    if (event.button !== 0 || drag.current) return

    const width = track.current?.getBoundingClientRect().width
    if (!width) return

    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      pointerId: event.pointerId,
      mode,
      x: event.clientX,
      width,
      selection,
    }
    setDragMode(mode)
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return

    const delta = (event.clientX - current.x) / current.width
    adjust(current.selection, current.mode, delta)
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return

    drag.current = null
    setDragMode(null)
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>, mode: DragMode) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return

    event.preventDefault()
    const direction = event.key === 'ArrowLeft' ? -1 : 1
    const step = event.shiftKey ? 15 : 1
    adjust(selection, mode, direction * step * minimum)
  }

  return (
    <div className="connection-overview" role="group" aria-label="Timeline overview">
      <div className="connection-overview__heading">
        <div>
          <div className="connection-overview__title">Timeline overview</div>
          <div className="connection-overview__range">{rangeLabel}</div>
        </div>

        <button
          type="button"
          className="connection-overview__reset"
          disabled={full}
          onClick={() => onChange(FULL_WINDOW)}
        >
          Show full period
        </button>
      </div>

      <div className="connection-overview__scale">
        <div
          ref={track}
          className="connection-overview__track"
          data-drag-mode={dragMode ?? undefined}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
        >
          {events.map((event) => {
            const position = (Date.parse(event.occurred_at) - startMs) / duration

            return (
              <span
                key={event.id}
                aria-hidden="true"
                className="connection-overview__mark"
                style={{ left: `${position * 100}%` }}
              />
            )
          })}

          <div
            className="connection-overview__window"
            style={{
              left: `${selection.start * 100}%`,
              width: `${(selection.end - selection.start) * 100}%`,
            }}
          >
            <button
              type="button"
              className="connection-overview__grip"
              aria-label={`Move selected time window, ${rangeLabel}. Use left and right arrow keys.`}
              onPointerDown={(event) => beginDrag(event, 'move')}
              onKeyDown={(event) => handleKey(event, 'move')}
            />

            {(['start', 'end'] as const).map((edge) => (
              <button
                key={edge}
                type="button"
                className={`connection-overview__handle connection-overview__handle--${edge}`}
                aria-label={`Adjust window ${edge}, ${edge === 'start' ? rangeStart : rangeEnd} JST. Use left and right arrow keys.`}
                onPointerDown={(event) => beginDrag(event, edge)}
                onKeyDown={(event) => handleKey(event, edge)}
              />
            ))}
          </div>
        </div>

        <div className="connection-overview__labels" aria-hidden="true">
          {TICKS.map((tick) => (
            <span key={tick} style={{ left: `${tick * 100}%` }}>
              {tickFormat.format(startMs + duration * tick)}
            </span>
          ))}
        </div>
      </div>

      <p className="connection-overview__hint">
        Drag the edges to resize. Drag the highlighted area to move.
      </p>
    </div>
  )
}

export default function ConnectionActivityChart({
  start,
  endExclusive,
  memberId,
  members,
}: Props) {
  const [result, setResult] = useState<Result | null>(null)
  const [viewport, setViewport] = useState<{
    key: string
    selection: TimelineWindow
  } | null>(null)
  const activityRevision = useLinkedInActivityRevision()
  const requestKey = JSON.stringify([start, endExclusive, memberId])
  const current = result?.key === requestKey ? result : null
  const startMs = Date.parse(start)
  const duration = Date.parse(endExclusive) - startMs
  const validPeriod = Number.isFinite(duration) && duration > 0

  useEffect(() => {
    if (!validPeriod) return

    const controller = new AbortController()

    async function loadEvents() {
      const events: ConnectEvent[] = []
      const pageSize = 500

      try {
        for (let offset = 0; !controller.signal.aborted; offset += pageSize) {
          const query = supabase
            .from('linkedin_events')
            .select(
              'id,member_id,occurred_at,sender:linkedin_accounts!linkedin_events_sender_account_member_fkey!inner(id)',
            )
            .eq('action', 'connect')
            .eq('hide_from_contact_history', false)
            .is('sender.archived_at', null)
            .gte('occurred_at', start)
            .lt('occurred_at', endExclusive)
            .order('occurred_at')
            .order('id')
            .range(offset, offset + pageSize - 1)
            .abortSignal(controller.signal)

          if (memberId) query.eq('member_id', memberId)

          const { data, error } = await query
          if (controller.signal.aborted) return
          if (error) throw error

          const batch = data ?? []
          events.push(...batch)

          if (batch.length < pageSize) {
            setResult({ key: requestKey, events })
            return
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult({ key: requestKey, error: true })
        }
      }
    }

    void loadEvents()
    return () => controller.abort()
  }, [start, endExclusive, memberId, requestKey, validPeriod, activityRevision])

  const defaultEnd = validPeriod
    ? clamp((Date.now() - startMs) / duration, Math.min(1, MINUTE / duration), 1)
    : 1

  const selection: TimelineWindow = viewport?.key === requestKey
    ? viewport.selection
    : { start: 0, end: defaultEnd }

  const visibleStart = startMs + duration * selection.start
  const visibleEnd = startMs + duration * selection.end
  const visibleDuration = visibleEnd - visibleStart
  const isZoomed = selection.start > 0 || selection.end < 1
  const tickFormat = visibleDuration > DAY ? dateAndClock : clock

  const chartMembers = members.filter(
    (member) => member.supabaseId && (!memberId || member.supabaseId === memberId),
  )

  return (
    <section className="connection-activity" aria-label="Connection requests by member">
      <div className="connection-activity__toolbar">
        <h2>Connection activity</h2>

        {validPeriod && current && 'events' in current && current.events.length > 0 && (
          <TimelineOverview
            key={requestKey}
            startMs={startMs}
            duration={duration}
            events={current.events}
            selection={selection}
            onChange={(next) => setViewport({ key: requestKey, selection: next })}
          />
        )}
      </div>

      {!validPeriod ? (
        <p role="status">Select a valid reporting period.</p>
      ) : !current ? (
        <p role="status">Loading connection activity…</p>
      ) : 'error' in current ? (
        <p role="alert">Could not load connection activity.</p>
      ) : current.events.length === 0 ? (
        <p>No connection requests in this period.</p>
      ) : (
        <div
          className="connection-activity__scroll"
          role="region"
          aria-label="Connection activity timeline"
          tabIndex={0}
        >
          <div className="connection-activity__chart">
            {chartMembers.map((member) => {
              const events = current.events.filter(
                (event) => event.member_id === member.supabaseId,
              )

              const visibleEvents = events.filter((event) => {
                const time = Date.parse(event.occurred_at)
                return time >= visibleStart && time < visibleEnd
              })

              return (
                <div className="connection-activity__row" key={member.supabaseId}>
                  <span className="connection-activity__member">
                    {member.name}{' '}
                    <strong>
                      ({isZoomed ? `${visibleEvents.length} of ${events.length}` : events.length})
                    </strong>
                  </span>

                  <div className="connection-activity__track">
                    {visibleEvents.map((event) => {
                      const time = Date.parse(event.occurred_at)
                      const position = (time - visibleStart) / visibleDuration
                      const label = `${member.name} · ${timestamp.format(time)} JST`

                      return (
                        <span
                          key={event.id}
                          className="connection-activity__dot"
                          style={{ left: `${position * 100}%` }}
                          title={label}
                          role="img"
                          aria-label={label}
                        />
                      )
                    })}
                  </div>
                </div>
              )
            })}

            <div className="connection-activity__row connection-activity__axis">
              <span>JST</span>
              <div className="connection-activity__axis-labels">
                {TICKS.map((tick) => (
                  <span key={tick} style={{ left: `${tick * 100}%` }}>
                    {tickFormat.format(visibleStart + visibleDuration * tick)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}