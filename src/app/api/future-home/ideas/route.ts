import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import { futureHomeIdeaSchema } from '@/lib/validation';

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
        { error: 'Join a Couple Space before adding home ideas.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = futureHomeIdeaSchema.safeParse({
      section: body.section,
      title: body.title,
      description: body.description ?? '',
      personalNotes: body.personalNotes ?? '',
      imagePath: body.imagePath || null,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || 'Invalid Future Home idea.',
        },
        { status: 400 }
      );
    }

    let signedUrl: string | null = null;
    if (parsed.data.imagePath) {
      const prefix = `${membership.couple_space_id}/`;
      if (
        !parsed.data.imagePath.startsWith(prefix) ||
        parsed.data.imagePath.includes('..')
      ) {
        return NextResponse.json(
          { error: 'Forbidden storage path.' },
          { status: 403 }
        );
      }

      const fileName = parsed.data.imagePath.slice(prefix.length);
      const { data: listed, error: listErr } = await supabase.storage
        .from('future-home-images')
        .list(membership.couple_space_id, { limit: 1, search: fileName });

      if (listErr || !listed || !listed.some((item) => item.name === fileName)) {
        return NextResponse.json(
          {
            error:
              'Inspiration photo could not be verified in private storage. Please upload again.',
          },
          { status: 400 }
        );
      }
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('future_home_ideas')
      .insert({
        couple_space_id: membership.couple_space_id,
        created_by: user.id,
        section: parsed.data.section,
        title: parsed.data.title,
        description: parsed.data.description,
        personal_notes: parsed.data.personalNotes,
        image_path: parsed.data.imagePath ?? null,
      })
      .select('*')
      .single();

    if (insertErr || !inserted) {
      return NextResponse.json(
        { error: insertErr?.message || 'Could not save Future Home idea.' },
        { status: 400 }
      );
    }

    if (inserted.image_path) {
      const { data: signed } = await supabase.storage
        .from('future-home-images')
        .createSignedUrl(inserted.image_path, 3600);
      signedUrl = signed?.signedUrl ?? null;
    }

    const targets = await getCoupleNotificationTargets(
      supabase,
      membership.couple_space_id,
      user.id
    );
    if (targets.partnerId) {
      await sendCoupleNotifications({
        supabase,
        spaceId: membership.couple_space_id,
        recipientUserIds: [targets.partnerId],
        type: 'future_home_idea',
        title: inserted.image_path
          ? `${targets.senderName} added a home inspiration photo 📸`
          : `${targets.senderName} shared a Future Home idea 🏡`,
        body: `${inserted.section}: “${inserted.title}”`,
        link: '/future-home',
        pushTag: `future-home-idea-${inserted.id}`,
      });
    }

    return NextResponse.json(
      {
        idea: {
          ...inserted,
          signed_image_url: signedUrl,
          comments: [],
          reactions: [],
          favorites: [],
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to save Future Home idea.',
      },
      { status: 500 }
    );
  }
}
