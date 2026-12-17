import { useEffect, useState } from 'react'

/**
 * Cognito managed login (hosted UI) with the OAuth authorization-code + PKCE flow.
 * No SDK: three endpoints (authorize, token, logout). If the VITE_COGNITO_* env vars aren't set,
 * the app runs local-only and sync is hidden.
 */
const DOMAIN = import.meta.env.VITE_COGNITO_DOMAIN as string | undefined
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined
export const API_URL = import.meta.env.VITE_API_URL as string | undefined

export const authConfigured = Boolean(DOMAIN && CLIENT_ID && API_URL)

export type Provider = 'COGNITO' | 'Google' | 'SignInWithApple'

/**
 * Social providers turned on in the user pool (infra `googleSignIn` / `appleSignIn`), e.g.
 * `VITE_COGNITO_PROVIDERS=Google,SignInWithApple`. Email sign-in is always available.
 */
export const socialProviders: Provider[] = (import.meta.env.VITE_COGNITO_PROVIDERS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter((s): s is Provider => s === 'Google' || s === 'SignInWithApple')

interface Tokens {
  idToken: string
  refreshToken?: string
  expiresAt: number
}

const KEY = 'aft.tokens'
const VERIFIER = 'aft.pkce'
const RETURN_TO = 'aft.return'

const redirectUri = () => window.location.origin + window.location.pathname

function b64url(bytes: ArrayBuffer | Uint8Array) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  return btoa(String.fromCharCode(...arr)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function load(): Tokens | undefined {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

function store(t: Tokens | undefined) {
  if (t) localStorage.setItem(KEY, JSON.stringify(t))
  else localStorage.removeItem(KEY)
  window.dispatchEvent(new Event('aft-auth'))
}

/**
 * Sends the browser to Cognito managed login. `signUp` opens the "create account" page instead
 * (email + password, then a verification code). Comes back to the current hash route.
 */
export async function login(provider: Provider = 'COGNITO', opts: { signUp?: boolean } = {}) {
  if (!authConfigured) return
  sessionStorage.setItem(RETURN_TO, window.location.hash)
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  sessionStorage.setItem(VERIFIER, verifier)
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID!,
    redirect_uri: redirectUri(),
    scope: 'openid email profile',
    code_challenge_method: 'S256',
    code_challenge: challenge,
  })
  if (provider !== 'COGNITO') params.set('identity_provider', provider)
  const path = opts.signUp && provider === 'COGNITO' ? 'signup' : 'oauth2/authorize'
  window.location.assign(`${DOMAIN}/${path}?${params}`)
}

/** Cognito rejected the grant (bad code, revoked or expired refresh token): the session is over. */
class RejectedGrant extends Error {}

async function token(body: Record<string, string>): Promise<Tokens> {
  const res = await fetch(`${DOMAIN}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID!, ...body }),
  })
  if (res.status === 400 || res.status === 401) throw new RejectedGrant(`token request rejected: ${res.status}`)
  if (!res.ok) throw new Error(`token request failed: ${res.status}`)
  const j = await res.json()
  return { idToken: j.id_token, refreshToken: j.refresh_token ?? body.refresh_token, expiresAt: Date.now() + j.expires_in * 1000 }
}

/** Call once on startup: finishes a login redirect if there is one. */
export async function handleRedirect() {
  if (!authConfigured) return
  const url = new URL(window.location.href)
  const code = url.searchParams.get('code')
  const error = url.searchParams.get('error')
  if (!code && !error) return
  const verifier = sessionStorage.getItem(VERIFIER)
  for (const k of ['code', 'state', 'error', 'error_description']) url.searchParams.delete(k)
  url.hash = sessionStorage.getItem(RETURN_TO) ?? ''
  sessionStorage.removeItem(RETURN_TO)
  window.history.replaceState(null, '', url.toString())
  if (error) throw new Error(`sign-in cancelled or failed: ${error}`)
  if (!verifier || !code) return
  sessionStorage.removeItem(VERIFIER)
  store(await token({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri() }))
}

export async function getIdToken(): Promise<string | undefined> {
  const t = load()
  if (!t) return undefined
  if (t.expiresAt - 60_000 > Date.now()) return t.idToken
  if (!t.refreshToken) return store(undefined), undefined
  try {
    const next = await token({ grant_type: 'refresh_token', refresh_token: t.refreshToken })
    store(next)
    return next.idToken
  } catch (e) {
    // Only a rejected refresh token ends the session; a network blip keeps it for the next try.
    if (e instanceof RejectedGrant) store(undefined)
    return undefined
  }
}

/** Current user, re-rendering on sign-in and sign-out. */
export function useUser() {
  const [user, setUser] = useState(currentUser)
  useEffect(() => {
    const on = () => setUser(currentUser())
    window.addEventListener('aft-auth', on)
    window.addEventListener('storage', on)
    return () => {
      window.removeEventListener('aft-auth', on)
      window.removeEventListener('storage', on)
    }
  }, [])
  return user
}

export function currentUser(): { email?: string; sub: string } | undefined {
  const t = load()
  if (!t) return undefined
  try {
    const payload = JSON.parse(atob(t.idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return { email: payload.email, sub: payload.sub }
  } catch {
    return undefined
  }
}

/** Signs out of this browser and of Cognito. Local data stays on the device. */
export function logout() {
  store(undefined)
  if (!authConfigured) return
  const params = new URLSearchParams({ client_id: CLIENT_ID!, logout_uri: redirectUri() })
  window.location.assign(`${DOMAIN}/logout?${params}`)
}
