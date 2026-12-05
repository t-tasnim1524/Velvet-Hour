export interface TimezoneOption {
  value: string;
  label: string;
  city: string;
}

export const TIMEZONE_OPTIONS: TimezoneOption[] = [
  { value: 'Asia/Dhaka', label: 'Dhaka, Bangladesh (Asia/Dhaka)', city: 'Dhaka' },
  { value: 'Europe/Malta', label: 'Malta — Valletta (Europe/Malta, Auto-DST)', city: 'Malta' },
  { value: 'Europe/London', label: 'London, UK (Europe/London)', city: 'London' },
  { value: 'Europe/Paris', label: 'Paris / Rome / Berlin (Europe/Paris)', city: 'Europe (CET/CEST)' },
  { value: 'America/New_York', label: 'New York (America/New_York)', city: 'New York' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (America/Los_Angeles)', city: 'Los Angeles' },
  { value: 'Asia/Dubai', label: 'Dubai (Asia/Dubai)', city: 'Dubai' },
  { value: 'Asia/Singapore', label: 'Singapore (Asia/Singapore)', city: 'Singapore' },
  { value: 'Asia/Tokyo', label: 'Tokyo (Asia/Tokyo)', city: 'Tokyo' },
  { value: 'Australia/Sydney', label: 'Sydney (Australia/Sydney)', city: 'Sydney' },
  { value: 'UTC', label: 'UTC', city: 'UTC' },
];

export interface PartnerLocalTimeInfo {
  timezone: string;
  cityLabel: string;
  hour24: number;
  minute: number;
  formattedTime: string;
  formattedDate: string;
  shortZoneName: string;
  isValid: boolean;
}

export function isValidIanaTimezone(tz: string): boolean {
  const clean = tz.trim();
  if (!clean) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: clean });
    return true;
  } catch {
    return false;
  }
}

export function getTimezoneCityLabel(timezone: string): string {
  const matched = TIMEZONE_OPTIONS.find((opt) => opt.value === timezone);
  if (matched) return matched.city;
  const parts = timezone.split('/');
  return (parts[parts.length - 1] || timezone).replace(/_/g, ' ');
}

export function getUtcHourSlot(now: Date = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const hh = String(now.getUTCHours()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}`;
}

export function getPartnerLocalTimeInfo(
  timezone: string,
  now: Date = new Date()
): PartnerLocalTimeInfo {
  const safeTz = isValidIanaTimezone(timezone) ? timezone.trim() : 'UTC';
  const isValid = safeTz === timezone.trim();

  const partsFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    hour12: false,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });

  const parts = partsFormatter.formatToParts(now);
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minStr = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const tzName = parts.find((p) => p.type === 'timeZoneName')?.value ?? safeTz;

  let hour24 = Number.parseInt(hourStr, 10);
  if (hour24 === 24) hour24 = 0;
  if (!Number.isFinite(hour24)) hour24 = 0;

  const minute = Number.parseInt(minStr, 10) || 0;

  const formattedTime = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(now);

  const formattedDate = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(now);

  return {
    timezone: safeTz,
    cityLabel: getTimezoneCityLabel(safeTz),
    hour24,
    minute,
    formattedTime,
    formattedDate,
    shortZoneName: tzName,
    isValid,
  };
}

/**
 * Checks whether `hour24` falls inside `[quietStartHour, quietEndHour)`.
 * For default quiet hours 1 AM -> 8 AM (start=1, end=8):
 * - At 00:xx (12:xx AM): returns false (still awake before 1 AM)
 * - At 01:00..07:59: returns true (quiet hours active)
 * - At 08:00: returns false (resumes reminders at 8:00 AM)
 * Also supports overnight wrap (e.g. 23 -> 7: 23, 0, 1, ..., 6).
 */
export function isWithinQuietHours(
  hour24: number,
  quietStartHour: number,
  quietEndHour: number
): boolean {
  const h = ((Math.floor(hour24) % 24) + 24) % 24;
  const start = ((Math.floor(quietStartHour) % 24) + 24) % 24;
  const end = ((Math.floor(quietEndHour) % 24) + 24) % 24;

  if (start === end) return false;
  if (start < end) {
    return h >= start && h < end;
  }
  return h >= start || h < end;
}

export function formatHourLabel(hour24: number): string {
  const h = ((Math.floor(hour24) % 24) + 24) % 24;
  if (h === 0) return '12:00 AM';
  if (h < 12) return `${h}:00 AM`;
  if (h === 12) return '12:00 PM';
  return `${h - 12}:00 PM`;
}

export type PartnerReminderEvalStatus =
  | 'disabled'
  | 'paused'
  | 'quiet_hours'
  | 'completed'
  | 'pending'
  | 'due';

export function evaluatePartnerReminderState(
  pref: {
    is_enabled: boolean;
    is_paused: boolean;
    timezone: string;
    quiet_start_hour: number;
    quiet_end_hour: number;
  },
  existingPromptStatus: 'pending' | 'completed' | 'missed' | null,
  now: Date = new Date()
): {
  status: PartnerReminderEvalStatus;
  localInfo: PartnerLocalTimeInfo;
  shouldNotify: boolean;
} {
  const localInfo = getPartnerLocalTimeInfo(pref.timezone, now);

  if (!pref.is_enabled) {
    return { status: 'disabled', localInfo, shouldNotify: false };
  }
  if (pref.is_paused) {
    return { status: 'paused', localInfo, shouldNotify: false };
  }
  if (
    isWithinQuietHours(
      localInfo.hour24,
      pref.quiet_start_hour,
      pref.quiet_end_hour
    )
  ) {
    return { status: 'quiet_hours', localInfo, shouldNotify: false };
  }
  if (existingPromptStatus === 'completed') {
    return { status: 'completed', localInfo, shouldNotify: false };
  }
  if (existingPromptStatus === 'pending') {
    return { status: 'pending', localInfo, shouldNotify: false };
  }
  return { status: 'due', localInfo, shouldNotify: true };
}
