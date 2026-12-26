import { useMemo, useState } from 'react';
import {
  DonutChartWireframe,
  GroupedBarChartWireframe,
  HorizontalBarListWireframe,
  TrendAreaChartWireframe,
} from './Wireframe';

export interface GroupedSeriesDatum {
  key: string;
  label: string;
  fullLabel: string;
  primary: number;
  secondary: number;
}

interface GroupedBarChartProps {
  data: GroupedSeriesDatum[];
  primaryLabel: string;
  secondaryLabel: string;
  primaryColorClass: string;
  secondaryColorClass: string;
  primaryDotClass: string;
  secondaryDotClass: string;
  formatValue: (value: number) => string;
  formatShort?: (value: number) => string;
  emptyText?: string;
  loading?: boolean;
}

function defaultShortFormat(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace('.0', '')}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1).replace('.0', '')}k`;
  return String(Math.round(value));
}

export function GroupedBarChart({
  data,
  primaryLabel,
  secondaryLabel,
  primaryColorClass,
  secondaryColorClass,
  primaryDotClass,
  secondaryDotClass,
  formatValue,
  formatShort = defaultShortFormat,
  emptyText = 'Rien à afficher sur cette période.',
  loading = false,
}: GroupedBarChartProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const maxValue = useMemo(
    () => Math.max(...data.flatMap((d) => [d.primary, d.secondary]), 0),
    [data]
  );

  if (loading) {
    return <GroupedBarChartWireframe bars={Math.max(4, Math.min(data.length || 6, 8))} />;
  }

  const hasData = maxValue > 0;
  const activeDatum =
    data.find((d) => d.key === selectedKey) ??
    [...data].reverse().find((d) => d.primary > 0 || d.secondary > 0) ??
    data[data.length - 1] ??
    null;

  if (!hasData) {
    return (
      <div className="flex h-56 w-full items-center justify-center rounded-md bg-black/[0.025] px-4 text-center text-[12.5px] text-[#6E6E77] dark:bg-white/[0.03] dark:text-[#A1A1AA]">
        {emptyText}
      </div>
    );
  }

  const labelStep = data.length > 14 ? Math.ceil(data.length / 7) : data.length > 8 ? 2 : 1;

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Live selection readout + compact legend */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="truncate text-[11.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
            {activeDatum ? activeDatum.fullLabel : '—'}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[13px] font-semibold tabular-nums">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-[2px] ${primaryDotClass}`} />
              <span className="truncate">
                {primaryLabel} : {activeDatum ? formatValue(activeDatum.primary) : '0'}
              </span>
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-[2px] ${secondaryDotClass}`} />
              <span className="truncate">
                {secondaryLabel} : {activeDatum ? formatValue(activeDatum.secondary) : '0'}
              </span>
            </span>
          </div>
        </div>
        <div className="shrink-0 font-mono text-[11px] text-[#64748B] tabular-nums dark:text-[#94A3B8]">
          Pic {formatShort(maxValue)}
        </div>
      </div>

      {/* Plot area */}
      <div className="relative w-full min-w-0 pt-1">
        <div className="pointer-events-none absolute inset-x-0 top-1 bottom-6 flex flex-col justify-between">
          {[maxValue, maxValue / 2, 0].map((tick, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="w-10 shrink-0 text-right font-mono text-[10px] text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                {tick === 0 ? '0' : formatShort(tick)}
              </span>
              <div
                className={`h-px flex-1 ${
                  idx === 2
                    ? 'bg-black/[0.09] dark:bg-white/[0.12]'
                    : 'border-t border-dashed border-black/[0.07] dark:border-white/[0.08]'
                }`}
              />
            </div>
          ))}
        </div>

        <div className="flex h-48 w-full min-w-0 items-end pl-12">
          <div className="flex h-full w-full min-w-0 items-end gap-1 sm:gap-2">
            {data.map((item, idx) => {
              const pPct = maxValue > 0 ? (item.primary / maxValue) * 100 : 0;
              const sPct = maxValue > 0 ? (item.secondary / maxValue) * 100 : 0;
              const isActive = activeDatum?.key === item.key;
              const showLabel =
                idx === 0 || idx === data.length - 1 || idx % labelStep === 0;

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSelectedKey(item.key)}
                  onMouseEnter={() => setSelectedKey(item.key)}
                  aria-label={`${item.fullLabel} — ${primaryLabel} ${formatValue(item.primary)}, ${secondaryLabel} ${formatValue(item.secondary)}`}
                  className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end focus-visible:outline-none"
                >
                  <div
                    className={`flex w-full min-w-0 flex-1 items-end justify-center gap-[2px] rounded-t px-0.5 pb-0.5 transition-colors sm:gap-1 ${
                      isActive
                        ? 'bg-black/[0.04] dark:bg-white/[0.05]'
                        : 'group-hover:bg-black/[0.025] dark:group-hover:bg-white/[0.03]'
                    }`}
                  >
                    <div
                      className={`w-full max-w-[18px] rounded-t-[2px] transition-all duration-200 ${primaryColorClass} ${
                        item.primary === 0 ? 'opacity-25' : isActive ? 'opacity-100' : 'opacity-80 group-hover:opacity-100'
                      }`}
                      style={{ height: item.primary === 0 ? '2px' : `${Math.max(pPct, 4)}%` }}
                    />
                    <div
                      className={`w-full max-w-[18px] rounded-t-[2px] transition-all duration-200 ${secondaryColorClass} ${
                        item.secondary === 0 ? 'opacity-25' : isActive ? 'opacity-100' : 'opacity-80 group-hover:opacity-100'
                      }`}
                      style={{ height: item.secondary === 0 ? '2px' : `${Math.max(sPct, 4)}%` }}
                    />
                  </div>
                  <span className="relative block h-5 w-full">
                    {showLabel && (
                      <span
                        className={`pointer-events-none absolute top-1.5 whitespace-nowrap text-[10px] leading-none tabular-nums ${
                          idx === 0
                            ? 'left-0'
                            : idx === data.length - 1
                              ? 'right-0'
                              : 'left-1/2 -translate-x-1/2'
                        } ${
                          isActive
                            ? 'font-semibold text-[#0F172A] dark:text-[#F8FAFC]'
                            : 'text-[#64748B] dark:text-[#94A3B8]'
                        }`}
                      >
                        {item.label}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export interface TrendPointDatum {
  key: string;
  label: string;
  fullLabel: string;
  value: number;
}

interface TrendAreaChartProps {
  data: TrendPointDatum[];
  strokeColor: string;
  fillId: string;
  fillColor: string;
  formatValue: (value: number) => string;
  emptyText?: string;
  loading?: boolean;
}

export function TrendAreaChart({
  data,
  strokeColor,
  fillId,
  fillColor,
  formatValue,
  emptyText = 'Pas encore de mouvement ici.',
  loading = false,
}: TrendAreaChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const stats = useMemo(() => {
    if (data.length === 0) return null;
    const vals = data.map((d) => d.value);
    const minVal = Math.min(...vals, 0);
    const maxVal = Math.max(...vals, 0);
    const span = Math.max(1, maxVal - minVal);
    return { minVal, maxVal, span };
  }, [data]);

  if (loading) {
    return <TrendAreaChartWireframe />;
  }

  if (!stats || data.every((d) => d.value === 0)) {
    return (
      <div className="flex h-56 w-full items-center justify-center rounded-md bg-black/[0.025] px-4 text-center text-[12.5px] text-[#6E6E77] dark:bg-white/[0.03] dark:text-[#A1A1AA]">
        {emptyText}
      </div>
    );
  }

  const width = 600;
  const height = 190;
  const padX = 16;
  const padY = 18;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const toX = (i: number) =>
    data.length <= 1 ? width / 2 : padX + (i / (data.length - 1)) * innerW;
  const toY = (v: number) => padY + ((stats.maxVal - v) / stats.span) * innerH;

  const zeroY = toY(0);
  const points = data.map((d, i) => ({ x: toX(i), y: toY(d.value), d, i }));
  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${points[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;

  const activeIdx = selectedIdx !== null && points[selectedIdx] ? selectedIdx : points.length - 1;
  const activePoint = points[activeIdx];
  const labelStep = data.length > 12 ? Math.ceil(data.length / 6) : data.length > 7 ? 2 : 1;

  return (
    <div className="w-full min-w-0 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[11.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
            {activePoint.d.fullLabel}
          </div>
          <div className="mt-0.5 truncate font-mono text-[18px] font-bold tabular-nums sm:text-[20px]">
            {activePoint.d.value > 0 ? '+' : ''}
            {formatValue(activePoint.d.value)}
          </div>
        </div>
        <div className="shrink-0 font-mono text-[11px] text-[#64748B] tabular-nums dark:text-[#94A3B8]">
          Min {formatValue(stats.minVal)} · Max {formatValue(stats.maxVal)}
        </div>
      </div>

      <div className="relative w-full min-w-0">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-44 w-full overflow-visible"
          role="img"
          aria-label="Courbe d’évolution nette"
        >
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={fillColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={fillColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line
            x1={padX}
            y1={zeroY}
            x2={width - padX}
            y2={zeroY}
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <path d={areaPath} fill={`url(#${fillId})`} />
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {points.map((p) => {
            const isActive = p.i === activeIdx;
            return (
              <g key={p.d.key}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isActive ? 5 : 3}
                  fill={isActive ? strokeColor : 'white'}
                  stroke={strokeColor}
                  strokeWidth={isActive ? 2.5 : 1.75}
                />
                <rect
                  x={p.x - Math.max(18, innerW / (data.length * 2))}
                  y={0}
                  width={Math.max(36, innerW / data.length)}
                  height={height}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setSelectedIdx(p.i)}
                  onClick={() => setSelectedIdx(p.i)}
                />
              </g>
            );
          })}
        </svg>

        <div className="mt-1 flex items-center justify-between gap-1 px-2">
          {data.map((item, idx) => {
            const show = idx === 0 || idx === data.length - 1 || idx % labelStep === 0;
            return (
              <span
                key={item.key}
                className={`min-w-0 truncate text-[10px] tabular-nums ${
                  idx === activeIdx
                    ? 'font-semibold text-[#0F172A] dark:text-[#F8FAFC]'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                {show ? item.label : ''}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export interface BreakdownSegment {
  id: string;
  label: string;
  value: number;
  color: string;
  sublabel?: string;
}

interface BreakdownDonutChartProps {
  segments: BreakdownSegment[];
  formatValue: (value: number) => string;
  centerLabel: string;
  emptyText?: string;
  loading?: boolean;
}

export function BreakdownDonutChart({
  segments,
  formatValue,
  centerLabel,
  emptyText = 'Ajoutez une opération pour voir le détail.',
  loading = false,
}: BreakdownDonutChartProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const total = useMemo(
    () => segments.reduce((sum, s) => sum + Math.max(0, s.value), 0),
    [segments]
  );

  if (loading) {
    return <DonutChartWireframe rows={Math.max(3, Math.min(segments.length || 4, 5))} />;
  }

  if (total <= 0 || segments.length === 0) {
    return (
      <div className="flex h-48 w-full items-center justify-center rounded-md bg-black/[0.025] px-4 text-center text-[12.5px] text-[#6E6E77] dark:bg-white/[0.03] dark:text-[#A1A1AA]">
        {emptyText}
      </div>
    );
  }

  const radius = 56;
  const stroke = 16;
  const size = 148;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const arcs = segments
    .filter((s) => s.value > 0)
    .map((s) => {
      const share = s.value / total;
      const dashLen = share * circumference;
      const offset = -cumulative * circumference;
      cumulative += share;
      return { ...s, share, pct: Math.round(share * 100), dashLen, offset };
    });

  const activeSeg = arcs.find((a) => a.id === activeId) ?? null;

  return (
    <div className="flex w-full min-w-0 flex-col items-center justify-center gap-5 sm:flex-row sm:items-center">
      {/* Donut ring */}
      <div className="relative mx-auto flex h-[148px] w-[148px] shrink-0 items-center justify-center sm:mx-0">
        <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.08"
            strokeWidth={stroke}
          />
          {arcs.map((arc) => {
            const isDimmed = activeId !== null && activeId !== arc.id;
            return (
              <circle
                key={arc.id}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={arc.color}
                strokeWidth={activeId === arc.id ? stroke + 3 : stroke}
                strokeDasharray={`${Math.max(2, arc.dashLen - 2)} ${circumference}`}
                strokeDashoffset={arc.offset}
                className="cursor-pointer transition-all duration-200"
                style={{ opacity: isDimmed ? 0.3 : 1 }}
                onMouseEnter={() => setActiveId(arc.id)}
                onMouseLeave={() => setActiveId(null)}
                onClick={() => setActiveId((prev) => (prev === arc.id ? null : arc.id))}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-5 flex flex-col items-center justify-center text-center">
          <span className="max-w-full truncate text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
            {activeSeg ? activeSeg.label : centerLabel}
          </span>
          <span className="mt-0.5 max-w-full truncate font-mono text-[13px] font-bold tabular-nums">
            {activeSeg ? `${activeSeg.pct}%` : formatValue(total)}
          </span>
        </div>
      </div>

      {/* Aligned legend */}
      <div className="w-full min-w-0 flex-1 space-y-2.5">
        {arcs.map((arc) => {
          const isSelected = activeId === arc.id;
          return (
            <button
              key={arc.id}
              type="button"
              onMouseEnter={() => setActiveId(arc.id)}
              onMouseLeave={() => setActiveId(null)}
              onClick={() => setActiveId((prev) => (prev === arc.id ? null : arc.id))}
              className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-md px-2 py-1 text-left transition-colors ${
                isSelected ? 'bg-black/[0.045] dark:bg-white/[0.06]' : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
              }`}
            >
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                  style={{ backgroundColor: arc.color }}
                />
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">
                  {arc.label}
                </span>
              </span>
              <span className="shrink-0 font-mono text-[12px] font-semibold tabular-nums">
                {formatValue(arc.value)}
                <span className="ml-1.5 font-normal text-[#64748B] dark:text-[#94A3B8]">
                  {arc.pct}%
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface RankedBarItem {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
  displayValue: string;
  pct: number;
  barClass?: string;
  barColor?: string;
}

interface HorizontalBarListProps {
  items: RankedBarItem[];
  emptyText?: string;
  trackClass?: string;
  loading?: boolean;
}

export function HorizontalBarList({
  items,
  emptyText = 'Rien à afficher pour l’instant.',
  trackClass = 'bg-black/[0.06] dark:bg-white/[0.08]',
  loading = false,
}: HorizontalBarListProps) {
  if (loading) {
    return <HorizontalBarListWireframe rows={4} />;
  }

  if (items.length === 0) {
    return (
      <div className="flex min-h-[140px] items-center justify-center rounded-md bg-black/[0.025] px-4 text-center text-[12.5px] text-[#6E6E77] dark:bg-white/[0.03] dark:text-[#A1A1AA]">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {items.map((item) => (
        <div key={item.id} className="min-w-0 space-y-1.5">
          <div className="flex min-w-0 items-baseline justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12.5px] font-medium">{item.label}</div>
              {item.sublabel && (
                <div className="truncate text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  {item.sublabel}
                </div>
              )}
            </div>
            <span className="shrink-0 font-mono text-[12px] font-semibold tabular-nums">
              {item.displayValue}
            </span>
          </div>
          <div className={`h-2 w-full overflow-hidden rounded-full ${trackClass}`}>
            <div
              className={`h-full rounded-full transition-all duration-300 ${item.barClass ?? ''}`}
              style={{
                width: `${Math.min(100, Math.max(item.value > 0 ? 4 : 0, item.pct))}%`,
                ...(item.barColor ? { backgroundColor: item.barColor } : {}),
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
