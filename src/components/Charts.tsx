import { useState } from 'react';
import { CurrencyCode } from '../types/expense';
import { formatCurrency, formatShortNumber } from '../utils/format';

export interface BarChartDatum {
  key: string;
  label: string;
  fullLabel: string;
  value: number;
  count: number;
  highlight?: boolean;
}

interface InteractiveBarChartProps {
  data: BarChartDatum[];
  currency: CurrencyCode;
  emptyText?: string;
}

export function InteractiveBarChart({
  data,
  currency,
  emptyText = 'Aucune dépense sur cette période.',
}: InteractiveBarChartProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const maxValue = Math.max(...data.map((d) => d.value), 0);
  const totalValue = data.reduce((sum, d) => sum + d.value, 0);
  const activeDatum =
    data.find((d) => d.key === selectedKey) ||
    data.find((d) => d.highlight && d.value > 0) ||
    data.reduce<BarChartDatum | null>(
      (best, cur) => (cur.value > (best?.value ?? 0) ? cur : best),
      null
    );

  if (totalValue === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded bg-[#FAFAFA] px-4 text-center text-sm text-[#6E6E77] dark:bg-[#1B1B20] dark:text-[#A1A1AA]">
        {emptyText}
      </div>
    );
  }

  const showEveryNthLabel = data.length > 20 ? 5 : data.length > 12 ? 3 : 1;

  return (
    <div className="w-full min-w-0 space-y-5 overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <div className="truncate whitespace-nowrap text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            {activeDatum ? activeDatum.fullLabel : '—'}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="truncate whitespace-nowrap font-mono text-[17px] font-semibold tracking-tight text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-2xl">
              {activeDatum ? formatCurrency(activeDatum.value, currency) : formatCurrency(0, currency)}
            </span>
            {activeDatum && (
              <span className="shrink-0 whitespace-nowrap text-[11px] text-[#A1A1AA] tabular-nums dark:text-[#71717A]">
                ({activeDatum.count})
              </span>
            )}
          </div>
        </div>
        <div className="shrink-0 whitespace-nowrap font-mono text-[10.5px] text-[#A1A1AA] tabular-nums dark:text-[#71717A] sm:text-[11px]">
          Max {formatCurrency(maxValue, currency)}
        </div>
      </div>

      <div className="relative w-full min-w-0 pt-2">
        <div className="pointer-events-none absolute inset-x-0 top-2 bottom-7 flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <span className="w-9 shrink-0 text-right font-mono text-[10px] text-[#A1A1AA] tabular-nums dark:text-[#71717A] sm:w-10">
              {formatShortNumber(maxValue, currency)}
            </span>
            <div className="h-px flex-1 border-t border-dashed border-[#EFEFF1] dark:border-[#26262D]" />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-9 shrink-0 text-right font-mono text-[10px] text-[#A1A1AA] tabular-nums dark:text-[#71717A] sm:w-10">
              {formatShortNumber(maxValue / 2, currency)}
            </span>
            <div className="h-px flex-1 border-t border-dashed border-[#EFEFF1] dark:border-[#26262D]" />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-9 shrink-0 text-right font-mono text-[10px] text-[#A1A1AA] tabular-nums dark:text-[#71717A] sm:w-10">
              0
            </span>
            <div className="h-px flex-1 bg-[#EFEFF1] dark:bg-[#26262D]" />
          </div>
        </div>

        <div className="flex h-48 w-full min-w-0 items-end pl-11 sm:pl-12">
          <div
            className={`flex h-full w-full min-w-0 items-end ${
              data.length > 15 ? 'gap-[1.5px] sm:gap-1' : 'gap-1 sm:gap-1.5'
            }`}
          >
            {data.map((item, idx) => {
              const heightPercent = maxValue > 0 ? (item.value / maxValue) * 100 : 0;
              const isActive = activeDatum?.key === item.key;
              const shouldShowLabel =
                idx === 0 || idx === data.length - 1 || idx % showEveryNthLabel === 0;

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSelectedKey(item.key)}
                  onMouseEnter={() => setSelectedKey(item.key)}
                  aria-label={`${item.fullLabel} : ${formatCurrency(item.value, currency)}`}
                  className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end focus-visible:outline-none"
                >
                  <div className="flex w-full min-w-0 flex-1 items-end justify-center pb-1">
                    <div
                      className={`w-full max-w-[32px] rounded-t-sm transition-all duration-200 ${
                        item.value === 0
                          ? 'h-[2px] bg-[#E4E4E7] dark:bg-[#2A2A32]'
                          : isActive
                            ? 'bg-[#111113] dark:bg-[#F4F4F5]'
                            : item.highlight
                              ? 'bg-[#059669] group-hover:bg-[#047857] dark:bg-[#34D399] dark:group-hover:bg-[#10B981]'
                              : 'bg-[#E4E4E7] group-hover:bg-[#A1A1AA] dark:bg-[#2E2E36] dark:group-hover:bg-[#52525B]'
                      }`}
                      style={{
                        height: item.value === 0 ? '2px' : `${Math.max(heightPercent, 4)}%`,
                      }}
                    />
                  </div>
                  <span className="relative block h-6 w-full">
                    {shouldShowLabel && (
                      <span
                        className={`pointer-events-none absolute top-1.5 whitespace-nowrap text-[9.5px] leading-none tabular-nums sm:text-[10px] ${
                          idx === 0
                            ? 'left-0'
                            : idx === data.length - 1
                              ? 'right-0'
                              : 'left-1/2 -translate-x-1/2'
                        } ${
                          isActive
                            ? 'font-semibold text-[#111113] dark:text-[#F4F4F5]'
                            : 'text-[#A1A1AA] dark:text-[#71717A]'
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

export interface DonutSegment {
  id: string;
  label: string;
  fullLabel?: string;
  value: number;
  count?: number;
  color: string;
  percent: number;
}

interface CategoryDonutChartProps {
  segments: DonutSegment[];
  total: number;
  currency: CurrencyCode;
  activeId?: string | null;
  hoveredId?: string | null;
  onHover?: (id: string | null) => void;
  onSelect?: (id: string | null) => void;
  centerLabel?: string;
  emptyText?: string;
}

export function CategoryDonutChart({
  segments,
  total,
  currency,
  activeId,
  hoveredId,
  onHover,
  onSelect,
  centerLabel = 'Total dépenses',
  emptyText = 'Aucune dépense',
}: CategoryDonutChartProps) {
  const size = 188;
  const strokeWidth = 22;
  const radius = (size - strokeWidth - 8) / 2;
  const circumference = 2 * Math.PI * radius;

  const focusedId = hoveredId ?? activeId ?? null;
  const activeSegment = segments.find((s) => s.id === focusedId) || null;
  const totalCount = segments.reduce((sum, s) => sum + (s.count || 0), 0);

  let cumulativeOffset = 0;

  return (
    <div
      className="relative mx-auto h-[188px] w-[188px] max-w-full shrink-0 select-none"
      onMouseLeave={() => onHover?.(null)}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="h-full w-full -rotate-90"
        role="img"
        aria-label="Graphique circulaire de répartition des dépenses par catégorie"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          className="stroke-[#F0F0F4] dark:stroke-[#22222A]"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          segments.map((segment) => {
            const rawLength = (segment.value / total) * circumference;
            const gap = segments.length > 1 ? 3 : 0;
            const dashLength = Math.max(rawLength - gap, rawLength > 0 ? 1.5 : 0);
            const dashArray = `${dashLength} ${circumference}`;
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += rawLength;
            const isFocused = focusedId === segment.id;
            const isDimmed = Boolean(focusedId && !isFocused);

            return (
              <circle
                key={segment.id}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth={isFocused ? strokeWidth + 6 : strokeWidth}
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
                className="cursor-pointer transition-[opacity,stroke-width] duration-200 ease-out"
                style={{ opacity: isDimmed ? 0.28 : 1 }}
                onMouseEnter={() => onHover?.(segment.id)}
                onClick={() => onSelect?.(activeId === segment.id ? null : segment.id)}
              >
                <title>
                  {segment.fullLabel || segment.label} : {formatCurrency(segment.value, currency)} ({segment.percent.toFixed(1)}%)
                </title>
              </circle>
            );
          })}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-7 text-center">
        {total <= 0 ? (
          <span className="text-[11px] font-medium text-[#8E8E96] dark:text-[#71717A]">
            {emptyText}
          </span>
        ) : (
          <>
            <span className="max-w-full truncate text-[10.5px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              {activeSegment ? activeSegment.label : centerLabel}
            </span>
            <span className="mt-0.5 max-w-full truncate font-mono text-[14px] font-bold tracking-tight text-[#111113] tabular-nums dark:text-[#F4F4F5]">
              {formatCurrency(activeSegment ? activeSegment.value : total, currency, true)}
            </span>
            <span className="mt-0.5 font-mono text-[10.5px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
              {activeSegment
                ? `${activeSegment.percent.toFixed(1)}%${activeSegment.count ? ` · ${activeSegment.count}` : ''}`
                : totalCount > 0
                  ? `${totalCount} ${totalCount > 1 ? 'opér.' : 'opér.'}`
                  : `${segments.length} ${segments.length > 1 ? 'catég.' : 'catég.'}`}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

export interface DailyPeakDatum {
  key: string;
  day: number;
  fullLabel: string;
  value: number;
  count: number;
  isToday?: boolean;
}

interface DailyPeakLineChartProps {
  data: DailyPeakDatum[];
  currency: CurrencyCode;
  emptyText?: string;
}

export function DailyPeakLineChart({
  data,
  currency,
  emptyText = 'Aucune dépense sur ce mois.',
}: DailyPeakLineChartProps) {
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const totalValue = data.reduce((sum, d) => sum + d.value, 0);
  const maxValue = Math.max(...data.map((d) => d.value), 0);
  const activeDaysCount = data.filter((d) => d.value > 0).length;
  const avgDaily = data.length > 0 ? totalValue / Math.max(activeDaysCount || data.length, 1) : 0;

  const peakDatum = data.reduce<DailyPeakDatum | null>(
    (best, cur) => (cur.value > (best?.value ?? 0) ? cur : best),
    null
  );

  // Spike threshold: days >= 1.5x active daily average and > 0
  const spikeThreshold = activeDaysCount >= 2 ? avgDaily * 1.5 : Infinity;

  const activeDatum =
    (selectedDay !== null ? data.find((d) => d.day === selectedDay) : null) ||
    peakDatum ||
    data[0] ||
    null;

  if (totalValue === 0 || data.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded bg-[#FAFAFA] px-4 text-center text-sm text-[#6E6E77] dark:bg-[#1B1B20] dark:text-[#A1A1AA]">
        {emptyText}
      </div>
    );
  }

  // SVG coordinate system (viewBox scales fluidly with preserveAspectRatio)
  const vbW = 720;
  const vbH = 210;
  const padL = 48;
  const padR = 16;
  const padT = 22;
  const padB = 28;
  const plotW = vbW - padL - padR;
  const plotH = vbH - padT - padB;
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW;
  const scaleMax = maxValue * 1.12; // 12% top headroom for peak dot & label

  const points = data.map((d, idx) => {
    const x = padL + idx * stepX;
    const y = padT + plotH - (scaleMax > 0 ? (d.value / scaleMax) * plotH : 0);
    return { ...d, x, y, isPeak: peakDatum?.day === d.day && d.value > 0, isSpike: d.value >= spikeThreshold };
  });

  // Smooth cubic bezier path (monotone-safe clamping so curves never dip below zero)
  const buildSmoothPath = () => {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cpX = (p0.x + p1.x) / 2;
      d += ` C ${cpX.toFixed(1)} ${p0.y.toFixed(1)}, ${cpX.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  };

  const linePath = buildSmoothPath();
  const baseLineY = padT + plotH;
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseLineY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baseLineY.toFixed(1)} Z`;
  const avgY = padT + plotH - (scaleMax > 0 ? (avgDaily / scaleMax) * plotH : 0);
  const activePoint = activeDatum ? points.find((p) => p.day === activeDatum.day) : null;

  const isSelectedSpike = activeDatum ? activeDatum.value >= spikeThreshold || (peakDatum?.day === activeDatum.day && activeDatum.value > 0) : false;
  const xLabelStep = data.length > 26 ? 5 : data.length > 15 ? 3 : 2;

  return (
    <div className="w-full min-w-0 space-y-4 overflow-hidden">
      {/* Compact Selected Day & Peak KPI Row */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            <span className="truncate whitespace-nowrap">
              {activeDatum ? activeDatum.fullLabel : '—'}
            </span>
            {activeDatum && isSelectedSpike && activeDatum.value > 0 && (
              <span className="rounded bg-[#FFF1F2] px-1.5 py-0.5 text-[10px] font-bold text-[#E11D48] dark:bg-[#4C0519]/60 dark:text-[#FDA4AF]">
                {peakDatum?.day === activeDatum.day ? 'Pic du mois' : 'Pic'}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-[18px] font-bold tracking-tight text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[21px]">
              {activeDatum ? formatCurrency(activeDatum.value, currency) : formatCurrency(0, currency)}
            </span>
            {activeDatum && (
              <span className="text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                ({activeDatum.count} {activeDatum.count > 1 ? 'dép.' : 'dép.'})
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] tabular-nums">
          <div>
            <div className="text-[10px] font-medium uppercase tracking-[0.04em] text-[#8E8E96] dark:text-[#71717A]">
              Moy. active
            </div>
            <div className="font-mono font-semibold text-[#059669] dark:text-[#34D399]">
              {formatCurrency(avgDaily, currency, true)}/j
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium uppercase tracking-[0.04em] text-[#8E8E96] dark:text-[#71717A]">
              Jours actifs
            </div>
            <div className="font-mono font-semibold text-[#111113] dark:text-[#F4F4F5]">
              {activeDaysCount}/{data.length}
            </div>
          </div>
        </div>
      </div>

      {/* Pure SVG Area / Line Chart */}
      <div className="w-full min-w-0 overflow-hidden">
        <svg
          viewBox={`0 0 ${vbW} ${vbH}`}
          className="block h-auto w-full max-w-full select-none"
          role="img"
          aria-label="Courbe d'évolution quotidienne des dépenses et pics de consommation"
        >
          <defs>
            <linearGradient id="nbudgetDailyArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#059669" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#059669" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid Lines */}
          {[0, 0.5, 1].map((frac) => {
            const y = padT + plotH * (1 - frac);
            const labelVal = scaleMax * frac;
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  x2={vbW - padR}
                  y1={y}
                  y2={y}
                  className={
                    frac === 0
                      ? 'stroke-[#E4E4EA] dark:stroke-[#2A2A34]'
                      : 'stroke-[#EFEFF3] dark:stroke-[#202028]'
                  }
                  strokeWidth="1"
                  strokeDasharray={frac === 0 ? undefined : '4 4'}
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#9A9AA3] font-mono text-[10px] dark:fill-[#71717A]"
                >
                  {frac === 0 ? '0' : formatShortNumber(labelVal, currency)}
                </text>
              </g>
            );
          })}

          {/* Average Daily Dashed Reference Line */}
          {activeDaysCount >= 2 && (
            <g>
              <line
                x1={padL}
                x2={vbW - padR}
                y1={avgY}
                y2={avgY}
                stroke="#059669"
                strokeWidth="1.2"
                strokeDasharray="5 4"
                strokeOpacity="0.6"
              />
            </g>
          )}

          {/* Area Fill & Main Line */}
          <path d={areaPath} fill="url(#nbudgetDailyArea)" />
          <path
            d={linePath}
            fill="none"
            className="stroke-[#111113] dark:stroke-[#F4F4F5]"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Active vertical guide */}
          {activePoint && (
            <line
              x1={activePoint.x}
              x2={activePoint.x}
              y1={padT}
              y2={baseLineY}
              className="stroke-[#111113]/15 dark:stroke-white/15"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {/* Data Points & Peak Highlights */}
          {points.map((pt) => {
            const isSelected = activePoint?.day === pt.day;
            const showDot = pt.isPeak || pt.isSpike || isSelected || pt.isToday;
            if (!showDot) return null;

            const fillClass = pt.isPeak
              ? 'fill-[#E11D48]'
              : pt.isSpike
                ? 'fill-[#D97706]'
                : pt.isToday
                  ? 'fill-[#059669] dark:fill-[#34D399]'
                  : 'fill-[#111113] dark:fill-[#F4F4F5]';

            return (
              <g key={pt.key}>
                {(pt.isPeak || isSelected) && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 8 : 7}
                    className={fillClass}
                    fillOpacity="0.18"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={pt.isPeak || isSelected ? 4.5 : 3.2}
                  className={`${fillClass} stroke-white dark:stroke-[#16161A]`}
                  strokeWidth="1.8"
                />
              </g>
            );
          })}

          {/* X-axis day ticks */}
          {points.map((pt, idx) => {
            const shouldShow =
              idx === 0 || idx === points.length - 1 || pt.day % xLabelStep === 0 || activePoint?.day === pt.day;
            if (!shouldShow) return null;
            return (
              <text
                key={`lbl-${pt.key}`}
                x={pt.x}
                y={vbH - 8}
                textAnchor="middle"
                className={
                  activePoint?.day === pt.day
                    ? 'fill-[#111113] font-mono text-[10px] font-bold dark:fill-[#F4F4F5]'
                    : 'fill-[#9A9AA3] font-mono text-[10px] dark:fill-[#71717A]'
                }
              >
                {pt.day}
              </text>
            );
          })}

          {/* Invisible generous hit targets for crisp touch & hover */}
          {points.map((pt) => (
            <rect
              key={`hit-${pt.key}`}
              x={pt.x - stepX / 2}
              y={padT}
              width={Math.max(stepX, 14)}
              height={plotH + padB}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setSelectedDay(pt.day)}
              onClick={() => setSelectedDay(pt.day)}
            />
          ))}
        </svg>
      </div>

      {/* Subtle Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#E11D48]" />
          <span>Pic du mois</span>
        </span>
        {activeDaysCount >= 2 && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#D97706]" />
              <span>Pic élevé (&gt; 1,5× moy.)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3 border-t border-dashed border-[#059669]" />
              <span>Moyenne active</span>
            </span>
          </>
        )}
      </div>
    </div>
  );
}

