import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import './Profile.css'

type WorkspaceUser = Session['user']

type ProfileProps = {
  user: WorkspaceUser
  onAvatarSaved: (path: string, url: string) => void
}

type Notice = {
  kind: 'success' | 'error'
  text: string
}

export const avatarBucket = 'workspace-avatars'

const avatarTypes = ['image/jpeg', 'image/png', 'image/webp']
const maxPhotoBytes = 2 * 1024 * 1024

function readText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function getAvatarPath(user: WorkspaceUser): string {
  const ownPath = `${user.id}/avatar`
  return user.user_metadata.avatar_path === ownPath ? ownPath : ''
}

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = readText(error.message)
    if (message) return message
  }

  return 'Could not save your changes. Try again.'
}

export default function Profile({ user, onAvatarSaved }: ProfileProps) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [displayName, setDisplayName] = useState(() => readText(user.user_metadata.display_name))
  const [birthday, setBirthday] = useState(() => readText(user.user_metadata.birthday))
  const [avatarUrl, setAvatarUrl] = useState('')
  const [failedAvatarUrl, setFailedAvatarUrl] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [email, setEmail] = useState(() => user.email ?? '')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const photoInput = useRef<HTMLInputElement>(null)
  const saving = useRef(false)

  const avatarPath = getAvatarPath(user)
  const avatarRevision: unknown = user.user_metadata.avatar_revision

  useEffect(() => {
    if (!avatarPath) return

    let cancelled = false

    async function loadPhoto() {
      try {
        const { data, error } = await supabase.storage
          .from(avatarBucket)
          .createSignedUrl(avatarPath, 3600)

        if (!cancelled && !error && data?.signedUrl) {
          setAvatarUrl(data.signedUrl)
        }
      } catch {
        // The profile form stays available if the photo cannot be loaded.
      }
    }

    void loadPhoto()
    return () => { cancelled = true }
  }, [avatarPath, avatarRevision])

  async function save(
    event: FormEvent<HTMLFormElement>,
    action: () => Promise<string>,
  ) {
    event.preventDefault()
    if (saving.current) return

    saving.current = true
    setBusy(true)
    setNotice(null)

    try {
      setNotice({ kind: 'success', text: await action() })
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) })
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  async function saveProfile() {
    let nextAvatarPath = avatarPath
    let nextAvatarRevision = readText(avatarRevision)

    if (photo) {
      if (!avatarTypes.includes(photo.type) || photo.size > maxPhotoBytes) {
        throw new Error('Choose a JPG, PNG, or WebP image up to 2 MB.')
      }

      nextAvatarPath = `${user.id}/avatar`

      const { error } = await supabase.storage.from(avatarBucket).upload(nextAvatarPath, photo, {
        contentType: photo.type,
        cacheControl: '60',
        upsert: true,
      })

      if (error) throw error
      nextAvatarRevision = new Date().toISOString()
    }

    const { error } = await supabase.auth.updateUser({
      data: {
        display_name: displayName.trim() || null,
        birthday: birthday || null,
        avatar_path: nextAvatarPath || null,
        avatar_revision: nextAvatarRevision || null,
      },
    })

    if (error) throw error

    if (photo) {
      setPhoto(null)
      if (photoInput.current) photoInput.current.value = ''

      const { data, error: previewError } = await supabase.storage
        .from(avatarBucket)
        .createSignedUrl(nextAvatarPath, 3600)
        .catch(() => ({ data: null, error: new Error('Photo preview unavailable') }))

      if (!previewError && data?.signedUrl) {
        setAvatarUrl(data.signedUrl)
        onAvatarSaved(nextAvatarPath, data.signedUrl)
      } else {
        return 'Profile saved. The photo preview is temporarily unavailable.'
      }
    }

    return 'Profile saved.'
  }

  async function saveEmail() {
    const nextEmail = email.trim()

    if (nextEmail.toLowerCase() === user.email?.toLowerCase()) {
      throw new Error('Enter a different email address.')
    }

    const { data, error } = await supabase.auth.updateUser({ email: nextEmail })
    if (error) throw error

    return data.user?.email?.toLowerCase() === nextEmail.toLowerCase()
      ? 'Email updated.'
      : 'Email change requested. Follow the confirmation instructions sent by email.'
  }

  async function savePassword() {
    if (password !== confirmPassword) {
      throw new Error('Passwords do not match.')
    }

    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error

    setPassword('')
    setConfirmPassword('')
    return 'Password updated.'
  }
  const showAvatarPreview = Boolean(avatarUrl && failedAvatarUrl !== avatarUrl)
  return (
    <section
      className={showAvatarPreview
        ? 'profile-settings profile-settings--with-avatar'
        : 'profile-settings'}
      aria-label="My profile settings"
    >
      {notice && (
        <p
          className="profile-settings__notice"
          data-kind={notice.kind}
          role={notice.kind === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      )}

      <form onSubmit={(event) => void save(event, saveProfile)}>
        <fieldset disabled={busy}>
          <legend>Personal information</legend>

          <label>
            Profile photo (optional)
            <input
              ref={photoInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-describedby="profile-photo-help"
              onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
            />
          </label>
          <small id="profile-photo-help">JPG, PNG, or WebP. Up to 2 MB.</small>

          <label>
            Display name (optional)
            <input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              autoComplete="name"
              maxLength={80}
            />
          </label>

          <label>
            Birthday (optional)
            <input
              type="date"
              value={birthday}
              onChange={(event) => setBirthday(event.target.value)}
              autoComplete="bday"
            />
          </label>

          <button type="submit">Save profile</button>
        </fieldset>
      </form>

      <form onSubmit={(event) => void save(event, saveEmail)}>
        <fieldset disabled={busy}>
          <legend>Sign-in email</legend>
          <small>Current email: {user.email || 'Unavailable'}</small>

          <label>
            New email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />
          </label>

          <button type="submit">Update email</button>
        </fieldset>
      </form>

      <form onSubmit={(event) => void save(event, savePassword)}>
        <fieldset disabled={busy}>
          <legend>Password</legend>

          <label>
            New password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>

          <label>
            Confirm new password
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>

          <button type="submit">Update password</button>
        </fieldset>
      </form>
      {showAvatarPreview && (
        <figure className="profile-settings__photo-preview">
          <img
            src={avatarUrl}
            alt="Your current profile photo"
            onError={() => setFailedAvatarUrl(avatarUrl)}
          />
          <figcaption>Current profile photo</figcaption>
        </figure>
      )}
    </section>
  )
}