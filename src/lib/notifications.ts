import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { isWebPushConfigured, sendWebPushToUser } from '@/lib/web-push';

export interface CouplePartnerLookup {
  spaceId: string;
  senderName: string;
  memberIds: string[];
  partnerId: string | null;
}

export async function getCoupleNotificationTargets(
  supabase: SupabaseClient,
  spaceId: string,
  senderId: string
): Promise<CouplePartnerLookup> {
  const [{ data: members }, { data: space }] = await Promise.all([
    supabase
      .from('couple_members')
      .select('user_id, role')
      .eq('couple_space_id', spaceId),
    supabase
      .from('couple_spaces')
      .select('partner1_name, partner2_name')
      .eq('id', spaceId)
      .maybeSingle(),
  ]);

  const rows = (members as Array<{ user_id: string; role: string }> | null) ?? [];
  const selfRow = rows.find((r) => r.user_id === senderId);
  const partnerRow = rows.find((r) => r.user_id !== senderId);

  let senderName = 'Your partner';
  if (space) {
    if (selfRow?.role === 'partner_1' && space.partner1_name?.trim()) {
      senderName = space.partner1_name.trim();
    } else if (selfRow?.role === 'partner_2' && space.partner2_name?.trim()) {
      senderName = space.partner2_name.trim();
    }
  }

  return {
    spaceId,
    senderName,
    memberIds: rows.map((r) => r.user_id),
    partnerId: partnerRow?.user_id ?? null,
  };
}

export async function sendCoupleNotifications({
  supabase,
  spaceId,
  recipientUserIds,
  type,
  title,
  body,
  link,
  pushTag,
  skipDbInsert = false,
}: {
  supabase: SupabaseClient;
  spaceId: string;
  recipientUserIds: string[];
  type: string;
  title: string;
  body: string;
  link: string;
  pushTag?: string;
  skipDbInsert?: boolean;
}): Promise<void> {
  const uniqueIds = Array.from(new Set(recipientUserIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  if (!skipDbInsert) {
    const rows = uniqueIds.map((uid) => ({
      user_id: uid,
      couple_space_id: spaceId,
      type,
      title,
      body,
      link,
    }));
    await supabase.from('user_notifications').insert(rows);
  }

  if (isWebPushConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const adminClient = createAdminSupabaseClient();
      await Promise.all(
        uniqueIds.map((uid) =>
          sendWebPushToUser(adminClient, uid, {
            title,
            body,
            url: link,
            tag: pushTag,
          })
        )
      );
    } catch {
      // Non-fatal: DB user_notifications + Realtime alerts already delivered
    }
  }
}
