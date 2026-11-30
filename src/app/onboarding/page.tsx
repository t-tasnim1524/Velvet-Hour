'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Camera,
  Check,
  Sparkles,
  KeyRound,
  LogOut,
  AlertTriangle,
} from 'lucide-react';
import { VelvetHourLogo } from '@/components/brand/VelvetHourLogo';
import { AmbientGlows } from '@/components/brand/AmbientGlows';
import { Button } from '@/components/ui/Button';
import { LoadingState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { THEME_LIST } from '@/lib/themes';
import { onboardingSpaceSchema } from '@/lib/validation';
import { buildSafeStoragePath, validateUploadFile } from '@/lib/storage';
import type { z } from 'zod';
import type { ThemeId } from '@/types/database';

type OnboardingValues = z.infer<typeof onboardingSpaceSchema>;

export default function OnboardingPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [userId, setUserId] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [redirectingLabel, setRedirectingLabel] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [joining, setJoining] = useState(false);

  const [p1Path, setP1Path] = useState<string | null>(null);
  const [p1Preview, setP1Preview] = useState<string | null>(null);
  const [p2Path, setP2Path] = useState<string | null>(null);
  const [p2Preview, setP2Preview] = useState<string | null>(null);
  const [uploading, setUploading] = useState<'p1' | 'p2' | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingValues>({
    resolver: zodResolver(onboardingSpaceSchema),
    defaultValues: {
      partner1Name: '',
      partner2Name: '',
      relationshipStartDate: new Date().toISOString().slice(0, 10),
      theme: 'deep-burgundy',
    },
  });

  const selectedTheme = watch('theme');

  useEffect(() => {
    let cancelled = false;
    async function checkAuthAndMembership() {
      if (!isSupabaseConfigured()) {
        setCheckingStatus(false);
        return;
      }

      try {
        const supabase = createClient();
        const { data, error } = await supabase.auth.getUser();
        if (cancelled) return;

        if (error || !data.user) {
          window.location.assign('/login?next=/onboarding');
          return;
        }

        setUserId(data.user.id);
        const { data: membership } = await supabase
          .from('couple_members')
          .select('couple_space_id')
          .eq('user_id', data.user.id)
          .maybeSingle();

        if (cancelled) return;

        if (membership) {
          setRedirectingLabel('Opening your Couple Space Dashboard...');
          window.location.assign('/dashboard');
          return;
        }

        const fullName =
          (data.user.user_metadata?.full_name as string | undefined) || '';
        if (fullName) {
          setValue('partner1Name', fullName);
        }
      } finally {
        if (!cancelled) {
          setCheckingStatus(false);
        }
      }
    }

    checkAuthAndMembership();
    return () => {
      cancelled = true;
    };
  }, [setValue]);

  async function navigateToDashboard(label: string) {
    setRedirectingLabel(label);
    try {
      if (isSupabaseConfigured()) {
        const supabase = createClient();
        await supabase.auth.refreshSession();
      }
    } catch {
      // Proceed to server-checked navigation even if refreshSession is a no-op
    }
    router.refresh();
    window.location.assign('/dashboard');
  }

  async function handleAvatarUpload(
    who: 'p1' | 'p2',
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file || !userId || !isSupabaseConfigured()) return;

    const check = validateUploadFile('profile-images', file);
    if (!check.valid) {
      toast(check.error, 'error');
      return;
    }

    setUploading(who);
    try {
      const supabase = createClient();
      const storagePath = buildSafeStoragePath(
        `user_${userId}`,
        file.name,
        file.type
      );
      const { error } = await supabase.storage
        .from('profile-images')
        .upload(storagePath, file, { contentType: file.type, upsert: false });

      if (error) {
        toast(error.message, 'error');
        return;
      }

      const localUrl = URL.createObjectURL(file);
      if (who === 'p1') {
        setP1Path(storagePath);
        setP1Preview(localUrl);
      } else {
        setP2Path(storagePath);
        setP2Preview(localUrl);
      }
      toast('Portrait uploaded.', 'success');
    } finally {
      setUploading(null);
    }
  }

  async function onSubmit(values: OnboardingValues) {
    setActionError(null);
    try {
      const res = await fetch('/api/couple/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...values,
          partner1AvatarPath: p1Path,
          partner2AvatarPath: p2Path,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.alreadyMember) {
          toast('You already have a Couple Space. Opening your dashboard...', 'info');
          await navigateToDashboard('Opening your existing Couple Space...');
          return;
        }
        const msg = data.error || 'Could not create Couple Space.';
        setActionError(msg);
        toast(msg, 'error');
        return;
      }

      if (typeof window !== 'undefined' && data.invite_token && data.invite_code) {
        sessionStorage.setItem(
          'vh_new_invite',
          JSON.stringify({
            invite_token: data.invite_token,
            invite_code: data.invite_code,
            expires_at: data.expires_at,
          })
        );
      }

      toast('Your Couple Space is ready!', 'success');
      await navigateToDashboard('Preparing your Couple Space Dashboard...');
    } catch {
      const msg = 'Network error while creating your Couple Space. Please try again.';
      setActionError(msg);
      toast(msg, 'error');
    }
  }

  async function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    if (!inviteCodeInput.trim()) {
      const msg = 'Please enter the invite code.';
      setActionError(msg);
      toast(msg, 'error');
      return;
    }

    setJoining(true);
    try {
      const res = await fetch('/api/couple/invite/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode: inviteCodeInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.alreadyMember) {
          toast('Your account is already connected. Opening your dashboard...', 'info');
          await navigateToDashboard('Opening your Couple Space Dashboard...');
          return;
        }
        const msg = data.error || 'Invalid or expired invite code.';
        setActionError(msg);
        toast(msg, 'error');
        return;
      }
      toast('Connected! Entering your shared sanctuary.', 'success');
      await navigateToDashboard('Connecting you both & loading your dashboard...');
    } catch {
      const msg = 'Network error while verifying invite code. Please try again.';
      setActionError(msg);
      toast(msg, 'error');
    } finally {
      setJoining(false);
    }
  }

  async function handleLogout() {
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    window.location.assign('/login');
  }

  return (
    <div className="min-h-screen bg-surface relative px-4 py-10 flex flex-col items-center justify-center">
      <AmbientGlows />

      <div className="relative z-10 w-full max-w-2xl flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <VelvetHourLogo size={36} className="text-champagne shrink-0" />
            <div>
              <span className="font-headline text-body-lg text-heading block leading-tight">
                Velvet Hour
              </span>
              <span className="font-quote italic text-body-sm text-rose-accent">
                Couple Sanctuary Setup
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 text-label-md font-label text-on-surface-variant hover:text-heading"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>

        {checkingStatus || redirectingLabel ? (
          <LoadingState
            label={redirectingLabel || 'Checking your Couple Space...'}
          />
        ) : (
          <div className="rounded-xl bg-surface-container/95 backdrop-blur-md border border-champagne/45 p-6 sm:p-8 shadow-2xl shadow-deep-burgundy/10 flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant/60 pb-4">
              <div>
                <h1 className="font-display text-headline-lg-mobile sm:text-headline-lg text-heading">
                  {mode === 'create'
                    ? 'Create Your Couple Space'
                    : 'Join Your Partner'}
                </h1>
                <p className="font-quote italic text-quote-md text-gold-accent">
                  {mode === 'create'
                    ? 'Craft a private digital sanctuary for the two of you.'
                    : 'Enter the secret invite code shared by your partner.'}
                </p>
              </div>

              <div className="inline-flex rounded-full bg-surface-container-low p-1 border border-outline-variant">
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    setMode('create');
                  }}
                  className={`px-4 py-1.5 rounded-full font-label text-label-md transition-colors ${
                    mode === 'create'
                      ? 'bg-deep-burgundy text-warm-ivory'
                      : 'text-on-surface-variant hover:text-heading'
                  }`}
                >
                  Create Space
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    setMode('join');
                  }}
                  className={`px-4 py-1.5 rounded-full font-label text-label-md transition-colors ${
                    mode === 'join'
                      ? 'bg-muted-teal text-warm-ivory'
                      : 'text-on-surface-variant hover:text-heading'
                  }`}
                >
                  Have a Code
                </button>
              </div>
            </div>

            {actionError && (
              <div className="rounded-lg bg-error/10 border border-error/40 p-3.5 flex items-start gap-2.5 text-error">
                <AlertTriangle className="w-4 h-4 text-error shrink-0 mt-0.5" />
                <p className="font-body text-body-sm">{actionError}</p>
              </div>
            )}

            {mode === 'join' ? (
              <form onSubmit={handleJoinByCode} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="inviteCode"
                    className="font-label text-label-md text-heading"
                  >
                    Partner Invite Code
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-gold-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="inviteCode"
                      type="text"
                      value={inviteCodeInput}
                      onChange={(e) =>
                        setInviteCodeInput(e.target.value.toUpperCase())
                      }
                      placeholder="e.g. A1B2C3D4E5"
                      className="w-full rounded-lg bg-input-surface border border-outline-variant pl-10 pr-4 py-3 text-body-md text-on-surface tracking-widest uppercase placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:border-champagne"
                    />
                  </div>
                </div>
                <Button type="submit" loading={joining} className="w-full">
                  Accept Invitation &amp; Connect
                </Button>
              </form>
            ) : (
              <form
                onSubmit={handleSubmit(onSubmit)}
                className="flex flex-col gap-6"
              >
                {/* Avatars Upload Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="cursor-pointer rounded-lg bg-surface-container-low border border-outline-variant hover:border-champagne p-4 flex items-center gap-4 transition-colors">
                    <div className="w-16 h-16 rounded-full overflow-hidden bg-surface-container border-2 border-champagne/60 flex items-center justify-center shrink-0">
                      {p1Preview ? (
                        <img
                          src={p1Preview}
                          alt="Your portrait preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Camera className="w-6 h-6 text-gold-accent" />
                      )}
                    </div>
                    <div>
                      <span className="font-label text-label-md text-heading block">
                        Your Portrait
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        {uploading === 'p1'
                          ? 'Uploading...'
                          : 'Click to upload photo'}
                      </span>
                    </div>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => handleAvatarUpload('p1', e)}
                    />
                  </label>

                  <label className="cursor-pointer rounded-lg bg-surface-container-low border border-outline-variant hover:border-champagne p-4 flex items-center gap-4 transition-colors">
                    <div className="w-16 h-16 rounded-full overflow-hidden bg-surface-container border-2 border-dusty-rose/60 flex items-center justify-center shrink-0">
                      {p2Preview ? (
                        <img
                          src={p2Preview}
                          alt="Partner portrait preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Camera className="w-6 h-6 text-rose-accent" />
                      )}
                    </div>
                    <div>
                      <span className="font-label text-label-md text-heading block">
                        Partner Portrait (Optional)
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        {uploading === 'p2'
                          ? 'Uploading...'
                          : 'They can also add later'}
                      </span>
                    </div>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => handleAvatarUpload('p2', e)}
                    />
                  </label>
                </div>

                {/* Partner Names & Relationship Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="partner1Name"
                      className="font-label text-label-md text-heading"
                    >
                      Your Name
                    </label>
                    <input
                      id="partner1Name"
                      type="text"
                      placeholder="Your name"
                      {...register('partner1Name')}
                      className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
                    />
                    {errors.partner1Name && (
                      <p className="text-label-sm text-error">
                        {errors.partner1Name.message}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="partner2Name"
                      className="font-label text-label-md text-heading"
                    >
                      Partner&apos;s Name
                    </label>
                    <input
                      id="partner2Name"
                      type="text"
                      placeholder="Your partner's name"
                      {...register('partner2Name')}
                      className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
                    />
                    {errors.partner2Name && (
                      <p className="text-label-sm text-error">
                        {errors.partner2Name.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="relationshipStartDate"
                    className="font-label text-label-md text-heading"
                  >
                    Relationship Starting Date
                  </label>
                  <input
                    id="relationshipStartDate"
                    type="date"
                    {...register('relationshipStartDate')}
                    className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
                  />
                  {errors.relationshipStartDate && (
                    <p className="text-label-sm text-error">
                      {errors.relationshipStartDate.message}
                    </p>
                  )}
                </div>

                {/* Preferred Theme Picker */}
                <div className="flex flex-col gap-2.5">
                  <span className="font-label text-label-md text-heading">
                    Select Your Sanctuary Theme
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {THEME_LIST.map((t) => {
                      const active = selectedTheme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setValue('theme', t.id as ThemeId)}
                          className={`text-left rounded-lg p-3 border transition-all flex items-center justify-between gap-3 ${
                            active
                              ? 'bg-sage/20 border-sage shadow-md'
                              : 'bg-surface-container-low border-outline-variant hover:border-champagne'
                          }`}
                        >
                          <div>
                            <span className="font-headline text-label-lg text-heading block">
                              {t.name}
                            </span>
                            <span className="font-body text-[11px] text-on-surface-variant">
                              {t.subtitle}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {t.swatch.slice(0, 4).map((hex) => (
                              <span
                                key={hex}
                                className="w-3.5 h-3.5 rounded-full border border-deep-burgundy/25"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                            {active && (
                              <Check className="w-4 h-4 text-sage-accent ml-1" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  loading={isSubmitting}
                  icon={<Sparkles className="w-4 h-4" />}
                  className="w-full"
                >
                  Create Your Space &amp; Enter Dashboard
                </Button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
