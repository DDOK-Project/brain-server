import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import './User.css'

type TeamMember = {
  id: number | string
  name: string
  supabaseId?: string | null
}

type WorkspaceUser = {
  id: string
  name: string
  email: string | null
  role: string
  login_linked: boolean
}

function UserDirectoryIdentity({
  name,
  userId,
}: {
  name: string
  userId?: string | null
}) {
  const [photo, setPhoto] = useState<{ userId: string; url: string } | null>(null)
  const [failedUrl, setFailedUrl] = useState('')
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '?'
  const photoUrl = photo && photo.userId === userId ? photo.url : ''

  useEffect(() => {
    if (!userId) return

    const id = userId
    let cancelled = false

    async function loadPhoto() {
      try {
        const { data, error } = await supabase.storage
          .from('workspace-avatars')
          .createSignedUrl(`${id}/avatar`, 3600)

        if (!cancelled && !error && data?.signedUrl) {
          setPhoto({ userId: id, url: data.signedUrl })
        }
      } catch {
        // Keep the initial visible if the photo is unavailable.
      }
    }

    void loadPhoto()
    return () => { cancelled = true }
  }, [userId])

  return (
    <span className="user-directory-identity">
      <span className="user-directory-avatar" aria-hidden="true">
        {photoUrl && failedUrl !== photoUrl ? (
          <img
            src={photoUrl}
            alt=""
            width={32}
            height={32}
            loading="lazy"
            onError={() => setFailedUrl(photoUrl)}
          />
        ) : initial}
      </span>
      <span className="user-directory-name">{name}</span>
    </span>
  )
}

export default function User({
  teamMembers,
}: {
  teamMembers: TeamMember[]
}) {
  const [users, setUsers] = useState<WorkspaceUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [resettingUserId, setResettingUserId] = useState<string | null>(null)
  const [resetNotice, setResetNotice] = useState<{
    text: string
    error: boolean
  } | null>(null)

  async function resetWorkspacePassword(userId: string, name: string) {
    if (resettingUserId !== null) return
    if (!window.confirm(`Reset the login password for ${name}?`)) return

    setResettingUserId(userId)
    setResetNotice(null)

    try {
      const { data, error } = await supabase.functions.invoke(
        'reset-workspace-password',
        { body: { targetUserId: userId } },
      )

      if (error || data?.ok !== true) {
        const response = error?.context
        const result = response instanceof Response
          ? await response.json().catch(() => null)
          : null

        throw new Error(result?.error ?? 'Could not reset the password.')
      }

      setResetNotice({ text: `Password reset for ${name}.`, error: false })
    } catch (error) {
      setResetNotice({
        text: error instanceof Error ? error.message : 'Could not reset the password.',
        error: true,
      })
    } finally {
      setResettingUserId(null)
    }
  }

  useEffect(() => {
    let cancelled = false

    async function loadUsers() {
      try {
        const { data, error: queryError } =
          await supabase.rpc('list_workspace_users')

        if (queryError) throw queryError
        if (!cancelled) setUsers((data ?? []) as WorkspaceUser[])
      } catch (loadError) {
        if (cancelled) return
        console.error('Could not load workspace users:', loadError)
        setError('Could not load workspace users. Check your admin access.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadUsers()
    return () => {
      cancelled = true
    }
  }, [])

  const savedIds = new Set(users.map((user) => user.id))
  const rosterOnly: WorkspaceUser[] = teamMembers
    .filter((member) => !member.supabaseId || !savedIds.has(member.supabaseId))
    .map((member) => ({
      id: `roster-${member.id}`,
      name: member.name,
      email: null,
      role: 'member',
      login_linked: false,
    }))

  const rows = [...users, ...rosterOnly]

  return (
    <section className="workspace-users" aria-labelledby="workspace-users-title">
      <h2 id="workspace-users-title">
        Workspace users {!loading && !error && <span>({rows.length})</span>}
      </h2>

      {loading && <p role="status">Loading workspace users…</p>}
      {!loading && error && <p role="alert">{error}</p>}
      {!loading && !error && rows.length === 0 && <p>No workspace users yet.</p>}

      {!loading && !error && rows.length > 0 && (
        <div
          className="workspace-users__table-wrap"
          role="region"
          aria-label="Workspace user directory"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">No.</th>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Password</th>
                <th scope="col">Role</th>
                <th scope="col">Workspace Login</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((user, index) => (
                <tr key={user.id}>
                  <td className="workspace-users__number">{index + 1}</td>
                  <td className="user-directory-name-cell">
                    <UserDirectoryIdentity name={user.name} userId={user.id} />
                  </td>
                  <td>{user.email ?? '—'}</td>
                  <td>
                    {user.login_linked && user.email ? (
                      <button
                        type="button"
                        disabled={!user.id || resettingUserId !== null}
                        onClick={() => void resetWorkspacePassword(user.id, user.name)}
                      >
                        {resettingUserId === user.id ? 'Resetting…' : 'Reset password'}
                      </button>
                    ) : '—'}
                  </td>
                  <td>
                    <span
                      className="workspace-users__badge"
                      data-tone={user.role === 'admin' ? 'admin' : 'neutral'}
                    >
                      {user.role === 'admin' ? 'Admin' : 'Member'}
                    </span>
                  </td>
                  <td>
                    <span
                      className="workspace-users__badge"
                      data-tone={user.login_linked ? 'linked' : 'neutral'}
                    >
                      {user.login_linked ? 'Linked' : 'Not linked'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {resetNotice && (
            <p role={resetNotice.error ? 'alert' : 'status'}>
              {resetNotice.text}
            </p>
          )}
        </div>
      )}
    </section>
  )
}