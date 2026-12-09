module.exports = {
  content: ["./index.html", "./src/**/*.{ts,tsx,js,jsx}"],
  darkMode: 'class',
  theme: {
    extend: {
      spacing: {
        'safe': 'env(safe-area-inset-bottom)',
        'safe-top': 'env(safe-area-inset-top)',
        'safe-left': 'env(safe-area-inset-left)',
        'safe-right': 'env(safe-area-inset-right)',
      },
      keyframes: {
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        shake: {
          '0%, 100%': { transform: 'translateX(0)' },
          '10%, 30%, 50%, 70%, 90%': { transform: 'translateX(-8px)' },
          '20%, 40%, 60%, 80%': { transform: 'translateX(8px)' },
        },
        'glow-pulse': {
          '0%, 100%': { 
            boxShadow: '0 0 15px rgba(251, 191, 36, 0.3)',
            transform: 'scale(1)'
          },
          '50%': { 
            boxShadow: '0 0 30px rgba(251, 191, 36, 0.5)',
            transform: 'scale(1.01)'
          },
        },
        'trophy-bounce': {
          '0%, 100%': { transform: 'translateY(0) scale(1)' },
          '50%': { transform: 'translateY(-8px) scale(1.1)' },
        },
        'hint-breathe': {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.6', transform: 'scale(1.15)' },
        },
      },
      boxShadow: {
        // Flat sticker shadow for revealed tiles/keys
        pop: 'var(--pop-shadow)',
        // Neo-brutalism: zero-blur hard offset
        neo: 'var(--neo-shadow)',
        'neo-sm': 'var(--neo-shadow-sm)',
        soft: 'var(--soft-shadow)',
      },
      transitionTimingFunction: {
        spring: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      },
      animation: {
        shimmer: 'shimmer 2s infinite',
        shake: 'shake 0.5s ease-in-out',
        'glow-pulse': 'glow-pulse 2s ease-in-out infinite',
        'trophy-bounce': 'trophy-bounce 0.6s ease-out',
        'hint-breathe': 'hint-breathe 2.5s ease-in-out infinite',
      },
      fontFamily: {
        sans: ['"Instrument Sans"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Bricolage Grotesque"', '"Instrument Sans"', 'system-ui', 'sans-serif'],
        mono: ['"DM Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        // Warm paper / ink surface system + soft pastels (palette borrowed from
        // jellykit.site's feel; fonts stay ours). Values live in index.css so
        // light/dark switch in one place.
        paper: 'var(--paper)',
        surface: 'var(--surface)',
        ink: { DEFAULT: 'var(--ink)', soft: 'var(--ink-soft)' },
        edge: 'var(--edge)',
        tile: {
          correct: 'var(--tile-correct)',
          present: 'var(--tile-present)',
          absent: 'var(--tile-absent)',
        },
        // Soft pastel set (palette idea from 1st-pouf, MIT) used for fills.
        pastel: {
          pink: '#ffb3d1',
          lilac: '#c9a8ff',
          sky: '#9ec8ff',
          mint: '#a8f0d0',
          butter: '#ffe58a',
          peach: '#ffb38a',
        },
        // The one warm accent: lit hints. Everything else stays cool slate/indigo.
        lux: {
          DEFAULT: '#F5B83D',
          dim: '#3A3320',
        },
      },
    },
  },
  plugins: [],
};

