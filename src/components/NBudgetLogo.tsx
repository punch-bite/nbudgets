export type LogoMonochromeTone =
  | 'budget'
  | 'agences'
  | 'stock'
  | 'finances'
  | 'parametres'
  | 'profile'
  | 'global';

interface NBudgetLogoProps {
  size?: number;
  variant?: 'tile' | 'bare';
  tone?: LogoMonochromeTone;
  animated?: boolean;
  className?: string;
}

/**
 * Architectural monogram for N Budget & all its microservices.
 * Same official 48x48 geometry and unified Budget Noir monochrome palette everywhere.
 */
export function NBudgetLogo({
  size = 32,
  variant = 'tile',
  tone: _tone = 'budget',
  animated = false,
  className = '',
}: NBudgetLogoProps) {
  const markSize = variant === 'tile' ? Math.round(size * 0.72) : size;
  const vertexFill = 'var(--nb-accent-bright, #34D399)';

  const vector = (
    <svg
      width={markSize}
      height={markSize}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Left vertical pillar */}
      <path
        className={animated ? 'nb-anim-stem-left' : undefined}
        d="M9 9H16.2V39H9V9Z"
        fill="currentColor"
        fillOpacity="0.42"
      />

      {/* Right vertical pillar with parallel 45-degree cut */}
      <path
        className={animated ? 'nb-anim-stem-right' : undefined}
        d="M31.8 13.2L39 20.4V39H31.8V13.2Z"
        fill="currentColor"
        fillOpacity="0.42"
      />

      {/* Dominant diagonal ledger ribbon */}
      <path
        className={animated ? 'nb-anim-ribbon' : undefined}
        d="M9 9H16.8L39 39H31.2L9 9Z"
        fill="currentColor"
      />

      {/* Precision corner vertex driven by unified theme accent */}
      <path
        className={animated ? 'nb-anim-vertex' : undefined}
        d="M31.8 9H39V16.2L31.8 9Z"
        style={{ fill: vertexFill }}
      />
    </svg>
  );

  if (variant === 'bare') {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center text-[#111113] dark:text-[#F4F4F5] ${className}`}
        style={{ width: size, height: size }}
      >
        {vector}
      </span>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-md bg-[#111113] text-white shadow-[0_2px_8px_-2px_rgba(17,17,19,0.2)] dark:bg-[#22222A] dark:shadow-none ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {vector}
    </div>
  );
}
