// Thin wrappers around the Go API. Every call goes to a relative /api path, so
// the same build works behind the Vite dev proxy and from the Go binary.

export type Health = {
  status: 'ok' | 'degraded'
  database: 'up' | 'down'
}

export async function getHealth(signal?: AbortSignal): Promise<Health> {
  const res = await fetch('/api/health', { signal })
  if (!res.ok && res.status !== 503) {
    throw new Error(`health check failed: ${res.status}`)
  }
  return (await res.json()) as Health
}
