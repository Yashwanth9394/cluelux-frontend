import { memo } from 'react';
import { motion } from 'motion/react';

type TileState = 'empty' | 'filled' | 'correct' | 'present' | 'absent';

interface GameTileProps {
  letter: string;
  state: TileState;
  position: number;
  delay?: number;
  /** CSS size (e.g. from GameBoard's fluid clamp()) - falls back to the old fixed size if omitted. */
  size?: string;
}

export const GameTile = memo(function GameTile({ letter, state, position, delay = 0, size }: GameTileProps) {
  const getBorderColor = () => {
    if (state === 'filled') return 'border-ink';
    if (state === 'empty') return 'border-edge';
    return 'border-ink/80';
  };

  const getBackgroundColor = () => {
    switch (state) {
      case 'correct':
        return 'bg-tile-correct';
      case 'present':
        return 'bg-tile-present';
      case 'absent':
        return 'bg-tile-absent';
      case 'filled':
        return 'bg-surface';
      default:
        return 'bg-surface';
    }
  };

  const getShadow = () => {
    // Revealed tiles get a flat sticker shadow; a typed letter gets a soft lift.
    return state === 'correct' || state === 'present' || state === 'absent'
      ? 'shadow-pop'
      : state === 'filled'
        ? 'shadow-soft'
        : 'shadow-none';
  };

  // Correct/present stay light pastels in both themes, so their text must be a
  // fixed dark ink; the other states follow the theme.
  const getTextColor = () =>
    state === 'correct' || state === 'present' ? 'text-[#2a2723] font-bold' : 'text-ink font-bold';

  const shouldAnimate = state === 'correct' || state === 'present' || state === 'absent';

  return (
    <motion.div
      className={`
        ${size ? '' : 'w-14 h-14 sm:w-16 sm:h-16'}
        border-2 ${getBorderColor()}
        ${getBackgroundColor()}
        ${getTextColor()}
        ${getShadow()}
        flex items-center justify-center
        uppercase rounded-[10px]
        font-display font-bold
        ${size ? '' : 'text-xl sm:text-2xl'}
        transition-colors duration-200
      `}
      initial={shouldAnimate ? { rotateX: 0 } : false}
      animate={shouldAnimate ? {
        rotateX: [0, 90, 90, 0],
        scale: [1, 1.05, 1.05, 1]
      } : {
        scale: letter ? [1, 1.12, 1] : 1
      }}
      transition={
        shouldAnimate
          ? {
              duration: 0.6,
              delay: delay * 0.15,
              times: [0, 0.25, 0.5, 1],
              ease: "easeOut"
            }
          : { duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }
      }
      style={{
        transformStyle: 'preserve-3d',
        perspective: '1000px',
        ...(size ? { width: size, height: size, fontSize: `clamp(0.85rem, calc(${size} * 0.42), 1.5rem)` } : {}),
      }}
    >
      <span className="relative z-10">
        {letter}
      </span>
    </motion.div>
  );
});
