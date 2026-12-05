import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import { virtualTouchSchema } from '@/lib/validation';

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: membership } = await supabase
      .from('couple_members')
      .select('couple_space_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json({ error: 'No couple space' }, { status: 403 });
    }

    const { data, error } = await supabase
      .from('virtual_touches')
      .select('*')
      .eq('couple_space_id', membership.couple_space_id)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ touches: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to load Virtual Touch history.',
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: membership } = await supabase
      .from('couple_members')
      .select('couple_space_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json(
        { error: 'Join a Couple Space before sending a Virtual Touch.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = virtualTouchSchema.safeParse({
      touchType: body.touchType,
      durationMs: body.durationMs ?? 300,
      message: body.message ?? '',
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid Virtual Touch payload.',
        },
        { status: 400 }
      );
    }

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'send_virtual_touch',
      {
        p_touch_type: parsed.data.touchType,
        p_duration_ms: parsed.data.durationMs,
        p_message: parsed.data.message,
      }
    );

    if (rpcError) {
      if (rpcError.message.includes('RATE_LIMITED_COOLDOWN')) {
        return NextResponse.json(
          {
            error:
              'Take a gentle breath—please wait 2 seconds between touches.',
            retryAfterSeconds: 2,
          },
          { status: 429 }
        );
      }
      if (rpcError.message.includes('RATE_LIMITED_BURST')) {
        return NextResponse.json(
          {
            error:
              'You sent lots of heartbeats this minute! Give it a few seconds before sending more.',
            retryAfterSeconds: 15,
          },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: rpcError.message }, { status: 400 });
    }

    const result = rpcData as {
      touch: Record<string, unknown>;
      notified?: boolean;
      partner_id?: string | null;
      sender_label?: string;
    };

    if (result.notified && result.partner_id) {
      const targets = await getCoupleNotificationTargets(
        supabase,
        membership.couple_space_id,
        user.id
      );
      const senderLabel = result.sender_label || targets.senderName;
      await sendCoupleNotifications({
        supabase,
        spaceId: membership.couple_space_id,
        recipientUserIds: [result.partner_id],
        type: 'virtual_touch',
        title:
          parsed.data.touchType === 'pulse'
            ? `${senderLabel} sent a warm heart pulse ❤️`
            : `${senderLabel} is thinking about you ❤️`,
        body: parsed.data.message
          ? `“${parsed.data.message}”`
          : 'Tap back to feel connected across the distance.',
        link: '/virtual-touch',
        pushTag: `virtual-touch-${membership.couple_space_id}`,
        skipDbInsert: true,
      });
    }

    return NextResponse.json(
      {
        touch: result.touch,
        notified: Boolean(result.notified),
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to send Virtual Touch.',
      },
      { status: 500 }
    );
  }
}
