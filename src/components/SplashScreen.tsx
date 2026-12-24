import { useEffect, useState } from 'react';
import { ANDROID_APP_IDENTITY } from '../utils/androidAppSpec';
import { NBudgetLogo } from './NBudgetLogo';

interface SplashScreenProps {
  onFinish: () => void;
}

const SPLASH_VISIBLE_MS = 2250;
const SPLASH_EXIT_MS = 400;

export function SplashScreen({ onFinish }: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const visibleDuration = prefersReduced ? 850 : SPLASH_VISIBLE_MS;
    const exitDuration = prefersReduced ? 150 : SPLASH_EXIT_MS;

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, visibleDuration);

    const doneTimer = window.setTimeout(() => {
      onFinish();
    }, visibleDuration + exitDuration);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onFinish]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(onFinish, 220);
  };

  return (
    <div
      role="presentation"
      onClick={handleSkip}
      className={`fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-between bg-[#F2F2F5] pl-[calc(1.5rem+env(safe-area-inset-left))] pr-[calc(1.5rem+env(safe-area-inset-right))] pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] transition-all duration-[400ms] ease-[cubic-bezier(0.16,1,0.3,1)] dark:bg-[#0C0C0E] ${
        exiting ? 'pointer-events-none scale-[1.03] opacity-0' : 'scale-100 opacity-100'
      }`}
    >
      {/* Top skip control */}
      <div className="flex h-8 w-full items-center justify-end">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleSkip();
          }}
          className="rounded-md px-2.5 py-1 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:text-[#111113] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:text-[#71717A] dark:hover:text-[#F4F4F5] dark:focus-visible:ring-[#F4F4F5]"
        >
          Passer
        </button>
      </div>

      {/* Center Animated N Budget Logo & Brand Presentation */}
      <div className="flex flex-col items-center text-center">
        <div className="relative mb-7 flex h-24 w-24 items-center justify-center">
          {/* Concentric ambient ripple ring */}
          <div
            className="cb-anim-ring pointer-events-none absolute inset-0 rounded-lg border border-[var(--nb-accent)]/35"
            aria-hidden="true"
          />

          <NBudgetLogo
            size={80}
            animated
            className="cb-anim-mark relative rounded-md shadow-[0_18px_40px_-14px_rgba(17,17,19,0.45)]"
          />
        </div>

        <h1 className="cb-anim-title whitespace-nowrap text-[25px] font-bold leading-none tracking-[-0.04em] text-[#111113] dark:text-[#F4F4F5] sm:text-[30px]">
          <span>N</span>
          <span className="ml-2 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">Budget</span>
        </h1>

        <div className="cb-anim-subtitle mt-2 flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold tracking-[0.01em] text-[#047857] tabular-nums dark:text-[#34D399] sm:text-[12px]">
          <span>Version {ANDROID_APP_IDENTITY.version}</span>
          <span aria-hidden="true" className="text-[#A1A1AA] dark:text-[#71717A]">
            ·
          </span>
          <span className="text-[#6E6E77] dark:text-[#A1A1AA]">
            Build {ANDROID_APP_IDENTITY.versionCode}
          </span>
        </div>

        <p className="cb-anim-subtitle mt-2.5 whitespace-nowrap text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:text-[13.5px]">
          Noir Budget · Votre budget, en toute simplicité
        </p>

        <div className="cb-anim-pillars mt-4 flex items-center gap-2 whitespace-nowrap text-[10.5px] font-medium text-[#A1A1AA] dark:text-[#71717A] sm:gap-2.5 sm:text-[11px]">
          <span>Jour</span>
          <span aria-hidden="true">·</span>
          <span>Mois</span>
          <span aria-hidden="true">·</span>
          <span>Trim.</span>
          <span aria-hidden="true">·</span>
          <span>Année</span>
        </div>
      </div>

      {/* Bottom minimalist progress line & Android app info */}
      <div className="flex w-full max-w-[220px] flex-col items-center gap-2.5 pb-2">
        <div className="h-[2px] w-full max-w-[160px] overflow-hidden rounded-full bg-[#E4E4E7] dark:bg-[#26262D]">
          <div className="cb-anim-progress h-full w-full rounded-full bg-[#111113] dark:bg-[#F4F4F5]" />
        </div>
        <div className="whitespace-nowrap text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
          {ANDROID_APP_IDENTITY.publisher} · Hors ligne &amp; chiffré
        </div>
      </div>
    </div>
  );
}
