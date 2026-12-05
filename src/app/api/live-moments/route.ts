import { NextResponse } from 'next/server';
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
} from '@/lib/supabase/server';
import { isValidIanaTimezone } from '@/lib/timezone';
import { liveMomentPublishSchema } from '@/lib/validation';
import { isWebPushConfigured, sendWebPushToUser } from '@/lib/web-push';
import type { LiveMoment } from '@/types/database';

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

    const [{ data: momentsData, error }, { data: promptsData }, { data: prefsData }] =
      await Promise.all([
        supabase
          .from('live_moments')
          .select('*')
          .eq('couple_space_id', membership.couple_space_id)
          .order('created_at', { ascending: false })
          .limit(60),
        supabase
          .from('live_moment_prompts')
          .select('*')
          .eq('couple_space_id', membership.couple_space_id)
          .order('hour_slot', { ascending: false })
          .limit(48),
        supabase
          .from('live_moment_preferences')
          .select('*')
          .eq('couple_space_id', membership.couple_space_id),
      ]);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const moments = await Promise.all(
      ((momentsData as LiveMoment[]) ?? []).map(async (m) => {
        const { data: signed } = await supabase.storage
          .from('live-moments')
          .createSignedUrl(m.storage_path, 3600);
        return {
          ...m,
          signed_url: signed?.signedUrl ?? null,
        };
      })
    );

    return NextResponse.json({
      moments,
      prompts: promptsData ?? [],
      preferences: prefsData ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to fetch Live Moments.',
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
    const parsed = liveMomentPublishSchema.safeParse({
      storagePath: body.storagePath,
      mimeType: body.mimeType || 'image/jpeg',
      uploaderTimezone: body.uploaderTimezone || 'UTC',
      localTimeLabel: body.localTimeLabel || '',
      caption: body.caption || '',
      hourSlot: body.hourSlot || undefined,
      clientUploadId: body.clientUploadId || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid Live Moment metadata.',
        },
        { status: 400 }
      );
    }

    if (!isValidIanaTimezone(parsed.data.uploaderTimezone)) {
      return NextResponse.json(
        { error: 'Invalid uploader timezone.' },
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

    const fileNamePart = parsed.data.storagePath.slice(spacePrefix.length);
    const { data: listed, error: listErr } = await supabase.storage
      .from('live-moments')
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
            'Captured photo could not be verified in private storage. Please retry.',
        },
        { status: 400 }
      );
    }

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'publish_live_moment',
      {
        p_storage_path: parsed.data.storagePath,
        p_mime_type: parsed.data.mimeType,
        p_uploader_timezone: parsed.data.uploaderTimezone,
        p_local_time_label: parsed.data.localTimeLabel,
        p_caption: parsed.data.caption,
        p_hour_slot: parsed.data.hourSlot ?? null,
        p_client_upload_id: parsed.data.clientUploadId ?? null,
      }
    );

    if (rpcError || !rpcData) {
      return NextResponse.json(
        {
          error: rpcError?.message || 'Could not publish Live Moment.',
        },
        { status: 400 }
      );
    }

    const result = rpcData as {
      moment: LiveMoment;
      duplicate?: boolean;
      notified?: boolean;
    };

    if (
      result.notified &&
      !result.duplicate &&
      isWebPushConfigured() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      try {
        const { data: partnerRow } = await supabase
          .from('couple_members')
          .select('user_id')
          .eq('couple_space_id', membership.couple_space_id)
          .neq('user_id', user.id)
          .maybeSingle();

        if (partnerRow?.user_id) {
          const adminClient = createAdminSupabaseClient();
          await sendWebPushToUser(adminClient, partnerRow.user_id, {
            title: 'New Live Moment 📸',
            body: `Your partner just shared a snapshot (${
              parsed.data.localTimeLabel || parsed.data.uploaderTimezone
            }).`,
            url: '/live-moments',
            tag: `live-moment-shared-${result.moment.id}`,
          });
        }
      } catch {
        // Non-fatal: in-app notification & Realtime delivery already succeeded
      }
    }

    const { data: signed } = await supabase.storage
      .from('live-moments')
      .createSignedUrl(result.moment.storage_path, 3600);

    return NextResponse.json(
      {
        moment: {
          ...result.moment,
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
          err instanceof Error
            ? err.message
            : 'Unable to publish Live Moment.',
      },
      { status: 500 }
    );
  }
}
