import {
  CloudLabUser,
  RemoteEnvironmentDetail,
  RemoteEnvironmentSummary,
  UserRole,
} from '../types/auth';
import { captureBrowserError } from './sentry';

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

const RAW_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) || '';
export const API_BASE_URL = String(RAW_BASE).replace(/\/+$/, '');

let unauthorizedHandler: (() => void) | null = null;

export function setOnUnauthorized(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipUnauthorizedHook?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, skipUnauthorizedHook = false, headers: customHeaders, ...rest } = options;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'stackpilot',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...((customHeaders as Record<string, string> | undefined) ?? {}),
  };

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      credentials: 'include', // Always send secure HttpOnly session cookies
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Unable to reach StackPilot API server. Verify it is running on port 4000.');
  }

  let data: unknown = null;
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const errMsg =
      (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : null) || `Request failed (${res.status})`;

    if (res.status >= 500) {
      captureBrowserError(new Error(`API ${res.status} on ${path}`), { status: res.status, path });
    }
    if (res.status === 401 && !skipUnauthorizedHook) {
      unauthorizedHandler?.();
    }
    throw new ApiError(res.status, errMsg, data);
  }

  return data as T;
}

function makeIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${rand}`;
}

export const authApi = {
  register: (payload: { name: string; email: string; password: string }) =>
    request<{ user: Omit<CloudLabUser, 'provider'> }>('/api/auth/register', {
      method: 'POST',
      body: payload,
      skipUnauthorizedHook: true,
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ user: Omit<CloudLabUser, 'provider'> }>('/api/auth/login', {
      method: 'POST',
      body: payload,
      skipUnauthorizedHook: true,
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      skipUnauthorizedHook: true,
    }),

  me: () =>
    request<{ user: Omit<CloudLabUser, 'provider'> }>('/api/auth/me', {
      method: 'GET',
      skipUnauthorizedHook: true,
    }),
};

export const environmentsApi = {
  list: (params: { page?: number; limit?: number; cursor?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.page) sp.set('page', String(params.page));
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.cursor) sp.set('cursor', params.cursor);
    const qs = sp.toString();
    return request<{
      mode: 'offset' | 'cursor';
      items: RemoteEnvironmentSummary[];
      page?: number;
      limit: number;
      total?: number;
      totalPages?: number;
      hasMore: boolean;
      nextCursor: string | null;
    }>(`/api/environments${qs ? `?${qs}` : ''}`);
  },

  get: (id: string) =>
    request<{ environment: RemoteEnvironmentDetail }>(`/api/environments/${encodeURIComponent(id)}`),

  create: (
    payload: {
      name: string;
      region: string;
      stateJson: Record<string, unknown>;
      resources?: { service: string; resourceId: string; name: string; status: string }[];
    },
    idempotencyKey = makeIdempotencyKey('env')
  ) =>
    request<{ environment: RemoteEnvironmentDetail }>('/api/environments', {
      method: 'POST',
      body: payload,
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

  update: (
    id: string,
    payload: { name?: string; region?: string; stateJson?: Record<string, unknown> }
  ) =>
    request<{ environment: RemoteEnvironmentSummary }>(
      `/api/environments/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: payload }
    ),

  remove: (id: string) =>
    request<{ ok: boolean; id: string }>(`/api/environments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};

export const labsApi = {
  listProgress: () =>
    request<{ items: { id: string; labId: string; score: number; completedAt: string }[] }>(
      '/api/labs/progress'
    ),

  saveProgress: (payload: { labId: string; score?: number }) =>
    request<{ progress: { id: string; labId: string; score: number; completedAt: string } }>(
      '/api/labs/progress',
      { method: 'POST', body: payload }
    ),
};

export const adminApi = {
  listAudit: (page = 1, limit = 15) =>
    request<{
      items: {
        id: string;
        action: string;
        status: string;
        ip: string | null;
        detail: string | null;
        createdAt: string;
        user: { id: string; email: string; name: string; role: UserRole } | null;
      }[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>(`/api/admin/audit?page=${page}&limit=${limit}`),

  listUsers: (page = 1, limit = 20) =>
    request<{
      items: {
        id: string;
        email: string;
        name: string;
        role: UserRole;
        createdAt: string;
        _count: { environments: number; labProgress: number };
      }[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>(`/api/admin/users?page=${page}&limit=${limit}`),

  updateRole: (userId: string, role: UserRole) =>
    request<{ user: { id: string; email: string; name: string; role: UserRole } }>(
      `/api/admin/users/${encodeURIComponent(userId)}/role`,
      { method: 'PATCH', body: { role } }
    ),
};
