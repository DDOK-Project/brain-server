import { useEffect, useId, useState } from 'react'
import { supabase } from './supabase'

export default function useLinkedInActivityRevision(enabled = true) {
  const instanceId = useId()
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!enabled) return

    let refreshTimer: number | undefined

    function scheduleRefresh() {
      if (refreshTimer !== undefined) return

      // Coalesce several extension writes into one refresh.
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined
        setRevision((current) => current + 1)
      }, 200)
    }

    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') scheduleRefresh()
    }

    const channel = supabase
      .channel(`linkedin-activity:${instanceId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'linkedin_events' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gmail_messages' },
        scheduleRefresh,
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') scheduleRefresh()
      })

    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)

    // Catch missed events or updates the signed-in user cannot receive over Realtime.
    const fallbackTimer = window.setInterval(refreshWhenVisible, 30_000)

    return () => {
      window.clearTimeout(refreshTimer)
      window.clearInterval(fallbackTimer)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      void supabase.removeChannel(channel)
    }
  }, [enabled, instanceId])

  return revision
}