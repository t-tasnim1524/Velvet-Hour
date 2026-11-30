import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get('token');
    const code = searchParams.get('code');

    if (!token && !code) {
      return NextResponse.json(
        { valid: false, reason: 'MISSING_TOKEN' },
        { status: 400 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc('preview_couple_invitation', {
      p_token: token,
      p_invite_code: code,
    });

    if (error) {
      return NextResponse.json(
        { valid: false, reason: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { valid: false, reason: err instanceof Error ? err.message : 'Error' },
      { status: 500 }
    );
  }
}
