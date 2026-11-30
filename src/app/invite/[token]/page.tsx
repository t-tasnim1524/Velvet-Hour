'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Heart,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { VelvetHourLogo } from '@/components/brand/VelvetHourLogo';
import { AmbientGlows } from '@/components/brand/AmbientGlows';
import { Button } from '@/components/ui/Button';
import { LoadingState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

interface InvitePreview {
  valid: boolean;
  reason?: string;
  partner1_name?: string;
  partner2_name?: string;
  relationship_start_date?: string;
  theme?: string;
  expires_at?: string;
}

export default function InviteAcceptancePage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const router = useRouter();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [isAuthed, setIsAuthed] = useState(false);
  const [alreadyInSpace, setAlreadyInSpace] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        if (isSupabaseConfigured()) {
          const supabase = createClient();
          const { data } = await supabase.auth.getUser();
          const authed = Boolean(data.user);
          setIsAuthed(authed);

          if (data.user) {
            const { data: membership } = await supabase
              .from('couple_members')
              .select('couple_space_id')
              .eq('user_id', data.user.id)
              .maybeSingle();
            if (membership) {
              setAlreadyInSpace(true);
            }
          }
        }

        const res = await fetch(
          `/api/couple/invite/preview?token=${encodeURIComponent(token)}`
        );
        const data = (await res.json()) as InvitePreview;
        setPreview(data);
      } catch {
        setPreview({ valid: false, reason: 'NETWORK_ERROR' });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [token]);

  async function goToDashboard() {
    setRedirecting(true);
    try {
      if (isSupabaseConfigured()) {
        const supabase = createClient();
        await supabase.auth.refreshSession();
      }
    } catch {
      // Proceed to server-checked navigation
    }
    router.refresh();
    window.location.assign('/dashboard');
  }

  async function handleAccept() {
    setAcceptError(null);
    setAccepting(true);
    try {
      const res = await fetch('/api/couple/invite/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.alreadyMember) {
          setAlreadyInSpace(true);
          toast('You are already connected to a Couple Space. Opening dashboard...', 'info');
          await goToDashboard();
          return;
        }
        const msg = data.error || 'Could not accept invitation.';
        setAcceptError(msg);
        toast(msg, 'error');
        return;
      }

      toast('Welcome home! You are now connected.', 'success');
      await goToDashboard();
    } catch {
      const msg = 'Network error while accepting invitation. Please try again.';
      setAcceptError(msg);
      toast(msg, 'error');
    } finally {
      setAccepting(false);
    }
  }

  const nextUrl = `/invite/${encodeURIComponent(token)}`;

  return (
    <div className="min-h-screen bg-surface relative px-4 py-10 flex flex-col items-center justify-center">
      <AmbientGlows />

      <div className="relative z-10 w-full max-w-lg flex flex-col gap-6">
        <Link href="/" className="flex items-center justify-center gap-3">
          <VelvetHourLogo size={38} className="text-champagne shrink-0" />
          <span className="font-headline text-headline-md text-heading">
            Velvet Hour
          </span>
        </Link>

        {loading || redirecting ? (
          <LoadingState
            label={
              redirecting
                ? 'Joining your shared sanctuary & opening dashboard...'
                : 'Verifying your secret invitation...'
            }
          />
        ) : alreadyInSpace ? (
          <div className="rounded-xl bg-surface-container/95 backdrop-blur-md border border-champagne/45 p-8 text-center flex flex-col items-center gap-5 shadow-2xl shadow-deep-burgundy/10">
            <CheckCircle2 className="w-10 h-10 text-success" />
            <div className="flex flex-col gap-1.5">
              <h1 className="font-headline text-headline-md text-heading">
                You Are Already Connected
              </h1>
              <p className="font-body text-body-md text-on-surface-variant">
                Your account is already paired with an active Couple Space.
              </p>
            </div>
            <Button
              type="button"
              size="lg"
              icon={<ArrowRight className="w-4 h-4" />}
              onClick={goToDashboard}
              className="w-full"
            >
              Enter Your Dashboard
            </Button>
          </div>
        ) : !preview?.valid ? (
          <div className="rounded-xl bg-surface-container/95 backdrop-blur-md border border-error/40 p-8 text-center flex flex-col items-center gap-4 shadow-2xl shadow-deep-burgundy/10">
            <AlertTriangle className="w-10 h-10 text-error" />
            <h1 className="font-headline text-headline-md text-heading">
              Invitation Unavailable
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              {preview?.reason === 'INVITATION_EXPIRED'
                ? 'This invitation has expired. Ask your partner to generate a fresh link.'
                : preview?.reason === 'SPACE_ALREADY_FULL'
                  ? 'This Couple Space already has both partners connected.'
                  : preview?.reason === 'INVITATION_ALREADY_USED_OR_REVOKED'
                    ? 'This invitation has already been claimed or revoked.'
                    : 'This invitation link is invalid or could not be verified.'}
            </p>
            <Link
              href="/"
              className="rounded-full bg-surface-container-low border border-champagne/45 px-5 py-2 font-label text-label-md text-heading hover:border-champagne"
            >
              Return Home
            </Link>
          </div>
        ) : (
          <div className="rounded-xl bg-surface-container/95 backdrop-blur-md border border-champagne/45 p-8 text-center flex flex-col items-center gap-6 shadow-2xl shadow-deep-burgundy/15">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-deep-burgundy to-burgundy border border-champagne/60 flex items-center justify-center text-champagne shadow-lg">
              <Heart className="w-8 h-8 fill-current" />
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
                Private Invitation
              </span>
              <h1 className="font-display text-headline-lg-mobile sm:text-headline-lg text-heading">
                {preview.partner1_name} has invited you into Velvet Hour
              </h1>
              <p className="font-quote italic text-quote-md text-rose-accent">
                “Your little world is waiting for two.”
              </p>
            </div>

            {preview.relationship_start_date && (
              <div className="inline-flex items-center gap-2 rounded-full bg-sage/15 border border-sage/45 px-4 py-1.5 text-body-sm text-sage-accent">
                <Calendar className="w-4 h-4 text-sage-accent" />
                <span>Together since {preview.relationship_start_date}</span>
              </div>
            )}

            {acceptError && (
              <div className="w-full rounded-lg bg-error/10 border border-error/40 p-3 flex items-start gap-2.5 text-left text-error">
                <AlertTriangle className="w-4 h-4 text-error shrink-0 mt-0.5" />
                <p className="font-body text-body-sm">{acceptError}</p>
              </div>
            )}

            {isAuthed ? (
              <Button
                type="button"
                size="lg"
                loading={accepting}
                icon={<CheckCircle2 className="w-5 h-5" />}
                onClick={handleAccept}
                className="w-full"
              >
                Accept Invitation &amp; Enter Space
              </Button>
            ) : (
              <div className="w-full flex flex-col gap-3 pt-2">
                <p className="font-body text-body-sm text-on-surface-variant">
                  Create an account or sign in to accept this invitation
                  securely.
                </p>
                <Link
                  href={`/signup?next=${encodeURIComponent(nextUrl)}`}
                  className="inline-flex items-center justify-center rounded-full bg-gradient-to-r from-deep-burgundy to-burgundy px-6 py-3 text-warm-ivory border border-champagne/55 font-label text-label-lg hover:border-champagne"
                >
                  Create Account to Join
                </Link>
                <Link
                  href={`/login?next=${encodeURIComponent(nextUrl)}`}
                  className="inline-flex items-center justify-center rounded-full bg-muted-teal px-6 py-3 text-warm-ivory border border-champagne/40 font-label text-label-lg hover:border-champagne"
                >
                  Sign In to Existing Account
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
