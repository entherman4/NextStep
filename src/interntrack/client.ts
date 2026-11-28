import { getAuthToken } from 'deepspace'

export async function callAction<T>(name: string, params: Record<string, unknown> = {}): Promise<T> {
  const token = await getAuthToken()
  if (!token) throw new Error('Sign in again to continue.')
  const response = await fetch(`/api/actions/${name}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(45000),
  })
  const result = await response.json().catch(() => null) as { success?: boolean; data?: T; error?: string } | null
  if (!response.ok || !result?.success) throw new Error(result?.error ?? 'Something went wrong. Please try again.')
  return result.data as T
}

export function message(error: unknown) {
  if (error instanceof DOMException && error.name === 'TimeoutError') return 'That request timed out. Please try again.'
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}
