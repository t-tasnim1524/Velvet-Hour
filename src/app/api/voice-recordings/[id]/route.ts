import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function DELETE(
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

    const { data: membership } = await supabase
      .from('couple_members')
      .select('couple_space_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('voice_recordings')
      .select('id, couple_space_id, uploaded_by, storage_path')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Recording not found.' }, { status: 404 });
    }

    if (existing.couple_space_id !== membership.couple_space_id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (existing.uploaded_by !== user.id) {
      return NextResponse.json(
        { error: 'Only the partner who uploaded this recording can delete it.' },
        { status: 403 }
      );
    }

    const { error: deleteErr } = await supabase
      .from('voice_recordings')
      .delete()
      .eq('id', id)
      .eq('uploaded_by', user.id);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 400 });
    }

    await supabase.storage
      .from('voice-recordings')
      .remove([existing.storage_path]);

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Could not delete recording.',
      },
      { status: 500 }
    );
  }
}
