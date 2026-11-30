import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { voiceRecordingSchema } from '@/lib/validation';
import {
  normalizeWaveformPeaks,
  resolveVoiceMimeType,
} from '@/lib/voice-config';
import type { VoiceRecording } from '@/types/database';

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
      .from('voice_recordings')
      .select('*')
      .eq('couple_space_id', membership.couple_space_id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const rows = (data as VoiceRecording[]) ?? [];
    const signedRows = await Promise.all(
      rows.map(async (row) => {
        const { data: signed } = await supabase.storage
          .from('voice-recordings')
          .createSignedUrl(row.storage_path, 3600);
        return {
          ...row,
          waveform_peaks: normalizeWaveformPeaks(row.waveform_peaks),
          signed_url: signed?.signedUrl ?? null,
        };
      })
    );

    return NextResponse.json({ recordings: signedRows });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to load recordings.',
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
      return NextResponse.json({ error: 'No couple space' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = voiceRecordingSchema.safeParse({
      title: body.title,
      message: body.message ?? '',
      storagePath: body.storagePath,
      mimeType: body.mimeType,
      fileSizeBytes: Number(body.fileSizeBytes),
      durationSeconds: Math.round(Number(body.durationSeconds ?? 0)),
      waveformPeaks: Array.isArray(body.waveformPeaks) ? body.waveformPeaks : [],
      clientUploadId: body.clientUploadId,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid voice recording data.',
        },
        { status: 400 }
      );
    }

    const spacePrefix = `${membership.couple_space_id}/`;
    if (
      !parsed.data.storagePath.startsWith(spacePrefix) ||
      parsed.data.storagePath.includes('..')
    ) {
      return NextResponse.json({ error: 'Forbidden storage path.' }, { status: 403 });
    }

    const resolvedMime = resolveVoiceMimeType({
      type: parsed.data.mimeType,
      name: parsed.data.storagePath,
    });
    if (!resolvedMime) {
      return NextResponse.json(
        { error: 'Unsupported audio MIME type.' },
        { status: 400 }
      );
    }

    // Confirm the audio object exists in the private bucket before saving metadata & notifying partner
    const fileNamePart = parsed.data.storagePath.slice(spacePrefix.length);
    const { data: listed, error: listErr } = await supabase.storage
      .from('voice-recordings')
      .list(membership.couple_space_id, {
        limit: 1,
        search: fileNamePart,
      });

    if (
      listErr ||
      !listed ||
      !listed.some((item) => item.name === fileNamePart)
    ) {
      return NextResponse.json(
        {
          error:
            'Uploaded audio file could not be verified in private storage. Please retry the upload.',
        },
        { status: 400 }
      );
    }

    const peaks = normalizeWaveformPeaks(parsed.data.waveformPeaks);

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'publish_voice_recording',
      {
        p_title: parsed.data.title,
        p_message: parsed.data.message,
        p_storage_path: parsed.data.storagePath,
        p_mime_type: resolvedMime,
        p_file_size_bytes: parsed.data.fileSizeBytes,
        p_duration_seconds: parsed.data.durationSeconds,
        p_waveform_peaks: peaks,
        p_client_upload_id: parsed.data.clientUploadId ?? null,
      }
    );

    if (rpcError || !rpcData) {
      return NextResponse.json(
        {
          error: rpcError?.message || 'Could not save recording metadata.',
        },
        { status: 400 }
      );
    }

    const result = rpcData as {
      recording: VoiceRecording;
      duplicate?: boolean;
      notified?: boolean;
    };

    const { data: signed } = await supabase.storage
      .from('voice-recordings')
      .createSignedUrl(result.recording.storage_path, 3600);

    return NextResponse.json(
      {
        recording: {
          ...result.recording,
          waveform_peaks: normalizeWaveformPeaks(
            result.recording.waveform_peaks
          ),
          signed_url: signed?.signedUrl ?? null,
        },
        duplicate: Boolean(result.duplicate),
        notified: Boolean(result.notified),
      },
      { status: result.duplicate ? 200 : 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to publish recording.',
      },
      { status: 500 }
    );
  }
}
