import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    rpc: mockRpc,
    from: mockFrom,
  })),
}));

const mockMiddlewareGetUser = vi.fn();
const mockMiddlewareFrom = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: mockMiddlewareGetUser },
    from: mockMiddlewareFrom,
  })),
}));

import { POST as createSpacePost } from '@/app/api/couple/create/route';
import { POST as acceptInvitePost } from '@/app/api/couple/invite/accept/route';
import { updateSession } from '@/lib/supabase/middleware';

describe('Couple creation & invitation acceptance flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  });

  it('Creator flow: verifies partner_1 membership and returns redirectTo /dashboard', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockRpc.mockResolvedValue({
      data: {
        couple_space_id: 'space-1',
        invite_token: 'tok-123',
        invite_code: 'CODE1234',
        expires_at: '2026-12-07T00:00:00Z',
      },
      error: null,
    });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { couple_space_id: 'space-1', role: 'partner_1' },
            error: null,
          }),
        }),
      }),
    });

    const req = new Request('http://localhost:3000/api/couple/create', {
      method: 'POST',
      body: JSON.stringify({
        partner1Name: 'Tasnim',
        partner2Name: 'Alinur',
        relationshipStartDate: '2024-02-14',
        theme: 'deep-burgundy',
      }),
    });

    const res = await createSpacePost(req);
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.couple_space_id).toBe('space-1');
    expect(json.role).toBe('partner_1');
    expect(json.redirectTo).toBe('/dashboard');
  });

  it('Creator flow: returns alreadyMember and redirectTo /dashboard on 409', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: 'ALREADY_IN_COUPLE_SPACE' },
    });

    const req = new Request('http://localhost:3000/api/couple/create', {
      method: 'POST',
      body: JSON.stringify({
        partner1Name: 'Tasnim',
        partner2Name: 'Alinur',
        relationshipStartDate: '2024-02-14',
        theme: 'deep-burgundy',
      }),
    });

    const res = await createSpacePost(req);
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.alreadyMember).toBe(true);
    expect(json.redirectTo).toBe('/dashboard');
  });

  it('Invited partner flow: verifies partner_2 membership in same space and returns redirectTo /dashboard', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-2' } } });
    mockRpc.mockResolvedValue({
      data: { couple_space_id: 'space-1', role: 'partner_2' },
      error: null,
    });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { couple_space_id: 'space-1', role: 'partner_2' },
            error: null,
          }),
        }),
      }),
    });

    const req = new Request('http://localhost:3000/api/couple/invite/accept', {
      method: 'POST',
      body: JSON.stringify({ token: 'tok-123' }),
    });

    const res = await acceptInvitePost(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.couple_space_id).toBe('space-1');
    expect(json.role).toBe('partner_2');
    expect(json.redirectTo).toBe('/dashboard');
  });

  it('Middleware: redirects paired user away from /onboarding to /dashboard with no-store', async () => {
    mockMiddlewareGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockMiddlewareFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { couple_space_id: 'space-1' },
            error: null,
          }),
        }),
      }),
    });

    const req = new NextRequest('http://localhost:3000/onboarding');
    const res = await updateSession(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/dashboard');
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('Middleware: allows unpaired authenticated user on /onboarding with no-store', async () => {
    mockMiddlewareGetUser.mockResolvedValue({ data: { user: { id: 'user-3' } } });
    mockMiddlewareFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: null,
            error: null,
          }),
        }),
      }),
    });

    const req = new NextRequest('http://localhost:3000/onboarding');
    const res = await updateSession(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
  });
});
