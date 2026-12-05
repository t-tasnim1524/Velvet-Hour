import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import type { TimeCapsuleDetail } from '@/types/database';

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data, error } = await supabase.rpc('open_time_capsule', {
      p_capsule_id: id,
    });

    if (error || !data) {
      if (error?.message.includes('TIME_CAPSULE_LOCKED')) {
        return NextResponse.json(
          {
            error:
              'This Time Capsule is safely sealed until its unlock date arrives.',
          },
          { status: 403 }
        );
      }
      if (error?.message.includes('FORBIDDEN')) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      return NextResponse.json(
        { error: error?.message || 'Unable to open Time Capsule.' },
        { status: 400 }
      );
    }

    const result = data as {
      capsule: TimeCapsuleDetail;
      newly_notified?: boolean;
    };

    if (result.newly_notified) {
      const targets = await getCoupleNotificationTargets(
        supabase,
        result.capsule.couple_space_id,
        user.id
      );
      await sendCoupleNotifications({
        supabase,
        spaceId: result.capsule.couple_space_id,
        recipientUserIds: targets.memberIds,
        type: 'time_capsule_unlocked',
        title: 'Time Capsule Unlocked ✨',
        body: `“${result.capsule.title}” (${result.capsule.occasion}) is ready to read together.`,
        link: '/time-capsule',
        pushTag: `capsule-unlocked-${result.capsule.id}`,
        skipDbInsert: true,
      });
    }

    return NextResponse.json({ capsule: result.capsule });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to open Time Capsule.',
      },
      { status: 500 }
    );
  }
}
