import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const ERROR_MAP: Record<string, { status: number; message: string }> = {
  UNAUTHORIZED: { status: 401, message: 'Please sign in first to accept this invitation.' },
  ALREADY_IN_COUPLE_SPACE: {
    status: 409,
    message: 'Your account is already connected to a Couple Space.',
  },
  INVALID_INVITATION: {
    status: 404,
    message: 'This invitation link or code is invalid.',
  },
  INVITATION_NOT_PENDING: {
    status: 409,
    message: 'This invitation has already been used or revoked.',
  },
  INVITATION_EXPIRED: {
    status: 410,
    message: 'This invitation has expired. Ask your partner for a new link.',
  },
  SPACE_ALREADY_FULL: {
    status: 409,
    message: 'This Couple Space already has two partners connected.',
  },
};

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: 'Please sign in first to accept this invitation.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const token = typeof body.token === 'string' ? body.token.trim() : null;
    const inviteCode =
      typeof body.inviteCode === 'string' ? body.inviteCode.trim() : null;

    if (!token && !inviteCode) {
      return NextResponse.json(
        { error: 'Invitation token or code is required.' },
        { status: 400 }
      );
    }

    const { data, error } = await supabase.rpc('accept_couple_invitation', {
      p_token: token,
      p_invite_code: inviteCode,
    });

    if (error) {
      const matched = Object.keys(ERROR_MAP).find((key) =>
        error.message.includes(key)
      );
      if (matched) {
        const mapped = ERROR_MAP[matched];
        return NextResponse.json(
          {
            error: mapped.message,
            alreadyMember: matched === 'ALREADY_IN_COUPLE_SPACE',
            redirectTo:
              matched === 'ALREADY_IN_COUPLE_SPACE' ? '/dashboard' : undefined,
          },
          { status: mapped.status }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Verify membership is readable under RLS before instructing redirect
    const { data: verifiedMembership, error: verifyErr } = await supabase
      .from('couple_members')
      .select('couple_space_id, role')
      .eq('user_id', user.id)
      .maybeSingle();

    if (verifyErr || !verifiedMembership) {
      return NextResponse.json(
        {
          error:
            verifyErr?.message ||
            'Invitation accepted, but membership verification failed.',
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ...data,
      couple_space_id: verifiedMembership.couple_space_id,
      role: verifiedMembership.role,
      redirectTo: '/dashboard',
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to accept invite' },
      { status: 500 }
    );
  }
}
