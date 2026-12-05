import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { sharedSongSchema } from '@/lib/validation';
import {
  buildCanonicalYouTubeUrl,
  buildYouTubeThumbnailUrl,
  extractYouTubeId,
} from '@/lib/youtube';

async function fetchYouTubeOEmbed(videoId: string): Promise<{
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const canonical = buildCanonicalYouTubeUrl(videoId);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`,
      { signal: controller.signal }
    );
    if (!res.ok) return {};
    const json = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    return json;
  } catch {
    return {};
  } finally {
    clearTimeout(timeout);
  }
}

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
      .from('shared_songs')
      .select('*')
      .eq('couple_space_id', membership.couple_space_id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ songs: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Unable to load shared playlist.',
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
        { error: 'Join or create a Couple Space first.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = sharedSongSchema.safeParse({
      youtubeUrl: body.youtubeUrl,
      title: body.title ?? '',
      message: body.message ?? '',
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid YouTube music details.',
        },
        { status: 400 }
      );
    }

    const videoId = extractYouTubeId(parsed.data.youtubeUrl);
    if (!videoId) {
      return NextResponse.json(
        {
          error:
            'Please paste a valid YouTube or YouTube Music link (youtube.com, music.youtube.com, or youtu.be).',
        },
        { status: 400 }
      );
    }

    const oembed = await fetchYouTubeOEmbed(videoId);
    const resolvedTitle =
      parsed.data.title.trim() ||
      oembed.title?.trim() ||
      `Shared Track (${videoId})`;
    const resolvedChannel = oembed.author_name?.trim() || 'YouTube';
    const resolvedThumbnail =
      oembed.thumbnail_url?.trim() || buildYouTubeThumbnailUrl(videoId);

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'add_shared_song',
      {
        p_youtube_url: buildCanonicalYouTubeUrl(videoId),
        p_youtube_video_id: videoId,
        p_title: resolvedTitle.slice(0, 160),
        p_channel_title: resolvedChannel.slice(0, 120),
        p_thumbnail_url: resolvedThumbnail,
        p_message: parsed.data.message,
      }
    );

    if (rpcError || !rpcData) {
      return NextResponse.json(
        {
          error:
            rpcError?.message ||
            'Could not save song. Ensure migration 0008_long_distance_features.sql is applied.',
        },
        { status: 400 }
      );
    }

    const result = rpcData as { song: Record<string, unknown>; notified?: boolean };
    return NextResponse.json(
      {
        song: result.song,
        notified: Boolean(result.notified),
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Unable to add song to Our Music.',
      },
      { status: 500 }
    );
  }
}
