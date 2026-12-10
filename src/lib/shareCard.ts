import type { TileState } from '../types/game.types';

function buildEmojiGrid(evaluations: TileState[][]): string {
  return evaluations
    .map((row) =>
      row
        .map((state) =>
          state === 'correct' ? '🟩' : state === 'present' ? '🟨' : '⬛'
        )
        .join('')
    )
    .join('\n');
}

const NUMBER_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const spell = (n: number) => NUMBER_WORDS[n] ?? String(n);

export function buildShareText(opts: {
  gameNumber: number;
  evaluations: TileState[][];
  hintsUsed: number;
  won: boolean;
  maxGuesses: number;
  totalHints: number;
}): string {
  const { gameNumber, evaluations, hintsUsed, won, maxGuesses, totalHints } = opts;
  const guessText = won ? `Solved in ${evaluations.length}/${maxGuesses}` : `X/${maxGuesses}`;
  const hintText = hintsUsed === 0 ? '⚡ No hints' : `⚡ ${hintsUsed} hint${hintsUsed > 1 ? 's' : ''}`;
  // Same first line every day so the post is recognisable at a glance.
  const tagline = `One word. ${spell(maxGuesses)} guesses. ${spell(totalHints)} clues.`;
  return `ClueLux #${gameNumber} · ${tagline}\n${guessText} · ${hintText}\n\n${buildEmojiGrid(evaluations)}\n\ncluelux.com`;
}

type ShareOpts = {
  gameNumber: number;
  evaluations: TileState[][];
  hintsUsed: number;
  won: boolean;
  maxGuesses: number;
  totalHints: number;
};

// Emoji can't be pastel, so the share is a picture of the same grid drawn in the
// game's own tile colours. The picture also carries the title, result and site
// name, so nothing is lost if an app drops the text that travels with it.
const TILE_FILL: Record<string, string> = { correct: '#a8f0d0', present: '#ffe58a', absent: '#d9d4c8' };
const INK = '#2a2723';

async function drawShareImage(opts: ShareOpts): Promise<Blob | null> {
  const { gameNumber, evaluations, hintsUsed, won, maxGuesses } = opts;
  const cols = Math.max(...evaluations.map((r) => r.length), 1);
  const rows = evaluations.length;
  const tile = 96, gap = 14, pad = 72;
  const gridW = cols * tile + (cols - 1) * gap;
  const W = Math.max(gridW + pad * 2, 760);
  const H = pad + 150 + rows * (tile + gap) + 130;
  const scale = 1;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  try { await document.fonts?.load('700 40px "Bricolage Grotesque"'); } catch { /* fall back to system font */ }
  const display = '"Bricolage Grotesque", "Instrument Sans", system-ui, sans-serif';

  ctx.fillStyle = '#f7f5f0';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 54px ${display}`;
  ctx.fillText(`ClueLux #${gameNumber}`, W / 2, pad + 40);
  ctx.font = `600 30px ${display}`;
  const guessText = won ? `Solved in ${rows}/${maxGuesses}` : `X/${maxGuesses}`;
  const hintText = hintsUsed === 0 ? 'No hints' : `${hintsUsed} hint${hintsUsed > 1 ? 's' : ''}`;
  ctx.fillText(`${guessText}  ·  ${hintText}`, W / 2, pad + 96);

  const left = (W - gridW) / 2;
  const top = pad + 150;
  const radius = 18;
  evaluations.forEach((row, r) => {
    row.forEach((state, c) => {
      const x = left + c * (tile + gap);
      const y = top + r * (tile + gap);
      ctx.fillStyle = INK; // hard offset shadow, like the game's tiles
      ctx.beginPath(); ctx.roundRect(x + 4, y + 4, tile, tile, radius); ctx.fill();
      ctx.fillStyle = TILE_FILL[state] ?? TILE_FILL.absent;
      ctx.beginPath(); ctx.roundRect(x, y, tile, tile, radius); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
    });
  });

  ctx.fillStyle = INK;
  ctx.font = `700 34px ${display}`;
  ctx.fillText('cluelux.com', W / 2, H - pad + 10);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

// Shares the pastel grid picture (with the text alongside). Falls back to the
// emoji text when the device can't share or copy a picture.
export async function shareResult(opts: ShareOpts): Promise<'shared' | 'clipboard' | 'failed'> {
  const text = buildShareText(opts);
  let image: Blob | null = null;
  try { image = await drawShareImage(opts); } catch { image = null; }

  if (image && navigator.share) {
    const file = new File([image], `cluelux-${opts.gameNumber}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text });
        return 'shared';
      } catch (err: any) {
        if (err.name === 'AbortError') return 'failed';
      }
    }
  }

  // Desktop: put the picture and the text on the clipboard together.
  if (image && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'image/png': image,
        'text/plain': new Blob([text], { type: 'text/plain' }),
      })]);
      return 'clipboard';
    } catch { /* fall through to text */ }
  }

  if (navigator.share) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (err: any) {
      if (err.name === 'AbortError') return 'failed';
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return 'clipboard';
  } catch {
    return 'failed';
  }
}
