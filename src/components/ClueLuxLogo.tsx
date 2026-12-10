interface ClueLuxLogoProps {
  size?: number;
  className?: string;
}

// Mark: the butter-yellow lightning bolt with ink outline + light shadow.
// Outline and shadow follow --neo-line so they stay visible on paper and on charcoal.
// Decorative: it always sits next to the "ClueLux" wordmark text.
export function ClueLuxLogo({ size = 32, className }: ClueLuxLogoProps) {
  const bolt = 'M37 8 L20 36 h11 L26 56 l20-28 h-12 z';
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      <g transform="translate(32 32) scale(1.08) translate(-31 -32)" strokeLinejoin="round">
        <path d={bolt} transform="translate(-1 2)" fill="var(--neo-line)" stroke="var(--neo-line)" strokeWidth="2.6" />
        <path d={bolt} transform="translate(-3 0)" fill="#ffe58a" stroke="var(--neo-line)" strokeWidth="2.6" />
      </g>
    </svg>
  );
}
