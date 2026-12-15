export type Role = 'admin' | 'member'

export interface User {
  id: number
  username: string
  displayName: string
  role: Role
  createdAt: string
}

export interface Category {
  id: number
  name: string
}

export interface Equipment {
  id: number
  categoryId: number
  categoryName: string
  name: string
  inventoryCode: string
  description: string
  active: boolean
  available: boolean
}

export interface Loan {
  id: number
  equipmentId: number
  equipmentName: string
  inventoryCode: string
  borrowerId: number | null
  borrowerName: string
  issuedAt: string
  dueAt: string
  returnedAt: string | null
}

export interface AuditEvent {
  id: string
  occurredAt: string
  actorId: number | null
  actorName: string
  action: string
  entityType: string
  entityId: number | null
  details: Record<string, unknown>
  partition: string
}

export class RequestError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
  }
}

export async function api<T = void>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api' + path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('session-expired'))
    }
    throw new RequestError(response.status, data?.error ?? 'Сервер не смог обработать запрос.')
  }
  if (response.status === 204 || !response.headers.get('Content-Type')?.includes('application/json')) {
    return undefined as T
  }
  return response.json()
}

export function errorText(error: unknown) {
  return error instanceof RequestError ? error.message : 'Не удалось связаться с сервером.'
}
