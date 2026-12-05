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

export function getLocalDateString(
  timezone: string,
  now: Date = new Date()
): string {
  const clean = timezone.trim();
  if (!isValidIanaTimezone(clean)) {
    throw new Error(`Invalid IANA timezone: ${timezone}`);
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: clean,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new Error(`Unable to format date in timezone: ${clean}`);
  }
  return `${year}-${month}-${day}`;
}

/**
 * Returns the exact UTC offset in minutes for an IANA timezone at a given instant.
 * Automatically reflects Daylight Saving Time (e.g., Europe/Malta CET +60 vs CEST +120).
 */
export function getTimeZoneOffsetMinutes(
  timezone: string,
  instant: Date
): number {
  const clean = timezone.trim();
  if (!isValidIanaTimezone(clean)) {
    throw new Error(`Invalid IANA timezone: ${timezone}`);
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: clean,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = formatter.formatToParts(instant);
  const getNum = (type: string) =>
    Number.parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);

  let hour = getNum('hour');
  if (hour === 24) hour = 0;

  const zonedAsUtcMs = Date.UTC(
    getNum('year'),
    getNum('month') - 1,
    getNum('day'),
    hour,
    getNum('minute'),
    getNum('second')
  );
  const exactUtcMs = Math.floor(instant.getTime() / 1000) * 1000;
  return Math.round((zonedAsUtcMs - exactUtcMs) / 60000);
}

/**
 * Converts a local calendar date (`YYYY-MM-DD`) and local clock time (`HH:mm`)
 * in a given IANA timezone to the corresponding UTC ISO 8601 timestamp.
 * Handles Malta DST transitions cleanly with two-pass offset convergence.
 */
export function zonedDateTimeToUtcIso(
  dateStr: string,
  timeStr: string,
  timezone: string
): string {
  const cleanTz = timezone.trim();
  if (!isValidIanaTimezone(cleanTz)) {
    throw new Error(`Invalid IANA timezone: ${timezone}`);
  }
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeStr.trim());
  if (!dateMatch || !timeMatch) {
    throw new Error('Invalid date or time format.');
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  // Verify real calendar date (reject e.g. Feb 30)
  const checkUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  if (
    checkUtc.getUTCFullYear() !== year ||
    checkUtc.getUTCMonth() + 1 !== month ||
    checkUtc.getUTCDate() !== day
  ) {
    throw new Error('Invalid calendar date.');
  }

  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const guessOffset = getTimeZoneOffsetMinutes(cleanTz, new Date(targetWallMs));
  let candidate = new Date(targetWallMs - guessOffset * 60000);
  const refinedOffset = getTimeZoneOffsetMinutes(cleanTz, candidate);
  if (refinedOffset !== guessOffset) {
    candidate = new Date(targetWallMs - refinedOffset * 60000);
  }
  return candidate.toISOString();
}

export function formatEventInTimezone(
  iso: string,
  timezone: string
): {
  dateKey: string;
  timeLabel: string;
  shortDateLabel: string;
  fullDateLabel: string;
  zoneName: string;
} {
  const cleanTz = timezone.trim();
  if (!isValidIanaTimezone(cleanTz)) {
    throw new Error(`Invalid IANA timezone: ${timezone}`);
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid timestamp.');
  }

  const dateKey = getLocalDateString(cleanTz, date);
  const timeLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: cleanTz,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  const shortDateLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: cleanTz,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);

  const fullDateLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: cleanTz,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date);

  const tzParts = new Intl.DateTimeFormat('en-US', {
    timeZone: cleanTz,
    timeZoneName: 'short',
  }).formatToParts(date);
  const zoneName =
    tzParts.find((p) => p.type === 'timeZoneName')?.value ?? cleanTz;

  return {
    dateKey,
    timeLabel,
    shortDateLabel,
    fullDateLabel,
    zoneName,
  };
}

export function formatTimeInputInTimezone(
  iso: string,
  timezone: string
): string {
  const cleanTz = timezone.trim();
  if (!isValidIanaTimezone(cleanTz)) {
    throw new Error(`Invalid IANA timezone: ${timezone}`);
  }
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: cleanTz,
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  let hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
  if (hh === '24') hh = '00';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hh}:${mm}`;
}
