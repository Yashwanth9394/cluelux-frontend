import { memo, useMemo, useCallback } from 'react';
import { motion } from 'motion/react';
import { Button } from './ui/button';

type KeyState = 'unused' | 'correct' | 'present' | 'absent';

interface KeyboardProps {
  onKeyPress: (key: string) => void;
  onBackspace: () => void;
  onEnter: () => void;
  keyStates: Record<string, KeyState>;
  disabled?: boolean;
  currentGuessLength: number;
  wordLength: number;
}

const KEYBOARD_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK'],
];

export const Keyboard = memo(function Keyboard({ onKeyPress, onBackspace, onEnter, keyStates, disabled = false, currentGuessLength, wordLength }: KeyboardProps) {
  const isWordComplete = currentGuessLength === wordLength;
  const hasAnyLetter = currentGuessLength > 0;
  // Memoize key color calculation with glassmorphic gradients
  const getKeyColor = useCallback((key: string) => {
    const state = keyStates[key.toUpperCase()];
    switch (state) {
      case 'correct':
        return 'bg-tile-correct text-[#2a2723] border-ink/80 shadow-pop hover:brightness-95';
      case 'present':
        return 'bg-tile-present text-[#2a2723] border-ink/80 shadow-pop hover:brightness-95';
      case 'absent':
        return 'bg-tile-absent text-ink border-edge hover:brightness-95';
      default:
        return 'bg-surface text-ink border-edge shadow-soft hover:border-ink/60 active:shadow-none';
    }
  }, [keyStates]);

  const handleClick = useCallback((key: string) => {
    if (key === 'ENTER') {
      onEnter();
    } else if (key === 'BACK') {
      onBackspace();
    } else {
      onKeyPress(key);
    }
  }, [onEnter, onBackspace, onKeyPress]);

  return (
    <div className="flex flex-col gap-1.5 sm:gap-2 max-w-lg mx-auto w-full px-1.5 sm:px-4 pb-safe">
      {KEYBOARD_ROWS.map((row, rowIndex) => (
        <div key={rowIndex} className="flex gap-1 sm:gap-1.5 justify-center">
          {row.map((key) => {
            const isSpecial = key === 'ENTER' || key === 'BACK';

            // ENTER only makes sense once every box in the row is filled;
            // BACK/clear only makes sense once there's something to delete.
            const keyDisabled =
              disabled ||
              (key === 'ENTER' && !isWordComplete) ||
              (key === 'BACK' && !hasAnyLetter);

            return (
              <motion.div
                key={key}
                className="flex-1 min-w-0"
                whileTap={!keyDisabled ? {
                  scale: 0.92,
                } : {}}
                transition={{
                  type: "spring",
                  stiffness: 500,
                  damping: 20
                }}
              >
                <Button
                  onClick={() => handleClick(key)}
                  disabled={keyDisabled}
                  aria-label={key === 'BACK' ? 'Backspace' : key === 'ENTER' ? 'Enter' : undefined}
                  className={`
                    h-14 sm:h-16 border-2
                    ${isSpecial ? 'w-full p-0 text-xs sm:text-sm font-extrabold' : 'w-full p-0 text-base sm:text-lg font-bold'}
                    ${key === 'ENTER' && isWordComplete && !disabled
                      ? 'bg-pastel-lilac text-[#2a2723] border-[var(--neo-line)] shadow-neo-sm hover:bg-pastel-lilac active:translate-x-[2px] active:translate-y-[2px] active:shadow-none'
                      : getKeyColor(key)}
                    rounded-lg sm:rounded-xl
                    transition-all duration-200
                    ${keyDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer active:scale-95'}
                    backdrop-blur-sm
                    relative overflow-hidden
                    group
                    touch-none
                  `}
                  variant="secondary"
                >
                  {/* Shine effect on hover */}
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 -translate-x-full group-hover:translate-x-full transform" 
                       style={{ transition: 'transform 0.6s ease-out' }} />
                  
                  {key === 'BACK' ? (
                    <span className="text-lg sm:text-xl relative z-10" aria-hidden="true">⌫</span>
                  ) : key === 'ENTER' ? (
                    <span className="text-lg sm:text-xl relative z-10" aria-hidden="true">↵</span>
                  ) : (
                    <span className="uppercase relative z-10 drop-shadow-sm">{key}</span>
                  )}
                </Button>
              </motion.div>
            );
          })}
        </div>
      ))}
    </div>
  );
});
