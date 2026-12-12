import { useState, useEffect, lazy, Suspense } from 'react';
import { GameBoard } from './components/GameBoard';
import { Keyboard } from './components/Keyboard';
import { HintDisplay } from './components/HintDisplay';
import { FirstTimeExperience, shouldShowTutorial } from './components/FirstTimeExperience';
import { Button } from './components/ui/button';
import { Alert, AlertDescription } from './components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './components/ui/dialog';
import { Toaster } from './components/ui/sonner';
import { toast } from 'sonner';

// Import our game engines
import { preloadWordList, isWordListReady } from './lib/validationEngine';
import { evaluateGuess, isWinningGuess, getMaxAttempts, updateKeyboardState, initializeKeyboardState, validateGuessInput } from './lib/gameEngine';
import { initializeHints, updateHintStates, revealHint, getRevealedHintsCount } from './lib/hintManager';
import { saveGameState, loadGameState, clearGameState, loadStats, saveStats, updateStats, isCurrentGameToday, hasTodayBeenPlayed } from './lib/localStorage';

// Import types
import type { TileState, KeyState, GameStatus, GameState, HintState, GameMode } from './types/game.types';

// Import personality utilities
import { getCombinedGreeting, getDiscoveryMessage, getVictoryMessage } from './utils/personality';

// Import API service
import { fetchDailyWordWithRetry, formatDailyWordForGame, recordPlay, recordVisit, EMPTY_CHALLENGE } from './services/api';
import type { Challenge, VisitStage } from './services/api';
import { pushProgress } from './services/syncService';

import { shareResult } from './lib/shareCard';
import { describeStreak, effectiveStreak } from './lib/streakMilestones';
import { RecapCard } from './components/RecapCard';
import { SettingsDialog } from './components/SettingsDialog';
const ArchiveExperience = lazy(() => import('./components/archive/ArchiveExperience').then((m) => ({ default: m.ArchiveExperience })));
const Dashboard = lazy(() => import('./components/Dashboard').then((m) => ({ default: m.Dashboard })));
import { ErrorBoundary } from './components/ErrorBoundary';
const VocabExperience = lazy(() => import('./components/VocabExperience').then((m) => ({ default: m.VocabExperience })));
const ReviseExperience = lazy(() => import('./components/ReviseExperience').then((m) => ({ default: m.ReviseExperience })));
import { getAccessTier } from './lib/archiveStore';
import { saveActiveView, loadActiveView } from './lib/vocabStore';
import { trackGuess, trackHintRevealed, trackGameEnd, trackModeSwitch, trackShare, trackDropOff } from './lib/analytics';
import { NEO_BUTTER, NEO_MINT } from './lib/neo';
import { ClueLuxLogo } from './components/ClueLuxLogo';

// The archive and special puzzles stay dark unless this is explicitly on.
const ARCHIVE_ENABLED = import.meta.env.VITE_FEATURE_ARCHIVE === 'true';

function GearIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

// Small monochrome icons (stroke = currentColor, like lucide-react's icons
// were) so these render in the surrounding text color instead of a colored
// emoji glyph.
function InfoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

function TrophyIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

export default function App() {
  // Today's challenge data, loaded from the API. EMPTY_CHALLENGE is an inert
  // placeholder that is never shown: until the real word arrives (or if it
  // can't be fetched) the loading or error screen is rendered instead.
  const [challenge, setChallenge] = useState<Challenge>(EMPTY_CHALLENGE);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [gameMode, setGameMode] = useState<GameMode>('daily');
  const MAX_GUESSES = getMaxAttempts(challenge.wordLength);
  // Grid width to show before the real word length is known: what the early request
  // already told us, else the length last time, else 6. The grid snaps to the truth
  // as soon as the word arrives.
  const provisionalLength = (() => {
    const early = (window as unknown as { __cols?: number }).__cols;
    if (early) return early;
    try { const last = Number(localStorage.getItem('cluelux_last_len')); if (last >= 5 && last <= 8) return last; } catch { /* ignore */ }
    return 6;
  })();

  // Tutorial state
  const [showTutorial, setShowTutorial] = useState(() => {
    if (!shouldShowTutorial()) return false;
    // Don't show tutorial if the user already finished today's puzzle
    const saved = loadGameState();
    return !saved || saved.gameStatus === 'playing';
  });

  // Game state
  const [guesses, setGuesses] = useState<string[]>([]);
  const [currentGuess, setCurrentGuess] = useState('');
  // Letters typed before today's word has arrived. They are kept aside and move into the
  // real guess once the true word length is known (cut to fit if the word is shorter).
  const [preGuess, setPreGuess] = useState('');
  const [pendingEnter, setPendingEnter] = useState(false);
  const [evaluations, setEvaluations] = useState<TileState[][]>([]);
  const [keyStates, setKeyStates] = useState<Record<string, KeyState>>(initializeKeyboardState());
  const [gameStatus, setGameStatus] = useState<GameStatus>('playing');
  const [errorMessage, setErrorMessage] = useState('');
  const [showResult, setShowResult] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [view, setView] = useState<'daily' | 'archive' | 'vocab' | 'revise' | 'dashboard'>(() => {
    if (window.location.hash === '#ops-7x9k2m') return 'dashboard';
    // Deep link from the /archive/ page: "Play the Archive" opens straight to it.
    if (new URLSearchParams(window.location.search).get('play') === 'archive') {
      saveActiveView('archive');
      window.history.replaceState(null, '', '/');
      return 'archive';
    }
    const saved = loadActiveView();
    if (saved && (saved === 'vocab' || saved === 'revise' || saved === 'archive')) {
      // Only restore non-daily view if daily has been played
      const dailyState = loadGameState();
      const todayET = new Date().toLocaleString('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
      const [month, day, year] = todayET.split('/');
      const todayDate = `${year}-${month}-${day}`;
      if (dailyState && dailyState.date === todayDate && dailyState.gameStatus !== 'playing') {
        return saved as 'vocab' | 'revise' | 'archive';
      }
    }
    return 'daily';
  });
  const changeView = (v: typeof view) => { trackModeSwitch(view, v); setView(v); saveActiveView(v); };
  const [showViewDropdown, setShowViewDropdown] = useState(false);
  const [shakeRow, setShakeRow] = useState<number | null>(null);
  const [timeUntilNext, setTimeUntilNext] = useState('');
  const [playsToday, setPlaysToday] = useState<number | null>(null);

  // Hint system
  const [hintStates, setHintStates] = useState<HintState[]>(() => initializeHints(challenge.hints));
  const [hintsUsedPerGuess, setHintsUsedPerGuess] = useState<boolean[]>([]);

  // Fetch today's word from backend (retries with jitter inside
  // fetchDailyWordWithRetry). If every attempt fails, show the error screen
  // with a "Try again" button instead of a substitute word.
  const loadDailyWord = async () => {
    setLoadFailed(false);
    setIsLoading(true);
    try {
      const data = await fetchDailyWordWithRetry();
      const formattedData = formatDailyWordForGame(data);
      setChallenge(formattedData);
      void preloadWordList(formattedData.wordLength);
      try { localStorage.setItem('cluelux_last_len', String(formattedData.wordLength)); } catch { /* storage unavailable */ }
      setHintStates(initializeHints(formattedData.hints));
      recordVisit('opened', formattedData.date);
    } catch (error) {
      console.error('Failed to load daily word:', error);
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDailyWord();
  }, []);

  // Initialize or restore game
  useEffect(() => {
    // Wait for the word. Also do nothing if it failed to load: with no real
    // word there is nothing to restore, and the "start fresh" branch below
    // would wipe the player's saved game.
    if (isLoading || loadFailed) return;

    const savedState = loadGameState();

    if (savedState && isCurrentGameToday(challenge.date)) {
      // Restore saved game
      setGuesses(savedState.guesses);
      setEvaluations(savedState.evaluations);
      setGameStatus(savedState.gameStatus);
      setGameMode(savedState.gameMode || 'daily'); // Restore game mode with fallback

      // Restore hints used per guess tracking
      if (savedState.hintsUsedPerGuess) {
        setHintsUsedPerGuess(savedState.hintsUsedPerGuess);
      }
      
      // Rebuild keyboard state
      let keys = initializeKeyboardState();
      savedState.guesses.forEach((guess, idx) => {
        keys = updateKeyboardState(keys, guess, savedState.evaluations[idx]);
      });
      setKeyStates(keys);
      
      // Restore hint states
      const restoredHints = initializeHints(challenge.hints);
      const updatedHints = updateHintStates(restoredHints, savedState.guesses.length, challenge.wordLength);
      // Mark revealed hints based on saved state
      updatedHints.forEach((hint, idx) => {
        if (idx < savedState.hintsRevealed) {
          hint.revealed = true;
        }
      });
      setHintStates(updatedHints);
      
      if (savedState.gameStatus !== 'playing') {
        setShowResult(true);
      }
    } else {
      // Start fresh game
      clearGameState();
    }

    // Carry over anything typed while the word was still on its way.
    if (preGuess) {
      const finishedToday = savedState && isCurrentGameToday(challenge.date) && savedState.gameStatus !== 'playing';
      if (!finishedToday) setCurrentGuess(preGuess.slice(0, challenge.wordLength));
      setPreGuess('');
    }
  }, [isLoading, loadFailed, challenge]);

  // Enter pressed before the word arrived: run it once the word is here and the row is full.
  useEffect(() => {
    if (isLoading || loadFailed || !pendingEnter) return;
    if (preGuess !== '') return; // the typed letters are still moving into the real row
    setPendingEnter(false);
    if (currentGuess.length === challenge.wordLength && gameStatus === 'playing') handleEnter();
  }, [isLoading, loadFailed, pendingEnter, currentGuess, preGuess]);

  // Keyboard input handling
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (gameStatus !== 'playing') return;

      if (e.key === 'Enter') {
        handleEnter();
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (/^[a-zA-Z]$/.test(e.key)) {
        handleKeyPress(e.key.toUpperCase());
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentGuess, guesses, gameStatus, isLoading, preGuess, provisionalLength]);

  // Auto-show result when game ends (delayed for victory animation)
  useEffect(() => {
    if (gameStatus === 'won') {
      // Steve Jobs principle: Let them SAVOR the moment
      // Don't rush them with dialogs - let them breathe and feel smart
      // 7 seconds of pure satisfaction before we ask them to do anything
      setTimeout(() => setShowResult(true), 7000);
    } else if (gameStatus === 'lost') {
      setShowResult(true);
    }
  }, [gameStatus]);

  // Countdown timer for next puzzle
  useEffect(() => {
    const calculateTimeUntilMidnightET = () => {
      const now = new Date();
      const etDateStr = now.toLocaleString('en-US', { timeZone: 'America/New_York' });
      const etNow = new Date(etDateStr);
      const midnightET = new Date(etNow);
      midnightET.setHours(24, 0, 0, 0);

      const diff = midnightET.getTime() - etNow.getTime();

      // Check if time is up
      if (diff <= 0) {
        return '0:00:00';
      }

      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      return `${hours}h ${minutes}m ${seconds}s`;
    };

    // Update immediately
    setTimeUntilNext(calculateTimeUntilMidnightET());

    // Update every second
    const interval = setInterval(() => {
      setTimeUntilNext(calculateTimeUntilMidnightET());
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const handleKeyPress = (key: string) => {
    if (isLoading) {
      if (preGuess.length < provisionalLength) setPreGuess(preGuess + key);
      return;
    }
    if (currentGuess.length < challenge.wordLength) {
      setCurrentGuess(currentGuess + key);
    }
  };

  const handleBackspace = () => {
    if (isLoading) { setPreGuess(preGuess.slice(0, -1)); return; }
    setCurrentGuess(currentGuess.slice(0, -1));
  };

  const handleEnter = (afterWait = false) => {
    if (isLoading) { if (preGuess.length > 0) setPendingEnter(true); return; }
    // The dictionary for this word length may still be downloading (typed-ahead Enter, slow
    // connection). Wait for it, so a made-up word is never accepted as a guess.
    if (afterWait !== true && !isWordListReady(challenge.wordLength)) {
      void preloadWordList(challenge.wordLength).then(() => handleEnter(true));
      return;
    }
    // Validate guess
    const validation = validateGuessInput(currentGuess, challenge.wordLength);
    
    if (!validation.valid) {
      // Shake animation for inline feedback
      const currentRow = guesses.length;
      setShakeRow(currentRow);
      setTimeout(() => setShakeRow(null), 500);

      setErrorMessage(validation.error || 'Invalid guess');
      setTimeout(() => setErrorMessage(''), 2000);
      return;
    }

    // Evaluate guess
    const evaluation = evaluateGuess(currentGuess, challenge.answer);
    const newGuesses = [...guesses, currentGuess];
    const newEvaluations = [...evaluations, evaluation];
    
    // Track if any hint was revealed before this guess
    const anyHintUsed = hintStates.some(hint => hint.revealed);
    const newHintsUsedPerGuess = [...hintsUsedPerGuess, anyHintUsed];
    
    setGuesses(newGuesses);
    setEvaluations(newEvaluations);
    setCurrentGuess('');
    setHintsUsedPerGuess(newHintsUsedPerGuess);
    trackGuess('daily', newGuesses.length, challenge.wordLength);
    if (newGuesses.length === 1 && gameMode === 'daily') recordVisit('started', challenge.date);

    // Update keyboard
    const newKeyStates = updateKeyboardState(keyStates, currentGuess, evaluation);
    setKeyStates(newKeyStates);

    // Check win condition
    if (isWinningGuess(evaluation)) {
      setGameStatus('won');
      trackGameEnd('daily', true, newGuesses.length, getRevealedHintsCount(hintStates), 0);

      const finalState: GameState = {
        date: challenge.date,
        gameNumber: challenge.gameNumber,
        gameMode: gameMode,
        guesses: newGuesses,
        evaluations: newEvaluations,
        hintsRevealed: getRevealedHintsCount(hintStates),
        hintsUsedPerGuess: newHintsUsedPerGuess,
        gameStatus: 'won',
        startTime: Date.now(),
        wordLength: challenge.wordLength,
      };
      saveGameState(finalState);

      // Update stats
      const stats = loadStats();
      const newStats = updateStats(stats, finalState);
      saveStats(newStats);
      pushProgress();

      // Daily challenge only - practice completions aren't "today's puzzle"
      // and shouldn't count toward or be compared against that total.
      if (gameMode === 'daily') {
        recordPlay(challenge.date, true, newGuesses.length, 'daily', getRevealedHintsCount(hintStates)).then(setPlaysToday);
      }

      // Steve Jobs: SILENCE is golden
      // No toast. No noise. Just let the green tiles speak.
      // The user KNOWS they won. Don't tell them what they already feel.
      return;
    }

    // Update hints based on guess count (unlock next hint after each guess)
    const newHintStates = updateHintStates(hintStates, newGuesses.length, challenge.wordLength);
    setHintStates(newHintStates);

    // Check lose condition
    if (newGuesses.length >= MAX_GUESSES) {
      setGameStatus('lost');
      trackGameEnd('daily', false, newGuesses.length, getRevealedHintsCount(hintStates), 0);
      const finalState: GameState = {
        date: challenge.date,
        gameNumber: challenge.gameNumber,
        gameMode: gameMode,
        guesses: newGuesses,
        evaluations: newEvaluations,
        hintsRevealed: getRevealedHintsCount(hintStates),
        hintsUsedPerGuess: newHintsUsedPerGuess,
        gameStatus: 'lost',
        startTime: Date.now(),
        wordLength: challenge.wordLength,
      };
      saveGameState(finalState);

      // Update stats
      const stats = loadStats();
      const newStats = updateStats(stats, finalState);
      saveStats(newStats);
      pushProgress();

      if (gameMode === 'daily') {
        recordPlay(challenge.date, false, newGuesses.length, 'daily', getRevealedHintsCount(hintStates)).then(setPlaysToday);
      }
      return;
    }

    // Save game state
    const currentState: GameState = {
      date: challenge.date,
      gameNumber: challenge.gameNumber,
      gameMode: gameMode,
      guesses: newGuesses,
      evaluations: newEvaluations,
      hintsRevealed: getRevealedHintsCount(hintStates),
      hintsUsedPerGuess: newHintsUsedPerGuess,
      gameStatus: 'playing',
      startTime: Date.now(),
      wordLength: challenge.wordLength,
    };
    saveGameState(currentState);
  };

  const handleRevealHint = (index: number) => {
    trackHintRevealed('daily', index, guesses.length);
    const newHintStates = revealHint(hintStates, index);
    setHintStates(newHintStates);

    // Count the person once per hint, only when a hint really opened mid-game
    // (not a locked one, and not one read after the puzzle is over).
    if (gameStatus === 'playing' && gameMode === 'daily' && !hintStates[index]?.revealed && newHintStates[index]?.revealed && index < 5) {
      recordVisit(`hint${index + 1}` as VisitStage, challenge.date);
    }

    // Save updated state
    const currentState = loadGameState();
    if (currentState) {
      currentState.hintsRevealed = getRevealedHintsCount(newHintStates);
      saveGameState(currentState);
    }
  };

  const handleNewGame = () => {
    window.location.reload();
  };

  const handleShare = async () => {
    const totalHintsUsed = getRevealedHintsCount(hintStates);

    const result = await shareResult({
      gameNumber: challenge.gameNumber,
      evaluations,
      hintsUsed: totalHintsUsed,
      won: gameStatus === 'won',
      maxGuesses: MAX_GUESSES,
      totalHints: hintStates.length,
    });

    if (result === 'shared') {
      trackShare('daily', 'native');
    } else if (result === 'clipboard') {
      trackShare('daily', 'clipboard');
      toast.success('Copied to clipboard');
    } else {
      toast.error('Failed to share');
    }
  };

  const stats = loadStats();

  // Show loading screen while fetching daily word
  if (isLoading) {
    return (
      <div className="h-full bg-paper flex flex-col font-sans overflow-hidden">
        <Toaster />

        {/* Header */}
        <header className="border-b border-edge bg-paper">
          <div className="max-w-4xl mx-auto px-4 py-2 flex items-center justify-between">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <a
                href="/"
                onClick={() => saveActiveView('daily')}
                aria-label="ClueLux home"
                className="flex items-center gap-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--neo-line)]"
              >
                <ClueLuxLogo size={30} />
                ClueLux
              </a>
            </h1>
          </div>
        </header>

        {/* Loading State: a playable grid right away. Typing works now; the word is checked as soon as it arrives. */}
        <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-1 overflow-x-hidden" aria-busy="true">
          {/* Same spot as the "attempts" line, so nothing moves when the game appears. Screen readers still hear it. */}
          <div className="text-center mb-1">
            <p className="text-gray-500 dark:text-gray-400 text-xs" role="status"><span className="sr-only">Loading today's puzzle</span>&nbsp;</p>
          </div>
          <div className="mb-1">
            <GameBoard
              guesses={[]}
              currentGuess={preGuess}
              evaluations={[]}
              maxGuesses={6}
              wordLength={provisionalLength}
              hints={[]}
              gameStatus="playing"
              shakeRow={null}
            />
          </div>
          <div className="w-full max-w-2xl mx-auto mb-2">
            <div className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-surface border-2 border-[var(--neo-line)] shadow-neo-sm opacity-60" aria-hidden="true">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300"><span className="text-base mr-2">💡</span>View hints</span>
              <span className="text-gray-500 text-xs leading-none">▼</span>
            </div>
          </div>
          <div className="mt-1">
            <Keyboard
              onKeyPress={handleKeyPress}
              onEnter={() => handleEnter()}
              onBackspace={handleBackspace}
              keyStates={keyStates}
              disabled={false}
              currentGuessLength={preGuess.length}
              wordLength={provisionalLength}
            />
          </div>
        </main>
      </div>
    );
  }

  // The word couldn't be fetched after several tries. Only the daily game needs
  // it, so the other views (archive, vocab, revise) still open normally.
  if (loadFailed && view === 'daily') {
    return (
      <div className="h-full bg-paper flex flex-col font-sans overflow-hidden">
        <Toaster />

        <header className="border-b border-edge bg-paper">
          <div className="max-w-4xl mx-auto px-4 py-2 flex items-center justify-between">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <a
                href="/"
                onClick={() => saveActiveView('daily')}
                aria-label="ClueLux home"
                className="flex items-center gap-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--neo-line)]"
              >
                <ClueLuxLogo size={30} />
                ClueLux
              </a>
            </h1>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4">
          <div role="alert" className="text-center space-y-4 max-w-sm">
            <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">Couldn't load today's puzzle</h2>
            <p className="text-gray-600 dark:text-gray-400">
              We couldn't reach the server. Check your connection and try again.
            </p>
            <Button onClick={loadDailyWord} className="min-h-11 px-6">Try again</Button>
          </div>
        </main>
      </div>
    );
  }

  if (view === 'dashboard') {
    return (
      <ErrorBoundary label="Dashboard failed to load">
        <Suspense fallback={null}><Dashboard onBack={() => { window.location.hash = ''; changeView('daily'); }} adminCode="cluelux-2026-ops" /></Suspense>
      </ErrorBoundary>
    );
  }

  if (view === 'archive') {
    return <Suspense fallback={null}><ArchiveExperience onExit={() => changeView('daily')} /></Suspense>;
  }

  if (view === 'vocab') {
    return <Suspense fallback={null}><VocabExperience onExit={() => { trackDropOff('vocab', 'exit'); changeView('daily'); }} /></Suspense>;
  }

  if (view === 'revise') {
    return <Suspense fallback={null}><ReviseExperience onExit={() => { trackDropOff('revise', 'exit'); changeView('daily'); }} /></Suspense>;
  }

  const isFinished = gameStatus !== 'playing';

  return (
    <div className="min-h-screen bg-paper flex flex-col font-sans">
      <Toaster />

      {/* First Time Experience Tutorial */}
      {showTutorial && (
        <FirstTimeExperience onComplete={() => setShowTutorial(false)} />
      )}

      {/* Header - Clean and minimal with 8px grid spacing */}
      <header className="border-b border-edge bg-paper">
        <div className="max-w-4xl mx-auto px-4 py-2 flex items-center justify-between gap-2">
          {/* Compact title for mobile - min-w-0 + flex-wrap so this shrinks/wraps
              instead of pushing the icon buttons off-screen at large text sizes */}
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <a
                  href="/"
                  onClick={() => saveActiveView('daily')}
                  aria-label="ClueLux home"
                  className="flex items-center gap-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--neo-line)]"
                >
                  <ClueLuxLogo size={30} />
                  ClueLux
                </a>
              </h1>
              <div className="relative">
                <button
                  onClick={() => setShowViewDropdown(!showViewDropdown)}
                  className="flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-lg border-2 border-[var(--neo-line)] bg-pastel-lilac text-[#2a2723] shadow-neo-sm hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
                >
                  {view === 'daily' ? 'Daily' : view === 'archive' ? 'Archive' : view === 'vocab' ? 'Vocab' : 'Revise'}
                  <span className="text-[10px] leading-none opacity-60" aria-hidden="true">▼</span>
                </button>
                {showViewDropdown && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setShowViewDropdown(false)} />
                    <div className="absolute top-full left-0 mt-2 z-40 bg-surface border-2 border-[var(--neo-line)] rounded-xl shadow-neo overflow-hidden min-w-[120px]">
                      {(['daily', 'archive'] as const).map((v) => (
                        <button
                          key={v}
                          onClick={() => { changeView(v); setShowViewDropdown(false); }}
                          className={`w-full text-left px-3 py-2 text-xs font-bold transition-colors ${
                            view === v
                              ? 'bg-pastel-lilac text-[#2a2723]'
                              : 'text-ink hover:bg-pastel-butter/50'
                          }`}
                        >
                          {v.charAt(0).toUpperCase() + v.slice(1)}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowHelp(true)}
              aria-label="How to play"
              className="hover:bg-gray-100 dark:hover:bg-slate-800 w-9 h-9"
            >
              <InfoIcon className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowStats(true)}
              aria-label="Stats"
              className="hover:bg-gray-100 dark:hover:bg-slate-800 w-9 h-9"
            >
              <TrophyIcon className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowSettings((open) => !open)}
              aria-label="Settings"
              aria-expanded={showSettings}
              data-settings-toggle
              className="hover:bg-gray-100 dark:hover:bg-slate-800 w-9 h-9"
            >
              <GearIcon className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Removed: "View result" bar was redundant — the result dialog auto-opens on completion */}

      {/* Main Content */}
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-1 overflow-x-hidden">
        {/* Game Info - Minimal, only essential */}
        <div className="text-center mb-1">
          <p className="text-gray-500 dark:text-gray-400 text-xs">
            {guesses.length}/{MAX_GUESSES} attempts · {getRevealedHintsCount(hintStates)}⚡ hints
          </p>
        </div>

        {/* Error Message - removed since shake animation provides inline feedback */}

        {/* Game Board */}
        <div className="mb-1">
          <GameBoard
            guesses={guesses}
            currentGuess={currentGuess}
            evaluations={evaluations}
            maxGuesses={MAX_GUESSES}
            wordLength={challenge.wordLength}
            hints={hintStates}
            onRevealHint={handleRevealHint}
            gameStatus={gameStatus}
            shakeRow={shakeRow}
          />
        </div>

        {/* Hints panel — visible during and after game */}
        <HintDisplay hints={hintStates} onRevealHint={handleRevealHint} gameOver={isFinished} />

        {/* Keyboard — or post-game actions when finished */}
        {isFinished ? (
          <div className="mt-3 mx-auto w-full max-w-md space-y-2 pb-4">
            <Button onClick={handleShare} className={`w-full h-11 ${NEO_BUTTER}`}>
              <span className="mr-2" aria-hidden="true">📤</span>
              Share Result
            </Button>
            <Button onClick={() => changeView('archive')} variant="outline" className="w-full h-11">
              ClueLux Archive
            </Button>
          </div>
        ) : (
          <div className="mt-1">
            <Keyboard
              onKeyPress={handleKeyPress}
              onEnter={() => handleEnter()}
              onBackspace={handleBackspace}
              keyStates={keyStates}
              disabled={false}
              currentGuessLength={currentGuess.length}
              wordLength={challenge.wordLength}
            />
          </div>
        )}
      </main>

      {/* Result Dialog — clean: emoji + word + streak lights, no grid replay */}
      <Dialog open={showResult} onOpenChange={setShowResult}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-center">
              {gameStatus === 'won' ? (
                <div className="py-2">
                  <span className="text-3xl font-bold tracking-tight">{getVictoryMessage(guesses.length, getRevealedHintsCount(hintStates), challenge.answer).title}</span>
                </div>
              ) : (
                <div className="py-2">
                  <span className="text-2xl font-bold">{getDiscoveryMessage(challenge.answer, guesses).title}</span>
                </div>
              )}
            </DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-4">
                <div className="text-center">
                  <p className="text-lg font-medium text-gray-900 dark:text-gray-100">
                    {challenge.answer.toUpperCase()}
                    {gameStatus === 'won' && <span className="text-gray-500 dark:text-gray-400"> in {guesses.length}</span>}
                  </p>
                  {gameStatus === 'won' && getRevealedHintsCount(hintStates) === 0 && (
                    <p className="text-sm text-amber-600 dark:text-amber-400 font-medium mt-1">⚡ No hints needed</p>
                  )}
                  {challenge.metadata.example && (
                    <p className="mt-3 text-sm italic text-gray-700 dark:text-gray-300">“{challenge.metadata.example}”</p>
                  )}
                  {challenge.metadata.origin && (
                    <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">{challenge.metadata.origin}</p>
                  )}
                  {playsToday !== null && playsToday >= 20 && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                      {playsToday.toLocaleString()} {playsToday === 1 ? 'play' : 'plays'} today
                    </p>
                  )}
                  {challenge.metadata.yesterdayPlayers != null && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      Yesterday {challenge.metadata.yesterdayPlayers.toLocaleString()} players
                    </p>
                  )}
                </div>

                {/* Hint streak lights */}
                <div className="flex items-center justify-center gap-2">
                  {hintStates.map((hint, i) => (
                    <span
                      key={i}
                      className={
                        hint.revealed
                          ? 'h-3 w-3 rounded-full bg-lux shadow-[0_0_8px_2px_rgba(245,184,61,0.55)]'
                          : 'h-3 w-3 rounded-full bg-slate-300 dark:bg-slate-700'
                      }
                    />
                  ))}
                </div>

                {/* Countdown to next puzzle */}
                {gameMode === 'daily' && (
                  <div className="text-center p-4 bg-pastel-butter [&_*]:!text-[#2a2723] rounded-2xl border-2 border-[var(--neo-line)] shadow-neo-sm">
                    {timeUntilNext === '0:00:00' ? (
                      <div className="space-y-3">
                        <p className="text-sm font-medium text-gray-500 dark:text-gray-400">New puzzle available!</p>
                        <Button onClick={handleNewGame} className={`w-full ${NEO_MINT}`}>
                          ↻ Load New Puzzle
                        </Button>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">Next puzzle in</p>
                        <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 tracking-tight">{timeUntilNext}</p>
                      </>
                    )}
                  </div>
                )}

                {gameStatus === 'won' && gameMode === 'daily' && (() => {
                  const streakNote = describeStreak(effectiveStreak(stats, challenge.date), stats.maxStreak);
                  return streakNote ? (
                    <p className="text-center text-sm font-medium text-gray-700 dark:text-gray-300">{streakNote}</p>
                  ) : null;
                })()}

                {gameStatus === 'won' && gameMode === 'daily' && stats.graceUsedDate === challenge.date && (
                  <p className="text-center text-xs text-gray-500 dark:text-gray-400">
                    Your weekly grace day covered the day you missed, so the streak lives.
                  </p>
                )}

                {/* Action buttons */}
                <div className="flex flex-col gap-2">
                  <Button onClick={handleShare} className={`w-full ${NEO_BUTTER}`}>
                    <span className="mr-2" aria-hidden="true">📤</span>
                    Share Result
                  </Button>
                  <Button onClick={() => setShowResult(false)} variant="outline" className="w-full">
                    Back to board
                  </Button>
                  <Button onClick={() => setShowStats(true)} variant="outline" className="w-full">
                    <TrophyIcon className="h-4 w-4 mr-2" />
                    View Stats
                  </Button>
                </div>
              </div>
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>

      <SettingsDialog open={showSettings} onOpenChange={setShowSettings} />

      {/* Help Dialog */}
      <Dialog open={showHelp} onOpenChange={setShowHelp}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>How to Play ClueLux</DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-5 text-left text-ink">
                <p className="font-semibold">Guess the word in {MAX_GUESSES} tries!</p>

                <div>
                  <h4 className="inline-block mb-2 px-2.5 py-0.5 rounded-lg border-2 border-[var(--neo-line)] bg-pastel-mint text-[#2a2723] shadow-neo-sm font-display font-bold text-sm">Rules</h4>
                  <ul className="space-y-2 text-sm">
                    <li>Each guess must be a valid {challenge.wordLength}-letter word</li>
                    <li>The color of tiles will change after each guess</li>
                    <li className="flex items-center gap-2.5"><span className="h-6 w-6 shrink-0 rounded-md border-2 border-ink/80 bg-tile-correct shadow-pop" aria-hidden="true" />Green = correct letter in correct position</li>
                    <li className="flex items-center gap-2.5"><span className="h-6 w-6 shrink-0 rounded-md border-2 border-ink/80 bg-tile-present shadow-pop" aria-hidden="true" />Yellow = correct letter in wrong position</li>
                    <li className="flex items-center gap-2.5"><span className="h-6 w-6 shrink-0 rounded-md border-2 border-ink/80 bg-tile-absent shadow-pop" aria-hidden="true" />Gray = letter not in word</li>
                  </ul>
                </div>

                <div>
                  <h4 className="inline-block mb-2 px-2.5 py-0.5 rounded-lg border-2 border-[var(--neo-line)] bg-pastel-butter text-[#2a2723] shadow-neo-sm font-display font-bold text-sm">Hints</h4>
                  <p className="text-sm mb-2">
                    Each wrong guess unlocks a new hint. Click any unlocked hint to reveal it.
                  </p>
                  <ul className="space-y-1.5 text-sm">
                    <li>Earlier hints are harder, later hints are easier</li>
                    <li>Hints reveal in order: unlock the next one by revealing the last</li>
                    <li>Use fewer hints to show your skill!</li>
                  </ul>
                </div>

                <div>
                  <h4 className="inline-block mb-2 px-2.5 py-0.5 rounded-lg border-2 border-[var(--neo-line)] bg-pastel-lilac text-[#2a2723] shadow-neo-sm font-display font-bold text-sm">Daily Challenge</h4>
                  <p className="text-sm">
                    A new word is available every day. Come back tomorrow for a fresh challenge!
                  </p>
                </div>
              </div>
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>

      {/* Stats Dialog */}
      <Dialog open={showStats} onOpenChange={setShowStats}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Your Statistics</DialogTitle>
            <DialogDescription className="space-y-4">
              {/* Daily Stats */}
              <div>
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-3">Daily Challenge</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="text-center p-4 bg-pastel-mint [&_div]:!text-[#2a2723] rounded-2xl border-2 border-[var(--neo-line)] shadow-neo-sm">
                    <div className="text-3xl font-bold text-gray-900 dark:text-gray-100">{stats.totalGames}</div>
                    <div className="text-xs text-gray-600 dark:text-gray-400">Games Played</div>
                  </div>
                  <div className="text-center p-4 bg-pastel-sky [&_div]:!text-[#2a2723] rounded-2xl border-2 border-[var(--neo-line)] shadow-neo-sm">
                    <div className="text-3xl font-bold text-gray-900 dark:text-gray-100">
                      {stats.totalGames > 0 ? Math.round((stats.wins / stats.totalGames) * 100) : 0}%
                    </div>
                    <div className="text-xs text-gray-600 dark:text-gray-400">Win Rate</div>
                  </div>
                  <div className="text-center p-4 bg-pastel-pink [&_div]:!text-[#2a2723] rounded-2xl border-2 border-[var(--neo-line)] shadow-neo-sm">
                    <div className="text-3xl font-bold text-gray-900 dark:text-gray-100">{effectiveStreak(stats, challenge.date)}</div>
                    <div className="text-xs text-gray-600 dark:text-gray-400">Current Streak</div>
                  </div>
                  <div className="text-center p-4 bg-pastel-lilac [&_div]:!text-[#2a2723] rounded-2xl border-2 border-[var(--neo-line)] shadow-neo-sm">
                    <div className="text-3xl font-bold text-gray-900 dark:text-gray-100">{stats.maxStreak}</div>
                    <div className="text-xs text-gray-600 dark:text-gray-400">Max Streak</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 mt-4">
                  <div className="text-center p-4 bg-blue-50 dark:bg-blue-900 rounded-lg">
                    <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">{(stats.avgGuessesPerGame || 0).toFixed(1)}</div>
                    <div className="text-xs text-gray-600 dark:text-gray-400">Avg Guesses</div>
                  </div>
                  <div className="text-center p-4 bg-blue-50 dark:bg-blue-900 rounded-lg">
                    <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">{stats.avgHintsPerGame.toFixed(1)}</div>
                    <div className="text-xs text-gray-600 dark:text-gray-400">Avg Hints Used</div>
                  </div>
                </div>
              </div>

              {/* Achievements Section */}
              <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-3">Achievements</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="text-center p-4 bg-pastel-peach [&_div]:!text-[#2a2723] rounded-2xl border-2 border-[var(--neo-line)] shadow-neo-sm">
                    <div className="text-3xl font-bold text-amber-800 dark:text-amber-200">{stats.noHintStreak}</div>
                    <div className="text-xs text-amber-700 dark:text-amber-300 font-medium">No Hint Streak</div>
                  </div>
                  <div className="text-center p-4 bg-pastel-peach [&_div]:!text-[#2a2723] rounded-2xl border-2 border-[var(--neo-line)] shadow-neo-sm">
                    <div className="text-3xl font-bold text-amber-800 dark:text-amber-200">{stats.maxNoHintStreak}</div>
                    <div className="text-xs text-amber-700 dark:text-amber-300 font-medium">Best No Hint Streak</div>
                  </div>
                </div>
              </div>

              {/* Practice Stats */}
              {stats.practice && stats.practice.totalGames > 0 && (
                <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-3">Practice Mode</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="text-center p-4 bg-amber-50 dark:bg-amber-900 rounded-lg">
                      <div className="text-3xl font-bold text-gray-900 dark:text-gray-100">{stats.practice.totalGames}</div>
                      <div className="text-xs text-gray-600 dark:text-gray-400">Games Played</div>
                    </div>
                    <div className="text-center p-4 bg-amber-50 dark:bg-amber-900 rounded-lg">
                      <div className="text-3xl font-bold text-gray-900 dark:text-gray-100">
                        {stats.practice.totalGames > 0 ? Math.round((stats.practice.wins / stats.practice.totalGames) * 100) : 0}%
                      </div>
                      <div className="text-xs text-gray-600 dark:text-gray-400">Win Rate</div>
                    </div>
                    <div className="text-center p-4 bg-amber-50 dark:bg-amber-900 rounded-lg">
                      <div className="text-3xl font-bold text-gray-900 dark:text-gray-100">{stats.practice.avgHintsPerGame.toFixed(1)}</div>
                      <div className="text-xs text-gray-600 dark:text-gray-400">Avg Hints</div>
                    </div>
                    <div className="text-center p-4 bg-amber-50 dark:bg-amber-900 rounded-lg">
                      <div className="text-3xl font-bold text-gray-900 dark:text-gray-100">{stats.practice.maxNoHintStreak}</div>
                      <div className="text-xs text-gray-600 dark:text-gray-400">Best Streak</div>
                    </div>
                  </div>
                </div>
              )}
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>

      {/* Footer */}
      <footer className="py-3 bg-paper">
        <div className="max-w-4xl mx-auto px-4 text-center text-[11px] text-gray-400 dark:text-slate-600 space-y-1">
          <p>#{challenge.gameNumber} · {challenge.date}</p>
          <p>
            <a href="/about/" className="hover:text-gray-600 dark:hover:text-slate-400 transition-colors">About</a>
            <span aria-hidden="true"> · </span>
            <a href="/archive/" className="hover:text-gray-600 dark:hover:text-slate-400 transition-colors">Archive</a>
            <span aria-hidden="true"> · </span>
            <a href="mailto:hello@cluelux.com" className="hover:text-gray-600 dark:hover:text-slate-400 transition-colors">Feedback</a>
            {' · '}
            <a href="https://instagram.com/playcluelux" target="_blank" rel="noopener noreferrer" className="hover:text-gray-600 dark:hover:text-slate-400 transition-colors">Instagram</a>
          </p>
        </div>
      </footer>

    </div>
  );
}
