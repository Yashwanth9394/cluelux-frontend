import { useState, useEffect } from 'react';
import { GameTile } from './GameTile';
import { Button } from './ui/button';
import { motion, AnimatePresence } from 'motion/react';

type TileState = 'empty' | 'filled' | 'correct' | 'present' | 'absent';

interface FirstTimeExperienceProps {
  onComplete: () => void;
}

const TUTORIAL_DAYS_KEY = 'tutorialDaysSeen';
// Shown once per browser, ever. It is recorded the moment it appears, so closing the
// page halfway never brings it back. The (i) button still opens the how-to-play help.
const MAX_TUTORIAL_DAYS = 1;

export function FirstTimeExperience({ onComplete }: FirstTimeExperienceProps) {
  const [step, setStep] = useState(1);

  // Record it as seen as soon as it is shown.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(TUTORIAL_DAYS_KEY);
      const days: string[] = raw ? JSON.parse(raw) : [];
      const today = new Date().toISOString().slice(0, 10);
      if (!days.includes(today)) days.push(today);
      localStorage.setItem(TUTORIAL_DAYS_KEY, JSON.stringify(days));
    } catch { /* ignore */ }
  }, []);
  const [showTiles, setShowTiles] = useState(false);
  const [tileStates, setTileStates] = useState<TileState[]>(['filled', 'filled', 'filled', 'filled', 'filled']);
  const [showHintBar, setShowHintBar] = useState(false);

  // Step 1: Automatically show tiles and flip them
  useEffect(() => {
    if (step === 1) {
      // Show tiles immediately
      setShowTiles(true);

      // After a brief moment, flip them to reveal colors
      const timer = setTimeout(() => {
        setTileStates(['correct', 'present', 'absent', 'absent', 'correct']);
      }, 800);

      return () => clearTimeout(timer);
    }
  }, [step]);

  // Step 2: Show hint bar animation
  useEffect(() => {
    if (step === 2) {
      const timer = setTimeout(() => {
        setShowHintBar(true);
      }, 300);

      return () => clearTimeout(timer);
    }
  }, [step]);

  const handleNext = () => {
    if (step === 1) {
      setStep(2);
    } else {
      // Record today as a day the tutorial was seen
      try {
        const raw = localStorage.getItem(TUTORIAL_DAYS_KEY);
        const days: string[] = raw ? JSON.parse(raw) : [];
        const today = new Date().toISOString().slice(0, 10);
        if (!days.includes(today)) days.push(today);
        localStorage.setItem(TUTORIAL_DAYS_KEY, JSON.stringify(days));
      } catch { /* ignore */ }
      onComplete();
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div
            key="step1"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="bg-surface rounded-2xl shadow-neo p-8 max-w-md w-full border-2 border-[var(--neo-line)]"
          >
            <div className="text-center space-y-6">
              <div>
                <h2 className="text-3xl font-bold mb-2">
                  <span className="text-gray-500 dark:text-slate-400">This is Clue</span><span className="ml-1 px-2 rounded-lg bg-pastel-lilac text-[#2a2723] border-2 border-[var(--neo-line)] shadow-neo-sm">Lux</span>
                </h2>
                <p className="text-gray-600 dark:text-gray-400 text-sm">
                  Watch how it works
                </p>
              </div>

              {/* Example word with tiles */}
              {showTiles && (
                <div className="flex gap-2 justify-center py-4">
                  {['R', 'E', 'A', 'C', 'T'].map((letter, index) => (
                    <GameTile
                      key={index}
                      letter={letter}
                      state={tileStates[index]}
                      position={index}
                      delay={index}
                    />
                  ))}
                </div>
              )}

              {/* Color legend */}
              <div className="space-y-3 text-left bg-paper rounded-xl p-4 border-2 border-edge">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-tile-correct border-2 border-ink/80 shadow-pop rounded-md"></div>
                  <span className="text-sm text-gray-700 dark:text-gray-300">Right spot</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-tile-present border-2 border-ink/80 shadow-pop rounded-md"></div>
                  <span className="text-sm text-gray-700 dark:text-gray-300">Wrong spot</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-tile-absent border-2 border-ink/80 shadow-pop rounded-md"></div>
                  <span className="text-sm text-gray-700 dark:text-gray-300">Not in word</span>
                </div>
              </div>

              <Button onClick={handleNext} className="w-full" size="lg">
                Got it →
              </Button>
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            key="step2"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="bg-surface rounded-2xl shadow-neo p-8 max-w-md w-full border-2 border-[var(--neo-line)]"
          >
            <div className="text-center space-y-6">
              <div>
                <div className="text-5xl mb-3">💡</div>
                <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
                  Stuck? Use Hints
                </h2>
                <p className="text-gray-600 dark:text-gray-400 text-sm">
                  Wrong guesses unlock helpful hints
                </p>
              </div>

              {/* Hint bar examples */}
              <div className="space-y-4 py-4">
                <div className="flex items-center gap-4 bg-paper rounded-xl p-4 border-2 border-edge">
                  <div className="relative h-1 w-2 bg-slate-300 dark:bg-slate-700 opacity-20 rounded-full"></div>
                  <span className="text-sm text-gray-700 dark:text-gray-300">Locked hint</span>
                </div>

                {showHintBar && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="flex items-center gap-4 bg-pastel-butter rounded-xl p-4 border-2 border-[var(--neo-line)] shadow-neo-sm"
                  >
                    <div className="relative h-1.5 w-8 bg-[#2a2723] rounded-full animate-hint-breathe"></div>
                    <span className="text-sm font-bold text-[#2a2723]">Click the glow!</span>
                  </motion.div>
                )}

                <div className="flex items-center gap-4 bg-paper rounded-xl p-4 border-2 border-edge">
                  <div className="relative h-1 w-3 bg-blue-500 opacity-60 rounded-full"></div>
                  <span className="text-sm text-gray-700 dark:text-gray-300">Already viewed</span>
                </div>
              </div>

              {/* Hint cost explanation */}
              <div className="bg-pastel-lilac rounded-xl p-4 border-2 border-[var(--neo-line)] shadow-neo-sm">
                <p className="text-sm text-[#2a2723] font-bold mb-1">
                  ⚡ Hint System
                </p>
                <p className="text-xs text-[#2a2723]">
                  Earlier hints are harder. Hints reveal one at a time, in order. Use fewer to show skill!
                </p>
              </div>

              <Button onClick={handleNext} className="w-full" size="lg">
                Start Playing →
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Export utility to check if tutorial should show — true until the player
// has seen it on MAX_TUTORIAL_DAYS distinct days (not page loads).
export function shouldShowTutorial(): boolean {
  try {
    const raw = localStorage.getItem(TUTORIAL_DAYS_KEY);
    if (!raw) return true;
    const days: string[] = JSON.parse(raw);
    return days.length < MAX_TUTORIAL_DAYS;
  } catch {
    return true;
  }
}
