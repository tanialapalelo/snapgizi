// Thin wrappers around the Go API. Every call goes to a relative /api path, so
// the same build works behind the Vite dev proxy and from the Go binary.

export type User = {
  email: string
  timezone: string
}

/** An API error: `code` is the server's snake_case code, `message` is for people. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(path, init)
  if (res.ok) return res
  const body = (await res.json().catch(() => null)) as { error?: string; message?: string } | null
  throw new ApiError(res.status, body?.error ?? 'unknown', body?.message ?? 'Something went wrong.')
}

function postJSON(path: string, body: unknown): Promise<Response> {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** The logged-in user, or null when there is no valid session. */
export async function getMe(signal?: AbortSignal): Promise<User | null> {
  try {
    return (await (await request('/api/me', { signal })).json()) as User
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null
    throw err
  }
}

export async function signUp(email: string, password: string): Promise<User> {
  return (await (await postJSON('/api/auth/signup', { email, password })).json()) as User
}

export async function logIn(email: string, password: string): Promise<User> {
  return (await (await postJSON('/api/auth/login', { email, password })).json()) as User
}

export async function logOut(): Promise<void> {
  await request('/api/auth/logout', { method: 'POST' })
}
