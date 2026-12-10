import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import './SignIn.css'

export default function SignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem('team-workspace-theme')
      document.documentElement.dataset.workspaceTheme =
        savedTheme === 'dark' ? 'dark' : 'light'
    } catch {
      // Use the current theme if browser storage is unavailable.
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (signingIn) return

    setError('')
    setSigningIn(true)

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })

      if (signInError) {
        setError(
          signInError.code === 'invalid_credentials'
            ? 'The email or password is incorrect.'
            : signInError.message,
        )
      }
    } catch {
      setError('Could not sign in. Check your connection and try again.')
    } finally {
      setSigningIn(false)
    }
  }

  return (
    <main className="workspace-sign-in">
      <section className="sign-in-card" aria-labelledby="sign-in-title">
        <div className="sign-in-brand">
          {/* <span className="sign-in-mark" aria-hidden="true"> */}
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

        <h1 id="sign-in-title">Sign in</h1>
        <p className="sign-in-description">
          Use your workspace email and password.
        </p>

        <form className="sign-in-form" onSubmit={handleSubmit}>
          <div className="sign-in-field">
            <label htmlFor="workspace-email">Email</label>
            <input
              id="workspace-email"
              name="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              readOnly={signingIn}
              required
            />
          </div>

          <div className="sign-in-field">
            <label htmlFor="workspace-password">Password</label>
            <div className="sign-in-password">
              <input
                id="workspace-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                readOnly={signingIn}
                required
              />
              <button
                className="sign-in-password-toggle"
                type="button"
                aria-controls="workspace-password"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {error && (
            <p className="sign-in-error" role="alert">
              {error}
            </p>
          )}

          <button
            className="sign-in-submit"
            type="submit"
            disabled={signingIn}
          >
            {signingIn && <span className="sign-in-spinner" aria-hidden="true" />}
            Sign in
          </button>

          <span className="sign-in-sr-only" role="status">
            {signingIn ? 'Signing in' : ''}
          </span>
        </form>
      </section>
    </main>
  )
}