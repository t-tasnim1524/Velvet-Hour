export interface RelationshipStats {
  totalDays: number;
  years: number;
  months: number;
  remainingDays: number;
  nextAnniversaryNumber: number;
  nextAnniversaryDate: Date;
  daysUntilAnniversary: number;
  startYear: number;
  formattedStartDate: string;
  formattedNextAnniversary: string;
}

function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return new Date(dateStr);
  return new Date(y, m - 1, d);
}

export function calculateRelationshipStats(
  startDateStr: string,
  referenceDate: Date = new Date()
): RelationshipStats {
  const start = parseLocalDate(startDateStr);
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const msPerDay = 1000 * 60 * 60 * 24;
  const rawDiff = Math.floor((today.getTime() - start.getTime()) / msPerDay);
  const totalDays = Math.max(0, rawDiff);

  // Calendar-accurate years, months, days
  let years = today.getFullYear() - start.getFullYear();
  let months = today.getMonth() - start.getMonth();
  let remainingDays = today.getDate() - start.getDate();

  if (remainingDays < 0) {
    months -= 1;
    const prevMonthLastDay = new Date(
      today.getFullYear(),
      today.getMonth(),
      0
    ).getDate();
    remainingDays += prevMonthLastDay;
  }

  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years < 0) {
    years = 0;
    months = 0;
    remainingDays = 0;
  }

  // Next anniversary
  let nextAnniv = new Date(
    today.getFullYear(),
    start.getMonth(),
    start.getDate()
  );
  if (nextAnniv.getTime() <= today.getTime()) {
    nextAnniv = new Date(
      today.getFullYear() + 1,
      start.getMonth(),
      start.getDate()
    );
  }

  const nextAnniversaryNumber = Math.max(
    1,
    nextAnniv.getFullYear() - start.getFullYear()
  );
  const daysUntilAnniversary = Math.max(
    0,
    Math.ceil((nextAnniv.getTime() - today.getTime()) / msPerDay)
  );

  const formatter = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return {
    totalDays,
    years,
    months,
    remainingDays,
    nextAnniversaryNumber,
    nextAnniversaryDate: nextAnniv,
    daysUntilAnniversary,
    startYear: start.getFullYear(),
    formattedStartDate: formatter.format(start),
    formattedNextAnniversary: formatter.format(nextAnniv),
  };
}

export function formatOrdinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays} days ago`;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}
