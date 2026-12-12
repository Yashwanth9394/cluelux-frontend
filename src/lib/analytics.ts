const POSTHOG_KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
const POSTHOG_HOST = (import.meta.env.VITE_POSTHOG_HOST as string) || 'https://us.i.posthog.com';

// PostHog is heavy (the library plus extra scripts), so it is loaded after the game
// is already on screen. Events fired before it is ready wait in a small queue and
// are sent once it starts, so nothing is lost.
type PostHog = typeof import('posthog-js').default;
let client: PostHog | null = null;
let started = false;
const queue: Array<[string, Record<string, unknown> | undefined]> = [];

export function initAnalytics() {
  if (started || !POSTHOG_KEY) return;
  started = true;
  const start = () => {
    import('posthog-js')
      .then(({ default: posthog }) => {
        posthog.init(POSTHOG_KEY, {
          api_host: POSTHOG_HOST,
          autocapture: true,
          capture_pageview: true,
          capture_pageleave: true,
          persistence: 'localStorage',
          // The session recorder and survey scripts are large and unused.
          disable_session_recording: true,
          disable_surveys: true,
        });
        client = posthog;
        for (const [event, props] of queue.splice(0)) posthog.capture(event, props);
      })
      .catch(() => { queue.length = 0; });
  };
  if (document.readyState === 'complete') setTimeout(start, 1500);
  else window.addEventListener('load', () => setTimeout(start, 1500), { once: true });
}

export function track(event: string, properties?: Record<string, unknown>) {
  if (!started) return;
  if (client) client.capture(event, properties);
  else if (queue.length < 50) queue.push([event, properties]);
}

// Game-specific tracking helpers

export function trackGameStart(mode: 'daily' | 'vocab' | 'revise' | 'archive' | 'practice', wordLength?: number) {
  track('game_start', { mode, word_length: wordLength });
}

export function trackGuess(mode: string, guessNumber: number, wordLength: number) {
  track('guess_made', { mode, guess_number: guessNumber, word_length: wordLength });
}

export function trackHintRevealed(mode: string, hintIndex: number, guessNumber: number) {
  track('hint_revealed', { mode, hint_index: hintIndex, guess_number: guessNumber });
}

export function trackGameEnd(mode: string, won: boolean, guesses: number, hintsUsed: number, timeTakenMs: number) {
  track('game_end', {
    mode,
    won,
    guesses,
    hints_used: hintsUsed,
    time_taken_seconds: Math.round(timeTakenMs / 1000),
  });
}

export function trackModeSwitch(from: string, to: string) {
  track('mode_switch', { from, to });
}

export function trackShare(mode: string, method: 'native' | 'clipboard') {
  track('share', { mode, method });
}

export function trackDropOff(mode: string, stage: string, guessNumber?: number) {
  track('drop_off', { mode, stage, guess_number: guessNumber });
}
