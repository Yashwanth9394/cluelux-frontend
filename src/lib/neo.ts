// Neo-brutalist button recipe: ink border, hard offset shadow, press-in on :active.
// Fill is a pastel from the palette in tailwind.config.js. Text stays fixed dark ink
// because every fill is a light pastel in both themes.
const BASE =
  'border-2 border-[var(--neo-line)] shadow-neo rounded-xl font-bold text-[#2a2723] ' +
  'transition-all duration-100 hover:-translate-x-px hover:-translate-y-px ' +
  'active:translate-x-[3px] active:translate-y-[3px] active:shadow-none';

export const NEO_BUTTER = `${BASE} bg-pastel-butter hover:bg-pastel-butter`;
export const NEO_MINT = `${BASE} bg-pastel-mint hover:bg-pastel-mint`;
export const NEO_LILAC = `${BASE} bg-pastel-lilac hover:bg-pastel-lilac`;
