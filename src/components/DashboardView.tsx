import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Calendar,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderKanban,
  Plus,
  Receipt,
  Share2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { Tilt3DCard } from './Tilt3DCard';
import {
  BudgetProject,
  BudgetSettings,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  DashboardPeriod,
  Expense,
  ReminderTask,
  SavingsGoalSettings,
  WalletAccount,
  getAllCategories,
  isIncomeEntry,
} from '../types/expense';
import { computeBudgetStatus, computeProjectSummaries } from '../utils/finance';
import {
  MONTH_NAMES_FR,
  MONTH_SHORT_FR,
  formatCurrency,
  formatDateCompact,
  formatTimeDisplay,
  getDaysInMonth,
  getQuarterIndex,
  getQuarterShortRange,
  getTodayKey,
  parseDateKey,
} from '../utils/format';
import { CategoryIcon } from './CategoryIcon';
import {
  BarChartDatum,
  CategoryDonutChart,
  DailyPeakDatum,
  DailyPeakLineChart,
  InteractiveBarChart,
} from './Charts';
import { ExpenseRow } from './ExpenseRow';
import { FinancesSubTab } from './FinancesView';
import { InstantBalanceWidget } from './InstantBalanceWidget';

interface DashboardViewProps {
  expenses: Expense[];
  currency: CurrencyCode;
  customCategories?: CustomCategory[];
  wallets?: WalletAccount[];
  projects?: BudgetProject[];
  budgets?: BudgetSettings;
  savingsGoal?: SavingsGoalSettings;
  nextReminder?: ReminderTask | null;
  onAddClick: () => void;
  onEditExpense: (expense: Expense) => void;
  onOpenHistory: () => void;
  onOpenReminders?: () => void;
  onOpenReport?: () => void;
  onOpenFinances?: (tab?: FinancesSubTab) => void;
  onOpenProjects?: () => void;
  onOpenShare?: () => void;
}

export function DashboardView({
  expenses,
  currency,
  customCategories = [],
  wallets = DEFAULT_WALLETS,
  projects = [],
  budgets = { byCategory: {}, updatedAt: 0 },
  savingsGoal = { updatedAt: 0 },
  nextReminder,
  onAddClick,
  onEditExpense,
  onOpenHistory,
  onOpenReminders,
  onOpenReport,
  onOpenFinances,
  onOpenProjects,
  onOpenShare,
}: DashboardViewProps) {
  const now = useMemo(() => new Date(), []);
  const todayKey = getTodayKey();

  const [period, setPeriod] = useState<DashboardPeriod>(DashboardPeriod.Mois);
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [selectedQuarter, setSelectedQuarter] = useState<number>(getQuarterIndex(now.getMonth()));
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [hoveredCategoryId, setHoveredCategoryId] = useState<string | null>(null);
  const [donutScope, setDonutScope] = useState<'month' | 'period'>('month');
  const [shareBannerDismissed, setShareBannerDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('nbudget_share_banner_dismissed_v1') === '1';
    } catch {
      return false;
    }
  });

  const allCategories = useMemo(
    () => getAllCategories(customCategories),
    [customCategories]
  );

  const activeProjectSummaries = useMemo(
    () =>
      computeProjectSummaries(
        projects.filter((p) => p.status === 'actif'),
        expenses
      ).sort((a, b) => b.ratio - a.ratio),
    [projects, expenses]
  );

  const handleNavigate = (delta: number) => {
    setActiveCategoryId(null);
    if (period === DashboardPeriod.Mois) {
      const nextDate = new Date(selectedYear, selectedMonth + delta, 1);
      setSelectedYear(nextDate.getFullYear());
      setSelectedMonth(nextDate.getMonth());
      setSelectedQuarter(getQuarterIndex(nextDate.getMonth()));
    } else if (period === DashboardPeriod.Trimestre) {
      const totalQuarters = selectedYear * 4 + selectedQuarter + delta;
      const nextYear = Math.floor(totalQuarters / 4);
      const nextQuarter = ((totalQuarters % 4) + 4) % 4;
      setSelectedYear(nextYear);
      setSelectedQuarter(nextQuarter);
      setSelectedMonth(nextQuarter * 3);
    } else {
      setSelectedYear((y) => y + delta);
    }
  };

  const handleJumpCurrent = () => {
    setSelectedYear(now.getFullYear());
    setSelectedMonth(now.getMonth());
    setSelectedQuarter(getQuarterIndex(now.getMonth()));
    setActiveCategoryId(null);
  };

  const isCurrentPeriod =
    period === DashboardPeriod.Mois
      ? selectedYear === now.getFullYear() && selectedMonth === now.getMonth()
      : period === DashboardPeriod.Trimestre
        ? selectedYear === now.getFullYear() && selectedQuarter === getQuarterIndex(now.getMonth())
        : selectedYear === now.getFullYear();

  const periodTitle =
    period === DashboardPeriod.Mois
      ? `${MONTH_NAMES_FR[selectedMonth]} ${selectedYear}`
      : period === DashboardPeriod.Trimestre
        ? `Trimestre ${selectedQuarter + 1} · ${selectedYear}`
        : `Année ${selectedYear}`;

  const periodRangeHint =
    period === DashboardPeriod.Trimestre ? getQuarterShortRange(selectedQuarter) : null;

  // Live current-month hero metrics ("Reste à dépenser du mois en grand")
  const liveMonthStats = useMemo(() => {
    const curY = now.getFullYear();
    const curM = now.getMonth();
    const entries = expenses.filter((e) => {
      const d = parseDateKey(e.date);
      return d.getFullYear() === curY && d.getMonth() === curM;
    });
    let expTotal = 0;
    let incTotal = 0;
    for (const e of entries) {
      if (isIncomeEntry(e)) incTotal += e.amount;
      else expTotal += e.amount;
    }
    const status = computeBudgetStatus(entries, budgets, customCategories);
    const hasGlobalBudget = status.globalLimit !== undefined && status.globalLimit > 0;
    const hasIncome = incTotal > 0;
    const remaining = hasGlobalBudget
      ? (status.globalLimit as number) - expTotal
      : hasIncome
        ? incTotal - expTotal
        : null;
    const basis = hasGlobalBudget ? 'budget' : hasIncome ? 'income' : 'none';
    const progressRatio = hasGlobalBudget
      ? expTotal / (status.globalLimit as number)
      : hasIncome
        ? expTotal / incTotal
        : 0;
    const netBalance = incTotal - expTotal;
    return {
      expTotal,
      incTotal,
      netBalance,
      remaining,
      basis,
      progressRatio,
      globalLimit: status.globalLimit,
      budgetStatus: status,
    };
  }, [expenses, budgets, customCategories, now]);

  const horizonTotals = useMemo(() => {
    let todayTotal = 0;
    let monthTotal = 0;
    let quarterTotal = 0;
    let yearTotal = 0;

    for (const e of expenses) {
      if (isIncomeEntry(e)) continue;
      if (e.date === todayKey) {
        todayTotal += e.amount;
      }
      const d = parseDateKey(e.date);
      if (d.getFullYear() === selectedYear) {
        yearTotal += e.amount;
        if (getQuarterIndex(d.getMonth()) === selectedQuarter) {
          quarterTotal += e.amount;
        }
        if (d.getMonth() === selectedMonth) {
          monthTotal += e.amount;
        }
      }
    }

    return { todayTotal, monthTotal, quarterTotal, yearTotal };
  }, [expenses, selectedYear, selectedMonth, selectedQuarter, todayKey]);

  const {
    currentExpenses,
    currentPeriodIncome,
    recentEntries,
    previousTotal,
    previousLabel,
    averageAmount,
    averageLabel,
    averageSubtext,
    maxExpense,
    chartData,
    chartTitle,
    quarterBreakdown,
  } = useMemo(() => {
    const matchesPeriod = (
      expense: Expense,
      targetPeriod: DashboardPeriod,
      y: number,
      m: number,
      q: number
    ) => {
      const d = parseDateKey(expense.date);
      if (d.getFullYear() !== y) return false;
      if (targetPeriod === DashboardPeriod.Mois) return d.getMonth() === m;
      if (targetPeriod === DashboardPeriod.Trimestre) return getQuarterIndex(d.getMonth()) === q;
      return true;
    };

    const allInPeriod = expenses.filter((e) =>
      matchesPeriod(e, period, selectedYear, selectedMonth, selectedQuarter)
    );
    const filtered = allInPeriod.filter((e) => !isIncomeEntry(e));
    const periodInc = allInPeriod
      .filter((e) => isIncomeEntry(e))
      .reduce((sum, e) => sum + e.amount, 0);

    const sortedRecent = [...allInPeriod]
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        const timeCmp = (b.time || '').localeCompare(a.time || '');
        if (timeCmp !== 0) return timeCmp;
        return b.createdAt - a.createdAt;
      })
      .slice(0, 6);

    const biggest = filtered.reduce<Expense | null>(
      (best, cur) => (cur.amount > (best?.amount ?? 0) ? cur : best),
      null
    );

    let prevY = selectedYear;
    let prevM = selectedMonth;
    let prevQ = selectedQuarter;
    let prevLabel = '';

    if (period === DashboardPeriod.Mois) {
      const d = new Date(selectedYear, selectedMonth - 1, 1);
      prevY = d.getFullYear();
      prevM = d.getMonth();
      prevLabel = MONTH_SHORT_FR[prevM];
    } else if (period === DashboardPeriod.Trimestre) {
      const totalQ = selectedYear * 4 + selectedQuarter - 1;
      prevY = Math.floor(totalQ / 4);
      prevQ = ((totalQ % 4) + 4) % 4;
      prevLabel = `T${prevQ + 1}`;
    } else {
      prevY = selectedYear - 1;
      prevLabel = `${prevY}`;
    }

    const prevExpenses = expenses.filter(
      (e) => !isIncomeEntry(e) && matchesPeriod(e, period, prevY, prevM, prevQ)
    );
    const prevSum = prevExpenses.reduce((sum, e) => sum + e.amount, 0);
    const curSum = filtered.reduce((sum, e) => sum + e.amount, 0);

    let avg = 0;
    let avgLbl = '';
    let avgSub = '';
    const data: BarChartDatum[] = [];
    let cTitle = '';

    if (period === DashboardPeriod.Mois) {
      const daysInMonth = getDaysInMonth(selectedYear, selectedMonth);
      const divisor =
        selectedYear === now.getFullYear() && selectedMonth === now.getMonth()
          ? Math.max(now.getDate(), 1)
          : daysInMonth;
      avg = curSum / divisor;
      avgLbl = 'Moyenne / jour';
      avgSub = `Sur ${divisor} j.`;
      cTitle = 'Évolution quotidienne';

      const byDay = new Map<number, { total: number; count: number }>();
      filtered.forEach((e) => {
        const day = Number(e.date.split('-')[2]);
        const entry = byDay.get(day) || { total: 0, count: 0 };
        entry.total += e.amount;
        entry.count += 1;
        byDay.set(day, entry);
      });

      for (let day = 1; day <= daysInMonth; day++) {
        const entry = byDay.get(day) || { total: 0, count: 0 };
        const key = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        data.push({
          key,
          label: String(day),
          fullLabel: `${day} ${MONTH_NAMES_FR[selectedMonth]}`,
          value: entry.total,
          count: entry.count,
          highlight: key === todayKey,
        });
      }
    } else if (period === DashboardPeriod.Trimestre) {
      const startMonth = selectedQuarter * 3;
      avg = curSum / 3;
      avgLbl = 'Moyenne / mois';
      avgSub = 'Sur 3 mois';
      cTitle = `Répartition T${selectedQuarter + 1}`;

      for (let offset = 0; offset < 3; offset++) {
        const mIdx = startMonth + offset;
        const monthItems = filtered.filter((e) => parseDateKey(e.date).getMonth() === mIdx);
        const mTotal = monthItems.reduce((sum, e) => sum + e.amount, 0);
        data.push({
          key: `${selectedYear}-m-${mIdx}`,
          label: MONTH_SHORT_FR[mIdx],
          fullLabel: `${MONTH_NAMES_FR[mIdx]} ${selectedYear}`,
          value: mTotal,
          count: monthItems.length,
          highlight: selectedYear === now.getFullYear() && mIdx === now.getMonth(),
        });
      }
    } else {
      const elapsedMonths =
        selectedYear === now.getFullYear() ? Math.max(now.getMonth() + 1, 1) : 12;
      avg = curSum / elapsedMonths;
      avgLbl = 'Moyenne / mois';
      avgSub = `Sur ${elapsedMonths} mois`;
      cTitle = `Évolution ${selectedYear}`;

      for (let mIdx = 0; mIdx < 12; mIdx++) {
        const monthItems = filtered.filter((e) => parseDateKey(e.date).getMonth() === mIdx);
        const mTotal = monthItems.reduce((sum, e) => sum + e.amount, 0);
        data.push({
          key: `${selectedYear}-m-${mIdx}`,
          label: MONTH_SHORT_FR[mIdx],
          fullLabel: `${MONTH_NAMES_FR[mIdx]} ${selectedYear}`,
          value: mTotal,
          count: monthItems.length,
          highlight: selectedYear === now.getFullYear() && mIdx === now.getMonth(),
        });
      }
    }

    const qBreakdown = [0, 1, 2, 3].map((qIdx) => {
      const qItems = filtered.filter(
        (e) => getQuarterIndex(parseDateKey(e.date).getMonth()) === qIdx
      );
      const qTotal = qItems.reduce((sum, e) => sum + e.amount, 0);
      return {
        index: qIdx,
        label: `T${qIdx + 1}`,
        range: getQuarterShortRange(qIdx),
        total: qTotal,
        count: qItems.length,
      };
    });

    return {
      currentExpenses: filtered,
      currentPeriodIncome: periodInc,
      recentEntries: sortedRecent,
      previousTotal: prevSum,
      previousLabel: prevLabel,
      averageAmount: avg,
      averageLabel: avgLbl,
      averageSubtext: avgSub,
      maxExpense: biggest,
      chartData: data,
      chartTitle: cTitle,
      quarterBreakdown: qBreakdown,
    };
  }, [expenses, period, selectedYear, selectedMonth, selectedQuarter, now, todayKey]);

  const totalAmount = useMemo(
    () => currentExpenses.reduce((sum, e) => sum + e.amount, 0),
    [currentExpenses]
  );

  const deltaPercent =
    previousTotal > 0 ? ((totalAmount - previousTotal) / previousTotal) * 100 : null;

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, { total: number; count: number }>();
    currentExpenses.forEach((e) => {
      const cur = totals.get(e.category) || { total: 0, count: 0 };
      cur.total += e.amount;
      cur.count += 1;
      totals.set(e.category, cur);
    });

    return allCategories
      .map((cat) => {
        const entry = totals.get(cat.id) || { total: 0, count: 0 };
        return {
          id: cat.id,
          label: cat.shortLabel,
          fullLabel: cat.label,
          value: entry.total,
          count: entry.count,
          color: cat.color,
          softBg: cat.softBg,
          percent: totalAmount > 0 ? (entry.total / totalAmount) * 100 : 0,
        };
      })
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [currentExpenses, totalAmount, allCategories]);

  const topCategory = categoryBreakdown[0] || null;

  // Explicit monthly category breakdown so the donut chart always supports the selected month
  const { monthlyCategoryBreakdown, monthlyExpenseTotal } = useMemo(() => {
    const totals = new Map<string, { total: number; count: number }>();
    let sumAll = 0;

    for (const e of expenses) {
      if (isIncomeEntry(e)) continue;
      const d = parseDateKey(e.date);
      if (d.getFullYear() !== selectedYear || d.getMonth() !== selectedMonth) continue;
      const cur = totals.get(e.category) || { total: 0, count: 0 };
      cur.total += e.amount;
      cur.count += 1;
      totals.set(e.category, cur);
      sumAll += e.amount;
    }

    const list = allCategories
      .map((cat) => {
        const entry = totals.get(cat.id) || { total: 0, count: 0 };
        return {
          id: cat.id,
          label: cat.shortLabel,
          fullLabel: cat.label,
          value: entry.total,
          count: entry.count,
          color: cat.color,
          softBg: cat.softBg,
          percent: sumAll > 0 ? (entry.total / sumAll) * 100 : 0,
        };
      })
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);

    return { monthlyCategoryBreakdown: list, monthlyExpenseTotal: sumAll };
  }, [expenses, selectedYear, selectedMonth, allCategories]);

  const effectiveDonutScope = period === DashboardPeriod.Mois ? 'month' : donutScope;
  const donutSegments =
    effectiveDonutScope === 'month' ? monthlyCategoryBreakdown : categoryBreakdown;
  const donutTotal = effectiveDonutScope === 'month' ? monthlyExpenseTotal : totalAmount;
  const donutSubtitle =
    effectiveDonutScope === 'month'
      ? `${MONTH_NAMES_FR[selectedMonth]} ${selectedYear}`
      : periodTitle;

  // Daily spending evolution & consumption peaks for the selected month
  const monthlyDailyPeakData = useMemo<DailyPeakDatum[]>(() => {
    const daysInMonth = getDaysInMonth(selectedYear, selectedMonth);
    const byDay = new Map<number, { total: number; count: number }>();

    for (const e of expenses) {
      if (isIncomeEntry(e)) continue;
      const d = parseDateKey(e.date);
      if (d.getFullYear() !== selectedYear || d.getMonth() !== selectedMonth) continue;
      const day = d.getDate();
      const entry = byDay.get(day) || { total: 0, count: 0 };
      entry.total += e.amount;
      entry.count += 1;
      byDay.set(day, entry);
    }

    const result: DailyPeakDatum[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const entry = byDay.get(day) || { total: 0, count: 0 };
      const key = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      result.push({
        key,
        day,
        fullLabel: `${day} ${MONTH_NAMES_FR[selectedMonth]}`,
        value: entry.total,
        count: entry.count,
        isToday: key === todayKey,
      });
    }
    return result;
  }, [expenses, selectedYear, selectedMonth, todayKey]);

  const heroColorClass =
    liveMonthStats.remaining === null
      ? 'text-white'
      : liveMonthStats.remaining < 0
        ? 'text-[#FDA4AF]'
        : liveMonthStats.progressRatio >= 0.8
          ? 'text-[#FCD34D]'
          : 'text-[#34D399]';

  const heroBarClass =
    liveMonthStats.remaining !== null && liveMonthStats.remaining < 0
      ? 'bg-[#FB7185]'
      : liveMonthStats.progressRatio >= 0.8
        ? 'bg-[#FBBF24]'
        : 'bg-[#34D399]';

  const horizonTabs: {
    id: DashboardPeriod;
    label: string;
    shortLabel: string;
    value: number;
    icon: typeof Calendar;
  }[] = [
    {
      id: DashboardPeriod.Mois,
      label: MONTH_NAMES_FR[selectedMonth],
      shortLabel: MONTH_SHORT_FR[selectedMonth],
      value: horizonTotals.monthTotal,
      icon: Calendar,
    },
    {
      id: DashboardPeriod.Trimestre,
      label: `Trimestre T${selectedQuarter + 1}`,
      shortLabel: `T${selectedQuarter + 1}`,
      value: horizonTotals.quarterTotal,
      icon: CalendarRange,
    },
    {
      id: DashboardPeriod.Annee,
      label: `Année ${selectedYear}`,
      shortLabel: `${selectedYear}`,
      value: horizonTotals.yearTotal,
      icon: CalendarDays,
    },
  ];

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      {/* Clean Single-Line Header */}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <div className="min-w-0">
          <h1 className="nb-text-reveal truncate whitespace-nowrap text-[19px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[22px]">
            Tableau de bord
          </h1>
          <p className="nb-text-reveal-delay mt-0.5 hidden whitespace-nowrap text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
            Ce qu’il vous reste, vos comptes et vos dépenses du mois.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onOpenReport && (
            <button
              type="button"
              onClick={onOpenReport}
              aria-label="Facture et rapport annuel"
              title="Facture et rapport"
              className="nb-nav-item inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-white text-[12px] font-semibold text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26] sm:w-auto sm:px-4"
            >
              <FileText className="h-4 w-4 shrink-0" strokeWidth={2} />
              <span className="hidden sm:inline">Rapport</span>
            </button>
          )}
          <button
            type="button"
            onClick={onAddClick}
            aria-label="Ajouter une opération"
            title="Ajouter une opération"
            className="nb-btn-accent nb-nav-item inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[12px] font-semibold shadow-[0_6px_18px_-10px_rgba(17,17,19,0.45)] transition-all active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:shadow-none sm:w-auto sm:px-4"
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2.3} />
            <span className="hidden sm:inline">Ajouter</span>
          </button>
        </div>
      </div>

      {/* Signature Borderless Noir Budget Hero Card — Interactive 3D Tilt */}
      <Tilt3DCard maxTilt={3.2} className="nb-card-enter nb-stagger-1 rounded-lg">
        <section className="overflow-hidden rounded-lg bg-[linear-gradient(145deg,#1C1C21_0%,#101013_100%)] text-white shadow-[0_18px_40px_-20px_rgba(17,17,19,0.45)] dark:bg-[linear-gradient(145deg,#1F1F27_0%,#15151A_100%)] dark:shadow-none">
        {/* Top Row: Period Navigation */}
        <div className="flex items-center justify-between px-3 pb-1 pt-3 sm:px-6 sm:pt-4">
          <button
            type="button"
            onClick={() => handleNavigate(-1)}
            aria-label="Période précédente"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-white/[0.06] text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex min-w-0 items-center gap-2 text-center">
            <span className="truncate whitespace-nowrap text-[12.5px] font-semibold tracking-tight text-white/95">
              {periodTitle}
            </span>
            {periodRangeHint && (
              <span className="hidden whitespace-nowrap text-[11px] text-white/45 sm:inline">
                ({periodRangeHint})
              </span>
            )}
            {!isCurrentPeriod && (
              <button
                type="button"
                onClick={handleJumpCurrent}
                className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#34D399] hover:underline"
              >
                Actuel
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleNavigate(1)}
            aria-label="Période suivante"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-white/[0.06] text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Center Focal Metric: Reste à dépenser du mois */}
        <div className="flex flex-col gap-5 px-5 py-6 sm:px-7 sm:py-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-white/60">
              <span className="whitespace-nowrap">
                {liveMonthStats.basis === 'none'
                  ? 'Dépenses du mois'
                  : 'Reste à dépenser ce mois'}
              </span>
              {liveMonthStats.basis === 'budget' && liveMonthStats.globalLimit && (
                <span className="whitespace-nowrap text-[11px] text-white/45 tabular-nums">
                  sur {formatCurrency(liveMonthStats.globalLimit, currency, true)}
                </span>
              )}
              {liveMonthStats.basis === 'income' && (
                <span className="whitespace-nowrap text-[11px] text-white/45">
                  Revenus − Dépenses
                </span>
              )}
            </div>

            <div
              className={`nb-text-reveal-delay mt-2 truncate whitespace-nowrap font-mono text-[28px] font-bold leading-none tracking-[-0.04em] tabular-nums sm:text-[38px] lg:text-[42px] ${heroColorClass}`}
            >
              {liveMonthStats.remaining !== null
                ? formatCurrency(liveMonthStats.remaining, currency)
                : formatCurrency(liveMonthStats.expTotal, currency)}
            </div>

            {liveMonthStats.basis !== 'none' && (
              <div className="mt-3 max-w-md">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${heroBarClass}`}
                    style={{ width: `${Math.min(Math.max(liveMonthStats.progressRatio * 100, 2), 100)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px]">
              <span className="inline-flex items-center gap-1 whitespace-nowrap text-white/75 tabular-nums">
                <ArrowUpRight className="h-3.5 w-3.5 text-white/50" />
                <span>Dép.</span>
                <strong className="font-mono font-semibold text-white">
                  {formatCurrency(totalAmount, currency, true)}
                </strong>
              </span>

              {(liveMonthStats.incTotal > 0 || currentPeriodIncome > 0) && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap text-[#6EE7B7] tabular-nums">
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                  <span>Rev.</span>
                  <strong className="font-mono font-semibold">
                    +{formatCurrency(currentPeriodIncome, currency, true)}
                  </strong>
                </span>
              )}

              {deltaPercent !== null && (
                <span
                  className={`inline-flex items-center gap-1 whitespace-nowrap font-medium tabular-nums ${
                    deltaPercent > 0 ? 'text-[#FDA4AF]' : 'text-[#34D399]'
                  }`}
                >
                  {deltaPercent > 0 ? (
                    <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>
                    {deltaPercent > 0 ? '+' : ''}
                    {deltaPercent.toFixed(0)}% vs {previousLabel}
                  </span>
                </span>
              )}

              {liveMonthStats.basis === 'none' && onOpenFinances && (
                <button
                  type="button"
                  onClick={() => onOpenFinances('budgets')}
                  className="whitespace-nowrap font-medium text-[#34D399] hover:underline"
                >
                  Définir un plafond
                </button>
              )}
            </div>
          </div>

          {/* Right Quick Horizon Switcher (Desktop) */}
          <div
            className="hidden shrink-0 items-center gap-1 rounded-md bg-white/[0.07] p-1 lg:inline-flex"
            role="tablist"
            aria-label="Choisir la période"
          >
            {horizonTabs.map((item) => {
              const active = period === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setPeriod(item.id);
                    setActiveCategoryId(null);
                  }}
                  className={`flex h-9 items-center gap-1.5 whitespace-nowrap rounded px-4 text-[12px] font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    active ? 'bg-white text-[#111113]' : 'text-white/65 hover:text-white'
                  }`}
                >
                  <span>
                    {item.id === DashboardPeriod.Mois
                      ? 'Mois'
                      : item.id === DashboardPeriod.Trimestre
                        ? 'Trimestre'
                        : 'Année'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom 3-Horizon Tonal Strip */}
        <div
          className="grid grid-cols-3 gap-2 px-3 pb-3 sm:gap-2.5 sm:px-5 sm:pb-5"
          role="group"
          aria-label="Comparatif des horizons"
        >
          {horizonTabs.map((item) => {
            const Icon = item.icon;
            const active = period === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPeriod(item.id);
                  setActiveCategoryId(null);
                }}
                className={`flex min-w-0 flex-col items-start rounded-md px-3 py-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:px-4 sm:py-3 ${
                  active ? 'bg-white/[0.14]' : 'bg-white/[0.04] hover:bg-white/[0.08]'
                }`}
              >
                <span
                  className={`flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-medium sm:text-[11px] ${
                    active ? 'text-[#34D399]' : 'text-white/55'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  <span className="sm:hidden">{item.shortLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </span>
                <span className="mt-1 w-full truncate whitespace-nowrap font-mono text-[12.5px] font-semibold tracking-tight text-white tabular-nums sm:text-[15.5px]">
                  {formatCurrency(item.value, currency, true)}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      </Tilt3DCard>

      {/* Budget Alert Strip (only shown when ≥ 80% on global or any category) */}
      {(liveMonthStats.budgetStatus.globalStatus === 'warning' ||
        liveMonthStats.budgetStatus.globalStatus === 'exceeded' ||
        liveMonthStats.budgetStatus.alerts.length > 0) &&
        onOpenFinances && (
          <button
            type="button"
            onClick={() => onOpenFinances('budgets')}
            className="flex w-full items-center justify-between gap-3 rounded-lg bg-[#FFFBEB] px-4 py-3 text-left transition-colors hover:bg-[#FEF3C7] dark:bg-[#2A200E] dark:hover:bg-[#332712] sm:px-5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#FDE68A] text-[#92400E] dark:bg-[#451A03] dark:text-[#FCD34D]">
                <AlertTriangle className="h-4 w-4" strokeWidth={2.1} />
              </span>
              <div className="min-w-0 truncate text-[12px] font-semibold text-[#78350F] dark:text-[#FDE68A]">
                {liveMonthStats.budgetStatus.globalStatus === 'exceeded'
                  ? 'Plafond mensuel global dépassé'
                  : liveMonthStats.budgetStatus.alerts.length > 0
                    ? `Alerte budget : ${liveMonthStats.budgetStatus.alerts
                        .slice(0, 2)
                        .map((a) => `${a.shortLabel} (${a.percent}%)`)
                        .join(', ')}`
                    : 'Vous approchez du plafond mensuel'}
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-[#92400E] dark:text-[#FCD34D]">
              <span>Gérer</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>
        )}

      {/* Instant Balance Quick Summary Widget & Wallet Strip */}
      <InstantBalanceWidget
        expenses={expenses}
        currency={currency}
        wallets={wallets}
        budgets={budgets}
        savingsGoal={savingsGoal}
        customCategories={customCategories}
        variant="dashboard"
        onOpenWallets={onOpenFinances ? () => onOpenFinances('portefeuilles') : undefined}
        onAddClick={onAddClick}
      />

      {/* Humanized Borderless Tonal Color KPI Cards */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {/* Card 1: Average Spend */}
        <div className="nb-card-3d nb-card-enter nb-stagger-2 flex min-w-0 flex-col justify-between rounded-lg bg-[#E7F4ED] p-4 dark:bg-[#13221C] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate whitespace-nowrap text-[11px] font-semibold text-[#1E563B] dark:text-[#6EE7B7]">
              <span className="sm:hidden">
                {period === DashboardPeriod.Mois ? 'Moy. / jour' : 'Moy. / mois'}
              </span>
              <span className="hidden sm:inline">{averageLabel}</span>
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#D1EAD9] text-[#047857] dark:bg-[#1D352B] dark:text-[#34D399]">
              <Activity className="h-4 w-4" strokeWidth={2} />
            </span>
          </div>
          <div className="mt-5">
            <div className="truncate whitespace-nowrap font-mono text-[17px] font-bold leading-tight tracking-[-0.03em] text-[#0D2E1E] tabular-nums dark:text-[#ECFDF5] sm:text-[22px]">
              {formatCurrency(averageAmount, currency)}
            </div>
            <div className="mt-1 whitespace-nowrap text-[11px] font-medium text-[#2F6F4F]/80 dark:text-[#6EE7B7]/70">
              {averageSubtext}
            </div>
          </div>
        </div>

        {/* Card 2: Transaction Count & Net */}
        <div className="nb-card-3d nb-card-enter nb-stagger-3 flex min-w-0 flex-col justify-between rounded-lg bg-[#EAF1FA] p-4 dark:bg-[#151D2B] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate whitespace-nowrap text-[11px] font-semibold text-[#23457A] dark:text-[#93C5FD]">
              {liveMonthStats.incTotal > 0 ? 'Solde net (mois)' : 'Transactions'}
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#D6E3F6] text-[#1D4ED8] dark:bg-[#1F2C42] dark:text-[#60A5FA]">
              <Receipt className="h-4 w-4" strokeWidth={2} />
            </span>
          </div>
          <div className="mt-5">
            <div className="truncate whitespace-nowrap font-mono text-[17px] font-bold leading-tight tracking-[-0.03em] text-[#102340] tabular-nums dark:text-[#EFF6FF] sm:text-[22px]">
              {liveMonthStats.incTotal > 0
                ? formatCurrency(liveMonthStats.netBalance, currency)
                : currentExpenses.length}
            </div>
            <div className="mt-1 truncate whitespace-nowrap text-[11px] font-medium text-[#355A94]/80 tabular-nums dark:text-[#93C5FD]/70">
              {maxExpense
                ? `Pic : ${formatCurrency(maxExpense.amount, currency, true)}`
                : 'Aucune dépense'}
            </div>
          </div>
        </div>

        {/* Card 3: Top Category */}
        <div className="nb-card-3d nb-card-enter nb-stagger-4 col-span-2 flex min-w-0 flex-col justify-between rounded-lg bg-[#F6EFE6] p-4 dark:bg-[#221D17] sm:p-5 lg:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate whitespace-nowrap text-[11px] font-semibold text-[#6E491E] dark:text-[#FCD34D]">
              Poste principal
            </span>
            {topCategory ? (
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/80 dark:bg-white/10"
                style={{ color: topCategory.color }}
              >
                <CategoryIcon
                  category={topCategory.id}
                  customCategories={customCategories}
                  className="h-4 w-4"
                  strokeWidth={2.1}
                />
              </span>
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#EAE0D1] text-[#8A6130] dark:bg-[#332B21] dark:text-[#FBBF24]">
                <BarChart3 className="h-4 w-4" strokeWidth={2} />
              </span>
            )}
          </div>
          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate whitespace-nowrap text-[17px] font-bold leading-tight tracking-[-0.03em] text-[#2F1E0A] dark:text-[#FFFBEB] sm:text-[20px]">
                {topCategory ? topCategory.fullLabel : '—'}
              </span>
              {topCategory && (
                <span className="shrink-0 whitespace-nowrap font-mono text-[12px] font-bold text-[#6E491E] tabular-nums dark:text-[#FCD34D]">
                  {topCategory.percent.toFixed(0)}%
                </span>
              )}
            </div>
            <div className="mt-2 flex items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E5D9C8] dark:bg-white/10">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: topCategory ? `${Math.max(topCategory.percent, 5)}%` : '0%',
                    backgroundColor: topCategory ? topCategory.color : '#8A6130',
                  }}
                />
              </div>
              <span className="shrink-0 whitespace-nowrap font-mono text-[11px] font-medium text-[#6E491E]/85 tabular-nums dark:text-[#FDE68A]/75">
                {topCategory
                  ? formatCurrency(topCategory.value, currency, true)
                  : formatCurrency(0, currency)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Subtle Upcoming Reminder Strip */}
      {nextReminder && onOpenReminders && (
        <button
          type="button"
          onClick={onOpenReminders}
          className="nb-card-3d nb-card-enter nb-stagger-3 flex w-full items-center justify-between gap-3 rounded-lg bg-white px-4 py-3.5 text-left shadow-[0_2px_12px_-6px_rgba(17,17,19,0.06)] transition-all hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:shadow-none dark:hover:bg-[#1C1C22] sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#E7F4ED] text-[#059669] dark:bg-[#13221C] dark:text-[#34D399]">
              <Bell className="h-4 w-4" strokeWidth={2.1} />
            </span>
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="truncate whitespace-nowrap text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                {nextReminder.title}
              </span>
              <span className="shrink-0 whitespace-nowrap font-mono text-[11px] font-medium text-[#059669] tabular-nums dark:text-[#34D399]">
                {formatTimeDisplay(nextReminder.time)}
              </span>
              {nextReminder.estimatedAmount ? (
                <span className="hidden shrink-0 whitespace-nowrap font-mono text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A] sm:inline">
                  · {formatCurrency(nextReminder.estimatedAmount, currency, true)}
                </span>
              ) : null}
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-[#62626B] dark:text-[#A1A1AA]">
            <span>Rappels</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </span>
        </button>
      )}

      {/* Active Budget Projects Summary */}
      {activeProjectSummaries.length > 0 && (
        <section className="nb-card-enter nb-stagger-4 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5">
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#F2F2F5] text-[#111113] dark:bg-[#222228] dark:text-[#F4F4F5]">
                <FolderKanban className="h-4 w-4" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <h2 className="truncate whitespace-nowrap text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                  Projets budgétaires
                </h2>
              </div>
              <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                {activeProjectSummaries.length}
              </span>
            </div>
            {onOpenProjects && (
              <button
                type="button"
                onClick={onOpenProjects}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-[#F2F2F5] px-3 py-1.5 text-[11px] font-medium text-[#3F3F46] transition-colors hover:bg-[#E7E7EC] hover:text-[#111113] dark:bg-[#222228] dark:text-[#D4D4D8] dark:hover:bg-[#2B2B33] dark:hover:text-[#F4F4F5]"
              >
                <span>Gérer</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {activeProjectSummaries.slice(0, 3).map((s) => {
              const pct = Math.min(Math.max(s.ratio * 100, s.spent > 0 ? 4 : 0), 100);
              const barColor =
                s.status === 'exceeded'
                  ? '#E11D48'
                  : s.status === 'warning'
                    ? '#D97706'
                    : s.project.color || '#059669';

              return (
                <button
                  key={s.project.id}
                  type="button"
                  onClick={onOpenProjects}
                  className="nb-card-3d flex min-w-0 flex-col rounded-md bg-[#F6F6F9] p-3.5 text-left transition-colors hover:bg-[#EEEEF3] dark:bg-[#1C1C22] dark:hover:bg-[#24242C]"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="truncate text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      {s.project.name}
                    </span>
                    <span
                      className={`shrink-0 font-mono text-[11px] font-bold tabular-nums ${
                        s.status === 'exceeded'
                          ? 'text-[#E11D48] dark:text-[#FB7185]'
                          : s.status === 'warning'
                            ? 'text-[#D97706] dark:text-[#FBBF24]'
                            : 'text-[#059669] dark:text-[#34D399]'
                      }`}
                    >
                      {s.percent}%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E6E6EC] dark:bg-[#2B2B34]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: barColor }}
                    />
                  </div>
                  <div className="mt-2 flex w-full items-center justify-between gap-1 text-[10.5px] tabular-nums">
                    <span className="truncate text-[#6E6E77] dark:text-[#A1A1AA]">
                      {formatCurrency(s.spent, currency, true)} /{' '}
                      {formatCurrency(s.project.budgetLimit, currency, true)}
                    </span>
                    <span
                      className={`shrink-0 font-mono font-semibold ${
                        s.effectiveRemaining < 0
                          ? 'text-[#E11D48] dark:text-[#FB7185]'
                          : 'text-[#059669] dark:text-[#34D399]'
                      }`}
                    >
                      {s.effectiveRemaining >= 0
                        ? formatCurrency(s.effectiveRemaining, currency, true)
                        : `-${formatCurrency(Math.abs(s.effectiveRemaining), currency, true)}`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {currentExpenses.length === 0 && recentEntries.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg bg-white px-6 py-12 text-center shadow-[0_2px_12px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:py-16">
          <div className="flex h-12 w-12 items-center justify-center rounded-md bg-[#F2F2F5] text-[#6E6E77] dark:bg-[#222228] dark:text-[#A1A1AA]">
            <BarChart3 className="h-5 w-5" strokeWidth={1.8} />
          </div>
          <h2 className="mt-3.5 whitespace-nowrap text-[14px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
            Aucune opération sur cette période
          </h2>
          <p className="mt-1 max-w-sm text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
            Ajoutez une dépense ou un revenu pour alimenter vos courbes et vos portefeuilles.
          </p>
          <button
            type="button"
            onClick={onAddClick}
            className="nb-btn-accent mt-5 inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-md px-5 text-[12px] font-semibold transition-all active:scale-[0.985]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
            <span>Ajouter</span>
          </button>
        </div>
      ) : (
        <>
          {/* Daily Spending Evolution & Consumption Peaks (Selected Month) */}
          <section className="nb-card-enter nb-stagger-5 min-w-0 overflow-hidden rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2 sm:mb-5">
              <div className="min-w-0">
                <h2 className="truncate whitespace-nowrap text-[14px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                  <span className="sm:hidden">Pics de consommation</span>
                  <span className="hidden sm:inline">Évolution quotidienne &amp; pics</span>
                </h2>
                <p className="mt-0.5 whitespace-nowrap text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  {MONTH_NAMES_FR[selectedMonth]} {selectedYear}
                </p>
              </div>
              <span className="hidden shrink-0 whitespace-nowrap text-[11px] text-[#8E8E96] dark:text-[#71717A] sm:inline">
                Survolez ou touchez un jour
              </span>
            </div>
            <DailyPeakLineChart
              data={monthlyDailyPeakData}
              currency={currency}
              emptyText={`Aucune dépense enregistrée en ${MONTH_NAMES_FR[selectedMonth]} ${selectedYear}.`}
            />
          </section>

          {/* Interactive Charts Grid */}
          {currentExpenses.length > 0 && (
            <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12">
              <section className="nb-card-enter nb-stagger-5 min-w-0 overflow-hidden rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-6 lg:col-span-6">
                <div className="mb-4 flex items-center justify-between gap-2 sm:mb-5">
                  <h2 className="truncate whitespace-nowrap text-[14px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                    {chartTitle}
                  </h2>
                  <span className="hidden shrink-0 whitespace-nowrap text-[11px] text-[#8E8E96] dark:text-[#71717A] sm:inline">
                    Touchez une barre
                  </span>
                </div>
                <InteractiveBarChart data={chartData} currency={currency} />
              </section>

              <section className="nb-card-enter nb-stagger-6 min-w-0 overflow-hidden rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-6 lg:col-span-6">
                <div className="mb-4 flex items-start justify-between gap-2 sm:mb-5">
                  <div className="min-w-0">
                    <h2 className="truncate whitespace-nowrap text-[14px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                      Répartition par catégorie
                    </h2>
                    <p className="mt-0.5 whitespace-nowrap text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      {donutSubtitle}
                    </p>
                  </div>

                  {period !== DashboardPeriod.Mois ? (
                    <div
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-[#F2F2F5] p-0.5 dark:bg-[#1E1E24]"
                      role="tablist"
                      aria-label="Périmètre du graphique circulaire"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={effectiveDonutScope === 'month'}
                        onClick={() => {
                          setDonutScope('month');
                          setActiveCategoryId(null);
                        }}
                        className={`h-7 whitespace-nowrap rounded px-2.5 text-[10.5px] font-semibold transition-colors ${
                          effectiveDonutScope === 'month'
                            ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C34] dark:text-[#F4F4F5]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        Mois
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={effectiveDonutScope === 'period'}
                        onClick={() => {
                          setDonutScope('period');
                          setActiveCategoryId(null);
                        }}
                        className={`h-7 whitespace-nowrap rounded px-2.5 text-[10.5px] font-semibold transition-colors ${
                          effectiveDonutScope === 'period'
                            ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C34] dark:text-[#F4F4F5]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        {period === DashboardPeriod.Trimestre ? 'Trim.' : 'Année'}
                      </button>
                    </div>
                  ) : activeCategoryId ? (
                    <button
                      type="button"
                      onClick={() => setActiveCategoryId(null)}
                      className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#059669] hover:underline dark:text-[#34D399]"
                    >
                      Tout voir
                    </button>
                  ) : (
                    <span className="hidden shrink-0 whitespace-nowrap text-[11px] text-[#8E8E96] dark:text-[#71717A] sm:inline">
                      Touchez un segment
                    </span>
                  )}
                </div>

                <div className="flex flex-col items-center gap-5 md:flex-row md:items-center lg:flex-col xl:flex-row xl:items-center xl:gap-6">
                  <CategoryDonutChart
                    segments={donutSegments}
                    total={donutTotal}
                    currency={currency}
                    activeId={activeCategoryId}
                    hoveredId={hoveredCategoryId}
                    onHover={setHoveredCategoryId}
                    onSelect={setActiveCategoryId}
                    centerLabel={effectiveDonutScope === 'month' ? MONTH_SHORT_FR[selectedMonth] : 'Total'}
                    emptyText={`Aucune dépense en ${MONTH_NAMES_FR[selectedMonth]}`}
                  />

                  <div className="w-full min-w-0 flex-1 space-y-1">
                    {donutSegments.length === 0 ? (
                      <div className="rounded-md bg-[#F6F6F9] px-4 py-6 text-center text-[12px] text-[#6E6E77] dark:bg-[#1C1C22] dark:text-[#A1A1AA]">
                        Aucune dépense enregistrée sur ce mois.
                      </div>
                    ) : (
                      donutSegments.map((item) => {
                        const isSelected = activeCategoryId === item.id;
                        const isHovered = hoveredCategoryId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onMouseEnter={() => setHoveredCategoryId(item.id)}
                            onMouseLeave={() => setHoveredCategoryId(null)}
                            onClick={() => setActiveCategoryId(isSelected ? null : item.id)}
                            className={`block w-full rounded-md px-3 py-2 text-left transition-colors ${
                              isSelected || isHovered
                                ? 'bg-[#F2F2F5] dark:bg-[#22222A]'
                                : 'hover:bg-[#F7F7F9] dark:hover:bg-[#1C1C22]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#F2F2F5] dark:bg-[#24242C]"
                                  style={{ color: item.color }}
                                >
                                  <CategoryIcon
                                    category={item.id}
                                    customCategories={customCategories}
                                    className="h-3.5 w-3.5"
                                    strokeWidth={2.1}
                                  />
                                </span>
                                <span className="truncate whitespace-nowrap text-[12px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                                  <span className="sm:hidden">{item.label}</span>
                                  <span className="hidden sm:inline">{item.fullLabel}</span>
                                </span>
                              </div>
                              <div className="flex shrink-0 items-baseline gap-2">
                                <span className="whitespace-nowrap font-mono text-[12px] font-semibold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                                  {formatCurrency(item.value, currency)}
                                </span>
                                <span className="w-10 shrink-0 text-right font-mono text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                                  {item.percent.toFixed(0)}%
                                </span>
                              </div>
                            </div>
                            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#EFEFF2] dark:bg-[#26262E]">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${Math.max(item.percent, 3)}%`,
                                  backgroundColor: item.color,
                                }}
                              />
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* Quarterly Breakdown (Annual View) */}
          {period === DashboardPeriod.Annee && currentExpenses.length > 0 && (
            <section className="nb-card-enter nb-stagger-5 rounded-lg bg-white p-5 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-6">
              <h2 className="mb-4 whitespace-nowrap text-[14px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Trimestres {selectedYear}
              </h2>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {quarterBreakdown.map((q) => {
                  const share = totalAmount > 0 ? (q.total / totalAmount) * 100 : 0;
                  return (
                    <button
                      key={q.index}
                      type="button"
                      onClick={() => {
                        setSelectedQuarter(q.index);
                        setPeriod(DashboardPeriod.Trimestre);
                      }}
                      className="nb-card-3d flex min-w-0 flex-col items-start rounded-md bg-[#F4F4F7] p-4 text-left transition-colors hover:bg-[#ECECF1] dark:bg-[#1E1E24] dark:hover:bg-[#25252D]"
                    >
                      <div className="flex w-full items-center justify-between gap-1 whitespace-nowrap text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        <span className="font-bold text-[#111113] dark:text-[#F4F4F5]">
                          {q.label}
                        </span>
                        <span className="truncate">{q.range}</span>
                      </div>
                      <div className="mt-3 truncate whitespace-nowrap font-mono text-[15px] font-bold tracking-tight text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[16px]">
                        {formatCurrency(q.total, currency)}
                      </div>
                      <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[#E1E1E7] dark:bg-[#2D2D36]">
                        <div
                          className="h-full rounded-full bg-[#111113] transition-all duration-300 dark:bg-[#34D399]"
                          style={{ width: `${share > 0 ? Math.max(share, 4) : 0}%` }}
                        />
                      </div>
                      <div className="mt-1.5 whitespace-nowrap text-[10.5px] font-medium text-[#7A7A84] tabular-nums dark:text-[#8E8E96]">
                        {q.count} {q.count > 1 ? 'entrées' : 'entrée'} · {share.toFixed(0)}%
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Recent Operations */}
          <section className="nb-card-enter nb-stagger-6 overflow-hidden rounded-lg bg-white shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none">
            <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4 sm:px-5 sm:pt-5">
              <div className="flex min-w-0 items-baseline gap-2">
                <h2 className="truncate whitespace-nowrap text-[14px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                  Dernières opérations
                </h2>
                <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                  {recentEntries.length}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-[#F2F2F5] px-3 py-1.5 text-[11px] font-medium text-[#3F3F46] transition-colors hover:bg-[#E7E7EC] hover:text-[#111113] dark:bg-[#222228] dark:text-[#D4D4D8] dark:hover:bg-[#2B2B33] dark:hover:text-[#F4F4F5]"
              >
                <span>Tout voir</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>

            <div className="pb-2">
              {recentEntries.map((expense) => (
                <ExpenseRow
                  key={expense.id}
                  expense={expense}
                  currency={currency}
                  customCategories={customCategories}
                  wallets={wallets}
                  projects={projects}
                  showDateLabel={formatDateCompact(expense.date)}
                  onEdit={onEditExpense}
                />
              ))}
            </div>
          </section>
        </>
      )}

      {/* Discreet, dismissible referral card */}
      {onOpenShare && !shareBannerDismissed && (
        <section className="no-print nb-bg-accent-soft nb-card-enter nb-stagger-6 flex flex-col gap-3 rounded-lg p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Recommander N Budget
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[#52525B] dark:text-[#A1A1AA]">
              Suivez vos comptes, vos projets et vos agences au même endroit. Partagez l’application avec vos proches.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenShare}
              className="nb-btn-accent inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-[11.5px] font-semibold transition-colors"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} />
              <span>Partager</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShareBannerDismissed(true);
                try {
                  window.localStorage.setItem('nbudget_share_banner_dismissed_v1', '1');
                } catch {
                  // ignore storage errors
                }
              }}
              aria-label="Masquer cette invitation"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#6E6E77] transition-colors hover:bg-black/5 hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-white/10 dark:hover:text-[#F4F4F5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
