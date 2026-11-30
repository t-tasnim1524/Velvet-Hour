import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { onboardingSpaceSchema } from '@/lib/validation';

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = onboardingSpaceSchema.safeParse({
      partner1Name: body.partner1Name,
      partner2Name: body.partner2Name,
      relationshipStartDate: body.relationshipStartDate,
      theme: body.theme || 'deep-burgundy',
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid input' },
        { status: 400 }
      );
    }

    const partner1AvatarUrl =
      typeof body.partner1AvatarPath === 'string' && body.partner1AvatarPath
        ? body.partner1AvatarPath
        : null;
    const partner2AvatarUrl =
      typeof body.partner2AvatarPath === 'string' && body.partner2AvatarPath
        ? body.partner2AvatarPath
        : null;

    const { data, error } = await supabase.rpc('create_couple_space', {
      p_partner1_name: parsed.data.partner1Name,
      p_partner2_name: parsed.data.partner2Name,
      p_relationship_start_date: parsed.data.relationshipStartDate,
      p_theme: parsed.data.theme,
      p_partner1_avatar_url: partner1AvatarUrl,
      p_partner2_avatar_url: partner2AvatarUrl,
    });

    if (error) {
      if (error.message.includes('ALREADY_IN_COUPLE_SPACE')) {
        return NextResponse.json(
          {
            error: 'You already belong to an active Couple Space.',
            alreadyMember: true,
            redirectTo: '/dashboard',
          },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Verify membership is readable under RLS before redirecting client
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
            'Couple Space was created, but membership could not be verified yet.',
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        ...data,
        couple_space_id: verifiedMembership.couple_space_id,
        role: verifiedMembership.role,
        redirectTo: '/dashboard',
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create space' },
      { status: 500 }
    );
  }
}
