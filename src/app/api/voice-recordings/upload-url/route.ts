import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { buildSafeStoragePath } from '@/lib/storage';
import { voiceUploadInitSchema } from '@/lib/validation';
import { validateVoiceAudioFile } from '@/lib/voice-config';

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

    const body = await request.json();
    const parsed = voiceUploadInitSchema.safeParse({
      fileName: body.fileName,
      mimeType: body.mimeType ?? '',
      fileSizeBytes: Number(body.fileSizeBytes),
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid audio file details.' },
        { status: 400 }
      );
    }

    const fileCheck = validateVoiceAudioFile({
      name: parsed.data.fileName,
      type: parsed.data.mimeType,
      size: parsed.data.fileSizeBytes,
    });

    if (!fileCheck.valid) {
      return NextResponse.json({ error: fileCheck.error }, { status: 400 });
    }

    const storagePath = buildSafeStoragePath(
      membership.couple_space_id,
      parsed.data.fileName,
      fileCheck.resolvedMime
    );

    const { data, error } = await supabase.storage
      .from('voice-recordings')
      .createSignedUploadUrl(storagePath);

    if (error || !data) {
      return NextResponse.json(
        {
          error:
            error?.message ||
            'Could not prepare private voice upload. Ensure migration 0007_your_voice.sql has been applied.',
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
      resolvedMime: fileCheck.resolvedMime,
      clientUploadId,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Unable to initialize upload.',
      },
      { status: 500 }
    );
  }
}
