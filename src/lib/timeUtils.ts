import type { ShowSessionConfig, ShowSessionName } from '../types';

export interface EndTimePrediction {
  startFormatted: string;
  endFormatted: string;
  endDateStr: string;
  crossesMidnight: boolean;
  totalMinutes: number;
  intervalStartFormatted: string;
  status: 'upcoming' | 'in_progress' | 'ended';
  remainingMinutes: number;
  minutesUntilStart: number;
}

export const DEFAULT_SHOW_SESSIONS: ShowSessionConfig[] = [
  { id: 'Morning', label: 'Morning', startTime: '09:00', endTime: '12:00' },
  { id: 'Matinee', label: 'Matinee', startTime: '12:00', endTime: '15:00' },
  { id: 'Afternoon', label: 'Afternoon', startTime: '15:00', endTime: '18:00' },
  { id: 'Evening', label: 'Evening', startTime: '18:00', endTime: '21:00' },
  { id: 'Night', label: 'Night', startTime: '21:00', endTime: '23:59' },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function timeToMinutesOfDay(timeStr: string): number {
  const [hh, mm] = timeStr.split(':').map((n) => parseInt(n, 10) || 0);
  return Math.max(0, Math.min(1439, hh * 60 + mm));
}

export function formatMinutesAsClock(totalMins: number): string {
  const normalized = ((totalMins % 1440) + 1440) % 1440;
  const h24 = Math.floor(normalized / 60);
  const m = normalized % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad2(m)} ${period}`;
}

export function formatSessionRange(cfg: ShowSessionConfig): string {
  const start = formatMinutesAsClock(timeToMinutesOfDay(cfg.startTime));
  const end = formatMinutesAsClock(timeToMinutesOfDay(cfg.endTime));
  return `${start} – ${end}`;
}

export function classifyShowSession(
  startTimeStr: string,
  configs: ShowSessionConfig[] = DEFAULT_SHOW_SESSIONS,
): ShowSessionName {
  const mins = timeToMinutesOfDay(startTimeStr);
  const activeConfigs = configs.length > 0 ? configs : DEFAULT_SHOW_SESSIONS;

  for (const cfg of activeConfigs) {
    const startM = timeToMinutesOfDay(cfg.startTime);
    const endM = timeToMinutesOfDay(cfg.endTime);
    const isLast = cfg.id === 'Night' || endM >= 1439;
    if (mins >= startM && (isLast ? mins <= endM : mins < endM)) {
      return cfg.id;
    }
  }

  // Fallback for early morning (<09:00) or post-midnight (00:00–05:59)
  if (mins < 360) return 'Night';
  if (mins < 720) return 'Morning';
  if (mins < 900) return 'Matinee';
  if (mins < 1080) return 'Afternoon';
  if (mins < 1260) return 'Evening';
  return 'Night';
}

export function toEpochMinutes(dateStr: string, timeStr: string): number {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const [hh, mm] = timeStr.split(':').map((n) => parseInt(n, 10) || 0);
  return Math.floor(Date.UTC(y || 2026, (m || 1) - 1, d || 1, hh, mm) / 60000);
}

export function schedulesOverlap(
  a: { date: string; startTime: string; durationMin: number; intervalMin: number },
  b: { date: string; startTime: string; durationMin: number; intervalMin: number },
): boolean {
  const aStart = toEpochMinutes(a.date, a.startTime);
  const aEnd = aStart + Math.max(1, a.durationMin) + Math.max(0, a.intervalMin);
  const bStart = toEpochMinutes(b.date, b.startTime);
  const bEnd = bStart + Math.max(1, b.durationMin) + Math.max(0, b.intervalMin);
  return aStart < bEnd && bStart < aEnd;
}

export function formatDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return dateStr;
  const targetUtc = Date.UTC(y, m - 1, d);
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diffDays = Math.round((targetUtc - todayUtc) / 86400000);
  const weekday = new Date(targetUtc).toLocaleDateString('en-IN', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  if (diffDays === 0) return `Today · ${weekday}`;
  if (diffDays === 1) return `Tomorrow · ${weekday}`;
  return weekday;
}

export function predictMovieEndTime(
  dateStr: string,
  startTimeStr: string,
  durationMin: number,
  intervalMin: number,
  nowMs: number = Date.now(),
): EndTimePrediction {
  const [hh, mm] = startTimeStr.split(':').map((n) => parseInt(n, 10) || 0);
  const startMinutesOfDay = hh * 60 + mm;
  const totalMinutes = durationMin + intervalMin;
  const endMinutesOfDay = startMinutesOfDay + totalMinutes;
  const crossesMidnight = endMinutesOfDay >= 1440;
  const intervalAt = startMinutesOfDay + Math.floor(durationMin / 2);

  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const startDate = new Date(y, (m || 1) - 1, d || 1, hh, mm, 0, 0);
  const startMs = startDate.getTime();
  const endMs = startMs + totalMinutes * 60000;

  const endDateObj = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1) + Math.floor(endMinutesOfDay / 1440) * 86400000);
  const endDateStr = endDateObj.toISOString().slice(0, 10);

  let status: EndTimePrediction['status'] = 'upcoming';
  let remainingMinutes = 0;
  let minutesUntilStart = 0;

  if (nowMs < startMs) {
    status = 'upcoming';
    minutesUntilStart = Math.max(0, Math.ceil((startMs - nowMs) / 60000));
    remainingMinutes = totalMinutes;
  } else if (nowMs >= startMs && nowMs < endMs) {
    status = 'in_progress';
    remainingMinutes = Math.max(1, Math.ceil((endMs - nowMs) / 60000));
  } else {
    status = 'ended';
    remainingMinutes = 0;
  }

  return {
    startFormatted: formatMinutesAsClock(startMinutesOfDay),
    endFormatted: formatMinutesAsClock(endMinutesOfDay),
    endDateStr,
    crossesMidnight,
    totalMinutes,
    intervalStartFormatted: formatMinutesAsClock(intervalAt),
    status,
    remainingMinutes,
    minutesUntilStart,
  };
}
