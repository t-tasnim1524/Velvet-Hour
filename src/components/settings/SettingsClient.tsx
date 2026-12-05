'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Lock, Shield, LogOut, Users, Clock, Moon } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import {
  formatHourLabel,
  getPartnerLocalTimeInfo,
  isWithinQuietHours,
  TIMEZONE_OPTIONS,
} from '@/lib/timezone';
import type {
  CoupleSpace,
  LiveMomentPreference,
  Profile,
} from '@/types/database';

export function SettingsClient({
  profile,
  space,
  partnerConnected,
  initialLiveMomentPref = null,
}: {
  profile: Profile;
  space: CoupleSpace;
  partnerConnected: boolean;
  initialLiveMomentPref?: LiveMomentPreference | null;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [notifPrefs, setNotifPrefs] = useState(profile.notification_preferences);
  const [privacy, setPrivacy] = useState(space.privacy_settings);
  const [lmEnabled, setLmEnabled] = useState(
    initialLiveMomentPref?.is_enabled ?? false
  );
  const [lmPaused, setLmPaused] = useState(
    initialLiveMomentPref?.is_paused ?? false
  );
  const [lmTimezone, setLmTimezone] = useState(
    initialLiveMomentPref?.timezone ||
      (typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : 'Asia/Dhaka') ||
      'Asia/Dhaka'
  );
  const [lmQuietStart, setLmQuietStart] = useState<number>(
    initialLiveMomentPref?.quiet_start_hour ?? 1
  );
  const [lmQuietEnd, setLmQuietEnd] = useState<number>(
    initialLiveMomentPref?.quiet_end_hour ?? 8
  );
  const [savingLiveMoment, setSavingLiveMoment] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const localClockPreview = getPartnerLocalTimeInfo(lmTimezone);
  const isCurrentlyQuiet = isWithinQuietHours(
    localClockPreview.hour24,
    lmQuietStart,
    lmQuietEnd
  );

  async function saveLiveMomentSchedule() {
    if (savingLiveMoment) return;
    setSavingLiveMoment(true);
    try {
      const res = await fetch('/api/live-moments/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isEnabled: lmEnabled,
          isPaused: lmPaused,
          timezone: lmTimezone,
          quietStartHour: lmQuietStart,
          quietEndHour: lmQuietEnd,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(json.error || 'Could not save Live Moments schedule.', 'error');
        return;
      }
      toast('Timezone & quiet hours schedule saved!', 'success');
    } finally {
      setSavingLiveMoment(false);
    }
  }

  async function handleEnableBrowserPush() {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      !('serviceWorker' in navigator)
    ) {
      setPushStatusMsg(
        'Push notifications are not supported on this browser.'
      );
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setPushStatusMsg(
        'Browser notification permission denied. In-app reminders remain active while Velvet Hour is open.'
      );
      return;
    }

    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
    if (!vapidKey) {
      setPushStatusMsg(
        'Browser notification permission granted for open tabs. Background closed-tab Web Push requires NEXT_PUBLIC_VAPID_PUBLIC_KEY in environment variables.'
      );
      return;
    }

    try {
      await navigator.serviceWorker.register('/sw.js');
      const readyReg = await navigator.serviceWorker.ready;
      const rawKey = Uint8Array.from(
        atob(vapidKey.replace(/-/g, '+').replace(/_/g, '/')),
        (c) => c.charCodeAt(0)
      );
      const sub = await readyReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: rawKey,
      });
      const subJson = sub.toJSON();
      const saveRes = await fetch('/api/live-moments/push-subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          p256dh: subJson.keys?.p256dh || '',
          auth: subJson.keys?.auth || '',
          userAgent: navigator.userAgent,
        }),
      });
      if (!saveRes.ok) {
        const errJson = await saveRes.json().catch(() => ({}));
        throw new Error(
          errJson.error || 'Could not save Web Push subscription.'
        );
      }
      setPushStatusMsg('Web Push enabled for this browser device!');
      toast('Browser Web Push subscription saved.', 'success');
    } catch (err) {
      setPushStatusMsg(
        err instanceof Error
          ? err.message
          : 'Could not register Web Push subscription.'
      );
    }
  }

  async function handleDisableBrowserPush() {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator)
    ) {
      return;
    }
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      if (sub) {
        await sub.unsubscribe();
      }
      await fetch('/api/live-moments/push-subscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint }),
      });
      setPushStatusMsg('Web Push notifications disabled for this browser.');
      toast('Browser Web Push removed.', 'info');
    } catch (err) {
      setPushStatusMsg(
        err instanceof Error ? err.message : 'Unable to disable Web Push.'
      );
    }
  }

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

      {/* Live Moments Timezone & Sleep Quiet Hours */}
      <section className="rounded-xl bg-surface-container border border-champagne/40 p-6 flex flex-col gap-4 shadow-md">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            <Moon className="w-5 h-5 text-champagne" />
            <h2 className="font-headline text-headline-md text-heading">
              Live Moments &amp; Sleep Quiet Hours
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-low border border-champagne/35 px-3 py-1 font-label text-label-sm text-champagne">
            <Clock className="w-3.5 h-3.5" />
            {localClockPreview.formattedTime} ({localClockPreview.shortZoneName})
            {isCurrentlyQuiet ? ' · Quiet Now' : ''}
          </span>
        </div>

        <p className="font-body text-body-sm text-on-surface-variant">
          Your hourly reminders run strictly on your own local timezone (including
          automatic daylight-saving transitions such as Europe/Malta), while your
          partner follows theirs independently.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center justify-between rounded-lg bg-surface-container-low border border-outline-variant px-4 py-3 cursor-pointer">
            <span className="font-body text-body-sm text-on-surface">
              Enable hourly Live Moments
            </span>
            <input
              type="checkbox"
              checked={lmEnabled}
              onChange={(e) => setLmEnabled(e.target.checked)}
              className="rounded border-outline-variant bg-input-surface accent-champagne"
            />
          </label>

          <label className="flex items-center justify-between rounded-lg bg-surface-container-low border border-outline-variant px-4 py-3 cursor-pointer">
            <span className="font-body text-body-sm text-on-surface">
              Pause my reminders temporarily
            </span>
            <input
              type="checkbox"
              checked={lmPaused}
              onChange={(e) => setLmPaused(e.target.checked)}
              className="rounded border-outline-variant bg-input-surface accent-champagne"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-champagne">
              Your Timezone
            </label>
            <select
              value={lmTimezone}
              onChange={(e) => setLmTimezone(e.target.value)}
              className="rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-champagne">
              Quiet Hours Start (Sleep)
            </label>
            <select
              value={lmQuietStart}
              onChange={(e) => setLmQuietStart(Number(e.target.value))}
              className="rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {formatHourLabel(h)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-champagne">
              Resume Reminders At
            </label>
            <select
              value={lmQuietEnd}
              onChange={(e) => setLmQuietEnd(Number(e.target.value))}
              className="rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {formatHourLabel(h)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            loading={savingLiveMoment}
            onClick={() => void saveLiveMomentSchedule()}
          >
            Save Schedule
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleEnableBrowserPush()}
          >
            Enable Background Push
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void handleDisableBrowserPush()}
          >
            Disable Push
          </Button>
        </div>

        <p className="font-body text-[11px] text-on-surface-muted">
          Note: Closed-browser alerts depend on browser notification permission
          and server VAPID configuration (on iPhone iOS 16.4+, add Velvet Hour
          to your Home Screen first).
        </p>

        {pushStatusMsg && (
          <p className="font-body text-label-sm text-champagne">
            {pushStatusMsg}
          </p>
        )}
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
            className="flex-1 min-w-0 w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
          />
          <Button type="submit" loading={savingPassword} variant="secondary" className="shrink-0">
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
