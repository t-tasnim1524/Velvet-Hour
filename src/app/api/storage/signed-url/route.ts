import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { BucketName } from '@/lib/storage';

const ALLOWED_BUCKETS: BucketName[] = [
  'profile-images',
  'memory-photos',
  'letter-images',
  'letter-audio',
  'voice-recordings',
  'dream-destination-images',
  'live-moments',
  'future-home-images',
];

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
    const bucket = body.bucket as BucketName;
    const path = typeof body.path === 'string' ? body.path : '';

    if (!ALLOWED_BUCKETS.includes(bucket) || !path) {
      return NextResponse.json({ error: 'Invalid storage request' }, { status: 400 });
    }

    // Verify user has access to this path prefix (couple_space_id or user_<uid>)
    const prefix = path.split('/')[0];
    if (prefix !== `user_${user.id}`) {
      const { data: membership } = await supabase
        .from('couple_members')
        .select('couple_space_id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!membership || membership.couple_space_id !== prefix) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, 3600);

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || 'Unable to sign URL' },
        { status: 400 }
      );
    }

    return NextResponse.json({ signedUrl: data.signedUrl });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to sign URL' },
      { status: 500 }
    );
  }
}
