import type { ReactNode } from 'react';

type WireframeTone = 'light' | 'dark';

function toneClass(tone: WireframeTone): string {
  return tone === 'dark' ? 'nb-wireframe-dark' : 'nb-wireframe';
}

interface WireframeRegionProps {
  label?: string;
  className?: string;
  children: ReactNode;
}

/** Accessible loading wrapper announced once per region instead of per bar. */
export function WireframeRegion({
  label = 'Chargement en cours',
  className = '',
  children,
}: WireframeRegionProps) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={className}>
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  );
}

interface WireframeBlockProps {
  className?: string;
  tone?: WireframeTone;
}

export function WireframeBlock({ className = '', tone = 'light' }: WireframeBlockProps) {
  return <div aria-hidden="true" className={`${toneClass(tone)} ${className}`} />;
}

export function WireframeCircle({
  size = 40,
  className = '',
  tone = 'light',
}: {
  size?: number;
  className?: string;
  tone?: WireframeTone;
}) {
  return (
    <div
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={`${toneClass(tone)} shrink-0 !rounded-full ${className}`}
    />
  );
}

/** Dark signature Hero Card wireframe (adapts smoothly to active theme). */
export function HeroCardWireframe({
  subCards = 3,
  showSwitcher = true,
  className = '',
}: {
  subCards?: 3 | 4;
  showSwitcher?: boolean;
  className?: string;
}) {
  const gridCols = subCards === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3';
  return (
    <section
      aria-hidden="true"
      className={`relative overflow-hidden rounded-md border border-white/[0.08] bg-[linear-gradient(160deg,#16161B_0%,#0E0E12_100%)] text-white ${className}`}
    >
      <div
        className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full opacity-15"
        style={{
          background: 'radial-gradient(circle at 92% 8%, var(--nb-accent) 0%, transparent 58%)',
        }}
      />

      <div className="relative flex flex-col gap-5 px-5 py-5 sm:px-6 sm:py-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-center gap-2">
            <WireframeBlock tone="dark" className="h-3 w-32" />
            <WireframeBlock tone="dark" className="h-3 w-16 opacity-60" />
          </div>
          <WireframeBlock tone="dark" className="h-9 w-56 max-w-full sm:h-10 sm:w-72" />
          <WireframeBlock tone="dark" className="h-1 w-full max-w-md !rounded-full" />
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <WireframeBlock tone="dark" className="h-3 w-20" />
            <WireframeBlock tone="dark" className="h-3 w-24" />
            <WireframeBlock tone="dark" className="h-3 w-20" />
          </div>
        </div>

        {showSwitcher && (
          <div className="inline-flex w-full shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] p-0.5 sm:w-auto">
            <WireframeBlock tone="dark" className="h-7 flex-1 sm:w-16 sm:flex-none" />
            <WireframeBlock tone="dark" className="h-7 flex-1 opacity-55 sm:w-16 sm:flex-none" />
            <WireframeBlock tone="dark" className="h-7 flex-1 opacity-55 sm:w-16 sm:flex-none" />
          </div>
        )}
      </div>

      <div
        className={`relative grid ${gridCols} divide-x divide-y divide-white/[0.08] border-t border-white/[0.08] sm:divide-y-0`}
      >
        {Array.from({ length: subCards }).map((_, idx) => (
          <div
            key={idx}
            className="flex flex-col items-start gap-1.5 px-4 py-3 sm:px-5 sm:py-3.5"
          >
            <WireframeBlock tone="dark" className="h-2.5 w-16 opacity-75" />
            <WireframeBlock tone="dark" className="h-4 w-24 max-w-full sm:h-5" />
            {subCards === 4 && <WireframeBlock tone="dark" className="h-2 w-14 opacity-50" />}
          </div>
        ))}
      </div>
    </section>
  );
}

/** 2x2 mobile / 4-column desktop KPI card grid wireframe. */
export function KpiGridWireframe({
  count = 4,
  withIcon = false,
  rounded = 'lg',
}: {
  count?: 2 | 3 | 4;
  withIcon?: boolean;
  rounded?: 'lg' | 'xl';
}) {
  const cols =
    count === 2
      ? 'grid-cols-2'
      : count === 3
        ? 'grid-cols-2 lg:grid-cols-3'
        : 'grid-cols-2 lg:grid-cols-4';
  void rounded;

  return (
    <div
      aria-hidden="true"
      className={`grid divide-x divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] lg:divide-y-0 ${cols}`}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className={`min-w-0 px-4 py-3.5 sm:px-5 sm:py-4 ${
            count === 3 && idx === 2 ? 'col-span-2 lg:col-span-1' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <WireframeBlock className="h-3 w-24 max-w-[70%]" />
            {withIcon && <WireframeBlock className="h-4 w-4 shrink-0" />}
          </div>
          <WireframeBlock className="mt-2 h-6 w-28 max-w-full sm:h-6" />
          <WireframeBlock className="mt-2 h-2.5 w-32 max-w-[85%] opacity-70" />
        </div>
      ))}
    </div>
  );
}

/** Grouped bar chart wireframe matching MicroserviceCharts.GroupedBarChart. */
export function GroupedBarChartWireframe({
  bars = 6,
  withCard = false,
  withToggle = false,
}: {
  bars?: number;
  withCard?: boolean;
  withToggle?: boolean;
}) {
  const heights = [
    [52, 34],
    [76, 48],
    [44, 62],
    [88, 56],
    [64, 38],
    [70, 54],
    [58, 42],
    [82, 60],
  ];

  const cleanBody = (
    <div aria-hidden="true" className="w-full min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5">
          <WireframeBlock className="h-3 w-20" />
          <div className="flex items-center gap-3">
            <WireframeBlock className="h-4 w-24" />
            <WireframeBlock className="h-4 w-20" />
          </div>
        </div>
        <WireframeBlock className="h-3 w-14 opacity-70" />
      </div>

      <div className="flex h-48 items-end gap-2 border-b border-black/[0.06] pb-1 dark:border-white/[0.08] sm:gap-3">
        <div className="flex h-full w-8 shrink-0 flex-col justify-between pb-1">
          <WireframeBlock className="h-2.5 w-7 opacity-60" />
          <WireframeBlock className="h-2.5 w-6 opacity-60" />
          <WireframeBlock className="h-2.5 w-4 opacity-60" />
        </div>
        <div className="flex h-full flex-1 items-end justify-around gap-1.5 sm:gap-2.5">
          {Array.from({ length: bars }).map((_, idx) => {
            const [p, s] = heights[idx % heights.length];
            return (
              <div key={idx} className="flex h-full flex-1 items-end justify-center gap-1">
                <div
                  className="nb-wireframe w-full max-w-[18px] !rounded-t-[2px] !rounded-b-none"
                  style={{ height: `${p}%` }}
                />
                <div
                  className="nb-wireframe w-full max-w-[18px] !rounded-t-[2px] !rounded-b-none opacity-65"
                  style={{ height: `${s}%` }}
                />
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex justify-around pl-10">
        {Array.from({ length: bars }).map((_, idx) => (
          <WireframeBlock key={idx} className="h-2.5 w-7 opacity-60" />
        ))}
      </div>
    </div>
  );

  if (!withCard) return cleanBody;

  return (
    <section
      aria-hidden="true"
      className="flex min-w-0 flex-col rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none sm:p-5"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="space-y-1.5">
          <WireframeBlock className="h-4 w-36" />
          <WireframeBlock className="h-3 w-48 max-w-full opacity-70" />
        </div>
        {withToggle && <WireframeBlock className="h-8 w-36 shrink-0" />}
      </div>
      <div className="flex-1">{cleanBody}</div>
    </section>
  );
}

/** Trend area chart wireframe matching MicroserviceCharts.TrendAreaChart. */
export function TrendAreaChartWireframe({
  withCard = false,
  withToggle = false,
}: {
  withCard?: boolean;
  withToggle?: boolean;
}) {
  const inner = (
    <div aria-hidden="true" className="w-full min-w-0 space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div className="space-y-1.5">
          <WireframeBlock className="h-3 w-20" />
          <WireframeBlock className="h-6 w-28" />
        </div>
        <WireframeBlock className="h-3 w-28 opacity-65" />
      </div>

      <div className="relative h-44 w-full overflow-hidden rounded-md">
        <svg viewBox="0 0 600 180" className="h-full w-full" preserveAspectRatio="none">
          <path
            d="M 16 128 C 96 112, 148 148, 224 94 C 296 42, 368 118, 444 68 C 500 32, 548 56, 584 44 L 584 166 L 16 166 Z"
            fill="currentColor"
            className="text-[#E8E8EE] dark:text-[#23232B]"
            opacity="0.7"
          />
          <path
            d="M 16 128 C 96 112, 148 148, 224 94 C 296 42, 368 118, 444 68 C 500 32, 548 56, 584 44"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            className="text-[#D4D4DD] dark:text-[#33333E]"
            strokeLinecap="round"
          />
        </svg>
        <div className="nb-wireframe pointer-events-none absolute inset-0 !bg-transparent" />
      </div>

      <div className="flex justify-between px-2">
        {Array.from({ length: 6 }).map((_, idx) => (
          <WireframeBlock key={idx} className="h-2.5 w-8 opacity-60" />
        ))}
      </div>
    </div>
  );

  if (!withCard) return inner;

  return (
    <section
      aria-hidden="true"
      className="flex min-w-0 flex-col rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none sm:p-5"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="space-y-1.5">
          <WireframeBlock className="h-4 w-32" />
          <WireframeBlock className="h-3 w-40 opacity-70" />
        </div>
        {withToggle && <WireframeBlock className="h-8 w-28 shrink-0" />}
      </div>
      <div className="flex flex-1 items-center">{inner}</div>
    </section>
  );
}

/** Donut chart wireframe matching MicroserviceCharts.BreakdownDonutChart. */
export function DonutChartWireframe({
  rows = 4,
  withCard = false,
}: {
  rows?: number;
  withCard?: boolean;
}) {
  const inner = (
    <div
      aria-hidden="true"
      className="flex w-full min-w-0 flex-col items-center gap-5 sm:flex-row sm:items-center"
    >
      <div className="relative flex h-[148px] w-[148px] shrink-0 items-center justify-center">
        <svg viewBox="0 0 148 148" className="h-full w-full">
          <circle
            cx="74"
            cy="74"
            r="56"
            fill="none"
            stroke="currentColor"
            strokeWidth="16"
            className="text-[#E8E8EE] dark:text-[#23232B]"
          />
          <circle
            cx="74"
            cy="74"
            r="56"
            fill="none"
            stroke="currentColor"
            strokeWidth="16"
            strokeDasharray="110 352"
            strokeLinecap="round"
            className="text-[#D4D4DD] dark:text-[#32323D]"
          />
        </svg>
        <div className="absolute flex flex-col items-center gap-1.5">
          <WireframeBlock className="h-2.5 w-12 opacity-70" />
          <WireframeBlock className="h-3.5 w-16" />
        </div>
      </div>

      <div className="w-full min-w-0 flex-1 space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <WireframeBlock className="h-2.5 w-2.5 shrink-0 !rounded-[2px]" />
              <WireframeBlock className="h-3 w-28 max-w-full" />
            </div>
            <WireframeBlock className="h-3 w-14 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );

  if (!withCard) return inner;

  return (
    <section
      aria-hidden="true"
      className="flex min-w-0 flex-col rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none sm:p-5"
    >
      <div className="mb-4 space-y-1.5">
        <WireframeBlock className="h-4 w-36" />
        <WireframeBlock className="h-3 w-48 max-w-full opacity-70" />
      </div>
      <div className="flex flex-1 items-center">{inner}</div>
    </section>
  );
}

/** Horizontal ranked bar list wireframe matching MicroserviceCharts.HorizontalBarList. */
export function HorizontalBarListWireframe({
  rows = 4,
  withCard = false,
}: {
  rows?: number;
  withCard?: boolean;
}) {
  const widths = ['92%', '74%', '56%', '38%', '24%'];
  const inner = (
    <div aria-hidden="true" className="w-full min-w-0 space-y-3.5">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <WireframeBlock className="h-3 w-28 max-w-[80%]" />
              <WireframeBlock className="h-2.5 w-20 opacity-65" />
            </div>
            <WireframeBlock className="h-3.5 w-16 shrink-0" />
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#F2F2F5] dark:bg-[#222228]">
            <div
              className="nb-wireframe h-full !rounded-full"
              style={{ width: widths[idx % widths.length] }}
            />
          </div>
        </div>
      ))}
    </div>
  );

  if (!withCard) return inner;

  return (
    <section
      aria-hidden="true"
      className="flex min-w-0 flex-col rounded-lg bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none"
    >
      <div className="space-y-1.5 border-b border-black/[0.05] px-4 py-3 dark:border-white/[0.06]">
        <WireframeBlock className="h-3.5 w-32" />
        <WireframeBlock className="h-2.5 w-44 max-w-full opacity-70" />
      </div>
      <div className="flex-1 p-4">{inner}</div>
    </section>
  );
}

/** Operational list card wireframe (alerts, recent movements, invoices, history). */
export function ListCardWireframe({
  rows = 5,
  withHeader = true,
  withAvatar = false,
  withFooter = false,
  rounded = 'lg',
}: {
  rows?: number;
  withHeader?: boolean;
  withAvatar?: boolean;
  withFooter?: boolean;
  rounded?: 'lg' | 'xl';
}) {
  const radiusClass = rounded === 'xl' ? 'rounded-xl' : 'rounded-lg';
  return (
    <section
      aria-hidden="true"
      className={`overflow-hidden ${radiusClass} bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none`}
    >
      {withHeader && (
        <div className="flex items-center justify-between gap-2 border-b border-black/[0.05] px-4 py-3 dark:border-white/[0.06]">
          <div className="space-y-1.5">
            <WireframeBlock className="h-3.5 w-36" />
            <WireframeBlock className="h-2.5 w-48 max-w-full opacity-65" />
          </div>
          <WireframeBlock className="h-8 w-24 shrink-0" />
        </div>
      )}
      <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {withAvatar && <WireframeCircle size={32} />}
              <div className="min-w-0 flex-1 space-y-1.5">
                <WireframeBlock
                  className={`h-3.5 ${idx % 2 === 0 ? 'w-44' : 'w-36'} max-w-full`}
                />
                <WireframeBlock className="h-2.5 w-52 max-w-[85%] opacity-65" />
              </div>
            </div>
            <WireframeBlock className="h-4 w-20 shrink-0" />
          </div>
        ))}
      </div>
      {withFooter && (
        <div className="border-t border-black/[0.05] px-4 py-3 dark:border-white/[0.06]">
          <WireframeBlock className="h-3.5 w-36" />
        </div>
      )}
    </section>
  );
}

/** Responsive table wireframe (compact rows on mobile, aligned multi-column grid on desktop). */
export function TableWireframe({
  rows = 6,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <div aria-hidden="true" className="w-full min-w-0">
      {/* Mobile stacked rows */}
      <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] sm:hidden">
        {Array.from({ length: Math.min(rows, 5) }).map((_, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3 p-3.5">
            <div className="min-w-0 flex-1 space-y-1.5">
              <WireframeBlock className="h-3.5 w-40 max-w-full" />
              <WireframeBlock className="h-2.5 w-28 opacity-65" />
            </div>
            <WireframeBlock className="h-4 w-16 shrink-0" />
          </div>
        ))}
      </div>

      {/* Desktop tabular rows */}
      <div className="hidden sm:block">
        <div className="grid gap-3 border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-2.5 dark:border-white/[0.06] dark:bg-[#19191E]" style={{ gridTemplateColumns: `2fr repeat(${cols - 1}, 1fr)` }}>
          {Array.from({ length: cols }).map((_, idx) => (
            <WireframeBlock key={idx} className="h-3 w-20 opacity-70" />
          ))}
        </div>
        <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {Array.from({ length: rows }).map((_, rowIdx) => (
            <div
              key={rowIdx}
              className="grid items-center gap-3 px-4 py-3"
              style={{ gridTemplateColumns: `2fr repeat(${cols - 1}, 1fr)` }}
            >
              <div className="space-y-1.5">
                <WireframeBlock className="h-3.5 w-44 max-w-full" />
                <WireframeBlock className="h-2.5 w-28 opacity-60" />
              </div>
              {Array.from({ length: cols - 1 }).map((_, colIdx) => (
                <WireframeBlock
                  key={colIdx}
                  className={`h-3.5 ${colIdx === cols - 2 ? 'ml-auto w-16' : 'w-20 max-w-full'}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Form card wireframe (Profile, Company, Settings). */
export function FormCardWireframe({ fields = 4 }: { fields?: number }) {
  return (
    <section
      aria-hidden="true"
      className="rounded-xl bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:bg-[#16161A] dark:shadow-none sm:p-6"
    >
      <div className="mb-5 flex items-center justify-between gap-3 border-b border-black/[0.06] pb-4 dark:border-white/[0.07]">
        <div className="flex items-center gap-3.5">
          <WireframeCircle size={48} />
          <div className="space-y-2">
            <WireframeBlock className="h-4 w-36" />
            <WireframeBlock className="h-3 w-48 max-w-full opacity-65" />
          </div>
        </div>
        <WireframeBlock className="hidden h-4 w-24 sm:block" />
      </div>
      <div className="space-y-4">
        {Array.from({ length: fields }).map((_, idx) => (
          <div key={idx} className="space-y-1.5">
            <WireframeBlock className="h-3 w-28 opacity-75" />
            <WireframeBlock className="h-11 w-full !rounded-lg" />
          </div>
        ))}
        <div className="pt-2">
          <WireframeBlock className="h-11 w-40 !rounded-lg" />
        </div>
      </div>
    </section>
  );
}

/** Compact 2-col mobile / 3-col desktop service cards wireframe. */
export function ServiceGridWireframe({ count = 4 }: { count?: number }) {
  return (
    <div
      aria-hidden="true"
      className="grid grid-cols-2 divide-x divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] xl:grid-cols-4 xl:divide-y-0"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex min-h-[142px] flex-col justify-between p-4 sm:min-h-[164px] sm:p-5"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between">
              <WireframeBlock className="h-8 w-8 !rounded-md" />
              <WireframeBlock className="h-3.5 w-3.5 opacity-50" />
            </div>
            <div className="space-y-1.5">
              <WireframeBlock className="h-4 w-24 max-w-full" />
              <WireframeBlock className="h-3 w-32 max-w-full opacity-65" />
            </div>
          </div>
          <WireframeBlock className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

/* --- Full-Page Composed Wireframes --- */

export function BudgetDashboardWireframe() {
  return (
    <WireframeRegion label="Chargement de votre budget" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1.5">
          <WireframeBlock className="h-3 w-28 opacity-70" />
          <WireframeBlock className="h-6 w-44" />
        </div>
        <WireframeBlock className="h-10 w-28 !rounded-lg" />
      </div>
      <HeroCardWireframe subCards={3} showSwitcher />
      <KpiGridWireframe count={3} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <GroupedBarChartWireframe withCard withToggle />
        </div>
        <div className="lg:col-span-5">
          <ListCardWireframe rows={4} withAvatar withFooter />
        </div>
      </div>
    </WireframeRegion>
  );
}

export function StockDashboardWireframe() {
  return (
    <WireframeRegion label="Chargement du tableau de bord stock" className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1.5">
          <WireframeBlock className="h-3 w-36 opacity-70" />
          <WireframeBlock className="h-6 w-48" />
        </div>
        <div className="flex gap-2">
          <WireframeBlock className="h-9 w-9 !rounded-md sm:w-24" />
          <WireframeBlock className="h-9 w-24 !rounded-md" />
        </div>
      </div>

      <HeroCardWireframe subCards={4} showSwitcher />

      <div className="grid grid-cols-1 divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        <div className="p-4 sm:p-5 xl:col-span-7">
          <GroupedBarChartWireframe withToggle />
        </div>
        <div className="p-4 sm:p-5 xl:col-span-5">
          <TrendAreaChartWireframe withToggle />
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-black/[0.07] border-t border-black/[0.07] dark:divide-white/[0.08] dark:border-white/[0.08] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        <div className="py-4 lg:pr-6">
          <DonutChartWireframe rows={4} />
        </div>
        <div className="py-4 lg:pl-6">
          <DonutChartWireframe rows={3} />
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        <div className="p-4">
          <HorizontalBarListWireframe rows={4} />
        </div>
        <div className="p-4">
          <HorizontalBarListWireframe rows={4} />
        </div>
        <div className="p-4">
          <HorizontalBarListWireframe rows={4} />
        </div>
      </div>
    </WireframeRegion>
  );
}

export function StockInvoicesWireframe() {
  return (
    <WireframeRegion label="Chargement des factures" className="space-y-4">
      <HeroCardWireframe subCards={3} showSwitcher />
      <div className="flex items-center justify-between gap-2">
        <WireframeBlock className="h-9 w-36 !rounded-md" />
        <WireframeBlock className="h-9 w-32 !rounded-md" />
      </div>
      <div className="overflow-hidden rounded-md border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#121216]">
        <TableWireframe rows={6} cols={5} />
      </div>
    </WireframeRegion>
  );
}

export function AgenciesDashboardWireframe() {
  return (
    <WireframeRegion label="Chargement des agences" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5">
          <WireframeBlock className="h-3 w-32 opacity-70" />
          <WireframeBlock className="h-6 w-44" />
        </div>
        <div className="flex gap-2">
          <WireframeBlock className="h-9 w-48 !rounded-md" />
          <WireframeBlock className="h-9 w-28 !rounded-md" />
        </div>
      </div>
      <KpiGridWireframe count={4} />
      <div className="grid grid-cols-1 divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        <div className="p-4 sm:p-5 xl:col-span-7">
          <GroupedBarChartWireframe withToggle />
        </div>
        <div className="p-4 sm:p-5 xl:col-span-5">
          <DonutChartWireframe rows={4} />
        </div>
      </div>
    </WireframeRegion>
  );
}

export function FinancesPageWireframe() {
  return (
    <WireframeRegion label="Chargement des finances" className="space-y-5">
      <KpiGridWireframe count={4} withIcon />
      <div className="grid grid-cols-1 divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        <div className="p-4 sm:p-5 xl:col-span-7">
          <GroupedBarChartWireframe />
        </div>
        <div className="p-4 sm:p-5 xl:col-span-5">
          <DonutChartWireframe rows={4} />
        </div>
      </div>
    </WireframeRegion>
  );
}

export function HubDashboardWireframe() {
  return (
    <WireframeRegion label="Chargement de la vue d’ensemble" className="space-y-6">
      <KpiGridWireframe count={4} withIcon />
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <WireframeBlock className="h-4 w-28" />
          <WireframeBlock className="h-3.5 w-16" />
        </div>
        <div className="no-scrollbar flex gap-2.5 overflow-hidden">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="flex h-[100px] w-[224px] shrink-0 flex-col justify-between rounded-md border border-black/[0.07] bg-white px-3.5 py-3 dark:border-white/[0.08] dark:bg-[#121216] sm:w-[248px]"
            >
              <div className="flex items-center gap-2.5">
                <WireframeBlock className="h-8 w-8 !rounded-md" />
                <div className="flex-1 space-y-1.5">
                  <WireframeBlock className="h-3.5 w-24" />
                  <WireframeBlock className="h-2.5 w-28 opacity-65" />
                </div>
              </div>
              <WireframeBlock className="h-4 w-20" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        <div className="p-4 sm:p-5 xl:col-span-7">
          <GroupedBarChartWireframe />
        </div>
        <div className="p-4 sm:p-5 xl:col-span-5">
          <DonutChartWireframe rows={4} />
        </div>
      </div>
      <div className="border-t border-black/[0.07] pt-5 dark:border-white/[0.08]">
        <HorizontalBarListWireframe rows={4} />
      </div>
    </WireframeRegion>
  );
}

export function ProfilePageWireframe() {
  return (
    <WireframeRegion label="Chargement du profil" className="space-y-5">
      <section
        aria-hidden="true"
        className="overflow-hidden rounded-2xl border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#121216]"
      >
        <div className="h-24 w-full bg-[#EAEAEF] dark:bg-[#1A1A22] sm:h-28" />
        <div className="px-5 pb-5 sm:px-6 sm:pb-6">
          <div className="-mt-10 flex flex-col gap-4 sm:-mt-12 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-end gap-4">
              <WireframeCircle
                size={84}
                className="ring-4 ring-white dark:ring-[#121216]"
              />
              <div className="space-y-2 pb-1">
                <WireframeBlock className="h-6 w-44 max-w-full" />
                <WireframeBlock className="h-3.5 w-56 max-w-full opacity-70" />
              </div>
            </div>
            <div className="flex gap-2">
              <WireframeBlock className="h-10 w-10 !rounded-xl sm:w-32" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-3 divide-x divide-black/[0.07] border-t border-black/[0.07] dark:divide-white/[0.08] dark:border-white/[0.08]">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="space-y-1.5 px-4 py-3.5 sm:px-5">
              <WireframeBlock className="h-2.5 w-16 opacity-70" />
              <WireframeBlock className="h-4 w-24 max-w-full" />
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <FormCardWireframe fields={2} />
          <ListCardWireframe rows={4} withHeader withAvatar />
        </div>
        <div className="space-y-5 lg:col-span-5">
          <ListCardWireframe rows={3} withHeader />
          <ListCardWireframe rows={2} withHeader />
        </div>
      </div>
    </WireframeRegion>
  );
}
