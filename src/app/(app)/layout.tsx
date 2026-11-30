import React from 'react';
import { requireCoupleContext } from '@/lib/couple-context';
import { AppShell } from '@/components/layout/AppShell';

export const dynamic = 'force-dynamic';

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireCoupleContext();

  return (
    <AppShell
      initialSpace={ctx.space}
      userId={ctx.userId}
      initialUnopenedLetters={ctx.unopenedLettersCount}
      initialNotifications={ctx.unreadNotifications}
    >
      {children}
    </AppShell>
  );
}
