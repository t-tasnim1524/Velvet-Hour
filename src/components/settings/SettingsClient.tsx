'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Lock, Shield, LogOut, Users } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import type { CoupleSpace, Profile } from '@/types/database';

export function SettingsClient({
  profile,
  space,
  partnerConnected,
}: {
  profile: Profile;
  space: CoupleSpace;
  partnerConnected: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [notifPrefs, setNotifPrefs] = useState(profile.notification_preferences);
  const [privacy, setPrivacy] = useState(space.privacy_settings);
  const [newPassword, setNewPassword] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function savePreferences() {
    setSavingPrefs(true);
    try {
      const supabase = createClient();
      const [{ error: pErr }, { error: sErr }] = await Promise.all([
        supabase
          .from('profiles')
          .update({ notification_preferences: notifPrefs })
          .eq('id', profile.id),
        supabase
          .from('couple_spaces')
          .update({ privacy_settings: privacy })
          .eq('id', space.id),
      ]);

      if (pErr || sErr) {
        toast(pErr?.message || sErr?.message || 'Save failed.', 'error');
        return;
      }
      toast('Preferences and privacy settings saved.', 'success');
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handlePasswordUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast('New password must be at least 8 characters.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        toast(error.message, 'error');
        return;
      }
      setNewPassword('');
      toast('Password updated securely.', 'success');
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push('/login');
      router.refresh();
    } catch {
      setLoggingOut(false);
    }
  }

  return (
    <div className="flex flex-col gap-8 max-w-4xl">
      <div>
        <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
          Account &amp; Privacy
        </span>
        <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-heading">
          Settings
        </h1>
        <p className="font-quote italic text-quote-md text-on-surface-variant">
          Manage notifications, couple privacy, and your account security.
        </p>
      </div>

      {/* Notification Preferences */}
      <section className="rounded-xl bg-surface-container border border-champagne/40 p-6 flex flex-col gap-4 shadow-md">
        <div className="flex items-center gap-2.5">
          <Bell className="w-5 h-5 text-gold-accent" />
          <h2 className="font-headline text-headline-md text-heading">
            Notification Preferences
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              { key: 'memories', label: 'New Memory Book entries' },
              { key: 'letters', label: 'Sealed & unlocked letters' },
              { key: 'date_night', label: 'Date night rooms & plans' },
              { key: 'quizzes', label: 'Partner quiz challenges' },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between rounded-lg bg-surface-container-low border border-outline-variant px-4 py-3 cursor-pointer hover:border-champagne transition-colors"
            >
              <span className="font-body text-body-sm text-on-surface">
                {item.label}
              </span>
              <input
                type="checkbox"
                checked={notifPrefs[item.key]}
                onChange={(e) =>
                  setNotifPrefs((prev) => ({
                    ...prev,
                    [item.key]: e.target.checked,
                  }))
                }
                className="rounded border-outline-variant bg-input-surface text-deep-burgundy focus:ring-champagne"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Privacy Settings */}
      <section className="rounded-xl bg-surface-container border border-champagne/40 p-6 flex flex-col gap-4 shadow-md">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-sage-accent" />
          <h2 className="font-headline text-headline-md text-heading">
            Privacy Settings
          </h2>
        </div>

        <div className="flex flex-col gap-3">
          <label className="flex items-center justify-between rounded-lg bg-surface-container-low border border-outline-variant px-4 py-3 cursor-pointer hover:border-champagne transition-colors">
            <div>
              <span className="font-label text-label-md text-heading block">
                Hide locked letter titles until unlock date
              </span>
              <span className="font-body text-label-sm text-on-surface-muted">
                Keep surprises secret even on the envelope shelf
              </span>
            </div>
            <input
              type="checkbox"
              checked={privacy.hide_locked_previews}
              onChange={(e) =>
                setPrivacy((prev) => ({
                  ...prev,
                  hide_locked_previews: e.target.checked,
                }))
              }
              className="rounded border-outline-variant bg-input-surface text-deep-burgundy focus:ring-champagne"
            />
          </label>
        </div>

        <div>
          <Button type="button" loading={savingPrefs} onClick={savePreferences}>
            Save Preferences
          </Button>
        </div>
      </section>

      {/* Partner Info (Muted Teal Contrast Section) */}
      <section className="rounded-xl bg-muted-teal border border-champagne/45 p-6 flex flex-col gap-3 text-warm-ivory shadow-lg">
        <div className="flex items-center gap-2.5">
          <Users className="w-5 h-5 text-champagne" />
          <h2 className="font-headline text-headline-md text-soft-ivory">
            Partner &amp; Sanctuary Info
          </h2>
        </div>
        <p className="font-body text-body-md text-warm-ivory/90">
          Signed in as <strong className="text-champagne">{profile.email}</strong>
        </p>
        <p className="font-body text-body-sm text-warm-ivory/80">
          Couple Space: {space.partner1_name} ♡ {space.partner2_name} •{' '}
          {partnerConnected ? 'Both partners paired' : 'Awaiting partner invite'}
        </p>
      </section>

      {/* Account Security */}
      <section className="rounded-xl bg-surface-container border border-champagne/40 p-6 flex flex-col gap-4 shadow-md">
        <div className="flex items-center gap-2.5">
          <Lock className="w-5 h-5 text-gold-accent" />
          <h2 className="font-headline text-headline-md text-heading">
            Account Security
          </h2>
        </div>

        <form
          onSubmit={handlePasswordUpdate}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 characters)"
            className="flex-1 rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
          />
          <Button type="submit" loading={savingPassword} variant="secondary">
            Update Password
          </Button>
        </form>

        <div className="pt-3 border-t border-champagne/15 flex justify-end">
          <Button
            type="button"
            variant="danger"
            loading={loggingOut}
            icon={<LogOut className="w-4 h-4" />}
            onClick={handleLogout}
          >
            Sign Out of Velvet Hour
          </Button>
        </div>
      </section>
    </div>
  );
}
