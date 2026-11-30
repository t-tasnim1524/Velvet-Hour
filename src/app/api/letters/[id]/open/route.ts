import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { LetterAttachment } from '@/types/database';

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

    const { data, error } = await supabase.rpc('open_letter', {
      p_letter_id: id,
    });

    if (error) {
      if (error.message.includes('LETTER_LOCKED')) {
        return NextResponse.json(
          { error: 'This letter is still wax-sealed until its unlock date arrives.' },
          { status: 403 }
        );
      }
      if (error.message.includes('FORBIDDEN')) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const attachments = (data.attachments || []) as LetterAttachment[];
    const hydratedAttachments = await Promise.all(
      attachments.map(async (att) => {
        const bucket =
          att.attachment_type === 'audio' ? 'letter-audio' : 'letter-images';
        const { data: signed } = await supabase.storage
          .from(bucket)
          .createSignedUrl(att.storage_path, 3600);
        return {
          ...att,
          signed_url: signed?.signedUrl ?? undefined,
        };
      })
    );

    return NextResponse.json({
      letter: {
        ...data,
        attachments: hydratedAttachments,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to open letter' },
      { status: 500 }
    );
  }
}
