'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Home,
  BookOpen,
  Film,
  Mail,
  Mic,
  Globe2,
  Camera,
  Music2,
  Compass,
  HelpCircle,
  Gamepad2,
  Heart,
  Hourglass,
  Calendar,
  NotebookPen,
  Building2,
  Palette,
  Sliders,
  UserPlus,
  Settings,
  Menu,
  X,
  Bell,
  LogOut,
  Sparkles,
} from 'lucide-react';
import { VelvetHourLogo } from '@/components/brand/VelvetHourLogo';
import { ThemeProvider, useVelvetTheme } from '@/components/layout/ThemeProvider';
import { useToast } from '@/components/ui/Toast';
import { calculateRelationshipStats } from '@/lib/date-utils';
import { getUtcHourSlot } from '@/lib/timezone';
import { resolveSectionAtmosphere } from '@/lib/section-atmospheres';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { CoupleSpace, ThemeId, UserNotification } from '@/types/database';

interface AppShellProps {
  initialSpace: CoupleSpace;
  userId: string;
  initialUnopenedLetters: number;
  initialNotifications: UserNotification[];
  children: React.ReactNode;
}

function CoupleAvatar({
  src,
  name,
  sizeClass = 'w-9 h-9',
}: {
  src: string | null;
  name: string;
  sizeClass?: string;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${sizeClass} rounded-full object-cover border-2 border-champagne/70 bg-surface-container`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} rounded-full border-2 border-champagne/75 bg-deep-burgundy flex items-center justify-center font-headline text-label-md text-warm-ivory`}
    >
      {name.trim().charAt(0).toUpperCase() || '♡'}
    </div>
  );
}

function RouteChangeObserver({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();

  useEffect(() => {
    onNavigate();
  }, [pathname, searchKey, onNavigate]);

  return null;
}

function ShellInner({
  initialSpace,
  userId,
  initialUnopenedLetters,
  initialNotifications,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const sectionId = resolveSectionAtmosphere(pathname);
  const { setTheme } = useVelvetTheme();
  const { toast } = useToast();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [space, setSpace] = useState<CoupleSpace>(initialSpace);
  const [unopenedCount, setUnopenedCount] = useState(initialUnopenedLetters);
  const [notifications, setNotifications] =
    useState<UserNotification[]>(initialNotifications);
  const [notifOpen, setNotifOpen] = useState(false);
  const [floatingTouch, setFloatingTouch] = useState<{
    id: string;
    senderLabel: string;
    message: string;
  } | null>(null);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!notifOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(e.target as Node)
      ) {
        setNotifOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setNotifOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [notifOpen]);

  const clearPendingHref = React.useCallback(() => {
    setPendingHref(null);
  }, []);

  const stats = useMemo(
    () => calculateRelationshipStats(space.relationship_start_date),
    [space.relationship_start_date]
  );

  // Realtime sync for couple profile, theme, unopened letters count, and notifications
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`app-shell-${space.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'couple_spaces',
          filter: `id=eq.${space.id}`,
        },
        (payload) => {
          const updated = payload.new as CoupleSpace;
          setSpace((prev) => ({
            ...prev,
            ...updated,
            // Preserve signed URLs if DB path unchanged
            partner1_avatar_url:
              updated.partner1_avatar_url &&
              updated.partner1_avatar_url.startsWith('http')
                ? updated.partner1_avatar_url
                : prev.partner1_avatar_url,
            partner2_avatar_url:
              updated.partner2_avatar_url &&
              updated.partner2_avatar_url.startsWith('http')
                ? updated.partner2_avatar_url
                : prev.partner2_avatar_url,
          }));
          if (updated.theme) {
            setTheme(updated.theme as ThemeId);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'letters',
          filter: `couple_space_id=eq.${space.id}`,
        },
        async () => {
          const { count } = await supabase
            .from('letters')
            .select('id', { count: 'exact', head: true })
            .eq('couple_space_id', space.id)
            .eq('is_opened', false);
          if (typeof count === 'number') setUnopenedCount(count);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'user_notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const item = payload.new as UserNotification;
          setNotifications((prev) => {
            if (prev.some((existing) => existing.id === item.id)) {
              return prev;
            }
            return [item, ...prev].slice(0, 10);
          });
          toast(
            item.body ? `${item.title} — ${item.body}` : item.title,
            'info'
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'virtual_touches',
          filter: `couple_space_id=eq.${space.id}`,
        },
        (payload) => {
          const touch = payload.new as {
            id?: string;
            sender_id?: string;
            message?: string;
          };
          if (!touch.sender_id || touch.sender_id === userId) return;
          const touchId = touch.id || String(Date.now());
          setFloatingTouch({
            id: touchId,
            senderLabel: 'Virtual Touch',
            message: touch.message || 'Someone is thinking about you ❤️',
          });
          window.setTimeout(() => {
            setFloatingTouch((curr) => (curr?.id === touchId ? null : curr));
          }, 4200);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [space.id, userId, setTheme, toast]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      if (isSupabaseConfigured()) {
        const supabase = createClient();
        await supabase.auth.signOut();
      }
      router.push('/login');
      router.refresh();
    } catch {
      setLoggingOut(false);
    }
  }

  async function markNotificationRead(id: string) {
    setNotifOpen(false);
    setNotifications((prev) => prev.filter((item) => item.id !== id));
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    await supabase
      .from('user_notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('user_id', userId);
  }

  async function markAllNotificationsRead() {
    if (!isSupabaseConfigured() || notifications.length === 0) return;
    const prevNotifications = notifications;
    setNotifications([]);
    setNotifOpen(false);
    const supabase = createClient();
    const { error } = await supabase
      .from('user_notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);
    if (error) {
      setNotifications(prevNotifications);
    }
  }

  const homeNav = [{ href: '/dashboard', label: 'Home', icon: Home }];

  const romanticNav = [
    { href: '/virtual-touch', label: 'Virtual Touch', icon: Heart },
    { href: '/day-in-my-life', label: 'A Day in My Life', icon: NotebookPen },
    { href: '/memories', label: 'Our Memory Book', icon: BookOpen },
    {
      href: '/letters',
      label: 'Open When...',
      icon: Mail,
      badge: unopenedCount > 0 ? unopenedCount : undefined,
    },
    { href: '/time-capsule', label: 'Time Capsule', icon: Hourglass },
    { href: '/your-voice', label: 'Your Voice', icon: Mic },
  ];

  const sharedLifeNav = [
    { href: '/calendar', label: 'Our Shared Calendar', icon: Calendar },
    { href: '/future-home', label: 'Our Future Home', icon: Building2 },
    { href: '/live-moments', label: 'Live Moments', icon: Camera },
    { href: '/our-music', label: 'Our Music', icon: Music2 },
    { href: '/dream-map', label: 'Dream Travel Map', icon: Globe2 },
    { href: '/journey', label: 'Our Journey', icon: Compass },
    { href: '/date-night', label: 'Virtual Date Night', icon: Film },
    { href: '/quiz-zone', label: 'Quiz Zone', icon: HelpCircle },
    { href: '/game-zone', label: 'Game Zone', icon: Gamepad2 },
  ];

  // Hourly Live Moments & feature reminders check while Velvet Hour is open
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let lastCheckedSlot = '';

    async function checkPeriodicReminders() {
      const slot = getUtcHourSlot();
      const shouldCheckHour = slot !== lastCheckedSlot;
      if (shouldCheckHour) lastCheckedSlot = slot;
      try {
        await Promise.all([
          shouldCheckHour
            ? fetch('/api/live-moments/tick', { method: 'POST' })
            : Promise.resolve(),
          fetch('/api/notifications/tick', { method: 'POST' }),
        ]);
      } catch {
        // fail quietly if migration not yet applied
      }
    }

    void checkPeriodicReminders();
    const timer = window.setInterval(() => void checkPeriodicReminders(), 300000);
    return () => window.clearInterval(timer);
  }, []);

  const secondaryNav = [
    { href: '/our-space', label: 'Our Space', icon: Heart },
    { href: '/our-space?tab=theme', label: 'Customize Theme', icon: Palette },
    { href: '/our-space?tab=content', label: 'Manage Content', icon: Sliders },
    { href: '/our-space?tab=invite', label: 'Invite Partner', icon: UserPlus },
    { href: '/settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex bg-surface relative">
      <Suspense fallback={null}>
        <RouteChangeObserver onNavigate={clearPendingHref} />
      </Suspense>
      {/* Subtle editorial ambient wash (scoped to Home so section rooms keep pure atmospheres) */}
      {sectionId === 'home' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 transform-gpu bg-[radial-gradient(ellipse_at_top_right,rgb(var(--vh-dusty-rose-rgb)/0.10),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgb(var(--vh-champagne-rgb)/0.08),transparent_55%)]"
        />
      )}

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 bg-midnight-plum/75 z-30 lg:hidden"
        />
      )}

      {/* SIDEBAR NAVIGATION (Midnight Plum Luxury Rail) */}
      <aside
        aria-label="Primary navigation"
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-72 shrink-0 bg-rail border-r border-rail-border flex flex-col justify-between p-gutter-lg overflow-y-auto text-rail-text transition-transform duration-surface-enter ease-surface-enter ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col gap-6">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-rail-border">
            <Link
              href="/dashboard"
              onClick={() => setDrawerOpen(false)}
              className="flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne rounded"
            >
              <VelvetHourLogo size={32} className="text-champagne shrink-0" />
              <div className="flex flex-col">
                <span className="font-headline text-body-lg text-rail-text leading-tight">
                  Velvet Hour
                </span>
                <span className="font-quote italic text-body-sm text-dusty-rose leading-tight">
                  Private Sanctuary
                </span>
              </div>
            </Link>
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setDrawerOpen(false)}
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-full text-rail-text hover:bg-rail-card"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Primary Nav Links */}
          <nav className="flex flex-col gap-4">
            {[
              { title: null, items: homeNav },
              { title: 'Romantic & Emotional Experiences', items: romanticNav },
              { title: 'Shared Life & Play', items: sharedLifeNav },
            ].map((group, groupIdx) => (
              <div key={groupIdx} className="flex flex-col gap-1">
                {group.title && (
                  <span className="px-3.5 pb-1 pt-1 font-label text-[10px] text-champagne/80 uppercase tracking-widest">
                    {group.title}
                  </span>
                )}
                {group.items.map((item: {
                  href: string;
                  label: string;
                  icon: React.ComponentType<{ className?: string }>;
                  badge?: number;
                }) => {
                  const Icon = item.icon;
                  const isPending = pendingHref === item.href;
                  const isActive =
                    pendingHref !== null
                      ? isPending
                      : pathname === item.href ||
                        (item.href !== '/dashboard' &&
                          pathname.startsWith(item.href));

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        if (pathname !== item.href) {
                          setPendingHref(item.href);
                        }
                        setDrawerOpen(false);
                      }}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded transition-[background-color,color,border-color,opacity] duration-75 active:opacity-90 touch-manipulation ${
                        isActive
                          ? 'bg-gradient-to-r from-velvet-red to-burgundy border border-champagne/45 text-soft-ivory shadow-sm'
                          : 'text-rail-muted hover:bg-rail-card hover:text-soft-ivory border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon
                          className={`w-[18px] h-[18px] shrink-0 ${
                            isActive ? 'text-champagne' : 'text-champagne/75'
                          }`}
                        />
                        <span className="font-label text-label-lg truncate">
                          {item.label}
                        </span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-label text-label-sm tabular-nums shrink-0 ${
                            isActive
                              ? 'bg-champagne text-midnight-plum'
                              : 'bg-oxblood text-warm-ivory border border-champagne/35'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Secondary Nav Links */}
          <div className="pt-4 border-t border-rail-border flex flex-col gap-1">
            <span className="px-3.5 pb-1 font-label text-label-sm text-champagne/80 uppercase tracking-widest">
              Our Space
            </span>
            {secondaryNav.map((item) => {
              const Icon = item.icon;
              const baseHref = item.href.split('?')[0];
              const isPending = pendingHref === item.href;
              const isActive =
                pendingHref !== null
                  ? isPending
                  : pathname === baseHref && !item.href.includes('?');
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={() => {
                    const currentFull =
                      typeof window !== 'undefined'
                        ? window.location.pathname + window.location.search
                        : pathname;
                    if (currentFull !== item.href) {
                      setPendingHref(item.href);
                    }
                    setDrawerOpen(false);
                  }}
                  className={`flex items-center gap-3 px-3.5 py-2 rounded transition-[background-color,color,border-color,opacity] duration-75 active:opacity-90 touch-manipulation ${
                    isActive
                      ? 'bg-velvet-red/85 border border-champagne/40 text-soft-ivory'
                      : 'text-rail-muted hover:bg-rail-card hover:text-soft-ivory border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${
                      isActive ? 'text-champagne' : 'text-dusty-rose/85'
                    }`}
                  />
                  <span className="font-label text-label-md">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Couple Profile Footer & Day Counter */}
        <div className="pt-4 border-t border-rail-border flex flex-col gap-3">
          <div className="rounded-md bg-rail-card border border-champagne/30 p-3 flex items-center gap-3 shadow-sm">
            <div className="flex -space-x-2 shrink-0">
              <CoupleAvatar
                src={space.partner1_avatar_url}
                name={space.partner1_name}
              />
              <CoupleAvatar
                src={space.partner2_avatar_url}
                name={space.partner2_name}
              />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="font-headline text-label-lg text-rail-text truncate">
                {space.partner1_name.trim().replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())} ♡{' '}
                {space.partner2_name.trim().replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())}
              </span>
              <span className="font-body text-label-sm text-champagne tabular-nums">
                {stats.totalDays.toLocaleString()} days together
              </span>
            </div>
          </div>

          <div ref={notifContainerRef} className="flex items-center justify-between gap-2 relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-rail-card border border-champagne/30 text-rail-muted hover:text-warm-ivory hover:border-champagne/60 text-label-sm font-label transition-colors"
            >
              <Bell className="w-3.5 h-3.5 text-champagne" />
              <span>Alerts</span>
              {notifications.length > 0 && (
                <span className="rounded-full bg-oxblood px-1.5 text-[10px] text-warm-ivory border border-champagne/40">
                  {notifications.length}
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rail-card border border-rail-border text-rail-muted hover:text-dusty-rose hover:border-dusty-rose/45 text-label-sm font-label transition-colors duration-150 disabled:opacity-60"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{loggingOut ? 'Signing out...' : 'Logout'}</span>
            </button>

            {notifOpen && (
              <div className="absolute bottom-11 left-0 right-0 rounded-lg bg-surface-container border border-champagne/45 p-3 shadow-2xl z-50 text-on-surface">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-outline-variant/60">
                  <span className="font-label text-label-sm text-heading">
                    Notifications
                  </span>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="font-label text-label-sm text-gold-accent hover:text-heading"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <p className="font-body text-body-sm text-on-surface-muted py-2">
                    Quiet evening—no new alerts.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2 max-h-48 overflow-y-auto">
                    {notifications.map((n) => (
                      <li key={n.id}>
                        <Link
                          href={n.link || '/dashboard'}
                          onClick={() => void markNotificationRead(n.id)}
                          className="block rounded p-2 hover:bg-surface-container-high/70"
                        >
                          <p className="font-label text-label-sm text-heading">
                            {n.title}
                          </p>
                          <p className="font-body text-[11px] text-on-surface-variant line-clamp-2">
                            {n.body}
                          </p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT AREA (Per-Section Atmosphere Stage) */}
      <div
        data-section={sectionId}
        className="vh-stage relative z-10 flex-1 flex flex-col min-w-0"
      >
        {/* Mobile Top Bar (Consistent Velvet Hour Brand) */}
        <header className="lg:hidden sticky top-0 z-20 flex items-center justify-between px-gutter-md py-3 bg-rail/95 backdrop-blur-md border-b border-rail-border text-rail-text">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-rail-card text-rail-text border border-rail-border"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-headline text-body-lg text-rail-text">
            Velvet Hour
          </span>
          <span className="font-label text-label-sm text-champagne tabular-nums">
            {stats.totalDays.toLocaleString()}d
          </span>
        </header>

        <main
          key={sectionId}
          className={`vh-stage-enter flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-xl py-gutter-lg md:py-gutter-xl flex flex-col gap-8 transition-opacity duration-150 ${
            pendingHref ? 'opacity-80' : 'opacity-100'
          }`}
        >
          {children}
        </main>

        {floatingTouch && pathname !== '/virtual-touch' && (
          <div className="fixed bottom-4 right-4 z-50 max-w-xs w-[calc(100vw-2rem)]">
            <Link
              href="/virtual-touch"
              onClick={() => setFloatingTouch(null)}
              className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-velvet-red to-deep-burgundy border border-champagne/70 px-4 py-3 shadow-2xl shadow-dark-wine/80 text-soft-ivory hover:border-champagne transition-transform hover:scale-[1.02]"
            >
              <div className="w-10 h-10 rounded-full bg-dark-wine/80 border border-champagne flex items-center justify-center shrink-0">
                <Heart className="w-5 h-5 text-champagne fill-champagne animate-pulse" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="inline-flex items-center gap-1 font-label text-[10px] uppercase tracking-widest text-champagne">
                  <Sparkles className="w-3 h-3" /> Virtual Touch
                </span>
                <p className="font-headline text-body-md text-soft-ivory truncate">
                  {floatingTouch.message}
                </p>
              </div>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export function AppShell(props: AppShellProps) {
  return (
    <ThemeProvider initialTheme={props.initialSpace.theme || 'deep-burgundy'}>
      <ShellInner {...props} />
    </ThemeProvider>
  );
}
