import { PointerEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  FileText,
  Fingerprint,
  FolderKanban,
  History,
  Layers,
  Lock,
  Mic,
  Package,
  PiggyBank,
  Repeat,
  ScanBarcode,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { APP_VERSION } from '../../shared/version';
import { StockItem, computeStockSummary, fetchStockData } from '../services/stockClient';
import {
  BudgetProject,
  BudgetSettings,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  Expense,
  ReminderTask,
  SavedInvoiceRecord,
  SavingsGoalSettings,
  WalletAccount,
  getCategoryMeta,
  isIncomeEntry,
  resolveExpenseWalletId,
} from '../types/expense';
import { computeBudgetStatus, computeWalletBalances } from '../utils/finance';
import {
  MONTH_NAMES_FR,
  formatCurrency,
  formatTimeDisplay,
  getDaysInMonth,
  parseDateKey,
} from '../utils/format';
import { NBudgetLogo } from './NBudgetLogo';

interface OnboardingStageProps {
  onComplete: () => void;
  expenses?: Expense[];
  wallets?: WalletAccount[];
  budgets?: BudgetSettings;
  savingsGoal?: SavingsGoalSettings;
  reminders?: ReminderTask[];
  invoices?: SavedInvoiceRecord[];
  projects?: BudgetProject[];
  customCategories?: CustomCategory[];
  currency?: CurrencyCode;
}

interface SlideDefinition {
  id: string;
  kicker: string;
  title: string;
  description: string;
  highlights: string[];
  visual: (activeKey: number) => ReactNode;
}

const SLIDE_COUNT = 11;

function readCachedStockItems(): StockItem[] {
  try {
    const raw = window.localStorage.getItem('nbudget_stock_items_cache_v1');
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StockItem[]) : [];
  } catch {
    return [];
  }
}

export function OnboardingStage({
  onComplete,
  expenses = [],
  wallets = DEFAULT_WALLETS,
  budgets = { byCategory: {}, updatedAt: 0 },
  savingsGoal = { updatedAt: 0 },
  reminders = [],
  invoices = [],
  projects = [],
  customCategories = [],
  currency = 'EUR',
}: OnboardingStageProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [visitTick, setVisitTick] = useState(0);
  const [stockItems, setStockItems] = useState<StockItem[]>(() => readCachedStockItems());
  const pointerStartX = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchStockData()
      .then((res) => {
        if (!cancelled && Array.isArray(res.items)) {
          setStockItems(res.items);
        }
      })
      .catch(() => {
        // Ignore offline/cache-only errors during presentation
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Compute live, real-time figures strictly from the user's local database (zero mock/simulation)
  const live = useMemo(() => {
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth();
    const daysInMonth = getDaysInMonth(curY, curM);

    const monthEntries = expenses.filter((e) => {
      const d = parseDateKey(e.date);
      return d.getFullYear() === curY && d.getMonth() === curM;
    });

    let monthExpenses = 0;
    let monthIncomes = 0;
    const byDay = new Map<number, number>();
    const byCat = new Map<string, number>();

    for (const e of monthEntries) {
      if (isIncomeEntry(e)) {
        monthIncomes += e.amount;
      } else {
        monthExpenses += e.amount;
        const day = parseDateKey(e.date).getDate();
        byDay.set(day, (byDay.get(day) || 0) + e.amount);
        byCat.set(e.category, (byCat.get(e.category) || 0) + e.amount);
      }
    }

    const budgetStatus = computeBudgetStatus(monthEntries, budgets, customCategories);
    const hasGlobal = Boolean(budgetStatus.globalLimit && budgetStatus.globalLimit > 0);
    const remaining = hasGlobal
      ? (budgetStatus.globalLimit as number) - monthExpenses
      : monthIncomes > 0
        ? monthIncomes - monthExpenses
        : null;
    const progressPct = hasGlobal
      ? Math.min(100, Math.round((monthExpenses / (budgetStatus.globalLimit as number)) * 100))
      : monthIncomes > 0
        ? Math.min(100, Math.round((monthExpenses / monthIncomes) * 100))
        : 0;

    let peakDay = 0;
    let peakVal = 0;
    byDay.forEach((v, d) => {
      if (v > peakVal) {
        peakVal = v;
        peakDay = d;
      }
    });

    // Build dynamic SVG path from real daily totals
    const maxCurve = Math.max(peakVal, 1);
    const curvePoints: { x: number; y: number }[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const v = byDay.get(day) || 0;
      const x = 4 + ((day - 1) / Math.max(daysInMonth - 1, 1)) * 272;
      const y = peakVal > 0 ? 64 - (v / maxCurve) * 52 : 62;
      curvePoints.push({ x, y });
    }
    const linePath = curvePoints
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L 276 72 L 4 72 Z`;
    const peakPoint = peakDay > 0 ? curvePoints[peakDay - 1] : null;

    const latestEntries = [...expenses]
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        const tc = (b.time || '').localeCompare(a.time || '');
        if (tc !== 0) return tc;
        return b.createdAt - a.createdAt;
      })
      .slice(0, 2);

    const walletSummaries = computeWalletBalances(wallets, expenses);

    // Savings goal progress
    const targetWalletId =
      savingsGoal.targetWalletId &&
      savingsGoal.targetWalletId !== 'all' &&
      wallets.some((w) => w.id === savingsGoal.targetWalletId)
        ? savingsGoal.targetWalletId
        : undefined;
    const scopedEntries = targetWalletId
      ? monthEntries.filter((e) => resolveExpenseWalletId(e, wallets) === targetWalletId)
      : monthEntries;
    let scopedInc = 0;
    let scopedExp = 0;
    for (const e of scopedEntries) {
      if (isIncomeEntry(e)) scopedInc += e.amount;
      else scopedExp += e.amount;
    }
    const goalTarget =
      typeof savingsGoal.monthlyTarget === 'number' && savingsGoal.monthlyTarget > 0
        ? savingsGoal.monthlyTarget
        : 0;
    const goalNet = scopedInc - scopedExp;
    const goalPct = goalTarget > 0 ? Math.max(0, Math.min(100, Math.round((goalNet / goalTarget) * 100))) : 0;

    // Top 2 real categories for the report slide
    const topCategories = Array.from(byCat.entries())
      .map(([id, value]) => ({
        id,
        label: getCategoryMeta(id, customCategories).label,
        value,
        share: monthExpenses > 0 ? Math.round((value / monthExpenses) * 100) : 0,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 2);

    const activeReminders = reminders.filter((r) => r.enabled).slice(0, 2);
    const latestInvoice = invoices[0] || null;

    // Projects & jalons live summary
    const activeProjects = projects.filter((p) => p.status === 'actif');
    const featuredProject = activeProjects[0] || projects[0] || null;
    const featuredProjectSpent = featuredProject
      ? expenses
          .filter((e) => e.projectId === featuredProject.id && !isIncomeEntry(e))
          .reduce((sum, e) => sum + e.amount, 0)
      : 0;
    const featuredProjectPct =
      featuredProject && featuredProject.budgetLimit > 0
        ? Math.min(100, Math.round((featuredProjectSpent / featuredProject.budgetLimit) * 100))
        : 0;
    const featuredTasksTotal = featuredProject ? featuredProject.tasks.length : 0;
    const featuredTasksDone = featuredProject
      ? featuredProject.tasks.filter((t) => t.done).length
      : 0;

    const stockSummary = computeStockSummary(stockItems);
    const featuredStockItem = stockItems[0] || null;
    const stockAlertTotal = stockSummary.lowStockCount + stockSummary.outOfStockCount;

    return {
      year: curY,
      monthLabel: MONTH_NAMES_FR[curM],
      monthExpenses,
      monthIncomes,
      remaining,
      hasGlobal,
      progressPct,
      peakDay,
      peakVal,
      linePath,
      areaPath,
      peakPoint,
      latestEntries,
      walletSummaries,
      goalTarget,
      goalNet,
      goalPct,
      topCategories,
      activeReminders,
      latestInvoice,
      activeProjectsCount: activeProjects.length,
      featuredProject,
      featuredProjectSpent,
      featuredProjectPct,
      featuredTasksTotal,
      featuredTasksDone,
      stockSummary,
      featuredStockItem,
      stockAlertTotal,
    };
  }, [expenses, wallets, budgets, savingsGoal, reminders, invoices, projects, customCategories, stockItems]);

  const finishStage = useCallback(() => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => {
      onComplete();
    }, 280);
  }, [exiting, onComplete]);

  const goToSlide = useCallback((nextIdx: number) => {
    const clamped = Math.max(0, Math.min(SLIDE_COUNT - 1, nextIdx));
    setActiveIndex(clamped);
    setVisitTick((t) => t + 1);
  }, []);

  const handleNext = useCallback(() => {
    if (activeIndex >= SLIDE_COUNT - 1) {
      finishStage();
    } else {
      goToSlide(activeIndex + 1);
    }
  }, [activeIndex, finishStage, goToSlide]);

  const handlePrev = useCallback(() => {
    if (activeIndex > 0) {
      goToSlide(activeIndex - 1);
    }
  }, [activeIndex, goToSlide]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishStage();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNext, handlePrev, finishStage]);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    pointerStartX.current = e.clientX;
    setIsDragging(true);
    setDragOffset(0);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDragging || pointerStartX.current === null) return;
    const dx = e.clientX - pointerStartX.current;
    const atStart = activeIndex === 0 && dx > 0;
    const atEnd = activeIndex === SLIDE_COUNT - 1 && dx < 0;
    setDragOffset(atStart || atEnd ? dx * 0.28 : dx);
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    const threshold = 58;
    if (dragOffset < -threshold && activeIndex < SLIDE_COUNT - 1) {
      goToSlide(activeIndex + 1);
    } else if (dragOffset > threshold && activeIndex > 0) {
      goToSlide(activeIndex - 1);
    }
    pointerStartX.current = null;
    setIsDragging(false);
    setDragOffset(0);
  };

  const slides: SlideDefinition[] = [
    {
      id: 'welcome',
      kicker: 'Bienvenue sur N Budget',
      title: 'Votre argent, vos projets et votre stock au même endroit.',
      description:
        'Suivez vos dépenses de tous les jours, vos comptes, votre stock avec photos et TVA, vos dossiers partagés sur Google Drive et vos réglages.',
      highlights: ['Budget & Finances', 'Stock & Factures', 'Agences Drive', 'Protection active'],
      visual: (tick) => (
        <div
          key={`welcome-${tick}`}
          className="relative flex h-64 w-full flex-col items-center justify-center sm:h-80"
        >
          <div
            className="nb-slide-wave pointer-events-none absolute h-32 w-32 rounded-xl border border-[var(--nb-accent)]/35"
            aria-hidden="true"
          />
          <div
            className="nb-slide-wave-delay pointer-events-none absolute h-32 w-32 rounded-xl border border-[#111113]/15 dark:border-white/15"
            aria-hidden="true"
          />

          <div className="nb-slide-float relative flex flex-col items-center">
            <NBudgetLogo
              size={92}
              animated
              className="cb-anim-mark rounded-lg shadow-[0_24px_48px_-16px_rgba(17,17,19,0.42)] dark:shadow-[0_24px_56px_-16px_rgba(0,0,0,0.7)]"
            />
            <div className="nb-slide-copy-2 mt-5 text-[18px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5]">
              <span>N</span>
              <span className="ml-1.5 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">Budget</span>
            </div>
            <div className="nb-slide-copy-3 mt-1.5 text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Vos finances, votre stock &amp; vos équipes · v{APP_VERSION}
            </div>
          </div>

          <div className="nb-text-accent nb-slide-row-1 pointer-events-none absolute left-3 top-4 hidden h-10 w-10 items-center justify-center rounded-md border border-black/[0.06] bg-white shadow-[0_8px_20px_-8px_rgba(17,17,19,0.12)] dark:border-white/[0.08] dark:bg-[#18181D] sm:flex">
            <BarChart3 className="h-4 w-4" strokeWidth={2} />
          </div>
          <div className="nb-slide-row-2 pointer-events-none absolute right-4 top-5 hidden h-10 w-10 items-center justify-center rounded-md border border-black/[0.06] bg-white text-[#2563EB] shadow-[0_8px_20px_-8px_rgba(17,17,19,0.12)] dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#60A5FA] sm:flex">
            <Wallet className="h-4 w-4" strokeWidth={2} />
          </div>
          <div className="nb-slide-row-2 pointer-events-none absolute left-0 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md border border-black/[0.06] bg-white text-[#7C3AED] shadow-[0_8px_20px_-8px_rgba(17,17,19,0.12)] dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#A78BFA] sm:flex">
            <Package className="h-4 w-4" strokeWidth={2} />
          </div>
          <div className="nb-slide-row-3 pointer-events-none absolute right-0 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md border border-black/[0.06] bg-white text-[#059669] shadow-[0_8px_20px_-8px_rgba(17,17,19,0.12)] dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#34D399] sm:flex">
            <Building2 className="h-4 w-4" strokeWidth={2} />
          </div>
          <div className="nb-slide-row-2 pointer-events-none absolute bottom-5 left-7 hidden h-10 w-10 items-center justify-center rounded-md border border-black/[0.06] bg-white text-[#D97706] shadow-[0_8px_20px_-8px_rgba(17,17,19,0.12)] dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#FBBF24] sm:flex">
            <Bell className="h-4 w-4" strokeWidth={2} />
          </div>
          <div className="nb-slide-row-3 pointer-events-none absolute bottom-4 right-7 hidden h-10 w-10 items-center justify-center rounded-md border border-black/[0.06] bg-white text-[#111113] shadow-[0_8px_20px_-8px_rgba(17,17,19,0.12)] dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#F4F4F5] sm:flex">
            <SlidersHorizontal className="h-4 w-4" strokeWidth={2} />
          </div>
        </div>
      ),
    },
    {
      id: 'dashboard',
      kicker: '01 · Tableau de bord',
      title: 'Voyez ce qu’il vous reste à dépenser.',
      description:
        'Consultez le solde du mois, comparez par trimestre ou par année et repérez les jours où vous dépensez le plus.',
      highlights: ['Reste à dépenser', 'Pics quotidiens', 'Plafonds & alertes'],
      visual: (tick) => (
        <div key={`dashboard-${tick}`} className="mx-auto w-full max-w-[360px] space-y-3">
          <div className="nb-slide-stage-card rounded-lg bg-[linear-gradient(145deg,#1C1C21_0%,#101013_100%)] p-5 text-white shadow-[0_20px_44px_-18px_rgba(17,17,19,0.48)]">
            <div className="flex items-center justify-between text-[10.5px] font-medium text-white/55">
              <span>{live.remaining !== null ? 'Reste à dépenser ce mois' : `Dépenses · ${live.monthLabel}`}</span>
              <span>Mois · Trim. · Année</span>
            </div>
            <div className="nb-text-accent-bright mt-2 font-mono text-[22px] font-bold tracking-[-0.04em] tabular-nums sm:text-[25px]">
              {live.remaining !== null
                ? formatCurrency(live.remaining, currency)
                : formatCurrency(live.monthExpenses, currency)}
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="nb-fill-accent-bright nb-slide-bar-fill h-full rounded-full"
                style={{ width: `${Math.max(live.progressPct, live.monthExpenses > 0 ? 6 : 0)}%` }}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-white/65 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <ArrowUpRight className="h-3 w-3 text-white/45" />
                Dép. {formatCurrency(live.monthExpenses, currency, true)}
              </span>
              <span className="nb-text-accent-bright inline-flex items-center gap-1">
                <ArrowDownLeft className="h-3 w-3" />
                Rev. +{formatCurrency(live.monthIncomes, currency, true)}
              </span>
            </div>
          </div>

          <div className="nb-slide-row-2 rounded-lg bg-white p-4 shadow-[0_12px_30px_-14px_rgba(17,17,19,0.12)] dark:bg-[#17171C] dark:shadow-none">
            <div className="mb-2 flex items-center justify-between text-[10.5px]">
              <span className="font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Pics de consommation
              </span>
              <span className="font-mono font-semibold text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                {live.peakDay > 0 ? `Jour ${live.peakDay}` : live.monthLabel}
              </span>
            </div>
            <svg viewBox="0 0 280 76" className="h-16 w-full overflow-visible" aria-hidden="true">
              <path d={live.areaPath} fill="var(--nb-accent)" fillOpacity="0.14" />
              <path
                d={live.linePath}
                fill="none"
                className="nb-slide-draw stroke-[#111113] dark:stroke-[#F4F4F5]"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {live.peakPoint && (
                <>
                  <circle
                    cx={live.peakPoint.x}
                    cy={live.peakPoint.y}
                    r="8"
                    fill="#E11D48"
                    fillOpacity="0.2"
                    className="nb-slide-wave"
                  />
                  <circle
                    cx={live.peakPoint.x}
                    cy={live.peakPoint.y}
                    r="4"
                    fill="#E11D48"
                    className="stroke-white dark:stroke-[#17171C]"
                    strokeWidth="1.6"
                  />
                </>
              )}
            </svg>
          </div>
        </div>
      ),
    },
    {
      id: 'daily',
      kicker: '02 · Jour, Voix & Récurrences',
      title: 'Notez chaque dépense sans perdre de temps.',
      description:
        'Ajoutez vos dépenses et revenus au clavier ou à la voix, classez-les dans vos catégories et programmez vos paiements réguliers.',
      highlights: ['Dépenses & revenus', 'Dictée vocale', 'Paiements réguliers'],
      visual: (tick) => (
        <div key={`daily-${tick}`} className="mx-auto w-full max-w-[360px] space-y-2.5">
          {live.latestEntries.length > 0 ? (
            live.latestEntries.map((entry, idx) => {
              const income = isIncomeEntry(entry);
              const meta = getCategoryMeta(entry.category, customCategories);
              return (
                <div
                  key={entry.id}
                  className={`${idx === 0 ? 'nb-slide-row-1' : 'nb-slide-row-2'} flex items-center justify-between gap-3 rounded-lg bg-white p-4 shadow-[0_10px_28px_-14px_rgba(17,17,19,0.1)] dark:bg-[#17171C] dark:shadow-none`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md ${
                        income
                          ? 'nb-bg-accent-soft nb-text-accent'
                          : 'bg-[#F2F2F5] text-[#111113] dark:bg-[#22222A] dark:text-[#F4F4F5]'
                      }`}
                    >
                      {income ? (
                        <ArrowDownLeft className="h-4 w-4" strokeWidth={2.2} />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" strokeWidth={2.2} />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                        {entry.label}
                      </div>
                      <div className="truncate text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        {meta.shortLabel} · {entry.date}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-[12.5px] font-bold tabular-nums ${
                      income ? 'nb-text-accent' : 'text-[#111113] dark:text-[#F4F4F5]'
                    }`}
                  >
                    {income ? '+' : '−'}
                    {formatCurrency(entry.amount, currency, true)}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="nb-slide-row-1 rounded-lg bg-white p-5 text-center shadow-[0_10px_28px_-14px_rgba(17,17,19,0.1)] dark:bg-[#17171C] dark:shadow-none">
              <div className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Prêt pour votre première opération
              </div>
              <p className="mt-1 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Dès que vous ajoutez une dépense ou un revenu, il apparaît ici en temps réel.
              </p>
            </div>
          )}

          <div className="nb-slide-row-3 flex items-center justify-between rounded-lg bg-[#111113] p-4 text-white dark:bg-[#202028]">
            <div className="flex items-center gap-3">
              <span className="nb-text-accent-bright flex h-9 w-9 items-center justify-center rounded-md bg-white/10">
                <Mic className="h-4 w-4" strokeWidth={2} />
              </span>
              <div>
                <div className="text-[12px] font-semibold">Saisie vocale &amp; récurrences</div>
                <div className="text-[10.5px] text-white/60">
                  Dictez une dépense ou automatisez vos échéances
                </div>
              </div>
            </div>
            <Repeat className="nb-slide-spin-slow nb-text-accent-bright h-4 w-4 shrink-0" strokeWidth={2} />
          </div>
        </div>
      ),
    },
    {
      id: 'wallets',
      kicker: '03 · Finances & Épargne',
      title: 'Consolidez vos comptes, plafonds et épargne.',
      description:
        'Accédez à l’espace Finances pour suivre vos soldes Cash, Banque et Mobile Money, piloter vos budgets par catégorie et atteindre votre objectif d’épargne.',
      highlights: ['Espace Finances dédié', 'Cash · Banque · Mobile', 'Plafonds & épargne'],
      visual: (tick) => (
        <div key={`wallets-${tick}`} className="mx-auto w-full max-w-[360px] space-y-3">
          <div className="grid grid-cols-3 gap-2.5">
            {live.walletSummaries.slice(0, 3).map(({ wallet, balance }, idx) => {
              const Icon =
                wallet.kind === 'cash'
                  ? Banknote
                  : wallet.kind === 'bank'
                    ? CreditCard
                    : wallet.kind === 'mobile_money'
                      ? Smartphone
                      : Wallet;
              return (
                <div
                  key={wallet.id}
                  className={`${idx === 0 ? 'nb-slide-row-1' : idx === 1 ? 'nb-slide-row-2' : 'nb-slide-row-3'} min-w-0 rounded-lg bg-white p-3.5 shadow-[0_10px_24px_-12px_rgba(17,17,19,0.1)] dark:bg-[#17171C] dark:shadow-none`}
                >
                  <Icon className="h-4 w-4" strokeWidth={2} style={{ color: wallet.color }} />
                  <div className="mt-2.5 truncate text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    {wallet.shortName}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[12px] font-bold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                    {formatCurrency(balance, currency, true)}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="nb-slide-stage-card rounded-lg bg-white p-5 shadow-[0_14px_34px_-14px_rgba(17,17,19,0.12)] dark:bg-[#17171C] dark:shadow-none">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="nb-bg-accent-soft nb-text-accent flex h-9 w-9 items-center justify-center rounded-md">
                  <PiggyBank className="h-4 w-4" strokeWidth={2} />
                </span>
                <div>
                  <div className="text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                    Objectif d’épargne
                  </div>
                  <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                    {live.monthLabel} · {live.goalTarget > 0 ? 'Actif' : 'À configurer'}
                  </div>
                </div>
              </div>
              <span className="nb-text-accent font-mono text-[12px] font-bold tabular-nums">
                {live.goalTarget > 0 ? `${live.goalPct}%` : '—'}
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="font-mono text-[18px] font-bold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                {live.goalTarget > 0
                  ? `${live.goalNet >= 0 ? '+' : ''}${formatCurrency(live.goalNet, currency, true)}`
                  : formatCurrency(0, currency)}
              </span>
              {live.goalTarget > 0 && (
                <span className="font-mono text-[11px] text-[#8E8E96] tabular-nums">
                  / {formatCurrency(live.goalTarget, currency, true)}
                </span>
              )}
            </div>

            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EFEFF3] dark:bg-[#24242D]">
              <div
                className="nb-fill-accent nb-slide-bar-fill-delay h-full rounded-full"
                style={{ width: `${live.goalTarget > 0 ? Math.max(live.goalPct, 4) : 0}%` }}
              />
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'projects',
      kicker: '04 · Projets & Étapes',
      title: 'Suivez le budget de chaque projet.',
      description:
        'Prévoyez une enveloppe pour vos travaux, achats ou lancements, cochez vos étapes et rattachez chaque dépense au bon projet.',
      highlights: ['Enveloppe dédiée', 'Étapes & coûts', 'Suivi direct'],
      visual: (tick) => (
        <div key={`projects-${tick}`} className="mx-auto w-full max-w-[360px] space-y-3">
          <div className="nb-slide-stage-card rounded-lg bg-white p-5 shadow-[0_16px_36px_-16px_rgba(17,17,19,0.14)] dark:bg-[#17171C] dark:shadow-none">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-white"
                  style={{ backgroundColor: live.featuredProject?.color || 'var(--nb-accent)' }}
                >
                  <FolderKanban className="h-4 w-4" strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                    {live.featuredProject ? live.featuredProject.name : 'Projet budgétaire'}
                  </div>
                  <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                    {live.featuredProject
                      ? `${live.activeProjectsCount} projet${live.activeProjectsCount > 1 ? 's' : ''} actif${live.activeProjectsCount > 1 ? 's' : ''}`
                      : 'Enveloppe & jalons d’étapes'}
                  </div>
                </div>
              </div>
              <span className="nb-text-accent shrink-0 font-mono text-[12px] font-bold tabular-nums">
                {live.featuredProject ? `${live.featuredProjectPct}%` : 'Actif'}
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="font-mono text-[17px] font-bold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                {live.featuredProject
                  ? formatCurrency(live.featuredProjectSpent, currency, true)
                  : formatCurrency(0, currency)}
              </span>
              {live.featuredProject && live.featuredProject.budgetLimit > 0 && (
                <span className="font-mono text-[11px] text-[#8E8E96] tabular-nums">
                  / {formatCurrency(live.featuredProject.budgetLimit, currency, true)}
                </span>
              )}
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EFEFF3] dark:bg-[#24242D]">
              <div
                className="nb-fill-accent nb-slide-bar-fill h-full rounded-full"
                style={{
                  width: `${live.featuredProject ? Math.max(live.featuredProjectPct, 6) : 38}%`,
                }}
              />
            </div>
          </div>

          <div className="nb-slide-row-2 rounded-lg bg-[#111113] p-4 text-white dark:bg-[#202028]">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold">Jalons du projet</span>
              <span className="nb-text-accent-bright font-mono font-semibold tabular-nums">
                {live.featuredTasksTotal > 0
                  ? `${live.featuredTasksDone}/${live.featuredTasksTotal}`
                  : 'Étapes & coûts'}
              </span>
            </div>
            <div className="mt-2.5 space-y-1.5 text-[11px] text-white/75">
              {live.featuredProject && live.featuredProject.tasks.length > 0 ? (
                live.featuredProject.tasks.slice(0, 2).map((task) => (
                  <div key={task.id} className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 truncate">
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${task.done ? 'nb-text-accent-bright' : 'text-white/35'}`}
                      />
                      <span className={task.done ? 'truncate line-through opacity-70' : 'truncate'}>
                        {task.title}
                      </span>
                    </span>
                    {typeof task.estimatedCost === 'number' && task.estimatedCost > 0 && (
                      <span className="shrink-0 font-mono text-[10.5px] text-white/60 tabular-nums">
                        {formatCurrency(task.estimatedCost, currency, true)}
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <div className="flex items-center gap-2 text-white/70">
                  <CheckCircle2 className="nb-text-accent-bright h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Ajoutez vos étapes et liez chaque dépense</span>
                </div>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'agencies',
      kicker: '05 · Agences & Équipes',
      title: 'Partagez un budget d’équipe sur Google Drive.',
      description:
        'Ouvrez un dossier d’agence sur Google Drive, gérez une caisse commune et invitez vos collègues par e-mail sans mélanger vos comptes personnels.',
      highlights: ['Google Drive dédié', 'Projets & caisse', 'Séparé du perso'],
      visual: (tick) => (
        <div key={`agencies-${tick}`} className="mx-auto w-full max-w-[360px] space-y-3">
          <div className="nb-slide-stage-card rounded-lg bg-[linear-gradient(145deg,#1C1C21_0%,#101013_100%)] p-5 text-white shadow-[0_20px_44px_-18px_rgba(17,17,19,0.48)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="nb-text-accent-bright flex h-9 w-9 items-center justify-center rounded-md bg-white/10">
                  <Building2 className="h-4 w-4" strokeWidth={2} />
                </span>
                <div>
                  <div className="text-[12.5px] font-semibold">Espace Agence · Drive</div>
                  <div className="text-[10.5px] text-white/55">Caisse commune &amp; projets</div>
                </div>
              </div>
              <span className="nb-text-accent-bright font-mono text-[10.5px] font-semibold">
                Isolé
              </span>
            </div>

            <div className="mt-4 flex items-center justify-between text-[11px] text-white/75">
              <span>Budget alloué &amp; mouvements</span>
              <span className="font-mono font-semibold text-white">Sync. manuelle</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="nb-fill-accent-bright nb-slide-bar-fill h-full w-[68%] rounded-full" />
            </div>
          </div>

          <div className="nb-slide-row-2 flex items-center justify-between gap-3 rounded-lg bg-white p-4 shadow-[0_10px_28px_-14px_rgba(17,17,19,0.1)] dark:bg-[#17171C] dark:shadow-none">
            <div className="flex min-w-0 items-center gap-3">
              <span className="nb-bg-accent-soft nb-text-accent flex h-9 w-9 shrink-0 items-center justify-center rounded-md">
                <Users className="h-4 w-4" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  Accès par e-mail Google Drive
                </div>
                <div className="truncate text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  Budgets perso strictement séparés
                </div>
              </div>
            </div>
            <Check className="nb-text-accent h-4 w-4 shrink-0" strokeWidth={2.4} />
          </div>
        </div>
      ),
    },
    {
      id: 'stock',
      kicker: '06 · Stock, TVA & Factures',
      title: 'Articles avec photos, impôts et alertes en direct.',
      description:
        'Enregistrez vos articles avec image produit et taux de TVA, scannez les codes-barres à la caméra, suivez les seuils avec alertes animées et facturez clients ou fournisseurs.',
      highlights: ['Photos & impôts (TVA %)', 'Scan code-barres', 'Alertes stock faible', 'Facturation A4'],
      visual: (tick) => (
        <div key={`stock-${tick}`} className="mx-auto w-full max-w-[360px] space-y-3">
          <div className="nb-slide-stage-card rounded-lg border border-white/10 bg-[linear-gradient(145deg,#1C1C21_0%,#101013_100%)] p-5 text-white shadow-[0_20px_44px_-18px_rgba(17,17,19,0.48)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="nb-text-accent-bright flex h-9 w-9 items-center justify-center rounded-md bg-white/10">
                  <Package className="h-4 w-4" strokeWidth={2} />
                </span>
                <div>
                  <div className="text-[12.5px] font-semibold">Votre stock &amp; TVA</div>
                  <div className="text-[10.5px] text-white/55 tabular-nums">
                    {live.stockSummary.totalItems > 0
                      ? `${live.stockSummary.totalItems} article${live.stockSummary.totalItems > 1 ? 's' : ''} · ${live.stockSummary.totalUnits} unités`
                      : 'Catalogue · Clients · Fournisseurs'}
                  </div>
                </div>
              </div>
              <span className="nb-stock-alert-badge inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 tabular-nums">
                <AlertTriangle className="nb-stock-alert-icon h-3 w-3 shrink-0" />
                {live.stockAlertTotal > 0 ? `${live.stockAlertTotal} alerte${live.stockAlertTotal > 1 ? 's' : ''}` : 'Alertes live'}
              </span>
            </div>

            <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-white/10 pt-3">
              <span className="text-[10.5px] text-white/60">Valeur catalogue HT</span>
              <span className="nb-text-accent-bright font-mono text-[17px] font-bold tracking-[-0.03em] tabular-nums">
                {formatCurrency(live.stockSummary.totalValue, currency, true)}
              </span>
            </div>
          </div>

          <div className="nb-slide-row-1 flex items-center justify-between gap-3 rounded-lg border border-black/[0.06] bg-white p-3.5 shadow-[0_10px_28px_-14px_rgba(17,17,19,0.1)] dark:border-white/[0.08] dark:bg-[#17171C] dark:shadow-none">
            <div className="flex min-w-0 items-center gap-3">
              {live.featuredStockItem?.imageDataUrl ? (
                <img
                  src={live.featuredStockItem.imageDataUrl}
                  alt={live.featuredStockItem.name}
                  className="h-10 w-10 shrink-0 rounded-md border border-black/[0.07] object-cover dark:border-white/[0.1]"
                />
              ) : (
                <span className="nb-bg-accent-soft nb-text-accent flex h-10 w-10 shrink-0 items-center justify-center rounded-md">
                  <ScanBarcode className="h-4 w-4" strokeWidth={2} />
                </span>
              )}
              <div className="min-w-0">
                <div className="truncate text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  {live.featuredStockItem ? live.featuredStockItem.name : 'Fiches articles avec photo & code-barres'}
                </div>
                <div className="truncate text-[10.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                  {live.featuredStockItem
                    ? `${live.featuredStockItem.sku || live.featuredStockItem.category} · TVA ${live.featuredStockItem.taxRate ?? 0}%`
                    : 'Scan caméra · Impôts % · Seuils minimaux'}
                </div>
              </div>
            </div>
            <span className="shrink-0 font-mono text-[11px] font-bold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
              {live.featuredStockItem
                ? `${live.featuredStockItem.quantity} ${live.featuredStockItem.unit}`
                : 'TVA %'}
            </span>
          </div>

          <div className="nb-slide-row-2 flex items-center justify-between gap-3 rounded-lg border border-black/[0.06] bg-white px-3.5 py-3 shadow-[0_8px_22px_-12px_rgba(17,17,19,0.08)] dark:border-white/[0.08] dark:bg-[#17171C] dark:shadow-none">
            <div className="flex min-w-0 items-center gap-2.5 text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              <FileText className="nb-text-accent h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Devis, factures A4 &amp; mouvements d’entrée/sortie</span>
            </div>
            <Check className="nb-text-accent h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
          </div>
        </div>
      ),
    },
    {
      id: 'reminders',
      kicker: '07 · Rappels & Alarmes',
      title: 'N’oubliez plus vos dépenses habituelles.',
      description:
        'Réglez des rappels pour vos repas, transports ou factures. Quand le rappel sonne, notez la dépense tout de suite.',
      highlights: ['Alarmes sonores', 'Répétition au choix', 'Ajout direct'],
      visual: (tick) => (
        <div
          key={`reminders-${tick}`}
          className="mx-auto flex w-full max-w-[350px] flex-col items-center gap-4"
        >
          <div className="relative flex h-24 w-24 items-center justify-center">
            <span
              className="nb-slide-wave absolute inset-0 rounded-full border border-[var(--nb-accent)]/35"
              aria-hidden="true"
            />
            <span
              className="nb-slide-wave-delay absolute inset-0 rounded-full border border-[var(--nb-accent)]/25"
              aria-hidden="true"
            />
            <div className="nb-text-accent-bright relative flex h-16 w-16 items-center justify-center rounded-lg bg-[#111113] shadow-[0_14px_32px_-12px_rgba(17,17,19,0.5)] dark:bg-[#1E1E26]">
              <Bell className="nb-slide-bell h-7 w-7" strokeWidth={2} />
            </div>
          </div>

          <div className="w-full space-y-2">
            {live.activeReminders.length > 0 ? (
              live.activeReminders.map((rem, idx) => (
                <div
                  key={rem.id}
                  className={`${idx === 0 ? 'nb-slide-row-1' : 'nb-slide-row-2'} flex items-center justify-between gap-3 rounded-lg border border-black/[0.06] bg-white px-4 py-3 shadow-[0_8px_22px_-12px_rgba(17,17,19,0.1)] dark:border-white/[0.08] dark:bg-[#17171C] dark:shadow-none`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="nb-text-accent shrink-0 font-mono text-[11px] font-bold tabular-nums">
                      {formatTimeDisplay(rem.time)}
                    </span>
                    <span className="truncate text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      {rem.title}
                    </span>
                  </div>
                  <Check className="nb-text-accent h-4 w-4 shrink-0" strokeWidth={2.4} />
                </div>
              ))
            ) : (
              <div className="nb-slide-row-1 rounded-lg border border-black/[0.06] bg-white px-4 py-4 text-center shadow-[0_8px_22px_-12px_rgba(17,17,19,0.1)] dark:border-white/[0.08] dark:bg-[#17171C] dark:shadow-none">
                <div className="text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  Aucune alarme prévue
                </div>
                <div className="mt-0.5 text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  Créez une alarme personnalisée depuis l’onglet Rappels.
                </div>
              </div>
            )}
          </div>
        </div>
      ),
    },
    {
      id: 'reports',
      kicker: '08 · Journal & Factures PDF',
      title: 'Retrouvez votre historique et imprimez en A4.',
      description:
        'Cherchez n’importe quelle dépense en un instant, archivez vos factures et exportez vos bilans en PDF ou tableur.',
      highlights: ['Historique filtrable', 'Numérotation suivie', 'Impression A4 PDF'],
      visual: (tick) => (
        <div key={`reports-${tick}`} className="mx-auto w-full max-w-[320px]">
          <div className="nb-slide-stage-card nb-slide-float rounded-lg border border-black/[0.06] bg-white p-5 shadow-[0_22px_48px_-18px_rgba(17,17,19,0.18)] dark:border-white/[0.08] dark:bg-[#17171C] dark:shadow-[0_22px_48px_-18px_rgba(0,0,0,0.65)]">
            <div className="flex items-start justify-between gap-2 pb-3">
              <div className="flex items-center gap-2.5">
                <NBudgetLogo size={26} />
                <div>
                  <div className="text-[11px] font-bold text-[#111113] dark:text-[#F4F4F5]">
                    {live.latestInvoice ? 'Dernière archive' : `Bilan ${live.year}`}
                  </div>
                  <div className="font-mono text-[10.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                    {live.latestInvoice ? live.latestInvoice.ref : 'Format A4 · Numérotation auto'}
                  </div>
                </div>
              </div>
              <History className="h-4 w-4 text-[#8E8E96]" />
            </div>

            <div className="space-y-2.5 border-t border-[#EFEFF3] pt-3.5 dark:border-[#24242D]">
              {live.topCategories.length > 0 ? (
                live.topCategories.map((cat, idx) => (
                  <div key={cat.id} className={idx === 0 ? 'nb-slide-row-1' : 'nb-slide-row-2'}>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="truncate text-[#6E6E77] dark:text-[#A1A1AA]">{cat.label}</span>
                      <span className="shrink-0 font-mono font-semibold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                        {formatCurrency(cat.value, currency, true)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F2F2F5] dark:bg-[#24242D]">
                      <div
                        className={`h-full rounded-full ${idx === 0 ? 'bg-[#111113] dark:bg-[#F4F4F5]' : 'nb-fill-accent'}`}
                        style={{ width: `${Math.max(cat.share, 6)}%` }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  Vos principales catégories de dépenses apparaîtront ici.
                </p>
              )}

              <div className="nb-slide-row-3 mt-3 flex items-center justify-between rounded-md bg-[#F4F4F7] px-3 py-2.5 dark:bg-[#202028]">
                <span className="text-[10.5px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                  {live.latestInvoice ? 'Total archivé' : `Total ${live.monthLabel}`}
                </span>
                <span className="font-mono text-[12.5px] font-bold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                  {formatCurrency(
                    live.latestInvoice ? live.latestInvoice.totalAmount : live.monthExpenses,
                    currency,
                    true
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'services',
      kicker: '09 · Vos espaces & réglages',
      title: 'Passez d’un espace à l’autre en un geste.',
      description:
        'Retrouvez chaque outil depuis le menu Services, ajustez seulement ce dont vous avez besoin et gardez l’application à jour.',
      highlights: ['Menu Services simple', 'Réglages ciblés', `Version ${APP_VERSION}`],
      visual: (tick) => (
        <div key={`services-${tick}`} className="mx-auto w-full max-w-[360px] space-y-3">
          <div className="nb-slide-stage-card overflow-hidden rounded-lg border border-black/[0.07] bg-white shadow-[0_14px_34px_-16px_rgba(17,17,19,0.12)] dark:border-white/[0.09] dark:bg-[#17171C] dark:shadow-none">
            <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-2.5 dark:border-white/[0.07]">
              <span className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                <Layers className="nb-text-accent h-3.5 w-3.5" />
                Vos espaces
              </span>
              <span className="font-mono text-[10px] font-semibold text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                v{APP_VERSION}
              </span>
            </div>
            <div className="grid grid-cols-2 divide-x divide-y divide-black/[0.06] dark:divide-white/[0.07]">
              {[
                { label: 'Budget', sub: 'Journal & Projets', icon: BarChart3 },
                { label: 'Finances', sub: 'Comptes & Épargne', icon: Wallet },
                { label: 'Stock', sub: 'TVA, Photos & Scan', icon: Package },
                { label: 'Agences', sub: 'Google Drive', icon: Building2 },
              ].map((svc, idx) => {
                const Icon = svc.icon;
                return (
                  <div
                    key={svc.label}
                    className={`${idx < 2 ? 'nb-slide-row-1' : 'nb-slide-row-2'} flex items-center gap-2.5 px-3.5 py-3`}
                  >
                    <span className="nb-bg-accent-soft nb-text-accent flex h-8 w-8 shrink-0 items-center justify-center rounded-md">
                      <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[11.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                        {svc.label}
                      </div>
                      <div className="truncate text-[10px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        {svc.sub}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="nb-slide-row-3 flex items-center justify-between gap-3 rounded-lg bg-[#111113] px-4 py-3.5 text-white dark:bg-[#202028]">
            <div className="flex min-w-0 items-center gap-2.5">
              <SlidersHorizontal className="nb-text-accent-bright h-4 w-4 shrink-0" strokeWidth={2} />
              <div className="min-w-0">
                <div className="truncate text-[11.5px] font-semibold">
                  Réglages adaptés &amp; mises à jour
                </div>
                <div className="truncate text-[10px] text-white/60">
                  Ce qui compte pour l’espace ouvert
                </div>
              </div>
            </div>
            <Check className="nb-text-accent-bright h-4 w-4 shrink-0" strokeWidth={2.4} />
          </div>
        </div>
      ),
    },
    {
      id: 'security',
      kicker: '10 · Sécurité & protection',
      title: 'Code PIN, empreinte et pare-feu toujours actifs.',
      description:
        'Protégez vos comptes avec un code PIN ou votre empreinte, profitez d’un pare-feu intégré et gardez N Budget sur votre téléphone.',
      highlights: ['Code PIN & empreinte', 'Pare-feu actif', 'Installable sur mobile'],
      visual: (tick) => (
        <div
          key={`security-${tick}`}
          className="mx-auto flex w-full max-w-[330px] flex-col items-center gap-5"
        >
          <div className="relative flex h-24 w-24 items-center justify-center">
            <span
              className="nb-slide-wave absolute inset-0 rounded-xl border border-[var(--nb-accent)]/35"
              aria-hidden="true"
            />
            <div className="nb-text-accent-bright nb-slide-stage-card relative flex h-20 w-20 items-center justify-center rounded-lg bg-[#111113] shadow-[0_20px_42px_-16px_rgba(17,17,19,0.5)] dark:bg-[#1E1E26]">
              <ShieldCheck className="h-9 w-9" strokeWidth={1.9} />
            </div>
          </div>

          <div className="nb-slide-row-1 flex items-center gap-3">
            {[0, 1, 2, 3].map((dot) => (
              <span
                key={dot}
                className="flex h-11 w-11 items-center justify-center rounded-md border border-black/[0.06] bg-white shadow-[0_8px_20px_-10px_rgba(17,17,19,0.12)] dark:border-white/[0.08] dark:bg-[#17171C] dark:shadow-none"
              >
                <span className="nb-fill-accent h-2.5 w-2.5 rounded-full" />
              </span>
            ))}
            <span className="nb-bg-accent-soft nb-text-accent flex h-11 w-11 items-center justify-center rounded-md border border-black/[0.06] dark:border-white/[0.08]">
              <Fingerprint className="h-5 w-5" strokeWidth={2} />
            </span>
          </div>

          <div className="nb-slide-row-2 flex items-center gap-2 text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            <Lock className="nb-text-accent h-3.5 w-3.5 shrink-0" />
            <span>Pare-feu actif · Code PIN &amp; empreinte · v{APP_VERSION}</span>
          </div>
        </div>
      ),
    },
  ];

  const currentSlide = slides[activeIndex];
  const isFirst = activeIndex === 0;
  const isLast = activeIndex === SLIDE_COUNT - 1;

  return (
    <div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      aria-label="Découverte de N Budget"
      className={`fixed inset-0 z-[110] flex flex-col overflow-hidden bg-[#F2F2F5] text-[#111113] transition-all duration-[280ms] ease-[cubic-bezier(0.16,1,0.3,1)] dark:bg-[#0B0B0E] dark:text-[#F4F4F5] ${
        exiting ? 'pointer-events-none scale-[1.02] opacity-0' : 'scale-100 opacity-100'
      }`}
    >
      {/* Animated Ambient Background Layer */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="nb-stage-grid absolute -inset-12 opacity-70" />
        <div
          className="nb-stage-orb-a absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full opacity-[0.14] blur-[90px]"
          style={{ backgroundColor: 'var(--nb-accent)' }}
        />
        <div className="nb-stage-orb-b absolute -bottom-28 -right-24 h-[460px] w-[460px] rounded-full bg-[#111113]/[0.08] blur-[95px] dark:bg-white/[0.06]" />
      </div>

      {/* Top Minimal Header with Guaranteed Additive Safe-Area Padding */}
      <header className="relative z-10 shrink-0 pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] sm:pl-[calc(2rem+env(safe-area-inset-left))] sm:pr-[calc(2rem+env(safe-area-inset-right))]">
        <div className="flex h-16 items-center justify-between">
          <div className="flex items-center gap-2.5">
            <NBudgetLogo size={28} />
            <span className="whitespace-nowrap text-[13.5px] font-bold tracking-[-0.03em]">
              <span>N</span>
              <span className="ml-1 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">Budget</span>
            </span>
          </div>

          <button
            type="button"
            onClick={finishStage}
            aria-label={isLast ? 'Fermer' : 'Passer la présentation'}
            title={isLast ? 'Fermer' : 'Passer'}
            className="inline-flex h-10 w-10 items-center justify-center whitespace-nowrap rounded-md text-[12px] font-medium text-[#6E6E77] transition-colors hover:bg-black/[0.05] hover:text-[#111113] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F4F4F5] dark:focus-visible:ring-[#F4F4F5] sm:w-auto sm:px-3"
          >
            <X className="h-4 w-4 sm:hidden" />
            <span className="hidden sm:inline">{isLast ? 'Fermer' : 'Passer'}</span>
          </button>
        </div>
      </header>

      {/* Main Draggable Horizontal Slide Viewport */}
      <main
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="relative z-10 flex flex-1 touch-pan-y select-none items-center overflow-hidden"
      >
        <div
          className={`flex h-full w-full items-center ${
            isDragging ? '' : 'transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]'
          }`}
          style={{
            transform: `translate3d(calc(-${activeIndex * 100}% + ${dragOffset}px), 0, 0)`,
          }}
        >
          {slides.map((slide, index) => {
            const isActive = index === activeIndex;
            return (
              <section
                key={slide.id}
                aria-hidden={!isActive}
                className="flex h-full w-full shrink-0 items-center justify-center overflow-y-auto py-4 pl-[calc(1.25rem+env(safe-area-inset-left))] pr-[calc(1.25rem+env(safe-area-inset-right))] sm:pl-[calc(2.5rem+env(safe-area-inset-left))] sm:pr-[calc(2.5rem+env(safe-area-inset-right))] lg:pl-[calc(3.5rem+env(safe-area-inset-left))] lg:pr-[calc(3.5rem+env(safe-area-inset-right))]"
              >
                <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
                  <div className="flex items-center justify-center lg:order-2 lg:col-span-6">
                    {isActive ? slide.visual(visitTick) : <div className="h-64 w-full sm:h-80" />}
                  </div>

                  <div className="mx-auto flex max-w-lg flex-col items-center text-center lg:order-1 lg:col-span-6 lg:mx-0 lg:items-start lg:text-left">
                    {isActive && (
                      <>
                        <div
                          key={`kicker-${slide.id}-${visitTick}`}
                          className="nb-text-accent nb-slide-copy-1 text-[11px] font-semibold tracking-[0.01em]"
                        >
                          {slide.kicker}
                        </div>

                        <h1
                          key={`title-${slide.id}-${visitTick}`}
                          className="nb-slide-copy-2 mt-2.5 text-balance text-[22px] font-bold leading-[1.12] tracking-[-0.035em] text-[#111113] dark:text-[#F4F4F5] sm:text-[28px] lg:text-[34px]"
                        >
                          {slide.title}
                        </h1>

                        <p
                          key={`desc-${slide.id}-${visitTick}`}
                          className="nb-slide-copy-3 mt-4 text-[12.5px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA] sm:text-[15.5px]"
                        >
                          {slide.description}
                        </p>

                        <div
                          key={`hl-${slide.id}-${visitTick}`}
                          className="nb-slide-copy-3 mt-5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] font-medium text-[#6E6E77] dark:text-[#8E8E96] lg:justify-start"
                        >
                          {slide.highlights.map((label, idx) => (
                            <span key={label} className="inline-flex items-center gap-2.5 whitespace-nowrap">
                              {idx > 0 && <span aria-hidden="true">·</span>}
                              <span>{label}</span>
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </main>

      {/* Bottom Navigation with Guaranteed Additive Safe-Area Padding */}
      <footer className="relative z-10 shrink-0 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] pt-3 sm:pb-[calc(1.75rem+env(safe-area-inset-bottom))] sm:pl-[calc(2rem+env(safe-area-inset-left))] sm:pr-[calc(2rem+env(safe-area-inset-right))]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div className="flex items-center gap-1" role="tablist" aria-label="Diapositives">
            {slides.map((s, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Aller à la diapositive ${idx + 1} sur ${SLIDE_COUNT}`}
                  onClick={() => goToSlide(idx)}
                  className="flex h-9 items-center px-0.5 focus-visible:outline-none"
                >
                  <span
                    className={`block h-1 rounded-full transition-all duration-300 ${
                      active
                        ? 'nb-fill-accent w-3.5'
                        : 'w-1 bg-[#111113]/20 hover:bg-[#111113]/40 dark:bg-white/20 dark:hover:bg-white/40'
                    }`}
                  />
                </button>
              );
            })}
            <span className="ml-2 hidden font-mono text-[10px] font-medium text-[#6E6E77] tabular-nums dark:text-[#8E8E96] sm:inline">
              {String(activeIndex + 1).padStart(2, '0')} / {String(SLIDE_COUNT).padStart(2, '0')}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Diapositive précédente"
                className="flex h-11 w-11 items-center justify-center rounded-md bg-white text-[#111113] shadow-[0_4px_14px_-6px_rgba(17,17,19,0.14)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#18181E] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#22222A]"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="nb-btn-accent inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-md px-5 text-[12px] font-semibold shadow-[0_10px_24px_-10px_rgba(17,17,19,0.35)] transition-all active:scale-[0.98]"
            >
              <span>{isLast ? 'Commencer' : currentSlide.id === 'welcome' ? 'Découvrir' : 'Suivant'}</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
