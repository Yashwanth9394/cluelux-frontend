import { daysBetween } from './dates';

const MILESTONES = [7, 30, 100];
const GRACE_COOLDOWN_DAYS = 7;

/**
 * The streak is consecutive calendar days with a win (ET calendar, the same
 * boundary as the daily puzzle). One missed day per 7 is forgiven: the weekly
 * grace day. Two missed days in a row always end the streak.
 */
export interface StreakState {
  currentStreak: number;
  lastWinDate?: string;
  graceUsedDate?: string;
  /** Used only to upgrade stats saved before lastWinDate existed. */
  lastPlayed?: string;
}

type StreakFields = Pick<StreakState, 'currentStreak' | 'lastWinDate' | 'graceUsedDate'>;

/** Stats saved before day-based streaks: a non-zero streak means the last daily game was a win. */
export function lastWinDateOf(s: StreakState): string | undefined {
  return s.lastWinDate ?? (s.currentStreak > 0 ? s.lastPlayed || undefined : undefined);
}

function graceAvailable(graceUsedDate: string | undefined, today: string): boolean {
  return !graceUsedDate || daysBetween(graceUsedDate, today) >= GRACE_COOLDOWN_DAYS;
}

export function streakAfterWin(s: StreakState, today: string): StreakFields {
  const last = lastWinDateOf(s);
  const keep = { graceUsedDate: s.graceUsedDate };
  if (!last) return { currentStreak: 1, lastWinDate: today, ...keep };
  const gap = daysBetween(last, today);
  if (gap <= 0) return { currentStreak: Math.max(s.currentStreak, 1), lastWinDate: last, ...keep };
  if (gap === 1) return { currentStreak: s.currentStreak + 1, lastWinDate: today, ...keep };
  if (gap === 2 && s.currentStreak > 0 && graceAvailable(s.graceUsedDate, today)) {
    return { currentStreak: s.currentStreak + 1, lastWinDate: today, graceUsedDate: today };
  }
  return { currentStreak: 1, lastWinDate: today, ...keep };
}

export function streakAfterLoss(s: StreakState): StreakFields {
  return { currentStreak: 0, lastWinDate: lastWinDateOf(s), graceUsedDate: s.graceUsedDate };
}

/** The streak to show right now, which is 0 once it can no longer be saved by a win today. */
export function effectiveStreak(s: StreakState, today: string): number {
  if (s.currentStreak <= 0) return 0;
  const last = lastWinDateOf(s);
  if (!last) return s.currentStreak;
  const gap = daysBetween(last, today);
  if (gap <= 1) return s.currentStreak;
  if (gap === 2 && graceAvailable(s.graceUsedDate, today)) return s.currentStreak;
  return 0;
}

/** Cross-device merge: keep the streak from the device that won most recently. */
export function mergeStreaks(a: StreakState, b: StreakState): StreakFields {
  const la = lastWinDateOf(a) ?? '';
  const lb = lastWinDateOf(b) ?? '';
  const graceUsedDate = [a.graceUsedDate, b.graceUsedDate].filter(Boolean).sort().pop();
  if (la === lb) return { currentStreak: Math.max(a.currentStreak, b.currentStreak), lastWinDate: la || undefined, graceUsedDate };
  const winner = la > lb ? a : b;
  return { currentStreak: winner.currentStreak, lastWinDate: (la > lb ? la : lb) || undefined, graceUsedDate };
}

/**
 * One line about the player's current streak, or null when there is nothing
 * to say.
 */
export function describeStreak(streak: number, bestStreak = 0): string | null {
  if (streak < 1) return null;
  if (MILESTONES.includes(streak)) return `🎉 ${streak}-day streak!`;
  const next = MILESTONES.find((m) => m > streak);
  // Back after a gap: say it kindly and start counting again.
  const restart = streak === 1 && bestStreak > 1;
  const label = restart ? 'A new streak starts today' : `${streak}-day streak`;
  if (next === undefined) return label;
  return `${label} · ${next - streak} more to reach ${next}`;
}
