import { useEffect, useState, type FormEvent } from 'react'
import WorkspaceLoader from '../../components/WorkspaceLoader'
import { supabase } from '../../lib/supabase'
import TablePagination from '../../components/TablePagination'
import './Account.css'

type LinkedInAccount = {
  id: string
  member_id: string
  display_name: string
  profile_url: string
  avatar_url: string | null
  headline: string | null
  location: string | null
  connection_count: string | null
  archived_at: string | null
}

type AccountProps = {
  memberId: string | null | undefined
  memberNamesById: Record<string, string>
}

const accountColumns =
  'id, member_id, display_name, profile_url, avatar_url, headline, location, connection_count, archived_at'

function parseProfileLink(value: string) {
  try {
    const url = new URL(value.trim())

    if (
      url.protocol !== 'https:' ||
      !['linkedin.com', 'www.linkedin.com'].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.port
    ) {
      return null
    }

    const match = /^\/in\/([^/]+)\/?$/i.exec(url.pathname)
    if (!match) return null

    const slug = decodeURIComponent(match[1])
    if (!slug || /[/\\?#\s]/u.test(slug)) return null

    return {
      profileUrl: `https://www.linkedin.com/in/${encodeURIComponent(slug.toLowerCase())}/`,
      displayName: slug,
    }
  } catch {
    return null
  }
}

export default function Account({ memberId, memberNamesById }: AccountProps) {
  if (memberId === undefined) {
    return <p>This member hasn’t been linked to a workspace login yet.</p>
  }

  return (
    <AccountList
      key={memberId ?? 'all'}
      memberId={memberId}
      memberNamesById={memberNamesById}
    />
  )
}

function AccountActionIcon({
  action,
}: {
  action: 'edit' | 'archive' | 'delete'
}) {
  const paths = {
    edit: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L9 17l-4 1 1-4L16.5 3.5Z M15 5l3 3',
    archive: 'M3 4h18v4H3z M5 8v12h14V8 M10 12h4',
    delete: 'M3 6h18 M8 6V4h8v2 M6 6l1 14h10l1-14 M10 10v6 M14 10v6',
  }

  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[action]} />
    </svg>
  )
}

function AccountList({
  memberId,
  memberNamesById,
}: {
  memberId: string | null
  memberNamesById: Record<string, string>
}) {
  const [accounts, setAccounts] = useState<LinkedInAccount[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [profileLink, setProfileLink] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [editingAccount, setEditingAccount] = useState<LinkedInAccount | null>(null)
  const [savingDetails, setSavingDetails] = useState(false)
  const [detailsError, setDetailsError] = useState('')
  const [accountTab, setAccountTab] = useState<'active' | 'archived'>('active')
  const [archivingId, setArchivingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [archiveError, setArchiveError] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(10)
  const showUserColumn = memberId === null
  const actionInProgress = savingDetails || archivingId !== null || deletingId !== null

  const visibleAccounts = accounts?.filter((account) =>
    accountTab === 'active' ? account.archived_at === null : account.archived_at !== null,
  )
  const totalAccounts = visibleAccounts?.length ?? 0
  const lastPage = Math.max(0, Math.ceil(totalAccounts / pageSize) - 1)
  const currentPage = Math.min(page, lastPage)
  const pageStart = currentPage * pageSize
  const pagedAccounts = visibleAccounts?.slice(pageStart, pageStart + pageSize)

  useEffect(() => {
    if (page > lastPage) setPage(lastPage)
  }, [page, lastPage])

  useEffect(() => {
    let cancelled = false

    async function loadAccounts() {
      try {
        const query = supabase
          .from('linkedin_accounts')
          .select(accountColumns)
          .order('display_name')

        const { data, error } = await (
          memberId === null ? query : query.eq('member_id', memberId)
        )

        if (error) throw error

        if (!cancelled) {
          setAccounts(data ?? [])
          setLoadError('')
        }
      } catch {
        if (!cancelled) setLoadError('Could not load LinkedIn accounts.')
      }
    }

    void loadAccounts()

    const refreshTimer = window.setInterval(() => {
      if (!document.hidden) void loadAccounts()
    }, 10000)

    window.addEventListener('focus', loadAccounts)

    return () => {
      cancelled = true
      window.clearInterval(refreshTimer)
      window.removeEventListener('focus', loadAccounts)
    }
  }, [memberId])

  async function archiveAccount(account: LinkedInAccount) {
    if (archivingId) return

    setArchivingId(account.id)
    setArchiveError('')

    try {
      const { data, error } = await supabase
        .from('linkedin_accounts')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', account.id)
        .is('archived_at', null)
        .select(accountColumns)
        .single()

      if (error) throw error

      setAccounts((current) =>
        current?.map((row) => (row.id === account.id ? data : row)) ?? null,
      )
    } catch {
      setArchiveError('Could not archive this account. Check your account access.')
    } finally {
      setArchivingId(null)
    }
  }

  async function deleteArchivedAccount(account: LinkedInAccount) {
    if (!account.archived_at || actionInProgress) return

    const confirmDelete = window.confirm(
      `Permanently delete ${account.display_name}? Its outreach will disappear from contact history. Dashboard totals will be kept.`,
    )
    if (!confirmDelete) return

    setDeletingId(account.id)
    setArchiveError('')

    try {
      const { error } = await supabase.rpc('delete_archived_linkedin_account', {
        account_id: account.id,
      })

      if (error) throw error

      setAccounts((current) => current?.filter((row) => row.id !== account.id) ?? null)
      setEditingAccount((current) => (current?.id === account.id ? null : current))
    } catch {
      setArchiveError('Could not delete this archived account. Check your account access.')
    } finally {
      setDeletingId(null)
    }
  }

  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingAccount || savingDetails) return

    const accountId = editingAccount.id
    const fields = new FormData(event.currentTarget)
    const readField = (name: string) => String(fields.get(name) ?? '').trim()
    const displayName = readField('display_name')
    const avatarUrl = readField('avatar_url')

    if (!displayName) {
      setDetailsError('Enter a display name.')
      return
    }

    if (avatarUrl) {
      try {
        if (new URL(avatarUrl).protocol !== 'https:') throw new Error()
      } catch {
        setDetailsError('Enter an HTTPS link for the avatar.')
        return
      }
    }

    setDetailsError('')
    setSavingDetails(true)

    try {
      const { data, error } = await supabase
        .from('linkedin_accounts')
        .update({
          display_name: displayName,
          avatar_url: avatarUrl || null,
          location: readField('location') || null,
          headline: readField('headline') || null,
          connection_count: readField('connection_count') || null,
        })
        .eq('id', accountId)
        .select(accountColumns)
        .single()

      if (error) throw error

      setAccounts((current) =>
        current?.map((account) => (account.id === accountId ? data : account)) ?? null,
      )
      setEditingAccount(null)
    } catch {
      setDetailsError('Could not save account details. Check your account access.')
    } finally {
      setSavingDetails(false)
    }
  }

  async function addAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (memberId === null || accounts === null || saving) return

    setFormError('')
    const profile = parseProfileLink(profileLink)

    if (!profile) {
      setFormError('Enter a LinkedIn profile URL starting with https://www.linkedin.com/in/.')
      return
    }

    setSaving(true)

    try {
      const { data, error } = await supabase
        .from('linkedin_accounts')
        .insert({
          member_id: memberId,
          profile_url: profile.profileUrl,
          display_name: profile.displayName,
        })
        .select(accountColumns)
        .single()

      if (error) {
        if (error.code === '23505') {
          setFormError('This LinkedIn account is already registered for this member.')
          return
        }
        throw error
      }

      setAccounts((current) =>
        [...(current ?? []), data].sort((a, b) =>
          a.display_name.localeCompare(b.display_name),
        ),
      )
      setProfileLink('')
    } catch {
      setFormError('Could not add this LinkedIn account.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="linkedin-accounts" aria-label="LinkedIn accounts">
      <div className="account-tabs" role="group" aria-label="Account status">
        <button
          type="button"
          aria-pressed={accountTab === 'active'}
          onClick={() => {
            setAccountTab('active')
            setPage(0)
          }}
        >
          Active
        </button>
        <button
          type="button"
          aria-pressed={accountTab === 'archived'}
          onClick={() => {
            setAccountTab('archived')
            setPage(0)
          }}
        >
          Archived
        </button>
      </div>

      {archiveError && <p role="alert">{archiveError}</p>}

      {memberId !== null && accountTab === 'active' && (
        <details className="account-manual-add">
          <form onSubmit={addAccount}>
            <label htmlFor="linkedin-profile-link">LinkedIn profile URL</label>
            <input
              id="linkedin-profile-link"
              type="url"
              value={profileLink}
              onChange={(event) => setProfileLink(event.target.value)}
              placeholder="https://www.linkedin.com/in/your-profile/"
              required
              disabled={saving}
            />
            <button type="submit" disabled={saving || accounts === null}>
              {saving ? 'Adding…' : 'Add account'}
            </button>
            {formError && <p role="alert">{formError}</p>}
          </form>
        </details>
      )}

      {editingAccount && (
        <form key={editingAccount.id} onSubmit={saveDetails}>
          <label htmlFor="account-name">Name</label>
          <input
            id="account-name"
            name="display_name"
            defaultValue={
              editingAccount.display_name ===
              parseProfileLink(editingAccount.profile_url)?.displayName
                ? ''
                : editingAccount.display_name
            }
            required
          />

          <label htmlFor="account-avatar">Avatar URL</label>
          <input
            id="account-avatar"
            name="avatar_url"
            type="url"
            defaultValue={editingAccount.avatar_url ?? ''}
          />

          <label htmlFor="account-location">Location</label>
          <input
            id="account-location"
            name="location"
            defaultValue={editingAccount.location ?? ''}
          />

          <label htmlFor="account-headline">Headline</label>
          <input
            id="account-headline"
            name="headline"
            defaultValue={editingAccount.headline ?? ''}
          />

          <label htmlFor="account-connections">Connections</label>
          <input
            id="account-connections"
            name="connection_count"
            defaultValue={editingAccount.connection_count ?? ''}
          />

          <button type="submit" disabled={savingDetails || deletingId !== null}>
            {savingDetails ? 'Saving…' : 'Save details'}
          </button>
          <button
            type="button"
            disabled={savingDetails || deletingId !== null}
            onClick={() => setEditingAccount(null)}
          >
            Cancel
          </button>

          {detailsError && <p role="alert">{detailsError}</p>}
        </form>
      )}

      <p role="status" aria-atomic="true" style={{ marginBlock: '12px' }}>
        Total accounts{' '}
        <strong>{accounts === null || loadError ? '—' : totalAccounts.toLocaleString()}</strong>
      </p>
      {loadError && <p role="alert">{loadError}</p>}
      {accounts === null && !loadError && (
        <WorkspaceLoader label="Loading LinkedIn accounts" />
      )}
      {visibleAccounts?.length === 0 && <p>No LinkedIn accounts assigned.</p>}

      {visibleAccounts && visibleAccounts.length > 0 && (
        <div className="linkedin-accounts__table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">No.</th>
                {showUserColumn && <th scope="col">User</th>}
                <th scope="col">Avatar</th>
                <th scope="col">Name</th>
                <th scope="col">Profile link</th>
                <th scope="col">Location</th>
                <th scope="col">Headline</th>
                <th scope="col">Connections</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>

            <tbody>
              {pagedAccounts?.map((account, index) => {
                const profile = parseProfileLink(account.profile_url)
                const name = account.display_name === profile?.displayName
                  ? 'Details pending'
                  : account.display_name

                return (
                  <tr key={account.id}>
                    <td>{pageStart + index + 1}</td>

                    {showUserColumn && (
                      <td>{memberNamesById[account.member_id] ?? 'Unknown'}</td>
                    )}

                    <td>
                      {account.avatar_url ? (
                        <img src={account.avatar_url} alt="" width={36} height={36} />
                      ) : '—'}
                    </td>
                    <td>{name}</td>
                    <td>
                      {profile ? (
                        <a
                          href={profile.profileUrl}
                          target="_blank"
                          rel="noreferrer"
                          title={account.profile_url}
                          aria-label={`View LinkedIn profile for ${account.display_name} (opens in a new tab)`}
                        >
                          View profile ↗
                        </a>
                      ) : account.profile_url}
                    </td>
                    <td>{account.location ?? '—'}</td>
                    <td>{account.headline ?? '—'}</td>
                    <td>{account.connection_count ?? '—'}</td>
                    <td>
                      <div className="account-row-actions">
                        <button
                          type="button"
                          title="Edit details"
                          aria-label={`Edit details for ${account.display_name}`}
                          disabled={actionInProgress}
                          onClick={() => {
                            setDetailsError('')
                            setEditingAccount(account)
                          }}
                        >
                          <AccountActionIcon action="edit" />
                        </button>

                        {accountTab === 'active' && (
                          <button
                            type="button"
                            title="Archive account"
                            aria-label={`Archive ${account.display_name}`}
                            aria-busy={archivingId === account.id}
                            disabled={actionInProgress}
                            onClick={() => void archiveAccount(account)}
                          >
                            <AccountActionIcon action="archive" />
                          </button>
                        )}

                        {accountTab === 'archived' && (
                          <button
                            type="button"
                            className="account-delete-action"
                            title="Delete permanently"
                            aria-label={`Permanently delete ${account.display_name}`}
                            aria-busy={deletingId === account.id}
                            disabled={actionInProgress}
                            onClick={() => void deleteArchivedAccount(account)}
                          >
                            <AccountActionIcon action="delete" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <TablePagination
        page={currentPage}
        pageSize={pageSize}
        total={totalAccounts}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setPage(0)
          setPageSize(nextSize)
        }}
        label="LinkedIn account pages"
        disabled={actionInProgress || accounts === null || Boolean(loadError)}
      />
    </section>
  )
}