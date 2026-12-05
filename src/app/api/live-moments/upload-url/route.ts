import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { buildSafeStoragePath, validateUploadFile } from '@/lib/storage';
import { getUtcHourSlot } from '@/lib/timezone';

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
        { error: 'Join or create a Couple Space first.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const fileName =
      typeof body.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim()
        : 'live-moment.jpg';
    const mimeType =
      typeof body.mimeType === 'string' && body.mimeType.trim()
        ? body.mimeType.trim()
        : 'image/jpeg';
    const fileSizeBytes = Number(body.fileSizeBytes || 0);
    const hourSlot =
      typeof body.hourSlot === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}$/.test(body.hourSlot)
        ? body.hourSlot
        : getUtcHourSlot();

    const fileCheck = validateUploadFile('live-moments', {
      name: fileName,
      type: mimeType,
      size: fileSizeBytes,
    });
    if (!fileCheck.valid) {
      return NextResponse.json({ error: fileCheck.error }, { status: 400 });
    }

    // Prevent uploading a second photo into the same hourly window
    const { data: existingMoment } = await supabase
      .from('live_moments')
      .select('id')
      .eq('couple_space_id', membership.couple_space_id)
      .eq('uploaded_by', user.id)
      .eq('hour_slot', hourSlot)
      .maybeSingle();

    if (existingMoment) {
      return NextResponse.json(
        { error: 'You already shared your Live Moment for this hour.' },
        { status: 409 }
      );
    }

    const storagePath = buildSafeStoragePath(
      membership.couple_space_id,
      fileName,
      mimeType
    );

    const { data, error } = await supabase.storage
      .from('live-moments')
      .createSignedUploadUrl(storagePath);

    if (error || !data) {
      return NextResponse.json(
        {
          error:
            error?.message ||
            'Could not prepare private Live Moment upload. Ensure migration 0008_long_distance_features.sql is applied.',
        },
        { status: 400 }
      );
    }

    const clientUploadId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    return NextResponse.json({
      signedUrl: data.signedUrl,
      token: data.token,
      storagePath,
      clientUploadId,
      hourSlot,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to prepare Live Moment upload.',
      },
      { status: 500 }
    );
  }
}
