'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Heart,
  Palette,
  Sliders,
  UserPlus,
  Camera,
  Check,
  Copy,
  RefreshCw,
  Share2,
  BookOpen,
  Mail,
  MapPin,
  Calendar,
  HelpCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useVelvetTheme } from '@/components/layout/ThemeProvider';
import { THEME_LIST, getThemeConfig } from '@/lib/themes';
import { calculateRelationshipStats } from '@/lib/date-utils';
import { createClient } from '@/lib/supabase/client';
import { buildSafeStoragePath, validateUploadFile } from '@/lib/storage';
import type { CoupleInvitation, CoupleSpace, ThemeId } from '@/types/database';

interface ContentCounts {
  memories: number;
  letters: number;
  locations: number;
  datePlans: number;
  quizzes: number;
}

interface OurSpaceClientProps {
  initialSpace: CoupleSpace;
  partnerConnected: boolean;
  initialInvitation: CoupleInvitation | null;
  counts: ContentCounts;
}

export function OurSpaceClient({
  initialSpace,
  partnerConnected,
  initialInvitation,
  counts,
}: OurSpaceClientProps) {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab');
  const { toast } = useToast();
  const { setTheme: applyGlobalTheme } = useVelvetTheme();

  const [tab, setTab] = useState<'profile' | 'theme' | 'content' | 'invite'>(
    initialTab === 'theme' ||
      initialTab === 'content' ||
      initialTab === 'invite'
      ? initialTab
      : 'profile'
  );

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'theme' || t === 'content' || t === 'invite') {
      setTab(t);
    } else if (!t) {
      setTab('profile');
    }
  }, [searchParams]);

  // Profile state
  const [p1Name, setP1Name] = useState(initialSpace.partner1_name);
  const [p2Name, setP2Name] = useState(initialSpace.partner2_name);
  const [startDate, setStartDate] = useState(
    initialSpace.relationship_start_date
  );
  const [p1Preview, setP1Preview] = useState(initialSpace.partner1_avatar_url);
  const [p2Preview, setP2Preview] = useState(initialSpace.partner2_avatar_url);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState<'p1' | 'p2' | null>(
    null
  );

  // Theme preview state
  const [savedTheme, setSavedTheme] = useState<ThemeId>(initialSpace.theme);
  const [previewTheme, setPreviewTheme] = useState<ThemeId>(initialSpace.theme);
  const [savingTheme, setSavingTheme] = useState(false);

  // Invite state
  const [invitation, setInvitation] = useState<CoupleInvitation | null>(
    initialInvitation
  );
  const [freshInviteLink, setFreshInviteLink] = useState<string | null>(null);
  const [freshInviteCode, setFreshInviteCode] = useState<string | null>(
    initialInvitation?.invite_code ?? null
  );
  const [regenerating, setRegenerating] = useState(false);

  const stats = calculateRelationshipStats(startDate);
  const previewConfig = getThemeConfig(previewTheme);

  async function handleAvatarChange(
    which: 'p1' | 'p2',
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateUploadFile('profile-images', file);
    if (!check.valid) {
      toast(check.error, 'error');
      return;
    }

    setUploadingAvatar(which);
    try {
      const supabase = createClient();
      const path = buildSafeStoragePath(initialSpace.id, file.name, file.type);
      const { error: uploadErr } = await supabase.storage
        .from('profile-images')
        .upload(path, file, { contentType: file.type });

      if (uploadErr) {
        toast(uploadErr.message, 'error');
        return;
      }

      const updateCol =
        which === 'p1'
          ? { partner1_avatar_url: path }
          : { partner2_avatar_url: path };

      const { error: dbErr } = await supabase
        .from('couple_spaces')
        .update(updateCol)
        .eq('id', initialSpace.id);

      if (dbErr) {
        toast(dbErr.message, 'error');
        return;
      }

      const localUrl = URL.createObjectURL(file);
      if (which === 'p1') setP1Preview(localUrl);
      else setP2Preview(localUrl);
      toast('Profile photo updated!', 'success');
    } finally {
      setUploadingAvatar(null);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!p1Name.trim() || !p2Name.trim()) {
      toast('Both partner names are required.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('couple_spaces')
        .update({
          partner1_name: p1Name.trim(),
          partner2_name: p2Name.trim(),
          name: `${p1Name.trim()} ♡ ${p2Name.trim()}`,
          relationship_start_date: startDate,
        })
        .eq('id', initialSpace.id);

      if (error) {
        toast(error.message, 'error');
        return;
      }
      toast('Couple profile saved and synced!', 'success');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleApplyTheme() {
    if (savingTheme) return;
    const previousTheme = savedTheme;
    setSavedTheme(previewTheme);
    applyGlobalTheme(previewTheme);
    setSavingTheme(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('couple_spaces')
        .update({ theme: previewTheme })
        .eq('id', initialSpace.id);

      if (error) {
        if (error.message.includes('couple_spaces_theme_check')) {
          try {
            window.localStorage.setItem('vh_custom_theme_override', previewTheme);
          } catch {
            // ignore storage errors
          }
          toast(
            `Applied "${previewConfig.name}" locally! Run migration 0011_custom_themes.sql in Supabase to sync this theme to your partner as well.`,
            'info'
          );
          return;
        }
        setSavedTheme(previousTheme);
        applyGlobalTheme(previousTheme);
        toast(error.message, 'error');
        return;
      }

      try {
        window.localStorage.removeItem('vh_custom_theme_override');
      } catch {
        // ignore
      }
      toast(`Applied "${previewConfig.name}" theme for both of you!`, 'success');
    } finally {
      setSavingTheme(false);
    }
  }

  async function handleRegenerateInvite() {
    setRegenerating(true);
    try {
      const res = await fetch('/api/couple/invite/regenerate', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not regenerate invite.', 'error');
        return;
      }
      const url = `${window.location.origin}/invite/${data.invite_token}`;
      setFreshInviteLink(url);
      setFreshInviteCode(data.invite_code);
      setInvitation((prev) =>
        prev
          ? { ...prev, invite_code: data.invite_code, expires_at: data.expires_at, status: 'pending' }
          : {
              id: 'fresh',
              couple_space_id: initialSpace.id,
              invited_by: initialSpace.created_by,
              invite_code: data.invite_code,
              status: 'pending',
              expires_at: data.expires_at,
              accepted_by: null,
              accepted_at: null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }
      );
      toast('Generated a fresh single-use invitation link!', 'success');
    } finally {
      setRegenerating(false);
    }
  }

  async function copyToClipboard(text: string, label: string) {
    await navigator.clipboard.writeText(text);
    toast(`${label} copied!`, 'success');
  }

  const tabs = [
    { id: 'profile' as const, label: 'Couple Profile', icon: Heart },
    { id: 'theme' as const, label: 'Customize Theme', icon: Palette },
    { id: 'content' as const, label: 'Manage Content', icon: Sliders },
    { id: 'invite' as const, label: 'Invite Partner', icon: UserPlus },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
          Sanctuary Studio
        </span>
        <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-heading">
          Our Space
        </h1>
        <p className="font-quote italic text-quote-md text-on-surface-variant">
          Personalize your couple profile, shared color palette, and partner
          invitation.
        </p>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-outline-variant/60 pb-4">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2 font-label text-label-md border transition-colors ${
                active
                  ? 'bg-gradient-to-r from-deep-burgundy to-burgundy text-warm-ivory border-champagne/60 shadow'
                  : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-champagne' : 'text-gold-accent'}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* PROFILE TAB */}
      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-8 rounded-xl bg-surface-container border border-champagne/40 p-6 flex flex-col gap-5 shadow-md"
          >
            <h2 className="font-headline text-headline-md text-heading">
              Couple Identity
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="cursor-pointer rounded-lg bg-surface-container-low border border-outline-variant hover:border-champagne p-4 flex items-center gap-4 transition-colors">
                <div className="w-16 h-16 rounded-full overflow-hidden bg-deep-burgundy border-2 border-champagne flex items-center justify-center shrink-0">
                  {p1Preview ? (
                    <img
                      src={p1Preview}
                      alt={p1Name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Camera className="w-6 h-6 text-champagne" />
                  )}
                </div>
                <div>
                  <span className="font-label text-label-md text-heading block">
                    {p1Name}&apos;s Portrait
                  </span>
                  <span className="font-body text-label-sm text-gold-accent">
                    {uploadingAvatar === 'p1'
                      ? 'Uploading...'
                      : 'Click to replace'}
                  </span>
                </div>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleAvatarChange('p1', e)}
                  className="hidden"
                />
              </label>

              <label className="cursor-pointer rounded-lg bg-surface-container-low border border-outline-variant hover:border-champagne p-4 flex items-center gap-4 transition-colors">
                <div className="w-16 h-16 rounded-full overflow-hidden bg-muted-teal border-2 border-champagne flex items-center justify-center shrink-0">
                  {p2Preview ? (
                    <img
                      src={p2Preview}
                      alt={p2Name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Camera className="w-6 h-6 text-dusty-rose" />
                  )}
                </div>
                <div>
                  <span className="font-label text-label-md text-heading block">
                    {p2Name}&apos;s Portrait
                  </span>
                  <span className="font-body text-label-sm text-rose-accent">
                    {uploadingAvatar === 'p2'
                      ? 'Uploading...'
                      : 'Click to replace'}
                  </span>
                </div>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleAvatarChange('p2', e)}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-label-md text-heading">
                  Partner 1 Name
                </label>
                <input
                  type="text"
                  value={p1Name}
                  onChange={(e) => setP1Name(e.target.value)}
                  className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-label text-label-md text-heading">
                  Partner 2 Name
                </label>
                <input
                  type="text"
                  value={p2Name}
                  onChange={(e) => setP2Name(e.target.value)}
                  className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md text-heading">
                Relationship Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
              />
            </div>

            <div className="pt-2">
              <Button type="submit" loading={savingProfile}>
                Save Couple Profile
              </Button>
            </div>
          </form>

          <div className="lg:col-span-4 rounded-xl bg-muted-teal border border-champagne/45 p-6 flex flex-col gap-4 text-warm-ivory shadow-lg">
            <span className="font-label text-label-sm text-champagne uppercase tracking-widest">
              Live Preview
            </span>
            <h3 className="font-display text-headline-md text-soft-ivory">
              {p1Name} ♡ {p2Name}
            </h3>
            <p className="font-body text-body-sm text-warm-ivory/85">
              Together since {stats.formattedStartDate}
            </p>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="rounded-lg bg-white/10 border border-champagne/30 p-3">
                <span className="font-display text-headline-md text-champagne tabular-nums block">
                  {stats.totalDays.toLocaleString()}
                </span>
                <span className="font-label text-label-sm text-warm-ivory/80">
                  Total Days
                </span>
              </div>
              <div className="rounded-lg bg-white/10 border border-champagne/30 p-3">
                <span className="font-display text-headline-md text-soft-ivory tabular-nums block">
                  {stats.daysUntilAnniversary}
                </span>
                <span className="font-label text-label-sm text-warm-ivory/80">
                  Days to Anniv.
                </span>
              </div>
            </div>
            <p className="font-body text-label-sm text-warm-ivory/70 pt-2">
              Couple Space ID: <code className="text-champagne">{initialSpace.id}</code>
            </p>
          </div>
        </div>
      )}

      {/* THEME TAB */}
      {tab === 'theme' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 flex flex-col gap-3 max-h-[680px] overflow-y-auto pr-1">
            {THEME_LIST.map((t) => {
              const isSelected = previewTheme === t.id;
              const isCurrent = savedTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPreviewTheme(t.id)}
                  className={`text-left rounded-xl p-4 border transition-all flex items-center justify-between gap-4 ${
                    isSelected
                      ? 'bg-oxblood/15 border-champagne/65 shadow-md'
                      : 'bg-surface-container border-outline-variant hover:border-champagne/55'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-headline text-body-lg text-heading">
                        {t.name}
                      </span>
                      {isCurrent && (
                        <span className="rounded-full bg-oxblood text-warm-ivory border border-champagne/45 px-2 py-0.5 font-label text-[10px] uppercase">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="font-body text-body-sm text-on-surface-variant">
                      {t.subtitle}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {t.swatch.map((hex) => (
                      <span
                        key={hex}
                        className="w-5 h-5 rounded-full border border-deep-burgundy/25"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    {isSelected && (
                      <Check className="w-5 h-5 text-sage-accent ml-1" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live Theme Preview Box */}
          <div className="lg:col-span-5 rounded-xl border border-champagne/45 p-6 shadow-2xl flex flex-col gap-5"
               style={{
                 background: `linear-gradient(135deg, ${previewConfig.cssVars['--vh-surface']}, ${previewConfig.cssVars['--vh-surface-container-low']})`,
               }}>
            <span
              className="font-label text-label-sm uppercase tracking-widest"
              style={{ color: previewConfig.cssVars['--vh-champagne-text'] }}
            >
              Theme Preview ({previewConfig.mode})
            </span>
            <h3
              className="font-display text-headline-md"
              style={{ color: previewConfig.cssVars['--vh-heading'] }}
            >
              {previewConfig.name}
            </h3>
            <div
              className="rounded-lg p-4 border"
              style={{
                backgroundColor: previewConfig.cssVars['--vh-surface-container'],
                borderColor: `${previewConfig.cssVars['--vh-champagne']}66`,
              }}
            >
              <p
                className="font-quote italic text-quote-md"
                style={{ color: previewConfig.cssVars['--vh-rose-text'] }}
              >
                “Every moment has a place in our story.”
              </p>
              <p
                className="font-body text-body-sm mt-2"
                style={{ color: previewConfig.cssVars['--vh-on-surface-variant'] }}
              >
                Both {p1Name} and {p2Name} will see this shared palette across
                your entire Couple Space.
              </p>
            </div>
            <Button
              type="button"
              loading={savingTheme}
              disabled={previewTheme === savedTheme}
              onClick={handleApplyTheme}
            >
              {previewTheme === savedTheme
                ? 'Currently Applied'
                : `Apply ${previewConfig.name}`}
            </Button>
          </div>
        </div>
      )}

      {/* MANAGE CONTENT TAB */}
      {tab === 'content' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            {
              title: 'Memory Book',
              count: counts.memories,
              href: '/memories',
              icon: BookOpen,
            },
            {
              title: 'Open When Letters',
              count: counts.letters,
              href: '/letters',
              icon: Mail,
            },
            {
              title: 'Journey Pins',
              count: counts.locations,
              href: '/journey',
              icon: MapPin,
            },
            {
              title: 'Date Plans',
              count: counts.datePlans,
              href: '/date-night?tab=planner',
              icon: Calendar,
            },
            {
              title: 'Quizzes',
              count: counts.quizzes,
              href: '/quiz-zone',
              icon: HelpCircle,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.title}
                href={item.href}
                className="rounded-xl bg-surface-container border border-champagne/40 hover:border-champagne p-5 flex items-center justify-between gap-4 transition-colors shadow-sm"
              >
                <div>
                  <span className="font-headline text-headline-md text-heading block">
                    {item.count}
                  </span>
                  <span className="font-label text-label-md text-gold-accent">
                    {item.title}
                  </span>
                </div>
                <Icon className="w-6 h-6 text-champagne" />
              </Link>
            );
          })}
        </div>
      )}

      {/* INVITE PARTNER TAB */}
      {tab === 'invite' && (
        <div className="rounded-xl bg-surface-container border border-champagne/40 p-6 max-w-2xl flex flex-col gap-5 shadow-md">
          <h2 className="font-headline text-headline-md text-heading">
            Partner Connection
          </h2>

          {partnerConnected ? (
            <div className="rounded-lg bg-sage/20 border border-sage/50 p-4 flex items-center gap-3 text-heading">
              <Check className="w-5 h-5 text-sage-accent shrink-0" />
              <p className="font-body text-body-md">
                Both partners ({p1Name} and {p2Name}) are connected to this
                private Couple Space. Single-use invitations are closed for
                security.
              </p>
            </div>
          ) : (
            <>
              <p className="font-body text-body-md text-on-surface-variant">
                Your space is waiting for your partner. Generate a fresh
                single-use invitation link or share your secret invite code.
              </p>

              {freshInviteCode && (
                <div className="rounded-lg bg-muted-teal border border-champagne/45 p-4 flex flex-wrap items-center justify-between gap-3 text-warm-ivory">
                  <div>
                    <span className="font-label text-label-sm text-champagne block">
                      Active Invite Code
                    </span>
                    <span className="font-display text-headline-md text-soft-ivory tracking-widest">
                      {freshInviteCode}
                    </span>
                    {invitation?.expires_at && (
                      <span className="block font-body text-label-sm text-warm-ivory/75">
                        Expires{' '}
                        {new Date(invitation.expires_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<Copy className="w-4 h-4" />}
                    onClick={() =>
                      copyToClipboard(freshInviteCode, 'Invite code')
                    }
                  >
                    Copy Code
                  </Button>
                </div>
              )}

              {freshInviteLink && (
                <div className="rounded-lg bg-surface-container-low border border-champagne/45 p-4 flex flex-col gap-2">
                  <span className="font-label text-label-sm text-gold-accent">
                    Secret Shareable Link
                  </span>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      readOnly
                      value={freshInviteLink}
                      className="flex-1 min-w-0 w-full rounded bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface font-mono"
                    />
                    <Button
                      type="button"
                      size="sm"
                      icon={<Copy className="w-4 h-4" />}
                      className="shrink-0"
                      onClick={() =>
                        copyToClipboard(freshInviteLink, 'Invite link')
                      }
                    >
                      Copy Link
                    </Button>
                    {typeof navigator !== 'undefined' && 'share' in navigator && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={<Share2 className="w-4 h-4" />}
                        onClick={() =>
                          navigator.share({
                            title: 'Velvet Hour Invitation',
                            url: freshInviteLink,
                          })
                        }
                      >
                        Share
                      </Button>
                    )}
                  </div>
                </div>
              )}

              <Button
                type="button"
                loading={regenerating}
                icon={<RefreshCw className="w-4 h-4" />}
                onClick={handleRegenerateInvite}
                className="self-start"
              >
                {freshInviteLink
                  ? 'Regenerate New Invite Link'
                  : 'Generate Shareable Invite Link'}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
