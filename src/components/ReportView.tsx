import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookmarkCheck,
  Calendar,
  Download,
  FileCode2,
  History,
  Printer,
  Trash2,
  User,
} from 'lucide-react';
import {
  CurrencyCode,
  CustomCategory,
  Expense,
  InvoiceDocType,
  InvoiceReportMode,
  PAYMENT_METHOD_MAP,
  SavedInvoiceRecord,
  getCategoryMeta,
  isIncomeEntry,
} from '../types/expense';
import { getNextInvoiceRef } from '../utils/finance';
import {
  MONTH_NAMES_FR,
  exportExpensesToCsv,
  formatCurrency,
  formatDateCompact,
  getDaysInMonth,
  getQuarterIndex,
  getQuarterShortRange,
  getTodayKey,
  parseDateKey,
} from '../utils/format';
import {
  ReportCategoryRow,
  ReportPaymentRow,
  buildMonthlyBreakdown,
  downloadReportHtml,
  slugifyFilename,
} from '../utils/reportExport';
import { NBudgetLogo } from './NBudgetLogo';
import { SelectField } from './SelectField';

const PROFILE_STORAGE_KEY = 'nbudget_report_profile_v1';

interface ReportProfile {
  ownerName: string;
  ownerContact: string;
  footerNote: string;
}

function loadProfile(): ReportProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { ownerName: '', ownerContact: '', footerNote: '' };
    const parsed = JSON.parse(raw) as Partial<ReportProfile>;
    return {
      ownerName: typeof parsed.ownerName === 'string' ? parsed.ownerName : '',
      ownerContact: typeof parsed.ownerContact === 'string' ? parsed.ownerContact : '',
      footerNote: typeof parsed.footerNote === 'string' ? parsed.footerNote : '',
    };
  } catch {
    return { ownerName: '', ownerContact: '', footerNote: '' };
  }
}

function makeInvoiceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `inv_${crypto.randomUUID()}`;
  }
  return `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface ReportViewProps {
  expenses: Expense[];
  currency: CurrencyCode;
  customCategories?: CustomCategory[];
  invoices?: SavedInvoiceRecord[];
  onSaveInvoice?: (record: SavedInvoiceRecord) => void;
  onDeleteInvoice?: (id: string) => void;
  onBack: () => void;
}

export function ReportView({
  expenses,
  currency,
  customCategories = [],
  invoices = [],
  onSaveInvoice,
  onDeleteInvoice,
  onBack,
}: ReportViewProps) {
  const now = useMemo(() => new Date(), []);
  const todayKey = getTodayKey();
  const currentYear = now.getFullYear();

  const [viewMode, setViewMode] = useState<'editor' | 'history'>('editor');
  const [mode, setMode] = useState<InvoiceReportMode>('annuel');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedQuarter, setSelectedQuarter] = useState<number>(getQuarterIndex(now.getMonth()));
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [startDate, setStartDate] = useState<string>(`${currentYear}-01-01`);
  const [endDate, setEndDate] = useState<string>(todayKey);
  const [includeDetails, setIncludeDetails] = useState<boolean>(true);
  const [docType, setDocType] = useState<InvoiceDocType>('facture');

  const [profile, setProfile] = useState<ReportProfile>(() => loadProfile());
  const [invoiceRef, setInvoiceRef] = useState<string>(() =>
    getNextInvoiceRef(invoices, currentYear)
  );
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage quota errors
    }
  }, [profile]);

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear - 1]);
    for (const e of expenses) {
      years.add(parseDateKey(e.date).getFullYear());
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [expenses, currentYear]);

  const report = useMemo(() => {
    let filtered: Expense[] = [];
    let periodLabel = '';
    let monthsToShow: number[] = [];
    let averageLabel = 'Moyenne / mois';
    let divisor = 12;

    if (mode === 'annuel') {
      filtered = expenses.filter((e) => parseDateKey(e.date).getFullYear() === selectedYear);
      periodLabel = `Année ${selectedYear}`;
      monthsToShow = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      averageLabel = 'Moyenne / mois';
      divisor = selectedYear === currentYear ? Math.max(now.getMonth() + 1, 1) : 12;
    } else if (mode === 'trimestriel') {
      filtered = expenses.filter((e) => {
        const d = parseDateKey(e.date);
        return d.getFullYear() === selectedYear && getQuarterIndex(d.getMonth()) === selectedQuarter;
      });
      periodLabel = `T${selectedQuarter + 1} ${selectedYear} (${getQuarterShortRange(selectedQuarter)})`;
      const startM = selectedQuarter * 3;
      monthsToShow = [startM, startM + 1, startM + 2];
      averageLabel = 'Moyenne / mois';
      divisor = 3;
    } else if (mode === 'mensuel') {
      filtered = expenses.filter((e) => {
        const d = parseDateKey(e.date);
        return d.getFullYear() === selectedYear && d.getMonth() === selectedMonth;
      });
      periodLabel = `${MONTH_NAMES_FR[selectedMonth]} ${selectedYear}`;
      monthsToShow = [];
      averageLabel = 'Moyenne / jour';
      divisor = getDaysInMonth(selectedYear, selectedMonth);
    } else {
      filtered = expenses.filter((e) => {
        if (startDate && e.date < startDate) return false;
        if (endDate && e.date > endDate) return false;
        return true;
      });
      periodLabel = `${formatDateCompact(startDate)} – ${formatDateCompact(endDate)}`;
      monthsToShow = [];
      const diffMs = Math.max(
        parseDateKey(endDate).getTime() - parseDateKey(startDate).getTime(),
        0
      );
      divisor = Math.max(Math.round(diffMs / 86400000) + 1, 1);
      averageLabel = 'Moyenne / jour';
    }

    const sortedAll = [...filtered].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.time || '').localeCompare(b.time || '');
    });

    const spendOnly = sortedAll.filter((e) => !isIncomeEntry(e));
    const incomeTotal = sortedAll
      .filter((e) => isIncomeEntry(e))
      .reduce((sum, e) => sum + e.amount, 0);

    const totalAmount = spendOnly.reduce((sum, e) => sum + e.amount, 0);
    const averageAmount = totalAmount / divisor;

    const byCategory = new Map<string, { count: number; amount: number }>();
    const byPayment = new Map<string, { count: number; amount: number }>();

    for (const e of spendOnly) {
      const c = byCategory.get(e.category) || { count: 0, amount: 0 };
      c.count += 1;
      c.amount += e.amount;
      byCategory.set(e.category, c);

      const p = byPayment.get(e.paymentMethod) || { count: 0, amount: 0 };
      p.count += 1;
      p.amount += e.amount;
      byPayment.set(e.paymentMethod, p);
    }

    const categoryRows: ReportCategoryRow[] = Array.from(byCategory.entries())
      .map(([id, stats]) => {
        const meta = getCategoryMeta(id, customCategories);
        return {
          id,
          label: meta.label,
          color: meta.color,
          count: stats.count,
          amount: stats.amount,
          share: totalAmount > 0 ? (stats.amount / totalAmount) * 100 : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    const paymentRows: ReportPaymentRow[] = Array.from(byPayment.entries())
      .map(([id, stats]) => {
        const meta = PAYMENT_METHOD_MAP[id as keyof typeof PAYMENT_METHOD_MAP];
        return {
          id,
          label: meta?.label || id,
          count: stats.count,
          amount: stats.amount,
          share: totalAmount > 0 ? (stats.amount / totalAmount) * 100 : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    const monthlyRows =
      monthsToShow.length > 0 ? buildMonthlyBreakdown(spendOnly, monthsToShow, totalAmount) : [];

    const topCat = categoryRows[0];

    return {
      expenses: spendOnly,
      allEntries: sortedAll,
      incomeTotal,
      periodLabel,
      totalAmount,
      averageLabel,
      averageAmount,
      topCategoryLabel: topCat ? topCat.label : '—',
      topCategoryAmount: topCat ? topCat.amount : 0,
      monthlyRows,
      categoryRows,
      paymentRows,
    };
  }, [
    expenses,
    customCategories,
    mode,
    selectedYear,
    selectedQuarter,
    selectedMonth,
    startDate,
    endDate,
    currentYear,
    now,
  ]);

  const docTitle =
    docType === 'facture'
      ? mode === 'annuel'
        ? 'Facture récapitulative annuelle'
        : 'Facture récapitulative des dépenses'
      : mode === 'annuel'
        ? 'Rapport annuel des dépenses'
        : 'Rapport des dépenses';

  const issueDate = formatDateCompact(todayKey);

  const handleSaveRecord = () => {
    if (!onSaveInvoice) return;
    const refToSave = invoiceRef.trim() || getNextInvoiceRef(invoices, selectedYear);
    const record: SavedInvoiceRecord = {
      id: makeInvoiceId(),
      ref: refToSave,
      docType,
      mode,
      year: selectedYear,
      quarter: mode === 'trimestriel' ? selectedQuarter : undefined,
      month: mode === 'mensuel' ? selectedMonth : undefined,
      startDate: mode === 'libre' ? startDate : undefined,
      endDate: mode === 'libre' ? endDate : undefined,
      periodLabel: report.periodLabel,
      issueDate,
      ownerName: profile.ownerName.trim(),
      ownerContact: profile.ownerContact.trim(),
      footerNote: profile.footerNote.trim(),
      totalAmount: report.totalAmount,
      incomeTotal: report.incomeTotal,
      expenseCount: report.expenses.length,
      includeDetails,
      createdAt: Date.now(),
    };
    onSaveInvoice(record);
    setInvoiceRef(getNextInvoiceRef([record, ...invoices], selectedYear));
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 2000);
  };

  const handleLoadSaved = (inv: SavedInvoiceRecord) => {
    setDocType(inv.docType);
    setMode(inv.mode);
    setSelectedYear(inv.year);
    if (inv.quarter !== undefined) setSelectedQuarter(inv.quarter);
    if (inv.month !== undefined) setSelectedMonth(inv.month);
    if (inv.startDate) setStartDate(inv.startDate);
    if (inv.endDate) setEndDate(inv.endDate);
    setInvoiceRef(inv.ref);
    setIncludeDetails(inv.includeDetails);
    setProfile({
      ownerName: inv.ownerName,
      ownerContact: inv.ownerContact,
      footerNote: inv.footerNote,
    });
    setViewMode('editor');
  };

  const handleDownloadHtml = () => {
    downloadReportHtml({
      title: docTitle,
      periodLabel: report.periodLabel,
      invoiceRef: invoiceRef.trim() || getNextInvoiceRef(invoices, selectedYear),
      issueDate,
      ownerName: profile.ownerName.trim(),
      ownerContact: profile.ownerContact.trim(),
      footerNote: profile.footerNote.trim(),
      currency,
      expenses: report.expenses,
      totalAmount: report.totalAmount,
      incomeTotal: report.incomeTotal,
      averageLabel: report.averageLabel,
      averageAmount: report.averageAmount,
      topCategoryLabel: report.topCategoryLabel,
      topCategoryAmount: report.topCategoryAmount,
      monthlyRows: report.monthlyRows,
      categoryRows: report.categoryRows,
      paymentRows: report.paymentRows,
      includeDetails,
      customCategories,
    });
  };

  const handlePrint = () => {
    const activeRef = invoiceRef.trim() || getNextInvoiceRef(invoices, selectedYear);
    const prevTitle = document.title;
    const cleanRef = slugifyFilename(activeRef) || 'rapport';
    const cleanPeriod = slugifyFilename(report.periodLabel) || todayKey;
    document.title = `N-Budget-${cleanRef}-${cleanPeriod}`;

    let restored = false;
    const restoreTitle = () => {
      if (restored) return;
      restored = true;
      document.title = prevTitle;
    };

    window.addEventListener('afterprint', restoreTitle, { once: true });
    window.print();
    window.setTimeout(restoreTitle, 1500);
  };

  const handleYearChange = (y: number) => {
    setSelectedYear(y);
    setInvoiceRef(getNextInvoiceRef(invoices, y));
  };

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      {/* Screen-only Header */}
      <div className="no-print flex min-w-0 flex-col gap-3 px-0.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="nb-text-reveal truncate whitespace-nowrap text-[18px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[21px]">
              Facturation &amp; rapports
            </h1>
            <p className="nb-text-reveal-delay hidden text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
              Numérotation auto, archives enregistrées, impression A4 PDF et export tableur.
            </p>
          </div>
        </div>

        <div
          role="region"
          aria-label="Options d'export et d'archive"
          className="no-scrollbar flex w-full min-w-0 max-w-full flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain pb-0.5 touch-pan-x lg:w-auto lg:pb-0"
        >
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'editor' ? 'history' : 'editor'))}
            aria-label={`Historique (${invoices.length})`}
            title={`Historique (${invoices.length})`}
            className={`inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[12px] font-semibold transition-colors sm:px-3.5 ${
              viewMode === 'history'
                ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                : 'bg-white text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26]'
            }`}
          >
            <History className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Historique ({invoices.length})</span>
            <span className="font-mono text-[11px] tabular-nums sm:hidden">{invoices.length}</span>
          </button>

          {viewMode === 'editor' && (
            <>
              {onSaveInvoice && (
                <button
                  type="button"
                  onClick={handleSaveRecord}
                  aria-label={savedFlash ? 'Archivé' : 'Archiver'}
                  title={savedFlash ? 'Archivé' : 'Archiver'}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#E7F4ED] text-[12px] font-semibold text-[#047857] transition-colors hover:bg-[#D1EAD9] dark:bg-[#13221C] dark:text-[#6EE7B7] dark:hover:bg-[#192E26] sm:w-auto sm:px-3.5"
                >
                  <BookmarkCheck className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">{savedFlash ? 'Archivé' : 'Archiver'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => exportExpensesToCsv(report.expenses, currency, customCategories)}
                disabled={report.expenses.length === 0}
                aria-label="Exporter en tableur"
                title="Tableur"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-white text-[12px] font-semibold text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26] sm:w-auto sm:px-3"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Tableur</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadHtml}
                aria-label="Télécharger en fiche web"
                title="Fiche web"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-white text-[12px] font-semibold text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26] sm:w-auto sm:px-3"
              >
                <FileCode2 className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Fiche web</span>
              </button>

              <button
                type="button"
                onClick={handlePrint}
                aria-label="Imprimer en PDF"
                title="Imprimer en PDF"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#111113] text-[12px] font-semibold text-white transition-colors hover:bg-[#27272A] dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white sm:w-auto sm:px-4"
              >
                <Printer className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* SAVED INVOICES HISTORY VIEW */}
      {viewMode === 'history' && (
        <section className="no-print overflow-hidden rounded-lg bg-white shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none">
          <div className="flex items-center justify-between px-5 pb-3 pt-5">
            <h2 className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Factures &amp; rapports archivés ({invoices.length})
            </h2>
          </div>

          {invoices.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Pas encore d’archive
              </p>
              <p className="mt-1 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Appuyez sur &laquo; Archiver &raquo; pour garder une facture de côté.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#F2F2F5] dark:divide-[#202028]">
              {invoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#1C1C23]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[12px] font-bold text-[#111113] dark:text-[#F4F4F5]">
                        {inv.ref}
                      </span>
                      <span className="rounded bg-[#F2F2F5] px-2 py-0.5 text-[10.5px] font-medium text-[#52525B] dark:bg-[#22222B] dark:text-[#D4D4D8]">
                        {inv.docType === 'facture' ? 'Facture' : 'Rapport'}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                      {inv.periodLabel} · Émis le {inv.issueDate} · {inv.expenseCount} opér.
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="whitespace-nowrap font-mono text-[12.5px] font-bold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                      {formatCurrency(inv.totalAmount, currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleLoadSaved(inv)}
                      className="h-9 rounded-md bg-[#F2F2F5] px-3 text-[11px] font-semibold text-[#111113] hover:bg-[#E5E5EB] dark:bg-[#22222B] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C36]"
                    >
                      Ouvrir
                    </button>
                    {onDeleteInvoice && (
                      <button
                        type="button"
                        onClick={() => onDeleteInvoice(inv.id)}
                        aria-label={`Supprimer ${inv.ref}`}
                        className="flex h-9 w-9 items-center justify-center rounded-md bg-[#FFF1F2] text-[#E11D48] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* EDITOR + PREVIEW */}
      {viewMode === 'editor' && (
        <>
          <section className="no-print space-y-4 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-6">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <span className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  Type de document
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
                  <button
                    type="button"
                    onClick={() => setDocType('facture')}
                    className={`h-9 rounded text-[12px] font-medium transition-all ${
                      docType === 'facture'
                        ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                        : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    Facture
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocType('rapport')}
                    className={`h-9 rounded text-[12px] font-medium transition-all ${
                      docType === 'rapport'
                        ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                        : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    Rapport
                  </button>
                </div>
              </div>

              <div className="lg:col-span-8">
                <span className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  Période couverte
                </span>
                <div className="grid grid-cols-4 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
                  {(
                    [
                      { id: 'annuel', label: 'Annuel' },
                      { id: 'trimestriel', label: 'Trim.' },
                      { id: 'mensuel', label: 'Mensuel' },
                      { id: 'libre', label: 'Libre' },
                    ] as { id: InvoiceReportMode; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMode(item.id)}
                      className={`h-9 whitespace-nowrap rounded px-1.5 text-[11px] font-medium transition-all sm:text-[12px] ${
                        mode === item.id
                          ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                          : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {mode !== 'libre' ? (
                <div>
                  <label
                    htmlFor="report-year"
                    className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                  >
                    Année
                  </label>
                  <SelectField
                    id="report-year"
                    value={selectedYear}
                    onChange={(e) => handleYearChange(Number(e.target.value))}
                    leadingIcon={<Calendar className="h-4 w-4" />}
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </SelectField>
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="report-start"
                      className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                    >
                      Du
                    </label>
                    <input
                      id="report-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="h-11 w-full rounded-md bg-[#F2F2F5] px-3.5 text-[12px] font-medium text-[#111113] tabular-nums focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:focus:bg-[#272730]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="report-end"
                      className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                    >
                      Au
                    </label>
                    <input
                      id="report-end"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="h-11 w-full rounded-md bg-[#F2F2F5] px-3.5 text-[12px] font-medium text-[#111113] tabular-nums focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:focus:bg-[#272730]"
                    />
                  </div>
                </>
              )}

              {mode === 'trimestriel' && (
                <div>
                  <label
                    htmlFor="report-quarter"
                    className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                  >
                    Trimestre
                  </label>
                  <SelectField
                    id="report-quarter"
                    value={selectedQuarter}
                    onChange={(e) => setSelectedQuarter(Number(e.target.value))}
                  >
                    {[0, 1, 2, 3].map((q) => (
                      <option key={q} value={q}>
                        T{q + 1} ({getQuarterShortRange(q)})
                      </option>
                    ))}
                  </SelectField>
                </div>
              )}

              {mode === 'mensuel' && (
                <div>
                  <label
                    htmlFor="report-month"
                    className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                  >
                    Mois
                  </label>
                  <SelectField
                    id="report-month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  >
                    {MONTH_NAMES_FR.map((label, idx) => (
                      <option key={label} value={idx}>
                        {label}
                      </option>
                    ))}
                  </SelectField>
                </div>
              )}

              <div>
                <label
                  htmlFor="report-ref"
                  className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                >
                  <span>N° auto</span>
                  <button
                    type="button"
                    onClick={() => setInvoiceRef(getNextInvoiceRef(invoices, selectedYear))}
                    className="text-[10.5px] font-semibold text-[#059669] hover:underline dark:text-[#34D399]"
                  >
                    Suivant
                  </button>
                </label>
                <input
                  id="report-ref"
                  type="text"
                  value={invoiceRef}
                  onChange={(e) => setInvoiceRef(e.target.value)}
                  placeholder="NB-2026-001"
                  className="h-11 w-full rounded-md bg-[#F2F2F5] px-4 font-mono text-[12px] font-medium text-[#111113] placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D] dark:focus:bg-[#272730]"
                />
              </div>

              <div className={mode === 'annuel' ? 'sm:col-span-2' : ''}>
                <label
                  htmlFor="report-owner"
                  className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                >
                  <User className="h-3.5 w-3.5 shrink-0" />
                  <span>Titulaire / Entreprise (optionnel)</span>
                </label>
                <input
                  id="report-owner"
                  type="text"
                  value={profile.ownerName}
                  onChange={(e) => setProfile((p) => ({ ...p, ownerName: e.target.value }))}
                  placeholder="Nom complet ou société"
                  className="h-11 w-full rounded-md bg-[#F2F2F5] px-4 text-[12px] text-[#111113] placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D] dark:focus:bg-[#272730]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="report-contact"
                  className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                >
                  Contact / Adresse (optionnel)
                </label>
                <input
                  id="report-contact"
                  type="text"
                  value={profile.ownerContact}
                  onChange={(e) => setProfile((p) => ({ ...p, ownerContact: e.target.value }))}
                  placeholder="Ville, email ou téléphone"
                  className="h-11 w-full rounded-md bg-[#F2F2F5] px-4 text-[12px] text-[#111113] placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D] dark:focus:bg-[#272730]"
                />
              </div>

              <div>
                <label
                  htmlFor="report-footer"
                  className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                >
                  Note de bas de page (optionnel)
                </label>
                <input
                  id="report-footer"
                  type="text"
                  value={profile.footerNote}
                  onChange={(e) => setProfile((p) => ({ ...p, footerNote: e.target.value }))}
                  placeholder="Ex : Relevé certifié pour suivi personnel"
                  className="h-11 w-full rounded-md bg-[#F2F2F5] px-4 text-[12px] text-[#111113] placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D] dark:focus:bg-[#272730]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[12px] font-medium text-[#27272A] dark:text-[#E4E4E7]">
                Inclure le détail des opérations ({report.expenses.length})
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={includeDetails}
                onClick={() => setIncludeDetails((prev) => !prev)}
                className={`relative flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  includeDetails
                    ? 'bg-[#111113] dark:bg-[#34D399]'
                    : 'bg-[#D4D4D8] dark:bg-[#2E2E38]'
                }`}
              >
                <span
                  className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                    includeDetails ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* Printable Editorial A4 Preview */}
          <article className="print-only-full mx-auto w-full rounded-lg bg-white p-5 text-[#111113] shadow-[0_6px_30px_-14px_rgba(17,17,19,0.14)] sm:p-8 lg:p-10">
            <header className="print-header-row mb-5 flex flex-col justify-between gap-4 border-b border-[#ECECF1] pb-5 sm:flex-row sm:items-start">
              <div className="flex items-center gap-3">
                <NBudgetLogo size={40} />
                <div>
                  <div className="text-[17px] font-bold leading-tight tracking-[-0.03em] text-[#111113]">
                    N <span className="font-medium text-[#6E6E77]">Budget</span>
                  </div>
                  <div className="text-[11px] text-[#6E6E77]">
                    Noir Budget · Gestion locale hors ligne
                  </div>
                </div>
              </div>

              <div className="print-text-right sm:text-right">
                <div className="text-[15.5px] font-bold tracking-[-0.02em] text-[#111113]">
                  {docTitle}
                </div>
                <div className="mt-0.5 text-[12px] font-semibold text-[#059669]">
                  {report.periodLabel}
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-[#6E6E77] tabular-nums">
                  Réf. {invoiceRef.trim() || getNextInvoiceRef(invoices, selectedYear)} · Émis le{' '}
                  {issueDate} · {currency}
                </div>
              </div>
            </header>

            {(profile.ownerName.trim() || profile.ownerContact.trim()) && (
              <div className="print-footer-row print-card-border print-break-inside-avoid mb-5 flex flex-col justify-between gap-3 rounded-md border border-[#ECECF2] bg-[#F7F7FA] px-4 py-3 text-[12px] sm:flex-row sm:items-center">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#6E6E77]">
                    Titulaire
                  </div>
                  <div className="mt-0.5 font-semibold text-[#111113]">
                    {profile.ownerName.trim() || '—'}
                  </div>
                </div>
                {profile.ownerContact.trim() && (
                  <div className="print-text-right sm:text-right">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#6E6E77]">
                      Contact / Adresse
                    </div>
                    <div className="mt-0.5 text-[#27272A]">{profile.ownerContact.trim()}</div>
                  </div>
                )}
              </div>
            )}

            <div className="print-grid-4 print-break-inside-avoid grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
              <div className="print-card-border rounded-md border border-[#111113] bg-[#111113] p-3.5 text-white">
                <div className="text-[10px] font-semibold uppercase tracking-[0.04em] text-white/65">
                  Total dépensé
                </div>
                <div className="mt-1.5 truncate font-mono text-[15px] font-bold tabular-nums sm:text-[16.5px]">
                  {formatCurrency(report.totalAmount, currency)}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-white/60">
                  {report.periodLabel}
                </div>
              </div>

              <div className="print-card-border rounded-md border border-[#CFE6D9] bg-[#E7F4ED] p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#1E563B]">
                  {report.incomeTotal > 0 ? 'Revenus' : 'Opérations'}
                </div>
                <div className="mt-1.5 truncate font-mono text-[15px] font-bold text-[#0D2E1E] tabular-nums sm:text-[16.5px]">
                  {report.incomeTotal > 0
                    ? `+${formatCurrency(report.incomeTotal, currency)}`
                    : report.expenses.length}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-[#1E563B]/80">
                  {report.incomeTotal > 0
                    ? `Solde : ${formatCurrency(report.incomeTotal - report.totalAmount, currency, true)}`
                    : 'enregistrées'}
                </div>
              </div>

              <div className="print-card-border rounded-md border border-[#E5E5ED] bg-[#F5F5F8] p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#6E6E77]">
                  {report.averageLabel}
                </div>
                <div className="mt-1.5 truncate font-mono text-[15px] font-bold text-[#111113] tabular-nums sm:text-[16.5px]">
                  {formatCurrency(report.averageAmount, currency)}
                </div>
                <div className="mt-0.5 text-[10px] text-[#6E6E77]">moyenne période</div>
              </div>

              <div className="print-card-border rounded-md border border-[#E7DAC8] bg-[#F6EFE6] p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#6E491E]">
                  Poste principal
                </div>
                <div className="mt-1.5 truncate text-[13.5px] font-bold text-[#2F1E0A] sm:text-[14px]">
                  {report.topCategoryLabel}
                </div>
                <div className="mt-0.5 truncate font-mono text-[10px] font-semibold text-[#6E491E] tabular-nums">
                  {formatCurrency(report.topCategoryAmount, currency)}
                </div>
              </div>
            </div>

            {report.expenses.length === 0 ? (
              <div className="print-card-border mt-7 rounded-md border border-[#E5E5ED] bg-[#F5F5F8] px-6 py-12 text-center text-[12px] text-[#6E6E77]">
                Aucune dépense enregistrée sur la période {report.periodLabel}.
              </div>
            ) : (
              <>
                {report.monthlyRows.length > 0 && (
                  <section className="print-break-inside-avoid mt-6">
                    <h2 className="mb-2 text-[12px] font-bold tracking-tight text-[#111113]">
                      Ventilation mensuelle
                    </h2>
                    <div className="print-table-frame overflow-x-auto rounded-md border border-[#ECECF2] bg-[#FAFAFC]">
                      <table className="w-full text-left text-[11.5px]">
                        <thead>
                          <tr className="bg-[#F2F2F5] text-[10.5px] font-semibold text-[#6E6E77]">
                            <th className="px-3.5 py-2.5">Mois</th>
                            <th className="print-show-cell hidden px-3.5 py-2.5 sm:table-cell">
                              Proportion
                            </th>
                            <th className="px-3.5 py-2.5 text-right">Opér.</th>
                            <th className="px-3.5 py-2.5 text-right">Part</th>
                            <th className="px-3.5 py-2.5 text-right">Montant</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.monthlyRows.map((row) => (
                            <tr key={row.monthIndex} className="odd:bg-[#FAFAFC] even:bg-white">
                              <td className="whitespace-nowrap px-3.5 py-2 font-medium text-[#111113]">
                                {row.label}
                              </td>
                              <td className="print-show-cell hidden w-40 px-3.5 py-2 sm:table-cell">
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E5EB]">
                                  <div
                                    className="h-full rounded-full bg-[#111113]"
                                    style={{ width: `${Math.min(100, row.share)}%` }}
                                  />
                                </div>
                              </td>
                              <td className="px-3.5 py-2 text-right font-mono text-[#6E6E77] tabular-nums">
                                {row.count}
                              </td>
                              <td className="px-3.5 py-2 text-right font-mono text-[#6E6E77] tabular-nums">
                                {row.share.toFixed(1).replace('.', ',')}%
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2 text-right font-mono font-semibold text-[#111113] tabular-nums">
                                {formatCurrency(row.amount, currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                <div className="print-grid-2 print-break-inside-avoid mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <section>
                    <h2 className="mb-2 text-[12px] font-bold tracking-tight text-[#111113]">
                      Par catégorie
                    </h2>
                    <div className="print-table-frame overflow-hidden rounded-md border border-[#ECECF2] bg-[#FAFAFC]">
                      <table className="w-full text-left text-[11.5px]">
                        <thead>
                          <tr className="bg-[#F2F2F5] text-[10.5px] font-semibold text-[#6E6E77]">
                            <th className="px-3.5 py-2">Catégorie</th>
                            <th className="px-3.5 py-2 text-right">Part</th>
                            <th className="px-3.5 py-2 text-right">Montant</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.categoryRows.map((row) => (
                            <tr key={row.id} className="odd:bg-[#FAFAFC] even:bg-white">
                              <td className="px-3.5 py-2 font-medium text-[#111113]">
                                <span className="inline-flex items-center gap-2">
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: row.color }}
                                  />
                                  <span className="truncate">{row.label}</span>
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2 text-right font-mono text-[#6E6E77] tabular-nums">
                                {row.share.toFixed(1).replace('.', ',')}%
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2 text-right font-mono font-semibold text-[#111113] tabular-nums">
                                {formatCurrency(row.amount, currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section>
                    <h2 className="mb-2 text-[12px] font-bold tracking-tight text-[#111113]">
                      Par mode de paiement
                    </h2>
                    <div className="print-table-frame overflow-hidden rounded-md border border-[#ECECF2] bg-[#FAFAFC]">
                      <table className="w-full text-left text-[11.5px]">
                        <thead>
                          <tr className="bg-[#F2F2F5] text-[10.5px] font-semibold text-[#6E6E77]">
                            <th className="px-3.5 py-2">Mode</th>
                            <th className="px-3.5 py-2 text-right">Part</th>
                            <th className="px-3.5 py-2 text-right">Montant</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.paymentRows.map((row) => (
                            <tr key={row.id} className="odd:bg-[#FAFAFC] even:bg-white">
                              <td className="px-3.5 py-2 font-medium text-[#111113]">
                                {row.label}
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2 text-right font-mono text-[#6E6E77] tabular-nums">
                                {row.share.toFixed(1).replace('.', ',')}%
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2 text-right font-mono font-semibold text-[#111113] tabular-nums">
                                {formatCurrency(row.amount, currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>

                {includeDetails && (
                  <section className="mt-6">
                    <h2 className="mb-2 text-[12px] font-bold tracking-tight text-[#111113]">
                      Détail des dépenses ({report.expenses.length})
                    </h2>
                    <div className="print-table-frame overflow-x-auto rounded-md border border-[#ECECF2] bg-[#FAFAFC]">
                      <table className="w-full table-auto text-left text-[11px]">
                        <thead>
                          <tr className="bg-[#F2F2F5] text-[10.5px] font-semibold text-[#6E6E77]">
                            <th className="w-[13%] px-3.5 py-2.5">Date</th>
                            <th className="w-[40%] px-3.5 py-2.5">Libellé</th>
                            <th className="print-show-cell hidden w-[17%] px-3.5 py-2.5 sm:table-cell">
                              Catégorie
                            </th>
                            <th className="print-show-cell hidden w-[14%] px-3.5 py-2.5 md:table-cell">
                              Paiement
                            </th>
                            <th className="w-[16%] px-3.5 py-2.5 text-right">Montant</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.expenses.map((item) => (
                            <tr key={item.id} className="odd:bg-[#FAFAFC] even:bg-white">
                              <td className="whitespace-nowrap px-3.5 py-2 font-mono text-[#6E6E77] tabular-nums">
                                {formatDateCompact(item.date)}
                              </td>
                              <td className="break-words px-3.5 py-2 text-[#111113]">
                                <div className="font-medium">{item.label}</div>
                                {item.note && (
                                  <div className="mt-0.5 text-[10px] text-[#6E6E77]">{item.note}</div>
                                )}
                              </td>
                              <td className="print-show-cell hidden whitespace-nowrap px-3.5 py-2 text-[#6E6E77] sm:table-cell">
                                {getCategoryMeta(item.category, customCategories).shortLabel}
                              </td>
                              <td className="print-show-cell hidden whitespace-nowrap px-3.5 py-2 text-[#6E6E77] md:table-cell">
                                {PAYMENT_METHOD_MAP[item.paymentMethod]?.label || item.paymentMethod}
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2 text-right font-mono font-semibold text-[#111113] tabular-nums">
                                {formatCurrency(item.amount, currency)}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-[#111113] text-white">
                            <td
                              colSpan={4}
                              className="print-show-cell hidden px-3.5 py-3 text-[11.5px] font-bold sm:table-cell"
                            >
                              Total général ({report.periodLabel})
                            </td>
                            <td
                              colSpan={2}
                              className="print-hide px-3.5 py-3 text-[11.5px] font-bold sm:hidden"
                            >
                              Total ({report.periodLabel})
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-3 text-right font-mono text-[12px] font-bold tabular-nums">
                              {formatCurrency(report.totalAmount, currency)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </>
            )}

            <footer className="print-footer-row print-card-border print-break-inside-avoid mt-7 flex flex-col justify-between gap-2 rounded-md border border-[#ECECF2] bg-[#F7F7FA] px-4 py-3 text-[10.5px] text-[#6E6E77] sm:flex-row sm:items-center">
              <span>
                {profile.footerNote.trim() ||
                  'Document généré sur votre appareil avec N Budget.'}
              </span>
              <span className="shrink-0 whitespace-nowrap font-mono tabular-nums">
                {invoiceRef.trim() || getNextInvoiceRef(invoices, selectedYear)} · {issueDate}
              </span>
            </footer>
          </article>
        </>
      )}
    </div>
  );
}
