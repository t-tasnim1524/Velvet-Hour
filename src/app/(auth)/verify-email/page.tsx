'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MailCheck } from 'lucide-react';
import { AuthCardShell } from '@/components/auth/AuthCardShell';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const email = searchParams.get('email') || '';
  const nextPath = searchParams.get('next') || '';
  const { toast } = useToast();
  const [resending, setResending] = useState(false);

  async function handleResend() {
    if (!email || !isSupabaseConfigured()) return;
    setResending(true);
    const supabase = createClient();
    const callbackUrl = nextPath
      ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`
      : `${window.location.origin}/auth/callback`;
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: callbackUrl },
    });
    setResending(false);
    if (error) {
      toast(error.message, 'error');
    } else {
      toast('Verification email sent again.', 'success');
    }
  }

  return (
    <AuthCardShell
      title="Check Your Inbox"
      subtitle="One gentle confirmation before entering."
      footer={
        <Link
          href="/login"
          className="font-body text-body-sm text-heading hover:text-champagne underline underline-offset-4"
        >
          Return to Sign In
        </Link>
      }
    >
      <div className="flex flex-col items-center text-center gap-4 py-2">
        <div className="w-14 h-14 rounded-full bg-sage/15 border border-sage/45 flex items-center justify-center text-sage-accent">
          <MailCheck className="w-7 h-7" />
        </div>
        <p className="font-body text-body-md text-on-surface-variant">
          We sent a verification link to{' '}
          <strong className="text-heading">
            {email || 'your email address'}
          </strong>
          . Click the link inside to confirm your account and begin setting up
          your Couple Space.
        </p>
        {email && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={resending}
            onClick={handleResend}
          >
            Resend Verification Email
          </Button>
        )}
      </div>
    </AuthCardShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface" />}>
      <VerifyEmailInner />
    </Suspense>
  );
}
