import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { letterSchema } from '@/lib/validation';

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

    // Explicitly select metadata ONLY; never expose locked letter content in list response
    const { data, error } = await supabase
      .from('letters')
      .select(
        'id, couple_space_id, created_by, title, category, envelope_color, unlock_date, is_opened, opened_at, opened_by, created_at, updated_at'
      )
      .eq('couple_space_id', membership.couple_space_id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ letters: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch letters' },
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
    const parsed = letterSchema.safeParse({
      title: body.title,
      category: body.category,
      envelopeColor: body.envelopeColor || '#4A080C',
      content: body.content,
      unlockDate: body.unlockDate || null,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid letter data' },
        { status: 400 }
      );
    }

    const { data: inserted, error } = await supabase
      .from('letters')
      .insert({
        couple_space_id: membership.couple_space_id,
        created_by: user.id,
        title: parsed.data.title,
        category: parsed.data.category,
        envelope_color: parsed.data.envelopeColor,
        content: parsed.data.content,
        unlock_date: parsed.data.unlockDate
          ? new Date(parsed.data.unlockDate).toISOString()
          : null,
      })
      .select(
        'id, couple_space_id, created_by, title, category, envelope_color, unlock_date, is_opened, opened_at, opened_by, created_at, updated_at'
      )
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (Array.isArray(body.attachments) && body.attachments.length > 0) {
      const rows = body.attachments.map(
        (att: {
          attachment_type: 'image' | 'audio';
          storage_path: string;
          duration_seconds?: number | null;
        }) => ({
          letter_id: inserted.id,
          couple_space_id: membership.couple_space_id,
          attachment_type: att.attachment_type,
          storage_path: att.storage_path,
          duration_seconds: att.duration_seconds ?? null,
        })
      );
      await supabase.from('letter_attachments').insert(rows);
    }

    return NextResponse.json({ letter: inserted }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create letter' },
      { status: 500 }
    );
  }
}
