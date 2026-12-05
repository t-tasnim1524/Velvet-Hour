import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { dispatchHourlyLiveMomentReminders } from '@/lib/live-moments/dispatcher';
import { dispatchCoupleFeatureReminders } from '@/lib/couple-reminders';

function isAuthorizedCronRequest(request: Request): {
  authorized: boolean;
  configured: boolean;
} {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (!expectedSecret) {
    return { authorized: false, configured: false };
  }

  const authHeader = request.headers.get('authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const altHeader = request.headers.get('x-cron-secret')?.trim() || '';
  const provided = bearerToken || altHeader;

  if (!provided) {
    return { authorized: false, configured: true };
  }

  const expectedBuf = Buffer.from(expectedSecret, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return { authorized: false, configured: true };
  }

  return {
    authorized: crypto.timingSafeEqual(expectedBuf, providedBuf),
    configured: true,
  };
}

async function handleDispatch(request: Request) {
  const authCheck = isAuthorizedCronRequest(request);
  if (!authCheck.configured) {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured on the server.' },
      { status: 503 }
    );
  }
  if (!authCheck.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const adminClient = createAdminSupabaseClient();
    const [report, featureReminders] = await Promise.all([
      dispatchHourlyLiveMomentReminders(adminClient),
      dispatchCoupleFeatureReminders(adminClient),
    ]);
    return NextResponse.json({ ok: true, report, featureReminders });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Hourly Live Moments dispatch failed.',
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handleDispatch(request);
}

export async function POST(request: Request) {
  return handleDispatch(request);
}
