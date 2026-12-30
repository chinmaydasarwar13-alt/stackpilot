import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import {
  ApiError,
  authApi,
  environmentsApi,
  labsApi,
  setOnUnauthorized,
} from '../lib/apiClient';
import { useCloudStore } from '../engine/cloudStore';
import { AuthModal } from '../components/auth/AuthModal';
import { DashboardPage } from '../pages/DashboardPage';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Phase 1 Frontend–Backend Integration (apiClient + store + UI)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    setOnUnauthorized(null);
    localStorage.clear();
    useCloudStore.setState({
      user: null,
      authLoading: false,
      sessionChecked: false,
      remoteEnvironments: [],
      envLoading: false,
      envError: null,
      authModalOpen: false,
      authPromptReason: null,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    setOnUnauthorized(null);
    vi.restoreAllMocks();
  });

  it('always sends credentials: "include" and attaches Idempotency-Key on environment create', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      jsonResponse({
        environment: {
          id: 'env-1',
          name: 'vpc-dev',
          region: 'us-east-1',
          createdAt: '2026-12-30T00:00:00.000Z',
          updatedAt: '2026-12-30T00:00:00.000Z',
          stateJson: {},
          resources: [],
          _count: { resources: 0 },
        },
      }, 201)
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    await environmentsApi.create({ name: 'vpc-dev', region: 'us-east-1', stateJson: {} });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/environments');
    expect(init.credentials).toBe('include');
    expect(init.method).toBe('POST');
    expect(init.headers['Idempotency-Key']).toMatch(/^env-/);
  });

  it('fires onUnauthorized on 401 for protected routes but NOT for /api/auth/me', async () => {
    const onUnauth = vi.fn();
    setOnUnauthorized(onUnauth);

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'Authentication required.' }, 401))
      .mockResolvedValueOnce(jsonResponse({ error: 'Authentication required.' }, 401)) as unknown as typeof fetch;

    await expect(authApi.me()).rejects.toMatchObject({ status: 401 });
    expect(onUnauth).not.toHaveBeenCalled();

    await expect(labsApi.listProgress()).rejects.toMatchObject({ status: 401 });
    expect(onUnauth).toHaveBeenCalledTimes(1);
  });

  it('wraps network failures in ApiError(0, ...)', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch;

    let caught: unknown;
    try {
      await environmentsApi.list();
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(0);
    expect((caught as ApiError).message).toMatch(/Unable to reach StackPilot API/i);
  });

  it('never persists user or session tokens into localStorage', async () => {
    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/auth/login') {
        return jsonResponse({
          user: {
            id: 'u-1',
            name: 'Ada Lovelace',
            email: 'ada@stackpilot.dev',
            role: 'LEARNER',
            createdAt: '2026-12-30T00:00:00.000Z',
          },
        });
      }
      if (url.startsWith('/api/labs/progress')) {
        return jsonResponse({ items: [] });
      }
      if (url === '/api/environments' || url.startsWith('/api/environments?')) {
        return jsonResponse({ mode: 'offset', items: [], limit: 50, hasMore: false, nextCursor: null });
      }
      return jsonResponse({});
    }) as unknown as typeof fetch;

    const res = await useCloudStore.getState().loginAccount('ada@stackpilot.dev', 'StrongPass123!');
    expect(res.ok).toBe(true);
    expect(useCloudStore.getState().user?.email).toBe('ada@stackpilot.dev');

    const raw = localStorage.getItem('cloudlab-sim-state-v1') ?? '';
    expect(raw).not.toContain('ada@stackpilot.dev');
    expect(raw).not.toContain('"user"');
    expect(raw).not.toContain('sessionToken');
  });

  it('restores session via GET /api/auth/me and clears user on session expiry', async () => {
    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/auth/me') {
        return jsonResponse({
          user: {
            id: 'u-2',
            name: 'Grace Hopper',
            email: 'grace@stackpilot.dev',
            role: 'INSTRUCTOR',
            createdAt: '2026-12-30T00:00:00.000Z',
          },
        });
      }
      if (url === '/api/environments' || url.startsWith('/api/environments?')) {
        return jsonResponse({ mode: 'offset', items: [], limit: 50, hasMore: false, nextCursor: null });
      }
      if (url.startsWith('/api/labs/progress')) {
        return jsonResponse({ items: [{ id: 'p-1', labId: 'lab-first-ec2', score: 100, completedAt: '2026-12-30T00:00:00.000Z' }] });
      }
      return jsonResponse({ error: 'Authentication required.' }, 401);
    }) as unknown as typeof fetch;

    await useCloudStore.getState().restoreSession();
    expect(useCloudStore.getState().user?.role).toBe('INSTRUCTOR');
    expect(useCloudStore.getState().progress.completedLabIds).toContain('lab-first-ec2');

    // Simulate expired cookie on subsequent protected call
    await expect(environmentsApi.get('env-missing')).rejects.toMatchObject({ status: 401 });
    expect(useCloudStore.getState().user).toBeNull();
    expect(useCloudStore.getState().authModalOpen).toBe(true);
  });

  it('validates AuthModal inputs and shows backend error on invalid credentials', async () => {
    useCloudStore.setState({ authModalOpen: true });

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(jsonResponse({ error: 'Invalid email or password.' }, 401)) as unknown as typeof fetch;

    render(React.createElement(AuthModal));

    // Switch to sign in mode
    fireEvent.click(screen.getByText('Have an account? Sign in'));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'bad@example.com' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'wrongpass' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign in & sync/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password.');
    });

    // Switch to sign up mode and test password length guard
    fireEvent.click(screen.getByText('Need an account? Sign up'));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New User' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: /Create account & sync progress/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Password must be at least 8 characters.');
    });
  });

  it('gates Admin Console by role on DashboardPage', async () => {
    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.startsWith('/api/admin/audit')) {
        return jsonResponse({ items: [], page: 1, limit: 10, total: 0, totalPages: 1 });
      }
      return jsonResponse({ mode: 'offset', items: [], limit: 50, hasMore: false, nextCursor: null });
    }) as unknown as typeof fetch;

    useCloudStore.setState({
      user: {
        id: 'u-l',
        name: 'Learner User',
        email: 'learner@stackpilot.dev',
        role: 'LEARNER',
        provider: 'email',
        createdAt: '2026-12-30T00:00:00.000Z',
      },
    });

    const { rerender } = render(
      React.createElement(MemoryRouter, null, React.createElement(DashboardPage))
    );
    expect(screen.queryByText('Administration Console')).not.toBeInTheDocument();
    expect(screen.getByText('LEARNER')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('PostgreSQL Cloud Environments')).toBeInTheDocument();
    });

    useCloudStore.setState({
      user: {
        id: 'u-a',
        name: 'Admin User',
        email: 'admin@stackpilot.dev',
        role: 'ADMIN',
        provider: 'email',
        createdAt: '2026-12-30T00:00:00.000Z',
      },
    });

    rerender(React.createElement(MemoryRouter, null, React.createElement(DashboardPage)));
    await waitFor(() => {
      expect(screen.getByText('Administration Console')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Users & Roles' })).toBeInTheDocument();
    });
  });
});
