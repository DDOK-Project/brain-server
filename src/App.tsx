import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Session } from '@supabase/supabase-js'
import Dashboard from './pages/Dashboard/Dashboard'
import User from './pages/User/User'
import SignIn from './pages/SignIn/SignIn'
import Account from './pages/Account/Account'
import MemberTabs from './pages/Dashboard/components/MemberTabs'
import Candidate from './pages/Candidate/Candidate'
import DailyReport from './pages/DailyReport/DailyReport'
import Gmail from './pages/Gmail/Gmail'
import Profile, { avatarBucket, getAvatarPath } from './pages/Profile/Profile'
import WorkspaceLoader from './components/WorkspaceLoader'
import { supabase } from './lib/supabase'
import './App.css'
import './responsive.css'

type WorkspaceRole = 'admin' | 'member'
type WorkspaceUser = Session['user']

const navigation = [
  { page: 'Dashboard', icon: '▦' },
  { page: 'User', icon: '♙' },
  { page: 'Account', icon: '▤' },
  { page: 'Candidate', icon: '◎' },
  { page: 'Gmail', icon: '✉' },
  { page: 'Daily Report', icon: '▧' },
] as const

type WorkspacePage = (typeof navigation)[number]['page'] | 'My profile'

const teamMembers = [
  { id: 1, name: 'Modi', supabaseId: '7e950ffd-b4cc-45b6-b6ef-a7cde3ef9166' },
  { id: 2, name: 'DDOK', supabaseId: 'eba4e432-3e27-4b4b-a972-14e23710b091' },
  { id: 3, name: 'Hammer', supabaseId: 'eeb2b376-33c8-4c5f-ba1b-06dc4b7a54a3' },
  { id: 4, name: 'SOD', supabaseId: '96b5ff9c-d4da-4607-b373-bc743b8f0be2' },
  { id: 5, name: 'Orion', supabaseId: '1338d2cb-9371-4d30-8f77-7b9a01925c03' },
  { id: 6, name: 'Hong', supabaseId: 'e044e0f9-8c9a-43ce-bb23-c61dda991b25' },
  { id: 7, name: '冲冲冲', supabaseId: '04d939aa-5933-4d97-a0f3-4b0abe4a1b71' },
]

const memberNamesById: Record<string, string> = Object.fromEntries(
  teamMembers.map((member) => [member.supabaseId, member.name]),
)

function ThemeToggle({
  dark,
  onToggle,
}: {
  dark: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      className="workspace-theme-toggle"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={onToggle}
    >
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
    </button>
  )
}

function LogoutIcon() {
  return (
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
      <path d="M10 17l5-5-5-5m5 5H3m13-8h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
    </svg>
  )
}

function Workspace({
  role,
  user,
  name,
  dark,
  onToggleTheme,
}: {
  role: WorkspaceRole
  user: WorkspaceUser
  name: string
  dark: boolean
  onToggleTheme: () => void
}) {
  const isAdmin = role === 'admin'
  const [activePage, setActivePage] = useState<WorkspacePage>('Dashboard')
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const [avatar, setAvatar] = useState<{ path: string; url: string } | null>(null)
  const [failedAvatarUrl, setFailedAvatarUrl] = useState('')

  const savedName = user.user_metadata.display_name
  const profileName = (typeof savedName === 'string' ? savedName.trim() : '') || name
  const initial = Array.from(profileName.trim())[0]?.toLocaleUpperCase() ?? '?'
  const avatarPath = getAvatarPath(user)
  const avatarRevision: unknown = user.user_metadata.avatar_revision
  const avatarUrl = avatar?.path === avatarPath ? avatar.url : ''

  useEffect(() => {
    if (!avatarPath) return

    let cancelled = false

    async function loadAvatar() {
      try {
        const { data, error } = await supabase.storage
          .from(avatarBucket)
          .createSignedUrl(avatarPath, 3600)

        if (!cancelled && !error && data?.signedUrl) {
          setAvatar({ path: avatarPath, url: data.signedUrl })
        }
      } catch {
        // The header can display the user's initial.
      }
    }

    void loadAvatar()
    const refresh = window.setInterval(() => void loadAvatar(), 50 * 60 * 1000)

    return () => {
      cancelled = true
      window.clearInterval(refresh)
    }
  }, [avatarPath, avatarRevision])

  async function handleSignOut() {
    setIsSigningOut(true)
    setSignOutError('')

    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) setSignOutError(error.message)
    } catch {
      setSignOutError('Could not log out. Try again.')
    } finally {
      setIsSigningOut(false)
    }
  }

  const scopedMemberId = isAdmin
    ? selectedMemberId === null
      ? null
      : teamMembers.find((member) => member.id === selectedMemberId)?.supabaseId
    : user.id

  const scopeKey = scopedMemberId ?? (scopedMemberId === null ? 'all' : 'unlinked')

  const memberTabs = isAdmin && (
    <MemberTabs
      teamMembers={teamMembers}
      selectedMemberId={selectedMemberId}
      onSelectMember={setSelectedMemberId}
    />
  )

  return (
    <div className="workspace">
      <aside>
        <div className="workspace-logo">
          {/* <span className="workspace-mark" aria-hidden="true"> */}
            <img
              className="team-workspace-logo"
              src={`${import.meta.env.BASE_URL}team-workspace-logo.png`}
              alt=""
              width={36}
              height={36}
            />
          {/* </span> */}
          2M Rich
        </div>

        <nav aria-label="Workspace navigation">
          <ul>
            {navigation.map(({ page, icon }) => {
              if (page === 'User' && !isAdmin) return null

              return (
                <li key={page}>
                  <button
                    type="button"
                    aria-pressed={activePage === page}
                    onClick={() => setActivePage(page)}
                  >
                    <span className="nav-icon" aria-hidden="true">{icon}</span>
                    {page}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      </aside>

      <main>
        <header className="workspace-header">
          <h1>{activePage}</h1>

          <div className="workspace-session workspace-session--refined">
            <button
              type="button"
              className="workspace-profile-button"
              aria-label={`Open my profile, ${profileName}`}
              aria-current={activePage === 'My profile' ? 'page' : undefined}
              title="My profile"
              onClick={() => setActivePage('My profile')}
            >
              <span className="workspace-identity__avatar" aria-hidden="true">
                {avatarUrl && failedAvatarUrl !== avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt=""
                    width={32}
                    height={32}
                    style={{ borderRadius: '50%', objectFit: 'cover' }}
                    onError={() => setFailedAvatarUrl(avatarUrl)}
                  />
                ) : initial}
              </span>
              <strong className="workspace-identity__name">{profileName}</strong>
            </button>

            <div className="workspace-session-actions">
              <ThemeToggle dark={dark} onToggle={onToggleTheme} />
              <button
                className="logout-button workspace-icon-button"
                type="button"
                onClick={handleSignOut}
                disabled={isSigningOut}
                aria-label={isSigningOut ? 'Logging out' : 'Log out'}
                title="Log out"
              >
                <LogoutIcon />
              </button>
            </div>
          </div>
        </header>

        {signOutError && <p role="alert">{signOutError}</p>}

        {activePage === 'Dashboard' && (
          <Dashboard
            teamMembers={teamMembers}
            selectedMemberId={selectedMemberId}
            onSelectMember={setSelectedMemberId}
            isAdmin={isAdmin}
            userId={user.id}
          />
        )}

        {isAdmin && activePage === 'User' && (
          <div className="workspace-user-page">
            <User teamMembers={teamMembers} />
          </div>
        )}

        {activePage === 'Account' && (
          <section className="dashboard-panel">
            {memberTabs}
            <Account key={scopeKey} memberId={scopedMemberId} memberNamesById={memberNamesById}/>
          </section>
        )}

        {activePage === 'Candidate' && (
          <section className="dashboard-panel">
            {memberTabs}
            <Candidate
              key={scopeKey}
              memberId={scopedMemberId}
              memberNamesById={memberNamesById}
            />
          </section>
        )}

        {activePage === 'Daily Report' && (
          <section className="dashboard-panel">
            <DailyReport
              memberId={isAdmin ? null : user.id}
              canSubmit={!isAdmin}
              memberNamesById={memberNamesById}
            />
          </section>
        )}

        {activePage === 'Gmail' && (
          <section className="dashboard-panel">
            {memberTabs}
            <Gmail
              key={scopeKey}
              memberId={scopedMemberId}
              memberNamesById={memberNamesById}
            />
          </section>
        )}

        {activePage === 'My profile' && (
          <Profile
            user={user}
            onAvatarSaved={(path, url) => setAvatar({ path, url })}
          />
        )}
      </main>
    </div>
  )
}

function SignedInWorkspace({
  user,
  dark,
  onToggleTheme,
}: {
  user: WorkspaceUser
  dark: boolean
  onToggleTheme: () => void
}) {
  const userId = user.id
  const [profile, setProfile] = useState<{ name: string; role: WorkspaceRole } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function loadRole() {
      try {
        const { data, error } = await supabase
          .from('team_members')
          .select('name, role')
          .eq('id', userId)
          .maybeSingle()

        if (cancelled) return
        if (error) throw error

        if (data?.role !== 'admin' && data?.role !== 'member') {
          setError('This login has no workspace role. Ask an admin to check your membership.')
          return
        }

        setProfile({ name: data.name, role: data.role })
      } catch {
        if (!cancelled) {
          setError('Could not load your workspace role. Refresh to try again.')
        }
      }
    }

    void loadRole()
    return () => { cancelled = true }
  }, [userId])

  if (error) {
    return (
      <main>
        <p role="alert">{error}</p>
        <ThemeToggle dark={dark} onToggle={onToggleTheme} />
        <button type="button" onClick={() => void supabase.auth.signOut({ scope: 'local' })}>
          Log out
        </button>
      </main>
    )
  }

  if (!profile) return <WorkspaceLoader fullPage label="Loading workspace access" />

  return (
    <Workspace
      role={profile.role}
      user={user}
      name={profile.name}
      dark={dark}
      onToggleTheme={onToggleTheme}
    />
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('team-workspace-theme') === 'dark'
    } catch {
      return false
    }
  })
  const switchingTheme = useRef(false)

  useEffect(() => {
    const theme = dark ? 'dark' : 'light'
    document.documentElement.dataset.workspaceTheme = theme

    try {
      localStorage.setItem('team-workspace-theme', theme)
    } catch {
      // The theme still applies for the current page.
    }
  }, [dark])

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })

    return () => data.subscription.unsubscribe()
  }, [])

  function toggleTheme() {
    if (switchingTheme.current) return

    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      typeof document.startViewTransition !== 'function'
    ) {
      setDark((current) => !current)
      return
    }

    switchingTheme.current = true
    const root = document.documentElement
    root.classList.add('workspace-theme-transition')

    function finishTransition() {
      root.classList.remove('workspace-theme-transition')
      switchingTheme.current = false
    }

    const transition = document.startViewTransition(() => {
      flushSync(() => setDark((current) => !current))
    })

    void transition.finished.then(finishTransition, finishTransition)
  }

  if (session === undefined) return <WorkspaceLoader fullPage label="Checking sign-in" />
  if (session === null) return <SignIn />

  return (
    <SignedInWorkspace
      key={session.user.id}
      user={session.user}
      dark={dark}
      onToggleTheme={toggleTheme}
    />
  )
}