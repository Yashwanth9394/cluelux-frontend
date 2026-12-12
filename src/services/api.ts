/**
 * API Service for fetching daily word from backend
 */

import { track } from '../lib/analytics';
import { getVisitorId } from '../lib/visitorId';

export interface DailyWordResponse {
  date: string;
  word: string;
  hints: string[];
  fact?: string;
  /** A short sentence using the word, shown after the game. */
  example?: string;
  /** Where the word comes from, shown after the game. */
  origin?: string;
  /** Yesterday's player count. The backend leaves it out when it is too small to show. */
  yesterdayPlayers?: number;
}

declare global {
  interface Window {
    __earlyWord?: { date: string; promise: Promise<DailyWordResponse> };
  }
}

// Backend API endpoint - update this after deploying CDK stack
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

// Prod's direct API Gateway URL (never the custom CloudFront in front of it).
// Not a secret - same URL already used for normal API calls, just without
// that CDN, which only allows GET/HEAD/OPTIONS - so this is also what any
// POST (like recording a play, below) against prod has to use instead.
const PREVIEW_API_URL = 'https://qp5p347l9l.execute-api.us-east-1.amazonaws.com/prod';

/**
 * The URL to call for anything that must bypass the custom prod CloudFront
 * (which rejects POST outright). UAT's own VITE_API_URL is already a direct
 * API Gateway URL (UAT has no custom CloudFront in front of it at all), so
 * it needs no swap; only prod's CloudFront URL does.
 */
function getDirectApiUrl(): string {
  return API_BASE_URL.includes('cloudfront.net') ? PREVIEW_API_URL : API_BASE_URL;
}

/**
 * Dev-only override to load a specific date instead of real "today" - e.g. to
 * play through Nov 1's word before Nov 1 actually arrives. Set VITE_PREVIEW_DATE
 * and VITE_PREVIEW_KEY in a local .env.local (gitignored, never committed, never
 * part of a production build - import.meta.env.DEV is statically false in
 * `vite build`, so this whole branch is dead-code-eliminated from the real bundle).
 */
function getPreviewOverride(): { date: string; key: string } | null {
  if (!import.meta.env.DEV) return null;
  const date = import.meta.env.VITE_PREVIEW_DATE;
  const key = import.meta.env.VITE_PREVIEW_KEY;
  if (!date || !key) return null;
  return { date, key };
}

/**
 * Shared-link date override, e.g. https://uat.../?date=2026-11-05 - lets a
 * tester hand someone a link to a specific day's puzzle. No secret involved;
 * the backend only honors this when OPEN_DATE_OVERRIDE is set (UAT only -
 * see GetDailyWordHandler.java), so this is a harmless no-op against prod
 * regardless of what's in this function.
 */
function getSharedDateOverride(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('date');
}

/**
 * Get today's date in ET timezone (YYYY-MM-DD format)
 */
function getTodayET(): string {
  const etDate = new Date().toLocaleString('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });

  // Parse MM/DD/YYYY to YYYY-MM-DD
  const [month, day, year] = etDate.split('/');
  return `${year}-${month}-${day}`;
}

/**
 * Fetch today's word and hints from the backend
 */
export async function fetchDailyWord(signal?: AbortSignal, baseUrl: string = API_BASE_URL): Promise<DailyWordResponse> {
  const preview = getPreviewOverride();
  const sharedDate = getSharedDateOverride();
  let fullUrl: string;
  // When no specific day was asked for, the answer must be today's (ET). A CDN copy
  // from yesterday is rejected so the retry goes to the other route instead.
  let mustBeToday: string | null = null;
  if (preview) {
    console.warn(`[DEV PREVIEW] Loading ${preview.date} instead of today. Remove VITE_PREVIEW_DATE from .env.local to go back to normal.`);
    fullUrl = `${PREVIEW_API_URL}/daily-word?previewDate=${preview.date}&previewKey=${preview.key}`;
  } else if (sharedDate) {
    fullUrl = `${baseUrl}/daily-word?date=${sharedDate}`;
  } else {
    // Add date as cache-busting parameter
    // This ensures each day gets a unique URL, so CloudFront caches separately
    // No manual invalidation needed! 🎯
    const today = getTodayET();
    mustBeToday = today;
    fullUrl = `${baseUrl}/daily-word?v=${today}`;
  }

  try {
    // no-store: the Lambda's Cache-Control header is meant for CloudFront's
    // edge cache (prod) and is harmless there either way, but without this
    // the player's own browser also honors it - which silently serves stale
    // data for hours against the UAT backend (no CDN in front to begin with).
    // index.html starts this same request before the app has even downloaded, so the
    // word is usually already here. It is used once; any problem falls through to a
    // normal request below.
    let data: DailyWordResponse | undefined;
    const early = typeof window !== 'undefined' ? window.__earlyWord : undefined;
    if (early && baseUrl === '' && mustBeToday !== null && early.date === mustBeToday) {
      window.__earlyWord = undefined;
      try { data = await early.promise; } catch { data = undefined; }
    }

    if (!data) {
      const response = await fetch(fullUrl, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
        },
        signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      data = await response.json() as DailyWordResponse;
    }
    
    // Validate response
    if (!data.word || !data.hints || !Array.isArray(data.hints)) {
      throw new Error('Invalid response format from API');
    }

    if (mustBeToday !== null && data.date !== mustBeToday) {
      throw new Error(`Stale word: got ${data.date}, wanted ${mustBeToday}`);
    }

    return data;
  } catch (error) {
    console.error('Error fetching daily word:', error);

    // Throw error so App.tsx can handle fallback properly
    throw error;
  }
}

// A failed word fetch is usually transient (a flaky mobile connection, a cold
// connection, a brief edge hiccup), so try a few times before giving up.
// "Full jitter" backoff: wait a random time between 0 and an exponentially
// growing ceiling, so players who fail at the same moment don't all retry in
// the same instant. (Pattern: AWS Architecture Blog, "Exponential Backoff And
// Jitter".)
const WORD_FETCH_ATTEMPTS = 4; // 1 try + 3 retries
const WORD_FETCH_BASE_DELAY_MS = 500;
const WORD_FETCH_MAX_DELAY_MS = 4000;
const WORD_FETCH_TIMEOUT_MS = 8000; // a hung request counts as a failure

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Second route to the word. Prod normally serves it as a static file through
// CloudFront + S3. If that route fails, alternate attempts go straight to the
// original API Gateway -> Lambda -> DynamoDB path instead, which shares no
// piece with the first (different hostname, different origin, computes
// "today" itself). Only set when the primary is the prod CloudFront URL; on
// UAT/local the primary already is the API Gateway, so there is no second route.
const FALLBACK_API_URL: string | null = getDirectApiUrl() !== API_BASE_URL ? getDirectApiUrl() : null;

// Route names reported to analytics. "cdn" = the static file via CloudFront + S3
// (prod primary), "lambda" = the API Gateway -> Lambda fallback, "api" = the
// single route on UAT/local.
const PRIMARY_ROUTE = FALLBACK_API_URL !== null ? 'cdn' : 'api';

// On the real site the word is requested from cluelux.com itself (Amplify passes
// /daily-word through to the CDN). Same site means the browser makes no cross-site
// request, so there is no CORS check to fail - Chrome was blocking the direct CDN
// call. Anywhere else (UAT, local) the configured API address is used unchanged.
const SAME_ORIGIN_HOSTS = ['cluelux.com', 'www.cluelux.com'];
const PRIMARY_BASE =
  typeof window !== 'undefined' && API_BASE_URL.includes('cloudfront.net') && SAME_ORIGIN_HOSTS.includes(window.location.hostname)
    ? ''
    : API_BASE_URL;

/** A short, non-identifying label for why an attempt failed (no URLs, no text). */
function failureReason(error: unknown): string {
  if (error instanceof DOMException && error.name === 'AbortError') return 'timeout';
  const message = error instanceof Error ? error.message : '';
  const status = message.match(/status: (\d+)/);
  if (status) return `http_${status[1]}`;
  if (message.startsWith('Invalid response')) return 'invalid_response';
  if (message.startsWith('Stale word')) return 'stale_word';
  return 'network';
}

/**
 * fetchDailyWord with retries. Attempts alternate: primary, fallback route,
 * primary, fallback route (when a fallback route exists). Throws the last
 * error if every attempt fails; the caller shows an error screen rather than
 * substituting a made-up word.
 *
 * Reports one analytics event per load, `word_load`, saying which route finally
 * served the word (or "failed"), how many attempts it took, and why each failed
 * attempt failed - so "who went through S3 and who went through the Lambda"
 * can be answered per player and per region in PostHog.
 */
export async function fetchDailyWordWithRetry(): Promise<DailyWordResponse> {
  const started = Date.now();
  const failed: { route: string; reason: string }[] = [];
  let lastError: unknown;
  for (let attempt = 0; attempt < WORD_FETCH_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WORD_FETCH_TIMEOUT_MS);
    const fallbackUrl = attempt % 2 === 1 ? FALLBACK_API_URL : null;
    const route = fallbackUrl !== null ? 'lambda' : PRIMARY_ROUTE;
    const baseUrl = fallbackUrl ?? PRIMARY_BASE;
    try {
      const data = await fetchDailyWord(controller.signal, baseUrl);
      track('word_load', { route, attempts: attempt + 1, failed, duration_ms: Date.now() - started });
      return data;
    } catch (error) {
      lastError = error;
      failed.push({ route, reason: failureReason(error) });
    } finally {
      clearTimeout(timer);
    }
    if (attempt < WORD_FETCH_ATTEMPTS - 1) {
      const ceiling = Math.min(WORD_FETCH_MAX_DELAY_MS, WORD_FETCH_BASE_DELAY_MS * 2 ** attempt);
      await sleep(Math.random() * ceiling);
    }
  }
  track('word_load', { route: 'failed', attempts: WORD_FETCH_ATTEMPTS, failed, duration_ms: Date.now() - started });
  throw lastError;
}

/**
 * Records one completed game (win or loss) against a date and returns the
 * running total of plays for that date. Call exactly once, at the moment
 * a game actually ends - never on page load/restore of an already-finished
 * game, or it double-counts. Non-fatal by design: the game has already
 * ended either way, so a failed network call here shouldn't disrupt that -
 * it just means no count to show.
 */
export async function recordPlay(
  date: string | null,
  won?: boolean,
  guesses?: number,
  mode: 'daily' | 'archive' | 'random' = 'daily',
  hints?: number
): Promise<number | null> {
  try {
    let url = `${getDirectApiUrl()}/daily-word/plays?mode=${mode}`;
    if (date) url += `&date=${date}`;
    if (won !== undefined) url += `&won=${won}`;
    if (guesses !== undefined) url += `&guesses=${guesses}`;
    if (hints !== undefined) url += `&hints=${hints}`;
    const response = await fetch(url, { method: 'POST', cache: 'no-store' });
    if (!response.ok) return null;
    const data = await response.json();
    return typeof data.count === 'number' ? data.count : null;
  } catch (error) {
    console.error('Error recording play:', error);
    return null;
  }
}

/**
 * Tells the backend this device reached a stage of today's puzzle ("opened" =
 * the word loaded, "started" = first guess). The backend counts each device once
 * per day per stage, so reloads and retries are harmless. Fire-and-forget: a
 * failed count must never disturb the game.
 */
export type VisitStage = 'opened' | 'started' | 'hint1' | 'hint2' | 'hint3' | 'hint4' | 'hint5';

export async function recordVisit(stage: VisitStage, date: string): Promise<void> {
  const sentKey = `cluelux_visit_${stage}_${date}`;
  try {
    if (sessionStorage.getItem(sentKey)) return;
  } catch {
    // sessionStorage blocked: send anyway, the backend de-duplicates.
  }
  const url = `${getDirectApiUrl()}/daily-word/visit?stage=${stage}&date=${encodeURIComponent(date)}&id=${encodeURIComponent(getVisitorId())}`;
  // The backend can briefly refuse a call when many people arrive at once, so
  // try up to three times with a short random wait. Counting twice is harmless.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { method: 'POST', cache: 'no-store', keepalive: true });
      if (response.ok) {
        try {
          sessionStorage.setItem(sentKey, '1');
        } catch {
          // ignore
        }
        return;
      }
    } catch {
      // Offline or blocked: fall through and retry.
    }
    await sleep(300 + Math.random() * 1200);
  }
}

/**
 * Format the daily word data for the game
 */
export function formatDailyWordForGame(data: DailyWordResponse) {
  // Launch day (Nov 1, 2026) is #1. Anything before that counts backward
  // (Oct 31 = 0, Oct 30 = -1, ...) rather than using an arbitrary epoch.
  const gameNumber = Math.floor(
    (new Date(data.date).getTime() - new Date('2026-11-01').getTime()) /
    (1000 * 60 * 60 * 24)
  ) + 1;

  return {
    date: data.date,
    gameNumber,
    wordLength: data.word.length,
    answer: data.word.toUpperCase(),
    answerLower: data.word.toLowerCase(),
    hints: data.hints,
    validWords: [], // Add word validation if needed
    metadata: {
      difficulty: 'medium',
      category: 'general',
      generatedAt: data.date,
      fact: data.fact,
      example: data.example,
      origin: data.origin,
      yesterdayPlayers: data.yesterdayPlayers,
    },
  };
}

export type Challenge = ReturnType<typeof formatDailyWordForGame>;

/**
 * Inert stand-in held in state until the real word arrives. It is never shown
 * to a player: App renders a loading screen, or an error screen if the fetch
 * fails, instead of the game board. It deliberately contains no real word.
 */
export const EMPTY_CHALLENGE: Challenge = {
  date: '',
  gameNumber: 0,
  wordLength: 0,
  answer: '',
  answerLower: '',
  hints: [],
  validWords: [],
  metadata: { difficulty: '', category: '', generatedAt: '', fact: undefined, example: undefined, origin: undefined, yesterdayPlayers: undefined },
};
